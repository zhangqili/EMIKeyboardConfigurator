import { isAdvancedKey, type IKey } from 'emi-keyboard-controller';
import tinycolor from 'tinycolor2';

export function debugKeyBaseColor(theme: 'light' | 'dark'): string {
  return theme === 'dark' ? '#2b2b30' : '#f0f0f2';
}

/** Debug values represent normalized travel; digital keys only have an on/off state. */
export function debugKeyColor(key: IKey | undefined, primary: string, theme: 'light' | 'dark'): string | undefined {
  const value = isAdvancedKey(key) ? key.value : key?.state ? 1 : 0;
  if (!Number.isFinite(value) || value <= 0) return undefined;
  const depth = Math.min(1, value);
  const base = debugKeyBaseColor(theme);
  const fallback = theme === 'dark' ? '#63e2b7' : '#18a058';
  return tinycolor.mix(base, tinycolor(primary).isValid() ? primary : fallback, depth * 100).toHexString();
}
