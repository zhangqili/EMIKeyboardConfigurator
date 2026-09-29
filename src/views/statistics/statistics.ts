import tinycolor from 'tinycolor2';

/**
 * Pure helpers behind the statistics view.
 *
 * The device reports a millisecond runtime plus one press counter per key
 * index (`PACKET_DATA_RECORD`); everything that turns those numbers into rows,
 * labels, colors and CSV text lives here so it can be unit tested.
 */

export const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface StatisticsRow {
    index: number;
    count: number;
    /** count / highest count, in `[0, 1]`; 0 when no key was pressed. */
    intensity: number;
    /** count / total presses, in `[0, 1]`; 0 when no key was pressed. */
    share: number;
}

export interface StatisticsSummary {
    total: number;
    /** Number of key indices with at least one press. */
    used: number;
    maximum: number;
    /** Index of the most pressed key, or -1 when nothing was pressed. */
    maximum_index: number;
}

export interface StatisticsExportRow {
    index: number;
    name: string;
    count: number;
}

/** `3d 04:05:06`, or `04:05:06` below one day. */
export function formatRuntime(runtimeMs: number): string {
    const total = Number.isFinite(runtimeMs) && runtimeMs > 0 ? Math.floor(runtimeMs) : 0;
    const days = Math.floor(total / MS_PER_DAY);
    const rest = total % MS_PER_DAY;
    const hours = Math.floor(rest / 3600000);
    const minutes = Math.floor((rest % 3600000) / 60000);
    const seconds = Math.floor((rest % 60000) / 1000);
    const clock = [hours, minutes, seconds].map(value => String(value).padStart(2, '0')).join(':');
    return days > 0 ? `${days}d ${clock}` : clock;
}

/**
 * 设备只在刷新时返回累计使用时长，直接显示会每隔一段时间跳一次。
 * 这里按本地流逝时间对最后一次读数做推演，让数值像时钟一样自然增长；
 * 每次读取结果到达后都会以新的读数为基准重新推演。
 */
export function projectRuntime(sampledRuntime: number, elapsedMs: number): number {
    const base = Number.isFinite(sampledRuntime) && sampledRuntime > 0 ? Math.floor(sampledRuntime) : 0;
    const elapsed = Number.isFinite(elapsedMs) && elapsedMs > 0 ? Math.floor(elapsedMs) : 0;
    return base + elapsed;
}

/** Group digits with the given locale, tolerating non-finite input. */
export function formatCount(value: number, locale: string = 'en-US'): string {
    const count = Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
    return count.toLocaleString(locale);
}

/** Same as {@link formatCount}, shortened to `1.2k` / `3.4M` for keycap labels. */
export function formatCountCompact(value: number): string {
    const count = Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
    if (count < 1000) return String(count);
    if (count < 1000 * 1000) return `${(count / 1000).toFixed(count < 10000 ? 1 : 0)}k`;
    return `${(count / (1000 * 1000)).toFixed(count < 10000 * 1000 ? 1 : 0)}M`;
}

/** Build one row per key index, preserving key order so tables can sort it. */
export function buildStatisticsRows(keyCounts: readonly number[]): StatisticsRow[] {
    const counts = Array.from(keyCounts ?? [], value => (Number.isFinite(value) && value > 0 ? Math.floor(value) : 0));
    const total = counts.reduce((sum, count) => sum + count, 0);
    const maximum = counts.reduce((max, count) => Math.max(max, count), 0);
    return counts.map((count, index) => ({
        index,
        count,
        intensity: maximum > 0 ? count / maximum : 0,
        share: total > 0 ? count / total : 0,
    }));
}

export function summarizeStatistics(keyCounts: readonly number[]): StatisticsSummary {
    const rows = buildStatisticsRows(keyCounts);
    let total = 0;
    let used = 0;
    let maximum = 0;
    let maximum_index = -1;
    for (const row of rows) {
        total += row.count;
        if (row.count > 0) used++;
        if (row.count > maximum) {
            maximum = row.count;
            maximum_index = row.index;
        }
    }
    return { total, used, maximum, maximum_index };
}

/**
 * Heat color for a keycap: mixes the theme background towards the primary
 * color. Used by the keyboard render so the layout doubles as a heatmap.
 */
export function statisticsHeatColor(intensity: number, primary: string, theme: 'light' | 'dark' = 'dark'): string {
    const ratio = Number.isFinite(intensity) ? Math.min(1, Math.max(0, intensity)) : 0;
    const fallback = theme === 'dark' ? '#63e2b7' : '#18a058';
    const base = theme === 'dark' ? '#2b2b30' : '#f0f0f2';
    // 命中过的按键至少保留一点底色，避免与未命中按键无法区分。
    const mix = 15 + 85 * ratio;
    return tinycolor.mix(base, tinycolor(primary).isValid() ? primary : fallback, mix).toHexString();
}

/** RFC 4180-ish CSV with a header row, using CRLF line endings. */
export function statisticsToCsv(rows: readonly StatisticsExportRow[]): string {
    const escape = (value: string) => /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
    const lines = ['index,name,count'];
    for (const row of rows) {
        lines.push([String(row.index), escape(row.name ?? ''), String(row.count)].join(','));
    }
    return lines.join('\r\n');
}
