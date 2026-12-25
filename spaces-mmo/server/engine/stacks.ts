// Stacks of like things in a chest (docs/stapel-plan-2026-12-25.en.md, stage 2). A `Stack` entry stands for `count`
// things that are equal in every field but their id. The game's rules do not know it: `stacked` wraps a space so that a
// template naming a place also finds the things of its stacks, one view a thing, and taking one of those takes it off
// the stack. `compactStacks` gathers the like things of a place into stacks; `unstackAll` is the way back.
import { FOREVER, NO_WAIT, type SpaceLike, type Taken, type Template } from "phi-spaces";
import { matches } from "phi-spaces/core";
import type { ItemFields } from "../model.ts";
import type { WorldDef } from "./world.ts";

/** `ids`: the itemIds of its things (they keep them, so stacking changes nothing a rule or a page knows a thing by).
 *  `thing`: the fields every one of them has, without `itemId` and `location`. `key`: what makes them equal. */
export type StackFields = { location: string; key: string; ids: string[]; type: string; types: string[]; thing: Omit<ItemFields, "itemId" | "location"> };

/** How long a taker waits while the sweep holds what it wants. */
const HELD_MS = 2_000;

/** A stack holds at most this many things (one step writes them all when it is dissolved). More of a kind make more
 *  stacks. */
export const STACK_MAX = 60;

/** The id of the entry a view of a stacked thing shows: `stk|<location>|<itemId>`. */
const PREFIX = "stk|";
const viewId = (location: string, itemId: string) => `${PREFIX}${location}|${itemId}`;
const ofViewId = (id: unknown): { location: string; itemId: string } | null => {
	if (typeof id !== "string" || !id.startsWith(PREFIX)) return null;
	const at = id.lastIndexOf("|");
	return { location: id.slice(PREFIX.length, at), itemId: id.slice(at + 1) };
};

/** Things with a state of their own, animals and things that hold others stay single. */
export function stackable(w: WorldDef, f: ItemFields): boolean {
	if (f.wear !== undefined || f.turns || f.turnsAtMs !== undefined || f.kept || f.listing !== undefined || f.seller !== undefined || f.expiresWorldMs !== undefined || f.flotsam) return false;
	if (w.wild?.keepers?.some((k) => k.proto === f.proto) || w.animals?.kinds.some((k) => k.proto === f.proto || k.young === f.proto)) return false;
	return !w.boat?.hatch?.[f.proto] && w.bank?.note?.proto !== f.proto;
}

const canonical = (v: unknown): string => Array.isArray(v) ? `[${v.map(canonical).join(",")}]`
	: v && typeof v === "object" ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`).join(",")}}` : JSON.stringify(v);

/** One thing of the stack in `e`, as an Item entry. */
function thingOf(e: Taken, itemId: string): Taken {
	const s = e.fields as unknown as StackFields;
	return { ...e, id: viewId(s.location, itemId), type: s.type, types: s.types, fields: { ...s.thing, itemId, location: s.location } as never };
}

type Found = { stack: Taken; itemId: string };
/** The things of stacks a template finds: by a place, or by the id of a view. */
async function thingsFor(space: SpaceLike, t: Template, txn: string | null): Promise<Found[]> {
	if (!t || t.type === "Stack") return [];
	const view = ofViewId(t.id);
	if (t.id != null && !view) return [];
	const location = view?.location ?? t.fields?.location;
	// a thing named by its id alone (a loader or a courier asking whether it exists) is looked for in every stack
	const byId = typeof location !== "string" && typeof t.fields?.itemId === "string" ? t.fields.itemId : null;
	if (typeof location !== "string" && byId === null) return [];
	const template: Template = { type: t.type ?? null, fields: (t.fields ?? {}) as never };
	const out: Found[] = [];
	for (const stack of await space.readAll({ type: "Stack", fields: byId === null ? { location: location as string } : {} }, { txn })) {
		for (const itemId of (stack.fields as unknown as StackFields).ids) {
			if ((view && view.itemId !== itemId) || (byId !== null && byId !== itemId)) continue;
			if (matches(template, thingOf(stack, itemId))) out.push({ stack, itemId });
		}
	}
	return out;
}

