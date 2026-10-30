import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OholeoKeyboardV2Controller } from '../src/controllers/oholeo_keyboard_v2_controller/controller';
import { BEEP_CONFIG_DEFAULT, encodeBeepPacket, decodeBeepPacket, USER_BEEP_GET_CONFIG, USER_BEEP_SET_CONFIG } from '../src/controllers/oholeo_keyboard_v2_controller/beep';
import { installMockNavigator, MockHidDevice } from './support/hid';

const changed = { frequency: 2700.5, duty_cycle: 37.5, duration: 123, follow_key: true };
let controller: OholeoKeyboardV2Controller;
let device: MockHidDevice;
async function flush() { await Promise.resolve(); await Promise.resolve(); }
function reply(report: Uint8Array, config = changed) {
    device.emitInput(encodeBeepPacket(report[1], report[2], config));
}

beforeEach(async () => {
    installMockNavigator();
    controller = new OholeoKeyboardV2Controller();
    // Keep unrelated base configuration reloads out of these USER protocol tests.
    vi.spyOn(controller, 'request').mockImplementation(() => {});
    device = new MockHidDevice();
    await controller.connect(device as unknown as HIDDevice);
});
afterEach(() => { controller.disconnect(); vi.useRealTimers(); });

describe('Oholeo V2 private beep protocol', () => {
    it('encodes the agreed offsets, float32 LE and uint32 boundaries', () => {
        const packet = encodeBeepPacket(USER_BEEP_SET_CONFIG, 7, { ...changed, duration: 0xFFFFFFFF });
        expect(packet.slice(0, 3)).toEqual(new Uint8Array([0xFF, 0x10, 7]));
        const view = new DataView(packet.buffer);
        expect(view.getFloat32(3, true)).toBe(2700.5);
        expect(view.getFloat32(7, true)).toBe(37.5);
        expect(view.getUint32(11, true)).toBe(0xFFFFFFFF);
        expect(packet[15]).toBe(1);
        expect(packet.slice(16).every(value => value === 0)).toBe(true);
        expect(decodeBeepPacket(packet)?.duration).toBe(0xFFFFFFFF);
    });

    it('reads config with a correctly bounded DataView and updates the cache', async () => {
        device.onSend = report => {
            const backing = new Uint8Array(80).fill(0xAA);
            backing.set(encodeBeepPacket(report[1], report[2], changed), 8);
            device.emitInput(backing.subarray(8, 72));
        };
        expect(await controller.read_beep_config()).toEqual(changed);
        expect(controller.get_beep_config()).toEqual(changed);
        expect(device.sentReports[0][1]).toBe(0x11);
        expect(device.sentReports[0].slice(3).every(value => value === 0)).toBe(true);
    });

    it('serializes requests and takes an immutable apply snapshot', async () => {
        const input = { ...changed };
        const first = controller.read_beep_config();
        const second = controller.apply_beep_config(input);
        input.frequency = 999;
        await flush();
        expect(device.sentReports).toHaveLength(1);
        reply(device.sentReports[0]);
        await first;
        await flush();
        expect(device.sentReports).toHaveLength(2);
        expect(new DataView(device.sentReports[1].buffer).getFloat32(3, true)).toBe(changed.frequency);
        expect(device.sentReports[1][2]).not.toBe(device.sentReports[0][2]);
        reply(device.sentReports[1]);
        expect(await second).toEqual(changed);
    });

    it('ignores wrong ids/types, audio and malformed config responses', async () => {
        const pending = controller.read_beep_config();
        await flush();
        const sent = device.sentReports[0];
        device.emitInput(encodeBeepPacket(USER_BEEP_GET_CONFIG, sent[2] + 1, changed));
        device.emitInput(encodeBeepPacket(USER_BEEP_SET_CONFIG, sent[2], changed));
        device.emitInput(new Uint8Array([0xFF, 2, sent[2]]));
        for (const frequency of [NaN, Infinity, -1, 20001]) {
            device.emitInput(encodeBeepPacket(sent[1], sent[2], { ...changed, frequency }));
        }
        const invalidBool = encodeBeepPacket(sent[1], sent[2], changed);
        invalidBool[15] = 2;
        device.emitInput(invalidBool);
        device.emitInput(encodeBeepPacket(sent[1], sent[2], changed).slice(0, 16));
        expect(controller.get_beep_config()).toEqual(BEEP_CONFIG_DEFAULT);
        reply(sent);
        expect(await pending).toEqual(changed);
    });

    it('times out after 1000 ms and the next request still works', async () => {
        vi.useFakeTimers();
        const pending = controller.read_beep_config();
        const rejected = expect(pending).rejects.toThrow('timed out');
        await flush();
        await vi.advanceTimersByTimeAsync(1000);
        await rejected;
        device.onSend = report => reply(report);
        expect(await controller.read_beep_config()).toEqual(changed);
    });

    it('propagates send failures', async () => {
        device.onSend = () => { throw new Error('USB send failed'); };
        await expect(controller.apply_beep_config(changed)).rejects.toThrow('USB send failed');
        expect(controller.get_beep_config()).toEqual(BEEP_CONFIG_DEFAULT);
    });

    it('rejects pending and queued work on disconnect and ignores old responses after reconnect', async () => {
        const first = controller.read_beep_config();
        const second = controller.apply_beep_config(changed);
        const rejectedFirst = expect(first).rejects.toThrow('disconnected');
        const rejectedSecond = expect(second).rejects.toThrow('not connected');
        await flush();
        const old = device;
        const oldReport = old.sentReports[0];
        controller.disconnect();
        await rejectedFirst;
        await rejectedSecond;
        expect(old.inputListenerCount).toBe(0);
        device = new MockHidDevice();
        await controller.connect(device as unknown as HIDDevice);
        const current = controller.read_beep_config();
        await flush();
        old.emitInput(encodeBeepPacket(oldReport[1], oldReport[2], changed));
        device.emitInput(encodeBeepPacket(oldReport[1], oldReport[2], changed));
        expect(controller.get_beep_config()).toEqual(BEEP_CONFIG_DEFAULT);
        reply(device.sentReports[0]);
        expect(await current).toEqual(changed);
    });

    it('wraps request ids without using zero', async () => {
        device.onSend = report => reply(report);
        for (let i = 0; i < 256; i++) await controller.read_beep_config();
        expect(device.sentReports[254][2]).toBe(255);
        expect(device.sentReports[255][2]).toBe(1);
    });
});
