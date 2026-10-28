import { AiExportText } from '../models/ai-context-export.model';

/** Counts an escaped JSON string, stopping once the byte limit is exceeded. */
export function jsonStringBytes(value: string, maxBytes: number): number {
  let bytes = 2;
  for (let index = 0; index < value.length && bytes <= maxBytes; index++) {
    const code = value.charCodeAt(index);
    if (code === 34 || code === 92 || [8, 9, 10, 12, 13].includes(code)) {
      bytes += 2;
    } else if (code < 32) {
      bytes += 6;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        index++;
      } else bytes += 6;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      bytes += 6;
    } else bytes += code < 128 ? 1 : code < 2048 ? 2 : 3;
  }
  return bytes;
}

/** Serializes prepared JSON without allocating text beyond the byte limit. */
export function serializeAiExportJson(
  value: unknown,
  maxBytes: number,
): AiExportText {
  const chunks: string[] = [];
  let byteLength = 0;
  let isTooLarge = false;

  const append = (text: string, bytes = text.length): boolean => {
    if (byteLength + bytes > maxBytes) {
      isTooLarge = true;
      return false;
    }
    chunks.push(text);
    byteLength += bytes;
    return true;
  };

  const writeString = (text: string): boolean => {
    const bytes = jsonStringBytes(text, maxBytes - byteLength);
    if (bytes > maxBytes - byteLength) {
      isTooLarge = true;
      return false;
    }
    return append(JSON.stringify(text), bytes);
  };

  const write = (current: unknown): boolean => {
    if (typeof current === 'string') return writeString(current);
    if (
      current === null ||
      typeof current === 'boolean' ||
      typeof current === 'number'
    ) {
      return append(JSON.stringify(current));
    }
    if (Array.isArray(current)) {
      if (!append('[')) return false;
      for (let index = 0; index < current.length; index++) {
        if (index > 0 && !append(',')) return false;
        if (!write(current[index])) return false;
      }
      return append(']');
    }
    if (typeof current !== 'object' || current === null) {
      throw new TypeError('Expected prepared JSON data');
    }
    if (!append('{')) return false;
    let isFirst = true;
    for (const key in current) {
      if (!Object.hasOwn(current, key)) continue;
      const child = (current as Record<string, unknown>)[key];
      if (child === undefined) continue;
      if (!isFirst && !append(',')) return false;
      isFirst = false;
      if (!writeString(key) || !append(':') || !write(child)) return false;
    }
    return append('}');
  };

  write(value);
  return isTooLarge
    ? { text: '', byteLength: maxBytes + 1, isTooLarge: true }
    : { text: chunks.join(''), byteLength, isTooLarge: false };
}
