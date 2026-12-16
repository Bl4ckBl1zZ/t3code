import { describe, expect, it } from "@effect/vitest";
import { eq } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";

import * as RelaySchema from "../src/persistence/schema.ts";
import * as Crypto from "../testkit/story/Crypto.ts";
import * as Story from "../testkit/story/Story.ts";

const START_TIME_ISO = "2026-11-24T12:00:00.000Z";
const START_TIME = Date.parse(START_TIME_ISO);

const transcribe = (user: Story.UserRef, durationSeconds: number) =>
  Story.do(`${user.userId} transcribes a ${durationSeconds}s clip`, (state) =>
    state
      .http("POST", "/v1/client/voice/transcriptions", {
        headers: {
          authorization: `Bearer ${state.ensureUser(user).sessionToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          requestId: "req-1",
          audio: { data: "AAAA", format: "m4a" },
          durationSeconds,
        }),
      })
      .pipe(Effect.asVoid),
  );

describe("Spec: Fork relay (voice input, self-hosted routes)", () => {
  it.effect("returns voice cap rejections as a typed error with the retry delay", () => {
    const story = Story.make({
      name: "fork-voice-cap",
      startTime: START_TIME,
      config: {
        voiceInput: {
          enabled: true,
          openRouterApiKey: Redacted.make("story-openrouter-key"),
          dailySeconds: 1,
          maxClipSeconds: 120,
          maxUploadBytes: 1024 * 1024,
        },
      },
    });
    const speaker = Story.User.ref("user_speaker");
    return story(
      Story.User.exists(speaker),
      transcribe(speaker, 2),
      Story.status(400, {
        _tag: "RelayVoiceInputError",
        code: "daily_limit_reached",
        retryAfterSeconds: 12 * 60 * 60,
      }),
    );
  });

  it.effect("reports voice as unavailable when the relay has no transcription key", () => {
    const story = Story.make({ name: "fork-voice-unavailable", startTime: START_TIME });
    const speaker = Story.User.ref("user_speaker");
    return story(
      Story.User.exists(speaker),
      transcribe(speaker, 2),
      Story.status(400, { _tag: "RelayVoiceInputError", code: "voice_unavailable" }),
    );
  });

  it.effect("deletes a deleted account's voice settings, transcripts and usage", () => {
    const story = Story.make({ name: "fork-voice-account-deletion", startTime: START_TIME });
    const doomed = Story.User.ref("user_doomed", { email: "doomed@example.test" });
    return story(
      Story.User.exists(doomed),
      Story.do("seed voice rows for the doomed user", (state) =>
        Effect.promise(async () => {
          await state.ctx.db.insert(RelaySchema.relayVoiceInputSettings).values({
            userId: doomed.userId,
            settingsJson: {},
            createdAt: START_TIME_ISO,
            updatedAt: START_TIME_ISO,
          });
          await state.ctx.db.insert(RelaySchema.relayVoiceTranscriptionRequests).values({
            userId: doomed.userId,
            requestId: "req-1",
            responseJson: {},
            createdAt: START_TIME_ISO,
          });
          await state.ctx.db.insert(RelaySchema.relayVoiceUsageDays).values({
            userId: doomed.userId,
            day: "2026-11-24",
            audioSeconds: 10,
            updatedAt: START_TIME_ISO,
          });
        }),
      ),
      Story.Webhook.clerk({ type: "user.deleted", data: { id: doomed.userId, deleted: true } }),
      Story.ok(),
      Story.cron(),
      Story.expect("voice rows are gone", ({ ctx }) =>
        Effect.promise(() =>
          Promise.all([
            ctx.db
              .select()
              .from(RelaySchema.relayVoiceInputSettings)
              .where(eq(RelaySchema.relayVoiceInputSettings.userId, doomed.userId)),
            ctx.db
              .select()
              .from(RelaySchema.relayVoiceTranscriptionRequests)
              .where(eq(RelaySchema.relayVoiceTranscriptionRequests.userId, doomed.userId)),
            ctx.db
              .select()
              .from(RelaySchema.relayVoiceUsageDays)
              .where(eq(RelaySchema.relayVoiceUsageDays.userId, doomed.userId)),
          ]),
        ).pipe(
          Effect.map((tables) => {
            for (const rows of tables) expect(rows).toEqual([]);
          }),
        ),
      ),
    );
  });

  it.effect("accepts and drops mobile telemetry, since the fork has no telemetry backend", () => {
    const story = Story.make({ name: "fork-mobile-telemetry-drop", startTime: START_TIME });
    return story(
      Story.Telemetry.send("d763fcb8-d37c-41ea-a773-b54a0ab4a454", "logs", { resourceLogs: [] }),
      Story.expect("upload accepted", ({ lastResponse }) => {
        expect(lastResponse?.status).toBeLessThan(300);
      }),
    );
  });

  it.effect("serves this build's t3.json schema under the relay's own address", () => {
    const story = Story.make({ name: "fork-project-file-schema", startTime: START_TIME });
    return story(
      Story.do("GET /schema/t3.json", (state) =>
        state.http("GET", "/schema/t3.json").pipe(Effect.asVoid),
      ),
      Story.ok(),
      Story.expect("schema carries the relay URL and current fields", ({ lastResponse }) => {
        const schema = lastResponse?.body as {
          readonly $id: string;
          readonly properties: {
            readonly scripts: { readonly items: { readonly properties: object } };
          };
        };
        expect(schema.$id).toBe(`${Crypto.TEST_RELAY_ISSUER}/schema/t3.json`);
        expect(Object.keys(schema.properties.scripts.items.properties)).toContain("singleRun");
        expect(lastResponse?.headers.get("access-control-allow-origin")).toBe("*");
      }),
    );
  });
  it.effect("redirects the relay root to the API docs and 404s unmatched paths with CORS", () => {
    const story = Story.make({ name: "fork-routing-fallback", startTime: START_TIME });
    return story(
      Story.do("GET /", (state) =>
        state.http("GET", "/", { redirect: "manual" }).pipe(Effect.asVoid),
      ),
      Story.expect("redirects to /docs", ({ lastResponse }) => {
        expect(lastResponse?.status).toBe(302);
        expect(lastResponse?.headers.get("location")).toBe("/docs");
        expect(lastResponse?.headers.get("access-control-allow-origin")).toBe("*");
      }),
      Story.do("GET /v1/environmentsd", (state) =>
        state.http("GET", "/v1/environmentsd").pipe(Effect.asVoid),
      ),
      Story.status(404),
      Story.expect("404 carries CORS", ({ lastResponse }) => {
        expect(lastResponse?.headers.get("access-control-allow-origin")).toBe("*");
      }),
    );
  });
});
