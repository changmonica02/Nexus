import { useState } from "react";
import { readWorkspaceView, workspaceKey, writeWorkspaceView } from "./workspaceSession";

export function useLifeViewPreference<T>(owner: string | null, field: string, fallback: T, preferInitial = false) {
  const key = workspaceKey(owner, field);
  const initialValue = () => preferInitial ? fallback : readWorkspaceView(key, fallback);
  const [state, setState] = useState(() => ({ key, value: initialValue() }));
  if (state.key !== key) setState({ key, value: initialValue() });

  function update(next: T) {
    writeWorkspaceView(key, next);
    setState({ key, value: next });
  }

  return [state.key === key ? state.value : initialValue(), update] as const;
}
