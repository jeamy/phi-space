// npm run belongings -- <before> <after> [--all] [--json] [--at <ISO time>]: compares what every account owns in two copies
// of the game's stores and names what is gone (docs/betrieb.en.md, "What everyone owns, before and after").
//
// <before> and <after>: a store file, several separated by commas, or a folder (every world*.sqlite and accounts.sqlite in
// it, also packed as .gz like the hourly backups). All regions of one side belong into one call: a figure, its things
// and its houses may lie in different ones. The files are only read, never opened as a store.
//
// Compared per account: things by kind (coins and animals are things) wherever they lie for it (pack, chest, house, boat,
// bill, cart, freight, mill, market board, pledge, wage, estate); buildings, sites, beds with their plants, fields, trees;
// reputation; open deals; varieties, settlements, rights, login. What went by its own date (food past its time, a
// listing or an estate past its term) is listed apart and is no loss. A game that ran in between has also been played:
// compare right after the new version loaded, before anyone (the game's figures too) plays.
//
// Exit code: 0 nothing lost, 1 something lost, 2 the call or a file is unusable.
import { createReadStream, createWriteStream, existsSync, mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pipeline } from "node:stream/promises";
import { pathToFileURL } from "node:url";
import { createGunzip } from "node:zlib";

type F = Record<string, any>;
export type Entry = { type: string; types: string[]; fields: F };
export type Store = { file: string; at: number; entries: Entry[] };
type Thing = { id: string; key: string; name: string; at: string; wear?: number; turnsAtMs?: number };
/** Something that is owned as one: `same` may not change, `min` may not fall, `max` may not rise; gone by itself once `due` has passed. */
type Holding = { kind: string; label: string; same: F; min: Record<string, number>; max: Record<string, number>; due?: { clock: "life" | "kept"; ms: number } };
export type Owner = { accountId: string; name: string; npc: boolean; guest: boolean; known: boolean; things: Map<string, Thing>; holdings: Map<string, Holding>; standing: Map<string, number> };
export type Side = { owners: Map<string, Owner>; /** who has a thing of this id: an id can be there once a region (see survey) */ whose: Map<string, Set<string>>; /** things whose place nothing in the stores explains */ stray: Set<string>; life: number; kept: number; unknown: string[] };
export type Finding = { accountId: string; name: string; npc: boolean; guest: boolean; lost: string[]; due: string[]; gained: string[] };

/** The entries of a store file, read only: committed ones whose lease still runs at `at`. */
export function readStore(file: string, at = statSync(file).mtimeMs, name = file): Store {
	const db = new DatabaseSync(file, { readOnly: true });
	try {
		const version = (db.prepare("SELECT value FROM store_meta WHERE key = 'format_version'").get() as { value?: string } | undefined)?.value;
		if (version !== "2") throw new Error(`${name}: store format ${version ?? "unknown"}, this script reads format 2`);
		const entries: Entry[] = [];
		for (const r of db.prepare("SELECT value FROM parts WHERE kind = 'phi-spaces.space' AND part = 'entries'").iterate()) {
			const e = JSON.parse(String((r as { value: string }).value)) as Entry & { expires: number; writtenUnder: string | null };
			// one written under an open transaction is not there yet; one taken under it still is (it lapses with the process)
			if (!e.writtenUnder && e.expires > at) entries.push({ type: e.type, types: e.types, fields: e.fields });
		}
		return { file: name, at, entries };
	} finally { db.close(); }
}

/** Entry types that carry an account or a figure but nothing it could lose: moments, logs, locks, counts of a limit, chat. */
const NOTHING_OWNED = new Set(["Session", "Spot", "ActorToken", "Intent", "Msg", "Notice", "Translate", "WorkRest", "SeedRest", "BeamRest", "Rested", "Sated", "Blessing", "Sleep", "Travel", "Passage",
	"FireBuilder", "BedCommons", "StoreLog", "WeekSale", "Vote", "ShowEntry", "Offer", "Courier", "Handover", "Parcel", "PostDay", "TreasureHunt", "Newcomer", "Companion", "HouseWelcome", "Round", "RoundThanks", "Ruin", "Route", "WebSession", "NpcBorn", "LlmCount", "Restock",
	"ChatKey", "ChatMember", "ChatGroup", "ChatMsg", "ChatWait", "ChatInvite", "ChatBlock", "ChatReport"]);
