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

enum PacketCode {
    Event = 0x00,
    Set = 0x01,
    Get = 0x02,
    Log = 0x03,
    LargeSet = 0x04,
    LargeGet = 0x05,
    User = 0xFF,
}

enum PacketData {
    Version = 0x00,
    AdvancedKey = 0x01,
    Keymap = 0x02,
    RgbBaseConfig = 0x03,
    RgbConfig = 0x04,
    DynamicKey = 0x05,
    ProfileIndex = 0x06,
    Config = 0x07,
    Debug = 0x08,
    Report = 0x09,
    Macro = 0x0A,
    Feature = 0x0B,
    ScriptSource = 0x0C,
    ScriptBytecode = 0x0D,
}

enum LargeDataCmd {
    Start = 0x00,
    Payload = 0x01,
    End = 0x02,
    Abort = 0x03,
}

enum AmpChannel {
    Control = 0,
    Debug = 1,
    Console = 2,
    Large = 3,
    NexusCtrl = 4,
    User = 15,
}

enum AmpFrameFlag {
    ReqAck = 0x01,
    Resp = 0x02,
}

enum AmpStatus {
    Ok = 0,
    Unsupported = 1,
    InvalidArgument = 2,
    Busy = 3,
    IoError = 4,
    InvalidState = 5,
}

const AMP_FRAME_PROTO = 0x41;
const AMP_FRAME_REPORT_SIZE = 64;
const AMP_FRAME_HEADER_SIZE = 6;
const AMP_FRAME_BODY_SIZE = AMP_FRAME_REPORT_SIZE - AMP_FRAME_HEADER_SIZE;

const ADVANCED_KEY_ITEM_SIZE = 24;
const ADVANCED_KEYS_PER_PACKET = 2;
const KEYMAP_KEYS_PER_PACKET = 27;
const RGB_ITEM_SIZE = 8;
const RGB_KEYS_PER_PACKET = 7;
const DEBUG_ITEM_SIZE = 10;
const DEBUG_KEYS_PER_PACKET = 5;
const MACRO_ACTION_SIZE = 12;
const MACRO_ACTIONS_PER_PACKET = 4;
const LARGE_DATA_CHUNK_SIZE = 52;
const CONSOLE_DATA_SIZE = 57;
const DYNAMIC_KEY_DATA_OFFSET = 2;
const REQUEST_TIMEOUT_MS = 2000;
const READ_TASK_RETRY_COUNT = 2;
const SAVE_TASK_RETRY_COUNT = 2;
const CONFIGURATION_CHANGE_SETTLE_TIMEOUT_MS = 1000;

type ConfigurationTaskKind = "read" | "save";

interface ConfigurationTask {
    id: number;
    kind: ConfigurationTaskKind;
    generation: number;
    restartRequested: boolean;
}

class ConfigurationTaskRestartError extends Error {
    constructor(kind: ConfigurationTaskKind) {
        super(`${kind} configuration task was invalidated`);
        this.name = "ConfigurationTaskRestartError";
    }
}

interface AmpFrame {
    channel: number;
    flags: number;
    seq: number;
    code: number;
    type: number;
    status: number;
    body: Uint8Array;
}

