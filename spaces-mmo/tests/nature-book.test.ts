// The nature book as a book (client/book/): its pages, contents, index, search and turning leaf; and the player's own notes in it
// (server/notes.ts, rust/mmo-web/src/notes.rs with SPACES_MMO_WEB_CMD).
import "./test-env.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { BEND, eased, shade, strips } from "../client/book/curl.ts";
import { bookOf, drawingOf, noteKey, partOf, searchBook, spreadAt, turned } from "../client/book/pages.ts";
import { natureView } from "../server/engine/commands/nature.ts";
import { loadWorld, worldAsset } from "../server/engine/world.ts";
import { NOTE_CHARS, OWN_PAGES } from "../shared/notes.ts";
import type { NatureView } from "../shared/frames.ts";
import { Player, startServer } from "./stack.ts";

const w = await loadWorld(), view = natureView(w, ["tulpe", "kamille", "hase"]), book = bookOf(view);

test("every chapter and every page of the world stands in the book once, and contents and index lead to it", () => {
	const entries = book.pages.flatMap((p, i) => (p.kind === "entry" ? [{ key: p.entry.key!, name: p.entry.name, i }] : []));
	assert.deepEqual(entries.map((e) => e.key).sort(), w.nature!.pages.map((p) => p.key).sort());
	for (const c of book.chapters) { const p = book.pages[c.page]!; assert.ok(p.kind === "chapter" && p.chapter === c.chapter); }
	assert.deepEqual(new Set(book.pages.flatMap((p) => (p.kind === "contents" ? p.parts : []))), new Set(book.chapters.map((c) => c.part)));
	const rows = book.pages.flatMap((p) => (p.kind === "index" ? p.rows : [])), names = rows.flatMap((r) => ("name" in r ? [r] : []));
	assert.equal(names.length, entries.length);
	for (const r of names) { const p = book.pages[r.page]!; assert.ok(p.kind === "entry" && p.entry.name === r.name); }
	const letters = rows.flatMap((r) => ("letter" in r ? [r.letter] : []));
	assert.deepEqual(letters, [...new Set(letters)], "an umlaut stands with its vowel");
	assert.equal(book.pages.length % 2, 0, "the back lies alone");
	assert.ok(book.own % 2 === 1 && book.index % 2 === 1 && book.contents % 2 === 1, "contents, notes and index begin on the left");
	assert.equal(book.pages.filter((p) => p.kind === "own").length, OWN_PAGES);
	const keys = book.pages.map(noteKey).filter(Boolean);
	assert.equal(new Set(keys).size, keys.length, "no two pages share a note");
});

