import {
  AI_EXPORT_LIMITS,
  AI_EXPORT_TRUNCATED,
} from '../constants/ai-context-export.constants';
import { AiExportJsonValue } from '../models/ai-context-export.model';
import { jsonStringBytes } from './ai-export-json.utils';

/** Prepares a JSON-safe payload while budgeting escaped output bytes. */
export function prepareAiExportValue(
  value: unknown,
  maxBytes = AI_EXPORT_LIMITS.payloadBytesPerAction,
): { value: AiExportJsonValue; isTruncated: boolean; byteLength: number } {
  const limit = Math.max(
    13,
    Math.min(maxBytes, AI_EXPORT_LIMITS.payloadBytesPerAction),
  );
  let remaining = limit;
  let visits = 0;
  let isTruncated = false;
  const ancestors = new WeakSet<object>();

  const spend = (bytes: number): boolean => {
    if (bytes > remaining) {
      isTruncated = true;
      return false;
    }
    remaining -= bytes;
    return true;
  };
  const marker = (
    text = AI_EXPORT_TRUNCATED,
  ): AiExportJsonValue | undefined => {
    isTruncated = true;
    return spend(jsonStringBytes(text, remaining)) ? text : undefined;
  };
  const copy = (
    current: unknown,
    depth: number,
  ): AiExportJsonValue | undefined => {
    if (
      visits >= AI_EXPORT_LIMITS.payloadVisits ||
      depth > AI_EXPORT_LIMITS.payloadDepth
    )
      return marker();
    visits++;
    if (
      current === null ||
      typeof current === 'boolean' ||
      (typeof current === 'number' && Number.isFinite(current))
    ) {
      return spend(JSON.stringify(current).length) ? current : undefined;
    }
    if (typeof current === 'string') {
      let text = current;
      if (text.length > AI_EXPORT_LIMITS.payloadStringLength) {
        text =
          text.slice(
            0,
            AI_EXPORT_LIMITS.payloadStringLength - AI_EXPORT_TRUNCATED.length,
          ) + AI_EXPORT_TRUNCATED;
        isTruncated = true;
      }
      const bytes = jsonStringBytes(text, remaining);
      if (bytes > remaining) return marker();
      return spend(bytes) ? text : undefined;
    }
    if (typeof current !== 'object') return marker('[Unsupported]');
    if (ancestors.has(current)) return marker('[Circular]');
    const isArray = Array.isArray(current);
    const prototype = Object.getPrototypeOf(current);
    if (!isArray && prototype !== Object.prototype && prototype !== null)
      return marker('[Unsupported]');
    if (!spend(2)) return undefined;
    ancestors.add(current);
    const result: { [key: string]: AiExportJsonValue } = Object.create(null);
    const items: AiExportJsonValue[] = [];
    let count = 0;
    const add = (key: string): boolean => {
      if (
        count >= AI_EXPORT_LIMITS.payloadItems ||
        visits >= AI_EXPORT_LIMITS.payloadVisits
      ) {
        isTruncated = true;
        return false;
      }
      const overhead =
        (count ? 1 : 0) + (isArray ? 0 : jsonStringBytes(key, remaining) + 1);
      if (!spend(overhead)) return false;
      const descriptor = Object.getOwnPropertyDescriptor(current, key);
      const child =
        descriptor && 'value' in descriptor
          ? copy(descriptor.value, depth + 1)
          : marker('[Unsupported]');
      if (child === undefined) {
        isTruncated = true;
        return false;
      }
      if (isArray) items.push(child);
      else result[key] = child;
      count++;
      return true;
    };
    if (isArray) {
      for (let index = 0; index < current.length; index++) {
        if (!add(String(index))) break;
      }
    } else {
      for (const key in current) {
        if (Object.hasOwn(current, key) && !add(key)) break;
      }
    }
    ancestors.delete(current);
    return isArray ? items : result;
  };

  const copied = copy(value, 0);
  const prepared = copied === undefined ? AI_EXPORT_TRUNCATED : copied;
  // The only root fallback is the reserved, thirteen-byte truncation marker.
  const serialized = JSON.stringify(prepared);
  return {
    value: prepared,
    isTruncated,
    byteLength: new TextEncoder().encode(serialized).length,
  };
}
