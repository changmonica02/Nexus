import { useState } from "react";

// Only view preferences live here. Drafts and finance records stay in their editors.
const preferences = new Map<string, unknown>();

export function useLifeViewPreference<T>(owner: string | null, field: string, fallback: T, preferInitial = false) {
  const key = owner ? JSON.stringify([owner, field]) : undefined;
  const [value, setValue] = useState<T>(() =>
    !preferInitial && key && preferences.has(key) ? preferences.get(key) as T : fallback
  );

  function update(next: T) {
    if (key) preferences.set(key, next);
    setValue(next);
  }

  return [value, update] as const;
}
