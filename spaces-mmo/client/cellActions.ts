// What can be done on a cell of the map: one function for the mouse's menu and the action sheet of a touch screen. Every
// entry is a text command; `run` is for what stays on the page. Pure, so it is tested without a browser.
import { SEATS } from "../shared/seats.ts";
import type { CharView, ItemUses, ObjView, PlanView, Todo } from "../shared/frames.ts";
import { BESIDE, FEED_FIRE, REACH_POINT, SITE_REACH, MENU_NEAR, bedCapacity, gridScale } from "../shared/rules.ts";
import { distToArea } from "../shared/grid.ts";

/** A size in the cells of the world this page shows, as the buildings' in the same menus: `n` cells of scale 1 are twice as many
 *  at scale 2 (world.fields and world.garden.commons, tests/cell-actions.test.ts). */
const cells = (n: number): string => `${n * gridScale()}×${n * gridScale()}`;
export const fieldLabel = (): string => `Acker anlegen (${cells(4)})`;
export const commonsLabel = (): string => `Gemeinschaftsbeet anlegen (${cells(3)}, eins je Feuer)`;
/** The two gardens one has once each besides the beds (server: world.garden.plots). */
export const plotLabel = (kind: "gemuese" | "bauern"): string => (kind === "gemuese" ? `Gemüsegarten anlegen (${cells(4)[0] === "8" ? "8×6" : "4×3"}, gute Nachbarn helfen sich)` : `Bauerngarten anlegen (${cells(4)}, 8 Treibholz für den Zaun)`);

export type CellEntry = { label: string; line: string; run?: () => void; /** asked before the line is sent (what cannot be undone) */ confirm?: string; /** why it cannot be chosen now: shown grey, with this below it */ off?: string };
export type CellInput = {
	at: { x: number; y: number }; chars: Map<string, CharView>; objs: Map<string, ObjView>; self: CharView | undefined; room: string; me: string; plans: PlanView[]; guest: boolean;
	/** The player's account: a road's vote is offered only to its voters. */ account?: string;
	/** What burns, cheapest carried first (a fire's "nachlegen"). */ fuel: ObjView | undefined;
	offer?: (name: string) => void;
	/** The world's recipes (ItemUses.recipes): a building beside one offers those made at its plan. */ recipes?: ItemUses["recipes"];
	/** Whether a cell of this room is ground a spade digs sand from (ItemUses.sandTile). */ beachAt?: (x: number, y: number) => boolean;
	/** The operator: gives up anyone's bed beside it (server: garden.ts „beet aufgeben“). */ admin?: boolean;
	/** What the windmill grinds (ItemUses.grinds). */ grinds?: string[]; /** What sates, and for how many hours (ItemUses.foods). */ foods?: Record<string, number>;
	/** What each herd and keeper eats, by name (ItemUses.feed): feeding is offered only with some of it carried (unknown: offered). */ feed?: ItemUses["feed"];
	/** How far ahead an animal is fed (ItemUses.feeding), the world time now, the clock's patience and its life rate (absent while it stands): feeding is offered only while it eats (unknown: offered), its day told in real time too where that reads otherwise. */ fed?: NonNullable<ItemUses["feeding"]> & { now: number; patience: number; rate?: number };
	/** The player's tasks (AtlasState.todos): a mill offers "Mehl abholen" only with flour of one's own ready there (unknown: offered). */ todos?: Todo[];
	/** The second clock now (WorldTimeView.decayMs): mending a building or a road is offered only in its last days (MEND_WITHIN; unknown: offered). */ decay?: number;
	/** The figure rests from its last work (TradeView.workRestUntilWorldMs): the work that waits for it is offered marked „(müde)“, and the server answers „Du bist noch müde …“ with the minutes (TIRING). */ tired?: boolean;
	/** What a compost heap takes (ItemUses.compost), and the owners whose yards the player looks after (TradeView.care). */ compost?: string[]; caresFor?: string[];
	/** The trade offers made to the player (TradeView.offersIn): a figure with one gets "accept" and "decline" first. */ offersIn?: Array<{ fromName: string; giveNames: string[]; want: Array<{ name: string; count: number }> }>;
	/** Chat with a player (not an NPC), and invite them into one of `groups` (none for a guest). */ chat?: { talk: (name: string) => void; invite: (name: string, group: string) => void; groups: string[] };
	/** Whether wild plants grow in the room (wildHere); without it seeds are offered anyway and the command answers. */ wild?: boolean;
	/** The room is a place with a treasure of its island (ItemUses.treasures). */ hunt?: boolean;
	/** Which seeds go into which bed (ItemUses.beds); without it a bed offers every carried seed and the command answers. */ beds?: ItemUses["beds"];
	/** The rooms of the world and where a boat, a train and a cart can go (the overview's state); without it the commands list their places. */ travel?: { rooms: Array<{ roomId: string; name: string; island: string }>; stops: { jetties: string[]; stations: string[]; trainFare: number; roads: Array<[string, string]> }; /** each island's epoch above the first, and the epoch roads need: without them no road is offered */ epochs?: Record<string, number> | null; roadEpoch?: number };
	/** The islands a sailing boat goes to from here (the others, with the large ship's routes). */ sail?: string[];
	/** Sets off for an island in a mode (sailing3d.ts: at leisure with a look at the islands, at work only casting off and coming in): with it each island has an entry for each mode. */ sailWith?: (island: string, mode: "freizeit" | "arbeit") => void;
	/** "Bauen …" was chosen: the caller shows the plans. */ onPlans: () => void;
	/** "Aushang" of a site: the caller shows the bag's list of them; without it the command answers. */ onOrders?: () => void;
	/** "<ding> entnehmen …" of a chest with more than one: the caller asks how many, of `count` (without it: all of them). */ onTake?: (name: string, count: number) => void;
};

/** Whether wild flowers or herbs grow in the room: there "sammle samen" can find something (server: garden.ts). */
export function wildHere(decor: Record<string, { model?: string }> | undefined, rows: string[] | undefined): boolean {
	const wild = new Set(Object.entries(decor ?? {}).filter(([, d]) => d.model === "flower" || d.model === "herb" || d.model === "grass" || d.model === "fern").map(([k]) => k));
	return (rows ?? []).some((row) => [...row].some((k) => wild.has(k)));
}

const INFO = /^(?:look|inventory|who|time|reputation|bau)\b/;
/** The work after which a figure rests (server: build.ts rested and tire, field.ts tire): arbeite, breche, steche, harke,
 *  schaufle, wirf, räume, fälle, the harvest of a field. While it rests the command only says how long still. */
const TIRING = /^(?:arbeite|breche|steche|harke|schaufle|wirf|räume|fälle|ernte flur)(?:\s|$)/;
/** While the figure rests, its work stays on offer marked „(müde)“: the server's answer to it says how long the rest
 *  lasts („Du bist noch müde von der letzten Arbeit; in etwa … Minuten wieder.“). */
const restful = (entries: CellEntry[], tired: boolean | undefined): CellEntry[] =>
	tired ? entries.map((e) => (TIRING.test(e.line) ? { ...e, label: `${e.label} (müde)` } : e)) : entries;
/** How near its end a building or a road is offered for mending (server/todos.ts warns as early): before, `repariere`
 *  takes the material and gives a term it nearly had. */
/** Who eats at a coop, pen or hive, by its kind (world.animals.kinds[].key), named on its feeding entries as a dog is. */
const HERD_NAME: Record<string, string> = { huhn: "Hühner", ente: "Enten", gans: "Gänse", schaf: "Schafe", ziege: "Ziegen", schwein: "Schweine", rind: "Kühe", lama: "Lamas", pferd: "Pferde", esel: "Esel", truthahn: "Truthähne", kaninchen: "Kaninchen", biene: "Bienen", karpfen: "Karpfen", forelle: "Forellen" };
export const MEND_WITHIN = 5 * 24 * 3_600_000;
/** Whether a term on the second clock is near its end, or unknown. */
const worn = (term: number | undefined, decay: number | undefined) => term === undefined || decay === undefined || term - decay < MEND_WITHIN;
/** The order of the bar, what spoils or waits first: the harvest, then the care of what grows, the work on what is begun,
 *  the rest, and the seeds that can be looked for anytime. A sort keeps the order of equals, nearest cells first. */
const URGENT = [/^(?:ernte|abholen|einsammeln)\b/, /^(?:gieße|jäte|füttere|repariere|wache)\b/, /^(?:arbeite|liefere|breche|steche|harke|räume)\b/];
const rank = (line: string) => { const i = URGENT.findIndex((r) => r.test(line)); return line === "sammle samen" || line === "suche" ? URGENT.length + 1 : i < 0 ? URGENT.length : i; };
/** What a menu entry names by its cell. */
const WORKED = new Set(["building", "site", "bed", "field", "tree"]);
/** What can be done from where the figure stands, for the bar "Hier möglich": what the menus of the cells around it offer
 *  (a site and a bed are worked from two cells away), each once, without going, looking and the figure's own information. */
