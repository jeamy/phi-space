// A player's own notes in the nature book (client/book/NatureBook.tsx): one entry a page written on, in the accounts space, so that they are
// the same in every region and go with the account. In Rust: rust/mmo-web/src/notes.rs.
import { FOREVER, type SpaceLike } from "phi-spaces";
import { fieldsOf, type NatureNoteFields } from "./model.ts";
import { NOTE_CHARS, OWN_PAGES } from "../shared/notes.ts";
import type { WorldDef } from "../shared/world-def.ts";

/** Every note of an account, by its page; a page the world no longer has keeps its note in the store. */
export async function notesOf(store: SpaceLike, accountId: string): Promise<Record<string, string>> {
	return Object.fromEntries((await store.readAll({ type: "NatureNote", fields: { accountId } })).map((e) => fieldsOf<NatureNoteFields>(e)).map((n) => [n.page, n.text]));
}
/** Writes `text` on `page` in place of what stood there, an empty one takes it away. Answers why not, or null. */
export async function writeNote(store: SpaceLike, w: WorldDef, accountId: string, page: unknown, text: unknown): Promise<string | null> {
	if (typeof page !== "string" || typeof text !== "string") return "page und text erwartet";
	const own = /^eigene-(\d+)$/.exec(page);
	if (own ? !(Number(own[1]) >= 1 && Number(own[1]) <= OWN_PAGES) : !w.nature?.pages.some((p) => p.key === page)) return "Diese Seite gibt es im Naturbuch nicht";
	if (text.length > NOTE_CHARS) return `Eine Notiz hat höchstens ${NOTE_CHARS} Zeichen`;
	for (let tries = 1; ; tries++) {
		const txn = (await store.createTransaction(10_000)).id;
		try {
			const old = await store.take({ type: "NatureNote", fields: { accountId, page } }, 0, { txn });
			// one entry a page: what another window writes at this moment is not to be taken, then the check refuses and it goes again
			if (text.trim()) await store.write({ type: "NatureNote", fields: { accountId, page, text, at: Date.now() } satisfies NatureNoteFields as never }, txn, FOREVER, old ? {} : { unique: ["accountId", "page"] });
			await store.commit(txn);
			return null;
		} catch (e) {
			await store.abort(txn).catch(() => {});
			if (tries >= 5 || !/unique entry already exists/.test((e as Error).message)) throw e;
			await new Promise((r) => setTimeout(r, 40 * tries));
		}
	}
}
