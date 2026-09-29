import { describe, expect, it } from 'vitest';
import {
    MS_PER_DAY,
    buildStatisticsRows,
    formatCount,
    formatCountCompact,
    formatRuntime,
    projectRuntime,
    statisticsHeatColor,
    statisticsToCsv,
    summarizeStatistics,
} from './statistics';

describe('statistics formatting', () => {
    it('formats runtime as days plus a clock, below one day as a clock', () => {
        expect(formatRuntime(0)).toBe('00:00:00');
        expect(formatRuntime(1000)).toBe('00:00:01');
        expect(formatRuntime(3 * 60 * 1000 + 4000)).toBe('00:03:04');
        expect(formatRuntime(MS_PER_DAY + 2 * 3600000 + 5 * 60000 + 9 * 1000)).toBe('1d 02:05:09');
        expect(formatRuntime(12.7 * MS_PER_DAY)).toBe('12d 16:48:00');
    });

    it('falls back to zero for invalid runtimes', () => {
        expect(formatRuntime(-1)).toBe('00:00:00');
        expect(formatRuntime(Number.NaN)).toBe('00:00:00');
        expect(formatRuntime(Number.POSITIVE_INFINITY)).toBe('00:00:00');
    });

    it('projects the sampled runtime forward so it grows like a clock', () => {
        // 设备读数 + 自采样以来的本地流逝时间
        expect(projectRuntime(615260160, 0)).toBe(615260160);
        expect(projectRuntime(615260160, 1000)).toBe(615261160);
        expect(projectRuntime(615260160, 1500)).toBe(615261660);
        // 推演结果按秒推进：真实键盘读数 615260160ms 正好是 7d 02:54:20
        expect(formatRuntime(projectRuntime(615260160, 0))).toBe('7d 02:54:20');
        expect(formatRuntime(projectRuntime(615260160, 1000))).toBe('7d 02:54:21');
        expect(formatRuntime(projectRuntime(615260160, 3000))).toBe('7d 02:54:23');
    });

    it('ignores invalid samples and backwards clocks', () => {
        expect(projectRuntime(5000, -100)).toBe(5000);
        expect(projectRuntime(5000, Number.NaN)).toBe(5000);
        expect(projectRuntime(Number.NaN, 2000)).toBe(2000);
        expect(projectRuntime(-5, 2000)).toBe(2000);
    });

    it('groups counts and shortens them for keycaps', () => {
        expect(formatCount(1234567, 'en-US')).toBe('1,234,567');
        expect(formatCount(Number.NaN)).toBe('0');
        expect(formatCount(-5)).toBe('0');
        expect(formatCountCompact(0)).toBe('0');
        expect(formatCountCompact(999)).toBe('999');
        expect(formatCountCompact(1234)).toBe('1.2k');
        expect(formatCountCompact(23456)).toBe('23k');
        expect(formatCountCompact(2345678)).toBe('2.3M');
    });
});

describe('statistics rows and summary', () => {
    it('keeps key order and derives intensity and share', () => {
        const rows = buildStatisticsRows([0, 50, 25, 25]);
        expect(rows.map(row => row.index)).toEqual([0, 1, 2, 3]);
        expect(rows.map(row => row.count)).toEqual([0, 50, 25, 25]);
        expect(rows[0].intensity).toBe(0);
        expect(rows[1].intensity).toBe(1);
        expect(rows[2].intensity).toBeCloseTo(0.5, 6);
        expect(rows[0].share).toBe(0);
        expect(rows[1].share).toBeCloseTo(0.5, 6);
        expect(rows[2].share).toBeCloseTo(0.25, 6);
    });

    it('tolerates empty and invalid counters', () => {
        expect(buildStatisticsRows([])).toEqual([]);
        expect(buildStatisticsRows([-3, Number.NaN, 4])).toEqual([
            { index: 0, count: 0, intensity: 0, share: 0 },
            { index: 1, count: 0, intensity: 0, share: 0 },
            { index: 2, count: 4, intensity: 1, share: 1 },
        ]);
    });

    it('summarizes totals, used keys and the most pressed key', () => {
        expect(summarizeStatistics([1, 0, 7, 2])).toEqual({
            total: 10,
            used: 3,
            maximum: 7,
            maximum_index: 2,
        });
        expect(summarizeStatistics([])).toEqual({ total: 0, used: 0, maximum: 0, maximum_index: -1 });
        expect(summarizeStatistics([0, 0])).toEqual({ total: 0, used: 0, maximum: 0, maximum_index: -1 });
    });
});

describe('statistics heat color', () => {
    it('mixes towards the primary color and stays a 6-digit hex', () => {
        const cold = statisticsHeatColor(0, '#18a058', 'dark');
        const hot = statisticsHeatColor(1, '#18a058', 'dark');
        expect(cold).toMatch(/^#[0-9a-f]{6}$/);
        expect(hot).toMatch(/^#[0-9a-f]{6}$/);
        expect(cold).not.toBe(hot);
        expect(statisticsHeatColor(0.5, '#18a058', 'dark')).not.toBe(cold);
        // 同一个强度在同一主题下必须稳定
        expect(statisticsHeatColor(0.5, '#18a058', 'dark')).toBe(statisticsHeatColor(0.5, '#18a058', 'dark'));
    });

    it('clamps out-of-range intensities and survives invalid colors', () => {
        expect(statisticsHeatColor(-1, '#18a058', 'light')).toBe(statisticsHeatColor(0, '#18a058', 'light'));
        expect(statisticsHeatColor(4, '#18a058', 'light')).toBe(statisticsHeatColor(1, '#18a058', 'light'));
        expect(statisticsHeatColor(Number.NaN, 'not-a-color', 'dark')).toMatch(/^#[0-9a-f]{6}$/);
    });
});

describe('statistics CSV export', () => {
    it('writes a header and one line per row with CRLF endings', () => {
        const csv = statisticsToCsv([
            { index: 0, name: 'Escape', count: 12 },
            { index: 58, name: 'Space', count: 3 },
        ]);
        expect(csv).toBe('index,name,count\r\n0,Escape,12\r\n58,Space,3');
    });

    it('quotes names containing separators', () => {
        const csv = statisticsToCsv([{ index: 1, name: 'A,B "quoted"', count: 1 }]);
        expect(csv.split('\r\n')[1]).toBe('1,"A,B ""quoted""",1');
        expect(statisticsToCsv([])).toBe('index,name,count');
    });
});
