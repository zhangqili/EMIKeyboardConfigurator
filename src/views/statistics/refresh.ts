/** Serialize manual reads and repeat completed reads at most once per animation frame. */
export function createStatisticsRefresh(read: () => Promise<void>, shouldRepeat: () => boolean) {
    let frame: number | null = null;
    let pending: Promise<void> | null = null;

    function stop(): void {
        if (frame !== null) {
            cancelAnimationFrame(frame);
            frame = null;
        }
    }

    function reschedule(): void {
        stop();
        if (pending || !shouldRepeat()) return;
        frame = requestAnimationFrame(() => {
            frame = null;
            if (shouldRepeat()) void refresh();
        });
    }

    function refresh(): Promise<void> {
        if (pending) return pending;
        stop();
        pending = Promise.resolve().then(read).finally(() => {
            pending = null;
            reschedule();
        });
        return pending;
    }

    return { refresh, reschedule, stop, waitForIdle: () => pending ?? Promise.resolve() };
}