/** Makes the things of the stack in `entryId` entries of their own again, in one step of its own (not the caller's
 *  transaction: it changes nothing a rule sees). False when it is gone or held for too long. */
async function dissolve(space: SpaceLike, entryId: string): Promise<boolean> {
	const txn = (await space.createTransaction(30_000)).id;
	try {
		const held = await space.takeIfExists({ id: entryId }, HELD_MS, { txn });
		if (!held) { await space.abort(txn); return false; }
		const s = held.fields as unknown as StackFields;
		const ops = [...s.ids.map((itemId) => ({ op: "write" as const, entry: { type: s.type, types: s.types.slice(1), fields: { ...s.thing, itemId, location: s.location } as never }, txn, lease: FOREVER })), { op: "commit" as const, txn }];
		await (space as SpaceLike & { batch(o: typeof ops): Promise<unknown> }).batch(ops);
		return true;
	} catch (err) { await space.abort(txn).catch(() => {}); throw err; }
}

/** The space as the game's rules see it: the things of the stacks are there like any other thing. */
/** The space itself behind a stacked view. */
export const single = (space: SpaceLike): SpaceLike => (space as { [SINGLE]?: SpaceLike })[SINGLE] ?? space;
const SINGLE = Symbol("single");

export function stacked(space: SpaceLike): SpaceLike {
	const read = (name: "read" | "readIfExists") => async (t: Template, timeout: number, o: { txn?: string | null } = {}) => {
		const [found] = await thingsFor(space, t, o.txn ?? null);
		if (!found) return space[name](t, timeout, o);
		return (ofViewId(t?.id) ? null : await space.readIfExists(t, NO_WAIT, o)) ?? thingOf(found.stack, found.itemId);
	};
	// nothing is taken straight off a stack: the stack is dissolved and the thing taken like any other
	const take = (name: "take" | "takeIfExists") => async (t: Template, timeout: number, o: { txn?: string | null } = {}) => {
		const view = ofViewId(t?.id), plain: Template = view ? { type: t!.type ?? null, fields: { ...(t!.fields ?? {}), location: view.location, itemId: view.itemId } as never } : t;
		for (let attempt = 0; ; attempt++) {
			const found = await thingsFor(space, t, o.txn ?? null);
			// a single thing that matches goes first: a stack stays whole as long as there is one
			const single = found.length || view ? await space.takeIfExists(plain, NO_WAIT, o) : await space[name](plain, timeout, o);
			if (single || attempt >= 3) return single;
			if (found.length) { await dissolve(space, found.at(-1)!.stack.id); continue; }
			// nothing: the sweep may hold it right now (wait for that, then look at the stacks again)
			if (view || typeof t?.fields?.location !== "string") return null;
			const late = await space.takeIfExists(plain, Math.max(timeout, HELD_MS), o);
			if (late || !(await thingsFor(space, t, o.txn ?? null)).length) return late;
		}
	};
	// the things of a template as they are now: the sweep may move one into a stack between the two reads, so by id once
	const all = async (t: Template, txn: string | null, limit?: number) => {
		const singles = ofViewId(t?.id) ? [] : await space.readAll(t, { txn, ...(limit === undefined ? {} : { limit }) });
		const found = await thingsFor(space, t, txn);
		if (!found.length) return { singles, out: singles };
		const have = new Set(singles.map((e) => e.fields.itemId)), out = [...singles];
		for (const f of found) if (!have.has(f.itemId) && (limit === undefined || out.length < limit)) { have.add(f.itemId); out.push(thingOf(f.stack, f.itemId)); }
		return { singles, out };
	};
	const over: Partial<SpaceLike> = {
		async readAll(t, o = {}) { return (await all(t ?? null, o.txn ?? null, o.limit)).out; },
		async count(t, txn) {
			if (!(await thingsFor(space, t ?? null, txn ?? null)).length) return ofViewId(t?.id) ? 0 : space.count(t, txn);
			return (await all(t ?? null, txn ?? null)).out.length;
		},
		read: read("read"), readIfExists: read("readIfExists"),
		take: take("take"), takeIfExists: take("takeIfExists"),
	};
	return new Proxy(space, { get: (target, key) => key === SINGLE ? single(target) : key in over ? over[key as keyof SpaceLike] : (typeof Reflect.get(target, key) === "function" ? (Reflect.get(target, key) as (...a: unknown[]) => unknown).bind(target) : Reflect.get(target, key)) });
}