export function hereEntries(input: Omit<CellInput, "at" | "onPlans">): CellEntry[] {
	const { self } = input, seen = new Map<string, CellEntry>();
	if (!self) return [];
	for (let dy = -SITE_REACH; dy <= SITE_REACH; dy++) for (let dx = -SITE_REACH; dx <= SITE_REACH; dx++) {
		for (let e of cellEntries({ ...input, at: { x: self.x + dx, y: self.y + dy }, onPlans: () => {}, onTake: undefined })) {
			// a tree's seed is offered on every free cell around: here once, the server finds the cell beside one
			const tree = /^pflanze (\S+) -?\d+ -?\d+$/.exec(e.line);
			if (tree && e.label.endsWith(" hier pflanzen (ein Baum)")) e = { label: `${e.label.slice(0, -" hier pflanzen (ein Baum)".length)} pflanzen (ein Baum, neben dir)`, line: `pflanze ${tree[1]}` };
			// what is done on a cell of one's choice is offered once, for the cell one stands on
			if ((dx || dy) && e.line.startsWith("flur anlegen ")) continue;
			if (e.off || e.run || e.line.startsWith("#") || e.line.startsWith("move ") || e.line.startsWith("umgraben ") || INFO.test(e.line) || /ansehen$/.test(e.label)) continue;
			if (!seen.has(e.line)) seen.set(e.line, e);
		}
	}
	// the same entry at two buildings beside the figure (two hives, a hive and a coop: "Füttern" twice, each with its
	// cell): the building's name before it, and its cell when two of a kind stand there
	const all = [...seen.values()], cellOf = (e: CellEntry) => / @(\d+),(\d+)$/.exec(e.line);
	const twice = (xs: CellEntry[], label: (e: CellEntry) => string) => xs.filter((e) => cellOf(e) && xs.some((x) => x !== e && cellOf(x) && label(x) === label(e)));
	const nameAt = (e: CellEntry) => { const m = cellOf(e)!; return [...input.objs.values()].find((o) => WORKED.has(o.kind) && o.location === input.room && o.x === Number(m[1]) && o.y === Number(m[2]))?.name ?? ""; };
	const named = new Map(twice(all, (e) => e.label).map((e) => [e, `${nameAt(e)}: ${e.label}`] as const));
	for (const e of twice([...named.keys()], (x) => named.get(x)!)) { const m = cellOf(e)!; named.set(e, `${nameAt(e)} ${m[1]},${m[2]}: ${e.label}`); }
	return all.map((e) => named.has(e) ? { ...e, label: named.get(e)! } : e).sort((a, b) => rank(a.line) - rank(b.line));
}

/** A figure a player gives and offers things to: a registered player's, not a guest's and not an NPC's. */
export const registered = (c: CharView) => !c.guest && !c.ai && !c.settler && !c.charId.startsWith("npc-");

/** Whether a carried seed `n` goes into a bed of `kind` (server: garden.ts pflanze): flowers into every bed, a garden
 *  bed's plants not into the flower bed, a field's seed into none. A seed of a crossing (a name of its own, not listed)
 *  is a flower's. Without `beds` every seed is offered. */
export function mayPlantIn(kind: ObjView["bedKind"], n: string, beds: ItemUses["beds"]): boolean {
	if (!/samen$/i.test(n) && !beds?.flowers.includes(n) && !beds?.plants.includes(n)) return false;
	if (!beds) return true;
	if (beds.field.includes(n)) return false;
	if (kind === "gemuese") return beds.plants.includes(n);
	if (beds.plants.includes(n)) return kind !== "zier";
	return true;
}

/** Bar entries that need a thing without naming it. */
const NEEDS: Record<string, string[]> = { "Kanne Wasser": ["gieße"], Spitzhacke: ["breche"], Spaten: ["steche"] };
/** What a carried thing can do right now, besides laying it down and looking at it: what the bar offers with it or for it
 *  (a price in brackets counts when all of it is carried), and what only the thing brings: feeding, offering, the chest, recipes,
 *  people beside one and the market board. */
/** The seeds a tree grows from (world.ts trees: their prototypes' names). */
const TREE_SEEDS = ["Birkensamen", "Weidensteckling", "Apfelkerne", "Birnenkerne", "Eichel", "Sanddornkerne", "Kornelkerne", "Fliedersteckling", "Hortensiensteckling", "Kirschkerne", "Marillenkerne", "Pfirsichkerne", "Quittenkerne", "Nashikerne", "Olivensteckling", "Himbeerrute", "Brombeerrute", "Stachelbeersteckling", "Heidelbeersteckling", "Preiselbeersteckling", "Haselnuss", "Holundersteckling", "Schlehenkerne", "Weißdornkerne", "Roter-Holunder-Steckling", "Hunds-Rosen-Steckling", "Pfaffenhütchen-Steckling", "Hartriegelsteckling"];

export function itemEntries(name: string, input: Omit<CellInput, "at" | "onPlans">, uses: ItemUses, o: { fuels: string[]; market?: () => void; /** opens the post with this thing */ post?: () => void }): CellEntry[] {
	const { objs, chars, self, room, me, guest, offer } = input;
	if (!self) return [];
	const out = new Map<string, CellEntry>(), add = (e: CellEntry) => { if (!out.has(e.line)) out.set(e.line, e); };
	const count = new Map<string, number>();
	for (const i of objs.values()) if (i.kind === "item" && i.location === me) for (const n of i.name === "Scheit" ? ["Scheit", "Treibholz"] : [i.name]) count.set(n, (count.get(n) ?? 0) + 1);
	// a log is driftwood to every recipe, site and fire (server: ItemFields.of)
	const as = name === "Scheit" ? "Treibholz" : name;
	const word = new RegExp(`(?<![\\p{L}])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}])`, "iu");
	// something to eat: sated, one rests less after work (server: food.ts iss); first, it is what the thing is for
	const sated = uses.foods?.[name];
	if (sated) add({ label: `Essen (satt ${sated} Std., kürzere Ruhe nach der Arbeit)`, line: `iss ${name}` });
	// clothes: put on, and dyed with the colours carried (server: clothes.ts)
	if (uses.clothes?.garments.includes(name)) {
		add({ label: `${name} anziehen`, line: `trage ${name}` });
		const own = name.split(" ")[0]!.toLowerCase();
		for (const k of uses.clothes.colours) if (k.needs.every((n) => count.has(n)) && !own.startsWith(k.name.toLowerCase())) add({ label: `Färben: ${k.name} (${k.needs.map((n) => `1 ${n}`).join(", ")})`, line: `färbe ${name} ${k.name.toLowerCase()}` });
	}
	if (name === "Pferd" && !input.self?.rides) add({ label: "Aufs Pferd steigen", line: "reite" });
	const here = hereEntries(input);
	for (const e of here) {
		const [head = "", price] = e.label.split(/ \((.*)\)$/);
		// beside a jetty: where the boat goes, each place a button of its own
		if ((name === "Ruderboot" && e.line.startsWith("rudere ")) || (name === "Segelboot" && e.line.startsWith("segle "))) { add(e); continue; }
		if (word.test(head) || NEEDS[name]?.includes(e.line.replace(/ @\d+,\d+$/, "")) || (e.line === "pflege" && uses.flowers.includes(name))) { add(e); continue; }
		const costs = price?.split(", ").map((p) => /^(?:(\d+) )?(.+)$/.exec(p)!) ?? [];
		if (costs.some((c) => c[2] === name || c[2] === as) && costs.every((c) => (count.get(c[2]!) ?? 0) >= Number(c[1] ?? 1))) add(e);
	}
	const beside = [...objs.values()].filter((b) => b.location === room && self.x >= b.x - 1 && self.y >= b.y - 1 && self.x <= b.x + (b.w ?? 1) && self.y <= b.y + (b.h ?? 1));
	const built = beside.filter((b) => b.kind === "building");
	const fire = [...objs.values()].find((b) => b.kind === "beacon" && b.location === room && distToArea(self, b) <= FEED_FIRE);
	if ((o.fuels.includes(name) || o.fuels.includes(as)) && fire) { add({ label: `${name} nachlegen`, line: `put ${name} in ${fire.name}` }); }
	for (const b of built) {
		// for a day, at this building (the same line as its own menu's entry, which then stands for both)
		if (b.herd && uses.feed[b.herd]?.includes(name)) add({ label: `${name} verfüttern (${HERD_NAME[b.herd] ?? "Tiere"})`, line: `füttere ${name} @${b.x},${b.y}` });
		if (b.keeper && uses.feed[b.keeper]?.includes(name)) add({ label: `${name} verfüttern (${b.keeper === "hund" ? "Hund" : "Katze"})`, line: `füttere ${b.keeper} ${name} @${b.x},${b.y}` });
		if (b.plan === "kapelle" && uses.offerings.includes(name)) add({ label: `${name} opfern`, line: `opfere ${name}` });
		if (!KEEPERS.includes(name) && (uses.stores.includes(b.plan ?? "") || (uses.chests.includes(b.plan ?? "") && b.ownerId === me))) add({ label: uses.stores.includes(b.plan ?? "") ? "Ins Lager legen" : "In die Truhe legen", line: `verstaue ${name}` });
	}
	if (name === "Spaten" && !guest) { add({ label: "Beet umgraben", line: "umgraben" }); add({ label: "Zierbeet umgraben (nur Blumen, sie kreuzen sich)", line: "umgraben zier" }); add({ label: plotLabel("gemuese"), line: "umgraben gemüsegarten" }); add({ label: plotLabel("bauern"), line: "umgraben bauerngarten" }); add({ label: commonsLabel(), line: "umgraben gemeinschaft" }); }
	// a tool whose work wants a building beside it: offered anywhere (beside one the bar's own entry comes first), away from one
	// the server says where it works (quarry.ts breche, fishing.ts wirf netz)
	if (name === "Spitzhacke") add({ label: "Stein brechen", line: "breche" });
	if (name === "Netz") add({ label: "Netz auswerfen", line: "wirf netz" });
	// trees (server: trees.ts): a seed is planted beside one with a spade, an axe fells one's grown tree beside one
	if (TREE_SEEDS.includes(name) && !guest) add({ label: "Als Baum pflanzen (neben dir, mit Spaten)", line: `pflanze ${name.toLowerCase()}` });
	if (name === "Axt" && !here.some((e) => e.line.startsWith("fälle "))) add({ label: "Baum fällen", line: "fälle" }); // beside trees: each by its name, asked first
	if (name === "Spaten") { add({ label: "Lehm stechen", line: "steche" }); add({ label: "Sand schaufeln", line: "schaufle" }); if (!guest) add({ label: fieldLabel(), line: "flur anlegen" }); }
	if (name === "Kanne Wasser" && !here.some((e) => e.line.startsWith("gieße "))) add({ label: "Gießen", line: "gieße" });
	if (name === "Schlachtmesser" || name === "Muschelmesser") add({ label: "Ein Tier schlachten", line: "schlachte" });
	// a boat sets off from a jetty; alone the command says where it goes (fishing.ts rudere, segle; luke)
	const goes = (verb: string) => [...out.values()].some((e) => e.line.startsWith(`${verb} `));
	if (name === "Ruderboot" && !goes("rudere")) add({ label: "Rudern: wohin?", line: "rudere" });
	if (name === "Segelboot" && !goes("segle")) add({ label: "Segeln: wohin?", line: "segle" });
	if (name === "Ruderboot" || name === "Segelboot") add({ label: "Was liegt in der Luke?", line: "luke" });
	// a bill of exchange is paid out at a counting house (shop.ts wechsel)
	if (name === "Wechsel") { add({ label: "Wechsel einlösen", line: "wechsel einlösen" }); add({ label: "Meine Wechsel", line: "wechsel" }); }
	// a cart carried: set it down beside one (then its own menu loads it and sends it off by road), or see where one's carts are (server: cart.ts)
	if (name === "Karren" && !guest) { add({ label: "Karren abstellen", line: "karren stelle" }); add({ label: "Meine Karren", line: "karren" }); }
	for (const r of uses.recipes) {
		const uses1 = r.tool === name || r.needs.some((n) => n.name === name || n.name === as);
		if (!uses1 || (r.tool && !count.has(r.tool)) || r.needs.some((n) => (count.get(n.name) ?? 0) < n.count)) continue;
		// made only at a building (the cart at a workshop): offered anywhere too, away from one the server says where (trade.ts craft)
		if (![...out.values()].some((e) => e.label.startsWith(`${r.name} `))) add({ label: `${r.name} herstellen`, line: `craft ${r.key}` });
	}
	// to the registered players in the room, near or not (the server asks no more): those nearest first; not to guests, nor to NPCs
	if (!guest) for (const c of [...chars.values()].filter((x) => x.charId !== me && registered(x)).sort((x, y) => Math.max(Math.abs(x.x - self.x), Math.abs(x.y - self.y)) - Math.max(Math.abs(y.x - self.x), Math.abs(y.y - self.y)))) {
		add({ label: `${c.name} schenken`, line: `give ${name} an ${c.name}` });
		if (offer) add({ label: `${c.name} einen Tausch anbieten …`, line: `#offer ${c.name}`, run: () => offer(c.name) });
	}
	if (o.post && !guest) add({ label: "Als Geschenk verschicken …", line: "#post", run: o.post });
	if (o.market) add({ label: "Am Markt verkaufen …", line: "#sell", run: o.market });
	return restful([...out.values()], input.tired);
}


