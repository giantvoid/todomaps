import type { MindMap } from "../model/types";
import {
  deleteAccount,
  deleteRemoteMap,
  exportAccount,
  fetchMe,
  getRemoteMap,
  importMaps,
  listRemoteMaps,
  logout,
  requestMagicLink,
  saveRemoteMap,
  type MeResponse,
  type RemoteMap,
} from "./api";
import { remoteToMap, sameContent, writeBody } from "./maps";

export class SyncConflict extends Error {
  readonly server: MindMap;

  constructor(server: MindMap) {
    super("This map changed on another device.");
    this.server = server;
  }
}

export async function loadSession(): Promise<MeResponse | null> {
  const me = await fetchMe();
  if (me && !me.authenticated) clearSignedInHint();
  return me;
}

function clearSignedInHint(): void {
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `tm_signed_in=; Max-Age=0; Path=/; SameSite=Lax${secure}`;
}

export async function sendMagicLink(email: string): Promise<void> {
  await requestMagicLink(email);
}

export async function signOut(): Promise<void> {
  await logout();
}

export async function uploadLocalMaps(maps: MindMap[]): Promise<MindMap[]> {
  const imported = await importMaps(
    maps.map((map) => ({
      id: map.id,
      title: map.title,
      theme: map.theme,
      hideDone: map.hideDone,
      root: map.root,
      createdAt: map.createdAt,
      updatedAt: map.updatedAt,
    })),
  );
  return imported.map(remoteToMap);
}

export async function downloadMaps(): Promise<MindMap[]> {
  return (await listRemoteMaps()).map(remoteToMap);
}

export async function pushMap(map: MindMap): Promise<MindMap> {
  if (map.version == null) {
    await uploadLocalMaps([map]);
    const remote = await getRemoteMap(map.id);
    if (!remote) throw new Error("Could not upload the map");
    const server = remoteToMap(remote);
    if (sameContent(map, server)) return server;
    throw new SyncConflict(server);
  }
  try {
    return remoteToMap(await saveRemoteMap(writeBody(map)));
  } catch (error) {
    const conflict = error as Error & { server?: RemoteMap };
    if (conflict.server) throw new SyncConflict(remoteToMap(conflict.server));
    throw error;
  }
}

export async function overwriteRemote(map: MindMap, serverVersion: number): Promise<MindMap> {
  return remoteToMap(await saveRemoteMap({ ...writeBody(map), version: serverVersion }));
}

export async function removeRemoteMap(id: string): Promise<void> {
  await deleteRemoteMap(id);
}

export async function downloadAccountExport(): Promise<unknown> {
  return exportAccount();
}

export async function removeAccount(): Promise<void> {
  await deleteAccount();
}

export function mergeRemote(local: MindMap, remote: MindMap): { map: MindMap; conflict: boolean } {
  if (local.version == null) {
    if (sameContent(local, remote)) {
      return {
        map: {
          ...local,
          updatedAt: remote.updatedAt,
          ...(remote.version === undefined ? {} : { version: remote.version }),
          ...(remote.publishSlug ? { publishSlug: remote.publishSlug } : {}),
        },
        conflict: false,
      };
    }
    return { map: local, conflict: true };
  }
  if (remote.version != null && local.version === remote.version) {
    if (sameContent(local, remote)) return { map: remote, conflict: false };
    return {
      map: {
        ...local,
        ...(remote.publishSlug ? { publishSlug: remote.publishSlug } : {}),
      },
      conflict: true,
    };
  }
  if (remote.version != null && local.version < remote.version && sameContent(local, remote)) {
    return { map: remote, conflict: false };
  }
  if (remote.version != null && local.version < remote.version) {
    return {
      map: {
        ...local,
        ...(remote.publishSlug ? { publishSlug: remote.publishSlug } : {}),
      },
      conflict: true,
    };
  }
  return { map: local, conflict: false };
}
