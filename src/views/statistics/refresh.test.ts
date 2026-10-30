import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createStatisticsRefresh } from './refresh';

beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) =>
        Number(setTimeout(() => callback(0), 16)));
    vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

describe('statistics refresh modes', () => {
    it('only reads on demand in manual mode', async () => {
        const read = vi.fn(async () => {});
        const loop = createStatisticsRefresh(read, () => false);
        loop.reschedule();
        await vi.advanceTimersByTimeAsync(1000);
        expect(read).not.toHaveBeenCalled();

        await loop.refresh();
        await vi.advanceTimersByTimeAsync(1000);
        expect(read).toHaveBeenCalledTimes(1);
    });

    it('waits for each realtime read to finish before scheduling the next', async () => {
        let complete!: () => void;
        const read = vi.fn(() => new Promise<void>(resolve => { complete = resolve; }));
        const loop = createStatisticsRefresh(read, () => true);
        loop.reschedule();
        await vi.advanceTimersByTimeAsync(1000);
        expect(read).toHaveBeenCalledTimes(1);

        complete();
        await loop.waitForIdle();
        await vi.advanceTimersByTimeAsync(16);
        expect(read).toHaveBeenCalledTimes(2);
        loop.stop();
    });

    it('coalesces manual syncs with an ongoing realtime read', async () => {
        let complete!: () => void;
        const read = vi.fn(() => new Promise<void>(resolve => { complete = resolve; }));
        const loop = createStatisticsRefresh(read, () => false);
        const first = loop.refresh();
        const second = loop.refresh();
        expect(second).toBe(first);
        await Promise.resolve();
        expect(read).toHaveBeenCalledTimes(1);
        complete();
        await first;
    });

    it('does not restart when switched to manual during an in-flight read', async () => {
        let realtime = true;
        let complete!: () => void;
        const read = vi.fn(() => new Promise<void>(resolve => { complete = resolve; }));
        const loop = createStatisticsRefresh(read, () => realtime);
        loop.reschedule();
        await vi.advanceTimersByTimeAsync(16);
        realtime = false;
        loop.reschedule();
        complete();
        await loop.waitForIdle();
        await vi.advanceTimersByTimeAsync(1000);
        expect(read).toHaveBeenCalledTimes(1);
    });

    it('pauses while hidden or disconnected and resumes when ready', async () => {
        let visible = true;
        let connected = true;
        const read = vi.fn(async () => {});
        const loop = createStatisticsRefresh(read, () => visible && connected);
        loop.reschedule();
        visible = false;
        loop.reschedule();
        await vi.advanceTimersByTimeAsync(1000);
        expect(read).not.toHaveBeenCalled();
        visible = true;
        connected = false;
        loop.reschedule();
        await vi.advanceTimersByTimeAsync(1000);
        expect(read).not.toHaveBeenCalled();
        connected = true;
        loop.reschedule();
        await vi.advanceTimersByTimeAsync(16);
        expect(read).toHaveBeenCalledTimes(1);
        loop.stop();
    });

    it('waits for the current read before reset and stops after unmount', async () => {
        let mounted = true;
        let resetting = false;
        let complete!: () => void;
        const read = vi.fn(() => new Promise<void>(resolve => { complete = resolve; }));
        const reset = vi.fn();
        const loop = createStatisticsRefresh(read, () => mounted && !resetting);
        loop.reschedule();
        await vi.advanceTimersByTimeAsync(16);
        resetting = true;
        loop.stop();
        const resettingTask = loop.waitForIdle().then(reset);
        expect(reset).not.toHaveBeenCalled();
        complete();
        await resettingTask;
        expect(reset).toHaveBeenCalledTimes(1);
        resetting = false;
        loop.reschedule();
        mounted = false;
        loop.stop();
        await vi.advanceTimersByTimeAsync(1000);
        expect(read).toHaveBeenCalledTimes(1);
    });
});
