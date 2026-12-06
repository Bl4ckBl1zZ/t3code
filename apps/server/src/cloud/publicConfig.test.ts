import { assert, it } from "@effect/vitest";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Effect from "effect/Effect";

import {
  hostedAppUrlConfig,
  makeCloudCliOAuthConfig,
  makeHostedAppUrlConfig,
  makeRelayUrlConfig,
} from "./publicConfig.ts";

const provideEnv = (env: Readonly<Record<string, string>>) =>
  Effect.provide(ConfigProvider.layer(ConfigProvider.fromEnv({ env })));

it.effect("rejects an injected relay URL with a non-origin path", () =>
  makeRelayUrlConfig("https://embedded.example.test/path").pipe(provideEnv({}), Effect.flip),
);

it.effect("has no hosted app when the build says none, unless overridden at runtime", () =>
  Effect.gen(function* () {
    assert.equal(yield* makeHostedAppUrlConfig("").pipe(provideEnv({})), "https://app.t3.codes");
    assert.isNull(yield* makeHostedAppUrlConfig("none").pipe(provideEnv({})));
    assert.equal(
      yield* makeHostedAppUrlConfig("none").pipe(
        provideEnv({ T3CODE_HOSTED_APP_URL: "https://app.fork.example/" }),
      ),
      "https://app.fork.example",
    );
  }),
);

it.effect("normalizes the hosted app URL to an absolute origin", () =>
  Effect.gen(function* () {
    assert.equal(
      yield* hostedAppUrlConfig.pipe(
        provideEnv({ T3CODE_HOSTED_APP_URL: "https://nightly.app.t3.codes" }),
      ),
      "https://nightly.app.t3.codes",
    );
    assert.equal(
      yield* hostedAppUrlConfig.pipe(
        provideEnv({ T3CODE_HOSTED_APP_URL: "http://localhost:5733" }),
      ),
      "http://localhost:5733",
    );
  }),
);

it.effect("derives direct Clerk OAuth endpoints from statically injected public config", () =>
  Effect.gen(function* () {
    const config = yield* makeCloudCliOAuthConfig({
      clerkPublishableKeyFallback: "pk_test_Y2xlcmsuZXhhbXBsZS50ZXN0JA==",
      clerkCliOAuthClientIdFallback: "oauth_client_embedded",
    }).pipe(provideEnv({}));

    assert.deepEqual(config, {
      tokenEndpoint: "https://clerk.example.test/oauth/token",
      deviceAuthorizationEndpoint: "https://clerk.example.test/oauth/device_authorization",
      clientId: "oauth_client_embedded",
      loopbackPort: 34338,
      redirectUri: "http://127.0.0.1:34338/callback",
      scopes: ["openid", "profile", "email", "offline_access"],
    });
  }),
);
