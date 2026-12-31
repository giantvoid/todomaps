export type MagicLinkPhase = "sending" | "sent" | "limited" | "failed";

export function magicLinkStatus(language: string, phase: MagicLinkPhase): string {
  const german = language.toLowerCase().startsWith("de");
  if (phase === "sending") return german ? "Senden…" : "Sending…";
  if (phase === "sent") {
    return german ? "Prüfe deine E-Mail auf den Anmeldelink." : "Check your email for the sign-in link.";
  }
  if (phase === "limited") {
    return german
      ? "Bitte warte ein paar Minuten und versuche es erneut."
      : "Please wait a few minutes and try again.";
  }
  return german ? "Der Anmeldelink konnte nicht gesendet werden." : "Could not send the sign-in link.";
}
