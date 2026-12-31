export interface Entitlements {
  plan: string;
  gating: boolean;
  features: Record<string, boolean>;
  limits: { maxMaps: number | null };
}

export function premiumBadgeVisible(entitlements: Entitlements | null): boolean {
  return Boolean(entitlements?.gating);
}

export function customThemesAllowed(entitlements: Entitlements | null): boolean {
  if (!entitlements?.gating) return true;
  return entitlements.features.customThemes !== false;
}
