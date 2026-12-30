import { TreeNode } from '../models/tree-node.model';

/**
 * Generates a preview string for the value of the current tree node (if the node has children).
 *
 * @param node The node to generate a preview for.
 * @returns A string representing the preview of the node's value.
 */
export const previewNodeValue = <T extends TreeNode<T>>(node: T): string => {
  const childCount = node.childCount ?? node.children?.length ?? 0;
  if (!childCount) {
    if (node.containerType === 'array') return '[]';
    if (node.containerType === 'object') return '{}';
    return '';
  }

  const isArrayNode: boolean =
    node.containerType === 'array' ||
    (node.containerType === undefined &&
      node.children?.every((c) => c.key.startsWith('[')) === true);

  // ARRAY (keys like [0], [1])
  if (isArrayNode) {
    const shown: number = Math.min(childCount, 5);
    const items: unknown[] = Array(shown).fill('{…}');

    return `[${items.join(', ')}${childCount > 5 ? ', ...' : ''}]`;
  }

  // OBJECT
  return '{...}';
};

/** Render a leaf or a compact preview of an added, removed or replaced subtree. */
export function formatTreeValue(value: unknown): string {
  if (typeof value === 'string') return `"${value}"`;
  if (value === null || typeof value !== 'object') return String(value);

  if (Array.isArray(value)) {
    return value.length ? `[${formatTreeValue(value[0])},...]` : '[]';
  }

  const keys = Object.keys(value);
  if (!keys.length) return '{}';

  const key = keys[0];
  const first = (value as Record<string, unknown>)[key];
  return `{${key}: ${formatTreeValue(first)}${keys.length > 1 ? ',...' : ''}}`;
}