/** What a field is sown with, and the crop's word for `bestelle` (server: world.fields.crops). */
const SOWN: Record<string, string> = { Weizen: "weizen", Gerste: "gerste", Hafer: "hafer", Kartoffel: "kartoffel", "Rübensamen": "rüben", Leinsamen: "flachs", Erbse: "erbse", Buschbohne: "bohne",
	Maiskolben: "mais", Hirse: "hirse", Sonnenblumenkerne: "sonnenblume", Rapssamen: "raps", Kürbiskerne: "oelkuerbis", Süßlupine: "lupine", Kichererbse: "kichererbse", Ackerbohne: "ackerbohne", Sojabohne: "sojabohne", Topinamburknolle: "topinambur", Phaceliasamen: "phacelia", Buchweizensamen: "buchweizen", Ramtillkrautsamen: "ramtillkraut", Ölleinsamen: "oellein", Alexandrinerkleesamen: "alexandrinerklee", Perserkleesamen: "perserklee", Saatwickensamen: "saatwicke", Inkarnatkleesamen: "inkarnatklee", Winterwickensamen: "winterwicke", Wintererbsensamen: "wintererbse", Ölrettichsamen: "oelrettich", Gelbsenfsamen: "gelbsenf" };
/** The green manures by name: worked into the soil, not brought in (server: world.fields.crops `green`). */
const GREEN: ReadonlySet<string> = new Set(["Phacelia", "Buchweizen", "Ramtillkraut", "Öllein", "Alexandrinerklee", "Perserklee", "Saatwicken", "Inkarnatklee", "Winterwicken", "Wintererbsen", "Ölrettich", "Gelbsenf"]);
/** The houses of animals by plan, with the animals (as their things are named) each takes in (server: world animals). */
// with the young ones that grow up in them (Küken, Ferkel)
const HOUSES: Record<string, string[]> = { huehnerstall: ["Huhn", "Küken"], gehege: ["Schaf", "Ziege", "Ente", "Gans", "Kuh", "Rind", "Lama", "Pferd", "Esel", "Truthahn", "Kaninchen", "Schwein", "Ferkel"], bienenstock: ["Bienenvolk"], fischteich: ["Setzkarpfen", "Setzforelle"] };
/** The animals that are slaughtered, as their things are named (server: world animals with `slaughter`; the young grow up first). */
/** Plants and mushrooms among the meadow's kinds: one looks at them (props3d.ts ROOTED, which this page does not load for a list). */
const ROOTED: ReadonlySet<string> = new Set(["kuhschelle", "aronstab", "wurmfarn", "frauenfarn", "hirschzunge", "pfifferling", "champignon", "steinpilz", "knollenblaetterpilz", "fliegenpilz", "seepferdchen", "ameisenhuegel"]);
/** A dog or cat: it guards a building (einstallen), it is no thing for a chest (server: build.ts verstaue, chestOf). */
export const KEEPERS = ["Hund", "Katze"];
const SLAUGHTERED = ["Huhn", "Schaf", "Ziege", "Ente", "Gans", "Kuh", "Rind", "Truthahn", "Kaninchen", "Schwein"];
/** Herds nobody slaughters (server: world animals without `slaughter`). */
const COMPANIONS: ReadonlySet<string> = new Set(["biene", "lama", "pferd", "esel"]);
const AREA = new Set(["site", "building", "ruin", "bed", "field", "tree", "scenery", "liner"]);
const covers = (o: ObjView, c: { x: number; y: number }) => c.x >= o.x && c.y >= o.y && c.x < o.x + (o.w ?? 1) && c.y < o.y + (o.h ?? 1);

/** An offer in words, as the trade panel says it: "1 Münze für Muschel", "2× Treibholz als Geschenk". */
export function offerWords(o: { giveNames: string[]; want: Array<{ name: string; count: number }> }): string {
	const counted = (xs: Array<{ name: string; count: number }>) => {
		const m = new Map<string, number>();
		for (const x of xs) { const n = x.name.charAt(0).toUpperCase() + x.name.slice(1); m.set(n, (m.get(n) ?? 0) + x.count); }
		return [...m].map(([n, k]) => `${k} ${n}`).join(", ");
	};
	return `${counted(o.giveNames.map((name) => ({ name, count: 1 })))}${o.want.length ? ` für ${counted(o.want)}` : " als Geschenk"}`;
}

export function cellEntries(input: CellInput): CellEntry[] {
	return restful(cellEntriesAll(input), input.tired);
}

/** A jetty boats lie at: one somebody built, or one of the world's own that stays (server: fishing.ts quaysOf). */
const isQuay = (o: ObjView) => (o.kind === "building" && o.plan === "steg") || (o.kind === "scenery" && o.model === "steg" && !!o.fixed);
/** The line that sends `n` of `thing` to `to` with `words` (one line, however they were typed). */
export const sendLine = (n: number, thing: string, to: string, words: string): string => `schicke ${n} ${thing} an ${to}${words.trim() ? `: ${words.replace(/\s+/g, " ").trim()}` : ""}`;

/** A parcel that was just opened, as the post's page shows it. `back`: one's own, which nobody had fetched. */
export type Unpacked = { from: string; what: string; count: number; back?: true; words?: string };
/** `list` with what `text` tells of (server: post.ts auspacken): a parcel opened, or the note that lay in the last one; else `list` itself. */
export function unpacked(list: readonly Unpacked[], text: string): readonly Unpacked[] {
	const m = /^Du packst (?:das Päckchen von (.+?) aus|dein Päckchen an (.+?) wieder aus): (\d+)× (.+)\.$/s.exec(text);
	if (m) return [...list, { from: (m[1] ?? m[2])!, what: m[4]!, count: Number(m[3]), ...(m[1] ? {} : { back: true as const }) }];
	const last = list.at(-1), note = /^Dabei liegt ein Zettel von (.+?): „(.+)“$/s.exec(text);
	return note && last && last.from === note[1] && !last.words ? [...list.slice(0, -1), { ...last, words: note[2]! }] : list;
}

