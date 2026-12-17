// phi-spaces' own storage boundary (docs/umstellung-ohne-pi-durable.en.md, U1): document definitions, the transaction a
// commit callback gets, and the host that runs commits, reads committed documents and watches them. Nothing here
// names pi-durable; the host behind it is the own store (store/host.ts). pi-durable's Harness still serves the same
// definitions for the agent side (src/agent.ts) until it moves to its own package (U6).
import type { Context } from "../context.ts";

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

/** What a document definition needs to know about its stored value: its kind and schema version, how a new one looks,
 *  and how an older version is brought up to date. */
type DocCommon<T> = {
	readonly kind: string;
	readonly version: number;
	readonly migrate?: (value: T & Record<string, any>, fromVersion: number) => T & Record<string, any>;
	/** The big collections of the document whose records are immutable values (replaced, never changed): an array by
	 *  its records' `id`, or a map by key. The own store drafts them cheaply and stores them as rows of their own. */
	readonly parts?: readonly PartDef[];
};

/** A big collection of a document (DocCommon.parts). A map part with `disk` is kept on the disk by a store that can
 *  (store/disk-map.ts): its records are read by key when asked for, and only the records without an `at` value (open
 *  requests) stay in memory. Its fields `at` (a number), `group` (a string) and `flag` (true or absent) are indexed,
 *  so the questions of DiskMapQuery need no scan. */
export type PartDef = { readonly path: readonly string[]; readonly kind: "array" | "map"; readonly disk?: { readonly at: string; readonly group: string; readonly flag: string } };

/** Where a map part on the disk answers questions that would otherwise scan it (`map[DISK_MAP]`; absent on a map in
 *  memory). Every answer includes what commits wrote that is not yet on the disk. */
export const DISK_MAP = Symbol.for("phi-spaces.disk-map");
export interface DiskMapQuery<V> {
	/** The records without an `at` value (they are kept in memory), by key. */
	unindexed(): Array<[string, V]>;
	/** Keys of records with `at <= t` that `pick` accepts, in key order, at most `limit`. `groups` narrows the records
	 *  with `flag` set to those whose group is one of `groups.in` or none of `groups.known`. */
	due(t: number, limit: number, groups: { in: readonly string[]; known: readonly string[] }, pick: (v: V) => boolean): string[];
	/** The smallest `at` among records without `flag` above `t`, if any. */
	nextAt(t: number): number | undefined;
	/** Whether a record of group `g` exists. */
	hasGroup(g: string): boolean;
	/** Whether the map holds any record. */
	any(): boolean;
	/** Records in key order after `after` (null: from the start), at most `limit`: a cursor through the map. */
	page(after: string | null, limit: number): Array<[string, V]>;
	/** Every record: reads the whole map (audits and tests ask for it on purpose; enumerating the map may throw). */
	entries(): Array<[string, V]>;
}
/** A draft of a part array answers this symbol with the committed array it drafts while the commit has not changed it
 *  (store/draft.ts): a value that stays as it is, so an index of it (core.ts, by type) holds for the whole commit. */
export const COMMITTED = Symbol("phi-spaces.committed");
/** Part arrays a host published: values from then on (the next commit copies one on its first write). Not frozen:
 *  freezing a big array made every later copy and walk of it slower than the index saves. */
const published = new WeakSet<object>();
export const markCommitted = (a: readonly unknown[]): void => { published.add(a); };
/** The committed array behind `v`: `v` itself when a host published it, the base of an unchanged draft of one, else
 *  undefined (a plain array may change in place: no index may be kept of it). */
export function committedArray<T>(v: readonly T[]): readonly T[] | undefined {
	if (published.has(v)) return v;
	return (v as unknown as Record<symbol, readonly T[] | undefined>)[COMMITTED];
}
/** A draft of a part array answers this symbol while every change of this commit was a `push`: `{base, from}`, the
 *  committed array it drafts and where the appended records start (store/draft.ts). */
