import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActionFilter } from '../models/filter.model';
import { NgrxActionRecord } from '../models/ngrx-action-record.model';
import { ActionsStore } from './actions-store.service';
import { SettingsStoreService } from './settings-store.service';

describe('ActionsStore', () => {
  const filters = signal<ActionFilter[]>([]);
  let store: ActionsStore;

  const record = (id: number, type = 'Increment'): NgrxActionRecord => ({
    id,
    type,
    payload: { id },
    state: { count: id },
    timestamp: id,
  });

  const select = (action: NgrxActionRecord) =>
    store.select(store.rowFor(action).recordId);

  beforeEach(() => {
    vi.useFakeTimers();
    filters.set([]);
    TestBed.configureTestingModule({
      providers: [{ provide: SettingsStoreService, useValue: { filters } }],
    });
    store = TestBed.inject(ActionsStore);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it('keeps the selected record after it is evicted from the bounded history', () => {
    const selected = record(1);
    store.add(selected);
    select(selected);
    for (let id = 2; id <= 250; id++) store.add(record(id));

    expect(store.actions()).toHaveLength(200);
    expect(store.visibleActions()).toHaveLength(100);
    expect(store.actions()).not.toContain(selected);
    expect(store.selectedAction()).toBe(selected);
  });

  it('keeps the selected record when search hides it', () => {
    const selected = record(1, 'Selected action');
    store.add(selected);
    select(selected);
    store.searchValue.set('Unrelated');

    expect(store.visibleActions()).toEqual([]);
    expect(store.selectedAction()).toBe(selected);
  });

  it('keeps the selected record when prefix filtering hides it', () => {
    const selected = record(1, '[Users] Load');
    store.add(selected);
    select(selected);
    filters.set([{ id: 'users', pattern: '[Users]', enabled: true }]);

    expect(store.visibleActions()).toEqual([]);
    expect(store.selectedAction()).toBe(selected);
  });

  it('ignores selection of an unknown ID instead of losing the current selection', () => {
    const selected = record(1);
    store.add(selected);
    select(selected);
    store.select(999);

    expect(store.selectedAction()).toBe(selected);
  });

  it('replaces the selection when another action is clicked', () => {
    const first = record(1);
    const second = record(2);
    store.add(first);
    store.add(second);
    select(first);
    select(second);

    expect(store.selectedAction()).toBe(second);
    expect(store.selectedPreviousAction()).toBe(first);
  });

  it('captures the raw predecessor even when it is filtered out', () => {
    const previous = record(1, 'Hidden');
    const selected = record(2, 'Selected');
    store.add(previous);
    store.add(selected);
    filters.set([{ id: 'hidden', pattern: 'Hidden', enabled: true }]);
    select(selected);
    for (let id = 3; id <= 250; id++) store.add(record(id));

    expect(store.selectedPreviousAction()).toBe(previous);
    expect(store.selectedAction()).toBe(selected);
  });

  it('preserves the captured predecessor when reselecting the same action', () => {
    const previous = record(1);
    const selected = record(2);
    store.add(previous);
    store.add(selected);
    select(selected);
    for (let id = 3; id <= 201; id++) store.add(record(id));
    expect(store.actions()[0]).toBe(selected);
    select(selected);

    expect(store.selectedPreviousAction()).toBe(previous);
  });

  it('shows the retained row only while the selected action is outside the visible list', () => {
    const selected = record(1, 'Selected');
    store.add(selected);
    select(selected);
    expect(store.retainedSelectedAction()).toBeUndefined();
    for (let id = 2; id <= 101; id++) store.add(record(id));

    expect(store.actions()).toContain(selected);
    expect(store.retainedSelectedAction()).toBe(selected);
    store.searchValue.set('Selected');
    expect(store.retainedSelectedAction()).toBeUndefined();
  });

  it('does not replace a missing baseline with a later snapshot', () => {
    store.add(record(1));
    store.select(1);
    for (let id = 2; id <= 250; id++) store.add(record(id));

    expect(store.selectedPreviousAction()).toBeUndefined();
  });

  it.each(['clear', 'reset'] as const)(
    '%s releases a selection outside the history',
    (method) => {
      store.add(record(0));
      store.add(record(1));
      store.select(1);
      for (let id = 2; id <= 250; id++) store.add(record(id));
      store[method]();

      expect(store.selectedAction()).toBeUndefined();
      expect(store.selectedPreviousAction()).toBeUndefined();
      expect(store.retainedSelectedAction()).toBeUndefined();
      expect(store.latestVisibleAction()).toBeUndefined();
    },
  );

  it('bounds highlight bookkeeping and timers during a burst', () => {
    for (let id = 1; id <= 3000; id++) store.add(record(id));

    expect(store.newIds().size).toBe(200);
    expect(store.newIds().has(1)).toBe(false);
    expect(store.newIds().has(3000)).toBe(true);
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(2300);
    expect(store.newIds().size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([1, 2])(
    'expires highlights independently when the second source ID is %i',
    (id) => {
      const second = record(id);
      store.add(record(1));
      vi.advanceTimersByTime(1000);
      store.add(second);
      expect(store.newIds().size).toBe(2);
      vi.advanceTimersByTime(1300);

      expect([...store.newIds()]).toEqual([store.rowFor(second).recordId]);
      vi.advanceTimersByTime(1000);
      expect(store.newIds().size).toBe(0);
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it('coalesces nearby expirations without keeping a polling timer alive', () => {
    const schedule = vi.spyOn(globalThis, 'setTimeout');
    try {
      for (let id = 1; id <= 200; id++) {
        store.add(record(id));
        vi.advanceTimersByTime(1);
      }
      vi.advanceTimersByTime(2350);

      expect(store.newIds().size).toBe(0);
      expect(vi.getTimerCount()).toBe(0);
      expect(schedule.mock.calls.length).toBeLessThanOrEqual(6);
    } finally {
      schedule.mockRestore();
    }
  });

  it.each(['clear', 'reset', 'ngOnDestroy'] as const)(
    '%s cancels pending highlight work',
    (method) => {
      store.add(record(1));
      store[method]();
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it('keeps captured comparisons but prevents diffs across a capture gap', () => {
    const first = record(1);
    const second = record(2);
    store.add(first);
    store.add(second);
    store.select(2);
    store.markCaptureGap();
    expect(store.selectedPreviousAction()).toBe(first);
    const resumed = record(3);
    store.add(resumed);
    store.select(3);
    expect(store.selectedPreviousAction()).toBeUndefined();
    store.add(record(4));
    store.select(4);
    expect(store.selectedPreviousAction()).toBe(resumed);
    store.select(2);
    expect(store.selectedPreviousAction()).toBe(first);
    store.select(3);
    expect(store.selectedPreviousAction()).toBeUndefined();
  });

  it('does not turn a pre-pause snapshot preserved by Clear into a valid baseline', () => {
    store.add(record(1));
    store.markCaptureGap();
    store.clear();
    store.add(record(2));
    store.select(2);
    expect(store.selectedPreviousAction()).toBeUndefined();
  });

  it('does not compare across skipped bridge IDs and resumes on the next action', () => {
    store.add(record(0));
    const resumed = record(2, 'Unrelated');
    store.add(resumed);
    store.add(record(3));

    expect(store.captureExportSnapshot().entries).toMatchObject([
      { hasGapBefore: false },
      { hasGapBefore: true, previousRecord: undefined },
      { hasGapBefore: false, previousRecord: resumed },
    ]);
  });

  it('keeps replays distinct and breaks the comparison when IDs restart', () => {
    const first = record(0);
    store.add(first);
    store.add(record(1));
    store.add(first);
    const replay = store.actions()[2];
    expect(store.rowFor(replay).recordId).not.toBe(
      store.rowFor(first).recordId,
    );
    select(replay);
    expect(store.selectedAction()).toBe(replay);
    expect(store.selectedPreviousAction()).toBeUndefined();
    expect(store.captureExportSnapshot().entries[0].hasGapBefore).toBe(false);
  });

  it('checks the sequence against the baseline retained by Clear', () => {
    store.add(record(42));
    store.clear();
    store.add(record(44));
    expect(store.captureExportSnapshot().entries[0]).toMatchObject({
      hasGapBefore: true,
      previousRecord: undefined,
    });
  });

  it('allows fractional mock IDs without inferring capture gaps', () => {
    const first = record(0.7);
    store.add(first);
    store.add(record(0.2));
    expect(store.captureExportSnapshot().entries[1]).toMatchObject({
      hasGapBefore: false,
      previousRecord: first,
    });
  });

  it('exports all retained events independently of filters and duplicate IDs', () => {
    for (let index = 0; index < 150; index++) store.add(record(index % 2));
    store.searchValue.set('Unrelated');
    filters.set([{ id: 'all', pattern: 'Increment', enabled: true }]);
    const snapshot = store.captureExportSnapshot();
    expect(snapshot.entries).toHaveLength(150);
    expect(snapshot.entries[1].previousRecord).toBe(snapshot.entries[0].record);
    expect(snapshot.retentionLimit).toBe(200);
    store.add(record(200));
    expect(snapshot.entries).toHaveLength(150);
  });

  it('counts evictions and resets capture metadata on Clear', () => {
    for (let id = 1; id <= 250; id++) store.add(record(id));
    expect(store.captureExportSnapshot()).toMatchObject({
      evictedActionCount: 50,
      isStartTruncated: true,
    });
    expect(
      store.captureExportSnapshot().entries[0].previousRecord,
    ).toBeUndefined();
    const epoch = store.historyEpoch();
    store.clear();
    expect(store.historyEpoch()).toBe(epoch + 1);
    expect(store.captureExportSnapshot()).toMatchObject({
      entries: [],
      evictedActionCount: 0,
      isStartTruncated: false,
    });
    for (let id = 251; id <= 450; id++) store.add(record(id));
    expect(store.captureExportSnapshot().evictedActionCount).toBe(0);
  });

  it('uses the Clear baseline without exporting it', () => {
    const baseline = record(1);
    store.add(baseline);
    store.clear();
    store.add(record(2));
    const snapshot = store.captureExportSnapshot();
    expect(snapshot.entries).toHaveLength(1);
    expect(snapshot.entries[0].record.id).toBe(2);
    expect(snapshot.entries[0].previousRecord?.state).toEqual(baseline.state);
  });

  it('exports internal and trailing gaps without comparisons across them', () => {
    store.add(record(1));
    store.markCaptureGap();
    expect(store.captureExportSnapshot().hasTrailingGap).toBe(true);
    store.clear();
    store.add(record(2));
    const entry = store.captureExportSnapshot().entries[0];
    expect(entry.hasGapBefore).toBe(true);
    expect(entry.previousRecord).toBeUndefined();
    expect(store.captureExportSnapshot().hasTrailingGap).toBe(false);
  });

  it('starts one new epoch on navigation and clears the previous session gap', () => {
    store.add(record(1));
    store.markCaptureGap();
    const epoch = store.historyEpoch();
    store.reset();
    expect(store.historyEpoch()).toBe(epoch + 1);
    expect(store.captureExportSnapshot().hasTrailingGap).toBe(false);
    store.add(record(2));
    expect(store.captureExportSnapshot().entries[0].hasGapBefore).toBe(false);
  });
});
