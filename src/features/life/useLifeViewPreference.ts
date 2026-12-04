import { useLayoutEffect, useRef, useState, type UIEvent } from "react";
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

export function useWorkspaceScroll<T extends HTMLElement>(owner: string | null, surface: string) {
  const key = workspaceKey(owner, "scroll", surface);
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    if (ref.current) ref.current.scrollTop = readWorkspaceView(key, 0);
  }, [key]);
  return {
    ref,
    onScroll: (event: UIEvent<T>) => writeWorkspaceView(key, event.currentTarget.scrollTop),
  };
}
