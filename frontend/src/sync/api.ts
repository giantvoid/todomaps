export interface MeResponse {
  authenticated: boolean;
  id: string | null;
  email: string | null;
  plan: string | null;
  providers: string[];
  loginMethods: { google: boolean; github: boolean; magicLink: boolean };
}

export interface RemoteMap {
  id: string;
  title: string;
  theme: string;
  hideDone: boolean;
  version: number;
  root: unknown;
  createdAt: string;
  updatedAt: string;
  publishSlug?: string | null;
}

export interface PublicMap {
  slug: string;
  title: string;
  theme: string;
  hideDone: boolean;
  version: number;
  root: unknown;
  updatedAt: string;
}

export interface PublishResponse {
  slug: string;
  url: string;
  publishedAt: string;
}

export interface TokenView {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface CreatedToken {
  token: TokenView;
  secret: string;
}

export interface CalendarStatus {
  active: boolean;
  prefix: string | null;
  createdAt: string | null;
}

export interface CreatedCalendar {
  url: string;
  webcal: string;
  prefix: string;
  createdAt: string;
}

function csrfToken(): string {
  const match = document.cookie.match(/(?:^|; )XSRF-TOKEN=([^;]+)/);
  return match ? decodeURIComponent(match[1]!) : "";
}

async function request(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const method = (init.method ?? "GET").toUpperCase();
  if (method !== "GET" && method !== "HEAD") headers.set("X-XSRF-TOKEN", csrfToken());
  return fetch(path, { ...init, headers, credentials: "include" });
}

export async function fetchEntitlements(): Promise<import("./entitlements").Entitlements | null> {
  try {
    const response = await request("/api/entitlements");
    if (!response.ok) return null;
    return (await response.json()) as import("./entitlements").Entitlements;
  } catch {
    return null;
  }
}

export async function fetchMe(): Promise<MeResponse | null> {
  try {
    const response = await request("/api/me");
    if (!response.ok) return null;
    return (await response.json()) as MeResponse;
  } catch {
    return null;
  }
}

export async function requestMagicLink(email: string): Promise<void> {
  const response = await request("/api/auth/magic-link", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
  if (response.status === 429) throw new Error("rate-limited");
  if (!response.ok) throw new Error("Could not send the sign-in link");
}

export async function logout(): Promise<void> {
  await request("/api/auth/logout", { method: "POST" });
}

export async function importMaps(maps: unknown[]): Promise<RemoteMap[]> {
  const response = await request("/api/maps/import", {
    method: "POST",
    body: JSON.stringify({ maps }),
  });
  if (!response.ok) throw new Error("Could not upload local maps");
  return (await response.json()) as RemoteMap[];
}

export async function listMapVersions(): Promise<Array<{ id: string; version: number }>> {
  const response = await request("/api/maps");
  if (!response.ok) throw new Error("Could not load maps");
  return (await response.json()) as Array<{ id: string; version: number }>;
}

export async function listRemoteMaps(): Promise<RemoteMap[]> {
  const response = await request("/api/maps");
  if (!response.ok) throw new Error("Could not load maps");
  const summaries = (await response.json()) as Array<{ id: string }>;
  const maps: RemoteMap[] = [];
  for (const summary of summaries) {
    const one = await request(`/api/maps/${summary.id}`);
    if (one.ok) maps.push((await one.json()) as RemoteMap);
  }
  return maps;
}

export async function getRemoteMap(id: string): Promise<RemoteMap | null> {
  const response = await request(`/api/maps/${id}`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("Could not load the map");
  return (await response.json()) as RemoteMap;
}

export async function saveRemoteMap(map: {
  id: string;
  version: number;
  title: string;
  theme: string;
  hideDone: boolean;
  root: unknown;
}): Promise<RemoteMap> {
  const response = await request(`/api/maps/${map.id}`, {
    method: "PUT",
    body: JSON.stringify(map),
  });
  if (response.status === 409) {
    const conflict = (await response.json()) as { message?: string; detail?: string; server: RemoteMap };
    const error = new Error(conflict.detail ?? conflict.message ?? "This map changed on another device.") as Error & {
      server: RemoteMap;
    };
    error.server = conflict.server;
    throw error;
  }
  if (!response.ok) throw new Error("Could not save the map");
  return (await response.json()) as RemoteMap;
}

export async function createRemoteMap(map: {
  title: string;
  theme: string;
  hideDone: boolean;
  root: unknown;
}): Promise<RemoteMap> {
  const response = await request("/api/maps", {
    method: "POST",
    body: JSON.stringify({ ...map, version: 0 }),
  });
  if (!response.ok) throw new Error("Could not create the map");
  return (await response.json()) as RemoteMap;
}

export async function deleteRemoteMap(id: string): Promise<void> {
  await request(`/api/maps/${id}`, { method: "DELETE" });
}

export interface RemoteTrashItem {
  id: string;
  kind: "map" | "node";
  mapId: string;
  title: string;
  mapTitle?: string;
  mapTrashed?: boolean;
  deletedAt: string;
  expiresAt: string;
}

export async function listRemoteTrash(): Promise<RemoteTrashItem[]> {
  const response = await request("/api/trash");
  if (!response.ok) throw new Error("Could not load the trash");
  return (await response.json()) as RemoteTrashItem[];
}

export async function restoreRemoteTrash(id: string): Promise<{ kind: string; mapId: string }> {
  const response = await request(`/api/trash/${id}/restore`, { method: "POST" });
  if (!response.ok) throw new Error("Could not restore from the trash");
  return (await response.json()) as { kind: string; mapId: string };
}

export async function exportAccount(): Promise<unknown> {
  const response = await request("/api/account/export");
  if (!response.ok) throw new Error("Could not export the account");
  return response.json();
}

export async function deleteAccount(): Promise<void> {
  const response = await request("/api/account", { method: "DELETE" });
  if (!response.ok) throw new Error("Could not delete the account");
}

export async function publishRemoteMap(id: string): Promise<PublishResponse> {
  const response = await request(`/api/maps/${id}/publish`, { method: "POST" });
  if (!response.ok) throw new Error("Could not publish the map");
  return (await response.json()) as PublishResponse;
}

export async function unpublishRemoteMap(id: string): Promise<void> {
  const response = await request(`/api/maps/${id}/publish`, { method: "DELETE" });
  if (!response.ok) throw new Error("Could not retract the map");
}

export async function fetchPublicMap(slug: string): Promise<PublicMap | null> {
  const response = await fetch(`/api/public/maps/${encodeURIComponent(slug)}`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("Could not load the published map");
  return (await response.json()) as PublicMap;
}

export async function listTokens(): Promise<TokenView[]> {
  const response = await request("/api/tokens");
  if (!response.ok) throw new Error("Could not load API tokens");
  return (await response.json()) as TokenView[];
}

export async function createToken(name: string): Promise<CreatedToken> {
  const response = await request("/api/tokens", {
    method: "POST",
    body: JSON.stringify({ name }),
  });
  if (!response.ok) throw new Error("Could not create the API token");
  return (await response.json()) as CreatedToken;
}

export async function revokeToken(id: string): Promise<void> {
  const response = await request(`/api/tokens/${id}`, { method: "DELETE" });
  if (!response.ok) throw new Error("Could not revoke the API token");
}

export async function fetchCalendar(): Promise<CalendarStatus> {
  const response = await request("/api/calendar");
  if (!response.ok) throw new Error("Could not load the calendar feed");
  return (await response.json()) as CalendarStatus;
}

export async function createCalendar(): Promise<CreatedCalendar> {
  const response = await request("/api/calendar", { method: "POST" });
  if (!response.ok) throw new Error("Could not create the calendar feed");
  return (await response.json()) as CreatedCalendar;
}

export async function revokeCalendar(): Promise<void> {
  const response = await request("/api/calendar", { method: "DELETE" });
  if (!response.ok) throw new Error("Could not revoke the calendar feed");
}

export async function fetchReview(): Promise<{ lastReviewAt: string | null }> {
  const response = await request("/api/review");
  if (!response.ok) throw new Error("Could not load the weekly review");
  return (await response.json()) as { lastReviewAt: string | null };
}

export async function completeReview(): Promise<{ lastReviewAt: string | null }> {
  const response = await request("/api/review/complete", { method: "POST" });
  if (!response.ok) throw new Error("Could not store the weekly review");
  return (await response.json()) as { lastReviewAt: string | null };
}
