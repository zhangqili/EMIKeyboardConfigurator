import { shallowReactive } from 'vue';

export interface DeviceBinding<D extends object> {
  device: D;
  deviceName: string;
  ordinal: number;
  present: boolean;
  generation: number;
}

/** Prefer object identity; reuse an offline workspace only for a unique return candidate. */
export function createDeviceTabs<D extends object>(options: {
  detect: () => Promise<Map<string, D[]>>;
  reconnectKey: (device: D) => string;
  added: (binding: DeviceBinding<D>) => void;
  offline: (binding: DeviceBinding<D>) => void;
  conflict: (device: D, models: string[]) => void;
}) {
  const bindings = new Map<D, DeviceBinding<D>>();
  const ordinals = new Map<string, number>();
  let conflicts = new Set<D>();
  let revision = 0;
  let disposed = false;
  let running: Promise<void> | undefined;

  function setOffline(binding: DeviceBinding<D>) {
    if (!binding.present) return;
    binding.present = false;
    binding.generation++;
    options.offline(binding);
  }

  function disconnect(device: D) {
    revision++;
    const binding = bindings.get(device);
    if (binding) setOffline(binding);
  }

  async function scan() {
    while (!disposed) {
      const started = revision;
      let detected: Map<string, D[]>;
      try {
        detected = await options.detect();
      } catch (error) {
        if (disposed) return;
        if (started !== revision) continue;
        throw error;
      }
      if (disposed) return;
      // An event during enumeration invalidates the entire snapshot.
      if (started !== revision) continue;
      const candidates = new Map<D, Set<string>>();
      for (const [model, devices] of detected) {
        for (const device of devices) {
          if (!candidates.has(device)) candidates.set(device, new Set());
          candidates.get(device)!.add(model);
        }
      }
      const nextConflicts = new Set<D>();
      for (const binding of bindings.values()) {
        const models = candidates.get(binding.device);
        if (models?.size !== 1 || !models.has(binding.deviceName)) setOffline(binding);
      }
      // Reserve exact-object matches before pairing new objects. Compare the whole
      // snapshot so iteration order cannot resolve an ambiguous group arbitrarily.
      const returning = new Map<string, D[]>();
      const offline = new Map<string, DeviceBinding<D>[]>();
      const keyFor = (model: string, device: D) => JSON.stringify([model, options.reconnectKey(device)]);
      for (const [device, models] of candidates) {
        if (models.size !== 1 || bindings.has(device)) continue;
        const key = keyFor([...models][0], device);
        returning.set(key, [...(returning.get(key) ?? []), device]);
      }
      for (const binding of bindings.values()) {
        if (binding.present || candidates.has(binding.device)) continue;
        const key = keyFor(binding.deviceName, binding.device);
        offline.set(key, [...(offline.get(key) ?? []), binding]);
      }
      for (const [device, models] of candidates) {
        if (models.size !== 1) {
          nextConflicts.add(device);
          if (!conflicts.has(device)) options.conflict(device, [...models]);
          continue;
        }
        const model = [...models][0];
        const existing = bindings.get(device);
        if (existing) {
          // Do not silently change a retained workspace's controller model.
          if (existing.deviceName === model) existing.present = true;
          continue;
        }
        const key = keyFor(model, device);
        const retained = offline.get(key);
        if (returning.get(key)?.length === 1 && retained?.length === 1) {
          const binding = retained[0];
          bindings.delete(binding.device);
          binding.generation++;
          binding.device = device;
          binding.present = true;
          bindings.set(device, binding);
          continue;
        }
        const ordinal = (ordinals.get(model) ?? 0) + 1;
        ordinals.set(model, ordinal);
        const binding = shallowReactive({ device, deviceName: model, ordinal, present: true, generation: 0 });
        bindings.set(device, binding);
        options.added(binding);
      }
      conflicts = nextConflicts;
      if (started === revision) return;
    }
  }

  return {
    disconnect,
    refresh(): Promise<void> {
      if (disposed) return Promise.resolve();
      revision++;
      if (!running) running = scan().finally(() => { running = undefined; });
      return running;
    },
    forget(device: D) {
      const binding = bindings.get(device);
      if (binding) setOffline(binding);
      bindings.delete(device);
    },
    dispose() {
      disposed = true;
      revision++;
      for (const binding of bindings.values()) setOffline(binding);
    },
  };
}

/** A workspace may only connect its own currently authorized, online object. */
export function bindController<D extends object>(controller: {
  detect: (silent?: boolean) => Promise<D[]>;
  connect: (device: D) => Promise<boolean>;
  disconnect: () => unknown;
}, binding: DeviceBinding<D> | undefined, getDevices: () => Promise<D[]>) {
  if (!binding) {
    controller.detect = async () => [];
    controller.connect = async () => false;
    return;
  }
  const connect = controller.connect.bind(controller);
  let connecting = false;
  controller.detect = async () => {
    if (!binding.present) return [];
    const generation = binding.generation;
    const devices = await getDevices();
    return binding.present && generation === binding.generation && devices.includes(binding.device)
      ? [binding.device] : [];
  };
  controller.connect = async device => {
    if (connecting || device !== binding.device || !binding.present) return false;
    connecting = true;
    const generation = binding.generation;
    try {
      if (!(await controller.detect()).includes(device) || generation !== binding.generation) return false;
      const connected = await connect(device);
      if (!binding.present || generation !== binding.generation || !(await getDevices()).includes(device)) {
        await controller.disconnect();
        return false;
      }
      // getDevices itself is asynchronous; a disconnect may have arrived while waiting.
      if (!binding.present || generation !== binding.generation) {
        await controller.disconnect();
        return false;
      }
      return connected;
    } catch (error) {
      await controller.disconnect();
      throw error;
    } finally {
      connecting = false;
    }
  };
}
