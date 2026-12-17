// Is there a lecture now? Asked of the lectures' voice server itself, inside
// the machine, with a token that may list rooms and nothing else.

/** Throws when the answer is not known. */
export async function lectureOn(url: string, token: string, prefixes: string[]): Promise<boolean> {
  const r = await fetch(`${url.replace(/\/$/, '')}/twirp/livekit.RoomService/ListRooms`, {
    method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(4000),
  });
  if (!r.ok) throw new Error(`lectures: ${r.status}`);
  const { rooms = [] } = (await r.json()) as { rooms?: { name: string }[] };
  return rooms.some((x) => prefixes.some((p) => x.name.startsWith(p)));
}