/** The places an answer of the server's names to row or sail to, as buttons under it in the log (server: fishing.ts rudere, segle). */
export function answersIn(text: string): CellEntry[] {
	const row = /^Stege gibt es in: (.+)\.$/m.exec(text), sail = /^Du kannst segeln nach: (.+)\.$/m.exec(text);
	return [
		...(/„auspacken“ öffnet (?:es|das älteste)\./.test(text) ? [{ label: "Päckchen auspacken", line: "auspacken" }] : []),
		...(row ? row[1]!.split(", ").map((n) => ({ label: `Nach ${n} rudern`, line: `rudere ${n}` })) : []),
		...(/„rudere hier“/.test(text) ? [{ label: "Zum anderen Steg hier rudern", line: "rudere hier" }] : []),
		...(sail ? sail[1]!.split(", ").map((n) => ({ label: `Nach ${n} segeln`, line: `segle ${n}` })) : []),
	];
}
/** A span in hours as the server tells it (animals.ts hours): days from two days on, minutes under an hour. */
function spanHours(ms: number): string { const h = Math.round(ms / 3600_000); return h >= 48 ? `${Math.round(h / 24)} Tage` : h >= 1 ? `${h} ${h === 1 ? "Stunde" : "Stunden"}` : `${Math.max(1, Math.round(ms / 60_000))} Minuten`; }
/** The objects apart: what the figure carries and everything else. The bar asks for the entries of every cell round the
 *  figure at every change, and a full pack is hundreds of things no cell is covered by: worked out once per map of objects
 *  (the page makes a new map at every change). */
const SPLIT = new WeakMap<Map<string, ObjView>, { me: string; pack: ObjView[]; around: ObjView[] }>();
function split(objs: Map<string, ObjView>, me: string): { pack: ObjView[]; around: ObjView[] } {
	const known = SPLIT.get(objs);
	if (known?.me === me) return known;
	const made = { me, pack: [] as ObjView[], around: [] as ObjView[] };
	for (const o of objs.values()) (o.kind === "item" && o.location === me ? made.pack : made.around).push(o);
	SPLIT.set(objs, made);
	return made;
}

