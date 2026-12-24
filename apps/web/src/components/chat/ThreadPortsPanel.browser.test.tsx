import { RegistryContext } from "@effect/atom-react";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { DiscoveredLocalServer } from "@t3tools/contracts/preview";
import * as Option from "effect/Option";
import type * as Atom from "effect/reactivity/Atom";
import { Profiler } from "react";
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import type { ThreadPortRow } from "./threadPorts";

const ENV_ID = EnvironmentId.make("env");

const makePresentation = (options?: {
  readonly localServerStop?: boolean;
  readonly revision?: number;
}) => ({
  connection: { phase: "connected" as const },
  entry: {
    target: {
      _tag: "BearerConnectionTarget" as const,
      connectionId: "saved:remote",
      label: "Remote",
    },
    profile: Option.none(),
    pinned: false,
  },
  serverConfig: {
    environment: {
      capabilities: {
        localServerStop: options?.localServerStop ?? false,
      },
    },
    revision: options?.revision ?? 0,
  },
});

const mocks = vi.hoisted(() => ({
  shell: { openExternal: vi.fn(async (_url: string) => undefined) },
  presentationAtom: null as Atom.Writable<ReturnType<typeof makePresentation> | null> | null,
}));

const rows = Array.from({ length: 10 }, (_, index): ThreadPortRow => ({
  key: `loopback:${3000 + index}`,
  url: `http://localhost:${3000 + index}`,
  label: `localhost:${3000 + index}`,
  status: "running",
  pinned: false,
  processName: "node",
  startedBy: "agent",
  server: {
    pid: index,
    port: 3000 + index,
    url: `http://localhost:${3000 + index}`,
    terminal: null,
    processName: "node",
  } as DiscoveredLocalServer,
}));

vi.mock("~/env", () => ({ isElectron: true }));
vi.mock(import("../../state/portForwards"), async (importOriginal) => ({
  ...(await importOriginal()),
  canForwardPorts: () => true,
  useForwardLocality: () => "remote" as const,
  usePortForwards: () => [],
  forwardPort: (async (environmentId: string, remotePort: number) => ({
    environmentId,
    remotePort,
    localPort: 45000,
  })) as never,
}));
vi.mock(import("../../state/session"), async (importOriginal) => ({
  ...(await importOriginal()),
  useEnvironmentScope: () => true,
}));
vi.mock(import("../../state/presentation"), async (importOriginal) => {
  const { useAtomValue } = await import("@effect/atom-react");
  const { Atom: ReactivityAtom } = await import("effect/reactivity");
  const actual = await importOriginal();
  const presentationAtom = ReactivityAtom.make<ReturnType<typeof makePresentation> | null>(null);
  mocks.presentationAtom = presentationAtom;
  const presentationsAtom = ReactivityAtom.make((get) => {
    const presentation = get(presentationAtom);
    return presentation === null ? new Map() : new Map([[EnvironmentId.make("env"), presentation]]);
  });
  return {
    ...actual,
    environmentPresentations: {
      ...actual.environmentPresentations,
      presentationAtom: (() => presentationAtom) as never,
      presentationsAtom: presentationsAtom as never,
    },
    useEnvironmentPresentation: (() => ({
      isReady: true,
      presentation: useAtomValue(presentationAtom),
    })) as never,
  };
});
vi.mock(import("../../state/preview"), async (importOriginal) => {
  const { Atom: ReactivityAtom } = await import("effect/reactivity");
  const actual = await importOriginal();
  return {
    ...actual,
    previewEnvironment: {
      ...actual.previewEnvironment,
      stopLocalServer: {
        ...actual.previewEnvironment.stopLocalServer,
        permissionAtom: (() => ReactivityAtom.make(true)) as never,
      },
    },
  };
});
vi.mock(import("../../localApi"), async (importOriginal) => ({
  ...(await importOriginal()),
  readLocalApi: (() => ({ shell: mocks.shell })) as never,
  ensureLocalApi: (() => ({ shell: mocks.shell })) as never,
}));
vi.mock(import("./threadPorts"), async (importOriginal) => ({
  ...(await importOriginal()),
  threadPortRows: () => rows,
}));

import { appAtomRegistry } from "../../rpc/atomRegistry";
import { act, render } from "../../../test/render";
import { ThreadPortsPanel } from "./ThreadPortsPanel";

function setup() {
  appAtomRegistry.set(mocks.presentationAtom!, makePresentation());
  mocks.shell.openExternal.mockClear();
}

const panel = (threadId: string) => (
  <RegistryContext.Provider value={appAtomRegistry}>
    <ThreadPortsPanel
      environmentId={ENV_ID}
      threadId={ThreadId.make(threadId)}
      pinnedUrl={undefined}
    />
  </RegistryContext.Provider>
);

it("opens a remote port in the system browser through the forward it starts", async () => {
  setup();
  await using _screen = await render(panel("a"));
  await page.getByRole("button", { name: "Open localhost:3000 in browser" }).click();
  await vi.waitFor(() =>
    expect(mocks.shell.openExternal).toHaveBeenCalledWith("http://localhost:45000/"),
  );
});

it("skips re-renders on unrelated environment config updates when ports are listed", async () => {
  setup();

  let updateCommits = 0;
  await using _screen = await render(
    <Profiler
      id="ThreadPortsPanel-with-ports"
      onRender={(_id, phase) => {
        if (phase === "update") updateCommits += 1;
      }}
    >
      {panel("b")}
    </Profiler>,
  );

  await expect.element(page.getByText("localhost:3000", { exact: true })).toBeVisible();
  updateCommits = 0;

  for (let revision = 1; revision <= 3; revision++) {
    await act(() => {
      appAtomRegistry.set(
        mocks.presentationAtom!,
        makePresentation({ localServerStop: false, revision }),
      );
    });
  }
  expect(updateCommits).toBe(0);

  // Real capability change still updates the UI.
  await act(() => {
    appAtomRegistry.set(
      mocks.presentationAtom!,
      makePresentation({ localServerStop: true, revision: 4 }),
    );
  });
  await expect
    .element(page.getByRole("button", { name: "Stop localhost:3000" }))
    .toBeInTheDocument();
});
