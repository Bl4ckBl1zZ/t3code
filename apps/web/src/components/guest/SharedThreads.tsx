import { useUser, useAuth } from "@clerk/react";
import { useAtomValue } from "@effect/atom-react";
import {
  guestBookmarks,
  guestResumeUrl,
  incomingGuestLink,
  openGuestThread,
  saveGuestBookmarks,
} from "@t3tools/client-runtime/state/guest-share";
import type { GuestAppLink, GuestBookmark } from "@t3tools/contracts/guestShare";
import { buildGuestAppLink, readGuestAppLink } from "@t3tools/shared/remote";
import * as Effect from "effect/Effect";
import { T, useGT } from "gt-react";
import { UsersIcon, XIcon } from "lucide-react";
import { useEffect, useState } from "react";
import {
  hasCloudPublicConfig,
  resolveCloudPublicConfig,
  resolveRelayClerkTokenOptions,
} from "~/cloud/publicConfig";
import { useNowMinute } from "~/hooks/useNowMinute";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { useT3ConnectAuthPrompt } from "../clerk/useT3ConnectAuthPrompt";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogPopup,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "../ui/dialog";
import { toastManager } from "../ui/toast";

export function SharedThreads() {
  return hasCloudPublicConfig() ? <AccountThreads /> : null;
}

const SIGN_IN_LINK = "t3:guest-sign-in";

export function GuestLinkDialog() {
  return hasCloudPublicConfig() ? <AccountGuestLink /> : null;
}

function AccountGuestLink() {
  const incoming = useAtomValue(incomingGuestLink);
  const { user } = useUser();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Clerk may reload the renderer during sign-in.
  useEffect(() => {
    if (!user && !incoming) return;
    try {
      const stored = sessionStorage.getItem(SIGN_IN_LINK);
      sessionStorage.removeItem(SIGN_IN_LINK);
      if (stored && !incoming) {
        const { url, expires } = JSON.parse(stored);
        if (typeof url === "string" && expires > Date.now()) {
          appAtomRegistry.set(incomingGuestLink, readGuestAppLink(url));
        }
      }
    } catch {}
  }, [user, incoming]);
  return incoming ? <SaveGuestLink incoming={incoming} /> : null;
}

function clearIncoming() {
  appAtomRegistry.set(incomingGuestLink, null);
}

function useOpenGuest() {
  const { user } = useUser();
  const gt = useGT();
  const { getToken } = useAuth();
  const { openAuthPrompt } = useT3ConnectAuthPrompt();
  const [busy, setBusy] = useState(false);
  const open = async (target: GuestBookmark | GuestAppLink) => {
    if (!user) {
      if ("code" in target) {
        try {
          sessionStorage.setItem(
            SIGN_IN_LINK,
            JSON.stringify({ url: buildGuestAppLink(target), expires: Date.now() + 300_000 }),
          );
        } catch {}
        clearIncoming();
      }
      openAuthPrompt();
      return;
    }
    const showError = () =>
      toastManager.add({
        type: "error",
        title: gt`Could not open the shared thread. Try again from the guest page.`,
      });
    setBusy(true);
    try {
      const session = await Effect.runPromise(
        openGuestThread(
          target,
          user,
          resolveCloudPublicConfig().relayUrl,
          await getToken(resolveRelayClerkTokenOptions()),
        ),
      );
      const openGuest = window.desktopBridge?.webLinks?.openGuest;
      if (openGuest) {
        if (!(await openGuest(session))) showError();
      } else {
        window.location.assign(guestResumeUrl(session));
      }
    } catch {
      showError();
    }
    if (target === appAtomRegistry.get(incomingGuestLink)) clearIncoming();
    setBusy(false);
  };
  return { open, user, busy, setBusy };
}

function AccountThreads() {
  const { open, user, busy, setBusy } = useOpenGuest();
  const gt = useGT();
  const now = useNowMinute();
  const bookmarks = user ? guestBookmarks(user.unsafeMetadata, Date.parse(`${now}Z`)) : [];
  return bookmarks.length ? (
    <section className="mb-3 px-2">
      <h3 className="mb-1 text-xs font-medium text-muted-foreground">
        <T>Shared with me</T>
      </h3>
      {bookmarks.map((entry) => (
        <div key={entry.shareId} className="flex items-center gap-1">
          <button
            type="button"
            className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md px-2 text-sm hover:bg-accent"
            disabled={busy}
            aria-description={entry.host}
            onClick={() => void open(entry)}
          >
            <UsersIcon className="size-3.5 shrink-0 text-muted-foreground" />
            <span dir="auto" className="truncate">
              {entry.title || entry.host}
            </span>
          </button>
          <Button
            size="icon-xs"
            variant="ghost-muted"
            disabled={busy}
            aria-label={gt`Remove shared thread`}
            onClick={async () => {
              if (!user) return;
              setBusy(true);
              try {
                await saveGuestBookmarks(
                  user,
                  bookmarks.filter((other) => other !== entry),
                );
              } catch {
                toastManager.add({
                  type: "error",
                  title: gt`Could not remove the shared thread.`,
                });
              }
              setBusy(false);
            }}
          >
            <XIcon />
          </Button>
        </div>
      ))}
    </section>
  ) : null;
}

function SaveGuestLink({ incoming }: { readonly incoming: GuestAppLink }) {
  const { open, user, busy } = useOpenGuest();
  const gt = useGT();
  return (
    <Dialog
      open
      onOpenChange={(value) => {
        if (!value && !busy) clearIncoming();
      }}
    >
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            <T>Add to T3 Code</T>
          </DialogTitle>
          <DialogDescription>{gt`Save the shared thread from ${{ host: incoming.host }} to your account?`}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={clearIncoming}>
            <T>Cancel</T>
          </Button>
          <Button disabled={busy} onClick={() => void open(incoming)}>
            {user ? gt`Add to T3 Code` : gt`Sign in`}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
