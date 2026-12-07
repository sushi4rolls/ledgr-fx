import { App, normalizePath } from "obsidian";

/**
 * Make sure the folder that will contain `filePath` exists.
 * Obsidian's vault.create() fails when the parent folder is missing, and the
 * original Ledgr only created the finance folder when the first transaction
 * was saved — so accounts/bills entered before that were never written.
 */
export async function ensureParentFolder(app: App, filePath: string): Promise<void> {
  const path = normalizePath(filePath);
  const idx = path.lastIndexOf("/");
  if (idx <= 0) return;
  await ensureFolder(app, path.slice(0, idx));
}

export async function ensureFolder(app: App, folder: string): Promise<void> {
  const path = normalizePath(folder);
  if (!path || path === "/") return;
  if (await app.vault.adapter.exists(path)) return;
  await app.vault.adapter.mkdir(path); // mkdir is recursive
}
