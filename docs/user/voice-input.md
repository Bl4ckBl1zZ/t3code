# Voice input

Press the microphone or `mod+shift+d` on web or desktop. **Stop** lets you review the draft. **Send** finishes and submits immediately. Escape discards. Browser recording needs HTTPS or localhost. Use desktop for remote HTTP hosts.

## Choose where audio goes

Each dictation goes to one place: the destination chosen in Settings, with no fallback; otherwise, signed in to T3 Connect, [your account](#t3-connect-voice-input) through its own microphone button; otherwise the device.

Open **Settings → Voice → Transcribe with** (**Transcribe on** on mobile).

- **On device**. Unless signed in to T3 Connect, mobile defaults to local recognition on iOS 26+ or Android 12+ with compatible Google speech services. Keep Android open. macOS 26+ desktop also offers Apple Speech.
- **Connected environment**. Select the machine and download a model there. The host discards audio after transcription and won't silently switch hosts. M4A needs FFmpeg on the host's `PATH`.
- **Cloud**. Configure a key or [secret](./secrets.md) on the environment. It forwards audio to OpenAI, Grok, OpenRouter or ElevenLabs.

**Clean up transcripts** sends the transcript and surrounding draft to a [text generation model](./text-generation.md), even after local dictation. Leave it off to avoid that extra request.

## T3 Connect voice input

Signed in to T3 Connect (**Settings → Sharing & access**), voice input works on web, desktop and mobile with your account's settings. If no microphone appears, the service has voice input off.

**Tap** the microphone to start and again to transcribe, or **hold** to talk (slide up to discard). On web and desktop `mod+alt+v` starts or stops it (**Composer: Voice Input** in Keybindings). Clips stop at the limit, two minutes unless the service sets another. **Retry** resends a failed recording without counting it twice. If you switch threads, the text lands in the original thread's draft.

**Settings → T3 Connect voice** (web and desktop) holds your **Language**, **Clean up transcripts** and **Dictionary** (up to 200 terms) for every device, and today's usage. The default allowance is 30 minutes of audio per day, reset at midnight UTC. Recordings without speech count; service failures don't.

Recordings go through T3 Connect to OpenRouter and on to OpenAI. T3 Connect stores no audio. It keeps the text up to a day for retries and usage totals for a week.

## Send a recording

Enable **Raw audio** for compatible models. Recordings can upload as soon as attached, skip transcription and remain in sent messages. Other models still dictate. Codex needs a CLI connection for audio. [Antigravity](./providers-antigravity.md#skills-and-attachments) allows 20 MiB per audio file. Audio-capable ACP agents receive up to 10 MiB of WAV per message.

## Troubleshooting

Under **Settings → Voice → Advanced**, use **Test microphone** for local playback, check microphone priority and choose **Models → Use model** after downloading. Add unusual terms to your dictionary. To hide the microphone turn off both transcription and raw audio, or disable **Enable dictation** on mobile.