/** At most this many things go into a stack in one step: its batch also takes the old stack, writes and commits. */
const PER_STEP = 60;

/** A lock on `location` within `txn`, seen by others at once (a unique write): its entry's id, or null when another
 *  holds it. The step that commits takes it again, so nothing of it stays. */
export async function sole(space: SpaceLike, location: string, txn: string): Promise<string | null> {
	try { return (await space.write({ type: "Lock", fields: { name: `stacks:${location}` } as never }, txn, 30_000, { unique: ["name"] } as never)).id; }
	catch (e) { if (String((e as Error).message).includes("unique entry already exists")) return null; throw e; }
}

/** Gathers the like things lying at `location` into stacks (`space`: the space itself, not a stacked view). How many
 *  things went in. Safe to run again after an interruption: each step is one transaction. */
export async function compactStacks(space: SpaceLike, w: WorldDef, location: string): Promise<number> {
	const groups = new Map<string, Taken[]>();
	for (const e of await space.readAll({ type: "Item", fields: { location } })) {
		const f = e.fields as unknown as ItemFields;
		if (!stackable(w, f)) continue;
		const { itemId: _id, location: _at, ...thing } = f, key = canonical([e.types, thing]);
		const group = groups.get(key);
		if (group) group.push(e); else groups.set(key, [e]);
	}
	let gathered = 0;
	for (const [key, group] of groups) {
		// stacks of this kind with room left are filled first
		const open = (await space.readAll({ type: "Stack", fields: { location, key } })).filter((e) => (e.fields as unknown as StackFields).ids.length < STACK_MAX);
		if (group.length < 2 && !open.length) continue;
		let rest = group;
		for (let at = 0; rest.length; at++) {
			const txn = (await space.createTransaction(30_000)).id;
			try {
				// one gatherer at a place at a time: two that both read the same things would each write them into a stack
				const lock = await sole(space, location, txn);
				if (lock === null) { await space.abort(txn); break; }
				// held for reading first: the things stay visible, and nobody takes them, until one step swaps them for the stack
				const fill = open[at] ? await space.readIfExists({ id: open[at]!.id }, NO_WAIT, { txn }) : null;
				const { itemId: _id, location: _at, ...thing } = group[0]!.fields as unknown as ItemFields;
				const s: StackFields = fill ? (fill.fields as unknown as StackFields) : { location, key, ids: [], type: group[0]!.type, types: group[0]!.types, thing };
				const step = rest.slice(0, Math.min(STACK_MAX - s.ids.length, PER_STEP)), held: Taken[] = [];
				rest = rest.slice(step.length);
				for (const e of step) if (await space.readIfExists({ id: e.id }, NO_WAIT, { txn })) held.push(e);
				if (!held.length) { await space.abort(txn); continue; }
				const ops = [{ op: "take" as const, template: { id: lock }, txn }, ...held.map((e) => ({ op: "take" as const, template: { id: e.id }, txn })), ...(fill ? [{ op: "take" as const, template: { id: fill.id }, txn }] : []),
					{ op: "write" as const, entry: { type: "Stack", fields: { ...s, ids: [...s.ids, ...held.map((e) => String(e.fields.itemId))] } as never }, txn, lease: FOREVER }, { op: "commit" as const, txn }];
				await (space as SpaceLike & { batch(o: typeof ops): Promise<unknown> }).batch(ops);
				gathered += held.length;
			} catch (err) { await space.abort(txn).catch(() => {}); throw err; }
		}
	}
	return gathered;
}

