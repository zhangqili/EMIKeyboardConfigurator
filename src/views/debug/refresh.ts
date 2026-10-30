import type { KeyboardController } from 'emi-keyboard-controller';

type DebugController = Pick<KeyboardController,
    'get_keys' | 'get_connection_state' | 'start_debug' | 'stop_debug' | 'request_debug'
    | 'addEventListener' | 'removeEventListener'>;

interface Snapshot {
    expected: Set<number>;
    received: Set<number>;
    promise: Promise<void>;
    resolve: () => void;
    reject: (error: unknown) => void;
    timer: ReturnType<typeof setTimeout>;
}

/** Manual sync stops after one full keyboard round; realtime keeps the stream open. */
export function createDebugRefresh(controller: DebugController, onUpdate: (event: Event) => void) {
    let streaming = false;
    let generation = 0;
    let snapshot: Snapshot | null = null;

    function finish(error?: unknown): void {
        generation++;
        const wasStreaming = streaming;
        streaming = false;
        const pending = snapshot;
        snapshot = null;
        if (pending) clearTimeout(pending.timer);
        try {
            if (wasStreaming && controller.get_connection_state()) controller.stop_debug();
        } finally {
            if (error !== undefined) pending?.reject(error);
            else pending?.resolve();
        }
    }

    function stop(): void { finish(); }

    async function open(version: number): Promise<void> {
        await controller.start_debug();
        if (!streaming || version !== generation) return;
        await controller.request_debug();
    }

    function syncOnce(): Promise<void> {
        if (snapshot) return snapshot.promise;
        stop();
        if (!controller.get_connection_state()) return Promise.reject(new Error('Device is not connected'));
        const expected = new Set(controller.get_keys().map(key => key.id));
        if (expected.size === 0) return Promise.resolve();
        streaming = true;
        const version = generation;
        let resolve!: () => void;
        let reject!: (error: unknown) => void;
        const promise = new Promise<void>((yes, no) => { resolve = yes; reject = no; });
        snapshot = {
            expected, received: new Set(), promise, resolve, reject,
            timer: setTimeout(() => finish(new Error('Timed out waiting for all debug keys')), 2000),
        };
        void open(version).catch(error => {
            if (version === generation) finish(error);
        });
        return promise;
    }

    async function startRealtime(): Promise<void> {
        stop();
        if (!controller.get_connection_state()) throw new Error('Device is not connected');
        streaming = true;
        const version = generation;
        try {
            await open(version);
        } catch (error) {
            if (version === generation) stop();
            throw error;
        }
    }

    function handleUpdate(event: Event): void {
        if (!streaming) return;
        onUpdate(event);
        const pending = snapshot;
        if (!pending) return;
        for (const id of (event as CustomEvent<{ updated_keys: number[] }>).detail.updated_keys) {
            if (pending.expected.has(id)) pending.received.add(id);
        }
        if (pending.received.size === pending.expected.size) stop();
    }

    controller.addEventListener('updateDebugData', handleUpdate);
    controller.addEventListener('deviceDisconnected', stop);

    function dispose(): void {
        stop();
        controller.removeEventListener('updateDebugData', handleUpdate);
        controller.removeEventListener('deviceDisconnected', stop);
    }

    return { syncOnce, startRealtime, stop, dispose };
}