function cellEntriesAll({ at, chars, objs, self, room, me, plans, guest, fuel, offer, offersIn, chat, wild, beds, sail, sailWith, travel, onPlans, onOrders, onTake, recipes, grinds, foods, beachAt, admin, todos, feed, fed, decay, account, compost, caresFor, hunt }: CellInput): CellEntry[] {
	const { pack, around } = split(objs, me);
	const reach = !!self && Math.max(Math.abs(at.x - self.x), Math.abs(at.y - self.y)) <= REACH_POINT;
	const entries: CellEntry[] = [];
	/** A yard one looks after for hire (server: care.ts): one line does everything of its owner's in the room. */
	const careEntry = (o: ObjView) => { if (o.ownerId !== me && o.owner && caresFor?.includes(o.owner)) entries.push({ label: `Den Hof von ${o.owner} versorgen`, line: "pflegeauftrag arbeite" }); };
	/** The recipes made at a building of `plan`: what one carries enough for, and the whole list (server: trade.ts "craft hier"). */
	const made = (plan: string | undefined) => {
		const here = (recipes ?? []).filter((r) => r.at === plan);
		if (!here.length) return;
		const count = new Map<string, number>();
		// a log is driftwood to every recipe as well (server: ItemFields.of, trade.ts craft)
		for (const i of pack) for (const n of i.name === "Scheit" ? ["Scheit", "Treibholz"] : [i.name]) count.set(n, (count.get(n) ?? 0) + 1);
		for (const r of here) if (r.needs.every((n) => (count.get(n.name) ?? 0) >= n.count) && (!r.tool || count.has(r.tool))) entries.push({ label: `${r.name} herstellen (${r.needs.map((n) => `${n.count} ${n.name}`).join(", ")})`, line: `craft ${r.key}` });
		entries.push({ label: "Was man hier herstellen kann", line: "craft hier" });
	};
	/** One's chest in building `buildId`: look into it, and each kind in it to take out, one or all (the server sends what
	 *  lies in it while one stands beside or inside; build.ts entnimm). */
	// the butcher's shop (outside beside it, inside at its block): an animal one carries is slaughtered there, with a knife
	// (server: animals.ts schlachte); without one, or with no animal, the command says what is missing
	const slaughterEntries = () => {
		const carried = pack;
		const animals = [...new Set(carried.filter((i) => SLAUGHTERED.includes(i.name)).map((i) => i.name))];
		const knife = carried.some((i) => i.name === "Schlachtmesser" || i.name === "Muschelmesser");
		if (knife && animals.length) for (const n of animals) entries.push({ label: `${n} schlachten`, line: `schlachte ${n.toLowerCase()}` });
		else entries.push({ label: "Ein Tier schlachten", line: "schlachte" });
	};
	const chestEntries = (buildId: string, label = "Truhe ansehen") => {
		entries.push({ label, line: "truhe" });
		const held = new Map<string, number>();
		for (const i of around) if (i.kind === "item" && i.location === buildId && !KEEPERS.includes(i.name)) held.set(i.name, (held.get(i.name) ?? 0) + 1);
		for (const [n, k] of [...held].sort(([a], [b]) => a.localeCompare(b, "de")).slice(0, 12)) {
			if (k > 1 && onTake) entries.push({ label: `${n} entnehmen … (${k} da)`, line: `#entnimm ${n}`, run: () => onTake(n, k) });
			else entries.push(k > 1 ? { label: `${n} entnehmen (alle ${k})`, line: `entnimm alle ${n}` } : { label: `${n} entnehmen`, line: `entnimm ${n}` });
		}
	};
	for (const c of chars.values()) if (c.x === at.x && c.y === at.y && c.charId !== me) {
		// what the figure offers the player comes first: a tap on its speech bubble opens this menu (MapView3D)
		const offered = offersIn?.find((o) => o.fromName === c.name);
		if (offered) entries.push({ label: `accept ${c.name} – ${offerWords(offered)}`, line: `accept ${c.name}` }, { label: `decline ${c.name}`, line: `decline ${c.name}` });
		entries.push({ label: `${c.name} ansehen`, line: `look ${c.name}` });
		if (offer) entries.push({ label: `${c.name} einen Tausch anbieten …`, line: `#offer ${c.name}`, run: () => offer(c.name) });
		if (chat && !c.charId.startsWith("npc-")) {
			entries.push({ label: `Chat mit ${c.name}`, line: `#chat ${c.name}`, run: () => chat.talk(c.name) });
			for (const g of chat.groups.slice(0, 4)) entries.push({ label: `${c.name} in „${g}“ einladen`, line: `#invite ${c.name} ${g}`, run: () => chat.invite(c.name, g) });
		}
	}
	// a site or building covers more than one cell: its entries on every one of them
	/** What a jetty offers, somebody's or the world's own at a landing: the net, the rowing and the sailing boat, a boat's hatch. */
	const quayEntries = (o: ObjView) => {
		const boats = new Set(pack.map((i) => i.name));
		// fishing at anyone's jetty with a net (server: fishing.ts wirf)
		if (boats.has("Netz")) entries.push({ label: "Netz auswerfen", line: "wirf netz" });
		if (boats.has("Ruderboot")) {
			const island = travel?.rooms.find((r) => r.roomId === room)?.island, to = travel ? travel.rooms.filter((r) => r.island === island && r.roomId !== room && travel.stops.jetties.includes(r.roomId)) : [];
			const other = around.some((x) => isQuay(x) && x.location === room && x.id !== o.id);
			for (const r of to) entries.push({ label: `Nach ${r.name} rudern`, line: `rudere ${r.name}` });
			if (other) entries.push({ label: "Zum anderen Steg hier rudern", line: "rudere hier" });
			if (!to.length) entries.push({ label: "Rudern: wohin?", line: "rudere" });
		}
		// at leisure (a look back at the island and one at the next) or at work (only casting off and coming in): the page shows it so
		if (boats.has("Segelboot")) for (const island of sail ?? []) {
			if (!sailWith) { entries.push({ label: `Nach ${island} segeln`, line: `segle ${island}` }); continue; }
			entries.push({ label: `Nach ${island} segeln (Freizeit)`, line: `segle ${island}`, run: () => sailWith(island, "freizeit") }, { label: `Nach ${island} segeln (Arbeit)`, line: `segle ${island} #arbeit`, run: () => sailWith(island, "arbeit") });
		}
		if (boats.has("Ruderboot") || boats.has("Segelboot")) entries.push({ label: "Was liegt in der Luke?", line: "luke" }, { label: "Luke leeren", line: "luke entlade alle" });
	};
	// on the own cell: up onto the horse one leads along, or down (server: ride.ts)
	if (self && at.x === self.x && at.y === self.y && !guest) {
		if (self.rides) entries.push({ label: "Vom Pferd steigen", line: "absteigen" });
		else if (pack.some((i) => i.name === "Pferd") && !room.startsWith("in-")) entries.push({ label: "Aufs Pferd steigen", line: "reite" });
	}
	for (const o of around) {
		// the large ship lying in the bay: its timetable, and a ride to each other island (server: fishing.ts)
		if (o.kind === "liner") {
			if (o.location === room && covers(o, at)) {
				entries.push({ label: "Fahrplan", line: "fahrplan" });
				if (o.gliding) entries.push({ label: "Mitfahren", line: "#schiff", off: "Das Schiff fährt gerade. Einsteigen kannst du, sobald es still im Hafen liegt; „Fahrplan“ sagt, wann." });
				if (!o.gliding) for (const r of o.routes ?? []) entries.push({ label: `Mitfahren nach ${r.island} · ${o.fare ?? 1} ${o.fare === 1 ? "Münze" : "Münzen"}`, line: `einschiffen ${r.island}` });
				// working the passage instead of paying it (passage.ts, docs/schiff-plan-2026-12-07.en.md step 3)
				if (!o.gliding) for (const r of o.routes ?? []) entries.push({ label: `Anheuern nach ${r.island} · eine Aufgabe an Bord`, line: `anheuern ${r.island}` });
				// an order of the board for this island (the one the ship does not go to from here): delivered to its harbour master (step 3b)
				const order = self?.shipOrder;
				if (order && !(o.routes ?? []).some((r) => r.island === order.island)) entries.push({ label: `Auftrag abliefern: ${order.count} × ${order.name}`, line: "tafel" });
			}
			continue;
		}
		// a road on this cell (server: road.ts): look at it; while it is voted on, vote; while it is built, deliver what it lacks
		// of what one carries and work beside it; a finished one is mended
		if (o.kind === "road") {
			if (o.location !== room || !(o.runs?.[0] ?? []).some((c) => c.x === at.x && c.y === at.y)) continue;
			const to = o.name.replace(/^Straße nach /, ""), near = !!self && Math.max(Math.abs(at.x - self.x), Math.abs(at.y - self.y)) <= MENU_NEAR;
			entries.push({ label: "Straßen ansehen", line: "straße" });
			if (o.roadState === "vote" && !guest && !(o.votedIds ?? []).includes(me) && !!account && !!o.voterIds?.includes(account)) entries.push({ label: `Für die Straße nach ${to} stimmen`, line: `straße ja ${to}` }, { label: `Gegen die Straße nach ${to} stimmen`, line: `straße nein ${to}` });
			if (o.roadState === "build" && near) {
				const carried = new Set(pack.map((i) => i.name));
				for (const n of (o.missing ?? "").split(",").map((p) => p.trim().replace(/^\d+\s+/, "")).filter((n) => n && carried.has(n))) entries.push({ label: `${n} an die Straße liefern`, line: `liefere ${n} an die straße` });
				if (/Arbeit/.test(o.missing ?? "")) entries.push({ label: "An der Straße mitarbeiten", line: "arbeite an der straße" });
			}
			if (o.roadState === "built" && near && !guest && worn(o.term, decay)) entries.push({ label: "Straße ausbessern", line: "straße repariere" });
			continue;
		}
		// a door to another room of this island without a road: plan one (server: road.ts; it says when the island is too young)
		if (o.kind === "exit" && travel && !guest && o.location === room && covers(o, at) && o.toRoom) {
			const isl = (id: string) => travel.rooms.find((r) => r.roomId === id)?.island;
			const has = around.some((r) => r.kind === "road" && r.location === room && r.roadTo === o.toRoom);
			if (!has && isl(o.toRoom) && isl(o.toRoom) === isl(room) && travel.roadEpoch && (travel.epochs?.[isl(room)!] ?? 1) >= travel.roadEpoch) entries.push({ label: `Straße nach ${o.to ?? o.name} planen`, line: `straße plane ${o.to ?? o.name}` });
		}
		// a cart: its owner loads and unloads it beside it, or takes it back (server: cart.ts)
		if (o.kind === "cart") {
			if (o.location === room && o.x === at.x && o.y === at.y && o.ownerId === me && !guest) {
				const near = !!self && Math.max(Math.abs(o.x - self.x), Math.abs(o.y - self.y)) <= REACH_POINT;
				entries.push({ label: "Karren ansehen", line: "karren" });
				if (near) {
					for (const n of [...new Set(pack.filter((i) => i.name !== "Karren").map((i) => i.name))].slice(0, 6)) entries.push({ label: `${n} auf den Karren laden`, line: `karren lade ${n}` });
					entries.push({ label: "Karren entladen", line: "karren entlade" }, { label: "Karren wieder mitnehmen", line: "karren nimm" });
					// the rooms the roads reach from the cart's room, nearest first
					if (travel) {
						const near = new Map<string, string[]>();
						for (const [a, b] of travel.stops.roads) { (near.get(a) ?? near.set(a, []).get(a)!).push(b); (near.get(b) ?? near.set(b, []).get(b)!).push(a); }
						const seen = new Set([o.location]), queue = [o.location];
						for (let i = 0; i < queue.length; i++) for (const n of near.get(queue[i]!) ?? []) if (!seen.has(n)) { seen.add(n); queue.push(n); }
						for (const id of queue.slice(1, 7)) entries.push({ label: `Karren nach ${travel.rooms.find((r) => r.roomId === id)?.name ?? id} schicken`, line: `karren fahre ${travel.rooms.find((r) => r.roomId === id)?.name ?? id}` });
					}
				}
			}
			continue;
		}
		if (o.kind === "scenery" && isQuay(o) && o.location === room && covers(o, at)) { if (self && distToArea(self, o) <= BESIDE) quayEntries(o); continue; }
		// a furnishing inside a building (server: interior.ts): the hearth cooks the building's recipes, the chest is the
		// owner's chest, the bed is for sleep; each from beside it
		// the observatory's telescope (server: stars.ts sterne)
		if (o.kind === "scenery" && o.model === "sternwarte" && o.location === room && covers(o, at)) { if (self && distToArea(self, o) <= SITE_REACH) entries.push({ label: "Durch das Fernrohr schauen", line: "sterne" }); continue; }
		if (o.kind === "scenery" && o.use && o.location === room && covers(o, at)) {
			const beside = !!self && Math.max(Math.abs(o.x - self.x), Math.abs(o.y - self.y)) <= BESIDE;
			// one's own chest beside one: „Truhe ansehen“ opens it (its description would be a second line of the same name)
			if (beside && o.use === "chest" && o.ownerId === me) chestEntries(room.slice(3), o.model === "speiseschrank" ? "Speiseschrank öffnen" : undefined);
			else entries.push({ label: `${o.name} ansehen`, line: `look ${o.name}` });
			if (beside && o.use === "cook") { made(o.plan); if (o.plan === "metzgerei") slaughterEntries(); }
			if (beside && o.use === "sleep") entries.push({ label: "Schlafen", line: "schlafe" });
			if (beside && o.use === "water") entries.push({ label: "Wasser schöpfen", line: "schöpfe" });
			continue;
		}
		if (o.kind === "scenery" && o.location === room && !o.through && !o.fixed && covers(o, at) && self && Math.max(Math.max(o.x - self.x, 0, self.x - (o.x + (o.w ?? 1) - 1)), Math.max(o.y - self.y, 0, self.y - (o.y + (o.h ?? 1) - 1))) <= SITE_REACH) entries.push({ label: `${o.name} abräumen (noch ${o.left ?? 1})`, line: `räume ${o.x} ${o.y}` });
		if (o.kind === "tree" && o.location === room && o.x === at.x && o.y === at.y) {
			// a planted tree (server: trees.ts): looked at by anyone; picked, cut and felled by its owner from two cells away
			const dist = self ? Math.max(Math.abs(o.x - self.x), Math.abs(o.y - self.y)) : Infinity, mine = o.ownerId === me;
			entries.push({ label: `${o.name} von ${o.owner ?? ""} ansehen`, line: `baum ansehen ${o.x} ${o.y}` });
			if (dist <= SITE_REACH && mine && o.ripe) entries.push({ label: o.cut ? "Ruten schneiden" : "Ernten", line: `ernte baum @${o.x},${o.y}` });
			if (dist <= SITE_REACH && (mine || admin) && o.treeStage === 2) entries.push({ label: `${o.name} fällen (mit der Axt)`, line: `fälle ${o.x} ${o.y}`, confirm: `${o.name} fällen? Er gibt Scheite; ein Obstbaum und eine Eiche sind danach fort.` });
			continue;
		}
		if ((o.kind !== "site" && o.kind !== "building" && o.kind !== "ruin" && o.kind !== "bed" && o.kind !== "field") || o.location !== room || at.x < o.x || at.y < o.y || at.x >= o.x + (o.w ?? 1) || at.y >= o.y + (o.h ?? 1)) continue;
		const dist = self ? Math.max(Math.max(o.x - self.x, 0, self.x - (o.x + (o.w ?? 1) - 1)), Math.max(o.y - self.y, 0, self.y - (o.y + (o.h ?? 1) - 1))) : Infinity;
		// a site is worked on from two cells away (server: build.ts SITE_REACH), a building only from beside it
		const beside = dist <= BESIDE, nearSite = dist <= SITE_REACH;
		// several beds, fields, sites or trees may lie in reach: the command is for the one the menu was opened on, never for a
		// nearer neighbour (its cell after the line, as at the buildings below)
		const here = (line: string) => `${line} @${o.x},${o.y}`;
		if (o.kind === "bed") {
			// a bed is tended from two cells away too, by its owner and its sponsors, a community bed by everyone; planting
			// there needs an account (server: garden.ts)
			const commons = o.bedKind === "gemein";
			entries.push({ label: commons ? "Gemeinschaftsbeet ansehen" : `${o.name} von ${o.owner ?? ""} ansehen`, line: `beet ansehen ${o.x} ${o.y}` });
			careEntry(o);
			const mine = o.ownerId === me || (commons && !guest), mayTend = commons || mine || (!!self && (o.sponsorIds ?? []).includes(me));
			if (nearSite && mayTend) {
				const carried = pack.map((i) => i.name);
				if (carried.includes("Kanne Wasser")) entries.push({ label: "Gießen", line: here("gieße") });
				if (o.weedy || (o.plants ?? []).some((pl) => pl.stage === 3)) entries.push({ label: "Jäten", line: here("jäte") });
				if ((o.plants ?? []).some((pl) => pl.stage === 2)) entries.push({ label: "Ernten", line: here("ernte") });
				{ const dung = ["Superdünger", "Stallmist"].find((n) => carried.includes(n)); if (dung && !o.dunged) entries.push({ label: `Düngen (1 ${dung})`, line: here("dünge beet") }); }
				if (beside && !o.fenced) entries.push({ label: "Zaun setzen (2 Treibholz, 1 Tangseil oder 2 Bohlen)", line: here("zäune") });
				if (mine && (o.plants ?? []).length < bedCapacity({ w: o.w ?? 1, h: o.h ?? 1 })) for (const n of [...new Set(carried.filter((n) => mayPlantIn(o.bedKind, n, beds)))]) entries.push({ label: `${n} pflanzen`, line: here(`pflanze ${n}`) });
			}
			// anyone with an account waters and weeds another's bed; what grows there stays its owner's
			else if (nearSite && !guest) {
				if (pack.some((i) => i.name === "Kanne Wasser") && (o.plants ?? []).some((pl) => pl.stage < 2)) entries.push({ label: "Gießen und helfen", line: here("gieße") });
				if (o.weedy || (o.plants ?? []).some((pl) => pl.stage === 3)) entries.push({ label: "Jäten und helfen", line: here("jäte") });
			}
			// one's own bed (a community bed: who dug it) goes back to grass from beside it (server: garden.ts "beet aufgeben")
			if (beside && (o.ownerId === me || admin)) entries.push({ label: o.ownerId === me ? "Beet aufgeben (wird wieder Gras)" : "Beet auflösen (als Betreiber)", line: `beet aufgeben ja ${o.x} ${o.y}`, confirm: "Das Beet aufgeben? Was darin wächst, geht verloren, die Fläche wird wieder Gras." });
			continue;
		}
		if (o.kind === "field") {
			// a field is sown and harvested from two cells away, by its owner, or by everyone when it is open (server: field.ts)
			const mine = o.ownerId === me, may = mine || !!o.open;
			entries.push({ label: `Acker von ${o.owner ?? ""} ansehen`, line: `flur ansehen ${o.x} ${o.y}` });
			if (nearSite && may) {
				if (o.fieldStage === "brach" && mine) {
					const seeds = [...new Set(pack.filter((i) => SOWN[i.name]).map((i) => i.name))];
					// crop rotation: what would tire the soil is grey, with the reason (server: field.ts restingSoil)
					const rest = o.resting && fed && fed.now < o.resting.until ? o.resting : null;
					for (const n of seeds) entries.push({ label: `${n} säen`, line: here(`bestelle ${SOWN[n]}`), ...(rest?.seeds.includes(n) ? { off: `Zuletzt wuchs hier ${rest.group}. Der Boden braucht etwas anderes oder noch ${spanHours((rest.until - fed!.now) / (fed!.rate ?? 1))} Ruhe. Gut wären jetzt: ${rest.suits.join(", ")}.` } : {}) });
					if (!seeds.length) entries.push({ label: "Bestellen …", line: here("bestelle") });
				}
				if (o.fieldStage === "saat") entries.push({ label: "Bestellen (Saatgut, Arbeit)", line: here("bestelle") });
				if (o.fieldStage === "reif" || o.fieldStage === "spaet") entries.push({ label: GREEN.has(/\((.+)\)$/.exec(o.name)?.[1] ?? "") ? "In den Boden einarbeiten" : "Ernten", line: here("ernte flur") });
				// bone meal on a growing field, once a crop (server: field.ts dünge)
				const dung = o.fieldStage === "waechst" ? ["Superdünger", "Knochenmehl", "Stallmist"].find((n) => pack.filter((i) => i.name === n).length >= 2) : undefined;
				if (dung) entries.push({ label: `Düngen (2 ${dung})`, line: here("dünge acker") });
			}
			if (nearSite && mine) entries.push(o.open ? { label: "Acker für Fremde schließen", line: here("flur zu") } : { label: "Acker für alle öffnen", line: here("flur offen") });
			// one laid out by mistake goes back to grass, its light back to the fire (server: field.ts "flur aufgeben")
			if (nearSite && mine) entries.push({ label: "Acker aufgeben (wird wieder Gras)", line: here("flur aufgeben ja"), confirm: "Den Acker aufgeben? Was darauf wächst, geht verloren, die Fläche wird wieder Gras." });
			if (beside && may && !o.fenced) entries.push({ label: "Zaun um den Acker ziehen (6 Treibholz, 2 Tangseil oder 5 Bohlen)", line: here("zäune") });
			continue;
		}
		// what the figure carries, by name: an entry that needs something is offered only with it
		const carriedNames = new Set(pack.map((i) => i.name));
		// and while it eats (server: animals.ts füttere): a herd takes a food while it is fed less than the most ahead less one
		// animal's share (the full house's share here: the server counts the animals), a dog or cat less a whole food
		const eats = (until: number | undefined, share: number) => !fed || until === undefined || Math.max(fed.now, until) <= fed.now + fed.fedMaxWorldMs * fed.patience - share;
		const canFeed = (kind: string, until: number | undefined, share: number) => (!feed || (feed[kind] ?? []).some((n) => carriedNames.has(n))) && eats(until, share);
		// a day's feed, one entry for each kind carried (server: animals.ts füttere feeds a day and asks which kind when
		// none is named); without the lists one entry, and the server asks
		// a day's feed in real time, where it reads otherwise than a day (server: animals.ts span): it is a day of
		// the second clock, a real day where that runs in real time
		const realDay = (worldMs: number) => { if (!fed?.rate) return ""; const real = spanHours(worldMs / fed.rate); return real === spanHours(fed.feedWorldMs) || real === spanHours(worldMs) ? "" : ` (echt ${real})`; };
		/** How long a piece of a feed lasts, as the entry says it (strong feed longer than a day). */
		const fedDays = (n: string) => { const d = fed?.long?.[n] ?? 1; return d === 1 ? "einen Tag" : `${d} Tage`; };
		const feedWith = (kind: string, label: (n: string) => string, line: (n: string) => string, bare: CellEntry) =>
			feed ? (feed[kind] ?? []).filter((n) => carriedNames.has(n)).map((n) => ({ label: label(n), line: line(n) })) : [bare];
		// this one, not all in the room: the command takes its cell
		entries.push({ label: o.kind === "site" ? (o.ownerId === me ? `Deine Baustelle ${o.name}: was fehlt?` : `Baustelle ${o.name} von ${o.owner ?? ""}: was fehlt?`) : o.kind === "ruin" ? `Ruine (${o.name} von ${o.owner ?? ""})` : `${o.name} von ${o.owner ?? ""} ansehen`, line: o.kind === "building" && beside && HOUSES[o.plan ?? ""] ? `stall @${o.x},${o.y}` : `baustelle ${o.x} ${o.y}` }); // beside a coop or pen, looking at it shows its animals
		if (o.kind === "building" && beside) {
			// a first house is greeted in its first week (server: welcome.ts; it says when this is none)
			if (o.plan === "huette" && o.ownerId !== me && !guest && !(o.ownerId ?? "").startsWith("npc-") && carriedNames.has("Brot") && carriedNames.has("Salz")) entries.push({ label: "Mit Brot und Salz begrüßen", line: "begrüße" });
			// beside several buildings (two hives and a coop) a command is for this one: its cell after the line (server:
			// commands.ts execute, build.ts atCell)
			// a compost heap: anyone lays on it what rots, its owner takes what is ripe (server: compost.ts)
			if (o.plan === "komposthaufen") {
				entries.push({ label: "Kompost: was ist fertig?", line: here("kompost") });
				for (const n of [...new Set(pack.filter((i) => (compost ?? ["Grünabfall"]).includes(i.name)).map((i) => i.name))]) entries.push({ label: `${n} auf den Kompost legen`, line: here(`kompost fülle alle ${n}`) });
				if (o.ownerId === me) entries.push({ label: "Superdünger mitnehmen", line: here("kompost nimm") });
			}
			if (HOUSES[o.plan ?? ""] || o.keeper) careEntry(o);
			if (o.name === "Regentonne") entries.push({ label: "Wasser schöpfen", line: here("schöpfe") });
			// anyone grinds at a mill and bakes at a bakery (server: mill.ts, the recipes "at" a plan)
			if (o.plan === "windmuehle") {
				entries.push({ label: "Mühle: wie lange noch?", line: "mahle" });
				// what the mill grinds (the world's list; grain and bones without it)
				const ground = grinds ?? ["Weizen", "Gerste", "Hafer", "Knochen"];
				const grain = [...new Set(pack.filter((i) => ground.includes(i.name)).map((i) => i.name))];
				for (const n of grain) entries.push({ label: `${n} mahlen`, line: `mahle alle ${n}` });
			}
			// what is made at this building (the recipes "at" its plan, anyone's building); a building one goes into has its
			// hearth inside for that, but outside it stays as it was (docs/innenraeume.en.md)
			made(o.plan);
			// into one's own building or one invited into (server: interior.ts betrete); its owner sees who is invited
			if (o.interior && (o.ownerId === me || (o.guestIds ?? []).includes(me))) entries.push({ label: "Hineingehen", line: `betrete ${o.x} ${o.y}` });
			if (o.interior && o.ownerId === me) entries.push({ label: "Wer darf hinein?", line: here("einladen") });
			if (SEATS[o.plan ?? ""] && beside) entries.push({ label: SEATS[o.plan!]!.act, line: `setzen ${SEATS[o.plan!]!.words[0]}` });
			if ((SEATS[o.plan ?? ""] || o.plan === "gewaechshaus" || o.plan === "mauer" || o.plan === "bach") && beside && o.ownerId === me) entries.push({ label: "Drehen", line: `drehe ${SEATS[o.plan!]?.words[0] ?? (o.plan === "gewaechshaus" ? "gewächshaus" : o.plan)}` });
			if (o.plan === "teich" && o.ownerId === me && beside) entries.push({ label: "Zum Fischteich machen (2 Stein)", line: "fischteich" });
			// a coop, pen or hive: anyone feeds, the owner puts in, takes out and collects (server: animals.ts)
			if (HOUSES[o.plan ?? ""]) {
				// the house carries its herd while an animal is in it: nothing to feed in an empty one
				if (o.herd && canFeed(o.herd, o.fedUntil, fed ? (fed.feedWorldMs * fed.patience) / (fed.houses[o.plan ?? ""] ?? 1) : 0)) { const who = HERD_NAME[o.herd] ?? "Tiere"; entries.push(...feedWith(o.herd, (n) => `${who} ${fedDays(n)} mit ${n} füttern${fed ? realDay(fed.feedWorldMs * fed.patience * (fed.long?.[n] ?? 1)) : ""}`, (n) => here(`füttere ${n}`), { label: `${who} füttern`, line: here("füttere") })); }
				if (o.ownerId === me) {
					const yields: Record<string, string> = { huhn: "Eier", ente: "Eier", schaf: "Wolle", ziege: "Milch", rind: "Milch", schwein: "Trüffel", gans: "Daunen", biene: "Honig", lama: "Lamawolle", pferd: "Mist", esel: "Mist", truthahn: "Eier", kaninchen: "Mist" };
					// this house, not the neighbour beside it; only with something ready (todos.ts "<house>:ertrag")
					if (o.herd && (!todos || todos.some((t) => t.id === `${o.id}:ertrag`))) entries.push({ label: o.plan === "fischteich" ? `${HERD_NAME[o.herd] ?? "Fische"} angeln` : `${yields[o.herd] ?? "Ertrag"} einsammeln`, line: `einsammeln ${o.x} ${o.y}` });
					const fits = HOUSES[o.plan ?? ""]!;
					for (const n of [...new Set(pack.filter((i) => fits.includes(i.name)).map((i) => i.name))]) entries.push({ label: `${n} ${o.plan === "fischteich" ? "einsetzen" : "einstallen"}`, line: here(`einstallen ${n}`) });
					if (o.herd) entries.push({ label: o.plan === "bienenstock" ? "Ein Volk herausnehmen" : o.plan === "fischteich" ? "Einen Fisch lebend herausnehmen" : "Ein Tier herausnehmen", line: here("ausstallen") });
					// slaughtering takes a knife; bees are not slaughtered (server: animals.ts schlachte, which keeps the last pair)
					if (o.herd && !COMPANIONS.has(o.herd) && pack.some((i) => (i.name === "Schlachtmesser" || i.name === "Muschelmesser"))) entries.push({ label: "Ein Tier schlachten", line: here("schlachte") });
					if (o.plan === "huehnerstall" && !o.fenced) entries.push({ label: "Zaun mit Tür setzen (3 Treibholz, 1 Tangseil oder 3 Bohlen)", line: here("zäune") });
				}
			}
			// the butcher's shop: an animal one carries is slaughtered here, with a knife (server: animals.ts schlachte); without
			// one, or with no animal, the command says what is missing
			if (o.plan === "metzgerei") slaughterEntries();
			// a dog or cat on guard: anyone feeds it; at an own building one leaves one or takes it along (server: animals.ts)
			const keeperName: Record<string, string> = { hund: "Hund", katze: "Katze" };
			if (o.keeper && canFeed(o.keeper, o.keeperFedUntil, fed ? fed.feedWorldMs * fed.patience : 0)) { const who = keeperName[o.keeper] ?? "Tier"; entries.push(...feedWith(o.keeper, (n) => `${who} ${fedDays(n)} mit ${n} füttern${fed ? realDay(fed.feedWorldMs * fed.patience * (fed.long?.[n] ?? 1)) : ""}`, (n) => here(`füttere ${o.keeper} ${n}`), { label: `${who} füttern`, line: here(`füttere ${o.keeper}`) })); }
			if (o.keeper) entries.push({ label: "Wer wacht hier?", line: "wache" });
			if (o.ownerId === me) {
				if (o.keeper) entries.push({ label: `${keeperName[o.keeper] ?? "Tier"} mitnehmen`, line: here(`ausstallen ${o.keeper}`) });
				else for (const n of [...new Set(pack.filter((i) => KEEPERS.includes(i.name)).map((i) => i.name))]) entries.push({ label: `${n} hier wachen lassen`, line: here(`einstallen ${n}`) });
			}
			// mending takes its plan's material (server: build.ts repariere): offered only when carried, with what it costs
			const repair = plans.find((p) => p.key === o.plan)?.repair ?? [];
			const count = (n: string) => pack.filter((i) => i.name === n).length;
			if (worn(o.term, decay) && repair.every((r) => count(r.name) >= r.count)) entries.push({ label: repair.length ? `Ausbessern (${repair.map((r) => `${r.count} ${r.name}`).join(", ")})` : "Ausbessern", line: here("repariere") });
			if (o.plan === "bahnhof" && beside) {
			const island = travel?.rooms.find((r) => r.roomId === room)?.island, to = travel ? travel.rooms.filter((r) => r.island === island && r.roomId !== room && travel.stops.stations.includes(r.roomId)) : [];
			if (to.length) for (const r of to) entries.push({ label: `Mit dem Zug nach ${r.name} · ${travel!.stops.trainFare} ${travel!.stops.trainFare === 1 ? "Münze" : "Münzen"}`, line: `zug ${r.name}` });
			else entries.push({ label: "Mit dem Zug fahren: wohin?", line: "zug" });
		}
		if (o.plan === "steg" && beside) {
			quayEntries(o);
		}
		if (o.plan === "steinbruch") entries.push({ label: "Stein brechen", line: "breche" });
			if (o.plan === "kapelle") entries.push({ label: "Was man opfern kann", line: "opfere" });
			// a tavern: a portion of what somebody stands, and a round of what one carries to eat or drink (server: tavern.ts)
			if (o.plan === "schenke" && nearSite) {
				entries.push({ label: "Prost! Eine Portion nehmen", line: "prost" }, { label: "Was steht bereit?", line: "runde" });
				if (!guest) {
					const counts = new Map<string, number>();
					for (const i of pack) if (foods?.[i.name]) counts.set(i.name, (counts.get(i.name) ?? 0) + 1);
					for (const [n, k] of counts) entries.push({ label: `Runde ausgeben: ${Math.min(k, 20)}× ${n}`, line: `runde ${Math.min(k, 20)} ${n}` });
					entries.push({ label: "Rest meiner Runde mitnehmen", line: "runde zurück" });
				}
			}
			if (o.plan === "rathaus") entries.push({ label: "Laufender Antrag", line: "antrag" });
			if (o.plan === "park") entries.push({ label: "Park pflegen", line: "pflege" }, { label: "Laufendes Fest", line: "fest" });
			if (o.plan === "lehmgrube") entries.push({ label: "Lehm stechen", line: "steche" });
			if (o.plan === "salzgarten") entries.push({ label: "Salz harken", line: "harke" });
			if (o.plan === "lagerhaus") entries.push({ label: "Lager ansehen", line: "lager" });
			// only a plan with a chest of its own has one (a hut, a smokehouse); a scarecrow, a coop or a mill has none
			else if (o.ownerId === me && plans.some((p) => p.key === o.plan && p.chest)) {
				chestEntries(o.id);
			}
		}
		if (o.kind === "ruin" && o.ownerId === me) entries.push({ label: "Nachlass abholen", line: "nachlass" });
		// anyone registered clears a ruin from beside it (server: build.ts abriss)
		if (o.kind === "ruin" && beside && !guest) entries.push({ label: "Ruine abräumen", line: `abriss ruine ${o.name}` });
		// only what is there to fetch (server: mill.ts abholen): one's flour ready at this mill, or, where it fell, one's grain
		// (todos.ts gives a load the mill's corner: "<load>:mehl" ready, "<load>:mahlt" still grinding)
		if ((o.kind === "building" || o.kind === "ruin") && o.plan === "windmuehle" && nearSite) {
			const mine = (t: Todo) => t.room === o.location && t.x === o.x && t.y === o.y && (t.id.endsWith(":mehl") || (o.kind === "ruin" && t.id.endsWith(":mahlt")));
			if (!todos || todos.some(mine)) entries.push({ label: o.kind === "ruin" ? "Korn abholen" : "Mehl abholen", line: "abholen" });
		}
		if (o.kind === "site" && nearSite) {
			entries.push({ label: "Aushang ansehen", line: "aushang", ...(onOrders ? { run: onOrders } : {}) });
			entries.push({ label: "Mitarbeiten", line: here("arbeite") });
			// what one carries that it still needs
			const carried = [...new Set(pack.map((i) => i.name))];
			// "2 Tangseil, 5 Arbeit" → the names, matched whole: "Tang" is not the "Tangseil" it needs
			const needed = new Set((o.missing ?? "").split(",").map((p) => p.trim().replace(/^\d+\s+/, "")).filter(Boolean));
			for (const n of carried.filter((n) => needed.has(n) || (n === "Scheit" && needed.has("Treibholz")))) entries.push({ label: `${n} liefern`, line: here(`liefere ${n}`) });
		}
	}
	for (const o of around) {
		// a fire and an exit answer on every cell of their area (two by two at scale 2)
		if (o.location !== room || !(o.kind === "beacon" || o.kind === "exit" ? covers(o, at) : o.x === at.x && o.y === at.y) || o.kind === "zone" || o.kind === "scenery" || o.kind === "site" || o.kind === "building" || o.kind === "ruin" || o.kind === "bed" || o.kind === "field" || o.kind === "tree") continue;
		if (o.kind === "item") { entries.push({ label: `${o.name} ansehen`, line: `look ${o.name}` }); if (reach) entries.push({ label: `${o.name} aufheben`, line: `get ${o.name}` }); }
		if (o.kind === "beacon") { entries.push({ label: `${o.name} ansehen`, line: `look ${o.name}` }); if (self && distToArea(self, o) <= FEED_FIRE && fuel) entries.push({ label: "Treibholz nachlegen", line: `put ${fuel.name} in ${o.name}` }); }
		if (o.kind === "exit") entries.push({ label: `Nach ${o.to ?? o.name} gehen`, line: `go ${o.name}` });
		// a hare, deer, fox or mouse from the fog: anyone scares it off from three cells (server: wild.ts)
		if (o.kind === "animal" && o.friend) entries.push({ label: ROOTED.has(o.animal ?? "") ? `${o.name} ansehen` : `${o.name} beobachten`, line: `beobachte ${o.animal}` }, ...(o.pick && !guest ? [{ label: `${o.name} sammeln`, line: `pilz ${o.animal}` }] : []), { label: "Wer lebt hier?", line: "wiese" });
		else if (o.kind === "animal") entries.push({ label: `${o.animal === "hase" || !o.animal ? `${o.name}n` : o.name} verscheuchen`, line: `scheuche ${o.animal ?? "hase"}` });
	}
	// sand on the beach with a spade, where the figure stands (server: fishing.ts schaufle; elsewhere it walks there first)
	if (beachAt?.(at.x, at.y) && self && pack.some((o) => o.name === "Spaten")) {
		if (self.x === at.x && self.y === at.y) entries.push({ label: "Sand schaufeln", line: "schaufle" });
		else if (beachAt(self.x, self.y)) entries.push({ label: "Sand schaufeln (wo du stehst)", line: "schaufle" });
	}
	if (!(self && self.x === at.x && self.y === at.y)) entries.push({ label: "Hierhin gehen", line: `move ${at.x} ${at.y}` });
	// a cell nothing covers: build here (the plan's top left corner; the server says why not when it does not fit)
	const covered = around.some((o) => o.location === room && o.kind !== "item" && at.x >= o.x && at.y >= o.y && at.x < o.x + (o.w ?? 1) && at.y < o.y + (o.h ?? 1));
	if (!guest && plans.length && !covered) entries.push({ label: "Bauen …", line: "#bau", run: onPlans });
	if (!guest && !covered && pack.some((o) => o.name === "Spaten")) { entries.push({ label: "Beet umgraben", line: `umgraben ${at.x} ${at.y}` }); entries.push({ label: "Zierbeet umgraben (nur Blumen, sie kreuzen sich)", line: `umgraben zier ${at.x} ${at.y}` }); entries.push({ label: plotLabel("gemuese"), line: `umgraben gemüsegarten ${at.x} ${at.y}` }, { label: plotLabel("bauern"), line: `umgraben bauerngarten ${at.x} ${at.y}` }); entries.push({ label: commonsLabel(), line: `umgraben gemeinschaft ${at.x} ${at.y}` }); entries.push({ label: fieldLabel(), line: self && self.x === at.x && self.y === at.y ? "flur anlegen" : `flur anlegen ${at.x} ${at.y}` }); }
	// a tree's seed on a free cell, with a spade (server: trees.ts plantTree; the light and the cell the server checks)
	if (!guest && !covered && pack.some((o) => o.name === "Spaten")) for (const n of [...new Set(pack.filter((o) => TREE_SEEDS.includes(o.name)).map((o) => o.name))]) entries.push({ label: `${n} hier pflanzen (ein Baum)`, line: `pflanze ${n.toLowerCase()} ${at.x} ${at.y}` });
	// on the own figure: what works without anything more
	if (self && self.x === at.x && self.y === at.y) {
		entries.push({ label: "Umsehen", line: "look" }, { label: "Was trage ich?", line: "inventory" }, { label: "Wer spielt?", line: "who" }, { label: "Uhrzeit", line: "time" }, { label: "Mein Ruf", line: "reputation" });
		if (plans.length) entries.push({ label: "Baupläne", line: "bau" });
		if (hunt && !guest) entries.push({ label: "Nach einem Inselschatz suchen", line: "suche" });
		if (wild !== false) entries.push({ label: "Samen sammeln", line: "sammle samen" });
	}
	return entries;
}

