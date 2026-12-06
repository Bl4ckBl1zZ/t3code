import { describe, expect, it } from "@effect/vitest";

import { relayVoiceInputErrorMessage } from "./errorPresentation.ts";

describe("relayVoiceInputErrorMessage", () => {
  it("tells the user when the daily voice limit resets", () => {
    expect(
      relayVoiceInputErrorMessage({ code: "daily_limit_reached", retryAfterSeconds: 30 }),
    ).toBe("You reached today's voice input limit. It resets in 1 min.");
    expect(
      relayVoiceInputErrorMessage({ code: "daily_limit_reached", retryAfterSeconds: 5 * 3600 }),
    ).toBe("You reached today's voice input limit. It resets in 5 h.");
    expect(
      relayVoiceInputErrorMessage({ code: "daily_limit_reached", retryAfterSeconds: 3600 + 125 }),
    ).toBe("You reached today's voice input limit. It resets in 1 h 3 min.");
  });
});