interface PendingRequest {
    resolve: (frame: AmpFrame) => void;
    reject: (reason: unknown) => void;
    seq: number;
    channel: number;
    code: number;
    type: number;
    generation: number;
    timer: number;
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
            this.queue.push({
                task,
                resolve: resolve as (value: unknown) => void,
                reject,
            });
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
        polling_rate: 1000
    };
    script_source = "";
    script_bytecode: Uint8Array<ArrayBufferLike> = new Uint8Array();

    private pendingRequest: PendingRequest | null = null;
    private readonly requestQueue = new RequestQueue();
    private readonly consoleDecoder = new TextDecoder();
    private nextSeq = 1;
    private connectionGeneration = 0;
    private closePromise: Promise<void> | null = null;
    private reloadTimer: number | null = null;
    private isReloading = false;
    private activeConfigurationTask: ConfigurationTask | null = null;
    private nextConfigurationTaskId = 1;
    private configurationChangeRevision = 0;
    private profileSwitchReloadPending = false;
    private isDebugRequestRunning = false;
    private lastDebugTimeoutWarningAt = 0;
    private readonly reloadDebounceMs = 100;
    private readonly debugRequestTimeoutMs = 500;

    private readonly handleInputReport = (event: HIDInputReportEvent): void => {
        const report = new Uint8Array(
            event.data.buffer,
            event.data.byteOffset,
            event.data.byteLength,
        );
        const frame = this.decodeFrame(report);
        if (!frame) return;

        if ((frame.flags & AmpFrameFlag.Resp) !== 0 && frame.seq !== 0) {
            const pending = this.pendingRequest;
            if (pending &&
                pending.generation === this.connectionGeneration &&
                pending.seq === frame.seq &&
                pending.channel === frame.channel &&
                pending.code === frame.code &&
                pending.type === frame.type) {
                window.clearTimeout(pending.timer);
                this.pendingRequest = null;
                if (frame.status !== AmpStatus.Ok) {
                    pending.reject(new Error(
                        `Device returned status ${frame.status} for seq ${frame.seq}, ` +
                        `code ${frame.code}, type ${frame.type}`,
                    ));
                } else {
                    pending.resolve(frame);
                }
                return;
            }
        }

        if (frame.channel === AmpChannel.Console && frame.code === PacketCode.Log) {
            const length = Math.min(frame.body[0], CONSOLE_DATA_SIZE);
            const data = frame.body.slice(1, 1 + length);
            this.dispatchEvent(new CustomEvent("consoleData", {
                detail: { text: this.consoleDecoder.decode(data, { stream: true }), data },
            }));
            return;
        }

        if (this.isVersionNotificationFrame(frame)) {
            this.handleVersionNotification(frame.body);
            return;
        }

        this.packet_process(frame.code, frame.type, frame.body);
    };

    constructor() {
        super();
        this.device = undefined;
    }

    private channelForPacket(code: number, type: number): AmpChannel {
        if (code === PacketCode.LargeSet || code === PacketCode.LargeGet) return AmpChannel.Large;
        if ((code === PacketCode.Get || code === PacketCode.Set) && type === PacketData.Debug) return AmpChannel.Debug;
        if (code === PacketCode.Log) return AmpChannel.Console;
        if (code === PacketCode.User) return AmpChannel.User;
        return AmpChannel.Control;
    }

    private makeReport(
        code: number,
        type: number,
        body: Uint8Array,
        flags: number,
        seq: number,
        channel = this.channelForPacket(code, type),
        status = AmpStatus.Ok,
    ): Uint8Array {
        const report = new Uint8Array(AMP_FRAME_REPORT_SIZE);
        report[0] = AMP_FRAME_PROTO;
        report[1] = ((channel & 0x0F) << 4) | (flags & 0x0F);
        report[2] = seq;
        report[3] = code;
        report[4] = type;
        report[5] = status;
        report.set(body.subarray(0, AMP_FRAME_BODY_SIZE), AMP_FRAME_HEADER_SIZE);
        return report;
    }

    private decodeFrame(data: Uint8Array): AmpFrame | null {
        if (data.byteLength < AMP_FRAME_REPORT_SIZE || data[0] !== AMP_FRAME_PROTO) {
            console.warn("[AmpFrame] Dropped non-V3 report", data);
            return null;
        }
        return {
            channel: data[1] >> 4,
            flags: data[1] & 0x0F,
            seq: data[2],
            code: data[3],
            type: data[4],
            status: data[5],
            body: data.slice(AMP_FRAME_HEADER_SIZE, AMP_FRAME_REPORT_SIZE),
        };
    }

    private allocateSeq(): number {
        const seq = this.nextSeq;
        this.nextSeq = (this.nextSeq + 1) & 0xFF;
        if (this.nextSeq === 0) this.nextSeq = 1;
        return seq;
    }

    private async sendReport(report: Uint8Array): Promise<void> {
        if (!this.device || !this.device.opened) throw new Error("Device is not connected");
        await this.device.sendReport(0, report as BufferSource);
    }

    private async sendAndWait(
        code: number,
        type: number,
        body: Uint8Array,
        timeout = REQUEST_TIMEOUT_MS,
    ): Promise<Uint8Array> {
        const seq = this.allocateSeq();
        const generation = this.connectionGeneration;
        const channel = this.channelForPacket(code, type);
        const report = this.makeReport(code, type, body, AmpFrameFlag.ReqAck, seq, channel);
        return new Promise<Uint8Array>((resolve, reject) => {
            const timer = window.setTimeout(() => {
                if (this.pendingRequest?.seq === seq &&
                    this.pendingRequest.generation === generation) {
                    this.pendingRequest = null;
                    reject(new Error(`Timeout waiting for seq ${seq}, code ${code}, type ${type}`));
                }
            }, timeout);
            this.pendingRequest = {
                resolve: frame => resolve(frame.body),
                reject,
                seq,
                channel,
                code,
                type,
                generation,
                timer,
            };
            void this.sendReport(report).catch(error => {
                window.clearTimeout(timer);
                if (this.pendingRequest?.seq === seq &&
                    this.pendingRequest.generation === generation) {
                    this.pendingRequest = null;
                }
                reject(error);
            });
        });
    }

    private async enqueueCommand(
        code: number,
        type: number,
        body: Uint8Array = new Uint8Array(AMP_FRAME_BODY_SIZE),
        timeout = REQUEST_TIMEOUT_MS,
        ignoreTaskRestart = false,
    ): Promise<Uint8Array> {
        const task = ignoreTaskRestart ? null : this.activeConfigurationTask;
        if (task?.restartRequested) throw new ConfigurationTaskRestartError(task.kind);
        const bodyCopy = new Uint8Array(AMP_FRAME_BODY_SIZE);
        bodyCopy.set(body.subarray(0, AMP_FRAME_BODY_SIZE));
        const response = await this.requestQueue.add(() => this.sendAndWait(code, type, bodyCopy, timeout));
        if (task?.restartRequested) throw new ConfigurationTaskRestartError(task.kind);
        return response;
    }

    private isVersionNotificationFrame(frame: AmpFrame): boolean {
        return frame.seq === 0 &&
            (frame.flags & AmpFrameFlag.Resp) === 0 &&
            frame.channel === AmpChannel.Control &&
            frame.code === PacketCode.Get &&
            frame.type === PacketData.Version;
    }

    private isSupportedFirmwareVersion(): boolean {
        return this.firmware_version.major === 0 && this.firmware_version.minor === 1;
    }

    private handleVersionNotification(body: Uint8Array): void {
        if (this.packet_process_version(body) && this.isSupportedFirmwareVersion()) {
            this.configurationChangeRevision++;
            this.scheduleReload();
        }
    }

    private scheduleReload(): void {
        if (this.activeConfigurationTask) {
            this.activeConfigurationTask.restartRequested = true;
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
            if (revision === this.configurationChangeRevision) return;
            if (Date.now() >= deadline) return;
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
            throw new Error(
                `Cannot start ${kind} configuration task while ` +
                `${this.activeConfigurationTask.kind} configuration task is running`,
            );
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
                    const restartRequested = task.restartRequested ||
                        error instanceof ConfigurationTaskRestartError;
                    if (retries >= retryCount) {
                        if (restartRequested) {
                            throw new Error(
                                `${kind} configuration task exceeded ${retryCount} retries`,
                            );
                        }
                        throw error;
                    }
                    retries++;
                    if (restartRequested) await this.waitForConfigurationChangeToSettle(task);
                }
            }
            throw new Error("Device disconnected abruptly");
        } finally {
            // Vue may proxy the controller and nested task object, so object identity is
            // not stable here. A scalar ID also prevents an old disconnected task from
            // clearing a newer task created by the next connection.
            if (this.activeConfigurationTask?.id === task.id) this.activeConfigurationTask = null;
        }
    }

    private async runReload(generation = this.connectionGeneration): Promise<void> {
        if (generation !== this.connectionGeneration) return;
        if (this.activeConfigurationTask) {
            this.activeConfigurationTask.restartRequested = true;
            return;
        }
        if (this.reloadTimer !== null) {
            window.clearTimeout(this.reloadTimer);
            this.reloadTimer = null;
        }
        this.isReloading = true;
        this.dispatchEvent(new Event("updateDataStart"));
        try {
            await this.runConfigurationTask(
                "read",
                READ_TASK_RETRY_COUNT,
                () => this.read_data(false),
            );
            if (generation === this.connectionGeneration) this.dispatchEvent(new Event("updateData"));
        } catch (error) {
            if (generation !== this.connectionGeneration) return;
            console.error("Error loading config:", error);
            this.dispatchEvent(new CustomEvent("updateDataError", { detail: { error } }));
        } finally {
            if (generation === this.connectionGeneration) {
                this.isReloading = false;
                this.profileSwitchReloadPending = false;
                this.dispatchEvent(new Event("updateDataEnd"));
            }
        }
    }

    private shouldSkipDebugRequest(): boolean {
        return this.activeConfigurationTask !== null ||
            this.isReloading ||
            this.reloadTimer !== null ||
            this.profileSwitchReloadPending;
    }

    write(report: Uint8Array): number {
        if (report.byteLength !== AMP_FRAME_REPORT_SIZE || report[0] !== AMP_FRAME_PROTO) {
            throw new Error("write() requires one encoded 64-byte Amp v3 report");
        }
        void this.sendReport(new Uint8Array(report)).catch(error => console.error("Failed to write report", error));
        return report.byteLength;
    }

    read(_buf: Uint8Array): number {
        throw new Error("Method not implemented.");
    }

    read_timeout(_buf: Uint8Array, _timeout: number): number {
        throw new Error("Method not implemented.");
    }

    async connect(device: HIDDevice): Promise<boolean> {
        if (this.closePromise) await this.closePromise;
        this.device = device;
        const result = device.opened || (await device.open()) === undefined;
        if (result) {
            this.connectionGeneration++;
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
        if (this.activeConfigurationTask) {
            this.activeConfigurationTask.restartRequested = true;
            this.activeConfigurationTask = null;
        }
        this.profileSwitchReloadPending = false;
        this.requestQueue.clear(new Error("Device disconnected abruptly"));
        if (device?.opened) {
            const closePromise = device.close().catch(error => {
                console.warn("Failed to close HID device", error);
            });
            this.closePromise = closePromise;
            await closePromise;
            if (this.closePromise === closePromise) this.closePromise = null;
        }
    }

    private async _set_large_data(dataType: number, data: Uint8Array): Promise<void> {
        let started = false;
        try {
            const start = new Uint8Array(AMP_FRAME_BODY_SIZE);
            start[0] = LargeDataCmd.Start;
            new DataView(start.buffer).setUint32(1, data.length, true);
            await this.enqueueCommand(PacketCode.LargeSet, dataType, start, 2000);
            started = true;

            for (let offset = 0; offset < data.length; offset += LARGE_DATA_CHUNK_SIZE) {
                const chunk = data.subarray(offset, offset + LARGE_DATA_CHUNK_SIZE);
                const body = new Uint8Array(AMP_FRAME_BODY_SIZE);
                const view = new DataView(body.buffer);
                body[0] = LargeDataCmd.Payload;
                view.setUint32(1, offset, true);
                body[5] = chunk.length;
                body.set(chunk, 6);
                await this.enqueueCommand(PacketCode.LargeSet, dataType, body, 500);
            }

            const end = new Uint8Array(AMP_FRAME_BODY_SIZE);
            end[0] = LargeDataCmd.End;
            await this.enqueueCommand(PacketCode.LargeSet, dataType, end, 1000);
            started = false;
        } catch (error) {
            if (started) {
                const abort = new Uint8Array(AMP_FRAME_BODY_SIZE);
                abort[0] = LargeDataCmd.Abort;
                try {
                    await this.enqueueCommand(PacketCode.LargeSet, dataType, abort, 500, true);
                } catch {
                    // Preserve the original transfer error.
                }
            }
            throw error;
        }
    }

    private async _get_large_data(dataType: number): Promise<Uint8Array> {
        let started = false;
        try {
            const start = new Uint8Array(AMP_FRAME_BODY_SIZE);
            start[0] = LargeDataCmd.Start;
            const startResponse = await this.enqueueCommand(PacketCode.LargeGet, dataType, start, 1000);
            started = true;
            const totalSize = new DataView(startResponse.buffer).getUint32(1, true);
            const result = new Uint8Array(totalSize);

            for (let offset = 0; offset < totalSize;) {
                const body = new Uint8Array(AMP_FRAME_BODY_SIZE);
                const view = new DataView(body.buffer);
                body[0] = LargeDataCmd.Payload;
                view.setUint32(1, offset, true);
                body[5] = Math.min(LARGE_DATA_CHUNK_SIZE, totalSize - offset);
                const response = await this.enqueueCommand(PacketCode.LargeGet, dataType, body, 500);
                const responseView = new DataView(response.buffer);
                const actualOffset = responseView.getUint32(1, true);
                const actualLength = response[5];
                if (actualOffset !== offset || actualLength === 0) {
                    throw new Error(`Large data transfer stopped at offset ${offset}`);
                }
                result.set(response.subarray(6, 6 + actualLength), offset);
                offset += actualLength;
            }

            const end = new Uint8Array(AMP_FRAME_BODY_SIZE);
            end[0] = LargeDataCmd.End;
            await this.enqueueCommand(PacketCode.LargeGet, dataType, end, 500);
            started = false;
            return result;
        } catch (error) {
            if (started) {
                const abort = new Uint8Array(AMP_FRAME_BODY_SIZE);
                abort[0] = LargeDataCmd.Abort;
                try {
                    await this.enqueueCommand(PacketCode.LargeGet, dataType, abort, 500, true);
                } catch {
                    // Preserve the original transfer error.
                }
            }
            throw error;
        }
    }

    packet_process(code: number, type: number, body: Uint8Array): void {
        if (code !== PacketCode.Get && code !== PacketCode.Set) return;
        if (code === PacketCode.Set) return;
        switch (type) {
            case PacketData.AdvancedKey: this.packet_process_advanced_key(body); break;
            case PacketData.Keymap: this.packet_process_keymap(body); break;
            case PacketData.RgbBaseConfig: this.packet_process_rgb_base_config(body); break;
            case PacketData.RgbConfig: this.packet_process_rgb_config(body); break;
            case PacketData.DynamicKey: this.packet_process_dynamic_key(body); break;
            case PacketData.ProfileIndex: this.packet_process_profile_index(body); break;
            case PacketData.Config: this.packet_process_config(body); break;
            case PacketData.Debug: this.packet_process_debug(body); break;
            case PacketData.Macro: this.packet_process_macro(body); break;
            case PacketData.Version: this.packet_process_version(body); break;
            case PacketData.Feature: break; // Feature negotiation is intentionally deferred.
        }
    }

    private encodeAdvancedKeyItem(body: Uint8Array, slot: number, index: number, key: IAdvancedKey): void {
        const base = 1 + slot * ADVANCED_KEY_ITEM_SIZE;
        const config = key.config;
        const view = new DataView(body.buffer);
        view.setUint16(base, index, true);
        body[base + 2] = config.mode;
        body[base + 3] = config.calibration_mode;
        const values = [
            config.activation_value, config.deactivation_value,
            config.trigger_distance, config.release_distance,
            config.trigger_speed, config.release_speed,
            config.upper_deadzone, config.lower_deadzone,
        ];
        values.forEach((value, i) => view.setUint16(base + 4 + i * 2, value * 65535, true));
        view.setUint16(base + 20, config.upper_bound, true);
        view.setUint16(base + 22, config.lower_bound, true);
    }

    packet_process_advanced_key(body: Uint8Array): void {
        const view = new DataView(body.buffer, body.byteOffset, body.byteLength);
        for (let slot = 0; slot < body[0]; slot++) {
            const base = 1 + slot * ADVANCED_KEY_ITEM_SIZE;
            const index = view.getUint16(base, true);
            const key = this.advanced_keys[index];
            if (!key) continue;
            const config = key.config;
            config.mode = body[base + 2];
            config.calibration_mode = body[base + 3];
            config.activation_value = view.getUint16(base + 4, true) / 65535;
            config.deactivation_value = view.getUint16(base + 6, true) / 65535;
            config.trigger_distance = view.getUint16(base + 8, true) / 65535;
            config.release_distance = view.getUint16(base + 10, true) / 65535;
            config.trigger_speed = view.getUint16(base + 12, true) / 65535;
            config.release_speed = view.getUint16(base + 14, true) / 65535;
            config.upper_deadzone = view.getUint16(base + 16, true) / 65535;
            config.lower_deadzone = view.getUint16(base + 18, true) / 65535;
            config.upper_bound = view.getUint16(base + 20, true);
            config.lower_bound = view.getUint16(base + 22, true);
        }
    }

    private encodeRgbBase(config: IRGBBaseConfig): Uint8Array {
        const body = new Uint8Array(AMP_FRAME_BODY_SIZE);
        const view = new DataView(body.buffer);
        body[0] = config.mode;
        body[1] = config.rgb.red;
        body[2] = config.rgb.green;
        body[3] = config.rgb.blue;
        body[4] = config.secondary_rgb.red;
        body[5] = config.secondary_rgb.green;
        body[6] = config.secondary_rgb.blue;
        view.setUint16(7, config.speed, true);
        view.setUint16(9, config.direction % 65536, true);
        body[11] = config.density % 256;
        body[12] = config.brightness % 256;
        return body;
    }

    packet_process_rgb_base_config(body: Uint8Array): void {
        const view = new DataView(body.buffer, body.byteOffset, body.byteLength);
        this.rgb_base_config.mode = body[0];
        this.rgb_base_config.rgb.red = body[1];
        this.rgb_base_config.rgb.green = body[2];
        this.rgb_base_config.rgb.blue = body[3];
        this.rgb_base_config.secondary_rgb.red = body[4];
        this.rgb_base_config.secondary_rgb.green = body[5];
        this.rgb_base_config.secondary_rgb.blue = body[6];
        this.rgb_base_config.speed = view.getUint16(7, true);
        this.rgb_base_config.direction = view.getUint16(9, true);
        this.rgb_base_config.density = body[11];
        this.rgb_base_config.brightness = body[12];
    }

    private encodeRgbItems(start: number, count: number, includeConfig: boolean): Uint8Array {
        const body = new Uint8Array(AMP_FRAME_BODY_SIZE);
        const view = new DataView(body.buffer);
        body[0] = count;
        for (let slot = 0; slot < count; slot++) {
            const index = start + slot;
            const base = 1 + slot * RGB_ITEM_SIZE;
            view.setUint16(base, index, true);
            if (includeConfig) {
                const config = this.rgb_configs[index];
                body[base + 2] = config.mode;
                body[base + 3] = config.rgb.red;
                body[base + 4] = config.rgb.green;
                body[base + 5] = config.rgb.blue;
                view.setUint16(base + 6, config.speed, true);
            }
        }
        return body;
    }

    packet_process_rgb_config(body: Uint8Array): void {
        const view = new DataView(body.buffer, body.byteOffset, body.byteLength);
        for (let slot = 0; slot < body[0]; slot++) {
            const base = 1 + slot * RGB_ITEM_SIZE;
            const index = view.getUint16(base, true);
            const config = this.rgb_configs[index];
            if (!config) continue;
            config.mode = body[base + 2];
            config.rgb.red = body[base + 3];
            config.rgb.green = body[base + 4];
            config.rgb.blue = body[base + 5];
            config.speed = view.getUint16(base + 6, true);
        }
    }

    packet_process_keymap(body: Uint8Array): void {
        const view = new DataView(body.buffer, body.byteOffset, body.byteLength);
        const layer = body[0];
        const start = view.getUint16(1, true);
        const count = body[3];
        if (!this.keymap[layer]) return;
        for (let i = 0; i < count; i++) this.keymap[layer][start + i] = view.getUint16(4 + i * 2, true);
    }

    private keyLocation(id: number): KeyLocation {
        const location = new KeyLocation();
        location.id = id;
        return location;
    }

    packet_process_dynamic_key(body: Uint8Array): void {
        const view = new DataView(body.buffer, body.byteOffset, body.byteLength);
        const index = view.getUint16(0, true);
        const base = DYNAMIC_KEY_DATA_OFFSET;
        const type = view.getUint32(base, true);
        let item: IDynamicKey;
        switch (type) {
            case DynamicKeyType.DynamicKeyStroke: {
                const key = new DynamicKeyStroke4x4();
                for (let i = 0; i < 4; i++) key.bindings[i] = view.getUint16(base + 4 + i * 2, true);
                for (let i = 0; i < 4; i++) key.key_control[i] = body[base + 12 + i];
                key.press_begin_distance = view.getUint16(base + 16, true) / 65535;
                key.press_fully_distance = view.getUint16(base + 18, true) / 65535;
                key.release_begin_distance = view.getUint16(base + 20, true) / 65535;
                key.release_fully_distance = view.getUint16(base + 22, true) / 65535;
                key.target_keys_location = [this.keyLocation(view.getUint16(base + 24, true))];
                item = key;
                break;
            }
            case DynamicKeyType.DynamicKeyModTap: {
                const key = new DynamicKeyModTap();
                key.bindings[0] = view.getUint16(base + 4, true);
                key.bindings[1] = view.getUint16(base + 6, true);
                key.duration = view.getUint32(base + 8, true);
                key.target_keys_location = [this.keyLocation(view.getUint16(base + 12, true))];
                item = key;
                break;
            }
            case DynamicKeyType.DynamicKeyToggleKey: {
                const key = new DynamicKeyToggleKey();
                key.bindings[0] = view.getUint16(base + 4, true);
                key.target_keys_location = [this.keyLocation(view.getUint16(base + 6, true))];
                item = key;
                break;
            }
            case DynamicKeyType.DynamicKeyMutex: {
                const key = new DynamicKeyMutex();
                key.bindings[0] = view.getUint16(base + 4, true);
                key.bindings[1] = view.getUint16(base + 6, true);
                key.target_keys_location = [
                    this.keyLocation(view.getUint16(base + 8, true)),
                    this.keyLocation(view.getUint16(base + 10, true)),
                ];
                key.mode = body[base + 12];
                item = key;
                break;
            }
            default:
                item = new DynamicKey();
                break;
        }
        this.dynamic_keys[index] = item;
    }

    private encodeDynamicKey(index: number, item: IDynamicKey): Uint8Array {
        const body = new Uint8Array(AMP_FRAME_BODY_SIZE);
        const view = new DataView(body.buffer);
        const targetId = (target: number): number => {
            const location = item.target_keys_location[target];
            if (!location) throw new Error(`Dynamic key ${index} is missing target key ${target}`);
            return location.id;
        };
        view.setUint16(0, index, true);
        const base = DYNAMIC_KEY_DATA_OFFSET;
        view.setUint32(base, item.type, true);
        switch (item.type) {
            case DynamicKeyType.DynamicKeyStroke: {
                const key = item as DynamicKeyStroke4x4;
                for (let i = 0; i < 4; i++) view.setUint16(base + 4 + i * 2, key.bindings[i], true);
                for (let i = 0; i < 4; i++) body[base + 12 + i] = key.key_control[i];
                view.setUint16(base + 16, key.press_begin_distance * 65535, true);
                view.setUint16(base + 18, key.press_fully_distance * 65535, true);
                view.setUint16(base + 20, key.release_begin_distance * 65535, true);
                view.setUint16(base + 22, key.release_fully_distance * 65535, true);
                view.setUint16(base + 24, targetId(0), true);
                break;
            }
            case DynamicKeyType.DynamicKeyModTap: {
                const key = item as DynamicKeyModTap;
                view.setUint16(base + 4, key.bindings[0], true);
                view.setUint16(base + 6, key.bindings[1], true);
                view.setUint32(base + 8, key.duration, true);
                view.setUint16(base + 12, targetId(0), true);
                break;
            }
            case DynamicKeyType.DynamicKeyToggleKey: {
                const key = item as DynamicKeyToggleKey;
                view.setUint16(base + 4, key.bindings[0], true);
                view.setUint16(base + 6, targetId(0), true);
                break;
            }
            case DynamicKeyType.DynamicKeyMutex: {
                const key = item as DynamicKeyMutex;
                view.setUint16(base + 4, key.bindings[0], true);
                view.setUint16(base + 6, key.bindings[1], true);
                view.setUint16(base + 8, targetId(0), true);
                view.setUint16(base + 10, targetId(1), true);
                body[base + 12] = key.mode;
                break;
            }
        }
        return body;
    }

    packet_process_profile_index(body: Uint8Array): void {
        this.profile_index = body[0];
    }

    private getConfigValue(index: number): boolean {
        switch (index) {
            case KeyboardConfigCode.KeyboardConfigDebug: return this.config.debug;
            case KeyboardConfigCode.KeyboardConfigNkro: return this.config.nkro;
            case KeyboardConfigCode.KeyboardConfigWinlock: return this.config.winlock;
            case KeyboardConfigCode.KeyboardConfigContinousPoll: return this.config.continuous_poll;
            case KeyboardConfigCode.KeyboardConfigEnableReport: return this.config.enable_report;
            case KeyboardConfigCode.KeyboardConfigConsole: return this.config.console;
            default: return false;
        }
    }

    private setConfigValue(index: number, value: boolean): void {
        switch (index) {
            case KeyboardConfigCode.KeyboardConfigDebug: this.config.debug = value; break;
            case KeyboardConfigCode.KeyboardConfigNkro: this.config.nkro = value; break;
            case KeyboardConfigCode.KeyboardConfigWinlock: this.config.winlock = value; break;
            case KeyboardConfigCode.KeyboardConfigContinousPoll: this.config.continuous_poll = value; break;
            case KeyboardConfigCode.KeyboardConfigEnableReport: this.config.enable_report = value; break;
            case KeyboardConfigCode.KeyboardConfigConsole: this.config.console = value; break;
        }
    }

    private encodeConfig(includeValues: boolean): Uint8Array {
        const body = new Uint8Array(AMP_FRAME_BODY_SIZE);
        body[0] = KeyboardConfigCode.KeyboardConfigNum;
        for (let i = 0; i < body[0]; i++) {
            body[1 + i * 2] = i;
            if (includeValues) body[2 + i * 2] = this.getConfigValue(i) ? 1 : 0;
        }
        return body;
    }

    packet_process_config(body: Uint8Array): void {
        for (let i = 0; i < body[0]; i++) this.setConfigValue(body[1 + i * 2], body[2 + i * 2] !== 0);
    }

    private applyDebugPacket(body: Uint8Array): { tick: number; updated_keys: number[] } {
        const view = new DataView(body.buffer, body.byteOffset, body.byteLength);
        const updated_keys: number[] = [];
        for (let i = 0; i < body[0]; i++) {
            const base = 5 + DEBUG_ITEM_SIZE * i;
            const index = view.getUint16(base, true);
            updated_keys.push(index);
            const key = this.advanced_keys[index];
            if (!key) continue;
            key.state = body[base + 2] !== 0;
            key.report_state = body[base + 3] !== 0;
            key.value = view.getUint16(base + 4, true) / 65535;
            key.raw = view.getUint16(base + 6, true);
            key.filtered_raw = view.getUint16(base + 8, true);
        }
        return { tick: view.getUint32(1, true), updated_keys };
    }

    private dispatchDebugData(tick: number, updated_keys: number[]): void {
        this.dispatchEvent(new CustomEvent("updateDebugData", { detail: { tick, updated_keys } }));
    }

    private processDebugResults(results: Uint8Array[]): void {
        let tick = 0;
        const updated: number[] = [];
        const seen = new Set<number>();
        for (const body of results) {
            const result = this.applyDebugPacket(body);
            tick = result.tick;
            for (const id of result.updated_keys) {
                if (!seen.has(id)) {
                    seen.add(id);
                    updated.push(id);
                }
            }
        }
        if (updated.length > 0) this.dispatchDebugData(tick, updated);
    }

    packet_process_debug(body: Uint8Array): void {
        const result = this.applyDebugPacket(body);
        this.dispatchDebugData(result.tick, result.updated_keys);
    }

    packet_process_version(body: Uint8Array): boolean {
        const view = new DataView(body.buffer, body.byteOffset, body.byteLength);
        this.firmware_version.major = view.getUint16(0, true);
        this.firmware_version.minor = view.getUint16(2, true);
        this.firmware_version.patch = view.getUint16(4, true);
        const infoLength = Math.min(body[6], 51);
        this.firmware_version.info = new TextDecoder().decode(body.slice(7, 7 + infoLength)).replace(/\0/g, "");
        return true;
    }

    packet_process_macro(body: Uint8Array): void {
        const view = new DataView(body.buffer, body.byteOffset, body.byteLength);
        const macroIndex = body[0];
        if (!this.macros[macroIndex]) this.macros[macroIndex] = [];
        for (let i = 0; i < body[1]; i++) {
            const base = 2 + i * MACRO_ACTION_SIZE;
            const index = view.getUint16(base + 4, true);
            this.macros[macroIndex][index] = {
                delay: view.getUint32(base, true),
                event: {
                    key_id: view.getUint16(base + 6, true),
                    is_virtual: body[base + 8] !== 0,
                    event: body[base + 9],
                    keycode: view.getUint16(base + 10, true),
                },
            };
        }
    }

    private encodeMacroPage(macroIndex: number, start: number, count: number, includeValues: boolean): Uint8Array {
        const body = new Uint8Array(AMP_FRAME_BODY_SIZE);
        const view = new DataView(body.buffer);
        body[0] = macroIndex;
        body[1] = count;
        for (let i = 0; i < count; i++) {
            const index = start + i;
            const base = 2 + i * MACRO_ACTION_SIZE;
            view.setUint16(base + 4, index, true);
            if (!includeValues) continue;
            const action = this.macros[macroIndex]?.[index];
            if (!action) continue;
            view.setUint32(base, action.delay, true);
            view.setUint16(base + 6, action.event.key_id, true);
            body[base + 8] = action.event.is_virtual ? 1 : 0;
            body[base + 9] = action.event.event;
            view.setUint16(base + 10, action.event.keycode, true);
        }
        return body;
    }

    get_connection_state(): boolean { return this.device !== undefined; }
    fetch(): void { throw new Error("Method not implemented."); }

    async save(): Promise<void> {
        await this.runConfigurationTask("save", SAVE_TASK_RETRY_COUNT, async () => {
            await this.write_config();
            await this.write_advanced_keys();
            await this.write_rgb_configs();
            await this.write_keymap();
            await this.write_dynamic_keys();
            await this.write_macros();
            if (this.feature.script_level !== ScriptLevel.Disable) {
                await this.write_script_source(this.script_source);
                if (this.feature.script_level === ScriptLevel.AOT) {
                    await this.write_script_bytecode(this.script_bytecode);
                }
            }
        });
    }

    private async sendEvent(event: number, keycode: number, id = 0, isVirtual = true, useKeymap = false): Promise<void> {
        const body = new Uint8Array(AMP_FRAME_BODY_SIZE);
        const view = new DataView(body.buffer);
        body[0] = event;
        view.setUint16(1, keycode, true);
        view.setUint16(3, id, true);
        body[5] = isVirtual ? 1 : 0;
        body[6] = useKeymap ? 1 : 0;
        await this.enqueueCommand(PacketCode.Event, 0, body, 1000);
    }

    flash(): void { void this.sendEvent(0x03, Keycode.KeyboardOperation | (KeyboardKeycode.KeyboardSave << 8)); }
    calibrate(): void { void this.sendEvent(0x01, Keycode.KeyboardOperation | (KeyboardKeycode.KeyboardCalibrate << 8)); }
    system_reset(): void { void this.sendEvent(0x03, Keycode.KeyboardOperation | (KeyboardKeycode.KeyboardReboot << 8)); }
    factory_reset(): void { void this.sendEvent(0x03, Keycode.KeyboardOperation | (KeyboardKeycode.KeyboardFactoryReset << 8)); }
    enter_bootloader(): void { void this.sendEvent(0x03, Keycode.KeyboardOperation | (KeyboardKeycode.KeyboardBootloader << 8)); }

    async read_data(dispatchUpdate = true): Promise<void> {
        const generation = this.connectionGeneration;
        await this.read_config();
        if (this.feature.advanced_key_flag) await this.read_advanced_keys();
        if (this.feature.rgb_flag) await this.read_rgb_configs();
        await this.read_keymap();
        if (this.dynamic_keys.length > 0) await this.read_dynamic_keys();
        if (this.macros.length > 0) await this.read_macros();
        if (this.profile_number > 1) await this.read_config_index();
        if (this.feature.script_level !== ScriptLevel.Disable) {
            await this.read_script_source();
            if (this.feature.script_level === ScriptLevel.AOT) await this.read_script_bytecode();
        }
        if (dispatchUpdate && generation === this.connectionGeneration) {
            this.dispatchEvent(new Event("updateData"));
        }
    }

    async request(): Promise<void> {
        const generation = this.connectionGeneration;
        let reloadStarted = false;
        try {
            const version = await this.request_version();
            if (generation !== this.connectionGeneration) return;
            if (!version) {
                const error = new Error("Unable to read firmware version");
                this.dispatchEvent(new CustomEvent("updateDataError", { detail: { error } }));
                return;
            }
            if (!this.isSupportedFirmwareVersion()) {
                const error = new Error(
                    `Unsupported firmware version ${version.major}.${version.minor}.${version.patch}`,
                );
                this.dispatchEvent(new CustomEvent("updateDataError", { detail: { error } }));
                return;
            }
            reloadStarted = true;
            await this.runReload(generation);
        } catch (error) {
            if (generation !== this.connectionGeneration) return;
            console.error("Error loading config:", error);
            this.dispatchEvent(new CustomEvent("updateDataError", { detail: { error } }));
        } finally {
            if (generation === this.connectionGeneration && !reloadStarted) {
                this.profileSwitchReloadPending = false;
                this.dispatchEvent(new Event("updateDataEnd"));
            }
        }
    }

    private warnDebugRequestDisrupted(error: unknown): void {
        const now = Date.now();
        if (now - this.lastDebugTimeoutWarningAt < 2000) return;
        this.lastDebugTimeoutWarningAt = now;
        console.warn("Debug request disrupted, skipping current frame:", error);
    }

    private async requestDebugIds(ids: number[]): Promise<void> {
        if (this.shouldSkipDebugRequest() || this.isDebugRequestRunning) return;
        this.isDebugRequestRunning = true;
        const results: Uint8Array[] = [];
        try {
            for (let start = 0; start < ids.length; start += DEBUG_KEYS_PER_PACKET) {
                if (this.shouldSkipDebugRequest()) break;
                const page = ids.slice(start, start + DEBUG_KEYS_PER_PACKET);
                const body = new Uint8Array(AMP_FRAME_BODY_SIZE);
                const view = new DataView(body.buffer);
                body[0] = page.length;
                page.forEach((id, i) => view.setUint16(5 + i * DEBUG_ITEM_SIZE, id, true));
                try {
                    results.push(await this.enqueueCommand(PacketCode.Get, PacketData.Debug, body, this.debugRequestTimeoutMs));
                } catch (error) {
                    this.warnDebugRequestDisrupted(error);
                    break;
                }
            }
            this.processDebugResults(results);
        } finally {
            this.isDebugRequestRunning = false;
        }
    }

    async request_debug(): Promise<void> {
        await this.requestDebugIds(this.advanced_keys.map((_, index) => index));
    }

    async request_debug_at(ids: number[]): Promise<void> {
        if (!ids || ids.length === 0 || this.shouldSkipDebugRequest()) return;
        await this.requestDebugIds(ids);
    }

    start_debug(): void { void this.sendEvent(0x03, Keycode.KeyboardOperation | ((32 | (1 << 6)) << 8)); }
    stop_debug(): void { void this.sendEvent(0x03, Keycode.KeyboardOperation | (32 << 8)); }

    async send_advanced_key_packet(index: number, advancedKey: IAdvancedKey): Promise<void> {
        const body = new Uint8Array(AMP_FRAME_BODY_SIZE);
        body[0] = 1;
        this.encodeAdvancedKeyItem(body, 0, index, advancedKey);
        await this.enqueueCommand(PacketCode.Set, PacketData.AdvancedKey, body);
    }

    async send_keymap_packet(layer: number, start: number, length: number, keymap: number[]): Promise<void> {
        if (!Number.isInteger(length) || length < 0 || length > KEYMAP_KEYS_PER_PACKET) {
            throw new RangeError(`Keymap packet length must be between 0 and ${KEYMAP_KEYS_PER_PACKET}`);
        }
        if (keymap.length !== length) throw new RangeError(`Keymap packet length ${length} does not match ${keymap.length} keycodes`);
        const body = new Uint8Array(AMP_FRAME_BODY_SIZE);
        const view = new DataView(body.buffer);
        body[0] = layer;
        view.setUint16(1, start, true);
        body[3] = length;
        keymap.forEach((keycode, i) => view.setUint16(4 + i * 2, keycode, true));
        await this.enqueueCommand(PacketCode.Set, PacketData.Keymap, body);
    }

    async send_dynamic_key_packet(index: number, dynamicKey: IDynamicKey): Promise<void> {
        await this.enqueueCommand(PacketCode.Set, PacketData.DynamicKey, this.encodeDynamicKey(index, dynamicKey));
    }

    async send_rgb_base_packet(config: IRGBBaseConfig): Promise<void> {
        await this.enqueueCommand(PacketCode.Set, PacketData.RgbBaseConfig, this.encodeRgbBase(config));
    }

    async send_rgb_packet(index: number, config: IRGBConfig): Promise<void> {
        const body = new Uint8Array(AMP_FRAME_BODY_SIZE);
        const view = new DataView(body.buffer);
        body[0] = 1;
        view.setUint16(1, index, true);
        body[3] = config.mode;
        body[4] = config.rgb.red;
        body[5] = config.rgb.green;
        body[6] = config.rgb.blue;
        view.setUint16(7, config.speed, true);
        await this.enqueueCommand(PacketCode.Set, PacketData.RgbConfig, body);
    }

    async write_advanced_keys(): Promise<void> {
        for (let start = 0; start < this.advanced_keys.length; start += ADVANCED_KEYS_PER_PACKET) {
            const count = Math.min(ADVANCED_KEYS_PER_PACKET, this.advanced_keys.length - start);
            const body = new Uint8Array(AMP_FRAME_BODY_SIZE);
            body[0] = count;
            for (let slot = 0; slot < count; slot++) this.encodeAdvancedKeyItem(body, slot, start + slot, this.advanced_keys[start + slot]);
            await this.enqueueCommand(PacketCode.Set, PacketData.AdvancedKey, body);
        }
    }

    async read_advanced_keys(): Promise<void> {
        for (let start = 0; start < this.advanced_keys.length; start += ADVANCED_KEYS_PER_PACKET) {
            const count = Math.min(ADVANCED_KEYS_PER_PACKET, this.advanced_keys.length - start);
            const body = new Uint8Array(AMP_FRAME_BODY_SIZE);
            const view = new DataView(body.buffer);
            body[0] = count;
            for (let slot = 0; slot < count; slot++) view.setUint16(1 + slot * ADVANCED_KEY_ITEM_SIZE, start + slot, true);
            this.packet_process_advanced_key(await this.enqueueCommand(PacketCode.Get, PacketData.AdvancedKey, body));
        }
    }

    async write_rgb_configs(): Promise<void> {
        await this.send_rgb_base_packet(this.rgb_base_config);
        for (let start = 0; start < this.rgb_configs.length; start += RGB_KEYS_PER_PACKET) {
            const count = Math.min(RGB_KEYS_PER_PACKET, this.rgb_configs.length - start);
            await this.enqueueCommand(PacketCode.Set, PacketData.RgbConfig, this.encodeRgbItems(start, count, true));
        }
    }

    async read_rgb_configs(): Promise<void> {
        this.packet_process_rgb_base_config(await this.enqueueCommand(PacketCode.Get, PacketData.RgbBaseConfig));
        for (let start = 0; start < this.rgb_configs.length; start += RGB_KEYS_PER_PACKET) {
            const count = Math.min(RGB_KEYS_PER_PACKET, this.rgb_configs.length - start);
            const response = await this.enqueueCommand(PacketCode.Get, PacketData.RgbConfig, this.encodeRgbItems(start, count, false));
            this.packet_process_rgb_config(response);
        }
    }

    async write_keymap(): Promise<void> {
        for (let layer = 0; layer < this.keymap.length; layer++) {
            for (let start = 0; start < this.keymap[layer].length; start += KEYMAP_KEYS_PER_PACKET) {
                const values = this.keymap[layer].slice(start, start + KEYMAP_KEYS_PER_PACKET);
                await this.send_keymap_packet(layer, start, values.length, values);
            }
        }
    }

    async read_keymap(): Promise<void> {
        for (let layer = 0; layer < this.keymap.length; layer++) {
            for (let start = 0; start < this.keymap[layer].length; start += KEYMAP_KEYS_PER_PACKET) {
                const body = new Uint8Array(AMP_FRAME_BODY_SIZE);
                const view = new DataView(body.buffer);
                body[0] = layer;
                view.setUint16(1, start, true);
                body[3] = Math.min(KEYMAP_KEYS_PER_PACKET, this.keymap[layer].length - start);
                this.packet_process_keymap(await this.enqueueCommand(PacketCode.Get, PacketData.Keymap, body));
            }
        }
    }

    async write_dynamic_keys(): Promise<void> {
        for (let i = 0; i < this.dynamic_keys.length; i++) await this.send_dynamic_key_packet(i, this.dynamic_keys[i]);
    }

    async read_dynamic_keys(): Promise<void> {
        for (let i = 0; i < this.dynamic_keys.length; i++) {
            const body = new Uint8Array(AMP_FRAME_BODY_SIZE);
            new DataView(body.buffer).setUint16(0, i, true);
            this.packet_process_dynamic_key(await this.enqueueCommand(PacketCode.Get, PacketData.DynamicKey, body));
        }
    }

    async read_config_index(): Promise<void> {
        this.packet_process_profile_index(await this.enqueueCommand(PacketCode.Get, PacketData.ProfileIndex));
    }

    async write_macros(): Promise<void> {
        for (let macro = 0; macro < this.macros.length; macro++) {
            const actions = this.macros[macro] ?? [];
            for (let start = 0; start < actions.length; start += MACRO_ACTIONS_PER_PACKET) {
                const count = Math.min(MACRO_ACTIONS_PER_PACKET, actions.length - start);
                await this.enqueueCommand(PacketCode.Set, PacketData.Macro, this.encodeMacroPage(macro, start, count, true));
            }
        }
    }

    async read_macros(): Promise<void> {
        const actionCount = this.macros[0]?.length ?? 0;
        for (let macro = 0; macro < this.macros.length; macro++) {
            for (let start = 0; start < actionCount; start += MACRO_ACTIONS_PER_PACKET) {
                const count = Math.min(MACRO_ACTIONS_PER_PACKET, actionCount - start);
                const request = this.encodeMacroPage(macro, start, count, false);
                this.packet_process_macro(await this.enqueueCommand(PacketCode.Get, PacketData.Macro, request));
            }
        }
    }

    async write_config(): Promise<void> {
        await this.enqueueCommand(PacketCode.Set, PacketData.Config, this.encodeConfig(true));
    }

    async read_config(): Promise<void> {
        this.packet_process_config(await this.enqueueCommand(PacketCode.Get, PacketData.Config, this.encodeConfig(false)));
    }

    get_profile_num(): number { return this.profile_number; }
    get_profile_index(): number { return this.profile_index; }

    async set_profile_index(index: number): Promise<void> {
        this.profileSwitchReloadPending = true;
        try {
            const body = new Uint8Array(AMP_FRAME_BODY_SIZE);
            body[0] = index;
            await this.enqueueCommand(PacketCode.Set, PacketData.ProfileIndex, body, 2000);
            this.profile_index = index;
            this.configurationChangeRevision++;
            this.scheduleReload();
        } catch (error) {
            this.profileSwitchReloadPending = false;
            throw error;
        }
    }

    async request_version(): Promise<FirmwareVersion | null> {
        try {
            const response = await this.enqueueCommand(
                PacketCode.Get,
                PacketData.Version,
                new Uint8Array(AMP_FRAME_BODY_SIZE),
                1000,
            );
            this.packet_process_version(response);
            return this.firmware_version;
        } catch (error) {
            console.error("Failed to get firmware version", error);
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
        await this._set_large_data(PacketData.ScriptSource, terminated);
    }

    async read_script_source(): Promise<void> {
        const data = await this._get_large_data(PacketData.ScriptSource);
        let length = data.length;
        for (let i = 0; i < data.length; i++) {
            if (data[i] === 0x00 || data[i] === 0xFF) {
                length = i;
                break;
            }
        }
        this.script_source = new TextDecoder().decode(data.subarray(0, length));
    }

    async write_script_bytecode(bytecode: Uint8Array): Promise<void> {
        await this._set_large_data(PacketData.ScriptBytecode, bytecode);
    }

    async read_script_bytecode(): Promise<void> {
        this.script_bytecode = await this._get_large_data(PacketData.ScriptBytecode);
    }

    get_script_source(): string { return this.script_source; }
    set_script_source(script: string): void { this.script_source = script; }
    get_script_bytecode(): Uint8Array { return this.script_bytecode; }
    set_script_bytecode(bytecode: Uint8Array): void { this.script_bytecode = bytecode; }

    async emit(event: KeyboardKeyEvent, useKeymap: boolean): Promise<void> {
        await this.sendEvent(event.event, event.keycode, event.key_id, event.is_virtual, useKeymap);
    }
}