/** What a tap on `at` opens: the cell when something stands or lies there, or the own figure; null for free ground and exits,
 *  which are walked to. Only that cell counts: the cells beside a fire or a site must stay reachable. */
export function tapTarget(at: { x: number; y: number }, chars: Map<string, CharView>, objs: Map<string, ObjView>, room: string, me: string): { x: number; y: number } | null {
	const here = [...chars.values()].some((f) => f.x === at.x && f.y === at.y) || [...objs.values()].some((o) => o.location === room && !o.through && (AREA.has(o.kind) || o.kind === "beacon" ? covers(o, at) : o.kind !== "exit" && o.x === at.x && o.y === at.y));
	if ([...objs.values()].some((o) => o.kind === "exit" && o.location === room && covers(o, at))) return null;
	return here ? at : null;
}

/** The help article (with its section) for a kind of thing; a building has its plan's article first (HELP_OF_PLAN). */
export const HELP_OF_KIND: Record<string, string> = { site: "help.game.build#stake", building: "help.game.build", ruin: "help.game.build#decay", bed: "help.game.garden#bed", tree: "help.game.garden#trees", field: "help.game.fields#fields", beacon: "help.game.fire#beacon", animal: "help.game.wild#hares", exit: "help.game.controls#map", liner: "help.game.village#travel", cart: "help.game.village#travel" };
export const HELP_OF_PLAN: Record<string, string> = { teich: "help.game.nature#meadow", fischteich: "help.game.animals#fish", komposthaufen: "help.game.garden#compost", windmuehle: "help.game.fields#mill", backhaus: "help.game.fields#mill", gehege: "help.game.animals#house", huehnerstall: "help.game.animals#house", bienenstock: "help.game.animals#bees", rathaus: "help.game.village#townhall", steg: "help.game.fishing", strasse: "help.game.village#travel", kaufhaus: "help.game.village#store", kontor: "help.game.village#store", lagerhaus: "help.game.village#store", bahnhof: "help.game.village#travel", werft: "help.game.village#travel", park: "help.game.village#ranks", gewaechshaus: "help.game.garden#greenhouse" };

