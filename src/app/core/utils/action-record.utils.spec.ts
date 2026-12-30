import { describe, expect, it } from 'vitest';
import { isNgrxActionMessage, isNgrxActionRecord } from './action-record.utils';

describe('action record contract', () => {
  const fields = { id: 0, type: 'Reset', timestamp: 0 };
  const record = { ...fields, state: null };

  it.each([
    { input: record, accepted: true },
    {
      input: { ...record, state: false, isNew: false, isMeta: true },
      accepted: true,
    },
    { input: { ...record, id: 0.125, state: [] }, accepted: true },
    { input: Object.assign([], record), accepted: false },
    {
      input: Object.assign(Object.create({ state: {} }), fields),
      accepted: false,
    },
    { input: { ...record, id: '0' }, accepted: false },
    { input: { ...record, timestamp: NaN }, accepted: false },
  ])(
    'validates the record and its runtime envelope ($#)',
    ({ input, accepted }) => {
      expect(isNgrxActionRecord(input)).toBe(accepted);
      expect(isNgrxActionMessage({ type: 'NGRX_ACTION', payload: input })).toBe(
        accepted,
      );
    },
  );

  it('does not inspect the state or payload during validation', () => {
    const unreadable = {
      get nested() {
        throw new Error('unexpected traversal');
      },
    };
    expect(
      isNgrxActionRecord({ ...record, payload: unreadable, state: unreadable }),
    ).toBe(true);
  });
});
