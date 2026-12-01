import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, applySettingsPatch, normalizeSettings } from '../../../src/shared/settings';

describe('normalizeSettings', () => {
  it('returns defaults for garbage', () => {
    expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings('x')).toEqual(DEFAULT_SETTINGS);
  });
  it('keeps valid fields and repairs invalid ones', () => {
    const s = normalizeSettings({ theme: 'dark', fontSize: 99, accentColor: 'red', outline: { width: 10 }, pdf: { pageSize: 'B5' } });
    expect(s.theme).toBe('dark');
    expect(s.fontSize).toBe(30);
    expect(s.accentColor).toBeNull();
    expect(s.outline).toEqual({ visible: true, width: 180 });
    expect(s.pdf.pageSize).toBe('A4');
  });
});

describe('applySettingsPatch', () => {
  it('shallow-merges nested objects', () => {
    const s = applySettingsPatch(DEFAULT_SETTINGS, { outline: { visible: false }, accentColor: '#AABBCC' });
    expect(s.outline).toEqual({ visible: false, width: 280 });
    expect(s.accentColor).toBe('#aabbcc');
  });
});
