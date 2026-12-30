import { describe, expect, it, vi } from 'vitest';
import { formatTreeValue } from './tree.utils';

describe('formatTreeValue', () => {
  it.each([
    { value: null, text: 'null' },
    { value: undefined, text: 'undefined' },
    { value: false, text: 'false' },
    { value: 0, text: '0' },
    { value: '', text: '""' },
    { value: 'false', text: '"false"' },
    { value: [], text: '[]' },
    { value: {}, text: '{}' },
    { value: [{ name: 'Ada' }], text: '[{name: "Ada"},...]' },
    { value: { a: [], b: {} }, text: '{a: [],...}' },
  ])('renders $text', ({ value, text }) => {
    expect(formatTreeValue(value)).toBe(text);
  });

  it('does not read object values omitted from a compact preview', () => {
    const read = vi.fn();
    const value = {
      first: 1,
      get omitted() {
        return read();
      },
    };
    expect(formatTreeValue(value)).toBe('{first: 1,...}');
    expect(read).not.toHaveBeenCalled();
  });
});
