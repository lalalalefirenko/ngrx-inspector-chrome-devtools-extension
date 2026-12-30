import '../../../../action-record.js';
import { RuntimeMessage } from '../models/chrome-runtime-message.model';
import { NgrxActionRecord } from '../models/ngrx-action-record.model';

// The same classic script runs before content-script.js at document_start.
declare function ngrxInspectorIsActionRecord(
  value: unknown,
): value is NgrxActionRecord;
export const isNgrxActionRecord = ngrxInspectorIsActionRecord;

export function isNgrxActionMessage(
  value: unknown,
): value is RuntimeMessage<NgrxActionRecord> {
  if (typeof value !== 'object' || value === null) return false;
  const message = value as Record<string, unknown>;
  return (
    message['type'] === 'NGRX_ACTION' && isNgrxActionRecord(message['payload'])
  );
}
