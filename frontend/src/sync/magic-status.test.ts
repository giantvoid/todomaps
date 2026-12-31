import { describe, expect, it } from "vitest";
import { magicLinkStatus } from "./magic-status";

describe("magic link status", () => {
  it("keeps the wait message generic in German and English", () => {
    expect(magicLinkStatus("de-DE", "limited")).toBe("Bitte warte ein paar Minuten und versuche es erneut.");
    expect(magicLinkStatus("en", "limited")).toBe("Please wait a few minutes and try again.");
    expect(magicLinkStatus("de", "limited")).not.toMatch(/3|15|limit|exist/i);
    expect(magicLinkStatus("en", "sent")).toBe("Check your email for the sign-in link.");
    expect(magicLinkStatus("de", "failed")).toBe("Der Anmeldelink konnte nicht gesendet werden.");
  });
});