const sum = (xs: Array<{ count?: number; have?: number }>, k: "count" | "have") => xs.reduce((n, x) => n + Number(x[k] ?? 0), 0);
const num = (r: F): Record<string, number> => Object.fromEntries(Object.entries(r).filter(([, v]) => typeof v === "number" && Number.isFinite(v)));

/** Who owns what on one side: all its stores together. */
export function survey(stores: readonly Store[]): Side {
	const all = stores.flatMap((s) => s.entries), of = (t: string) => all.filter((e) => e.type === t).map((e) => e.fields);
	const owners = new Map<string, Owner>();
	const owner = (id: string): Owner => {
		let o = owners.get(id);
		if (!o) owners.set(id, o = { accountId: id, name: id, npc: false, guest: false, known: false, things: new Map(), holdings: new Map(), standing: new Map() });
		return o;
	};
	const charAccount = new Map<string, string>(), place = new Map<string, string>(), handovers = of("Handover");
	// a figure on its way between two regions is in the order that carries it
	const accounts = [...of("Account"), ...handovers.flatMap((h) => (h.account ? [h.account as F] : []))];
	for (const f of accounts) { const o = owner(f.accountId); Object.assign(o, { name: f.name, npc: !!f.npc, guest: !!f.guest, known: true }); }
	const chars = new Map<string, F>();
	for (const f of [...of("Character"), ...handovers.map((h) => h.character as F)]) { chars.set(f.charId, f); charAccount.set(f.charId, f.accountId); place.set(f.charId, f.accountId); const o = owner(f.accountId); if (!o.known) Object.assign(o, { name: f.name, guest: !!f.guest, npc: String(f.charId).startsWith("npc-") }); } // a guest's account ends before its figure does
	const hold = (account: string | undefined, id: string, kind: string, label: string, o: { same?: F; min?: F; max?: F; due?: Holding["due"] } = {}) => {
		if (account) owner(account).holdings.set(`${kind}:${id}`, { kind, label, same: o.same ?? {}, min: num(o.min ?? {}), max: num(o.max ?? {}), ...(o.due && Number.isFinite(o.due.ms) ? { due: o.due } : {}) });
	};
	const add = (account: string | undefined, what: string, n: unknown) => { if (account) { const s = owner(account).standing; s.set(what, (s.get(what) ?? 0) + (Number(n) || 0)); } };
	const life = (ms: number) => ({ clock: "life" as const, ms }), kept = (ms: number) => ({ clock: "kept" as const, ms });

	for (const o of [...owners.values()]) if (o.known) hold(o.accountId, o.accountId, "account", "the account");
	for (const f of accounts) hold(f.accountId, f.accountId, "rights", "rights", { min: { admin: f.admin ? 1 : 0, ...Object.fromEntries((f.perms ?? []).map((p: string) => [p, 1])) } });
	for (const f of chars.values()) {
		hold(f.accountId, f.charId, "figure", `the figure ${f.name}`, { same: { name: f.name, look: f.look } });
		if (f.shipOrder) hold(f.accountId, f.charId, "ship order", `an order of a harbour master (${f.shipOrder.count}× ${f.shipOrder.name})`, { same: { proto: f.shipOrder.proto }, min: { pay: f.shipOrder.pay }, max: { count: f.shipOrder.count } });
	}
	for (const f of of("Building")) {
		place.set(f.buildId, f.accountId);
		hold(f.accountId, f.buildId, "building", `${f.name} in ${f.room}`, { same: { plan: f.plan, room: f.room, fenced: f.fenced, herd: f.herd?.kind, keeper: f.keeper?.kind }, due: kept(f.untilWorldMs),
			min: { cells: f.w * f.h, term: f.untilWorldMs, "waiting yields": f.herd && Math.floor(f.herd.goods), "herd fed until": f.herd?.fedUntilWorldMs, "guard fed until": f.keeper?.fedUntilWorldMs, "fertiliser ready": f.compost?.ready, turnover: f.turnover } });
	}
	for (const f of of("Room")) if (f.building?.accountId) place.set(f.roomId, f.building.accountId); // the floor of a house
	const sites = of("Site"), siteAccount = new Map(sites.map((f) => [f.buildId, f.accountId]));
	for (const f of sites) hold(f.accountId, f.buildId, "building", `the site ${f.name} in ${f.room}`, { same: { plan: f.plan, room: f.room }, min: { cells: f.w * f.h, delivered: sum(f.needs, "have"), work: f.work }, due: kept(f.untilWorldMs) });
	for (const f of of("Bed")) hold(f.accountId, f.bedId, "bed", `a bed in ${f.room}`, { same: { kind: f.kind, room: f.room, fenced: f.fenced }, due: kept(f.untilWorldMs),
		min: { cells: f.w * f.h, term: f.untilWorldMs, "living plants": f.plants.filter((p: F) => p.stage < 3).length, "ripe plants": f.plants.filter((p: F) => p.stage === 2).length, "bred plants": f.plants.filter((p: F) => p.variety && p.stage < 3).length, fertiliser: f.dung } });
	for (const f of of("Field")) hold(f.accountId, f.fieldId, "field", `a field in ${f.room}`, { same: { room: f.room, crop: f.crop, fenced: f.fenced }, min: { cells: f.w * f.h, term: f.untilWorldMs, seeds: f.seeds, work: f.work, harvest: sum(f.yields ?? [], "count") }, due: kept(f.untilWorldMs) });
	for (const f of of("Tree")) hold(f.accountId, f.treeId, "tree", `a tree (${f.sort}) in ${f.room}`, { same: { sort: f.sort, room: f.room }, min: { stage: f.stage, "ripe crop": f.ripe ? 1 : 0 } });

	for (const f of of("Estate")) { place.set(f.estateId, f.accountId); hold(f.accountId, f.estateId, "estate", `an estate (${f.name}) in ${f.room}`, { min: { term: f.untilWorldMs }, due: kept(f.untilWorldMs) }); }
	for (const f of of("Freight")) { place.set(f.freightId, f.accountId); hold(f.accountId, f.freightId, "freight", `freight in ${f.room}`, { min: { term: f.untilWorldMs }, due: kept(f.untilWorldMs) }); }
	for (const f of of("Cart")) { place.set(f.cartId, f.accountId); hold(f.accountId, f.cartId, "cart", "a cart on its way", { same: { route: f.route } }); }
	for (const f of of("Courier")) place.set(f.courierId, f.accountId);
	for (const f of of("Parcel")) place.set(f.parcelId, f.fromAccount); // a present is its sender's until it is unpacked
	for (const f of of("Loan")) { place.set(f.loanId, f.accountId); hold(f.accountId, f.loanId, "loan", `a loan in ${f.room}`, { min: { term: f.untilWorldMs }, max: { owed: f.owed }, due: kept(f.untilWorldMs) }); }
	for (const f of of("SiteOrder")) { const a = siteAccount.get(f.buildId); if (a) place.set(f.orderId, a); hold(a, f.orderId, "site order", `an order of the site ${f.siteName}`, { same: { proto: f.proto, pay: f.pay }, min: { left: f.left } }); }
	for (const f of of("Care")) {
		place.set(f.careId, f.accountId);
		const o = { same: { pay: f.pay, what: f.what }, min: { left: f.left, term: f.untilWorldMs }, due: kept(f.untilWorldMs) };
		hold(f.accountId, f.careId, "care", `a care contract in ${f.room}`, o);
		hold(f.workerAccount, f.careId, "care taken", `a care contract of ${f.ownerName}`, o);
	}
	const market = (kind: string, f: F, id: string, who: string, what: string) => hold(charAccount.get(who), id, kind, `${kind === "listing" ? "a listing" : "a wanted notice"} (${f.count ?? 1}× ${what} for ${f.price}) in ${f.room}`, { same: { price: f.price, count: f.count }, min: { term: f.expiresWorldMs }, due: kept(f.expiresWorldMs) });
	for (const f of of("Listing")) market("listing", f, f.listingId, f.seller, f.itemName);
	for (const f of of("Wanted")) market("wanted", f, f.wantedId, f.buyer, f.protoName);
	for (const f of of("Order")) if (f.takenBy) hold(charAccount.get(f.takenBy), f.orderId, "order", `an order taken in ${f.room} (${f.text})`, { same: { needs: f.needs, reward: f.reward }, min: { term: f.expiresWorldMs }, due: life(f.expiresWorldMs) });
	for (const f of of("ShopOrder")) hold(place.get(f.buildId), f.orderId, "shop order", `an order of ${f.storeName}`, { same: { proto: f.proto, reward: f.reward }, min: { count: f.count } });
	for (const f of of("MillLoad")) hold(charAccount.get(f.charId), f.loadId, "mill load", `${f.count}× ${f.to} at a mill in ${f.room}`, { min: { count: f.count, term: f.untilWorldMs }, due: kept(f.untilWorldMs) });
	for (const f of of("ShipDebt")) hold(charAccount.get(f.charId), f.charId, "ship debt", "the debt to the shipping line", { max: { coins: f.coins } });

	for (const f of of("Settlement")) {
		hold(f.accountId ?? charAccount.get(f.founder) ?? f.founder, f.settlementId, "settlement founded", `the settlement ${f.name}`, { same: { name: f.name } });
		for (const m of f.members ?? []) hold(m.accountId, `${f.settlementId}:${m.accountId}`, "settlement member", `the place in ${f.name}`, { min: { rank: m.rank === "siedler" ? 2 : 1 } });
	}
	for (const f of of("Variety")) hold(charAccount.get(f.breeder), f.varietyId, "variety", `the variety ${f.name}`, { same: { name: f.name, color: f.color } });
	for (const f of of("Credential")) if (f.state === "active") hold(f.accountId, f.key, "login", `the login ${f.name}`, { same: { hash: f.hash, salt: f.salt } });
	for (const f of of("NameAlias")) hold(f.accountId, f.key, "alias", `the name ${f.name}`);
	for (const f of of("Deed")) add(f.accountId, `reputation: ${f.kind}`, f.points);
	for (const f of of("NatureBook")) add(f.accountId, "pages of the nature book", f.pages.length);
	for (const f of of("NatureNote")) hold(f.accountId, f.page, "note", `the note on ${f.page} in the nature book`, { same: { text: f.text } });
	for (const f of of("GoalGift")) add(f.accountId, "given to the common goal", f.worth);
	for (const f of of("ParkCare")) add(f.accountId, "reputation: parks", f.points);
	for (const f of of("Contribution")) add(charAccount.get(f.charId), "reputation: beacons", f.pieces);

	// things: one entry each, or gathered in a stack that keeps their ids (engine/stacks.ts). An id is one thing within a
	// store only: a figure's stock and what is placed come under fixed ids (engine/loader.ts), so a thing sold long ago
	// lives in one region while the figure has a new one of the same id in another. What one account has under one id in
	// two stores is one thing on its way between them (engine/transfer.ts writes there before it takes here).
	const perStore = stores.map((s) => {
		const items = new Map<string, F>();
		for (const e of s.entries) {
			if (e.type === "Stack") for (const id of e.fields.ids) items.set(id, { ...e.fields.thing, itemId: id, location: e.fields.location });
			// what a figure wears is part of it (engine/commands/clothes.ts)
			else if (e.type === "Character") for (const x of Object.values(e.fields.worn ?? {}) as F[]) items.set(x.itemId, { ...x, name: x.proto, location: e.fields.charId }); // and the horse under it
			if (e.type === "Character" && e.fields.rides) items.set((e.fields.rides as F).itemId, { ...(e.fields.rides as F), name: (e.fields.rides as F).proto, location: e.fields.charId });
			else if (e.types.includes("Item")) items.set(e.fields.itemId, e.fields);
			else if (e.type === "Handover") for (const it of e.fields.items ?? []) items.set(it.fields.itemId, it.fields);
		}
		return items;
	});
	const rooms = new Set(of("Room").map((f) => f.roomId as string)), whose = new Map<string, Set<string>>(), stray = new Set<string>();
	for (const items of perStore) for (const [id, f] of items) {
		// up through what holds it (a coin in a bill in a boat) to a place that belongs to someone; the holder is in the same
		// store, or already over in the other one
		let at: F = f, account: string | undefined, home = false;
		for (let i = 0; i < 8; i++) {
			account = at.location === "market" ? charAccount.get(at.seller) : place.get(at.location);
			home = rooms.has(at.location);
			const up = at.location, holder: F | undefined = items.get(up) ?? perStore.find((x) => x.has(up))?.get(up);
			if (account || home || !holder) break;
			at = holder;
		}
		if (account) { whose.set(id, (whose.get(id) ?? new Set()).add(account)); owner(account).things.set(id, { id, key: `${f.proto}${f.of ? `/${f.of}` : ""}${f.variety ? `:${f.variety.id}` : ""}`, name: f.variety?.name ? `${f.name} „${f.variety.name}“` : f.name, at: f.location, wear: f.wear, turnsAtMs: f.turnsAtMs }); }
		else if (!home) stray.add(id);
	}
	const seen = new Set(["Account", "Character", "Building", "Site", "Bed", "Field", "Tree", "Estate", "Freight", "Cart", "Loan", "SiteOrder", "Care", "Settlement", "Deed", "NatureBook", "NatureNote", "GoalGift", "ParkCare", "Contribution", "Credential", "NameAlias", "MillLoad", "ShipDebt"]);
	const unknown = [...new Set(all.filter((e) => (e.fields.accountId !== undefined || e.fields.charId !== undefined) && !seen.has(e.type) && !NOTHING_OWNED.has(e.type)).map((e) => e.type))].sort();
	const now = (rate: (c: F) => [number, number]) => Math.max(0, ...stores.flatMap((s) => s.entries.filter((e) => e.type === "WorldClock").map(({ fields: c }) => { const [anchor, r] = rate(c); return anchor + (c.paused ? 0 : Math.max(0, s.at - c.realAnchorMs) * r); })));
	return { owners, whose, stray, life: now((c) => [c.worldAnchorMs, c.rate]), kept: now((c) => [c.decayAnchorMs ?? c.worldAnchorMs, c.decayRate ?? c.rate]), unknown };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const lot = (n: number, name: string) => `${n}× ${name}`;

/** What each account of `before` lacks in `after`. */
export function compare(before: Side, after: Side): Finding[] {
	const out: Finding[] = [];
	for (const [id, b] of before.owners) {
		const a = after.owners.get(id), f: Finding = { accountId: id, name: b.name, npc: b.npc, guest: b.guest, lost: [], due: [], gained: [] };
		// a guest whose account had ended before: the world's cleanup takes the figure and what it carried (world-host.ts)
		if (b.guest && !b.known && !a) { f.due.push(`the guest and its ${b.things.size} things (its time had ended)`); out.push(f); continue; }
		const kinds = (o: Owner | undefined) => { const m = new Map<string, Thing[]>(); for (const t of o?.things.values() ?? []) m.set(t.key, [...(m.get(t.key) ?? []), t]); return m; };
		const had = kinds(b), has = kinds(a);
		for (const [key, things] of had) {
			const short = things.length - (has.get(key)?.length ?? 0);
			if (short <= 0) continue;
			const gone = things.filter((t) => !after.whose.get(t.id)?.has(id) || a?.things.get(t.id)?.key !== key), late = gone.filter((t) => t.turnsAtMs !== undefined && t.turnsAtMs <= after.kept);
			const lapsed = gone.filter((t) => !late.includes(t) && [...b.holdings].some(([k, h]) => k.endsWith(`:${t.at}`) && h.kind === "estate" && h.due!.ms <= after.kept));
			const byDate = Math.min(short, late.length + lapsed.length), left = short - byDate, name = things[0]!.name;
			if (byDate) f.due.push(`${lot(byDate, name)} (past its date)`);
			if (!left) continue;
			const rest = gone.filter((t) => !late.includes(t) && !lapsed.includes(t)), where = new Map<string, number>();
			for (const t of rest) {
				const to = after.whose.get(t.id), w = to?.has(id) ? "turned into something else" : to ? `now with ${[...to].map((x) => after.owners.get(x)?.name ?? x).join(" and ")}` : after.stray.has(t.id) ? "still there, but out of reach" : "gone";
				where.set(`was at ${t.at}, ${w}`, (where.get(`was at ${t.at}, ${w}`) ?? 0) + 1);
			}
			f.lost.push(`${lot(left, name)} (${things.length} before, ${things.length - short} after): ${[...where].map(([w, n]) => `${n} ${w}`).join("; ")}`);
		}
		for (const [key, things] of has) { const more = things.length - (had.get(key)?.length ?? 0); if (more > 0) f.gained.push(lot(more, things[0]!.name)); }
		for (const t of b.things.values()) {
			const n = a?.things.get(t.id);
			if (!n) continue;
			if (t.wear !== undefined && (n.wear ?? Infinity) < t.wear) f.lost.push(`${t.name} is more worn: ${n.wear} uses left, was ${t.wear}`);
			if (n.key === t.key && n.turnsAtMs !== undefined && n.turnsAtMs < (t.turnsAtMs ?? Infinity)) f.lost.push(`${t.name} turns sooner than before`);
		}
		for (const [key, h] of b.holdings) {
			const n = a?.holdings.get(key), over = !!h.due && h.due.ms <= after[h.due.clock];
			if (!n) { if (h.kind !== "ship debt") (over ? f.due : f.lost).push(`${h.label}${over ? " (past its term)" : " is gone"}`); continue; }
			for (const [k, v] of Object.entries(h.same)) if (v !== undefined && !same(v, n.same[k])) f.lost.push(`${h.label}: ${k} is ${k === "hash" || k === "salt" ? "another" : `${JSON.stringify(n.same[k]) ?? "gone"}, was ${JSON.stringify(v)}`}`);
			for (const [k, v] of Object.entries(h.min)) if ((n.min[k] ?? 0) < v) f.lost.push(`${h.label}: ${k} ${n.min[k] ?? 0}, was ${v}`);
			for (const [k, v] of Object.entries(h.max)) if ((n.max[k] ?? 0) > v) f.lost.push(`${h.label}: ${k} ${n.max[k]}, was ${v}`);
		}
		for (const [k, v] of b.standing) if ((a?.standing.get(k) ?? 0) < v) f.lost.push(`${k} ${a?.standing.get(k) ?? 0}, was ${v}`);
		if (f.lost.length || f.due.length || f.gained.length) out.push(f);
	}
	return out;
}

/** Every file under `dir`, links not followed: a folder may hold a copy of the game whose links lead round in circles. */
const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(join(dir, d.name)) : d.isFile() ? [join(dir, d.name)] : []));
/** The store files `what` names (see the head of the file). */
function filesOf(what: string): string[] {
	return what.split(",").filter(Boolean).flatMap((p) => {
		const path = resolve(p);
		if (!existsSync(path)) throw new Error(`${p}: not found`);
		if (!statSync(path).isDirectory()) return [path];
		const found = walk(path).filter((f) => /^(?:world.*|accounts)\.sqlite(?:\.gz)?$/.test(basename(f))).sort();
		if (!found.length) throw new Error(`${p}: no world*.sqlite or accounts.sqlite in it`);
		const twice = found.map((f) => basename(f).replace(/\.gz$/, "")).find((f, i, xs) => xs.indexOf(f) !== i);
		if (twice) throw new Error(`${p}: ${twice} is there more than once; name one run's folder`);
		return found;
	});
}
export async function load(what: string, at?: number): Promise<Store[]> {
	const out: Store[] = [], dir = mkdtempSync(join(tmpdir(), "belongings-"));
	try {
		for (const file of filesOf(what)) {
			let read = file;
			if (file.endsWith(".gz")) { read = join(dir, `${out.length}.sqlite`); await pipeline(createReadStream(file), createGunzip(), createWriteStream(read, { mode: 0o600 })); }
			out.push(readStore(read, at ?? statSync(file).mtimeMs, file));
		}
		return out;
	} finally { rmSync(dir, { recursive: true, force: true }); }
}