/** Who lives in a coop, pen or hive, for whoever taps it and wonders what they see. */
const LIVES: Record<string, string> = { huhn: "Hier leben Hühner.", ente: "Hier leben Enten.", gans: "Hier leben Gänse.", schaf: "Hier leben Schafe.", ziege: "Hier leben Ziegen.", schwein: "Hier leben Schweine.", rind: "Hier leben Kühe.", lama: "Hier leben Lamas. Sie halten den Fuchs fern.", pferd: "Hier leben Pferde.", esel: "Hier leben Esel.", truthahn: "Hier leben Truthähne.", kaninchen: "Hier leben Kaninchen.", biene: "Hier leben Bienen.", karpfen: "Hier leben Karpfen.", forelle: "Hier leben Forellen." };

/** How long the animals of a house, and its dog or cat, are still fed, for the sheet's head: seen without walking there. */
export function fedNotes(at: { x: number; y: number }, objs: Map<string, ObjView>, room: string, fed: CellInput["fed"]): string[] {
	const o = fed && [...objs.values()].find((x) => x.location === room && x.kind === "building" && covers(x, at));
	if (!o || !fed) return [];
	const line = (until: number | undefined) => (until === undefined ? null : until <= fed.now ? "hungrig" : `noch satt für ${spanHours((until - fed.now) / fed.patience)}`);
	const herd = o.herd ? line(o.fedUntil) : null, keeper = o.keeper ? line(o.keeperFedUntil) : null, who: Record<string, string> = { hund: "Der Hund", katze: "Die Katze" };
	return [...(herd ? [`Die Tiere sind ${herd}.`] : []), ...(keeper ? [`${who[o.keeper!] ?? "Das Tier"} ist ${keeper}.`] : [])];
}

