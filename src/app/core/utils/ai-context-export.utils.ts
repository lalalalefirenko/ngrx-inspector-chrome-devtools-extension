import {
  AI_CONTEXT_PROMPT,
  AI_EXPORT_LIMITS,
  AI_EXPORT_MAX_BYTES,
  AI_EXPORT_PROMPT_VERSION,
  AI_EXPORT_SCHEMA_VERSION,
  AI_EXPORT_TRUNCATED,
} from '../constants/ai-context-export.constants';
import {
  AiContextExport,
  AiExportAction,
  AiExportSnapshot,
  AiExportText,
  PreparedAiExport,
} from '../models/ai-context-export.model';
import { serializeAiExportJson } from './ai-export-json.utils';
import { prepareAiExportValue } from './ai-export-value.utils';
import { summarizeStateChanges } from './state-change-summary.utils';

/** Prepares recent events first while preserving the captured output order. */
export function prepareAiExport(snapshot: AiExportSnapshot): PreparedAiExport {
  const firstTimestamp = snapshot.entries[0]?.record.timestamp ?? 0;
  const actions: AiExportAction[] = snapshot.entries.map(
    ({ record }, index) => ({
      sequence: index + 1,
      id: record.id,
      relativeTimeMs: record.timestamp - firstTimestamp,
      type: record.type,
      payloadStatus: 'unavailable',
      stateChanges: { status: 'unavailable', changedPaths: [] },
    }),
  );
  const stateBudget = {
    remainingVisits: AI_EXPORT_LIMITS.stateVisitsTotal,
    remainingPathBytes: AI_EXPORT_LIMITS.pathBytesTotal,
  };
  let payloadBytes = AI_EXPORT_LIMITS.payloadBytesTotal;
  for (let index = snapshot.entries.length - 1; index >= 0; index--) {
    const { record, previousRecord } = snapshot.entries[index];
    const action = actions[index];
    if (previousRecord) {
      action.stateChanges = summarizeStateChanges(
        previousRecord.state,
        record.state,
        stateBudget,
      );
    }
    if (record.payload === undefined) continue;
    if (payloadBytes < 13) {
      action.payload = AI_EXPORT_TRUNCATED;
      action.payloadStatus = 'truncated';
      continue;
    }
    const payload = prepareAiExportValue(
      record.payload,
      Math.min(payloadBytes, AI_EXPORT_LIMITS.payloadBytesPerAction),
    );
    payloadBytes -= payload.byteLength;
    action.payload = payload.value;
    action.payloadStatus = payload.isTruncated ? 'truncated' : 'included';
  }
  const gapBeforeSequences = snapshot.entries.flatMap((entry, index) =>
    entry.hasGapBefore ? [index + 1] : [],
  );
  return {
    actions,
    capture: {
      scope: 'retained-history',
      actionCount: actions.length,
      retentionLimit: snapshot.retentionLimit,
      evictedActionCount: snapshot.evictedActionCount,
      isStartTruncated: snapshot.isStartTruncated,
      hasGaps: snapshot.hasTrailingGap || gapBeforeSequences.length > 0,
      hasTrailingGap: snapshot.hasTrailingGap,
      gapBeforeSequences,
    },
  };
}

/** Builds a bounded prompt and JSON without visiting original snapshots. */
export function buildAiExportText(
  prepared: PreparedAiExport,
  scenario: string,
  includesPayloads: boolean,
): AiExportText {
  const data: AiContextExport = {
    schemaVersion: AI_EXPORT_SCHEMA_VERSION,
    promptVersion: AI_EXPORT_PROMPT_VERSION,
    scenario: scenario.trim() || null,
    capture: { ...prepared.capture, includesPayloads },
    actions: includesPayloads
      ? prepared.actions
      : prepared.actions.map((action) => {
          const result: AiExportAction = {
            ...action,
            payloadStatus: 'omitted',
          };
          delete result.payload;
          return result;
        }),
  };
  const prefix = AI_CONTEXT_PROMPT + '\n\n```json\n';
  const suffix = '\n```';
  const framingBytes = new TextEncoder().encode(prefix + suffix).length;
  const json = serializeAiExportJson(data, AI_EXPORT_MAX_BYTES - framingBytes);
  return json.isTooLarge
    ? { text: '', byteLength: AI_EXPORT_MAX_BYTES + 1, isTooLarge: true }
    : {
        text: prefix + json.text + suffix,
        byteLength: framingBytes + json.byteLength,
        isTooLarge: false,
      };
}
