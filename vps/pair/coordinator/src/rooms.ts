// The rooms of the companions, on their own voice server.

import { AccessToken, RoomServiceClient, TrackSource } from 'livekit-server-sdk';
import type { Rooms } from './core.js';

export function liveRooms(url: string, key: string, secret: string, prefix: string): Rooms {
  const api = new RoomServiceClient(url, key, secret, { requestTimeout: 5, failover: false });
  return {
    open: async (id) => void (await api.createRoom({ name: prefix + id, emptyTimeout: 60, departureTimeout: 60, maxParticipants: 2 })),
    close: async (id) => {
      try {
        await api.deleteRoom(prefix + id);
      } catch (e) {
        if ((e as { status?: number }).status !== 404) throw e;
      }
    },
    token: async (id, who) => {
      const t = new AccessToken(key, secret, { identity: who, ttl: 300 });
      t.addGrant({ roomJoin: true, room: prefix + id, canSubscribe: true, canPublish: true, canPublishData: true, canPublishSources: [TrackSource.MICROPHONE], canUpdateOwnMetadata: false });
      return t.toJwt();
    },
    list: async () => {
      const all = (await api.listRooms()).filter((r) => r.name.startsWith(prefix));
      return new Map(await Promise.all(all.map(async (r) => [r.name.slice(prefix.length), (await api.listParticipants(r.name)).map((p) => p.identity)] as const)));
    },
  };
}
