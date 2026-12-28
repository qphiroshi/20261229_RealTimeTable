import { describe, expect, it } from 'vitest';
import { getEffectiveGoogleMapsKey, hasGoogleMapsKey, loadGoogleMapsApi } from '../googleMapsLoader';

describe('googleMapsLoader', () => {
  it('ユーザー設定キーをトリムして返し、空文字ならfalseを返すこと', () => {
    expect(getEffectiveGoogleMapsKey('  AIzaTestKey123  ')).toBe('AIzaTestKey123');
    expect(hasGoogleMapsKey('AIzaTestKey123')).toBe(true);
    expect(getEffectiveGoogleMapsKey('   ')).toBe('');
    expect(hasGoogleMapsKey('')).toBe(false);
  });

  it('空のAPIキーで loadGoogleMapsApi を呼ぶとエラーでrejectされること', async () => {
    await expect(loadGoogleMapsApi('   ')).rejects.toThrow('Google Maps API キーが設定されていません');
  });
});
