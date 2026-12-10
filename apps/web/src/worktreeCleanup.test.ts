import { EnvironmentId, ProjectId, ProviderInstanceId, ThreadId } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { DEFAULT_INTERACTION_MODE, DEFAULT_RUNTIME_MODE, type Thread } from "./types";
import { makeThreadFixture } from "./test-fixtures";
import {
  formatOrphanedWorktreeRemovalMessage,
  getWorktreesOrphanedByDeletion,
  isWorktreeHeldByOtherThread,
} from "./worktreeCleanup";

const localEnvironmentId = EnvironmentId.make("environment-local");

function makeThread(overrides: Partial<Thread> = {}): Thread {
  return makeThreadFixture({
    id: ThreadId.make("thread-1"),
    environmentId: localEnvironmentId,
    projectId: ProjectId.make("project-1"),
    title: "Thread",
    modelSelection: {
      instanceId: ProviderInstanceId.make("codex"),
      model: "gpt-5.3-codex",
    },
    runtimeMode: DEFAULT_RUNTIME_MODE,
    interactionMode: DEFAULT_INTERACTION_MODE,
    runtime: null,
    messages: [],
    proposedPlans: [],
    createdAt: "2026-02-13T00:00:00.000Z",
    updatedAt: "2026-02-13T00:00:00.000Z",
    archivedAt: null,
    settledOverride: null,
    settledAt: null,
    deletedAt: null,
    latestRun: null,
    branch: null,
    worktreePath: null,
    ...overrides,
  });
}

describe("getWorktreesOrphanedByDeletion", () => {
  const featureA = "/tmp/repo/worktrees/feature-a";
  const featureB = "/tmp/repo/worktrees/feature-b";
  const threads = [
    makeThread({ id: ThreadId.make("thread-1"), worktreePath: featureA }),
    makeThread({ id: ThreadId.make("thread-2"), worktreePath: featureA }),
    makeThread({ id: ThreadId.make("thread-3"), worktreePath: featureB }),
    makeThread({ id: ThreadId.make("thread-4"), worktreePath: null }),
  ];
  const deleting = (...ids: string[]) => new Set(ids.map((id) => ThreadId.make(id)));

  it("keeps a worktree another thread still links to", () => {
    expect([...getWorktreesOrphanedByDeletion(threads, deleting("thread-1")).keys()]).toEqual([]);
  });

  it("orphans a shared worktree once every thread holding it is in the batch", () => {
    const orphaned = getWorktreesOrphanedByDeletion(
      threads,
      deleting("thread-1", "thread-2", "thread-3", "thread-4"),
    );
    expect([...orphaned]).toEqual([
      [featureA, [ThreadId.make("thread-1"), ThreadId.make("thread-2")]],
      [featureB, [ThreadId.make("thread-3")]],
    ]);
  });

  it("keeps a worktree another thread works in a checkout inside of", () => {
    const nested = [
      makeThread({ id: ThreadId.make("thread-1"), worktreePath: featureA }),
      makeThread({ id: ThreadId.make("thread-2"), worktreePath: `${featureA}/nested` }),
    ];
    expect([...getWorktreesOrphanedByDeletion(nested, deleting("thread-1")).keys()]).toEqual([]);
  });

  it("keeps a worktree a project's root is or lies inside", () => {
    const single = [makeThread({ id: ThreadId.make("thread-1"), worktreePath: featureA })];
    for (const workspaceRoot of [`${featureA}/`, `${featureA}/packages/app`]) {
      expect([
        ...getWorktreesOrphanedByDeletion(single, deleting("thread-1"), [{ workspaceRoot }]).keys(),
      ]).toEqual([]);
    }
    expect([
      ...getWorktreesOrphanedByDeletion(single, deleting("thread-1"), [
        { workspaceRoot: "/tmp/repo" },
        { workspaceRoot: `${featureA}-2` },
      ]).keys(),
    ]).toEqual([featureA]);
  });

  it("ignores deleted threads without a worktree and unknown ids", () => {
    expect([...getWorktreesOrphanedByDeletion(threads, deleting("thread-4", "missing"))]).toEqual(
      [],
    );
  });
});

