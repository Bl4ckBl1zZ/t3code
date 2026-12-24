import { useAuth, useUser } from "@clerk/expo";
import { useAtomValue } from "@effect/atom-react";
import {
  guestResumeUrl,
  incomingGuestLink,
  openGuestThread,
} from "@t3tools/client-runtime/state/guest-share";
import type { GuestAppLink, GuestBookmark } from "@t3tools/contracts/guestShare";
import * as Effect from "effect/Effect";
import { openBrowserAsync } from "expo-web-browser";
import { useGT } from "gt-react-native";
import { useEffect, useRef } from "react";
import * as Dialog from "../../components/ui/Dialog";
import { appAtomRegistry } from "../../state/atom-registry";
import { resolveRelayClerkTokenOptions, resolveCloudPublicConfig } from "./publicConfig";

export function useOpenGuestThread() {
  const { user } = useUser();
  const { getToken } = useAuth();
  const gt = useGT();
  return async (target: GuestAppLink | GuestBookmark) => {
    if (!user) return;
    try {
      const session = await Effect.runPromise(
        openGuestThread(
          target,
          user,
          resolveCloudPublicConfig().relay.url,
          await getToken(resolveRelayClerkTokenOptions()),
        ),
      );
      await openBrowserAsync(guestResumeUrl(session));
    } catch {
      Dialog.alert(gt`Could not open the shared thread. Try again from the guest page.`);
    }
  };
}

export function GuestAppPrompt({ onSignIn }: { readonly onSignIn: () => void }) {
  const incoming = useAtomValue(incomingGuestLink);
  const { isLoaded, user } = useUser();
  const open = useOpenGuestThread();
  const gt = useGT();
  const shown = useRef<string | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- present a native confirmation once per incoming link and signed-in account
  useEffect(() => {
    if (!isLoaded || !incoming) return;
    const id = `${incoming.code}:${user?.id ?? ""}`;
    if (shown.current === id) return;
    shown.current = id;
    const clear = () => appAtomRegistry.set(incomingGuestLink, null);
    void Dialog.confirm({
      title: gt`Add to T3 Code`,
      message: gt`Save the shared thread from ${{ host: incoming.host }} to your account?`,
      confirmText: user ? gt`Add to T3 Code` : gt`Sign in`,
      onCancel: clear,
      onConfirm: () => {
        if (!user) {
          onSignIn();
          return;
        }
        clear();
        void open(incoming);
      },
    });
  }, [incoming, isLoaded, user, open, gt, onSignIn]);
  return null;
}