/** A name for the sheet's head and the help article about what stands on a cell (help/articles.ts). */
export function cellAbout(at: { x: number; y: number }, chars: Map<string, CharView>, objs: Map<string, ObjView>, room: string, latin?: Record<string, string>): { title?: string; article?: string; desc?: string; lives?: string; latin?: string } {
	// an animal of the meadow first, also over a bed that was laid out under it: it is what was tapped
	const guest = [...objs.values()].find((o) => o.friend && o.location === room && o.x === at.x && o.y === at.y);
	const area = guest ? undefined : [...objs.values()].find((o) => o.location === room && AREA.has(o.kind) && !o.through && covers(o, at));
	// a piece of scenery says itself what it is; the rest has its article
	if (area?.kind === "scenery") return { title: area.name, ...(area.desc ? { desc: area.desc } : {}) };
	if (area) return { ...(area.herd && LIVES[area.herd] ? { lives: LIVES[area.herd] } : area.plan === "teich" ? { lives: "Hier fühlen sich Frösche und Libellen wohl. Fische brauchen einen Fischteich." } : {}), title: area.owner ? `${area.name} von ${area.owner}` : area.name, article: (area.plan && HELP_OF_PLAN[area.plan]) || HELP_OF_KIND[area.kind] };
	const figure = [...chars.values()].find((c) => c.x === at.x && c.y === at.y);
	if (figure && !guest) return { title: figure.name };
	const o = guest ?? [...objs.values()].find((o) => o.location === room && (o.kind === "beacon" || o.kind === "exit" ? covers(o, at) : o.x === at.x && o.y === at.y));
	// an animal says its scientific name too, and one that only wants to be watched says so
	const wise = o?.kind === "animal" ? latin?.[o.animal ?? "hase"] : undefined;
	return o ? { title: o.name, article: o.friend ? "help.game.nature#meadow" : HELP_OF_KIND[o.kind], ...(wise ? { latin: wise } : {}), ...(o.friend ? { lives: o.hint ?? "Lebt hier in Freiheit: nur beobachten, nicht fangen." } : {}) } : {};
}
