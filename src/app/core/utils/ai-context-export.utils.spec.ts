import { describe, expect, it, vi } from 'vitest';
import {
  AiContextExport,
  AiExportSnapshot,
} from '../models/ai-context-export.model';
import { NgrxActionRecord } from '../models/ngrx-action-record.model';
import { AI_EXPORT_MAX_BYTES } from '../constants/ai-context-export.constants';
import { buildAiExportText, prepareAiExport } from './ai-context-export.utils';

describe('AI context export', () => {
  const record = (
    id: number,
    state: unknown,
    payload: unknown = {},
  ): NgrxActionRecord => ({
    id,
    type: 'Action ' + id,
    timestamp: id * 100,
    state,
    payload,
  });
  const snapshot = (records: NgrxActionRecord[]): AiExportSnapshot => ({
    entries: records.map((current, index) => ({
      record: current,
      previousRecord: records[index - 1],
      hasGapBefore: false,
    })),
    retentionLimit: 200,
    evictedActionCount: 0,
    isStartTruncated: false,
    hasTrailingGap: false,
    historyEpoch: 0,
  });
  const data = (text: string): AiContextExport =>
    JSON.parse(text.split('```json\n')[1].split('\n```')[0]);

  it('matches the complete V1 contract', () => {
    const first = record(42, { employees: { isLoading: true, ids: [] } });
    const second = record(
      43,
      { employees: { isLoading: false, ids: [1, 2] } },
      { employeeIds: [1, 2] },
    );
    first.type = '[Employees Page] Refresh';
    second.type = '[Employees API] Load Success';
    second.timestamp = first.timestamp + 180;
    const result = buildAiExportText(
      prepareAiExport(snapshot([first, second])),
      '  Открыл страницу  ',
      true,
    );
    expect(data(result.text)).toEqual({
      schemaVersion: 1,
      promptVersion: 2,
      scenario: 'Открыл страницу',
      capture: {
        scope: 'retained-history',
        actionCount: 2,
        retentionLimit: 200,
        evictedActionCount: 0,
        isStartTruncated: false,
        hasGaps: false,
        hasTrailingGap: false,
        gapBeforeSequences: [],
        includesPayloads: true,
      },
      actions: [
        {
          sequence: 1,
          id: 42,
          relativeTimeMs: 0,
          type: first.type,
          payloadStatus: 'included',
          payload: {},
          stateChanges: { status: 'unavailable', changedPaths: [] },
        },
        {
          sequence: 2,
          id: 43,
          relativeTimeMs: 180,
          type: second.type,
          payloadStatus: 'included',
          payload: { employeeIds: [1, 2] },
          stateChanges: {
            status: 'changed',
            changedPaths: [
              ['employees', 'isLoading'],
              ['employees', 'ids'],
            ],
          },
        },
      ],
    });
    expect(result.byteLength).toBe(
      new TextEncoder().encode(result.text).length,
    );
  });

  it('removes payload and updates its status without mutating prepared data', () => {
    const prepared = prepareAiExport(
      snapshot([record(1, {}, { secret: 'visible' })]),
    );
    const hidden = data(buildAiExportText(prepared, ' ', false).text);
    expect(hidden.scenario).toBeNull();
    expect(hidden.capture.includesPayloads).toBe(false);
    expect(hidden.actions[0].payloadStatus).toBe('omitted');
    expect(hidden.actions[0]).not.toHaveProperty('payload');
    expect(prepared.actions[0].payload).toEqual({ secret: 'visible' });
  });

  it('preserves capture order, repeated IDs and gaps', () => {
    const first = record(1, undefined, undefined);
    first.payload = undefined;
    const second = record(1, null, null);
    second.timestamp = first.timestamp - 1;
    const capture = snapshot([first, second]);
    capture.entries[1].previousRecord = undefined;
    capture.entries[1].hasGapBefore = true;
    capture.hasTrailingGap = true;
    capture.evictedActionCount = 10;
    capture.isStartTruncated = true;
    const result = data(
      buildAiExportText(prepareAiExport(capture), '', true).text,
    );
    expect(result.capture).toMatchObject({
      hasGaps: true,
      hasTrailingGap: true,
      gapBeforeSequences: [2],
      evictedActionCount: 10,
    });
    expect(result.actions.map((action) => action.sequence)).toEqual([1, 2]);
    expect(result.actions[1].relativeTimeMs).toBe(-1);
    expect(result.actions[0].payloadStatus).toBe('unavailable');
    expect(result.actions[1].payload).toBeNull();
    expect(result.actions[1].stateChanges.status).toBe('unavailable');
  });

  it('distinguishes an undefined state value from a missing predecessor', () => {
    expect(
      prepareAiExport(snapshot([record(1, undefined), record(2, null)]))
        .actions[1].stateChanges,
    ).toEqual({ status: 'changed', changedPaths: [[]] });
  });

  it('gives the shared state budget to recent events', () => {
    const records = Array.from({ length: 200 }, (_, index) =>
      record(index, {
        padding: Array.from({ length: 998 }, () => 0),
        value: index,
      }),
    );
    const result = prepareAiExport(snapshot(records));
    expect(result.actions[199].stateChanges).toEqual({
      status: 'changed',
      changedPaths: [['value']],
    });
    expect(result.actions[1].stateChanges.status).toBe('truncated');
    expect(result.actions.map((action) => action.id)).toEqual(
      records.map((action) => action.id),
    );
  });

  it('bounds the large-payload case before creating multi-megabyte text', () => {
    const payload = Array.from({ length: 50 }, () => 'a'.repeat(1000));
    const records = Array.from({ length: 200 }, (_, index) =>
      record(index, index, payload),
    );
    const prepared = prepareAiExport(snapshot(records));
    const payloadBytes = new TextEncoder().encode(
      JSON.stringify(prepared.actions.map((action) => action.payload)),
    ).length;
    expect(payloadBytes).toBeLessThan(70 * 1024);
    expect(prepared.actions[0].payload).toBe('[Truncated]');
    const result = buildAiExportText(prepared, '', true);
    expect(result.isTooLarge).toBe(false);
    expect(result.byteLength).toBeLessThanOrEqual(AI_EXPORT_MAX_BYTES);
  });

  it('rejects huge action names before stringifying them', () => {
    const huge = 'a'.repeat(1_000_000);
    const current = record(1, 1);
    current.type = huge;
    const prepared = prepareAiExport(snapshot([current]));
    const stringify = vi.spyOn(JSON, 'stringify');
    try {
      expect(buildAiExportText(prepared, '', true)).toEqual({
        text: '',
        byteLength: AI_EXPORT_MAX_BYTES + 1,
        isTooLarge: true,
      });
      expect(stringify.mock.calls.some(([value]) => value === huge)).toBe(
        false,
      );
    } finally {
      stringify.mockRestore();
    }
  });

  it('does not access source state when the description changes', () => {
    const current = record(1, {});
    const prepared = prepareAiExport(snapshot([current]));
    Object.defineProperty(current, 'state', {
      get: () => {
        throw new Error('State was accessed again');
      },
    });
    expect(() =>
      buildAiExportText(prepared, 'New description', false),
    ).not.toThrow();
    expect(
      data(buildAiExportText(prepareAiExport(snapshot([])), '', false).text)
        .actions,
    ).toEqual([]);
  });
});