/** The way back: every stack's things as entries of their own again. How many things came out. */
export async function unstackAll(space: SpaceLike): Promise<number> {
	let out = 0;
	for (;;) {
		const [e] = await space.readAll({ type: "Stack" }, { limit: 1 });
		if (!e) return out;
		if (await dissolve(space, e.id)) out += (e.fields as unknown as StackFields).ids.length;
	}
}

type StreamOp = { op: "put"; id: string; type: string; types: string[]; fields: Record<string, unknown> } | { op: "del"; id: string };

/** The change stream as a web process reads it: a stack's puts and dels become those of its things, so that the gateway
 *  shows them like any other thing. A thing keeps its itemId in and out of a stack. */
export class StackViews {
	/** entry (with its region) → the stack it is */ readonly #entries = new Map<string, StackFields>();
	translate(region: string, ops: readonly StreamOp[]): StreamOp[] {
		const out: StreamOp[] = [], before = new Map<string, StackFields>(), after = new Map<string, StackFields>();
		for (const op of ops) {
			const key = `${region}:${op.id}`;
			if (op.op === "put" && op.type === "Stack") {
				const s = op.fields as unknown as StackFields;
				this.#entries.set(key, s);
				for (const id of s.ids) after.set(viewId(s.location, id), s);
			} else if (op.op === "del" && this.#entries.has(key)) {
				const s = this.#entries.get(key)!;
				this.#entries.delete(key);
				for (const id of s.ids) if (!after.delete(viewId(s.location, id))) before.set(viewId(s.location, id), s);
			} else out.push(op);
		}
		// what a stack still holds after the batch is not shown anew; the rest comes after the other ops, so that a thing
		// that left its stack for an entry of its own stays shown
		for (const [id, s] of after) if (!before.delete(id)) { const itemId = id.slice(id.lastIndexOf("|") + 1); out.push({ op: "put", id, type: s.type, types: s.types, fields: { ...s.thing, itemId, location: s.location } }); }
		for (const id of before.keys()) out.push({ op: "del", id });
		return out;
	}
	/** Forgets what a region's stream showed (it is read again). */
	reset(region: string): void {
		for (const k of [...this.#entries.keys()]) if (k.startsWith(`${region}:`)) this.#entries.delete(k);
	}
}

/** The chests of a space (of buildings and of estates), and with `packs` the figures' packs, with their like things
 *  gathered; how many went into stacks. */
export async function compactPlaces(space: SpaceLike, w: WorldDef, packs = false): Promise<number> {
	let gathered = 0;
	for (const [type, key] of [["Building", "buildId"], ["Estate", "estateId"], ...(packs ? [["Character", "charId"] as const] : [])] as const) for (const e of await space.readAll({ type })) gathered += await compactStacks(space, w, String(e.fields[key]));
	return gathered;
}

/** Moves the stacks lying at `from` in `here` to `to` in `there`, as stacks (moveThings, before it takes the single
 *  things): written there first, without what is there already, then taken here. How many things it wrote. */
export async function moveStacks(here: SpaceLike, there: SpaceLike, from: string, to: string, anywhere: boolean): Promise<number> {
	let wrote = 0;
	for (const e of await here.readAll({ type: "Stack", fields: { location: from } })) {
		const s = e.fields as unknown as StackFields, have = new Set<string>();
		if (anywhere) { for (const id of s.ids) if (await stacked(there).count({ type: "Item", fields: { itemId: id } })) have.add(id); }
		else {
			for (const x of await there.readAll({ type: "Item", fields: { location: to } })) have.add(String(x.fields.itemId));
			for (const x of await there.readAll({ type: "Stack", fields: { location: to } })) for (const id of (x.fields as unknown as StackFields).ids) have.add(id);
		}
		const missing = s.ids.filter((id) => !have.has(id));
		if (missing.length) await there.write({ type: "Stack", fields: { ...s, location: to, ids: missing } as never }, null, FOREVER);
		wrote += missing.length;
		await here.takeIfExists({ id: e.id }, HELD_MS);
	}
	return wrote;
}