export const GROWN = Symbol("phi-spaces.grown");
export type Growth<T> = { readonly base: readonly T[]; readonly from: number };
/** Published arrays that a commit made from another by appending only: the other (weakly: an old array is not kept
 *  alive by its successor) and where the appended records start. */
const grownFrom = new WeakMap<object, { base: WeakRef<readonly unknown[]>; from: number }>();
export const noteGrowth = (a: readonly unknown[], base: readonly unknown[]): void => { grownFrom.set(a, { base: new WeakRef(base), from: base.length }); };
/** A draft of a part array that only appended in this commit: its base and where the appended records start. */
export function growthOf<T>(v: readonly T[]): Growth<T> | undefined {
	return published.has(v) ? undefined : (v as unknown as Record<symbol, Growth<T> | undefined>)[GROWN];
}
/** For a published array that a commit made by appending only: the array it grew from, while that is still alive. */
export function predecessorOf<T>(v: readonly T[]): Growth<T> | undefined {
	const g = published.has(v) ? grownFrom.get(v) : undefined;
	const base = g?.base.deref();
	return base ? { base: base as readonly T[], from: g!.from } : undefined;
}
export const diskMapOf = <V>(m: unknown): DiskMapQuery<V> | undefined => (typeof m === "object" && m !== null ? (m as Record<symbol, DiskMapQuery<V> | undefined>)[DISK_MAP] : undefined);
/** Freezes a value and everything in it (records read or written are values: the host, the SQLite store and the disk
 *  map hand out frozen ones). */
export function deepFreeze(v: unknown): void {
	if (typeof v !== "object" || v === null || Object.isFrozen(v)) return;
	Object.freeze(v);
	for (const x of Object.values(v)) deepFreeze(x);
}

/** One document of a kind per store. */
export type DocDef<T> = DocCommon<T> & { readonly family?: false; readonly initial: () => T };
/** Many documents of a kind, each under its key; `seed` makes a new one. */
export type DocFamilyDef<T, I> = DocCommon<T> & { readonly family: true; readonly initial: (seed: I) => T };

/** The transaction of one commit: every document it reads is the same draft for the whole callback; the changes are
 *  stored together or not at all. */
export interface StoreTx {
	doc<T>(def: DocDef<T>): Promise<T>;
	doc<T, I>(def: DocFamilyDef<T, I>, key: string, seed: I): Promise<T>;
	retireDoc<T>(def: DocDef<T>): Promise<void>;
	retireDoc<T, I>(def: DocFamilyDef<T, I>, key: string): Promise<void>;
}

/** Why a watch ended: cancelled by its context, its document retired, the host closed, stopped by its owner, or its
 *  listener threw. */
export type WatchEnd = { readonly reason: "cancelled" | "retired" | "session_closed" | "stopped" } | { readonly reason: "listener_error"; readonly error: Error };
/** A watch of one committed document: `value` is the revision it started with, the listener gets every later one. */
export interface DocWatch<T> {
	readonly value: Readonly<T> | null;
	start(listener: (value: Readonly<T> | null, ops: readonly unknown[], context: Context) => void | Promise<void>): void;
	stop(): Promise<WatchEnd>;
	readonly closed: Promise<WatchEnd>;
}

/** The store as phi-spaces uses it: atomic commits over any documents, committed reads and watches. */
export interface StoreHost {
	commit<T>(change: (tx: StoreTx) => T | Promise<T>, context: Context): Promise<T>;
	snapshot<T>(def: DocDef<T>, context: Context): Promise<Readonly<T> | undefined>;
	snapshot<T, I>(def: DocFamilyDef<T, I>, key: string, context: Context): Promise<Readonly<T> | undefined>;
	watchDoc<T>(def: DocDef<T>, context: Context): Promise<DocWatch<T> | undefined>;
	watchDoc<T, I>(def: DocFamilyDef<T, I>, key: string, context: Context): Promise<DocWatch<T> | undefined>;
}

/** A store host that can be closed (admission sealed, admitted commits settled, storage closed). */
export interface ClosableStoreHost extends StoreHost {
	close(context: Context): Promise<void>;
}
