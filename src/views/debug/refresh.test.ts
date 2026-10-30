import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Key } from 'emi-keyboard-controller';
import { createDebugRefresh } from './refresh';

function fixture(keyCount = 7) {
    let connected = true;
    const listeners = new Map<string, Set<EventListener>>();
    const controller = {
        get_keys: () => Array.from({ length: keyCount }, (_, id) => new Key(id)),
        get_connection_state: () => connected,
        start_debug: vi.fn(),
        stop_debug: vi.fn(),
        request_debug: vi.fn(async () => {}),
        addEventListener(type: string, listener: EventListener) {
            if (!listeners.has(type)) listeners.set(type, new Set());
            listeners.get(type)!.add(listener);
        },
        removeEventListener(type: string, listener: EventListener) {
            listeners.get(type)?.delete(listener);
        },
    };
    const update = vi.fn();
    const refresh = createDebugRefresh(controller, update);
    function emit(ids: number[]): void {
        const event = Object.assign(new Event('updateDebugData'), { detail: { updated_keys: ids } });
        listeners.get('updateDebugData')?.forEach(listener => listener(event));
    }
    function disconnect(): void {
        connected = false;
        listeners.get('deviceDisconnected')?.forEach(listener => listener(new Event('deviceDisconnected')));
    }
    return { controller, refresh, update, emit, disconnect, listeners };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('debug refresh modes', () => {
    it('does not enable streaming until explicitly requested', () => {
        const { controller, refresh } = fixture();
        expect(controller.start_debug).not.toHaveBeenCalled();
        expect(controller.request_debug).not.toHaveBeenCalled();
        refresh.dispose();
    });

    it('stops manual sync only after every key has arrived, ignoring duplicates and invalid ids', async () => {
        const { controller, refresh, emit, update } = fixture();
        const completed = vi.fn();
        const syncing = refresh.syncOnce().then(completed);
        await Promise.resolve();
        expect(controller.start_debug).toHaveBeenCalledTimes(1);
        expect(controller.request_debug).toHaveBeenCalledTimes(1);
        emit([0, 1, 2, 3, 4]);
        emit([4, 5, 99]);
        await Promise.resolve();
        expect(completed).not.toHaveBeenCalled();
        expect(controller.stop_debug).not.toHaveBeenCalled();
        emit([6]);
        await syncing;
        expect(completed).toHaveBeenCalledTimes(1);
        expect(controller.stop_debug).toHaveBeenCalledTimes(1);
        expect(update).toHaveBeenCalledTimes(3);
        emit([0]);
        expect(update).toHaveBeenCalledTimes(3);
        expect(vi.getTimerCount()).toBe(0);
        refresh.dispose();
    });

    it('coalesces repeated manual sync clicks into one keyboard round', async () => {
        const { controller, refresh, emit } = fixture(2);
        const syncing = refresh.syncOnce();
        expect(refresh.syncOnce()).toBe(syncing);
        expect(controller.start_debug).toHaveBeenCalledTimes(1);
        emit([0, 1]);
        await syncing;
        refresh.dispose();
    });

    it('cancels an unfinished manual sync when switching to realtime without stopping the new stream', async () => {
        const { controller, refresh, emit } = fixture(2);
        const syncing = refresh.syncOnce();
        await refresh.startRealtime();
        await syncing;
        expect(controller.stop_debug).toHaveBeenCalledTimes(1);
        emit([0, 1]);
        expect(controller.stop_debug).toHaveBeenCalledTimes(1);
        refresh.dispose();
    });

    it('stops streaming and reports an error if a keyboard round never finishes', async () => {
        const { controller, refresh, emit } = fixture(2);
        const syncing = refresh.syncOnce();
        const rejected = expect(syncing).rejects.toThrow('Timed out waiting for all debug keys');
        emit([0]);
        await vi.advanceTimersByTimeAsync(2000);
        await rejected;
        expect(controller.stop_debug).toHaveBeenCalledTimes(1);
        expect(vi.getTimerCount()).toBe(0);
        refresh.dispose();
    });

    it('stops streaming if subscribing fails', async () => {
        const { controller, refresh } = fixture();
        controller.request_debug.mockRejectedValueOnce(new Error('USB failed'));
        await expect(refresh.syncOnce()).rejects.toThrow('USB failed');
        expect(controller.stop_debug).toHaveBeenCalledTimes(1);
        expect(vi.getTimerCount()).toBe(0);
        refresh.dispose();
    });

    it('cancels manual sync on disconnect without further device writes', async () => {
        const { controller, refresh, emit, update, disconnect } = fixture();
        const syncing = refresh.syncOnce();
        disconnect();
        await syncing;
        emit([0]);
        expect(update).not.toHaveBeenCalled();
        expect(controller.stop_debug).not.toHaveBeenCalled();
        expect(vi.getTimerCount()).toBe(0);
        refresh.dispose();
    });

    it('skips an empty keyboard and rejects syncing a disconnected device', async () => {
        const empty = fixture(0);
        await empty.refresh.syncOnce();
        expect(empty.controller.start_debug).not.toHaveBeenCalled();
        empty.refresh.dispose();
        const disconnected = fixture();
        disconnected.disconnect();
        await expect(disconnected.refresh.syncOnce()).rejects.toThrow('Device is not connected');
        expect(disconnected.controller.start_debug).not.toHaveBeenCalled();
        disconnected.refresh.dispose();
    });

    it('keeps realtime streaming after a complete round and freezes updates when stopped', async () => {
        const { controller, refresh, update, emit } = fixture();
        await refresh.startRealtime();
        emit([0, 1]);
        emit([0, 1]);
        expect(update).toHaveBeenCalledTimes(2);
        expect(controller.stop_debug).not.toHaveBeenCalled();
        refresh.stop();
        emit([0, 1]);
        expect(update).toHaveBeenCalledTimes(2);
        expect(controller.stop_debug).toHaveBeenCalledTimes(1);
        refresh.dispose();
    });

    it('does not re-enable a delayed subscription after leaving the page', async () => {
        const { controller, refresh, listeners } = fixture();
        let started!: () => void;
        controller.start_debug.mockImplementationOnce(() => new Promise<void>(resolve => { started = resolve; }));
        const enabling = refresh.startRealtime();
        refresh.dispose();
        started();
        await enabling;
        expect(controller.request_debug).not.toHaveBeenCalled();
        expect(controller.stop_debug).toHaveBeenCalledTimes(1);
        expect(listeners.get('updateDebugData')?.size).toBe(0);
        expect(listeners.get('deviceDisconnected')?.size).toBe(0);
    });

});
