import { AI_EXPORT_LIMITS } from '../constants/ai-context-export.constants';
import {
  StateChangeSummary,
  StateSummaryBudget,
} from '../models/ai-context-export.model';
import { serializeAiExportJson } from './ai-export-json.utils';

/** Compares snapshots with bounded visits and changed-path output. */
export function summarizeStateChanges(
  previousState: unknown,
  currentState: unknown,
  budget: StateSummaryBudget,
): StateChangeSummary {
  const changedPaths: (string | number)[][] = [];
  let visits = 0;
  let pathBytes = 0;
  let isTruncated = false;
  const addPath = (path: (string | number)[]): void => {
    const available = Math.min(
      AI_EXPORT_LIMITS.pathBytesPerAction - pathBytes,
      budget.remainingPathBytes,
    );
    const serialized = serializeAiExportJson(path, available);
    if (
      changedPaths.length >= AI_EXPORT_LIMITS.pathsPerAction ||
      serialized.isTooLarge
    ) {
      isTruncated = true;
      return;
    }
    changedPaths.push(path);
    pathBytes += serialized.byteLength;
    budget.remainingPathBytes -= serialized.byteLength;
  };
  const compare = (
    previous: unknown,
    current: unknown,
    path: (string | number)[],
  ): void => {
    if (isTruncated) return;
    if (
      visits >= AI_EXPORT_LIMITS.stateVisitsPerAction ||
      budget.remainingVisits <= 0 ||
      path.length > AI_EXPORT_LIMITS.stateDepth
    ) {
      isTruncated = true;
      return;
    }
    visits++;
    budget.remainingVisits--;
    if (Object.is(previous, current)) return;
    if (
      !previous ||
      !current ||
      typeof previous !== 'object' ||
      typeof current !== 'object'
    ) {
      addPath(path);
      return;
    }
    if (Array.isArray(previous) !== Array.isArray(current)) {
      addPath(path);
      return;
    }
    if (Array.isArray(previous) && Array.isArray(current)) {
      if (previous.length !== current.length) {
        addPath(path);
        return;
      }
      for (let index = 0; index < current.length && !isTruncated; index++) {
        compare(previous[index], current[index], [...path, index]);
      }
      return;
    }
    const before = previous as Record<string, unknown>;
    const after = current as Record<string, unknown>;
    for (const key in before) {
      if (isTruncated) break;
      if (!Object.hasOwn(before, key)) continue;
      if (!Object.hasOwn(after, key)) {
        compareOwn(before, key, after, [...path, key], true);
      } else compareOwn(before, key, after, [...path, key], false);
    }
    for (const key in after) {
      if (isTruncated) break;
      if (Object.hasOwn(after, key) && !Object.hasOwn(before, key)) {
        compareOwn(after, key, before, [...path, key], true);
      }
    }
  };
  const compareOwn = (
    source: Record<string, unknown>,
    key: string,
    other: Record<string, unknown>,
    path: (string | number)[],
    isMissing: boolean,
  ): void => {
    if (isMissing) {
      // Presence changes matter even when the value itself is undefined.
      compare(false, true, path);
      return;
    }
    const before = Object.getOwnPropertyDescriptor(source, key);
    const after = Object.getOwnPropertyDescriptor(other, key);
    if (!before || !after || !('value' in before) || !('value' in after)) {
      isTruncated = true;
      return;
    }
    compare(before.value, after.value, path);
  };
  compare(previousState, currentState, []);
  return {
    status: isTruncated
      ? 'truncated'
      : changedPaths.length
        ? 'changed'
        : 'unchanged',
    changedPaths,
  };
}
