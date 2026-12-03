type TreeItem = { id: string; parent_id: string | null };

/**
 * The item itself plus every item below it. Cycle-safe: a visited set stops
 * malformed data from looping forever, even though the database rejects cycles.
 */
export function subtreeIds<T extends TreeItem>(
  items: T[],
  rootId: string | null,
): Set<string> {
  if (!rootId) return new Set();

  const children = new Map<string, string[]>();

  for (const item of items) {
    if (!item.parent_id) continue;
    const list = children.get(item.parent_id) ?? [];
    list.push(item.id);
    children.set(item.parent_id, list);
  }

  const result = new Set<string>();
  const stack = [rootId];

  while (stack.length > 0) {
    const id = stack.pop();
    if (!id || result.has(id)) continue;
    result.add(id);
    stack.push(...(children.get(id) ?? []));
  }

  return result;
}
