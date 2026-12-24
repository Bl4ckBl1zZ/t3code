import * as Effect from "effect/Effect";
import * as Clock from "effect/Clock";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as Schema from "effect/Schema";
import * as Atom from "effect/reactivity/Atom";
import { type GuestAppLink, GuestAppResponse, GuestBookmark } from "@t3tools/contracts/guestShare";
import { managedCapabilityDenial } from "@t3tools/contracts/managedPolicy";
import type { ServerConfig } from "@t3tools/contracts/server";

/**
 * Whether an environment offers "Share with guest": the user may create links there, and its
 * Guest links beta is on (Settings > Labs). The server refuses links while the beta is off.
 * Guests arrive through T3 Connect, so a policy that turns Connect off hides sharing too.
 */
export function canShareWithGuest(
  permitted: boolean,
  config:
    | {
        readonly settings: Pick<ServerConfig["settings"], "guestSharingEnabled">;
        readonly managedPolicy?: ServerConfig["managedPolicy"];
      }
    | undefined,
) {
  return (
    permitted &&
    config?.settings.guestSharingEnabled === true &&
    managedCapabilityDenial(config.managedPolicy, "connect") === undefined
  );
}

export const incomingGuestLink = Atom.make<GuestAppLink | null>(null).pipe(Atom.keepAlive);

const isBookmark = Schema.is(GuestBookmark);
export function guestBookmarks(metadata: Record<string, unknown>, now: number) {
  const entries = metadata.t3GuestThreads;
  return Array.isArray(entries)
    ? entries
        .filter(isBookmark)
        .filter((entry) => entry.expiresAt === null || Date.parse(entry.expiresAt) > now)
    : [];
}

interface GuestAccount {
  readonly unsafeMetadata: Record<string, unknown>;
  readonly update: (params: { unsafeMetadata: Record<string, unknown> }) => Promise<unknown>;
}

export async function saveGuestBookmarks(account: GuestAccount, entries: readonly GuestBookmark[]) {
  await account.update({ unsafeMetadata: { ...account.unsafeMetadata, t3GuestThreads: entries } });
}

const decodeApp = Schema.decodeUnknownEffect(GuestAppResponse);
const decodeKey = Schema.decodeUnknownEffect(Schema.Struct({ accountKey: Schema.String }));

export const openGuestThread = Effect.fn("guest.openThread")(
  function* (
    target: GuestAppLink | GuestBookmark,
    account: GuestAccount,
    relayUrl: string | null,
    token: string | null,
  ) {
    if (!relayUrl || !token) return yield* Effect.fail("signed_out" as const);
    const { host, shareId } = target;
    const client = HttpClient.filterStatusOk(yield* HttpClient.HttpClient);
    const post = (url: string, body: unknown, authorization?: string) =>
      HttpClientRequest.post(url, { headers: authorization ? { authorization } : {} }).pipe(
        HttpClientRequest.bodyJson(body),
        Effect.flatMap(client.execute),
        Effect.flatMap((response) => response.json),
        Effect.timeout("15 seconds"),
      );
    const { accountKey } = yield* post(
      `${relayUrl.replace(/\/$/, "")}/v1/client/guest-account-key`,
      { host, shareId },
      `Bearer ${token}`,
    ).pipe(Effect.flatMap(decodeKey));
    const { ticket, saved } = yield* post(`https://${host}/api/guest/app`, {
      shareId,
      accountKey,
      access:
        "code" in target
          ? { code: target.code }
          : { bookmark: target.bookmark, author: target.author },
    }).pipe(Effect.flatMap(decodeApp));
    if (saved.host !== host || saved.shareId !== shareId)
      return yield* Effect.fail("unexpected_share" as const);
    if ("code" in target) {
      const others = guestBookmarks(account.unsafeMetadata, yield* Clock.currentTimeMillis).filter(
        (entry) => entry.host !== host || entry.shareId !== shareId,
      );
      yield* Effect.tryPromise({
        try: () => saveGuestBookmarks(account, [saved, ...others]),
        catch: () => "save_failed" as const,
      });
    }
    return { host, shareId, ticket };
  },
  Effect.provideService(FetchHttpClient.RequestInit, { redirect: "error", credentials: "omit" }),
  Effect.provide(FetchHttpClient.layer),
);

export const guestResumeUrl = ({
  host,
  shareId,
  ticket,
}: {
  host: string;
  shareId: string;
  ticket: string;
}) => `https://${host}/guest?share=${shareId}#resume=${ticket}`;
