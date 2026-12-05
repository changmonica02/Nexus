// A browser tab owns its recovery state. Keys include the authenticated account.
const views = new Map<string, unknown>();
const drafts = new Map<string, unknown>();
const namespace = "nexus.workspace.v1.";

export function workspaceKey(owner: string | null | undefined, ...parts: unknown[]) {
  return owner ? JSON.stringify([owner, ...parts]) : undefined;
}

function read<T>(kind: "view" | "draft", memory: Map<string, unknown>, key: string): T | undefined {
  if (memory.has(key)) return memory.get(key) as T | undefined;
  try {
    const encoded = window.sessionStorage.getItem(namespace + kind + "." + key);
    return encoded === null ? undefined : JSON.parse(encoded) as T;
  } catch {
    return undefined;
  }
}

function write(kind: "view" | "draft", memory: Map<string, unknown>, key: string, value: unknown) {
  memory.set(key, value);
  try {
    const slot = namespace + kind + "." + key;
    if (value === undefined) window.sessionStorage.removeItem(slot);
    else window.sessionStorage.setItem(slot, JSON.stringify(value));
  } catch {
    // Storage restrictions and quota can still allow in-document recovery.
  }
}

export function readWorkspaceView<T>(key: string | undefined, fallback: T): T {
  const value = key ? read<T>("view", views, key) : undefined;
  return value === undefined ? fallback : value;
}

export function writeWorkspaceView<T>(key: string | undefined, value: T) {
  if (key) write("view", views, key, value);
}

export function readWorkspaceDraft<T>(key: string | undefined): T | undefined {
  return key ? read<T>("draft", drafts, key) : undefined;
}

export function stashWorkspaceDraft<T>(key: string | undefined, value: T) {
  if (key) write("draft", drafts, key, structuredClone(value));
}

export function discardWorkspaceDraft(key: string | undefined) {
  if (key) write("draft", drafts, key, undefined);
}
