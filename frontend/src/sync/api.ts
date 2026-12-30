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
    const conflict = (await response.json()) as { message: string; server: RemoteMap };
    const error = new Error(conflict.message) as Error & { server: RemoteMap };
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

export async function exportAccount(): Promise<unknown> {
  const response = await request("/api/account/export");
  if (!response.ok) throw new Error("Could not export the account");
  return response.json();
}

export async function deleteAccount(): Promise<void> {
  const response = await request("/api/account", { method: "DELETE" });
  if (!response.ok) throw new Error("Could not delete the account");
}
