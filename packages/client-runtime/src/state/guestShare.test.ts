import * as FetchHttpClient from "effect/http/FetchHttpClient";
import { GuestShareId } from "@t3tools/contracts/baseSchemas";
import * as Effect from "effect/Effect";
import { describe, expect, it } from "@effect/vitest";

import { canShareWithGuest, openGuestThread, guestBookmarks } from "./guestShare.ts";

describe("canShareWithGuest", () => {
  it("requires permission and the beta, and respects the environment's Connect policy", () => {
    const enabled = { settings: { guestSharingEnabled: true } };
    expect(canShareWithGuest(true, enabled)).toBe(true);
    expect(canShareWithGuest(false, enabled)).toBe(false);
    expect(canShareWithGuest(true, undefined)).toBe(false);
    expect(canShareWithGuest(true, { settings: { guestSharingEnabled: false } })).toBe(false);
    expect(
      canShareWithGuest(true, {
        ...enabled,
        managedPolicy: {
          organization: "Example",
          lockedSettings: [],
          limits: { connect: false },
        },
      }),
    ).toBe(false);
    expect(
      canShareWithGuest(true, {
        ...enabled,
        managedPolicy: { organization: "Example", lockedSettings: [] },
      }),
    ).toBe(true);
  });
});

it.effect("keeps the login on the relay and only a scoped bookmark in the account", () =>
  Effect.gen(function* () {
    const target = { host: "share.t3.test", shareId: GuestShareId.make("a".repeat(22)) };
    const saved = {
      ...target,
      expiresAt: "2099-01-01T00:00:00.000Z",
      title: "Review",
      bookmark: "b".repeat(43),
    };
    const code = "c".repeat(43);
    const ticket = "t".repeat(43);
    const accountKey = "k".repeat(86);
    const calls: unknown[] = [];
    const request: typeof fetch = async (url, options) => {
      const origin = new URL(String(url)).origin;
      calls.push([origin, new Headers(options?.headers).get("authorization"), options?.redirect]);
      return Response.json(origin === "https://relay.t3.test" ? { accountKey } : { saved, ticket });
    };
    let metadata: Record<string, unknown> = {};
    const account = {
      unsafeMetadata: {},
      update: async (params: { unsafeMetadata: Record<string, unknown> }) => {
        metadata = params.unsafeMetadata;
      },
    };
    const session = yield* openGuestThread(
      { ...target, code },
      account,
      "https://relay.t3.test",
      "login",
    ).pipe(Effect.provideService(FetchHttpClient.Fetch, request));
    expect(calls).toEqual([
      ["https://relay.t3.test", "Bearer login", "error"],
      ["https://share.t3.test", null, "error"],
    ]);
    expect(session).toEqual({ ...target, ticket });
    expect(metadata).toEqual({ t3GuestThreads: [saved] });
    expect(guestBookmarks(metadata, 0)).toEqual([saved]);
    expect(guestBookmarks(metadata, Date.parse(saved.expiresAt))).toEqual([]);
    const reusable = { ...saved, expiresAt: null };
    expect(guestBookmarks({ t3GuestThreads: [reusable] }, Date.parse(saved.expiresAt))).toEqual([
      reusable,
    ]);
  }),
);
