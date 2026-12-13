// The keys of an encrypted room (docs/forum-verschluesselung-plan-2026-11-29.en.md, 2.2), on top of the person's key
// pair of chatcrypto.ts (its texts say "Chat-Passwort": here it is the room password, and the page says so itself).
// A room's key (32 bytes) is sealed to each member's public key with a key pair made for that box alone, bound to the
// room and the member. The page opens its box with the private key the room password unlocks; the web process makes the
// boxes (it holds the room key while the room is open). WebCrypto only: the browser and the web process run this.
import { b64, MIN_PASSWORD, newKey, openBox, rewrap, sealFor, unb64, unlock, type Box, type KeyBackup } from "./chatcrypto.ts";

export { MIN_PASSWORD, newKey, rewrap, unlock, type Box, type KeyBackup };
const CURVE = { name: "ECDH", namedCurve: "P-256" } as const;

/** What a room key's box is bound to: the room and the member it is for. */
export const roomKeyAad = (room: string, userId: string) => `forum-room-key|${room}|${userId}`;

/** The room key sealed to the member with public key `pub`. */
export async function boxRoomKey(roomKey: Uint8Array, pub: string, room: string, userId: string): Promise<Box> {
	const once = await globalThis.crypto.subtle.generateKey(CURVE, true, ["deriveBits"]);
	const oncePub = b64(await globalThis.crypto.subtle.exportKey("raw", once.publicKey));
	return sealFor(once.privateKey, oncePub, pub, b64(roomKey), roomKeyAad(room, userId));
}

/** The room key from the member's box; throws when the box is not for this key, room and member. */
export async function openRoomKey(priv: CryptoKey, box: Box, room: string, userId: string): Promise<Uint8Array<ArrayBuffer>> {
	const key = unb64(await openBox(priv, box, roomKeyAad(room, userId)));
	if (key.length !== 32) throw new Error("not a room key");
	return key;
}

export const toB64 = b64;
