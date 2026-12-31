import { describe, expect, it } from "vitest";
import { customThemesAllowed, premiumBadgeVisible } from "./entitlements";

describe("entitlements", () => {
  it("hides the premium badge and keeps themes while gating is off", () => {
    const entitlements = {
      plan: "free",
      gating: false,
      features: { customThemes: false },
      limits: { maxMaps: null },
    };
    expect(premiumBadgeVisible(entitlements)).toBe(false);
    expect(customThemesAllowed(entitlements)).toBe(true);
    expect(premiumBadgeVisible(null)).toBe(false);
  });

  it("shows the badge only when gating is on", () => {
    expect(
      premiumBadgeVisible({
        plan: "free",
        gating: true,
        features: { customThemes: false },
        limits: { maxMaps: 3 },
      }),
    ).toBe(true);
    expect(
      customThemesAllowed({
        plan: "free",
        gating: true,
        features: { customThemes: false },
        limits: { maxMaps: 3 },
      }),
    ).toBe(false);
  });
});
