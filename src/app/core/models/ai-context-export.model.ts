import { NgrxActionRecord } from './ngrx-action-record.model';

/** A JSON-compatible value prepared for export. */
export type AiExportJsonValue =
  | null
  | boolean
  | number
  | string
  | AiExportJsonValue[]
  | { [key: string]: AiExportJsonValue };

/** A captured event and its valid, unfiltered predecessor. */
export interface AiExportSnapshotEntry {
  record: NgrxActionRecord;
  previousRecord: NgrxActionRecord | undefined;
  hasGapBefore: boolean;
}

/** Short-lived references used to prepare an export. */
export interface AiExportSnapshot {
  entries: AiExportSnapshotEntry[];
  retentionLimit: number;
  evictedActionCount: number;
  isStartTruncated: boolean;
  hasTrailingGap: boolean;
  historyEpoch: number;
}

/** A bounded summary of state changes, without state values. */
export interface StateChangeSummary {
  status: 'changed' | 'unchanged' | 'unavailable' | 'truncated';
  changedPaths: (string | number)[][];
}

/** Shared work and output budgets for state summaries. */
export interface StateSummaryBudget {
  remainingVisits: number;
  remainingPathBytes: number;
}

/** One event in the versioned export. */
export interface AiExportAction {
  sequence: number;
  id: number;
  relativeTimeMs: number;
  type: string;
  payloadStatus: 'included' | 'omitted' | 'unavailable' | 'truncated';
  payload?: AiExportJsonValue;
  stateChanges: StateChangeSummary;
}

/** Capture boundaries and known omissions. */
export interface AiExportCapture {
  scope: 'retained-history';
  actionCount: number;
  retentionLimit: number;
  evictedActionCount: number;
  isStartTruncated: boolean;
  hasGaps: boolean;
  hasTrailingGap: boolean;
  gapBeforeSequences: number[];
  includesPayloads: boolean;
}

/** The complete JSON contract for Copy for AI V1. */
export interface AiContextExport {
  schemaVersion: number;
  promptVersion: number;
  scenario: string | null;
  capture: AiExportCapture;
  actions: AiExportAction[];
}

/** Prepared values that do not retain original state snapshots. */
export interface PreparedAiExport {
  capture: Omit<AiExportCapture, 'includesPayloads'>;
  actions: AiExportAction[];
}

/** Text bounded in UTF-8; oversized results contain no partial text. */
export interface AiExportText {
  text: string;
  byteLength: number;
  isTooLarge: boolean;
}
