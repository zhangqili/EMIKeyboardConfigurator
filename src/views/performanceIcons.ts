import type { Component } from 'vue';
import { KeyMode } from 'emi-keyboard-controller';
import {
  ToggleOnOutlined,
  StraightenOutlined,
  BoltOutlined,
  SpeedOutlined,
} from '@vicons/material';

export const performanceModeIconMap: Record<KeyMode, Component> = {
  [KeyMode.KeyDigitalMode]: ToggleOnOutlined,
  [KeyMode.KeyAnalogNormalMode]: StraightenOutlined,
  [KeyMode.KeyAnalogRapidMode]: BoltOutlined,
  [KeyMode.KeyAnalogSpeedMode]: SpeedOutlined,
};

export const performanceModeShortLabelMap: Record<KeyMode, string> = {
  [KeyMode.KeyDigitalMode]: 'DIG',
  [KeyMode.KeyAnalogNormalMode]: 'TRAD',
  [KeyMode.KeyAnalogRapidMode]: 'RT',
  [KeyMode.KeyAnalogSpeedMode]: 'SPD',
};

export const performanceModeI18nKeyMap: Record<KeyMode, string> = {
  [KeyMode.KeyDigitalMode]: 'performance_panel_digital',
  [KeyMode.KeyAnalogNormalMode]: 'performance_panel_analog_normal',
  [KeyMode.KeyAnalogRapidMode]: 'performance_panel_analog_rapid',
  [KeyMode.KeyAnalogSpeedMode]: 'performance_panel_analog_speed',
};

export const performanceModeColors: Record<KeyMode, { primary: string; bg: string; border: string }> = {
  [KeyMode.KeyDigitalMode]: {
    primary: '#8c8c8c',
    bg: 'rgba(140, 140, 140, 0.12)',
    border: 'rgba(140, 140, 140, 0.28)',
  },
  [KeyMode.KeyAnalogNormalMode]: {
    primary: '#2080f0',
    bg: 'rgba(32, 128, 240, 0.12)',
    border: 'rgba(32, 128, 240, 0.28)',
  },
  [KeyMode.KeyAnalogRapidMode]: {
    primary: '#f59e0b',
    bg: 'rgba(245, 158, 11, 0.14)',
    border: 'rgba(245, 158, 11, 0.35)',
  },
  [KeyMode.KeyAnalogSpeedMode]: {
    primary: '#8b5cf6',
    bg: 'rgba(139, 92, 246, 0.12)',
    border: 'rgba(139, 92, 246, 0.3)',
  },
};

export function getPerformanceModeIcon(mode?: KeyMode | number): Component | undefined {
  return mode === undefined ? undefined : performanceModeIconMap[mode as KeyMode];
}

export function getPerformanceModeLabel(mode?: KeyMode | number, t?: (key: string) => string): string {
  if (mode === undefined || mode === null) return '';
  const key = performanceModeI18nKeyMap[mode as KeyMode];
  if (!key) return String(mode);
  return t ? t(key) : key;
}

export function getPerformanceModeShortLabel(mode?: KeyMode | number): string {
  if (mode === undefined || mode === null) return '';
  return performanceModeShortLabelMap[mode as KeyMode] ?? String(mode);
}

export function getPerformanceModeColor(mode?: KeyMode | number): { primary: string; bg: string; border: string } {
  if (mode === undefined || mode === null) return performanceModeColors[KeyMode.KeyDigitalMode];
  return performanceModeColors[mode as KeyMode] ?? performanceModeColors[KeyMode.KeyDigitalMode];
}
