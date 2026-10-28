import { describe, expect, it } from 'vitest';
import { prepareAiExportValue } from './ai-export-value.utils';

describe('prepareAiExportValue', () => {
  it('preserves a null payload as data', () => {
    expect(prepareAiExportValue(null)).toEqual({
      value: null,
      isTruncated: false,
      byteLength: 4,
    });
  });

  it('copies JSON data without retaining containers', () => {
    const payload = { ids: [1, 2], name: 'Ada', isActive: true, empty: null };
    const prepared = prepareAiExportValue(payload);
    expect(prepared.value).toEqual(payload);
    expect(prepared.value).not.toBe(payload);
    expect(prepared.isTruncated).toBe(false);
  });

  it.each([BigInt(2), undefined, () => 2, NaN, Infinity])(
    'handles unsupported values: %s',
    (value) => {
      expect(prepareAiExportValue(value)).toMatchObject({
        value: '[Unsupported]',
        isTruncated: true,
      });
    },
  );

  it('distinguishes cycles from a shared child in separate branches', () => {
    const shared = { id: 3 };
    expect(
      prepareAiExportValue({ first: shared, second: shared }).isTruncated,
    ).toBe(false);
    const circular: Record<string, unknown> = {};
    circular['self'] = circular;
    expect(prepareAiExportValue(circular)).toMatchObject({
      value: { self: '[Circular]' },
      isTruncated: true,
    });
  });

  it('does not call getters or toJSON and preserves dangerous property names', () => {
    let calls = 0;
    const payload = {
      get secret() {
        calls++;
        return 'secret';
      },
      toJSON() {
        calls++;
        return {};
      },
    };
    const prepared = prepareAiExportValue(payload);
    expect(calls).toBe(0);
    expect(prepared.isTruncated).toBe(true);
    const keys = prepareAiExportValue(JSON.parse('{"__proto__":{"id":1}}'));
    expect(JSON.stringify(keys.value)).toBe('{"__proto__":{"id":1}}');
  });

  it('bounds items, depth and strings', () => {
    expect(
      prepareAiExportValue(Array.from({ length: 51 }, (_, index) => index))
        .isTruncated,
    ).toBe(true);
    const text = prepareAiExportValue('a'.repeat(2000));
    expect((text.value as string).length).toBe(1000);
    expect(text.isTruncated).toBe(true);
    let deep: unknown = 1;
    for (let index = 0; index < 10; index++) deep = { child: deep };
    expect(prepareAiExportValue(deep).isTruncated).toBe(true);
  });

  it('enforces bytes during preparation, including escaped keys and Unicode', () => {
    const value = {
      'Русский\n': Array.from({ length: 50 }, () => 'я'.repeat(1000)),
    };
    const prepared = prepareAiExportValue(value, 512);
    expect(prepared.byteLength).toBeLessThanOrEqual(512);
    expect(prepared.isTruncated).toBe(true);
    expect(() => JSON.parse(JSON.stringify(prepared.value))).not.toThrow();
    const hugeKey = prepareAiExportValue({ ['a'.repeat(100000)]: true }, 256);
    expect(hugeKey.byteLength).toBeLessThanOrEqual(256);
    expect(hugeKey.isTruncated).toBe(true);
  });
});
