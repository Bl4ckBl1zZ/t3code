import { isSameOrInsideProjectPath, normalizeProjectPathForComparison } from "@t3tools/shared/path";

import type { Project, ThreadShell } from "./types";

/**
 * Worktrees that deleting `deletingThreadIds` together leaves with no thread,
 * each mapped to the deleting threads that hold it. A single delete is a batch
 * of one. Confirming deletion force-removes the folder, so a worktree that any
 * other thread's checkout or any project's root lies in is never included.
 */
export function getWorktreesOrphanedByDeletion(
  threads: ReadonlyArray<Pick<ThreadShell, "id" | "worktreePath">>,
  deletingThreadIds: ReadonlySet<ThreadShell["id"]>,
  projects: ReadonlyArray<Pick<Project, "workspaceRoot">> = [],
): ReadonlyMap<string, ReadonlyArray<ThreadShell["id"]>> {
  // Threads can store one worktree as `/repo/wt` and `/repo/wt/`, and
  // confirming deletion force-removes the checkout for every thread on it.
  const ownersByKey = new Map<
    string,
    { readonly worktreePath: string; readonly owners: ThreadShell["id"][] }
  >();
  for (const thread of threads) {
    const worktreePath = thread.worktreePath?.trim();
    if (!worktreePath) continue;
    const key = normalizeProjectPathForComparison(worktreePath);
    const entry = ownersByKey.get(key);
    if (entry) entry.owners.push(thread.id);
    else ownersByKey.set(key, { worktreePath, owners: [thread.id] });
  }

  const orphaned = new Map<string, ReadonlyArray<ThreadShell["id"]>>();
  for (const { worktreePath, owners } of ownersByKey.values()) {
    if (
      owners.every((id) => deletingThreadIds.has(id)) &&
      !isWorktreeHeldByOtherThread(threads, worktreePath, deletingThreadIds, projects)
    ) {
      orphaned.set(worktreePath, owners);
    }
  }
  return orphaned;
}

/**
 * Whether a thread outside `removedThreadIds` works in `worktreePath` or a folder inside it,
 * or a project's root lies there.
 */
export function isWorktreeHeldByOtherThread(
  threads: ReadonlyArray<Pick<ThreadShell, "id" | "worktreePath">>,
  worktreePath: string,
  removedThreadIds: ReadonlySet<ThreadShell["id"]>,
  projects: ReadonlyArray<Pick<Project, "workspaceRoot">> = [],
): boolean {
  const root = worktreePath.trim();
  return (
    threads.some((thread) => {
      const path = thread.worktreePath?.trim();
      return (
        !removedThreadIds.has(thread.id) &&
        path !== undefined &&
        path !== "" &&
        isSameOrInsideProjectPath(root, path)
      );
    }) || projects.some((project) => isSameOrInsideProjectPath(root, project.workspaceRoot))
  );
}

const MAX_LISTED_WORKTREES = 5;

/** The one question asked before removing the worktrees a delete leaves unused. */
export function formatOrphanedWorktreeRemovalMessage(input: {
  readonly threadCount: number;
  readonly worktreePaths: ReadonlyArray<string>;
}): string {
  const { threadCount, worktreePaths } = input;
  const single = worktreePaths.length === 1;
  const listed = worktreePaths.slice(0, MAX_LISTED_WORKTREES).map(formatWorktreePathForDisplay);
  const unlisted = worktreePaths.length - listed.length;
  return [
    `${threadCount === 1 ? "This thread is the only one" : "These threads are the only ones"} linked to ${single ? "this worktree" : `${worktreePaths.length} worktrees`}:`,
    ...listed,
    ...(unlisted > 0 ? [`and ${unlisted} more`] : []),
    "",
    single ? "Delete the worktree too?" : "Delete the worktrees too?",
  ].join("\n");
}

export function formatWorktreePathForDisplay(worktreePath: string): string {
  const trimmed = worktreePath.trim();
  if (!trimmed) {
    return worktreePath;
  }

  const normalized = trimmed.replace(/\\/g, "/").replace(/\/+$/, "");
  const parts = normalized.split("/");
  const lastPart = parts[parts.length - 1]?.trim() ?? "";
  return lastPart.length > 0 ? lastPart : trimmed;
}