describe("formatOrphanedWorktreeRemovalMessage", () => {
  it("asks about a single worktree in the singular", () => {
    expect(
      formatOrphanedWorktreeRemovalMessage({
        threadCount: 1,
        worktreePaths: ["/tmp/repo/worktrees/feature-a"],
      }),
    ).toBe(
      "This thread is the only one linked to this worktree:\nfeature-a\n\nDelete the worktree too?",
    );
  });

  it("lists at most five worktrees for a batch", () => {
    const worktreePaths = Array.from({ length: 7 }, (_, index) => `/tmp/wt/feature-${index}`);
    expect(formatOrphanedWorktreeRemovalMessage({ threadCount: 8, worktreePaths })).toBe(
      [
        "These threads are the only ones linked to 7 worktrees:",
        "feature-0",
        "feature-1",
        "feature-2",
        "feature-3",
        "feature-4",
        "and 2 more",
        "",
        "Delete the worktrees too?",
      ].join("\n"),
    );
  });

  it("returns null when another thread works in a checkout inside the worktree", () => {
    const threads = [
      makeThread({
        id: ThreadId.make("thread-1"),
        worktreePath: "/tmp/repo/worktrees/feature-a",
      }),
      makeThread({
        id: ThreadId.make("thread-2"),
        worktreePath: "/tmp/repo/worktrees/feature-a/nested",
      }),
    ];
    const result = getOrphanedWorktreePathForThread(threads, ThreadId.make("thread-1"));
    expect(result).toBeNull();
  });

  it("returns null when a project's root is the worktree or inside it", () => {
    const threads = [makeThread({ worktreePath: "/tmp/repo/worktrees/feature-a" })];
    for (const workspaceRoot of [
      "/tmp/repo/worktrees/feature-a/",
      "/tmp/repo/worktrees/feature-a/packages/app",
    ]) {
      expect(
        getOrphanedWorktreePathForThread(threads, ThreadId.make("thread-1"), [{ workspaceRoot }]),
      ).toBeNull();
    }
    expect(
      getOrphanedWorktreePathForThread(threads, ThreadId.make("thread-1"), [
        { workspaceRoot: "/tmp/repo" },
        { workspaceRoot: "/tmp/repo/worktrees/feature-a-2" },
      ]),
    ).toBe("/tmp/repo/worktrees/feature-a");
  });

  it.each([
    ["/tmp/repo/worktrees/feature-a", "/tmp/repo/worktrees/feature-a/"],
    ["C:\\repo\\worktrees\\feature-a", "c:/repo/worktrees/feature-a/"],
  ])("treats %s and %s as the same worktree", (targetPath, otherPath) => {
    const threads = [
      makeThread({ id: ThreadId.make("thread-1"), worktreePath: targetPath }),
      makeThread({ id: ThreadId.make("thread-2"), worktreePath: otherPath }),
    ];
    const orphaned = (...ids: string[]) => [
      ...getWorktreesOrphanedByDeletion(threads, new Set(ids.map((id) => ThreadId.make(id)))),
    ];
    expect(orphaned("thread-1")).toEqual([]);
    expect(orphaned("thread-2")).toEqual([]);
    expect(orphaned("thread-1", "thread-2")).toEqual([
      [targetPath, [ThreadId.make("thread-1"), ThreadId.make("thread-2")]],
    ]);
  });

  it("sees a thread that joined the worktree after the delete was confirmed", () => {
    const removed = new Set([ThreadId.make("thread-1")]);
    const deleting = makeThread({
      id: ThreadId.make("thread-1"),
      worktreePath: "/tmp/repo/worktrees/feature-a",
    });
    expect(isWorktreeHeldByOtherThread([deleting], "/tmp/repo/worktrees/feature-a", removed)).toBe(
      false,
    );
    const joined = makeThread({
      id: ThreadId.make("thread-2"),
      worktreePath: "/tmp/repo/worktrees/feature-a/",
    });
    expect(
      isWorktreeHeldByOtherThread([deleting, joined], "/tmp/repo/worktrees/feature-a", removed),
    ).toBe(true);
  });
});
