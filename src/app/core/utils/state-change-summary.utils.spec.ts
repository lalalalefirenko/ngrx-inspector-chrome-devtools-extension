import { describe, expect, it } from 'vitest';
import { summarizeStateChanges } from './state-change-summary.utils';

describe('summarizeStateChanges', () => {
  const budget = () => ({ remainingVisits: 20000, remainingPathBytes: 32768 });

  it('finds nested changes without retaining values', () => {
    expect(
      summarizeStateChanges(
        { employees: { isLoading: true } },
        { employees: { isLoading: false } },
        budget(),
      ),
    ).toEqual({
      status: 'changed',
      changedPaths: [['employees', 'isLoading']],
    });
  });

  it('compares values rather than snapshot references', () => {
    expect(
      summarizeStateChanges({ ids: [1, 2] }, { ids: [1, 2] }, budget()),
    ).toEqual({ status: 'unchanged', changedPaths: [] });
  });

  it('handles root changes, object presence and array indices', () => {
    expect(summarizeStateChanges(null, {}, budget()).changedPaths).toEqual([
      [],
    ]);
    expect(
      summarizeStateChanges(
        { removed: undefined },
        { added: undefined },
        budget(),
      ).changedPaths,
    ).toEqual([['removed'], ['added']]);
    expect(
      summarizeStateChanges([1, 2], [1, 3], budget()).changedPaths,
    ).toEqual([[1]]);
    expect(summarizeStateChanges([1], [1, 2], budget()).changedPaths).toEqual([
      [],
    ]);
  });

  it('marks incomplete work instead of reporting equal states', () => {
    const shared = { remainingVisits: 3, remainingPathBytes: 1000 };
    expect(summarizeStateChanges([1, 2, 3], [1, 2, 3], shared).status).toBe(
      'truncated',
    );
    expect(shared.remainingVisits).toBe(0);
    expect(summarizeStateChanges(1, 1, shared).status).toBe('truncated');
  });

  it('bounds path count, depth and bytes', () => {
    const before = Object.fromEntries(
      Array.from({ length: 30 }, (_, index) => ['key' + index, 1]),
    );
    const after = Object.fromEntries(
      Object.keys(before).map((key) => [key, 2]),
    );
    const result = summarizeStateChanges(before, after, budget());
    expect(result.status).toBe('truncated');
    expect(result.changedPaths).toHaveLength(20);
    expect(
      summarizeStateChanges({ ['a'.repeat(10000)]: 1 }, {}, budget()),
    ).toEqual({ status: 'truncated', changedPaths: [] });
    let first: unknown = 1;
    let second: unknown = 2;
    for (let index = 0; index < 15; index++) {
      first = { child: first };
      second = { child: second };
    }
    expect(summarizeStateChanges(first, second, budget()).status).toBe(
      'truncated',
    );
  });
});
