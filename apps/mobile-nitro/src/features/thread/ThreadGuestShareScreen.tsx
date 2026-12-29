import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import { useAtomValue } from "@effect/atom-react";
import { canShareWithGuest } from "@t3tools/client-runtime/state/guest-share";
import { threadErrorText } from "@t3tools/client-runtime/state/threads";
import {
  isAtomCommandInterrupted,
  runAtomCommand,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ThreadGuestShare } from "@t3tools/contracts/guestShare";
import * as DateTime from "effect/DateTime";
import { msg } from "gt-i18n";
import { useEffect, useState } from "react";
import { useRoute } from "nitro-ui-navigation";
import { Text, View } from "nitro-ui-renderer";

import { m as mNow, useMessages } from "../../i18n/messages.ts";
import type { DetailRoutes } from "../../routes.ts";
import { appAtomRegistry } from "../../state/registry.ts";
import { Switch } from "../../ui/Switch.tsx";
import { serverEnvironment, useEnvironmentScope } from "../../state/server.ts";
import { environmentServerConfigsAtom } from "../../state/threadList.ts";
import { environmentThreadDetails } from "../../state/threads.ts";
import { Button } from "../../ui/Button.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { ScrollPage } from "../../ui/ScrollPage.tsx";
import { useTheme } from "../../ui/theme.ts";
import { copyText, shareUrl, showAlert } from "../../ui/uikit.ts";

const PENDING_MESSAGES_NOTICE = msg(
  "Send or dismiss pending guest messages in the thread before creating a new link.",
);
const COPY_FEEDBACK_MS = 1200;

type CreateState =
  | { readonly status: "idle" }
  | { readonly status: "creating" }
  | { readonly status: "created"; readonly url: string; readonly share: ThreadGuestShare }
  | { readonly status: "failed"; readonly message: string };

/** apps/mobile's useCanShareWithGuest: may create links here, with the Guest links beta on. */
export function useCanShareWithGuest(environmentId: EnvironmentId): boolean {
  const permitted = useAtomValue(serverEnvironment.createGuestShare.permissionAtom(environmentId));
  return useAtomValue(environmentServerConfigsAtom, (configs) =>
    canShareWithGuest(permitted, configs.get(environmentId)),
  );
}

/** Flips once `deadlineMs` passes, like apps/mobile's useDeadlinePassed. */
function useDeadlinePassed(deadlineMs: number | null): boolean {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (deadlineMs === null || deadlineMs <= Date.now()) return;
    const timer = setTimeout(
      () => setNow(Date.now()),
      Math.min(deadlineMs - Date.now() + 50, 2 ** 31 - 1),
    );
    return () => clearTimeout(timer);
  }, [deadlineMs]);
  return deadlineMs !== null && deadlineMs <= now;
}

