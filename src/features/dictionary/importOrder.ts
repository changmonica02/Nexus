import type { ImportReviewRecord } from "./persistentImport";

// Stable Kahn ordering. Match the previous "first ready, otherwise first remaining"
// rule even for duplicate targets, self-links and cycles.
export function importOrder(rows: ImportReviewRecord[]) {
  const counts = new Map<string, number>();
  const waiting = new Map<string, number[]>();
  const blocked = new Uint32Array(rows.length);
  const done = new Uint8Array(rows.length);
  const heap: number[] = [];
  function enqueue(index: number) {
    let pos = heap.length;
    while (pos > 0) {
      const parent = (pos - 1) >> 1;
      if (heap[parent] <= index) break;
      heap[pos] = heap[parent];
      pos = parent;
    }
    heap[pos] = index;
  }
  function dequeue() {
    const first = heap[0], last = heap.pop()!;
    if (heap.length) {
      let pos = 0;
      while (2 * pos + 1 < heap.length) {
        let child = 2 * pos + 1;
        if (child + 1 < heap.length && heap[child + 1] < heap[child]) child++;
        if (last <= heap[child]) break;
        heap[pos] = heap[child];
        pos = child;
      }
      heap[pos] = last;
    }
    return first;
  }
  for (const r of rows) counts.set(r.entry_id, (counts.get(r.entry_id) ?? 0) + 1);
  rows.forEach((row, i) => {
    for (const relation of row.item.draft.relations) {
      const target = String(relation.target_entry_id);
      if (!counts.has(target)) continue;
      if (!waiting.has(target)) waiting.set(target, []);
      waiting.get(target)!.push(i);
      blocked[i]++;
    }
    if (!blocked[i]) enqueue(i);
  });
  const result: ImportReviewRecord[] = [];
  let cursor = 0;
  while (result.length < rows.length) {
    while (done[cursor]) cursor++;
    const i = heap.length ? dequeue() : cursor;
    done[i] = 1;
    result.push(rows[i]);
    const id = rows[i].entry_id, left = counts.get(id)! - 1;
    counts.set(id, left);
    if (left === 0) {
      for (const j of waiting.get(id) ?? []) {
        if (!done[j] && --blocked[j] === 0) enqueue(j);
      }
    }
  }
  return result;
}
