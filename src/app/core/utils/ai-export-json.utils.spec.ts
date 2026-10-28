import { describe, expect, it, vi } from 'vitest';
import { jsonStringBytes, serializeAiExportJson } from './ai-export-json.utils';

describe('bounded export JSON', () => {
  it.each(['plain', 'Русский 😀', '\n\t\u0000"\\', '\ud800', '\udc00'])(
    'counts escaped UTF-8: %s',
    (text) => {
      expect(jsonStringBytes(text, 10000)).toBe(
        new TextEncoder().encode(JSON.stringify(text)).length,
      );
    },
  );

  it('serializes valid JSON at the exact byte limit', () => {
    const value = { scenario: 'Привет', items: [null, 3, true] };
    const expected = JSON.stringify(value);
    const bytes = new TextEncoder().encode(expected).length;
    expect(serializeAiExportJson(value, bytes)).toEqual({
      text: expected,
      byteLength: bytes,
      isTooLarge: false,
    });
    expect(serializeAiExportJson(value, bytes - 1)).toEqual({
      text: '',
      byteLength: bytes,
      isTooLarge: true,
    });
  });

  it('rejects a huge string before passing it to JSON.stringify', () => {
    const huge = 'a'.repeat(1_000_000);
    const stringify = vi.spyOn(JSON, 'stringify');
    try {
      expect(serializeAiExportJson({ payload: huge }, 100).isTooLarge).toBe(
        true,
      );
      expect(stringify.mock.calls.some(([value]) => value === huge)).toBe(
        false,
      );
    } finally {
      stringify.mockRestore();
    }
  });
});
