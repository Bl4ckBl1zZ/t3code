import * as Dialog from "../../components/ui/Dialog";
import { resolveHostedAppUrl } from "@t3tools/shared/connectAuth";
import { buildNewThreadLink, type LinkedPrompt } from "@t3tools/shared/promptLinks";
import Constants from "expo-constants";
import { getMessages, msg, type M } from "gt-react-native";

import { tryCopyTextWithHaptic } from "../../lib/copyTextWithHaptic";
import { appAtomRegistry } from "../../state/atom-registry";
import {
  getComposerDraftSnapshot,
  replaceComposerDraftAttachments,
  setComposerDraftText,
  waitForComposerDraftsLoaded,
} from "../../state/use-composer-drafts";
import { voiceInputAtom } from "../voice-input/VoiceInputProvider";
import { linkedThreadDraftAction, promptLinkNotice } from "./prompt-link-model";

export function showPromptLinkNotice(m: M, notice: string): void {
  Dialog.alert(m(msg("Prompt from a link")), notice);
}

function replaceDraftWithPrompt(draftKey: string, text: string): void {
  replaceComposerDraftAttachments(draftKey, []);
  setComposerDraftText(draftKey, text);
}

export async function applyLinkedPromptToThreadDraft(
  draftKey: string,
  prompt: LinkedPrompt,
): Promise<void> {
  const m = await getMessages();
  try {
    await waitForComposerDraftsLoaded();
  } catch {
    Dialog.alert(
      m(msg("Could not open link")),
      m(msg("Drafts could not be loaded, so the prompt was not added.")),
    );
    return;
  }
  const notice = promptLinkNotice({ hiddenCharacters: prompt.hiddenCharacters }, m);
  const draft = getComposerDraftSnapshot(draftKey);
  const action = linkedThreadDraftAction(draft.text, prompt.text, draft.attachments.length > 0);
  if (action !== "ask") {
    if (action === "fill") replaceDraftWithPrompt(draftKey, prompt.text);
    showPromptLinkNotice(m, notice);
    return;
  }
  Dialog.alert(m(msg("Linked prompt ready. Replace draft?")), notice, [
    { text: m(msg("Keep mine")), style: "cancel" },
    {
      text: m(msg({ context: "verb, replaces the draft" })`Replace`),
      onPress: () => {
        // A voice note belongs to the replaced draft; dictation still goes into the new text.
        const { session } = appAtomRegistry.get(voiceInputAtom);
        if (session.getSnapshot().rawAudio) session.cancel(draftKey);
        replaceDraftWithPrompt(draftKey, prompt.text);
      },
    },
  ]);
}

/**
 * The hosted app prompt links open on, or null when this build has none; sharing is then
 * hidden rather than handing out links to upstream's app.
 */
export const promptLinkOrigin = resolveHostedAppUrl(
  typeof Constants.expoConfig?.extra?.hostedAppUrl === "string"
    ? Constants.expoConfig.extra.hostedAppUrl
    : undefined,
);

export async function copyPromptLink(prompt: string, origin: string): Promise<void> {
  const m = await getMessages();
  if (
    !(await tryCopyTextWithHaptic(buildNewThreadLink({ prompt, origin }), {
      target: "prompt link",
    }))
  ) {
    Dialog.alert(m(msg("Could not copy")), m(msg("Try again.")));
  }
}