const coinsOf = (s: Side) => [...s.owners.values()].reduce((n, o) => n + [...o.things.values()].filter((t) => t.key === "muenze").length, 0);
async function main(argv: string[]): Promise<number> {
	const args: string[] = [], opt = { all: false, json: false, at: undefined as number | undefined };
	for (let i = 0; i < argv.length; i++) {
		if (argv[i] === "--all") opt.all = true;
		else if (argv[i] === "--json") opt.json = true;
		else if (argv[i] === "--at") { opt.at = Date.parse(argv[++i] ?? ""); if (Number.isNaN(opt.at)) throw new Error("--at takes a time such as 2026-12-29T20:00:00Z"); }
		else if (argv[i]!.startsWith("--")) throw new Error(`unknown option ${argv[i]}`);
		else args.push(argv[i]!);
	}
	if (args.length !== 2) throw new Error("usage: npm run belongings -- <before> <after> [--all] [--json] [--at <ISO time>]");
	const before = survey(await load(args[0]!)), after = survey(await load(args[1]!, opt.at));
	const counts = (o: { npc: boolean; guest: boolean }) => opt.all || (!o.npc && !o.guest), people = [...before.owners.values()].filter(counts);
	if (!people.length) throw new Error(`${args[0]}: no ${opt.all ? "account" : "registered player"} in it, so there is nothing to compare (--all takes guests and the game's figures too)`);
	const found = compare(before, after).filter(counts), lost = found.filter((f) => f.lost.length), strayed = [...after.stray].filter((id) => !before.stray.has(id));
	const unknown = [...new Set([...before.unknown, ...after.unknown])];
	if (opt.json) console.log(JSON.stringify({ accounts: people.length, lost: lost.length, strayed: strayed.length, unknown, found }, null, 2));
	else {
		for (const f of found) {
			console.log(`${f.lost.length ? "LOST" : "ok  "} ${f.name} (${f.accountId})`);
			for (const l of f.lost) console.log(`       - ${l}`);
			for (const l of f.due) console.log(`       . ${l}`);
			if (f.gained.length) console.log(`       + ${f.gained.join(", ")}`);
		}
		if (strayed.length) console.log(`${strayed.length} things lie where nothing in the stores explains it (they did not before)`);
		if (unknown.length) console.log(`Not compared, this script does not know them: ${unknown.join(", ")}`);
		const things = people.reduce((n, o) => n + o.things.size, 0), holdings = people.reduce((n, o) => n + o.holdings.size, 0);
		console.log(`${people.length} accounts compared with ${things} things and ${holdings} other holdings; coins of everyone ${coinsOf(before)} before, ${coinsOf(after)} after. ${lost.length ? `${lost.length} accounts lost something.` : "Nobody lost anything."}`);
	}
	return lost.length || unknown.length ? 1 : 0;
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e: Error) => { console.error(`[belongings] ${e.message}`); process.exitCode = 2; });
