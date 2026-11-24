import { computed, type Ref } from 'vue';
import { KeyMode, type IAdvancedKey, type IAdvancedKeyConfiguration } from 'emi-keyboard-controller';
import {
  getPerformanceModeIcon,
  getPerformanceModeLabel,
  getPerformanceModeShortLabel,
} from '@/views/performanceIcons';

export function usePerformanceKeyConfig(advancedKeys: Ref<IAdvancedKey[]>, keyId: () => number) {
  return computed(() => {
    const config = advancedKeys.value[keyId()]?.config;
    // 设备原地更新配置后会触发 advancedKeys。返回新快照，让子组件收到变更的 prop。
    return config ? { ...config } : undefined;
  });
}

export function formatPerformancePercent(val?: number | null): string {
  if (val === undefined || val === null || isNaN(val)) return '-';
  const rounded = Math.round(val * 1000) / 10;
  return `${rounded}%`;
}

export interface PerformanceKeyMetrics {
  mode: KeyMode;
  modeIcon?: any;
  modeLabel: string;
  shortLabel: string;
  primaryLabel: string;
  primaryValue: string;
  secondaryLabel: string;
  secondaryValue: string;
  hasDeadzone: boolean;
  upperDeadzone: string;
  lowerDeadzone: string;
  travelRatio: number;
}

export function getPerformanceKeyMetrics(
  config?: IAdvancedKeyConfiguration,
  t?: (key: string) => string
): PerformanceKeyMetrics {
  const mode = config?.mode ?? KeyMode.KeyDigitalMode;
  const shortLabel = getPerformanceModeShortLabel(mode);
  const modeLabel = getPerformanceModeLabel(mode, t);
  const modeIcon = getPerformanceModeIcon(mode);

  let primaryLabel = '↓';
  let primaryValue = '-';
  let secondaryLabel = '↑';
  let secondaryValue = '-';
  let travelRatio = 0;

  const isRapidOrSpeed = mode === KeyMode.KeyAnalogRapidMode || mode === KeyMode.KeyAnalogSpeedMode;
  const upperDz = config?.upper_deadzone ?? 0;
  const lowerDz = config?.lower_deadzone ?? 0;
  const hasDeadzone = isRapidOrSpeed && (upperDz > 0 || lowerDz > 0);
  const upperDeadzone = formatPerformancePercent(config?.upper_deadzone);
  const lowerDeadzone = formatPerformancePercent(config?.lower_deadzone);

  switch (mode) {
    case KeyMode.KeyAnalogNormalMode:
      primaryLabel = '↓';
      primaryValue = formatPerformancePercent(config?.activation_value);
      secondaryLabel = '↑';
      secondaryValue = formatPerformancePercent(config?.deactivation_value);
      travelRatio = Math.max(0, Math.min(1, config?.activation_value ?? 0));
      break;

    case KeyMode.KeyAnalogRapidMode:
      primaryLabel = '↓';
      primaryValue = formatPerformancePercent(config?.trigger_distance);
      secondaryLabel = '↑';
      secondaryValue = formatPerformancePercent(config?.release_distance);
      travelRatio = Math.max(0, Math.min(1, config?.trigger_distance ?? 0));
      break;

    case KeyMode.KeyAnalogSpeedMode:
      primaryLabel = '↓';
      primaryValue = formatPerformancePercent(config?.trigger_speed);
      secondaryLabel = '↑';
      secondaryValue = formatPerformancePercent(config?.release_speed);
      travelRatio = Math.max(0, Math.min(1, config?.trigger_speed ?? 0));
      break;

    case KeyMode.KeyDigitalMode:
    default:
      break;
  }

  return {
    mode,
    modeIcon,
    modeLabel,
    shortLabel,
    primaryLabel,
    primaryValue,
    secondaryLabel,
    secondaryValue,
    hasDeadzone,
    upperDeadzone,
    lowerDeadzone,
    travelRatio,
  };
}