test("the drawings of the book: each belongs to a page and is a plain one, nothing in it runs or asks for another file", () => {
	const keys = readdirSync(new URL("../worlds/leuchtfeuer/assets/nature", import.meta.url)).map((f) => f.replace(/\.svg$/, ""));
	const pages = new Map(view.chapters.flatMap((c) => c.pages).map((p) => [p.key, p]));
	// a page that came after the last drawings shows its thing's small picture meanwhile
	const undrawn = [...pages.values()].filter((p) => !keys.includes(p.key)).map((p) => p.name);
	assert.ok(pages.size - undrawn.length >= 97, `without a drawing: ${undrawn.join(", ")}`);
	for (const k of keys) {
		const page = pages.get(k), svg = page && worldAsset("leuchtfeuer", drawingOf(page).split("/assets/leuchtfeuer/")[1]!);
		assert.ok(svg && svg.type === "image/svg+xml", `${k}.svg belongs to no page`);
		const text = svg.body.toString("utf8");
		assert.ok(text.includes('viewBox="0 0 256 256"') && text.length < 20_000, k);
		assert.doesNotMatch(text, /<(?:script|style|image|foreignObject|text|filter)|\bon\w+=|href="(?!#)|url\((?!#)/i, k);
	}
});

test("animals, plants, mushrooms and treasures are told apart, by the world's word or the chapter's name", () => {
	assert.equal(partOf({ name: "Farne", part: "pflanzen" }), "pflanzen");
	assert.equal(partOf({ name: "Stauden" }), "pflanzen");
	for (const c of w.nature!.chapters) {
		const wild = w.nature!.pages.filter((p) => p.chapter === c.key), want = /^(hof|wiese|gartenvoegel|falter|teichtiere|mauertiere|bachtiere|wild|suesswasser|vogelinsel|schilfsee|selten)$/.test(c.key) ? "tiere" : c.key === "strandfunde" ? "strand" : c.key === "pilze" ? "pilze" : c.key === "schaetze" ? "schaetze" : /^(sternbilder|suedhimmel|planeten)$/.test(c.key) ? "sterne" : "pflanzen";
		assert.equal(partOf(c), want, `${c.name} (${wild.length})`);
	}
});

test("two pages lie open side by side, the cover and the back alone; turning goes through all of them and back", () => {
	const n = book.pages.length;
	assert.deepEqual(spreadAt(0, n, true), { left: null, right: 0 });
	assert.deepEqual(spreadAt(3, n, true), spreadAt(4, n, true));
	assert.deepEqual(spreadAt(n - 1, n, true), { left: n - 1, right: null });
	assert.deepEqual(spreadAt(5, n, false), { left: null, right: 5 });
	for (const double of [true, false]) {
		const seen = new Set<number>(); let at = 0;
		for (let i = 0; i <= n; i++) { const s = spreadAt(at, n, double); for (const p of [s.left, s.right]) if (p !== null) seen.add(p); at = turned(at, 1, n, double); }
		assert.equal(seen.size, n);
		for (let i = 0; i <= n; i++) at = turned(at, -1, n, double);
		assert.ok(spreadAt(at, n, double).right === 0 && turned(at, -1, n, double) === at);
	}
});

test("the search finds names first, without dots and accents, scientific names, chapters, facts and one's own notes", () => {
	const at = (q: string, notes = {}) => searchBook(book, q, notes);
	assert.equal(at("kamille")[0]!.title, "Kamille");
	assert.ok(at("kamille").some((h) => h.title === "Färberkamille"));
	assert.ok(at("farberw").some((h) => h.title === "Färberwaid"));
	assert.equal(at("matricaria")[0]!.title, "Kamille");
	assert.ok(at("kuchenkrauter").some((h) => h.sub === "Kapitel"));
	assert.deepEqual(at("   "), []); assert.deepEqual(at("xyzzy"), []);
	assert.deepEqual(at("xyzzy", { hase: "Xyzzy am Steg", "eigene-2": "Liste\nxyzzy" }).map((h) => [h.title, h.sub]), [["Hase", "Deine Notiz"], ["Liste", "Deine Notiz"]]);
});

test("the turning leaf lies flat at both ends, bows between them and hangs together", () => {
	for (const s of strips(0, 400, 8)) assert.equal(s.angle, 0);
	for (const s of strips(1, 400, 8)) assert.ok(Math.abs(s.angle - 180) < 1e-6);
	const half = strips(.5, 400, 8);
	assert.ok(half[0]!.angle - half[7]!.angle > BEND * .8);
	const m = (s: { css: string }) => s.css.slice(9, -1).split(",").map(Number);
	for (let i = 1; i < 8; i++) { const a = m(half[i - 1]!), b = m(half[i]!); assert.ok(Math.hypot(a[0]! * 50 + a[12]! - b[12]!, a[2]! * 50 + a[14]! - b[14]!) < .01, "each strip begins where the last ends"); }
	assert.ok(shade(0) === 0 && shade(180) === 0 && shade(90) > .3 && eased(0) === 0 && eased(1) === 1);
});

test("one's notes are kept by page for the account alone, in place of what stood there; guests and unknown pages are refused", { timeout: 120_000 }, async () => {
	const srv = await startServer();
	try {
		const anna = new Player(srv.url), bert = new Player(srv.url), guest = new Player(srv.url);
		assert.equal((await anna.post("/api/register", { name: "Anna", password: "geheim-123" })).status, 200);
		assert.equal((await bert.post("/api/register", { name: "Bert", password: "geheim-123" })).status, 200);
		await guest.post("/api/guest", {});
		const write = async (p: Player, page: unknown, text: unknown) => (await p.post("/api/naturbuch/notiz", { page, text })).status;
		const notes = async (p: Player) => ((await (await fetch(`${srv.url}/api/naturbuch`, { headers: { cookie: p.cookie } })).json()) as NatureView).notes;
		assert.deepEqual(await notes(anna), {});
		assert.equal(await write(anna, "tulpe", "Im Dünenbeet, „rot“\nzweite Zeile 🌷"), 200);
		assert.equal(await write(anna, `eigene-${OWN_PAGES}`, "Liste"), 200);
		assert.deepEqual(await notes(anna), { tulpe: "Im Dünenbeet, „rot“\nzweite Zeile 🌷", [`eigene-${OWN_PAGES}`]: "Liste" });
		assert.equal(await write(anna, "tulpe", "neu"), 200);
		assert.equal(await write(anna, `eigene-${OWN_PAGES}`, "  "), 200);
		assert.deepEqual(await notes(anna), { tulpe: "neu" }, "replaced, and an empty one is gone");
		assert.deepEqual(await notes(bert), {}, "nobody else reads them");
		for (const [page, text] of [["gibtsnicht", "x"], ["eigene-0", "x"], [`eigene-${OWN_PAGES + 1}`, "x"], ["eigene-", "x"], ["tulpe", "ä".repeat(NOTE_CHARS + 1)], ["tulpe", 5], [null, "x"]] as const) assert.equal(await write(anna, page, text), 400, `${page}`);
		assert.equal(await write(anna, "tulpe", "ä".repeat(NOTE_CHARS)), 200);
		assert.equal(await write(guest, "tulpe", "x"), 403);
		assert.equal((await fetch(`${srv.url}/api/naturbuch/notiz`, { method: "POST", headers: { "x-mmo": "1", "content-type": "application/json" }, body: "{}" })).status, 401);
		// two windows at once: one text stands there, never two
		assert.deepEqual(await Promise.all(["a", "b", "c", "d"].map((t) => write(anna, "hase", t))), [200, 200, 200, 200]);
		const rows = Object.entries((await notes(anna))!).filter(([k]) => k === "hase");
		assert.ok(rows.length === 1 && /^[abcd]$/.test(rows[0]![1]));
	} finally { await srv.close(); }
});
