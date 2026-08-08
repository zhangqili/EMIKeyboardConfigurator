import {
    DynamicKey,
    DynamicKeyModTap,
    DynamicKeyMutex,
    DynamicKeyStroke4x4,
    DynamicKeyToggleKey,
    DynamicKeyType,
    Feature,
    FirmwareVersion,
    IAdvancedKey,
    IDynamicKey,
    IFeature,
    IMacroAction,
    IRGBBaseConfig,
    IRGBConfig,
    KeyboardConfigCode,
    KeyboardController,
    KeyboardKeycode,
    KeyboardKeyEvent,
    KeyLocation,
    Keycode,
    MacroAction,
    ScriptLevel,
} from "./../../interface";

enum AmpChannel {
    Control = 0,
    Config = 1,
    Object = 2,
    Debug = 3,
    Console = 4,
    Telemetry = 5,
    User = 15,
}

enum AmpFrameFlag {
    Response = 0x01,
    Event = 0x02,
}

enum AmpStatus {
    Ok = 0,
    Unsupported = 1,
    InvalidArgument = 2,
    Busy = 3,
    IoError = 4,
    InvalidState = 5,
    Conflict = 6,
    StaleRevision = 7,
    NotFound = 8,
    IntegrityError = 9,
    Aborted = 10,
    NoSpace = 11,
}

enum ControlOpcode {
    Hello = 0x0001,
    KeyEvent = 0x0002,
}

enum ConfigOpcode {
    ActivateProfile = 0x0001,
    ActiveProfileChanged = 0x8001,
    ProfileChanged = 0x8002,
}

enum ObjectOpcode {
    OpenRead = 0x0001,
    Read = 0x0002,
    CloseRead = 0x0003,
    OpenWrite = 0x0004,
    Write = 0x0005,
    Commit = 0x0006,
    Abort = 0x0007,
}

enum DebugOpcode {
    Subscribe = 0x0001,
    Unsubscribe = 0x0002,
    Sample = 0x0003,
    Data = 0x8001,
}

enum ConsoleOpcode {
    Subscribe = 0x0001,
    Unsubscribe = 0x0002,
    Data = 0x8001,
}

enum ObjectType {
    ConfigProfile = 1,
    ScriptSource = 2,
    ScriptBytecode = 3,
}

enum ConfigSection {
    General = 1,
    AdvancedKeys = 2,
    Keymap = 3,
    Rgb = 4,
    DynamicKeys = 5,
    Macros = 6,
}

const AMP_FRAME_PROTO = 0x41;
const AMP_WIRE_VERSION = 4;
const AMP_FRAME_REPORT_SIZE = 64;
const AMP_FRAME_HEADER_SIZE = 12;
const AMP_FRAME_PAYLOAD_SIZE = AMP_FRAME_REPORT_SIZE - AMP_FRAME_HEADER_SIZE;
const AMP_CONFIG_MAGIC = 0x43504d41;
const AMP_CONFIG_SCHEMA_VERSION = 1;
const AMP_CONFIG_RECORD_VERSION = 1;
const AMP_CAP_SCRIPT_SOURCE = 1 << 1;
const AMP_CAP_SCRIPT_BYTECODE = 1 << 2;
const AMP_CAP_OBJECT_CRC32 = 1 << 5;
const ADVANCED_KEY_CONFIG_SIZE = 22;
const DYNAMIC_KEY_SIZE = 56;
const RGB_BASE_SIZE = 13;
const RGB_CONFIG_SIZE = 6;
const MACRO_ACTION_SIZE = 10;
const DEBUG_ITEM_SIZE = 10;
const REQUEST_TIMEOUT_MS = 2000;
const REQUEST_RETRY_COUNT = 2;
const READ_TASK_RETRY_COUNT = 2;
const SAVE_TASK_RETRY_COUNT = 2;
const CONFIGURATION_CHANGE_SETTLE_TIMEOUT_MS = 1000;

interface AmpFrame {
    channel: number;
    flags: number;
    status: number;
    sessionId: number;
    requestId: number;
    opcode: number;
    payload: Uint8Array;
}

interface PendingRequest {
    resolve: (frame: AmpFrame) => void;
    reject: (reason: unknown) => void;
    channel: number;
    requestId: number;
    opcode: number;
    sessionId: number;
    generation: number;
    timer: number;
}

type ConfigurationTaskKind = "read" | "save";

interface ConfigurationTask {
    id: number;
    kind: ConfigurationTaskKind;
    generation: number;
    restartRequested: boolean;
}

interface ObjectMetadata {
    transactionId: number;
    revision: number;
    totalSize: number;
    crc32: number;
}

class ConfigurationTaskRestartError extends Error {
    constructor(kind: ConfigurationTaskKind) {
        super(`${kind} configuration task was invalidated`);
        this.name = "ConfigurationTaskRestartError";
    }
}

class AmpDeviceError extends Error {
    constructor(
        public readonly status: AmpStatus,
        channel: number,
        opcode: number,
    ) {
        super(`Device returned AMP status ${status} for channel ${channel}, opcode ${opcode}`);
        this.name = "AmpDeviceError";
    }
}

export class RequestQueue {
    private queue: {
        task: () => Promise<unknown>;
        resolve: (value: unknown) => void;
        reject: (reason: unknown) => void;
    }[] = [];
    private isProcessing = false;

    public add<T>(task: () => Promise<T>): Promise<T> {
        return new Promise<T>((resolve, reject) => {
            this.queue.push({ task, resolve: resolve as (value: unknown) => void, reject });
            void this.process();
        });
    }

    private async process(): Promise<void> {
        if (this.isProcessing) return;
        this.isProcessing = true;
        while (this.queue.length > 0) {
            const item = this.queue.shift();
            if (!item) continue;
            try {
                item.resolve(await item.task());
            } catch (error) {
                item.reject(error);
            }
        }
        this.isProcessing = false;
    }

    public clear(reason: Error = new Error("Queue cleared")): void {
        for (const item of this.queue) item.reject(reason);
        this.queue = [];
    }
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
    const result = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    let offset = 0;
    for (const part of parts) {
        result.set(part, offset);
        offset += part.length;
    }
    return result;
}

function crc32(data: Uint8Array): number {
    let crc = 0xffffffff;
    for (const value of data) {
        crc ^= value;
        for (let bit = 0; bit < 8; bit++) {
            crc = (crc >>> 1) ^ ((crc & 1) !== 0 ? 0xedb88320 : 0);
        }
    }
    return (crc ^ 0xffffffff) >>> 0;
}

export class LibampKeyboardController extends KeyboardController {
    device: HIDDevice | undefined;
    profile_number = 4;
    profile_index = 0;
    firmware_version: FirmwareVersion = { major: 0, minor: 0, patch: 0, info: "" };
    macros: MacroAction[][] = [[]];
    feature: Feature = {
        script_level: ScriptLevel.Disable,
        advanced_key_flag: true,
        rgb_flag: false,
        polling_rate: 1000,
    };
    script_source = "";
    script_bytecode: Uint8Array<ArrayBufferLike> = new Uint8Array();

