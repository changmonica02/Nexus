// Session-only state. Each account has a separate view and draft namespace.
const views = new Map<string, unknown>();
const drafts = new Map<string, unknown>();

export function workspaceKey(owner: string | null | undefined, ...parts: unknown[]) {
  return owner ? JSON.stringify([owner, ...parts]) : undefined;
}

export function readWorkspaceView<T>(key: string | undefined, fallback: T): T {
  return key && views.has(key) ? views.get(key) as T : fallback;
}

export function writeWorkspaceView<T>(key: string | undefined, value: T) {
  if (key) views.set(key, value);
}

export function readWorkspaceDraft<T>(key: string | undefined): T | undefined {
  return key ? drafts.get(key) as T | undefined : undefined;
}

export function stashWorkspaceDraft<T>(key: string | undefined, value: T) {
  if (key) drafts.set(key, structuredClone(value));
}

export function discardWorkspaceDraft(key: string | undefined) {
  if (key) drafts.delete(key);
}
