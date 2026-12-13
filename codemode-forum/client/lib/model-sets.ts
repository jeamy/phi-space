// The two sets of models a run can start with (docs/forum-bedienung-plan-2026-11-29.en.md, 4.3), made from the allowed
// models with their providers, prices, whether they take pictures, and their lights:
// - "Stark": from each of three providers its most expensive model (price stands in for strength; the administrator
//   may name the set's models instead);
// - "Günstig": the cheapest models, from different providers where there are enough.
// Each set has at least `min` different models, leaves out red ones (taking the next), and holds a model that takes
// pictures when the task has pictures. A set that cannot be made says why. Pure, shared by the start form and the
// server (hub.ts startRun turns a room's set into models): tests/model-sets.test.ts.
export type SetId = "strong" | "cheap";
export const SET_IDS: readonly SetId[] = ["strong", "cheap"];
export type SetModel = { label: string; images?: boolean; usdPerM?: number };
export type Light = "green" | "yellow" | "red" | "grey";
/** Why a set cannot be made: too few providers (strong), too few models, no model that takes pictures. */
export type SetWhy = { code: "providers" | "models" | "pictures"; n: number };
export type SetResult = { models: string[]; named?: true; why?: SetWhy };
export type SetInput = {
	models: SetModel[];
	lights?: Record<string, Light | undefined>;
	/** The task has pictures: one model of the set must take them. */
	pictures?: boolean;
	min: number;
	max: number;
	/** The administrator's sets (server/settings.ts `sets`), each in place of the made one. */
	named?: Partial<Record<SetId, string[]>>;
};

export const providerOf = (label: string) => label.split("/")[0] ?? label;
const byLabel = (a: SetModel, b: SetModel) => a.label.localeCompare(b.label);
/** Dearest first; a model without a price counts as the cheapest. */
const dearFirst = (a: SetModel, b: SetModel) => (b.usdPerM ?? 0) - (a.usdPerM ?? 0) || byLabel(a, b);
/** Cheapest first; a model without a price comes after every priced one (its cost is not known). */
const cheapFirst = (a: SetModel, b: SetModel) => (a.usdPerM ?? Infinity) - (b.usdPerM ?? Infinity) || byLabel(a, b);

/** One model of each provider in `order`'s order, then (when `fill`) the rest in that order, up to `n`. */
function spread(order: SetModel[], n: number, fill: boolean): SetModel[] {
	const out: SetModel[] = [], seen = new Set<string>();
	for (const m of order) if (out.length < n && !seen.has(providerOf(m.label))) { out.push(m); seen.add(providerOf(m.label)); }
	if (fill) for (const m of order) if (out.length < n && !out.includes(m)) out.push(m);
	return out;
}

/** With pictures and none of the set takes them: the first in `order` that does comes in, for the model of its own
 *  provider when the set has one, else for the last. */
function withPictures(pick: SetModel[], order: SetModel[]): SetModel[] | null {
	if (pick.some((m) => m.images)) return pick;
	const c = order.find((m) => m.images && !pick.includes(m));
	if (!c) return null;
	const same = pick.findIndex((m) => providerOf(m.label) === providerOf(c.label));
	const out = [...pick];
	out[same >= 0 ? same : out.length - 1] = c;
	return out;
}

function make(id: SetId, i: SetInput, ok: SetModel[]): SetResult {
	const order = [...ok].sort(id === "strong" ? dearFirst : cheapFirst);
	const named = i.named?.[id]?.filter((l, k, all) => all.indexOf(l) === k);
	let pick: SetModel[];
	if (named?.length) {
		// the administrator's models that are allowed and not red, filled from the made order when one dropped out
		pick = named.map((l) => ok.find((m) => m.label === l)).filter((m): m is SetModel => !!m).slice(0, i.max);
		for (const m of order) if (pick.length < i.min && !pick.includes(m)) pick.push(m);
	} else if (id === "strong") {
		const tops = spread(order, Infinity, false);
		if (tops.length < i.min) return { models: [], why: { code: "providers", n: tops.length } };
		pick = tops.slice(0, i.min);
	} else pick = spread(order, i.min, true);
	if (pick.length < i.min) return { models: [], why: { code: "models", n: pick.length } };
	if (i.pictures) {
		const p = withPictures(pick, order);
		if (!p) return { models: [], why: { code: "pictures", n: 0 } };
		pick = p;
	}
	return { models: pick.map((m) => m.label), ...(named?.length ? { named: true as const } : {}) };
}

export function modelSets(i: SetInput): Record<SetId, SetResult> {
	const ok = i.models.filter((m) => i.lights?.[m.label] !== "red");
	return { strong: make("strong", i, ok), cheap: make("cheap", i, ok) };
}