    private sessionId = 0;
    private nextRequestId = 1;
    private negotiatedRxPayload = AMP_FRAME_PAYLOAD_SIZE;
    private negotiatedTxPayload = AMP_FRAME_PAYLOAD_SIZE;
    private capabilities = 0;
    private pendingRequest: PendingRequest | null = null;
    private readonly requestQueue = new RequestQueue();
    private readonly profileRevisions = new Map<number, number>();
    private readonly objectRevisions = new Map<string, number>();
    private readonly consoleDecoder = new TextDecoder();
    private connectionGeneration = 0;
    private closePromise: Promise<void> | null = null;
    private reloadTimer: number | null = null;
    private isReloading = false;
    private activeConfigurationTask: ConfigurationTask | null = null;
    private nextConfigurationTaskId = 1;
    private configurationChangeRevision = 0;
    private profileSwitchReloadPending = false;
    private reloadAfterSave = false;
    private isDebugRequestRunning = false;
    private lastDebugTimeoutWarningAt = 0;
    private consoleSubscribed = false;
    private debugSubscribed = false;
    private readonly reloadDebounceMs = 100;
    private readonly debugRequestTimeoutMs = 500;

    private readonly handleInputReport = (event: HIDInputReportEvent): void => {
        const report = new Uint8Array(
            event.data.buffer,
            event.data.byteOffset,
            event.data.byteLength,
        );
        const frame = this.decodeFrame(report);
        if (!frame || frame.sessionId !== this.sessionId) return;

        if ((frame.flags & AmpFrameFlag.Response) !== 0 && frame.requestId !== 0) {
            const pending = this.pendingRequest;
            if (pending &&
                pending.generation === this.connectionGeneration &&
                pending.sessionId === frame.sessionId &&
                pending.requestId === frame.requestId &&
                pending.channel === frame.channel &&
                pending.opcode === frame.opcode) {
                window.clearTimeout(pending.timer);
                this.pendingRequest = null;
                if (frame.status === AmpStatus.Ok) pending.resolve(frame);
                else pending.reject(new AmpDeviceError(frame.status, frame.channel, frame.opcode));
                return;
            }
        }

        if ((frame.flags & AmpFrameFlag.Event) === 0 || frame.requestId !== 0) return;
        this.processEvent(frame);
    };

    constructor() {
        super();
        this.device = undefined;
    }

    private processEvent(frame: AmpFrame): void {
        const view = new DataView(
            frame.payload.buffer,
            frame.payload.byteOffset,
            frame.payload.byteLength,
        );
        if (frame.channel === AmpChannel.Console && frame.opcode === ConsoleOpcode.Data) {
            if (frame.payload.length < 4) return;
            const data = frame.payload.slice(4);
            this.dispatchEvent(new CustomEvent("consoleData", {
                detail: { text: this.consoleDecoder.decode(data, { stream: true }), data },
            }));
            return;
        }
        if (frame.channel === AmpChannel.Debug && frame.opcode === DebugOpcode.Data) {
            this.applyDebugData(frame.payload);
            return;
        }
        if (frame.channel !== AmpChannel.Config) return;

        if (frame.opcode === ConfigOpcode.ActiveProfileChanged && frame.payload.length >= 7) {
            this.profile_index = view.getUint16(0, true);
            this.configurationChangeRevision++;
            this.scheduleReload();
            return;
        }
        if (frame.opcode === ConfigOpcode.ProfileChanged && frame.payload.length >= 6) {
            const profileId = view.getUint16(0, true);
            const revision = view.getUint32(2, true);
            const previous = this.profileRevisions.get(profileId);
            this.profileRevisions.set(profileId, revision);
            if (profileId === this.profile_index && previous !== revision) {
                this.configurationChangeRevision++;
                this.scheduleReload();
            }
        }
    }

    private makeReport(
        channel: number,
        opcode: number,
        payload: Uint8Array,
        flags: number,
        requestId: number,
        status = AmpStatus.Ok,
        sessionId = this.sessionId,
    ): Uint8Array {
        if (payload.length > AMP_FRAME_PAYLOAD_SIZE) {
            throw new Error(`AMP payload ${payload.length} exceeds Raw HID limit`);
        }
        if (!(channel === AmpChannel.Control && opcode === ControlOpcode.Hello) &&
            payload.length > this.negotiatedTxPayload) {
            throw new Error(`AMP payload ${payload.length} exceeds negotiated transmit limit`);
        }
        const report = new Uint8Array(AMP_FRAME_REPORT_SIZE);
        const view = new DataView(report.buffer);
        report[0] = AMP_FRAME_PROTO;
        report[1] = AMP_WIRE_VERSION;
        report[2] = ((channel & 0x0f) << 4) | (flags & 0x0f);
        report[3] = status;
        view.setUint16(4, sessionId, true);
        view.setUint16(6, requestId, true);
        view.setUint16(8, opcode, true);
        view.setUint16(10, payload.length, true);
        report.set(payload, AMP_FRAME_HEADER_SIZE);
        return report;
    }

    private decodeFrame(data: Uint8Array): AmpFrame | null {
        if (data.byteLength < AMP_FRAME_HEADER_SIZE ||
            data[0] !== AMP_FRAME_PROTO || data[1] !== AMP_WIRE_VERSION) {
            return null;
        }
        const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
        const payloadLength = view.getUint16(10, true);
        if (payloadLength > AMP_FRAME_PAYLOAD_SIZE ||
            AMP_FRAME_HEADER_SIZE + payloadLength > data.byteLength) {
            return null;
        }
        return {
            channel: data[2] >> 4,
            flags: data[2] & 0x0f,
            status: data[3],
            sessionId: view.getUint16(4, true),
            requestId: view.getUint16(6, true),
            opcode: view.getUint16(8, true),
            payload: data.slice(AMP_FRAME_HEADER_SIZE,
                                AMP_FRAME_HEADER_SIZE + payloadLength),
        };
    }

    private allocateRequestId(): number {
        const result = this.nextRequestId;
        this.nextRequestId = (this.nextRequestId + 1) & 0xffff;
        if (this.nextRequestId === 0) this.nextRequestId = 1;
        return result;
    }

