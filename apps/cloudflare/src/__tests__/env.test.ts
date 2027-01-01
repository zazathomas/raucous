import { describe, expect, it } from "vitest";

import { type Env, getSigningSecret } from "../env";

function fakeEnv(overrides: Partial<Env> = {}): Env {
  return { ...overrides } as unknown as Env;
}

describe("Cloudflare signing secret resolution", () => {
  it("returns configured RAUCOUS_SECRET / legacy GAGGLE_SECRET trimmed", () => {
    expect(getSigningSecret(fakeEnv({ RAUCOUS_SECRET: "  super-secret-value  " }))).toBe(
      "super-secret-value",
    );
    expect(getSigningSecret(fakeEnv({ GAGGLE_SECRET: "  legacy-secret  " }))).toBe(
      "legacy-secret",
    );
    expect(
      getSigningSecret(fakeEnv({ RAUCOUS_SECRET: "   ", GAGGLE_SECRET: "fallback-secret" })),
    ).toBe("fallback-secret");
  });

  it("fails closed when RAUCOUS_SECRET is missing or whitespace in production", () => {
    expect(() => getSigningSecret(fakeEnv())).toThrow(/RAUCOUS_SECRET/);
    expect(() => getSigningSecret(fakeEnv({ RAUCOUS_SECRET: "   ", GAGGLE_SECRET: "\t" }))).toThrow(
      /RAUCOUS_SECRET/,
    );
  });

  it("allows an explicit per-isolate ephemeral secret only in dev/test mode", () => {
    const first = getSigningSecret(fakeEnv({ DEV_ALLOW_EPHEMERAL_SECRET: "true" }));
    const second = getSigningSecret(fakeEnv({ DEV_ALLOW_EPHEMERAL_SECRET: "1" }));
    expect(first).toMatch(/^[0-9a-f]{64}$/);
    expect(second).toBe(first);
  });
});
