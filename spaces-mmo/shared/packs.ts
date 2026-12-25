// Like things of a greeting written once (docs/stapel-plan-2026-12-25.en.md, stage 1): a full pack or chest is hundreds
// of views that differ in their id alone. A page that asks for it (`packs=1` on the socket's address) gets one view with
// the other ids in `more` and takes them apart again; what lies in the room stays as it is.
import type { ObjView } from "./frames.ts";

export type PackedObjView = ObjView & { more?: string[] };

/** The views with the like things outside `room` gathered, each group where its first one stood. */
export function packObjs(objs: ObjView[], room: string): PackedObjView[] {
	const out: PackedObjView[] = [], seen = new Map<string, PackedObjView>();
	for (const o of objs) {
		if (o.kind !== "item" || o.location === room) { out.push(o); continue; }
		const { id, ...alike } = o, key = JSON.stringify(alike), first = seen.get(key);
		if (first) (first.more ??= []).push(id);
		else { const one: PackedObjView = { ...o }; seen.set(key, one); out.push(one); }
	}
	return out;
}

export function unpackObjs(objs: PackedObjView[]): ObjView[] {
	return objs.flatMap((o) => {
		if (!o.more) return [o];
		const { more, ...one } = o;
		return [one, ...more.map((id) => ({ ...one, id }))];
	});
}