    private allocateSessionId(): number {
        const values = new Uint16Array(1);
        if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
            crypto.getRandomValues(values);
        } else {
            values[0] = Math.floor(Math.random() * 0xffff);
        }
        return values[0] === 0 ? 1 : values[0];
    }

    private async sendReport(report: Uint8Array): Promise<void> {
        if (!this.device || !this.device.opened) throw new Error("Device is not connected");
        await this.device.sendReport(0, report as BufferSource);
    }

    private waitForResponse(
        report: Uint8Array,
        channel: number,
        opcode: number,
        requestId: number,
        timeout: number,
    ): Promise<Uint8Array> {
        const generation = this.connectionGeneration;
        const sessionId = this.sessionId;
        return new Promise<Uint8Array>((resolve, reject) => {
            const timer = window.setTimeout(() => {
                if (this.pendingRequest?.requestId === requestId &&
                    this.pendingRequest.generation === generation) {
                    this.pendingRequest = null;
                    reject(new Error(`Timeout waiting for request ${requestId}`));
                }
            }, timeout);
            this.pendingRequest = {
                resolve: frame => resolve(frame.payload),
                reject,
                channel,
                requestId,
                opcode,
                sessionId,
                generation,
                timer,
            };
            void this.sendReport(report).catch(error => {
                window.clearTimeout(timer);
                if (this.pendingRequest?.requestId === requestId &&
                    this.pendingRequest.generation === generation) {
                    this.pendingRequest = null;
                }
                reject(error);
            });
        });
    }

    private async sendAndWait(
        channel: number,
        opcode: number,
        payload: Uint8Array,
        timeout = REQUEST_TIMEOUT_MS,
    ): Promise<Uint8Array> {
        const requestId = this.allocateRequestId();
        const report = this.makeReport(channel, opcode, payload, 0, requestId);
        const generation = this.connectionGeneration;
        let lastError: unknown;
        for (let attempt = 0; attempt <= REQUEST_RETRY_COUNT; attempt++) {
            try {
                return await this.waitForResponse(report, channel, opcode,
                                                  requestId, timeout);
            } catch (error) {
                lastError = error;
                if (error instanceof AmpDeviceError ||
                    this.connectionGeneration !== generation) {
                    throw error;
                }
            }
        }
        throw lastError;
    }

    private async enqueueCommand(
        channel: number,
        opcode: number,
        payload = new Uint8Array(),
        timeout = REQUEST_TIMEOUT_MS,
        ignoreTaskRestart = false,
    ): Promise<Uint8Array> {
        const task = ignoreTaskRestart ? null : this.activeConfigurationTask;
        if (task?.restartRequested) throw new ConfigurationTaskRestartError(task.kind);
        const copy = new Uint8Array(payload);
        const response = await this.requestQueue.add(
            () => this.sendAndWait(channel, opcode, copy, timeout),
        );
        if (task?.restartRequested) throw new ConfigurationTaskRestartError(task.kind);
        return response;
    }

    private scheduleReload(): void {
        if (this.activeConfigurationTask) {
            this.activeConfigurationTask.restartRequested = true;
            if (this.activeConfigurationTask.kind === "save") {
                this.reloadAfterSave = true;
            }
            return;
        }
        if (this.reloadTimer !== null) window.clearTimeout(this.reloadTimer);
        const generation = this.connectionGeneration;
        this.reloadTimer = window.setTimeout(() => {
            this.reloadTimer = null;
            void this.runReload(generation);
        }, this.reloadDebounceMs);
    }

    private async waitForConfigurationChangeToSettle(task: ConfigurationTask): Promise<void> {
        let revision = this.configurationChangeRevision;
        const deadline = Date.now() + CONFIGURATION_CHANGE_SETTLE_TIMEOUT_MS;
        while (task.generation === this.connectionGeneration) {
            await new Promise<void>(resolve => window.setTimeout(resolve, this.reloadDebounceMs));
            if (revision === this.configurationChangeRevision || Date.now() >= deadline) return;
            revision = this.configurationChangeRevision;
        }
        throw new Error("Device disconnected abruptly");
    }

    private async runConfigurationTask<T>(
        kind: ConfigurationTaskKind,
        retryCount: number,
        operation: () => Promise<T>,
    ): Promise<T> {
        if (this.activeConfigurationTask) {
            throw new Error(`Cannot start ${kind} while ${this.activeConfigurationTask.kind} is running`);
        }
        const task: ConfigurationTask = {
            id: this.nextConfigurationTaskId++,
            kind,
            generation: this.connectionGeneration,
            restartRequested: false,
        };
        this.activeConfigurationTask = task;
        let retries = 0;
        try {
            while (task.generation === this.connectionGeneration) {
                task.restartRequested = false;
                try {
                    const result = await operation();
                    if (task.restartRequested) throw new ConfigurationTaskRestartError(kind);
                    return result;
                } catch (error) {
                    if (task.generation !== this.connectionGeneration) throw error;
                    const restart = task.restartRequested ||
                        error instanceof ConfigurationTaskRestartError;
                    if (retries >= retryCount) throw error;
                    retries++;
                    if (restart) await this.waitForConfigurationChangeToSettle(task);
                }
            }
            throw new Error("Device disconnected abruptly");
        } finally {
            if (this.activeConfigurationTask?.id === task.id) this.activeConfigurationTask = null;
        }
    }

    private async runReload(generation = this.connectionGeneration): Promise<void> {
        if (generation !== this.connectionGeneration) return;
        if (this.activeConfigurationTask) {
            this.activeConfigurationTask.restartRequested = true;
            return;
        }
        if (this.reloadTimer !== null) window.clearTimeout(this.reloadTimer);
        this.reloadTimer = null;
        this.isReloading = true;
        this.dispatchEvent(new Event("updateDataStart"));
        try {
            await this.runConfigurationTask("read", READ_TASK_RETRY_COUNT,
                                            () => this.read_data(false));
            if (generation === this.connectionGeneration) this.dispatchEvent(new Event("updateData"));
        } catch (error) {
            if (generation === this.connectionGeneration) {
                console.error("Error loading config:", error);
                this.dispatchEvent(new CustomEvent("updateDataError", { detail: { error } }));
            }
        } finally {
            if (generation === this.connectionGeneration) {
                this.isReloading = false;
                this.profileSwitchReloadPending = false;
                this.dispatchEvent(new Event("updateDataEnd"));
            }
        }
    }

    write(report: Uint8Array): number {
        if (report.byteLength !== AMP_FRAME_REPORT_SIZE || report[0] !== AMP_FRAME_PROTO) {
            throw new Error("write() requires one encoded 64-byte AMP v4 Raw HID report");
        }
        void this.sendReport(new Uint8Array(report));
        return report.byteLength;
    }

    read(_buf: Uint8Array): number { throw new Error("Method not implemented."); }
    read_timeout(_buf: Uint8Array, _timeout: number): number { throw new Error("Method not implemented."); }
    prase_buffer(buf: Uint8Array): void { this.decodeFrame(buf); }
    get_connection_state(): boolean { return this.device !== undefined; }
    fetch(): void { void this.request(); }

    async connect(device: HIDDevice): Promise<boolean> {
        if (this.closePromise) await this.closePromise;
        this.device = device;
        const result = device.opened || (await device.open()) === undefined;
        if (result) {
            this.connectionGeneration++;
            this.sessionId = this.allocateSessionId();
            this.nextRequestId = 1;
            this.profileRevisions.clear();
            this.objectRevisions.clear();
            this.consoleSubscribed = false;
            this.debugSubscribed = false;
            this.reloadAfterSave = false;
            device.addEventListener("inputreport", this.handleInputReport);
            navigator.hid.addEventListener("disconnect", this.handleDeviceDisconnect);
            void this.request();
        }
        return result;
    }

    private readonly handleDeviceDisconnect = (event: HIDConnectionEvent): void => {
        if (this.device && event.device === this.device) {
            void this.disconnect();
            this.dispatchEvent(new Event("deviceDisconnected"));
        }
    };

    async disconnect(): Promise<void> {
        this.connectionGeneration++;
        const device = this.device;
        if (device) {
            device.removeEventListener("inputreport", this.handleInputReport);
            navigator.hid.removeEventListener("disconnect", this.handleDeviceDisconnect);
            this.device = undefined;
        }
        if (this.pendingRequest) {
            window.clearTimeout(this.pendingRequest.timer);
            this.pendingRequest.reject(new Error("Device disconnected abruptly"));
            this.pendingRequest = null;
        }
        if (this.reloadTimer !== null) window.clearTimeout(this.reloadTimer);
        this.reloadTimer = null;
        this.isReloading = false;
        this.activeConfigurationTask = null;
        this.profileSwitchReloadPending = false;
        this.reloadAfterSave = false;
        this.requestQueue.clear(new Error("Device disconnected abruptly"));
        this.sessionId = 0;
        if (device?.opened) {
            const promise = device.close().catch(error => console.warn("Failed to close HID device", error));
            this.closePromise = promise;
            await promise;
            if (this.closePromise === promise) this.closePromise = null;
        }
    }

    private objectKey(type: ObjectType, id: number): string {
        return `${type}:${id}`;
    }

    private async openObjectRead(type: ObjectType, id: number): Promise<ObjectMetadata> {
        const request = new Uint8Array(4);
        const view = new DataView(request.buffer);
        view.setUint16(0, type, true);
        view.setUint16(2, id, true);
        const response = await this.enqueueCommand(AmpChannel.Object, ObjectOpcode.OpenRead, request);
        if (response.length !== 14) throw new Error("Invalid OBJECT_OPEN_READ response");
        const resultView = new DataView(response.buffer, response.byteOffset, response.byteLength);
        return {
            transactionId: resultView.getUint16(0, true),
            revision: resultView.getUint32(2, true),
            totalSize: resultView.getUint32(6, true),
            crc32: resultView.getUint32(10, true),
        };
    }

    private async endObjectTransaction(opcode: ObjectOpcode, transactionId: number,
                                       ignoreTaskRestart = false): Promise<void> {
        const request = new Uint8Array(2);
        new DataView(request.buffer).setUint16(0, transactionId, true);
        await this.enqueueCommand(AmpChannel.Object, opcode, request, 1000,
                                  ignoreTaskRestart);
    }

    private async getObject(type: ObjectType, id: number): Promise<Uint8Array> {
        const metadata = await this.openObjectRead(type, id);
        let open = true;
        try {
            const result = new Uint8Array(metadata.totalSize);
            for (let offset = 0; offset < result.length;) {
                const request = new Uint8Array(8);
                const view = new DataView(request.buffer);
                view.setUint16(0, metadata.transactionId, true);
                view.setUint32(2, offset, true);
                const chunkSize = this.negotiatedRxPayload - 4;
                if (chunkSize <= 0) throw new Error("Negotiated receive payload is too small");
                view.setUint16(6, Math.min(chunkSize, result.length - offset), true);
                const response = await this.enqueueCommand(AmpChannel.Object, ObjectOpcode.Read,
                                                           request, 1000);
                if (response.length < 4) throw new Error("Invalid OBJECT_READ response");
                const responseView = new DataView(response.buffer, response.byteOffset,
                                                  response.byteLength);
                const actualOffset = responseView.getUint32(0, true);
                const chunk = response.slice(4);
                if (actualOffset !== offset || chunk.length === 0) {
                    throw new Error(`Object transfer stopped at offset ${offset}`);
                }
                result.set(chunk, offset);
                offset += chunk.length;
            }
            if ((this.capabilities & AMP_CAP_OBJECT_CRC32) !== 0 &&
                crc32(result) !== metadata.crc32) {
                throw new Error("Object CRC32 mismatch");
            }
            await this.endObjectTransaction(ObjectOpcode.CloseRead, metadata.transactionId);
            open = false;
            this.objectRevisions.set(this.objectKey(type, id), metadata.revision);
            if (type === ObjectType.ConfigProfile) this.profileRevisions.set(id, metadata.revision);
            return result;
        } catch (error) {
            if (open) {
                try { await this.endObjectTransaction(ObjectOpcode.Abort, metadata.transactionId, true); }
                catch { /* preserve original error */ }
            }
            throw error;
        }
    }

    private async refreshObjectRevision(type: ObjectType, id: number): Promise<number> {
        const metadata = await this.openObjectRead(type, id);
        await this.endObjectTransaction(ObjectOpcode.CloseRead, metadata.transactionId, true);
        this.objectRevisions.set(this.objectKey(type, id), metadata.revision);
        if (type === ObjectType.ConfigProfile) this.profileRevisions.set(id, metadata.revision);
        return metadata.revision;
    }

    private async setObject(type: ObjectType, id: number, data: Uint8Array,
                            expectedRevision?: number): Promise<number> {
        const revision = expectedRevision ??
            this.objectRevisions.get(this.objectKey(type, id)) ?? 0;
        const request = new Uint8Array(16);
        const view = new DataView(request.buffer);
        view.setUint16(0, type, true);
        view.setUint16(2, id, true);
        view.setUint32(4, revision, true);
        view.setUint32(8, data.length, true);
        view.setUint32(12, (this.capabilities & AMP_CAP_OBJECT_CRC32) !== 0 ?
            crc32(data) : 0, true);
        const opened = await this.enqueueCommand(AmpChannel.Object, ObjectOpcode.OpenWrite,
                                                 request, 2000);
        if (opened.length !== 2) throw new Error("Invalid OBJECT_OPEN_WRITE response");
        const transactionId = new DataView(opened.buffer, opened.byteOffset,
                                           opened.byteLength).getUint16(0, true);
        let open = true;
        try {
            const chunkSize = this.negotiatedTxPayload - 6;
            if (chunkSize <= 0) throw new Error("Negotiated transmit payload is too small");
            for (let offset = 0; offset < data.length; offset += chunkSize) {
                const chunk = data.slice(offset, offset + chunkSize);
                const write = new Uint8Array(6 + chunk.length);
                const writeView = new DataView(write.buffer);
                writeView.setUint16(0, transactionId, true);
                writeView.setUint32(2, offset, true);
                write.set(chunk, 6);
                await this.enqueueCommand(AmpChannel.Object, ObjectOpcode.Write, write, 1000);
            }
            const commit = new Uint8Array(2);
            new DataView(commit.buffer).setUint16(0, transactionId, true);
            const committed = await this.enqueueCommand(AmpChannel.Object,
                                                         ObjectOpcode.Commit, commit, 3000);
            if (committed.length !== 4) throw new Error("Invalid OBJECT_COMMIT response");
            const newRevision = new DataView(committed.buffer, committed.byteOffset,
                                             committed.byteLength).getUint32(0, true);
            open = false;
            this.objectRevisions.set(this.objectKey(type, id), newRevision);
            if (type === ObjectType.ConfigProfile) this.profileRevisions.set(id, newRevision);
            return newRevision;
        } catch (error) {
            if (open) {
                try { await this.endObjectTransaction(ObjectOpcode.Abort, transactionId, true); }
                catch { /* preserve original error */ }
            }
            throw error;
        }
    }

    private recordArray(recordSize: number, count: number, records: Uint8Array): Uint8Array {
        if (records.length !== recordSize * count) throw new Error("Invalid record array size");
        const header = new Uint8Array(8);
        const view = new DataView(header.buffer);
        view.setUint16(0, AMP_CONFIG_RECORD_VERSION, true);
        view.setUint16(2, recordSize, true);
        view.setUint32(4, count, true);
        return concatBytes([header, records]);
    }

    private section(type: ConfigSection, payload: Uint8Array): Uint8Array {
        const header = new Uint8Array(8);
        const view = new DataView(header.buffer);
        view.setUint16(0, type, true);
        view.setUint16(2, 1, true);
        view.setUint32(4, payload.length, true);
        return concatBytes([header, payload]);
    }

    private encodeAdvancedConfig(key: IAdvancedKey): Uint8Array {
        const data = new Uint8Array(ADVANCED_KEY_CONFIG_SIZE);
        const view = new DataView(data.buffer);
        data[0] = key.config.mode;
        data[1] = key.config.calibration_mode;
        const values = [
            key.config.activation_value, key.config.deactivation_value,
            key.config.trigger_distance, key.config.release_distance,
            key.config.trigger_speed, key.config.release_speed,
            key.config.upper_deadzone, key.config.lower_deadzone,
        ];
        values.forEach((value, index) =>
            view.setUint16(2 + index * 2, Math.round(value * 65535), true));
        view.setUint16(18, key.config.upper_bound, true);
        view.setUint16(20, key.config.lower_bound, true);
        return data;
    }

    private decodeAdvancedConfig(index: number, data: Uint8Array): void {
        const key = this.advanced_keys[index];
        if (!key || data.length !== ADVANCED_KEY_CONFIG_SIZE) return;
        const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
        key.config.mode = data[0];
        key.config.calibration_mode = data[1];
        key.config.activation_value = view.getUint16(2, true) / 65535;
        key.config.deactivation_value = view.getUint16(4, true) / 65535;
        key.config.trigger_distance = view.getUint16(6, true) / 65535;
        key.config.release_distance = view.getUint16(8, true) / 65535;
        key.config.trigger_speed = view.getUint16(10, true) / 65535;
        key.config.release_speed = view.getUint16(12, true) / 65535;
        key.config.upper_deadzone = view.getUint16(14, true) / 65535;
        key.config.lower_deadzone = view.getUint16(16, true) / 65535;
        key.config.upper_bound = view.getUint16(18, true);
        key.config.lower_bound = view.getUint16(20, true);
    }

    private keyLocation(id: number): KeyLocation {
        const location = new KeyLocation();
        location.id = id;
        return location;
    }

    private encodeDynamicKeyPayload(index: number, item: IDynamicKey): Uint8Array {
        const data = new Uint8Array(DYNAMIC_KEY_SIZE);
        const view = new DataView(data.buffer);
        const targetId = (target: number): number => {
            const location = item.target_keys_location[target];
            if (!location) throw new Error(`Dynamic key ${index} is missing target key ${target}`);
            return location.id;
        };
        view.setUint32(0, item.type, true);
        switch (item.type) {
            case DynamicKeyType.DynamicKeyStroke: {
                const key = item as DynamicKeyStroke4x4;
                for (let i = 0; i < 4; i++) view.setUint16(4 + i * 2, key.bindings[i], true);
                for (let i = 0; i < 4; i++) data[12 + i] = key.key_control[i];
                view.setUint16(16, Math.round(key.press_begin_distance * 65535), true);
                view.setUint16(18, Math.round(key.press_fully_distance * 65535), true);
                view.setUint16(20, Math.round(key.release_begin_distance * 65535), true);
                view.setUint16(22, Math.round(key.release_fully_distance * 65535), true);
                view.setUint16(24, targetId(0), true);
                break;
            }
            case DynamicKeyType.DynamicKeyModTap: {
                const key = item as DynamicKeyModTap;
                view.setUint16(4, key.bindings[0], true);
                view.setUint16(6, key.bindings[1], true);
                view.setUint32(8, key.duration, true);
                view.setUint16(12, targetId(0), true);
                break;
            }
            case DynamicKeyType.DynamicKeyToggleKey: {
                const key = item as DynamicKeyToggleKey;
                view.setUint16(4, key.bindings[0], true);
                view.setUint16(6, targetId(0), true);
                break;
            }
            case DynamicKeyType.DynamicKeyMutex: {
                const key = item as DynamicKeyMutex;
                view.setUint16(4, key.bindings[0], true);
                view.setUint16(6, key.bindings[1], true);
                view.setUint16(8, targetId(0), true);
                view.setUint16(10, targetId(1), true);
                data[12] = key.mode;
                break;
            }
        }
        return data;
    }

    private decodeDynamicKey(index: number, data: Uint8Array): void {
        if (data.length !== DYNAMIC_KEY_SIZE || index >= this.dynamic_keys.length) return;
        const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
        const type = view.getUint32(0, true);
        let item: IDynamicKey;
        switch (type) {
            case DynamicKeyType.DynamicKeyStroke: {
                const key = new DynamicKeyStroke4x4();
                for (let i = 0; i < 4; i++) key.bindings[i] = view.getUint16(4 + i * 2, true);
                for (let i = 0; i < 4; i++) key.key_control[i] = data[12 + i];
                key.press_begin_distance = view.getUint16(16, true) / 65535;
                key.press_fully_distance = view.getUint16(18, true) / 65535;
                key.release_begin_distance = view.getUint16(20, true) / 65535;
                key.release_fully_distance = view.getUint16(22, true) / 65535;
                key.target_keys_location = [this.keyLocation(view.getUint16(24, true))];
                item = key;
                break;
            }
            case DynamicKeyType.DynamicKeyModTap: {
                const key = new DynamicKeyModTap();
                key.bindings[0] = view.getUint16(4, true);
                key.bindings[1] = view.getUint16(6, true);
                key.duration = view.getUint32(8, true);
                key.target_keys_location = [this.keyLocation(view.getUint16(12, true))];
                item = key;
                break;
            }
            case DynamicKeyType.DynamicKeyToggleKey: {
                const key = new DynamicKeyToggleKey();
                key.bindings[0] = view.getUint16(4, true);
                key.target_keys_location = [this.keyLocation(view.getUint16(6, true))];
                item = key;
                break;
            }
            case DynamicKeyType.DynamicKeyMutex: {
                const key = new DynamicKeyMutex();
                key.bindings[0] = view.getUint16(4, true);
                key.bindings[1] = view.getUint16(6, true);
                key.target_keys_location = [
                    this.keyLocation(view.getUint16(8, true)),
                    this.keyLocation(view.getUint16(10, true)),
                ];
                key.mode = data[12];
                item = key;
                break;
            }
            default:
                item = new DynamicKey();
                break;
        }
        this.dynamic_keys[index] = item;
    }

    private encodeConfigDocument(profileId: number): Uint8Array {
        let flags = 0;
        if (this.config.nkro) flags |= 1 << KeyboardConfigCode.KeyboardConfigNkro;
        if (this.config.winlock) flags |= 1 << KeyboardConfigCode.KeyboardConfigWinlock;
        if (this.config.continuous_poll) flags |= 1 << KeyboardConfigCode.KeyboardConfigContinousPoll;
        if (this.config.enable_report) flags |= 1 << KeyboardConfigCode.KeyboardConfigEnableReport;
        const general = this.section(ConfigSection.General,
                                     new Uint8Array([flags, 0, 0, 0]));

        const advancedRecords = concatBytes(
            this.advanced_keys.map(key => this.encodeAdvancedConfig(key)),
        );
        const advanced = this.section(
            ConfigSection.AdvancedKeys,
            this.recordArray(ADVANCED_KEY_CONFIG_SIZE, this.advanced_keys.length,
                             advancedRecords),
        );

        const flattenedKeymap = this.keymap.flat();
        const keymapRecords = new Uint8Array(flattenedKeymap.length * 2);
        const keymapView = new DataView(keymapRecords.buffer);
        flattenedKeymap.forEach((keycode, index) => keymapView.setUint16(index * 2, keycode, true));
        const keymap = this.section(
            ConfigSection.Keymap,
            this.recordArray(2, flattenedKeymap.length, keymapRecords),
        );

        const sections = [general, advanced, keymap];
        if (this.feature.rgb_flag) {
            const base = new Uint8Array(RGB_BASE_SIZE);
            const baseView = new DataView(base.buffer);
            base[0] = this.rgb_base_config.mode;
            base[1] = this.rgb_base_config.rgb.red;
            base[2] = this.rgb_base_config.rgb.green;
            base[3] = this.rgb_base_config.rgb.blue;
            base[4] = this.rgb_base_config.secondary_rgb.red;
            base[5] = this.rgb_base_config.secondary_rgb.green;
            base[6] = this.rgb_base_config.secondary_rgb.blue;
            baseView.setInt16(7, this.rgb_base_config.speed, true);
            baseView.setUint16(9, this.rgb_base_config.direction, true);
            base[11] = this.rgb_base_config.density;
            base[12] = this.rgb_base_config.brightness;
            const records = new Uint8Array(this.rgb_configs.length * RGB_CONFIG_SIZE);
            const recordsView = new DataView(records.buffer);
            this.rgb_configs.forEach((config, index) => {
                const offset = index * RGB_CONFIG_SIZE;
                records[offset] = config.mode;
                records[offset + 1] = config.rgb.red;
                records[offset + 2] = config.rgb.green;
                records[offset + 3] = config.rgb.blue;
                recordsView.setInt16(offset + 4, config.speed, true);
            });
            sections.push(this.section(
                ConfigSection.Rgb,
                concatBytes([base, this.recordArray(RGB_CONFIG_SIZE,
                    this.rgb_configs.length, records)]),
            ));
        }

        if (this.dynamic_keys.length > 0) {
            const records: Uint8Array[] = [];
            this.dynamic_keys.forEach((item, index) => {
                const payload = this.encodeDynamicKeyPayload(index, item);
                const header = new Uint8Array(8);
                const view = new DataView(header.buffer);
                view.setUint16(0, index, true);
                view.setUint16(2, item.type, true);
                view.setUint16(4, 1, true);
                view.setUint16(6, payload.length, true);
                records.push(header, payload);
            });
            sections.push(this.section(ConfigSection.DynamicKeys, concatBytes(records)));
        }

        if (this.macros.length > 0) {
            const actionCount = this.macros.reduce((sum, macro) => sum + macro.length, 0);
            const records = new Uint8Array(actionCount * MACRO_ACTION_SIZE);
            const view = new DataView(records.buffer);
            let record = 0;
            for (const macro of this.macros) {
                for (const action of macro) {
                    const offset = record++ * MACRO_ACTION_SIZE;
                    view.setUint32(offset, action.delay, true);
                    view.setUint16(offset + 4, action.event.key_id, true);
                    records[offset + 6] = action.event.is_virtual ? 1 : 0;
                    records[offset + 7] = action.event.event;
                    view.setUint16(offset + 8, action.event.keycode, true);
                }
            }
            sections.push(this.section(
                ConfigSection.Macros,
                this.recordArray(MACRO_ACTION_SIZE, actionCount, records),
            ));
        }

        const header = new Uint8Array(12);
        const headerView = new DataView(header.buffer);
        headerView.setUint32(0, AMP_CONFIG_MAGIC, true);
        headerView.setUint16(4, AMP_CONFIG_SCHEMA_VERSION, true);
        headerView.setUint16(6, profileId, true);
        headerView.setUint32(8, sections.length, true);
        return concatBytes([header, ...sections]);
    }

    private parseRecordArray(payload: Uint8Array, expectedSize: number): {
        count: number;
        size: number;
        records: Uint8Array;
    } {
        if (payload.length < 8) throw new Error("Truncated config record array");
        const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
        const version = view.getUint16(0, true);
        const size = view.getUint16(2, true);
        const count = view.getUint32(4, true);
        if (version < 1 || size < expectedSize || 8 + size * count !== payload.length) {
            throw new Error("Unsupported config record array");
        }
        return { count, size, records: payload.slice(8) };
    }

    private decodeConfigDocument(document: Uint8Array, expectedProfile: number): void {
        if (document.length < 12) throw new Error("Truncated config document");
        const view = new DataView(document.buffer, document.byteOffset, document.byteLength);
        if (view.getUint32(0, true) !== AMP_CONFIG_MAGIC ||
            view.getUint16(4, true) !== AMP_CONFIG_SCHEMA_VERSION ||
            view.getUint16(6, true) !== expectedProfile) {
            throw new Error("Unsupported config document");
        }
        const sectionCount = view.getUint32(8, true);
        let offset = 12;
        for (let sectionIndex = 0; sectionIndex < sectionCount; sectionIndex++) {
            if (offset + 8 > document.length) throw new Error("Truncated config section");
            const type = view.getUint16(offset, true);
            const version = view.getUint16(offset + 2, true);
            const length = view.getUint32(offset + 4, true);
            offset += 8;
            if (offset + length > document.length) throw new Error("Invalid config section length");
            const payload = document.slice(offset, offset + length);
            offset += length;
            if (version !== 1) continue;

            if (type === ConfigSection.General && payload.length >= 4) {
                const flags = payload[0];
                this.config.nkro = (flags & (1 << KeyboardConfigCode.KeyboardConfigNkro)) !== 0;
                this.config.winlock = (flags & (1 << KeyboardConfigCode.KeyboardConfigWinlock)) !== 0;
                this.config.continuous_poll =
                    (flags & (1 << KeyboardConfigCode.KeyboardConfigContinousPoll)) !== 0;
                this.config.enable_report =
                    (flags & (1 << KeyboardConfigCode.KeyboardConfigEnableReport)) !== 0;
            } else if (type === ConfigSection.AdvancedKeys) {
                const array = this.parseRecordArray(payload, ADVANCED_KEY_CONFIG_SIZE);
                for (let index = 0; index < Math.min(array.count, this.advanced_keys.length); index++) {
                    this.decodeAdvancedConfig(index, array.records.slice(
                        index * array.size,
                        index * array.size + ADVANCED_KEY_CONFIG_SIZE,
                    ));
                }
            } else if (type === ConfigSection.Keymap) {
                const array = this.parseRecordArray(payload, 2);
                const recordsView = new DataView(array.records.buffer,
                                                 array.records.byteOffset,
                                                 array.records.byteLength);
                let record = 0;
                for (const layer of this.keymap) {
                    for (let key = 0; key < layer.length && record < array.count; key++) {
                        layer[key] = recordsView.getUint16(record++ * array.size, true);
                    }
                }
            } else if (type === ConfigSection.Rgb && payload.length >= RGB_BASE_SIZE + 8) {
                const baseView = new DataView(payload.buffer, payload.byteOffset, RGB_BASE_SIZE);
                this.rgb_base_config.mode = payload[0];
                this.rgb_base_config.rgb = { red: payload[1], green: payload[2], blue: payload[3] };
                this.rgb_base_config.secondary_rgb = {
                    red: payload[4], green: payload[5], blue: payload[6],
                };
                this.rgb_base_config.speed = baseView.getInt16(7, true);
                this.rgb_base_config.direction = baseView.getUint16(9, true);
                this.rgb_base_config.density = payload[11];
                this.rgb_base_config.brightness = payload[12];
                const array = this.parseRecordArray(payload.slice(RGB_BASE_SIZE), RGB_CONFIG_SIZE);
                const recordsView = new DataView(array.records.buffer,
                                                 array.records.byteOffset,
                                                 array.records.byteLength);
                for (let index = 0; index < Math.min(array.count, this.rgb_configs.length); index++) {
                    const recordOffset = index * array.size;
                    this.rgb_configs[index].mode = array.records[recordOffset];
                    this.rgb_configs[index].rgb = {
                        red: array.records[recordOffset + 1],
                        green: array.records[recordOffset + 2],
                        blue: array.records[recordOffset + 3],
                    };
                    this.rgb_configs[index].speed = recordsView.getInt16(recordOffset + 4, true);
                }
            } else if (type === ConfigSection.DynamicKeys) {
                let recordOffset = 0;
                while (recordOffset < payload.length) {
                    if (recordOffset + 8 > payload.length) throw new Error("Truncated DynamicKey record");
                    const recordView = new DataView(payload.buffer,
                                                    payload.byteOffset + recordOffset,
                                                    payload.length - recordOffset);
                    const index = recordView.getUint16(0, true);
                    const recordVersion = recordView.getUint16(4, true);
                    const payloadLength = recordView.getUint16(6, true);
                    recordOffset += 8;
                    if (recordOffset + payloadLength > payload.length) {
                        throw new Error("Invalid DynamicKey record length");
                    }
                    if (recordVersion === 1 && payloadLength >= DYNAMIC_KEY_SIZE) {
                        this.decodeDynamicKey(index,
                            payload.slice(recordOffset, recordOffset + DYNAMIC_KEY_SIZE));
                    }
                    recordOffset += payloadLength;
                }
            } else if (type === ConfigSection.Macros) {
                const array = this.parseRecordArray(payload, MACRO_ACTION_SIZE);
                const recordsView = new DataView(array.records.buffer,
                                                 array.records.byteOffset,
                                                 array.records.byteLength);
                let record = 0;
                for (let macro = 0; macro < this.macros.length; macro++) {
                    for (let index = 0;
                         index < this.macros[macro].length && record < array.count;
                         index++) {
                        const recordOffset = record++ * array.size;
                        this.macros[macro][index] = {
                            delay: recordsView.getUint32(recordOffset, true),
                            event: {
                                key_id: recordsView.getUint16(recordOffset + 4, true),
                                is_virtual: array.records[recordOffset + 6] !== 0,
                                event: array.records[recordOffset + 7],
                                keycode: recordsView.getUint16(recordOffset + 8, true),
                            },
                        };
                    }
                }
            }
        }
        if (offset !== document.length) throw new Error("Trailing config document data");
    }

    private async readConfigObject(): Promise<void> {
        const document = await this.getObject(ObjectType.ConfigProfile, this.profile_index);
        this.decodeConfigDocument(document, this.profile_index);
    }

    private async writeConfigObject(profileId = this.profile_index): Promise<void> {
        const document = this.encodeConfigDocument(profileId);
        const expected = this.profileRevisions.get(profileId) ?? 0;
        try {
            await this.setObject(ObjectType.ConfigProfile, profileId, document, expected);
        } catch (error) {
            if (error instanceof AmpDeviceError && error.status === AmpStatus.StaleRevision) {
                await this.refreshObjectRevision(ObjectType.ConfigProfile, profileId);
                throw new ConfigurationTaskRestartError("save");
            }
            throw error;
        }
    }

    async save(): Promise<void> {
        const generation = this.connectionGeneration;
        const profileId = this.profile_index;
        try {
            await this.runConfigurationTask("save", SAVE_TASK_RETRY_COUNT, async () => {
                await this.writeConfigObject(profileId);
                if (this.feature.script_level !== ScriptLevel.Disable) {
                    await this.write_script_source(this.script_source);
                    if (this.feature.script_level === ScriptLevel.AOT) {
                        await this.write_script_bytecode(this.script_bytecode);
                    }
                }
            });
        } finally {
            if (generation === this.connectionGeneration && this.reloadAfterSave) {
                this.reloadAfterSave = false;
                this.scheduleReload();
            }
        }
    }

    private async sendEvent(event: number, keycode: number, id = 0,
                            isVirtual = true, useKeymap = false): Promise<void> {
        const payload = new Uint8Array(7);
        const view = new DataView(payload.buffer);
        payload[0] = event;
        view.setUint16(1, keycode, true);
        view.setUint16(3, id, true);
        payload[5] = isVirtual ? 1 : 0;
        payload[6] = useKeymap ? 1 : 0;
        await this.enqueueCommand(AmpChannel.Control, ControlOpcode.KeyEvent, payload, 1000);
    }

    flash(): void { void this.sendEvent(0x03, Keycode.KeyboardOperation | (KeyboardKeycode.KeyboardSave << 8)); }
    calibrate(): void { void this.sendEvent(0x01, Keycode.KeyboardOperation | (KeyboardKeycode.KeyboardCalibrate << 8)); }
    system_reset(): void { void this.sendEvent(0x03, Keycode.KeyboardOperation | (KeyboardKeycode.KeyboardReboot << 8)); }
    factory_reset(): void { void this.sendEvent(0x03, Keycode.KeyboardOperation | (KeyboardKeycode.KeyboardFactoryReset << 8)); }
    enter_bootloader(): void { void this.sendEvent(0x03, Keycode.KeyboardOperation | (KeyboardKeycode.KeyboardBootloader << 8)); }

    async read_data(dispatchUpdate = true): Promise<void> {
        const generation = this.connectionGeneration;
        await this.readConfigObject();
        if (this.feature.script_level !== ScriptLevel.Disable) {
            await this.read_script_source();
            if (this.feature.script_level === ScriptLevel.AOT) await this.read_script_bytecode();
        }
        await this.write_config();
        if (dispatchUpdate && generation === this.connectionGeneration) {
            this.dispatchEvent(new Event("updateData"));
        }
    }

    private applyHello(payload: Uint8Array): void {
        if (payload.length !== AMP_FRAME_PAYLOAD_SIZE) throw new Error("Invalid HELLO response");
        const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
        this.negotiatedTxPayload = Math.min(view.getUint16(0, true), AMP_FRAME_PAYLOAD_SIZE);
        this.negotiatedRxPayload = Math.min(view.getUint16(2, true), AMP_FRAME_PAYLOAD_SIZE);
        this.capabilities = view.getUint32(4, true);
        this.profile_index = view.getUint16(12, true);
        this.profile_number = view.getUint16(14, true);
        this.firmware_version.major = view.getUint16(16, true);
        this.firmware_version.minor = view.getUint16(18, true);
        this.firmware_version.patch = view.getUint16(20, true);
        const infoLength = Math.min(payload[38], 13);
        this.firmware_version.info = this.consoleDecoder
            .decode(payload.slice(39, 39 + infoLength)).replace(/\0/g, "");
        if ((this.capabilities & AMP_CAP_SCRIPT_BYTECODE) !== 0) {
            this.feature.script_level = ScriptLevel.AOT;
        } else if ((this.capabilities & AMP_CAP_SCRIPT_SOURCE) !== 0) {
            this.feature.script_level = ScriptLevel.JIT;
        } else {
            this.feature.script_level = ScriptLevel.Disable;
        }
    }

    private async hello(): Promise<void> {
        const payload = new Uint8Array(8);
        const view = new DataView(payload.buffer);
        view.setUint16(0, AMP_FRAME_PAYLOAD_SIZE, true);
        view.setUint16(2, AMP_FRAME_PAYLOAD_SIZE, true);
        view.setUint32(4, 0, true);
        this.applyHello(await this.enqueueCommand(AmpChannel.Control,
                                                  ControlOpcode.Hello, payload, 1500, true));
    }

    async request(): Promise<void> {
        const generation = this.connectionGeneration;
        let reloadStarted = false;
        try {
            await this.hello();
            if (generation !== this.connectionGeneration) return;
            reloadStarted = true;
            await this.runReload(generation);
        } catch (error) {
            if (generation === this.connectionGeneration) {
                console.error("Error loading config:", error);
                this.dispatchEvent(new CustomEvent("updateDataError", { detail: { error } }));
            }
        } finally {
            if (generation === this.connectionGeneration && !reloadStarted) {
                this.profileSwitchReloadPending = false;
                this.dispatchEvent(new Event("updateDataEnd"));
            }
        }
    }

    private shouldSkipDebugRequest(): boolean {
        return this.activeConfigurationTask !== null || this.isReloading ||
            this.reloadTimer !== null || this.profileSwitchReloadPending;
    }

    private applyDebugData(payload: Uint8Array): void {
        if (payload.length < 9) return;
        const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
        const count = payload[8];
        if (payload.length !== 9 + count * DEBUG_ITEM_SIZE) return;
        const updatedKeys: number[] = [];
        for (let index = 0; index < count; index++) {
            const offset = 9 + index * DEBUG_ITEM_SIZE;
            const keyIndex = view.getUint16(offset, true);
            const key = this.advanced_keys[keyIndex];
            updatedKeys.push(keyIndex);
            if (!key) continue;
            key.state = payload[offset + 2] !== 0;
            key.report_state = payload[offset + 3] !== 0;
            key.value = view.getUint16(offset + 4, true) / 65535;
            key.raw = view.getUint16(offset + 6, true);
            key.filtered_raw = view.getUint16(offset + 8, true);
        }
        if (updatedKeys.length > 0) {
            this.dispatchEvent(new CustomEvent("updateDebugData", {
                detail: { tick: view.getUint32(4, true), updated_keys: updatedKeys },
            }));
        }
    }

    private async requestDebugIds(ids: number[]): Promise<void> {
        if (this.shouldSkipDebugRequest() || this.isDebugRequestRunning) return;
        this.isDebugRequestRunning = true;
        try {
            const keysPerPacket = Math.min(
                Math.floor((this.negotiatedTxPayload - 1) / 2),
                Math.floor((this.negotiatedRxPayload - 9) / DEBUG_ITEM_SIZE),
            );
            if (keysPerPacket <= 0) throw new Error("Negotiated payload is too small for debug data");
            for (let start = 0; start < ids.length; start += keysPerPacket) {
                const page = ids.slice(start, start + keysPerPacket);
                const payload = new Uint8Array(1 + page.length * 2);
                const view = new DataView(payload.buffer);
                payload[0] = page.length;
                page.forEach((id, index) => view.setUint16(1 + index * 2, id, true));
                this.applyDebugData(await this.enqueueCommand(
                    AmpChannel.Debug, DebugOpcode.Sample, payload,
                    this.debugRequestTimeoutMs,
                ));
            }
        } catch (error) {
            const now = Date.now();
            if (now - this.lastDebugTimeoutWarningAt > 2000) {
                this.lastDebugTimeoutWarningAt = now;
                console.warn("Debug request disrupted, skipping current frame:", error);
            }
        } finally {
            this.isDebugRequestRunning = false;
        }
    }

    async request_debug(): Promise<void> {
        await this.requestDebugIds(this.advanced_keys.map((_key, index) => index));
    }

    async request_debug_at(ids: number[]): Promise<void> {
        await this.requestDebugIds(ids);
    }

    start_debug(): void {
        this.config.debug = true;
        const payload = new Uint8Array([0]);
        void this.enqueueCommand(AmpChannel.Debug, DebugOpcode.Subscribe, payload)
            .then(() => { this.debugSubscribed = true; });
    }

    stop_debug(): void {
        this.config.debug = false;
        void this.enqueueCommand(AmpChannel.Debug, DebugOpcode.Unsubscribe)
            .then(() => { this.debugSubscribed = false; });
    }

    async write_config(): Promise<void> {
        if (this.config.console !== this.consoleSubscribed) {
            await this.enqueueCommand(
                AmpChannel.Console,
                this.config.console ? ConsoleOpcode.Subscribe : ConsoleOpcode.Unsubscribe,
            );
            this.consoleSubscribed = this.config.console;
        }
        if (this.config.debug !== this.debugSubscribed) {
            if (this.config.debug) {
                await this.enqueueCommand(AmpChannel.Debug, DebugOpcode.Subscribe,
                                          new Uint8Array([0]));
            } else {
                await this.enqueueCommand(AmpChannel.Debug, DebugOpcode.Unsubscribe);
            }
            this.debugSubscribed = this.config.debug;
        }
    }

    async read_config(): Promise<void> { await this.readConfigObject(); }
    async write_advanced_keys(): Promise<void> { await this.writeConfigObject(); }
    async read_advanced_keys(): Promise<void> { await this.readConfigObject(); }
    async write_rgb_configs(): Promise<void> { await this.writeConfigObject(); }
    async read_rgb_configs(): Promise<void> { await this.readConfigObject(); }
    async write_keymap(): Promise<void> { await this.writeConfigObject(); }
    async read_keymap(): Promise<void> { await this.readConfigObject(); }
    async write_dynamic_keys(): Promise<void> { await this.writeConfigObject(); }
    async read_dynamic_keys(): Promise<void> { await this.readConfigObject(); }
    async write_macros(): Promise<void> { await this.writeConfigObject(); }
    async read_macros(): Promise<void> { await this.readConfigObject(); }
    async read_config_index(): Promise<void> { /* HELLO and profile events own this state. */ }

    async send_advanced_key_packet(index: number, advancedKey: IAdvancedKey): Promise<void> {
        this.advanced_keys[index] = advancedKey;
        await this.writeConfigObject();
    }

    async send_keymap_packet(layer: number, start: number, length: number,
                             keymap: number[]): Promise<void> {
        this.keymap[layer].splice(start, length, ...keymap.slice(0, length));
        await this.writeConfigObject();
    }

    async send_dynamic_key_packet(index: number, dynamicKey: IDynamicKey): Promise<void> {
        this.dynamic_keys[index] = dynamicKey;
        await this.writeConfigObject();
    }

    async send_rgb_base_packet(config: IRGBBaseConfig): Promise<void> {
        this.rgb_base_config = config;
        await this.writeConfigObject();
    }

    async send_rgb_packet(index: number, config: IRGBConfig): Promise<void> {
        this.rgb_configs[index] = config;
        await this.writeConfigObject();
    }

    get_profile_num(): number { return this.profile_number; }
    get_profile_index(): number { return this.profile_index; }

    async set_profile_index(index: number): Promise<void> {
        const payload = new Uint8Array(2);
        new DataView(payload.buffer).setUint16(0, index, true);
        this.profileSwitchReloadPending = true;
        try {
            const response = await this.enqueueCommand(AmpChannel.Config,
                                                       ConfigOpcode.ActivateProfile,
                                                       payload, 3000);
            if (response.length !== 6) throw new Error("Invalid profile activation response");
            this.profile_index = new DataView(response.buffer, response.byteOffset,
                                              response.byteLength).getUint16(0, true);
            this.configurationChangeRevision++;
            this.scheduleReload();
        } catch (error) {
            this.profileSwitchReloadPending = false;
            throw error;
        }
    }

    async request_version(): Promise<FirmwareVersion | null> {
        try {
            if (!this.sessionId) return null;
            await this.hello();
            return this.firmware_version;
        } catch (error) {
            console.error("Failed to establish AMP session", error);
            return null;
        }
    }

    get_firmware_version(): FirmwareVersion { return this.firmware_version; }
    get_macros(): IMacroAction[][] { return this.macros; }
    set_macros(macros: IMacroAction[][]): void { this.macros = macros; }
    get_readme_markdown(): string { return "Powered by libamp"; }
    get_feature(): IFeature { return this.feature; }

    async write_script_source(sourceCode: string): Promise<void> {
        const encoded = new TextEncoder().encode(sourceCode);
        const terminated = new Uint8Array(encoded.length + 1);
        terminated.set(encoded);
        await this.setObject(ObjectType.ScriptSource, 0, terminated);
    }

    async read_script_source(): Promise<void> {
        const data = await this.getObject(ObjectType.ScriptSource, 0);
        let length = data.length;
        for (let index = 0; index < data.length; index++) {
            if (data[index] === 0 || data[index] === 0xff) {
                length = index;
                break;
            }
        }
        this.script_source = new TextDecoder().decode(data.slice(0, length));
    }

    async write_script_bytecode(bytecode: Uint8Array): Promise<void> {
        await this.setObject(ObjectType.ScriptBytecode, 0, bytecode);
    }

    async read_script_bytecode(): Promise<void> {
        this.script_bytecode = await this.getObject(ObjectType.ScriptBytecode, 0);
    }

    get_script_source(): string { return this.script_source; }
    set_script_source(script: string): void { this.script_source = script; }
    get_script_bytecode(): Uint8Array { return this.script_bytecode; }
    set_script_bytecode(bytecode: Uint8Array): void { this.script_bytecode = bytecode; }

    async emit(event: KeyboardKeyEvent, useKeymap: boolean): Promise<void> {
        await this.sendEvent(event.event, event.keycode, event.key_id,
                             event.is_virtual, useKeymap);
    }
}