/** apps/mobile's ThreadGuestShareSheet: a guest link for the thread. */
export function ThreadGuestShareScreen() {
  const theme = useTheme();
  const m = useMessages();
  const params = useRoute().params as DetailRoutes["ThreadGuestShare"];
  const { environmentId, threadId } = params;
  const [threadRef] = useState<ScopedThreadRef>(() => ({ environmentId, threadId }));
  // Read the share as the detail has it; from the thread list the detail loads only now.
  // Only the share, not the whole thread: a running agent changes the thread many times a second.
  const guestShare = useAtomValue(
    environmentThreadDetails.threadAtom(threadRef),
    (thread) => thread?.projection.thread.guestShare ?? null,
  );
  const threadLoaded = useAtomValue(
    environmentThreadDetails.threadAtom(threadRef),
    (thread) => thread !== null,
  );
  const threadDeleted = useAtomValue(
    environmentThreadDetails.statusAtom(threadRef),
    (status) => status === "deleted",
  );
  const threadLoadError = useAtomValue(environmentThreadDetails.errorAtom(threadRef));
  const shareExpired = useDeadlinePassed(
    guestShare?.expiresAt ? Date.parse(guestShare.expiresAt) : null,
  );
  const activeShare = shareExpired ? null : guestShare;
  const hasPendingMessages =
    guestShare?.messages.some((message) => message.status === "pending") ?? false;
  const canOperate = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const [direct, setDirect] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const current = !replacing && activeShare?.expiresAt === null ? activeShare : null;
  const directSend = current ? Boolean(current.directSend) : canOperate && direct;
  const directMessagesLabel = m(msg("Allow direct messages to the agent"));
  const canCreate = useAtomValue(serverEnvironment.createGuestShare.permissionAtom(environmentId));
  const [state, setState] = useState<CreateState>({ status: "idle" });
  const [copiedAt, setCopiedAt] = useState<number | null>(null);
  const copyEnded = useDeadlinePassed(copiedAt === null ? null : copiedAt + COPY_FEEDBACK_MS);
  const copied = copiedAt !== null && !copyEnded;
  const creating = state.status === "creating";
  const createdAtMs = state.status === "created" ? Date.parse(state.share.createdAt) : null;
  const threadMovedOn = useAtomValue(
    environmentThreadDetails.threadAtom(threadRef),
    (thread) =>
      thread !== null &&
      createdAtMs !== null &&
      DateTime.toEpochMillis(thread.projection.thread.updatedAt) >= createdAtMs,
  );

  const create = async () => {
    if (hasPendingMessages && !current) {
      void showAlert(m(msg("Guest messages are waiting")), m(PENDING_MESSAGES_NOTICE));
      return;
    }
    setState({ status: "creating" });
    const result = await runAtomCommand(
      appAtomRegistry,
      serverEnvironment.createGuestShare,
      {
        environmentId,
        input: { threadId, directSend, ...(current ? { existingShareId: current.id } : {}) },
      },
      { reportFailure: false },
    );
    if (result._tag === "Success") {
      setState({ status: "created", url: result.value.url, share: result.value.share });
      return;
    }
    if (isAtomCommandInterrupted(result)) {
      setState({ status: "idle" });
      return;
    }
    const error = squashAtomCommandFailure(result);
    setState({
      status: "failed",
      message: error instanceof Error ? error.message : mNow(msg("Could not create a guest link.")),
    });
  };

  const createdExpired = useDeadlinePassed(
    state.status === "created" && state.share.expiresAt ? Date.parse(state.share.expiresAt) : null,
  );
  const createdLink =
    state.status === "created" &&
    !createdExpired &&
    !threadDeleted &&
    (!threadMovedOn ||
      (activeShare?.id === state.share.id &&
        (activeShare.expiresAt === null || activeShare.guestName === null)))
      ? state
      : null;

  return (
    <View layout={{ flex: 1 }} style={{ background: theme.screen }}>
      <ScrollPage gap={20} paddingTop={16} paddingBottom={24} paddingHorizontal={20}>
        {createdLink !== null ? (
          <>
            <View key="link" layout={{ gap: 8 }}>
              <View
                layout={{ padding: 14, borderWidth: 1 }}
                style={{
                  background: theme.inputBackground,
                  borderColor: theme.inputBorder,
                  cornerRadius: 16,
                }}
              >
                <Text fontSize={14} color={theme.foreground} numberOfLines={3}>
                  {createdLink.url}
                </Text>
              </View>
              <Text fontSize={12} color={theme.muted} layout={{ paddingLeft: 4 }}>
                {m(msg("Anyone with this link can join until you stop sharing."))}
              </Text>
            </View>
            <View key="actions" layout={{ flexDirection: "row", gap: 12 }}>
              <View layout={{ flex: 1 }}>
                <Button
                  label={copied ? m(msg("Copied")) : m(msg("Copy"))}
                  icon={copied ? "checkmark" : "doc.on.doc"}
                  fullWidth
                  onPress={() => {
                    copyText(createdLink.url);
                    setCopiedAt(Date.now());
                  }}
                />
              </View>
              <View layout={{ flex: 1 }}>
                <Button
                  label={m(msg("Share"))}
                  icon="square.and.arrow.up"
                  tone="primary"
                  fullWidth
                  onPress={() => shareUrl(createdLink.url)}
                />
              </View>
            </View>
          </>
        ) : (
          <>
            <View key="about" layout={{ flexDirection: "row", gap: 12 }}>
              <View
                layout={{
                  width: 40,
                  height: 40,
                  alignItems: "center",
                  justifyContent: "center",
                  borderWidth: 1,
                }}
                style={{ background: theme.card, borderColor: theme.border, cornerRadius: 20 }}
              >
                <Icon name="person.badge.plus" size={18} color={theme.foreground} />
              </View>
              <Text fontSize={14} color={theme.secondary} numberOfLines={0} layout={{ flex: 1 }}>
                {m(
                  msg(
                    "The guest sees the thread as you do, including command output and the agent's reasoning.",
                  ),
                )}
              </Text>
            </View>
            {!current && canOperate ? (
              <View key="mode" layout={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <Text fontSize={15} color={theme.foreground} layout={{ flex: 1 }} numberOfLines={0}>
                  {directMessagesLabel}
                </Text>
                <Switch
                  value={directSend}
                  disabled={creating}
                  accessibilityTitle={directMessagesLabel}
                  onChange={setDirect}
                />
              </View>
            ) : null}
            <Text fontSize={14} color={theme.secondary} numberOfLines={0}>
              {directSend
                ? m(
                    msg(
                      "Only share with someone you trust. Messages and files go straight to the agent with this thread’s permissions.",
                    ),
                  )
                : m(msg("You approve each message before it reaches the agent."))}
            </Text>
            <View key="status" layout={{ gap: 6 }}>
              <Text
                fontSize={14}
                color={threadLoaded ? theme.foreground : theme.muted}
                numberOfLines={0}
              >
                {!threadLoaded
                  ? threadDeleted
                    ? m(msg("This thread was deleted."))
                    : threadLoadError !== null
                      ? threadErrorText(threadLoadError, m)
                      : m(msg("Checking for an active link…"))
                  : !current && activeShare !== null
                    ? activeShare.guestName !== null
                      ? m(
                          msg`${{ name: activeShare.guestName }} is a guest. A new link ends their access.`,
                        )
                      : m(msg("A guest link is active. A new link ends the current one."))
                    : m(msg("Anyone with this link can join until you stop sharing."))}
              </Text>
              {hasPendingMessages && !current ? (
                <Text fontSize={14} color={theme.muted} numberOfLines={0}>
                  {m(PENDING_MESSAGES_NOTICE)}
                </Text>
              ) : null}
              {state.status === "failed" ? (
                <Text fontSize={14} color={theme.danger} numberOfLines={0}>
                  {state.message}
                </Text>
              ) : null}
            </View>
            {current ? (
              <Button
                key="replace"
                label={m(msg("Create new link"))}
                fullWidth
                disabled={creating || !canCreate}
                onPress={() => setReplacing(true)}
              />
            ) : null}
            <Button
              key="create"
              label={
                creating
                  ? m(msg("Creating link…"))
                  : state.status === "failed"
                    ? m(msg("Try again"))
                    : current
                      ? m(msg("Show current link"))
                      : activeShare !== null
                        ? m(msg("Create new link"))
                        : m(msg("Create link"))
              }
              tone="primary"
              fullWidth
              disabled={
                creating ||
                !canCreate ||
                !threadLoaded ||
                (hasPendingMessages && !current) ||
                (directSend && !canOperate)
              }
              onPress={() => void create()}
            />
          </>
        )}
      </ScrollPage>
    </View>
  );
}
