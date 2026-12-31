// Leuchtfeuer, the first world on spaces-mmo (docs/spielidee.en.md): an archipelago in the fog. Eight islands of 37 rooms:
// the Graue Insel where every character starts (the grey bay and the cliff path are drawn by hand, the other rooms by
// the seeded generator in islands.ts), Möwenfels in the north, the trading town Kupferhafen in the east, Tangriff with
// its wrecks and pearls in the south, and Nebelholm in the west, where nobody keeps the fire; beyond them the Schären,
// Rauchholm and Krabbensand, each with a bay where newcomers can start. Ferries join the islands;
// every island has a beacon, three have a market and an order board, and its people gather, keep fires, craft and
// trade (server/npc/economy.ts). Graphics: assets/CREDITS.md; items are drawn as glyphs until licensed item graphics
// exist.
import type { ExitDef, NpcDef, RoomDef, WorldDef } from "../../server/engine/world.ts";
import { SCENERY, SCENERY_ABOUT } from "./scenery.ts";
import { ARRIVE, DOOR, land, OPPOSITE, plants, scatter, spot, type Cell, type Flora, type LandSpec, type Side } from "./islands.ts";

const ITEM_LOCKS = "get:all();drop:all();give:not guest()";

// `flora`: what grows on the island's grass (a place may say otherwise): no tree on the windy Möwenfels or on the reef
// ("Auf dem Riff wächst kein Baum"), birches and bushes on Nebelholm
const ISLANDS: Record<string, { name: string; ferry: string; aliases: string[]; flora: Flora }> = {
	grau: { name: "Graue Insel", ferry: "graue-insel", aliases: ["grau", "graueinsel", "heim"], flora: { flowers: 1, bushes: 1, trees: 0.6 } },
	moewe: { name: "Möwenfels", ferry: "möwenfels", aliases: ["moewenfels", "möwen", "moewen"], flora: { flowers: 0.6, bushes: 0.5, trees: 0 } },
	kupfer: { name: "Kupferhafen", ferry: "kupferhafen", aliases: ["kupfer", "hafen"], flora: { flowers: 0.5, bushes: 0.4, trees: 0.3 } },
	tang: { name: "Tangriff", ferry: "tangriff", aliases: ["riff", "tang"], flora: { flowers: 0.4, bushes: 0.3, trees: 0 } },
	nebel: { name: "Nebelholm", ferry: "nebelholm", aliases: ["holm", "nebel"], flora: { flowers: 0.3, bushes: 1, trees: 2 } },
	schaer: { name: "Schären", ferry: "schären", aliases: ["schaeren", "schaer", "robben"], flora: { flowers: 0.5, bushes: 0.3, trees: 0 } },
	rauch: { name: "Rauchholm", ferry: "rauchholm", aliases: ["rauch", "koehler", "köhler"], flora: { flowers: 0.3, bushes: 0.8, trees: 1.5 } },
	vogel: { name: "Vogelinsel", ferry: "vogelinsel", aliases: ["voegel", "vögel", "vogel"], flora: { flowers: 0.8, bushes: 0.8, trees: 0.4 } },
	krabbe: { name: "Krabbensand", ferry: "krabbensand", aliases: ["krabben", "krabbe", "watt"], flora: { flowers: 0.8, bushes: 0.4, trees: 0.2 } },
};

type Place = { roomId: string; name: string; island: keyof typeof ISLANDS; at: [number, number]; desc: string; sea?: Side[]; beach?: number; soil?: LandSpec["soil"]; plaza?: LandSpec["plaza"]; ground?: string[]; spawn?: Cell; flora?: Flora; /** the part of the common goal it is */ goal?: string };

const PLACES: Place[] = [
	// Graue Insel
	{
		roomId: "graue-bucht", name: "Graue Bucht", island: "grau", at: [1, 1],
		desc: "Ein flacher Strand aus hellem Sand, dahinter grüne Wiesen. Auf dem Kopfsteinplatz in der Mitte steht das Leuchtfeuer.",
		spawn: { x: 10, y: 8 },
		ground: [
			"~~~~~~~~~~~~~~~~~~~~~~~~",
			"~~~~~~~~~~~~~~~~~~~~~~~~",
			"~~~~~~~~~~~~~~~~~~~~~~~~",
			"~~~~~~~~~...~~~~~~~~~~~~",
			"~~~~~.........~~~~~~~~~~",
			"~~~..............~~~~~~~",
			"~~.................~~~~~",
			"~.......................",
			"........................",
			"........::::............",
			",,,.....:..:....,,,,,,,,",
			",,,,,,..:..:..,,,,,,,,,,",
			",,,,,,,,::::,,,,,,,,,,,,",
			",,,,,,,,,,,,,,,,,,,,,,,,",
			",,,,,,,,,,,,,,,,,,,,,,,,",
			",,,,,,,,,,,,,,,,,,,,,,,,",
		],
	},
	{
		roomId: "klippenpfad", name: "Klippenpfad", island: "grau", at: [2, 1],
		desc: "Ein gepflasterter Pfad zieht sich über das Gras an den Klippen entlang. Im Norden rauscht die See, irgendwo im Nebel schreit eine Möwe.",
		spawn: { x: 2, y: 8 },
		ground: [
			"~~~~~~~~~~~~~~~~~~~~~~~~",
			"~~~~~~~~~~~~~~~~~~~~~~~~",
			"~~~~~~~~~~~~~~~~~~~~~~~~",
			"~~~~~~~~~~~~~~~~~~~~~~~~",
			"~~~~~~~~~~...~~~~~~~~~~~",
			"~~~~~~~~.......~~~~~~~~~",
			"~~~~~,,,,,,,,,,,,~~~~~~~",
			",,,,,,,,,,,,,,,,,,,,,,,,",
			"::::::::::::::::::::,,,,",
			",,,,,,,,,,,,,,,,,,::,,,,",
			",,,,,,,,,,,,,,,,,,::,,,,",
			",,,,,,,,,,,,,,,,,,::,,,,",
			",,,,,,,,,,,,,,,,,,::,,,,",
			",,,,,,,,,,,,,,,,,,,,,,,,",
			",,,,,,,,,,,,,,,,,,,,,,,,",
			",,,,,,,,,,,,,,,,,,,,,,,,",
		],
	},
	{ roomId: "fischerdorf", name: "Fischerdorf", island: "grau", at: [0, 1], sea: ["n", "w"], plaza: { x: 15, y: 11, r: 2 }, desc: "Ein paar schiefe Hütten, Netze auf Gestellen, der Geruch von Teer und Salz. Ein Steg führt nach Westen hinüber nach Nebelholm." },
	{ roomId: "torfmoor", name: "Torfmoor", island: "grau", at: [0, 2], sea: ["w", "s"], beach: 1, flora: { flowers: 0.4, bushes: 0.6, trees: 0.3 }, desc: "Weicher, federnder Boden, braune Tümpel, Wollgras. Am Ufer liegt Tang in dicken Wülsten." },
	{ roomId: "duenen", name: "Dünen", island: "grau", at: [1, 2], soil: ".", flora: { flowers: 0.3, bushes: 0.3, trees: 0 }, desc: "Sandhügel mit Strandhafer, der im Wind flüstert. Von hier sieht man bei klarem Wetter alle Wege der Insel." },
	{ roomId: "salzwiesen", name: "Salzwiesen", island: "grau", at: [2, 2], sea: ["e", "s"], flora: { flowers: 1.3, bushes: 0.4, trees: 0 }, desc: "Flache Wiesen, die die Springflut überschwemmt. Zwischen den Prielen bleibt allerlei hängen." },
	{ roomId: "klippenkopf", name: "Klippenkopf", island: "grau", at: [3, 1], sea: ["n", "e", "s"], desc: "Das Ende der Klippen. Zwei Stege hängen über der Brandung: nach Norden zum Möwenfels, nach Osten nach Kupferhafen." },
	{ roomId: "anleger", name: "Anleger", island: "grau", at: [1, 3], sea: ["w", "e", "s"], plaza: { x: 7, y: 5, r: 2 }, desc: "Der alte Anleger der Insel, Pfähle voller Muscheln. Von hier setzt der Kahn nach Süden zum Tangriff über; ein Feuerkorb soll den Booten leuchten." },
	// Möwenfels
	{ roomId: "moewenfels-strand", name: "Möwenstrand", island: "moewe", at: [3, -1], sea: ["w", "s"], desc: "Ein Strand unter Felsen voller Möwen. Ihr Geschrei übertönt fast die Brandung." },
	{ roomId: "vogelklippen", name: "Vogelklippen", island: "moewe", at: [4, -1], sea: ["e", "s"], desc: "Steile Klippen über der Brandung. In den Spalten liegen Muscheln, die die Möwen fallen ließen." },
	{ roomId: "moewennest", name: "Möwennest", island: "moewe", at: [3, -2], sea: ["n", "w"], desc: "Eine windige Hochfläche mit niedrigen Steinmauern. Eier, Federn, und ein Blick über das ganze Meer." },
	{ roomId: "alte-warte", name: "Alte Warte", island: "moewe", at: [4, -2], sea: ["n", "e"], plaza: { x: 7, y: 10, r: 2 }, desc: "Der Stumpf eines alten Leuchtturms. Sein Feuer ist das nördlichste des Archipels; brennt es, sehen es die Schiffe von weit her." },
	// Kupferhafen
	{ roomId: "kupferhafen-kai", name: "Kai von Kupferhafen", island: "kupfer", at: [5, 1], sea: ["w", "n", "s"], beach: 1, desc: "Ein gemauerter Kai mit Pollern und Kränen. Fässer, Kisten, Rufe. Ein Steg führt nach Westen zum Klippenkopf." },
	{ roomId: "kupferhafen-markt", name: "Markt von Kupferhafen", island: "kupfer", at: [6, 1], plaza: { x: 12, y: 8, r: 5 }, desc: "Ein großer Pflasterplatz mit Ständen unter Segeltuch. Hier wird alles gehandelt, was das Meer hergibt; das Marktbrett ist das größte im Archipel." },
	{ roomId: "werft", name: "Werft", island: "kupfer", at: [6, 0], sea: ["n", "w", "e"], desc: "Ein halbfertiger Rumpf auf Böcken, Späne, der Geruch von Pech. Die Werft braucht Seile und Netze, immer." },
	{ roomId: "speicher", name: "Speicher", island: "kupfer", at: [7, 1], sea: ["n", "e", "s"], desc: "Lagerhäuser mit Ladeluken, die ins Wasser gehen. Hier warten Waren auf ein Schiff, das vielleicht nie kommt." },
	{ roomId: "hafenviertel", name: "Hafenviertel", island: "kupfer", at: [6, 2], sea: ["w", "e", "s"], desc: "Enge Gassen, Schenken, Wäsche zwischen den Häusern. Ein Steg im Süden führt zum Kahn nach Tangriff." },
	// Tangriff
	{ roomId: "tang-strand", name: "Tangstrand", island: "tang", at: [1, 5], sea: ["n", "w"], beach: 3, desc: "Ein Strand, an dem der Tang knietief liegt. Ein Steg im Norden: der Kahn zum Anleger der Grauen Insel." },
	{ roomId: "riffdorf", name: "Riffdorf", island: "tang", at: [2, 5], sea: ["n", "e"], plaza: { x: 8, y: 11, r: 3 }, desc: "Pfahlhäuser über dem Riff, ein Platz mit Marktbrett und Feuer. Ein Steg im Osten: der Kahn nach Kupferhafen." },
	{ roomId: "wrackbucht", name: "Wrackbucht", island: "tang", at: [1, 6], sea: ["w", "s"], beach: 3, desc: "Das Gerippe eines Schiffs ragt aus dem Sand. Nach jedem Sturm liegt neues Strandgut zwischen den Spanten, manchmal Bernstein." },
	{ roomId: "perlengrund", name: "Perlengrund", island: "tang", at: [2, 6], sea: ["e", "s"], beach: 3, desc: "Flaches, klares Wasser über weißem Sand. Wer Glück hat, findet hier eine Perle in einer Muschel." },
	// Nebelholm
	{ roomId: "nebelholm-ufer", name: "Ufer von Nebelholm", island: "nebel", at: [-2, 1], sea: ["n", "e"], desc: "Ein stiller Strand am flachen Wasser. Ein morscher Steg im Osten führt zurück zum Fischerdorf." },
	{ roomId: "moorwald", name: "Moorwald", island: "nebel", at: [-3, 1], sea: ["n", "w"], flora: { flowers: 0.2, bushes: 1, trees: 3 }, desc: "Krumme Birken im Moor, Flechten wie Bärte. Man hört Schritte, wo keine sind." },
	{ roomId: "steinkreis", name: "Steinkreis", island: "nebel", at: [-2, 2], sea: ["e", "s"], plaza: { x: 8, y: 5, r: 2 }, desc: "Ein Kreis aus hohen Steinen um eine alte Feuerstelle. Niemand hütet sie; wer sie entzündet, vertreibt den Nebel von ganz Nebelholm." },
	{ roomId: "verlorener-hain", name: "Verlorener Hain", island: "nebel", at: [-3, 2], sea: ["w", "s"], flora: { flowers: 0.6, bushes: 1, trees: 3 }, desc: "Ein Hain, der auf keiner Karte steht. Zwischen den Wurzeln liegt, was andere verloren haben." },
	// Schären (north-east, beyond the Alte Warte): every new island group has a bay where newcomers can start, with its
	// own fire, keeper, market and board
	{ roomId: "schaerenhafen", name: "Schärenhafen", island: "schaer", at: [6, -2], sea: ["w", "s"], plaza: { x: 9, y: 9, r: 2 }, desc: "Ein kleiner Hafen zwischen glatt geschliffenen Felsen. Ein Feuerring auf dem Platz, ein Marktbrett, und im Westen ein Steg zur Alten Warte." },
	{ roomId: "robbenbank", name: "Robbenbank", island: "schaer", at: [7, -2], sea: ["e", "s"], beach: 3, desc: "Eine flache Sandbank, auf der Robben dösen. Sie schauen jedem nach, der vorbeigeht." },
	{ roomId: "leuchtklippe", name: "Leuchtklippe", island: "schaer", at: [6, -3], sea: ["n", "w"], desc: "Ein kahler Fels hoch über dem Wasser. Von hier blickt man hinüber nach Möwenfels." },
	{ roomId: "seehundstrand", name: "Seehundstrand", island: "schaer", at: [7, -3], sea: ["n", "e"], beach: 3, desc: "Ein Strand voller Muscheln. Was die Robben übrig lassen, holt die Flut." },
	// Rauchholm (east, beyond the Speicher of Kupferhafen)
	{ roomId: "rauchhafen", name: "Rauchhafen", island: "rauch", at: [9, 1], sea: ["n", "w"], plaza: { x: 9, y: 9, r: 2 }, desc: "Ein rußiger Hafen. Köhler bringen hier ihr Holz zum Markt; ein Steg im Westen führt nach Kupferhafen." },
	{ roomId: "koehlerwald", name: "Köhlerwald", island: "rauch", at: [10, 1], sea: ["n", "e"], flora: { flowers: 0.2, bushes: 1, trees: 3 }, desc: "Dichter Wald mit Meilern, die schwelen. Hier ist Holz nicht knapp." },
	{ roomId: "schwarzer-strand", name: "Schwarzer Strand", island: "rauch", at: [9, 2], sea: ["w", "s"], beach: 3, desc: "Warmer Sand unter den Füßen. Zwischen den Steinen glänzt manchmal Bernstein." },
	{ roomId: "kraterhang", name: "Kraterhang", island: "rauch", at: [10, 2], sea: ["e", "s"], desc: "Ein alter Krater, mit Heidekraut bewachsen. Aus Spalten steigt warme Luft." },
	// Krabbensand (south, beyond the Perlengrund of Tangriff)
	{ roomId: "krabbenbucht", name: "Krabbenbucht", island: "krabbe", at: [2, 8], sea: ["n", "e"], plaza: { x: 9, y: 9, r: 2 }, desc: "Eine Bucht mit Pfahlhütten und Krabbenkörben. Auf dem Platz ein Feuerring und ein Marktbrett; im Norden der Kahn zum Perlengrund." },
	{ roomId: "salzgarten", name: "Salzgarten", island: "krabbe", at: [1, 8], sea: ["n", "w"], soil: ".", flora: { flowers: 1, bushes: 0.3, trees: 0 }, desc: "Flache Becken, in denen das Meerwasser verdunstet. Weiße Krusten, rosa Strandnelken." },
	{ roomId: "watt", name: "Watt", island: "krabbe", at: [1, 9], sea: ["w", "s"], beach: 4, desc: "Bei Ebbe ein weites, glänzendes Watt. Es knistert, wenn die Krabben graben." },
	{ roomId: "muschelbank", name: "Muschelbank", island: "krabbe", at: [2, 9], sea: ["e", "s"], beach: 3, desc: "Eine Bank aus Miesmuscheln, schwarz und blau. Manchmal steckt eine Perle darin." },
	// Vogelinsel (west of the Möwennest): in the fog until everybody freed it together, part by part (goal; docs/vogelinsel-plan-2026-12-31.en.md)
	{ roomId: "kiesstrand", name: "Kiesstrand", island: "vogel", at: [1, -2], sea: ["n", "e", "s"], beach: 4, goal: "kiesstrand", desc: "Runde Kiesel, so weit man sieht, und überall Vogelstimmen. Zwischen den Steinen liegen Eier, die man erst auf den zweiten Blick erkennt." },
];

/** Ferries (a pier on each side): [room, side of its pier, room, side of its pier]. */
const FERRIES: Array<[string, Side, string, Side]> = [
	["klippenkopf", "n", "moewenfels-strand", "s"],
	["klippenkopf", "e", "kupferhafen-kai", "w"],
	["anleger", "s", "tang-strand", "n"],
	["fischerdorf", "w", "nebelholm-ufer", "e"],
	["hafenviertel", "s", "riffdorf", "e"],
	["alte-warte", "e", "schaerenhafen", "w"],
	["speicher", "e", "rauchhafen", "w"],
	["perlengrund", "s", "krabbenbucht", "n"],
	["moewennest", "w", "kiesstrand", "e"],
];

const STEP: Record<Side, [number, number]> = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] };
const WAY: Record<Side, { name: string; aliases: string[] }> = {
	n: { name: "nord", aliases: ["n", "norden", "north"] },
	e: { name: "ost", aliases: ["o", "osten", "east", "e"] },
	s: { name: "süd", aliases: ["s", "sued", "süden", "sueden", "south"] },
	w: { name: "west", aliases: ["w", "westen"] },
};
const byId = new Map(PLACES.map((p) => [p.roomId, p]));
/** The neighbour on the same island one step to `side` on the overview. */
const neighbour = (p: Place, side: Side) => PLACES.find((q) => q.island === p.island && q.at[0] === p.at[0] + STEP[side][0] && q.at[1] === p.at[1] + STEP[side][1]);
const ferriesOf = (roomId: string) => FERRIES.flatMap(([a, sa, b, sb]) => (a === roomId ? [{ side: sa, to: b, toSide: sb }] : b === roomId ? [{ side: sb, to: a, toSide: sa }] : []));

const ROOMS: RoomDef[] = PLACES.map((p) => {
	const doors = [...(["n", "e", "s", "w"] as Side[]).filter((s) => neighbour(p, s)), ...ferriesOf(p.roomId).map((f) => f.side)];
	const ground = p.ground ?? land({ seed: p.roomId, sea: p.sea ?? [], doors, ...(p.beach !== undefined ? { beach: p.beach } : {}), ...(p.soil ? { soil: p.soil } : {}), ...(p.plaza ? { plaza: p.plaza } : {}) });
	return { roomId: p.roomId, name: p.name, desc: p.desc, ground, spawn: p.spawn ?? spot(ground, { x: 12, y: 8 }, ".,:"), map: { x: p.at[0], y: p.at[1] }, island: ISLANDS[p.island]!.name, ...(p.goal ? { goal: p.goal } : {}) };
});
const ground = (roomId: string) => ROOMS.find((r) => r.roomId === roomId)!.ground;
/** A free cell of grass or sand near (x, y) in a room: for NPCs and things. */
const near = (roomId: string, x: number, y: number) => spot(ground(roomId), { x, y });

const EXITS: ExitDef[] = [
	// the first two ways, as they always were
	{ exitId: "bucht-ost", name: "ost", aliases: ["o", "osten", "east", "e", "klippenpfad"], desc: "Der Strand wird zum Pfad, der auf die Klippen führt.", room: "graue-bucht", destination: "klippenpfad", x: 23, y: 8, arrive: { x: 1, y: 8 }, fogMax: 2 },
	{ exitId: "pfad-west", name: "west", aliases: ["w", "westen", "bucht"], desc: "Hinunter zur Grauen Bucht.", room: "klippenpfad", destination: "graue-bucht", x: 0, y: 8, arrive: { x: 22, y: 8 }, fogMax: 2 },
	...PLACES.flatMap((p) => (["n", "e", "s", "w"] as Side[]).flatMap((side): ExitDef[] => {
		const q = neighbour(p, side);
		if (!q || (p.roomId === "graue-bucht" && side === "e") || (p.roomId === "klippenpfad" && side === "w")) return [];
		return [{ exitId: `${p.roomId}-${WAY[side].name}`, name: WAY[side].name, aliases: [...WAY[side].aliases, q.roomId], desc: `Nach ${q.name}.`, room: p.roomId, destination: q.roomId, ...DOOR[side], arrive: ARRIVE[OPPOSITE[side]], fogMax: 2 }];
	})),
	...PLACES.flatMap((p) => {
		const fs = ferriesOf(p.roomId);
		return fs.map((f): ExitDef => {
			const isl = ISLANDS[byId.get(f.to)!.island]!;
			return { exitId: `${p.roomId}-faehre-${f.to}`, name: isl.ferry, aliases: [...isl.aliases, f.to, ...(fs.length === 1 ? ["fähre", "faehre", "ferry", "kahn"] : [])], desc: `Ein Kahn setzt über nach ${isl.name} (${byId.get(f.to)!.name}).`, room: p.roomId, destination: f.to, ...DOOR[f.side], arrive: ARRIVE[f.toSide], fogMax: 2 };
		});
	}),
];

const FIRE_ALIASES = ["feuer", "fire", "beacon", "leuchtfeuer", "feuerkorb"];
const plazaOf = (roomId: string) => byId.get(roomId)!.plaza!;

const NPCS: NpcDef[] = [
	{
		npcId: "ines", name: "Ines", skin: 4, room: "graue-bucht", x: 10, y: 9, script: "waerter", beacon: "feuer-bucht",
		plan: { presentFromHour: 6, presentUntilHour: 22 }, // she goes home for the night (docs/weltzeit.en.md)
		model: {
			persona: "Ines hütet seit Jahren das Leuchtfeuer der Grauen Bucht. Sie ist ruhig, praktisch und ein wenig spöttisch, kennt jede Boje und jeden Stammgast und sorgt sich um das Licht. Sie bittet um Treibholz, wenn das Feuer schwach wird, und erklärt Neuen kurz, wie man es nährt. Sie weiß, dass man in Kupferhafen am besten handelt und dass auf Nebelholm niemand das Feuer hütet. Das Feuer brennt mit Treibholz (zehn Minuten je Stück), Holzbündeln (vierzig Minuten; Jorin im Fischerdorf macht sie aus drei Treibholz) oder Tran (eine Stunde; Marta verkauft ihn auf dem Markt von Kupferhafen, und manchmal spült ein Sturm ein Fass an). Kohle oder Torf gibt es im Archipel nicht, und das sagt sie auch so, statt etwas zu erfinden.",
			wake: ["fire.low", "fire.out", "spoken", "person.enters", "offer"], budgetDay: 40,
			dozing: ["Ines flickt ein Netz.", "Ines schaut in die Glut.", "Ines summt ein altes Lied."],
		},
	},
	{ npcId: "bo", name: "Bo", skin: 0, room: "graue-bucht", x: 20, y: 8, script: "faehrmann", route: ["graue-bucht", "klippenpfad"] },
	// Ines is a model role (she feeds nothing without the model, and goes home at night): Hinnerk keeps the bay's fire,
	// so the bay where people start does not lie in the fog when nobody plays (docs/lasttest-2026-10-28.en.md)
	{ npcId: "hinnerk", name: "Hinnerk", skin: 2, room: "graue-bucht", x: 7, y: 12, script: "huter", beacon: "feuer-bucht", home: ["graue-bucht", "klippenpfad"],
		prices: { treibholz: [2, 0], holzbuendel: [5, 0], tran: [6, 0] }, carry: [{ proto: "treibholz", count: 2 }, { proto: "muenze", count: 4 }],
		lines: ["Hier fangen alle an. Also muss hier Licht sein.", "Ein Scheit für das Feuer, eine Münze für dich."] },
	{
		npcId: "fremder", name: "Fremder", skin: 3, room: "klippenpfad", x: 14, y: 10, script: "wanderer",
		model: { persona: "Ein Fremder, der sich im dichten Nebel verlaufen hat. Er ist müde, misstrauisch und will nur wissen, wo das nächste Licht brennt. Er erzählt bruchstückhaft von einer Insel, die im Nebel verschwunden ist.", wake: ["fog.dense", "spoken"], budgetDay: 20, dozing: ["Der Fremde starrt in den Nebel."] },
		wanderer: { event: "fog.dense", cooldownMs: 30 * 60_000, stayMs: 10 * 60_000 },
	},
	// Graue Insel
	{ npcId: "hanne", name: "Hanne", skin: 1, room: "salzwiesen", ...near("salzwiesen", 8, 6), script: "sammler", home: ["salzwiesen", "anleger", "torfmoor"], market: "graue-bucht",
		prices: { treibholz: [0, 2], muschel: [0, 2], tang: [0, 1] },
		lines: ["Die Springflut bringt mehr als die Ebbe nimmt.", "Wer früh am Strand ist, findet das beste Holz.", "In Kupferhafen zahlen sie mehr, aber der Weg ist weit."] },
	{ npcId: "jorin", name: "Jorin", skin: 2, room: "fischerdorf", ...near("fischerdorf", 15, 8), script: "handwerker", home: ["fischerdorf"], market: "graue-bucht", crafts: ["holzbuendel", "muschelmesser", "tangseil"],
		prices: { treibholz: [1, 0], muschel: [1, 0], tang: [1, 0], holzbuendel: [0, 5], muschelmesser: [0, 5], tangseil: [0, 3] }, carry: [{ proto: "muschelmesser", count: 1 }, { proto: "muenze", count: 8 }],
		lines: ["Ein gutes Bündel brennt die halbe Nacht.", "Bring mir Holz, ich zahle in Münzen.", "Ohne scharfes Messer kein Bündel."] },
	{ npcId: "kalle", name: "Kalle", skin: 0, room: "graue-bucht", x: 4, y: 12, script: "haendler", route: ["graue-bucht", "kupferhafen-markt"],
		prices: { trueffel: [7, 0], treibholz: [2, 3], muschel: [1, 3], holzbuendel: [4, 6], tangseil: [3, 5], perle: [4, 7], bernstein: [3, 6], netz: [8, 11], ruehrei: [5, 0], pfannkuchen: [5, 0], muschelmesser: [5, 0], spaten: [6, 0], spindel: [3, 0], mausefalle: [8, 0], honigbrot: [3, 0], kraeutertee: [2, 0], tomatensuppe: [2, 0], erbsensuppe: [2, 0], bohneneintopf: [2, 0], sanddornsaft: [2, 0], kornelkonfituere: [3, 0], kohlsuppe: [2, 0], kohlroulade: [4, 0], sauerkraut: [3, 0] }, carry: [{ proto: "muenze", count: 12 }],
		lines: ["Kaufen, wo es reichlich ist, verkaufen, wo es fehlt.", "Die Fähre ist mein zweites Zuhause.", "Hast du was für mich? Ich zahle bar."] },
	{ npcId: "mats", name: "Mats", skin: 3, room: "anleger", ...near("anleger", 9, 7), script: "huter", beacon: "feuer-anleger", home: ["anleger", "salzwiesen"],
		prices: { treibholz: [2, 0], holzbuendel: [5, 0], tran: [6, 0] }, carry: [{ proto: "treibholz", count: 2 }, { proto: "muenze", count: 4 }],
		lines: ["Ohne den Feuerkorb findet kein Kahn den Anleger.", "Bringst du Holz, bekommst du Münzen."] },
	{ npcId: "tilde", name: "Tilde", skin: 4, room: "fischerdorf", ...near("fischerdorf", 6, 11), script: "plauderer", home: ["fischerdorf", "graue-bucht"],
		lines: ["Auf Nebelholm soll ein Feuer stehen, das keiner hütet.", "Mein Mann fuhr einmal nach Möwenfels und kam mit Eiern zurück, so groß wie Fäuste.", "Im Riffdorf finden sie Perlen. Sagen sie.", "Hast du schon die Wrackbucht gesehen? Nach Stürmen liegt da Bernstein."] },
	// Möwenfels
	{ npcId: "svea", name: "Svea", skin: 1, room: "alte-warte", ...near("alte-warte", 9, 11), script: "huter", beacon: "feuer-warte", home: ["alte-warte", "vogelklippen", "moewenfels-strand"],
		prices: { treibholz: [2, 0], holzbuendel: [5, 0], tran: [6, 0] }, carry: [{ proto: "treibholz", count: 2 }, { proto: "muenze", count: 4 }],
		lines: ["Die Warte war einst der höchste Turm des Archipels.", "Holz ist hier oben selten. Jedes Scheit zählt."] },
	{ npcId: "henning", name: "Henning", skin: 2, room: "moewenfels-strand", ...near("moewenfels-strand", 14, 6), script: "sammler", home: ["moewenfels-strand", "vogelklippen", "moewennest"], market: "kupferhafen-markt",
		prices: { muschel: [0, 2], treibholz: [0, 2], tang: [0, 1] },
		lines: ["Die Möwen lassen die schönsten Muscheln fallen.", "Einmal die Woche fahre ich nach Kupferhafen."] },
	// Kupferhafen
	{ npcId: "greta", name: "Greta", skin: 4, room: "kupferhafen-markt", ...near("kupferhafen-markt", 6, 4), script: "huter", beacon: "feuer-kai", home: ["kupferhafen-markt", "kupferhafen-kai", "speicher"],
		prices: { treibholz: [2, 0], holzbuendel: [5, 0], tran: [6, 0] }, carry: [{ proto: "treibholz", count: 3 }, { proto: "muenze", count: 8 }],
		lines: ["Der Markt lebt vom Licht. Ohne Feuer kommt kein Händler.", "Holz kaufe ich immer."] },
	{ npcId: "marta", name: "Marta", skin: 1, room: "kupferhafen-markt", ...near("kupferhafen-markt", 18, 12), script: "haendler", route: ["kupferhafen-markt"],
		prices: { leinenkleid: [26, 0], leinenhemd: [17, 0], leinenhose: [17, 0], "farbe-blau": [3, 0], "farbe-rot": [3, 0], "farbe-gelb": [3, 0], perle: [5, 8], bernstein: [4, 7], tangseil: [3, 5], netz: [8, 12], muschel: [1, 2], holzbuendel: [4, 6], kette: [10, 15], tran: [4, 6], mehl: [1, 3], brot: [2, 4], leinen: [8, 11], tuch: [8, 12], decke: [22, 30], kissen: [12, 16], kaese: [7, 10], honig: [2, 4], kerze: [4, 7], trueffel: [8, 12], schinken: [10, 14], speck: [6, 9], raeucherwurst: [4, 7], poekelfleisch: [5, 8], trockenfleisch: [6, 9], ledertasche: [12, 14], lederstiefel: [14, 16], kuchen: [16, 0], bier: [4, 0], ruehrei: [5, 0], pfannkuchen: [5, 0], bohle: [3, 0], glas: [3, 0], ziegel: [2, 0], tauwerk: [8, 0], spaten: [6, 0], spitzhacke: [10, 0], spindel: [3, 0], mausefalle: [8, 0], muschelmesser: [5, 0], schlachtmesser: [9, 0], gehaeuse: [17, 0], karren: [21, 0], ruderboot: [22, 0], segelboot: [66, 0], honigbrot: [3, 5], met: [5, 0], sauerkraut: [3, 5], apfel: [1, 3], birne: [1, 3], apfelsaft: [3, 5], birnensaft: [3, 5], apfelkompott: [4, 7], birnenkompott: [4, 7], axt: [7, 0], fass: [14, 0], obstkiste: [9, 0], speiseschrank: [21, 0], tisch: [12, 0], fensterlaeden: [8, 0] }, carry: [{ proto: "muenze", count: 20 }, { proto: "holzbuendel", count: 1 }, { proto: "tran", count: 4 }],
		lines: ["Perlen, Bernstein, Netze – ich zahle den besten Preis im Archipel.", "Was das Meer gibt, kaufe ich.", "Feilschen ist erlaubt. Biete mir etwas an."] },
	// the butcher at the market (docs/schlachten.en.md): buys what is slaughtered, sells sausage, bacon and ham
	{ npcId: "wilma", name: "Wilma", skin: 2, room: "kupferhafen-markt", ...near("kupferhafen-markt", 14, 12), script: "haendler", route: ["kupferhafen-markt"],
		prices: { huehnchen: [2, 0], entenfleisch: [2, 0], gaensefleisch: [3, 0], lammfleisch: [3, 0], ziegenfleisch: [2, 0], schweinefleisch: [3, 0], speckseite: [3, 0], rindfleisch: [3, 0], rinderfilet: [6, 0], schaffell: [3, 0], ziegenfell: [2, 0], leder: [5, 0], talg: [1, 0], schmalz: [1, 0], bratwurst: [2, 4], speck: [6, 9], schinken: [10, 14], raeucherwurst: [3, 6], grillhaehnchen: [4, 7], salz: [1, 2], knochen: [1, 0], poekelfleisch: [5, 8], eintopf: [3, 0], entenbraten: [5, 0], gaensebraten: [10, 0], lammbraten: [10, 0], schweinebraten: [10, 0], rinderbraten: [10, 0], steak: [5, 0], huehnersuppe: [4, 0], schmalzbrot: [2, 0], festessen: [38, 0], kohlroulade: [4, 0], sauerkraut: [3, 0] },
		carry: [{ proto: "muenze", count: 15 }, { proto: "bratwurst", count: 4 }, { proto: "speck", count: 2 }, { proto: "schinken", count: 1 }, { proto: "salz", count: 4 }],
		lines: ["Frisches Fleisch kaufe ich, Wurst und Speck verkaufe ich.", "Ein Schinken aus der Räucherei hält den ganzen Winter.", "Bring mir ein Schwein, und du gehst mit Münzen heim."] },
	{ npcId: "piet", name: "Piet", skin: 0, room: "werft", ...near("werft", 12, 11), script: "handwerker", home: ["werft"], market: "kupferhafen-markt", crafts: ["tangseil", "netz", "kette"],
		prices: { tang: [1, 0], tangseil: [2, 0], muschel: [1, 0], bernstein: [3, 0], netz: [0, 10], kette: [0, 14] }, carry: [{ proto: "muschelmesser", count: 1 }, { proto: "muenze", count: 10 }, { proto: "tang", count: 2 }],
		lines: ["Ein Netz braucht zwei Seile und ein scharfes Messer.", "Tang! Ich brauche immer Tang.", "Eine Bernsteinkette bringt in Kupferhafen ein Vermögen."] },
	{ npcId: "ruben", name: "Ruben", skin: 3, room: "hafenviertel", ...near("hafenviertel", 8, 6), script: "haendler", route: ["kupferhafen-markt", "riffdorf"],
		prices: { perle: [4, 7], bernstein: [3, 6], tang: [1, 2], netz: [8, 11], treibholz: [1, 3], muschel: [1, 2] }, carry: [{ proto: "muenze", count: 12 }],
		lines: ["Zwischen Riff und Hafen bin ich zu Hause.", "Im Riffdorf ist Holz knapp, in Kupferhafen Perlen."] },
	// the gardener (docs/siedeln.en.md "Gärten"): seeds from the flora of Kupferhafen, flowers and vegetables bought and sold
	{ npcId: "gesa", name: "Gesa", skin: 1, room: "hafenviertel", ...near("hafenviertel", 4, 10), script: "gaertnerin", home: ["kupferhafen-markt", "hafenviertel", "kupferhafen-kai"], market: "kupferhafen-markt",
		prices: { kraftfutter: [2, 4], "samen-strandnelke": [1, 3], "samen-strandkohl": [1, 2], "samen-moehre": [1, 2], "samen-duenenrose": [2, 4], "samen-nebelblume": [4, 8], strandnelke: [2, 4], duenenrose: [3, 5], nebelblume: [6, 10], kohl: [1, 2], moehre: [1, 2],
			weizen: [1, 2], gerste: [1, 2], hafer: [1, 2], kartoffel: [1, 2], ruebe: [1, 2], "samen-ruebe": [1, 2], leinsamen: [1, 2], flachs: [1, 3], "samen-birke": [1, 3], weidensteckling: [1, 3], "samen-tomate": [1, 3], "samen-waid": [1, 2], "samen-krapp": [1, 2], "samen-faerberkamille": [1, 2], waid: [1, 2], krapp: [1, 2], faerberkamille: [1, 2], "samen-kamille": [1, 2], "samen-minze": [1, 2], "samen-schnittlauch": [1, 2], bohne: [1, 2], erbse: [1, 2], tomate: [1, 2], kamille: [1, 2], minze: [1, 2], schnittlauch: [1, 2], sanddorn: [1, 2], kornelkirsche: [1, 2],
			huhn: [2, 5], schaf: [5, 10], ziege: [4, 8], rind: [12, 24], schwein: [5, 10], fisch: [1, 2], setzkarpfen: [2, 4], setzforelle: [2, 4], raeucherfisch: [2, 4], leder: [5, 7], ei: [1, 2], wolle: [2, 4], milch: [1, 2], ente: [3, 6], gans: [4, 8], daunen: [2, 4], hund: [6, 12], katze: [3, 6], bienenvolk: [4, 8], honig: [2, 4], wachs: [1, 3], federn: [1, 2], schaffell: [3, 5], ziegenfell: [2, 4], borsten: [1, 2], talg: [1, 2], kueken: [1, 3], ferkel: [3, 6] },
		carry: [{ proto: "muenze", count: 10 }, { proto: "samen-strandnelke", count: 2 }, { proto: "samen-strandkohl", count: 1 }, { proto: "samen-birke", count: 2 }, { proto: "weidensteckling", count: 2 }, { proto: "weizen", count: 8 }, { proto: "hafer", count: 8 }, { proto: "kartoffel", count: 8 }, { proto: "huhn", count: 4 }, { proto: "samen-tomate", count: 4 }, { proto: "samen-waid", count: 3 }, { proto: "samen-krapp", count: 3 }, { proto: "samen-faerberkamille", count: 3 }, { proto: "bohne", count: 8 }, { proto: "schaf", count: 2 }, { proto: "ziege", count: 2 }, { proto: "rind", count: 1 }, { proto: "schwein", count: 2 }, { proto: "ente", count: 3 }, { proto: "gans", count: 2 }, { proto: "hund", count: 2 }, { proto: "katze", count: 2 }, { proto: "bienenvolk", count: 2 }, { proto: "setzkarpfen", count: 3 }, { proto: "setzforelle", count: 3 }, { proto: "kueken", count: 2 }, { proto: "ferkel", count: 1 }],
		lines: ["Wer Samen will, muss erst Blumen wachsen lassen.", "Zwei Blumen nebeneinander im Zierbeet, und manchmal kommt etwas ganz Neues heraus.", "Auf Nebelholm blüht, was nirgends sonst wächst."] },
	{ npcId: "lotte", name: "Lotte", skin: 2, room: "hafenviertel", ...near("hafenviertel", 16, 6), script: "plauderer", home: ["hafenviertel", "kupferhafen-markt", "speicher"],
		lines: ["In der Schenke erzählen sie, der Fremde sei von einer versunkenen Insel.", "Wer die Alte Warte entzündet, dem winken die Schiffe.", "Mein Vetter hat einmal drei Perlen an einem Tag gefunden."] },
	// Tangriff
	{ npcId: "nele", name: "Nele", skin: 4, room: "riffdorf", ...near("riffdorf", 5, 9), script: "huter", beacon: "feuer-riff", home: ["riffdorf", "tang-strand"],
		prices: { treibholz: [3, 0], holzbuendel: [6, 0], tran: [7, 0] }, carry: [{ proto: "treibholz", count: 2 }, { proto: "muenze", count: 6 }],
		lines: ["Auf dem Riff wächst kein Baum. Holz kommt mit der Flut oder mit dem Kahn.", "Ich zahle gut für Holz."] },
	{ npcId: "jan", name: "Jan", skin: 0, room: "wrackbucht", ...near("wrackbucht", 14, 6), script: "sammler", home: ["wrackbucht", "perlengrund", "tang-strand"], market: "riffdorf",
		prices: { perle: [0, 5], bernstein: [0, 4], tang: [0, 1], muschel: [0, 1], treibholz: [0, 3] },
		lines: ["Nach dem Sturm ist die beste Zeit am Wrack.", "Perlen finde ich nur im flachen Wasser."] },
	{ npcId: "kaspar", name: "Kaspar", skin: 1, room: "tang-strand", ...near("tang-strand", 16, 9), script: "plauderer", home: ["tang-strand", "riffdorf"],
		lines: ["Der Kahn zur Grauen Insel fährt nur, wenn man den Weg sieht.", "Mein Großvater sagt, das Wrack war ein Schiff aus Kupferhafen.", "Tang stinkt, aber Piet in der Werft zahlt dafür."] },
	// Nebelholm
	{ npcId: "eske", name: "Eske", skin: 3, room: "moorwald", ...near("moorwald", 12, 10), script: "plauderer", home: ["moorwald", "verlorener-hain"],
		lines: ["Der Nebel hat Ohren.", "Im Steinkreis brannte einst ein Feuer, das nie ausging.", "Wer im Verlorenen Hain sucht, findet, was andere verloren haben."] },
	// two more model roles, always there (Ines in the west; these in the east and the north): someone to talk with and
	// ask in every busy region. Without model calls they doze and speak their lines.
	{
		npcId: "merle", name: "Merle", skin: 1, room: "kupferhafen-markt", ...near("kupferhafen-markt", 14, 4), script: "waerter",
		model: {
			persona: "Merle zeichnet Seekarten in Kupferhafen und kennt jeden Weg im Archipel: welche Fähre wohin fährt (am Klippenkopf nach Möwenfels und Kupferhafen, am Anleger nach Tangriff, im Fischerdorf nach Nebelholm, im Hafenviertel nach Tangriff, an der Alten Warte zu den Schären, am Speicher nach Rauchholm, am Perlengrund nach Krabbensand), wo welches Strandgut liegt (Holz im Köhlerwald, Tang am Torfmoor und Tangstrand, Bernstein in der Wrackbucht und am Schwarzen Strand, Perlen im Perlengrund und an der Muschelbank) und wer was kauft (Marta zahlt für Perlen und Bernstein am besten, die Hüter für Holz). Sie ist freundlich, neugierig und tauscht gern Geschichten gegen Neuigkeiten. Sie erfindet keine Orte, die es nicht gibt.",
			wake: ["spoken", "person.enters", "offer"], budgetDay: 40,
			dozing: ["Merle zeichnet an einer Küstenlinie.", "Merle misst mit dem Zirkel eine Entfernung.", "Merle rollt eine Karte zusammen."],
		},
	},
	{
		npcId: "hark", name: "Hark", skin: 3, room: "schaerenhafen", ...near("schaerenhafen", 15, 11), script: "waerter",
		model: {
			persona: "Hark ist ein alter Kapitän, der nicht mehr fährt und in Schärenhafen auf der Kaimauer sitzt. Er hat den Nebel kommen sehen, kennt die Schären, Möwenfels und die Alte Warte, und erzählt gern, knapp und bärbeißig, von Stürmen, verlorenen Booten und davon, dass nur ein brennendes Feuer die Wege offen hält. Wer ihm zuhört, bekommt Rat: wo Holz zu finden ist, dass Arne das Schärenfeuer hütet und für Holz zahlt, dass Hauke am Markt kauft. Er erfindet keine Orte, die es nicht gibt.",
			wake: ["spoken", "person.enters", "offer"], budgetDay: 40,
			dozing: ["Hark stopft seine Pfeife.", "Hark schaut aufs Wasser.", "Hark brummt ein altes Seemannslied."],
		},
	},
	// Schären
	{ npcId: "arne", name: "Arne", skin: 0, room: "schaerenhafen", ...near("schaerenhafen", 11, 11), script: "huter", beacon: "feuer-schaeren", home: ["schaerenhafen", "leuchtklippe"],
		prices: { treibholz: [2, 0], holzbuendel: [5, 0], tran: [6, 0] }, carry: [{ proto: "treibholz", count: 2 }, { proto: "muenze", count: 4 }],
		lines: ["Zwischen den Schären verliert man sich schnell, wenn das Feuer aus ist.", "Holz kommt hier nur mit der Flut."] },
	{ npcId: "wiebke", name: "Wiebke", skin: 1, room: "robbenbank", ...near("robbenbank", 10, 6), script: "sammler", home: ["robbenbank", "seehundstrand", "leuchtklippe"], market: "schaerenhafen",
		prices: { muschel: [0, 2], treibholz: [0, 2], tang: [0, 1] },
		lines: ["Die Robben wissen, wo die Flut am meisten bringt.", "Auf dem Seehundstrand liegen die schönsten Muscheln."] },
	{ npcId: "hauke", name: "Hauke", skin: 3, room: "schaerenhafen", ...near("schaerenhafen", 16, 6), script: "haendler", route: ["schaerenhafen"],
		prices: { treibholz: [2, 3], muschel: [1, 3], tangseil: [3, 5], perle: [4, 7], netz: [8, 11], ruehrei: [5, 0], pfannkuchen: [5, 0], kuchen: [16, 0], bier: [4, 0], eintopf: [3, 0], huehnersuppe: [4, 0], schweinebraten: [10, 0], grillhaehnchen: [4, 0], grillkarpfen: [4, 0], grillforelle: [4, 0], spaten: [6, 0], spitzhacke: [10, 0], bohle: [3, 0], honigbrot: [3, 0], met: [5, 0], kraeutertee: [2, 0], tomatensuppe: [2, 0], erbsensuppe: [2, 0], bohneneintopf: [2, 0], sanddornsaft: [2, 0], kornelkonfituere: [3, 0], kohlsuppe: [2, 0], kohlroulade: [4, 0], sauerkraut: [3, 0] }, carry: [{ proto: "muenze", count: 10 }],
		lines: ["Was die Schären hergeben, kaufe ich.", "Nach Möwenfels ist es nur ein Kahn weit."] },
	// Rauchholm
	{ npcId: "frida", name: "Frida", skin: 4, room: "rauchhafen", ...near("rauchhafen", 11, 11), script: "huter", beacon: "feuer-rauch", home: ["rauchhafen", "koehlerwald"],
		prices: { treibholz: [1, 0], holzbuendel: [4, 0], tran: [5, 0] }, carry: [{ proto: "treibholz", count: 3 }, { proto: "muenze", count: 4 }],
		lines: ["Holz haben wir genug. Hände, die es tragen, nicht.", "Der Rauch hält den Nebel nicht ab, nur das Feuer."] },
	{ npcId: "okke", name: "Okke", skin: 2, room: "schwarzer-strand", ...near("schwarzer-strand", 12, 6), script: "sammler", home: ["schwarzer-strand", "kraterhang", "koehlerwald"], market: "rauchhafen",
		prices: { treibholz: [0, 2], bernstein: [0, 4], muschel: [0, 1] },
		lines: ["Am schwarzen Strand findet man Bernstein, wenn man Geduld hat.", "Im Köhlerwald liegt mehr Holz als irgendwo sonst."] },
	{ npcId: "bente", name: "Bente", skin: 1, room: "rauchhafen", ...near("rauchhafen", 16, 6), script: "haendler", route: ["rauchhafen"],
		prices: { treibholz: [1, 2], holzbuendel: [3, 5], bernstein: [3, 6], tran: [4, 6], muschel: [1, 2], ruehrei: [5, 0], pfannkuchen: [5, 0], kuchen: [16, 0], bier: [4, 0], eintopf: [3, 0], huehnersuppe: [4, 0], schweinebraten: [10, 0], grillhaehnchen: [4, 0], grillkarpfen: [4, 0], grillforelle: [4, 0], spaten: [6, 0], spitzhacke: [10, 0], bohle: [3, 0], honigbrot: [3, 0], met: [5, 0], kraeutertee: [2, 0], tomatensuppe: [2, 0], erbsensuppe: [2, 0], bohneneintopf: [2, 0], sanddornsaft: [2, 0], kornelkonfituere: [3, 0], kohlsuppe: [2, 0], kohlroulade: [4, 0], sauerkraut: [3, 0] }, carry: [{ proto: "muenze", count: 10 }, { proto: "holzbuendel", count: 1 }],
		lines: ["Holzbündel aus dem Köhlerwald, die besten im Archipel.", "In Kupferhafen zahlen sie für Holz das Doppelte."] },
	// Krabbensand
	{ npcId: "thies", name: "Thies", skin: 0, room: "krabbenbucht", ...near("krabbenbucht", 11, 11), script: "huter", beacon: "feuer-krabbe", home: ["krabbenbucht", "salzgarten"],
		prices: { treibholz: [3, 0], holzbuendel: [6, 0], tran: [7, 0] }, carry: [{ proto: "treibholz", count: 2 }, { proto: "muenze", count: 6 }],
		lines: ["Ohne Feuer finden die Krabbenkutter nicht heim.", "Holz ist hier so selten wie auf dem Riff."] },
	{ npcId: "imke", name: "Imke", skin: 4, room: "watt", ...near("watt", 12, 6), script: "sammler", home: ["watt", "muschelbank", "salzgarten"], market: "krabbenbucht",
		prices: { muschel: [0, 1], perle: [0, 5], tang: [0, 1], treibholz: [0, 3] },
		lines: ["Bei Ebbe gehört das Watt den Sammlern.", "In der Muschelbank stecken Perlen, aber selten."] },
	{ npcId: "momme", name: "Momme", skin: 3, room: "krabbenbucht", ...near("krabbenbucht", 16, 6), script: "haendler", route: ["krabbenbucht"],
		prices: { trueffel: [7, 0], muschel: [1, 2], perle: [4, 7], tang: [1, 2], tangseil: [3, 5], treibholz: [2, 4], ruehrei: [5, 0], pfannkuchen: [5, 0], kuchen: [16, 0], bier: [4, 0], eintopf: [3, 0], huehnersuppe: [4, 0], schweinebraten: [10, 0], grillhaehnchen: [4, 0], grillkarpfen: [4, 0], grillforelle: [4, 0], spaten: [6, 0], spitzhacke: [10, 0], bohle: [3, 0], honigbrot: [3, 0], met: [5, 0], kraeutertee: [2, 0], tomatensuppe: [2, 0], erbsensuppe: [2, 0], bohneneintopf: [2, 0], sanddornsaft: [2, 0], kornelkonfituere: [3, 0], kohlsuppe: [2, 0], kohlroulade: [4, 0], sauerkraut: [3, 0] }, carry: [{ proto: "muenze", count: 10 }],
		lines: ["Krabben gegen Münzen, Muscheln gegen Holz.", "Der Kahn zum Perlengrund fährt, solange das Feuer brennt."] },
	{ npcId: "wolter", name: "Wolter", skin: 3, room: "fischerdorf", ...near("fischerdorf", 10, 12), script: "bauhelfer", home: ["fischerdorf", "graue-bucht", "salzwiesen"],
		lines: ["Für einen Aushang packe ich überall an.", "Ohne Lohn rühre ich keine Baustelle an."] },
	{ npcId: "bertje", name: "Bertje", skin: 4, room: "hafenviertel", ...near("hafenviertel", 12, 10), script: "bauhelfer", home: ["hafenviertel", "kupferhafen-markt"],
		lines: ["Für einen Aushang packe ich überall an.", "Ohne Lohn rühre ich keine Baustelle an."] },
	{ npcId: "hinrich", name: "Hinrich", skin: 0, room: "schaerenhafen", ...near("schaerenhafen", 8, 8), script: "bauhelfer", home: ["schaerenhafen", "leuchtklippe"],
		lines: ["Für einen Aushang packe ich überall an.", "Ohne Lohn rühre ich keine Baustelle an."] },
	{ npcId: "tette", name: "Tette", skin: 1, room: "krabbenbucht", ...near("krabbenbucht", 6, 11), script: "bauhelfer", home: ["krabbenbucht"],
		lines: ["Für einen Aushang packe ich überall an.", "Ohne Lohn rühre ich keine Baustelle an."] },
];

export const world: WorldDef = {
	id: "leuchtfeuer",
	title: "Leuchtfeuer",
	version: 69,
	startHour: 8, // the world's clock starts at 08:00 of day 0 (docs/weltzeit.en.md)
	evening: { hour: 20 }, // a daily evening event
	tileSize: 32,
	tiles: {
		// water against sand: the autotile blocks 3..5 of the first row are the three frames of its waves
		"~": { sheet: "tilesets/Autotiles_Water.png", x: 208, y: 48, walk: false, auto: { blocks: [{ x: 192, y: 0 }, { x: 256, y: 0 }, { x: 320, y: 0 }], frameMs: 700 } },
		".": { sheet: "tilesets/Ground.png", x: 128, y: 224, walk: true }, // sand
		",": { sheet: "tilesets/Ground.png", x: 32, y: 32, walk: true }, // grass
		":": { sheet: "tilesets/Ground.png", x: 320, y: 128, walk: true }, // cobbles
		// a building's inside (docs/innenraeume.en.md): floor planks and a timbered wall
		"_": { sheet: "tilesets/Interior.png", x: 0, y: 0, walk: true },
		"#": { sheet: "tilesets/Interior.png", x: 32, y: 0, walk: false },
	},
	// plants over the grass (islands.ts `plants`): white flowers, three of them tinted, herbs, two bushes, two small trees
	decor: {
		"*": { model: "flower", sheet: "tilesets/Plants.png", x: 0, y: 0, w: 32, h: 32 },
		"+": { model: "flower", sheet: "tilesets/Plants.png", x: 32, y: 0, w: 32, h: 32, tint: 0xffd54a },
		"o": { model: "flower", sheet: "tilesets/Plants.png", x: 64, y: 0, w: 32, h: 32, tint: 0xff9ec4 },
		"x": { model: "flower", sheet: "tilesets/Plants.png", x: 0, y: 0, w: 32, h: 32, tint: 0xc7a6ff },
		"i": { model: "grass", sheet: "tilesets/Plants.png", x: 96, y: 0, w: 32, h: 32 },
		"w": { model: "herb", sheet: "tilesets/Plants.png", x: 128, y: 0, w: 32, h: 32 },
		"v": { model: "fern", sheet: "tilesets/Plants.png", x: 160, y: 0, w: 32, h: 32 },
		"r": { sheet: "tilesets/Plants.png", x: 192, y: 0, w: 32, h: 32, upright: true, model: "berrybush" },
		"b": { sheet: "tilesets/Plants.png", x: 224, y: 0, w: 32, h: 32, upright: true, model: "bush" },
		"T": { sheet: "tilesets/Plants.png", x: 0, y: 32, w: 32, h: 64, upright: true, model: "tree" },
		"A": { sheet: "tilesets/Plants.png", x: 32, y: 32, w: 32, h: 64, upright: true, model: "conifer" },
	},
	skins: ["Misc_George", "Misc_PixelFox", "Misc_Zetasis", "Misc_jcsnider", "Misc_Kibbelz"].map((n) => ({ sheet: `entities/${n}.png`, frameW: 32, frameH: 48 })),
	rooms: ROOMS,
	scenery: SCENERY,
	sceneryAbout: SCENERY_ABOUT,
	start: "graue-bucht",
	// with SPACES_MMO_REGIONS each region is a space of its own (server/engine/regions.ts): only ferries cross between
	// them, and each has a bay where newcomers start
	regions: [
		{ regionId: "west", islands: ["Graue Insel", "Nebelholm"], start: "graue-bucht" },
		{ regionId: "nord", islands: ["Möwenfels", "Schären", "Vogelinsel"], start: "schaerenhafen" },
		{ regionId: "ost", islands: ["Kupferhafen", "Tangriff", "Rauchholm"], start: "rauchhafen" },
		{ regionId: "sued", islands: ["Krabbensand"], start: "krabbenbucht" },
	],
	guestName: "Strandläufer",
	typeclasses: { Driftwood: "Item", Coin: "Item", Shell: "Item", Bundle: "Driftwood", Tool: "Item", Weed: "Item", Gem: "Item", Gear: "Item", Fuel: "Item", Seed: "Item", Produce: "Item", Livestock: "Item", Flower: "Item", Water: "Item", Stone: "Item" },
	prototypes: [
		{ key: "ding", parent: null, typeclass: "Item", name: "Ding", desc: "Etwas, das jemand verloren hat.", aliases: ["thing"], glyph: { shape: "square", color: "#9aa3ad" }, locks: ITEM_LOCKS },
		{ key: "treibholz", parent: "ding", typeclass: "Driftwood", name: "Treibholz", desc: "Ein Stück Holz, von der See glatt geschliffen. Es würde gut brennen.", aliases: ["holz", "driftwood", "wood"], glyph: { shape: "square", color: "#8a5a2b" }, icon: "items/treibholz.png", locks: ITEM_LOCKS },
		{ key: "muenze", parent: "ding", typeclass: "Coin", name: "Münze", desc: "Eine alte Münze mit einem Leuchtturm darauf.", aliases: ["muenze", "geld", "coin"], glyph: { shape: "circle", color: "#e4c13a" }, icon: "items/muenze.png", locks: ITEM_LOCKS },
		{ key: "holzbuendel", parent: "ding", typeclass: "Bundle", name: "Holzbündel", desc: "Drei Scheite, mit Tang zusammengeschnürt. Brennt lange.", aliases: ["wood bundle", "buendel", "bündel", "bundle"], glyph: { shape: "square", color: "#5e3a1a" }, icon: "items/holzbuendel.png", locks: ITEM_LOCKS },
		{ key: "muschelmesser", parent: "ding", typeclass: "Tool", name: "Muschelmesser", desc: "Eine scharf geschliffene Muschel an einem Holzgriff. Stumpft mit der Zeit ab.", aliases: ["shell knife", "messer", "knife"], glyph: { shape: "diamond", color: "#c8d0d8" }, icon: "items/muschelmesser.png", locks: ITEM_LOCKS, wear: 5 },
		{ key: "muschel", parent: "ding", typeclass: "Shell", name: "Muschel", desc: "Eine rosa Muschel. Hält man sie ans Ohr, hört man die Flut.", aliases: ["shell"], glyph: { shape: "diamond", color: "#f0a6c0" }, icon: "items/muschel.png", locks: ITEM_LOCKS },
		{ key: "tang", parent: "ding", typeclass: "Weed", name: "Tang", desc: "Ein nasses Büschel Seetang. Getrocknet gibt er zähe Fasern.", aliases: ["kelp", "seetang", "seaweed"], glyph: { shape: "circle", color: "#3f7d4a" }, icon: "items/tang.png", locks: ITEM_LOCKS },
		{ key: "tangseil", parent: "ding", typeclass: "Gear", name: "Tangseil", desc: "Ein Seil aus gedrehten Tangfasern, fest und salzig.", aliases: ["kelp rope", "seil", "rope"], glyph: { shape: "square", color: "#6b8f4e" }, icon: "items/tangseil.png", locks: ITEM_LOCKS },
		{ key: "netz", parent: "ding", typeclass: "Gear", name: "Netz", desc: "Ein Fischernetz aus Tangseil. Die Werft und die Fischer zahlen gut dafür.", aliases: ["fischernetz", "net"], glyph: { shape: "diamond", color: "#9bb87a" }, icon: "items/netz.png", locks: ITEM_LOCKS },
		{ key: "perle", parent: "ding", typeclass: "Gem", name: "Perle", desc: "Eine milchweiße Perle, kaum größer als eine Erbse.", aliases: ["pearl"], glyph: { shape: "circle", color: "#f4f1e8" }, icon: "items/perle.png", locks: ITEM_LOCKS },
		{ key: "bernstein", parent: "ding", typeclass: "Gem", name: "Bernstein", desc: "Ein honigfarbener Stein, warm in der Hand. In ihm schläft ein Insekt.", aliases: ["amber"], glyph: { shape: "diamond", color: "#e89a2c" }, icon: "items/bernstein.png", locks: ITEM_LOCKS },
		{ key: "tran", parent: "ding", typeclass: "Fuel", name: "Tran", desc: "Ein kleines Fass Tran aus den Speichern von Kupferhafen. Er brennt lange und hell, riecht aber nach Fisch.", aliases: ["fish oil", "tranfass", "fass", "oel", "öl", "oil"], glyph: { shape: "circle", color: "#b8862b" }, icon: "items/tran.png", locks: ITEM_LOCKS },
		// gardens (docs/siedeln.en.md "Gärten"): the spade, a can of water, seeds from the wild flora and what grows from them
		{ key: "spaten", parent: "ding", typeclass: "Tool", name: "Spaten", desc: "Ein Spaten aus Treibholz, das Blatt mit Tangseil festgezurrt. Damit gräbt man ein Beet um.", aliases: ["schaufel", "spade"], glyph: { shape: "diamond", color: "#a07850" }, icon: "items/spaten.png", locks: ITEM_LOCKS },
		{ key: "wasserkanne", parent: "ding", typeclass: "Water", name: "Kanne Wasser", desc: "Regenwasser aus der Tonne, genug für ein Beet.", aliases: ["can of water", "kanne", "wasser", "water", "can"], glyph: { shape: "circle", color: "#5aa0d8" }, icon: "items/wasserkanne.png", locks: ITEM_LOCKS },
		{ key: "samen-strandnelke", parent: "ding", typeclass: "Seed", name: "Strandnelkensamen", desc: "Winzige Samen einer Strandnelke, in ein Blatt gewickelt.", aliases: ["sea pink seeds", "nelkensamen", "strandnelke", "nelke"], glyph: { shape: "circle", color: "#c98aa0" }, icon: "items/samen-strandnelke.png", locks: ITEM_LOCKS },
		{ key: "samen-duenenrose", parent: "ding", typeclass: "Seed", name: "Dünenrosensamen", desc: "Harte Kerne aus einer Hagebutte der Dünenrose.", aliases: ["dune rose seeds", "rosensamen", "dünenrose", "duenenrose", "rose"], glyph: { shape: "circle", color: "#b0485e" }, icon: "items/samen-duenenrose.png", locks: ITEM_LOCKS },
		{ key: "samen-nebelblume", parent: "ding", typeclass: "Seed", name: "Nebelblumensamen", desc: "Blasse, fast durchsichtige Samen. Sie wachsen nur, wo Nebel war.", aliases: ["fog flower seeds", "nebelblume"], glyph: { shape: "circle", color: "#9fb0d0" }, icon: "items/samen-nebelblume.png", locks: ITEM_LOCKS },
		{ key: "samen-strandkohl", parent: "ding", typeclass: "Seed", name: "Strandkohlsamen", desc: "Runde Samen des wilden Strandkohls.", aliases: ["sea kale seeds", "kohlsamen", "strandkohl", "kohl"], glyph: { shape: "circle", color: "#7a9a66" }, icon: "items/samen-strandkohl.png", locks: ITEM_LOCKS },
		{ key: "samen-moehre", parent: "ding", typeclass: "Seed", name: "Möhrensamen", desc: "Stachelige Samen der wilden Möhre.", aliases: ["carrot seeds", "moehrensamen", "möhre", "moehre", "karotte"], glyph: { shape: "circle", color: "#c88a3c" }, icon: "items/samen-moehre.png", locks: ITEM_LOCKS },
		{ key: "samen-hopfen", parent: "ding", typeclass: "Seed", name: "Hopfensamen", desc: "Kleine, harzige Samen des wilden Hopfens.", aliases: ["hop seeds", "hopfen", "wilder hopfen"], glyph: { shape: "circle", color: "#a8d070" }, icon: "items/samen-hopfen.png", locks: ITEM_LOCKS },
		{ key: "strandnelke", parent: "ding", typeclass: "Flower", name: "Strandnelke", desc: "Ein Büschel rosa Strandnelken. Hält sich lange.", aliases: ["sea pink", "nelken", "blume", "flower"], glyph: { shape: "diamond", color: "#e88fb0" }, icon: "items/strandnelke.png", locks: ITEM_LOCKS },
		{ key: "duenenrose", parent: "ding", typeclass: "Flower", name: "Dünenrose", desc: "Eine dornige Dünenrose, tiefrot und duftend.", aliases: ["dune rose", "rosen", "rose"], glyph: { shape: "diamond", color: "#d9476b" }, icon: "items/duenenrose.png", locks: ITEM_LOCKS },
		{ key: "nebelblume", parent: "ding", typeclass: "Flower", name: "Nebelblume", desc: "Eine blasse blaue Blüte, die im Halbdunkel leuchtet. Selten.", aliases: ["fog flower", "nebelblüte"], glyph: { shape: "diamond", color: "#9fb6e8" }, icon: "items/nebelblume.png", locks: ITEM_LOCKS },
		{ key: "kohl", parent: "ding", typeclass: "Produce", name: "Kohl", desc: "Ein fester Kopf Strandkohl, salzig und gut.", aliases: ["kohlkopf", "cabbage"], glyph: { shape: "circle", color: "#7fae6a" }, icon: "items/kohl.png", locks: ITEM_LOCKS },
		{ key: "sauerkraut", parent: "ding", typeclass: "Produce", name: "Sauerkraut", desc: "Ein Topf Sauerkraut, mit Salz eingelegter Kohl. Hält den ganzen Winter, und wer lange auf See ist, nimmt es mit.", aliases: ["kraut", "sauerkohl", "sauerkraut topf", "pickled cabbage"], glyph: { shape: "square", color: "#d8d090" }, icon: "items/sauerkraut.png", locks: ITEM_LOCKS },
		{ key: "kohlsuppe", parent: "ding", typeclass: "Produce", name: "Kohlsuppe", desc: "Eine Schüssel Kohlsuppe mit Kartoffeln. Billig und warm.", aliases: ["kohlsuppen", "cabbage soup"], glyph: { shape: "circle", color: "#a8b870" }, icon: "items/kohlsuppe.png", turns: { afterMs: 7 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		{ key: "kohlroulade", parent: "ding", typeclass: "Produce", name: "Kohlroulade", desc: "Schweinefleisch, in Kohlblätter gewickelt und geschmort.", aliases: ["kohlrouladen", "roulade", "cabbage roll", "cabbage rolls"], glyph: { shape: "circle", color: "#8aa060" }, icon: "items/kohlroulade.png", turns: { afterMs: 14 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		{ key: "moehre", parent: "ding", typeclass: "Produce", name: "Möhre", desc: "Eine krumme, süße Möhre mit Erde dran.", aliases: ["möhren", "moehren", "karotte", "carrot"], glyph: { shape: "circle", color: "#e8902c" }, icon: "items/moehre.png", locks: ITEM_LOCKS },
		{ key: "hopfen", parent: "ding", typeclass: "Produce", name: "Hopfen", desc: "Grüne Hopfendolden, sie duften harzig und bitter. Ohne sie wird kein Bier.", aliases: ["hopfendolden", "dolden", "hops"], glyph: { shape: "circle", color: "#a8d070" }, icon: "items/hopfen.png", locks: ITEM_LOCKS },
		// field crops (docs/siedeln.en.md "Äcker und Getreide"): grain is its own seed
		{ key: "weizen", parent: "ding", typeclass: "Produce", name: "Weizen", desc: "Eine Handvoll goldener Weizenkörner. Mehl daraus, oder Saatgut für die nächsten Acker.", aliases: ["weizenkorn", "korn", "wheat"], glyph: { shape: "circle", color: "#d9b44a" }, icon: "items/weizen.png", locks: ITEM_LOCKS },
		{ key: "gerste", parent: "ding", typeclass: "Produce", name: "Gerste", desc: "Gerstenkörner mit langen Grannen. Wächst auch wild an den Rändern der Dünen.", aliases: ["gerstenkorn", "barley"], glyph: { shape: "circle", color: "#c8b06a" }, icon: "items/gerste.png", locks: ITEM_LOCKS },
		{ key: "hafer", parent: "ding", typeclass: "Produce", name: "Hafer", desc: "Lockere Haferrispen. Genügsam, er wächst auch im Nebel.", aliases: ["haferkorn", "oats"], glyph: { shape: "circle", color: "#cdbf8a" }, icon: "items/hafer.png", locks: ITEM_LOCKS },
		{ key: "kartoffel", parent: "ding", typeclass: "Produce", name: "Kartoffel", desc: "Eine Kartoffel mit Erde dran. Man isst sie, oder man legt sie als Saatkartoffel.", aliases: ["kartoffeln", "erdapfel", "potato"], glyph: { shape: "circle", color: "#b08a5a" }, icon: "items/kartoffel.png", locks: ITEM_LOCKS },
		{ key: "ruebe", parent: "ding", typeclass: "Produce", name: "Rübe", desc: "Eine dicke Rübe, rot im Schnitt. Futter für den Hof, süß im Winter.", aliases: ["turnip", "rüben", "rueben", "runkelrübe", "beet"], glyph: { shape: "circle", color: "#9a3a5a" }, icon: "items/ruebe.png", locks: ITEM_LOCKS },
		{ key: "samen-ruebe", parent: "ding", typeclass: "Seed", name: "Rübensamen", desc: "Knubbelige Samenknäuel der wilden Strandrübe.", aliases: ["turnip seeds", "ruebensamen", "strandrübe", "strandruebe"], glyph: { shape: "circle", color: "#8a5a4a" }, icon: "items/samen-ruebe.png", locks: ITEM_LOCKS },
		{ key: "flachs", parent: "ding", typeclass: "Produce", name: "Flachs", desc: "Ein Bündel Flachsstängel. Daraus wird Leinen, für Segel und Netze.", aliases: ["lein", "flax"], glyph: { shape: "diamond", color: "#c9b88a" }, icon: "items/flachs.png", locks: ITEM_LOCKS },
		{ key: "leinsamen", parent: "ding", typeclass: "Seed", name: "Leinsamen", desc: "Glatte braune Samen des Flachses, der blau blüht.", aliases: ["flachssamen", "linseed"], glyph: { shape: "circle", color: "#8a6a3a" }, icon: "items/leinsamen.png", locks: ITEM_LOCKS },
		// what the mill, the bakery and the spindle make of them (docs/siedeln.en.md "Warenketten")
		{ key: "mehl", parent: "ding", typeclass: "Produce", name: "Mehl", desc: "Ein kleiner Sack Mehl aus der Windmühle. Im Backhaus wird Brot daraus.", aliases: ["flour", "mehlsack"], glyph: { shape: "square", color: "#e8e0cc" }, icon: "items/mehl.png", locks: ITEM_LOCKS },
		{ key: "brot", parent: "ding", typeclass: "Produce", name: "Brot", desc: "Ein runder Laib, die Kruste noch warm. Die Schenken und die Fischer zahlen gut dafür.", aliases: ["brote", "laib", "bread"], glyph: { shape: "circle", color: "#c88a3a" }, icon: "items/brot.png", locks: ITEM_LOCKS },
		{ key: "spindel", parent: "ding", typeclass: "Tool", name: "Spindel", desc: "Ein Holzstab mit einer Muschel als Wirtel. Damit spinnt man Flachs zu Garn.", aliases: ["handspindel", "spindle"], glyph: { shape: "diamond", color: "#b5674f" }, icon: "items/spindel.png", locks: ITEM_LOCKS, wear: 5 },
		{ key: "leinen", parent: "ding", typeclass: "Gear", name: "Leinen", desc: "Ein Ballen Leinen aus gesponnenem Flachs. Segel für Mühle und Werft werden daraus.", aliases: ["leinenballen", "tuch", "linen"], glyph: { shape: "square", color: "#e8e0cc" }, icon: "items/leinen.png", locks: ITEM_LOCKS },
		// animals on the farm (docs/siedeln.en.md "Tiere auf dem Hof"): carried as things, kept in a coop or pen, and what they give
		{ key: "huhn", parent: "ding", typeclass: "Livestock", name: "Huhn", desc: "Ein braunes Huhn, das empört gluckst, wenn man es trägt. Im Hühnerstall legt es jeden Tag ein Ei.", aliases: ["henne", "hühner", "huehner", "hen", "chicken"], glyph: { shape: "circle", color: "#b0703a" }, icon: "items/huhn.png", locks: ITEM_LOCKS },
		{ key: "schaf", parent: "ding", typeclass: "Livestock", name: "Schaf", desc: "Ein Inselschaf mit dichter Wolle. Es frisst sogar Tang vom Strand.", aliases: ["schafe", "sheep"], glyph: { shape: "circle", color: "#e8e4d8" }, icon: "items/schaf.png", locks: ITEM_LOCKS },
		{ key: "fisch", parent: "ding", typeclass: "Produce", name: "Fisch", desc: "Ein Fisch aus dem Netz, noch feucht.", aliases: ["fische", "fish"], glyph: { shape: "diamond", color: "#7f9fb0" }, icon: "items/fisch.png", locks: ITEM_LOCKS },
		{ key: "raeucherfisch", parent: "ding", typeclass: "Produce", name: "Räucherfisch", desc: "Goldbraun geräuchert, hält lange und macht lange satt.", aliases: ["räucherfisch", "smoked fish"], glyph: { shape: "diamond", color: "#b0702a" }, icon: "items/raeucherfisch.png", locks: ITEM_LOCKS },
		{ key: "leder", parent: "ding", typeclass: "Produce", name: "Leder", desc: "Eine gegerbte Rinderhaut.", aliases: ["haut", "leather"], glyph: { shape: "square", color: "#9a6a3a" }, icon: "items/leder.png", locks: ITEM_LOCKS },
		{ key: "bier", parent: "ding", typeclass: "Produce", name: "Bier", desc: "Ein Krug Bier aus Gerste und Hopfen.", aliases: ["krug bier", "beer"], glyph: { shape: "square", color: "#c89030" }, icon: "items/bier.png", locks: ITEM_LOCKS },
		{ key: "met", parent: "ding", typeclass: "Produce", name: "Met", desc: "Ein Krug Met, aus Honig und Wasser gegoren. Süß und stärker als Bier.", aliases: ["honigwein", "mead"], glyph: { shape: "square", color: "#e8b040" }, icon: "items/met.png", locks: ITEM_LOCKS },
		{ key: "sand", parent: "ding", typeclass: "Stone", name: "Sand", desc: "Heller Strandsand.", aliases: ["strandsand"], glyph: { shape: "circle", color: "#d9c48a" }, icon: "items/sand.png", locks: ITEM_LOCKS },
		{ key: "glas", parent: "ding", typeclass: "Stone", name: "Glas", desc: "Eine klare Scheibe Glas.", aliases: ["scheibe", "glass"], glyph: { shape: "square", color: "#a8d0e0" }, icon: "items/glas.png", locks: ITEM_LOCKS },
		{ key: "ruderboot", parent: "ding", typeclass: "Gear", name: "Ruderboot", desc: "Ein kleines Boot. Es fährt von Steg zu Steg einer Insel.", aliases: ["boot", "boat", "rowing boat"], glyph: { shape: "diamond", color: "#8a6a44" }, icon: "items/ruderboot.png", locks: ITEM_LOCKS },
		{ key: "segelboot", parent: "ding", typeclass: "Gear", name: "Segelboot", desc: "Ein Boot mit Leinensegel, für die Fahrt zwischen den Inseln.", aliases: ["segler", "sailing boat", "sailboat"], glyph: { shape: "diamond", color: "#e8e0c8" }, icon: "items/segelboot.png", locks: ITEM_LOCKS },
		{ key: "karren", parent: "ding", typeclass: "Gear", name: "Karren", desc: "Ein zweirädriger Karren, er fährt auf Straßen.", aliases: ["wagen", "cart"], glyph: { shape: "square", color: "#8a6a44" }, icon: "items/karren.png", locks: ITEM_LOCKS },
		{ key: "rind", parent: "ding", typeclass: "Livestock", name: "Rind", desc: "Ein ruhiges, schweres Rind. Es gibt viel Milch und will gut gefüttert sein.", aliases: ["rinder", "kuh", "kühe", "cow", "cattle"], glyph: { shape: "circle", color: "#7a5a3a" }, icon: "items/rind.png", locks: ITEM_LOCKS },
		// slaughtering (docs/schlachten.en.md): what an animal gives (raw), what the hearth and the smokehouse make of it
		{ key: "huehnchen", parent: "ding", typeclass: "Produce", name: "Hähnchen", desc: "Ein gerupftes Hähnchen, roh. Am Herd wird ein Grillhähnchen daraus.", aliases: ["hähnchen", "haehnchen", "huhnfleisch", "chicken meat", "raw chicken"], glyph: { shape: "circle", color: "#e8c8a8" }, icon: "items/huehnchen.png", turns: { afterMs: 7 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		{ key: "entenfleisch", parent: "ding", typeclass: "Produce", name: "Entenfleisch", desc: "Dunkles Entenfleisch, roh. Am Herd wird ein Entenbraten daraus.", aliases: ["ente roh", "duck meat"], glyph: { shape: "circle", color: "#b8605a" }, icon: "items/entenfleisch.png", turns: { afterMs: 7 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		{ key: "gaensefleisch", parent: "ding", typeclass: "Produce", name: "Gänsefleisch", desc: "Fettes Gänsefleisch, roh. Zwei Stück und ein Feuer machen einen Gänsebraten.", aliases: ["gänsefleisch", "gans roh", "goose meat"], glyph: { shape: "circle", color: "#c87a64" }, icon: "items/gaensefleisch.png", turns: { afterMs: 7 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		{ key: "lammfleisch", parent: "ding", typeclass: "Produce", name: "Lammfleisch", desc: "Zartes Lammfleisch, roh.", aliases: ["lamm", "lamb", "mutton"], glyph: { shape: "circle", color: "#c8646a" }, icon: "items/lammfleisch.png", turns: { afterMs: 7 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		{ key: "ziegenfleisch", parent: "ding", typeclass: "Produce", name: "Ziegenfleisch", desc: "Mageres Ziegenfleisch, roh. Gut für einen Eintopf.", aliases: ["goat meat"], glyph: { shape: "circle", color: "#b05a50" }, icon: "items/ziegenfleisch.png", turns: { afterMs: 7 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		{ key: "schweinefleisch", parent: "ding", typeclass: "Produce", name: "Schweinefleisch", desc: "Rosiges Schweinefleisch, roh. Daraus werden Braten, Bratwurst und Schinken.", aliases: ["schwein roh", "pork"], glyph: { shape: "circle", color: "#e0868a" }, icon: "items/schweinefleisch.png", turns: { afterMs: 7 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		{ key: "speckseite", parent: "ding", typeclass: "Produce", name: "Speckseite", desc: "Eine Seite fetter Bauchspeck, roh. In der Räucherei wird Speck daraus.", aliases: ["speckseiten", "bauchspeck", "pork belly"], glyph: { shape: "square", color: "#e8b0a8" }, icon: "items/speckseite.png", turns: { afterMs: 7 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		{ key: "rindfleisch", parent: "ding", typeclass: "Produce", name: "Rindfleisch", desc: "Dunkelrotes Rindfleisch, roh. Am Herd wird ein Rinderbraten daraus.", aliases: ["rind roh", "beef"], glyph: { shape: "circle", color: "#a83a3a" }, icon: "items/rindfleisch.png", turns: { afterMs: 7 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		{ key: "rinderfilet", parent: "ding", typeclass: "Produce", name: "Rinderfilet", desc: "Das zarteste Stück vom Rind. Kurz gebraten ein Steak.", aliases: ["filet", "fillet", "beef fillet", "tenderloin"], glyph: { shape: "diamond", color: "#c04848" }, icon: "items/rinderfilet.png", turns: { afterMs: 7 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		{ key: "federn", parent: "ding", typeclass: "Produce", name: "Federn", desc: "Eine Handvoll Federn von Huhn oder Ente. Vier davon und ein Tuch geben am Webstuhl ein Federkissen.", aliases: ["feder", "feathers", "feather"], glyph: { shape: "diamond", color: "#f0ece0" }, icon: "items/federn.png", locks: ITEM_LOCKS },
		{ key: "schaffell", parent: "ding", typeclass: "Produce", name: "Schaffell", desc: "Ein Schaffell mit dichter Wolle. Gesa und die Fleischerin kaufen es.", aliases: ["fell", "schaffelle", "sheepskin"], glyph: { shape: "square", color: "#e8e0cc" }, icon: "items/schaffell.png", locks: ITEM_LOCKS },
		{ key: "ziegenfell", parent: "ding", typeclass: "Produce", name: "Ziegenfell", desc: "Ein Ziegenfell, kurzhaarig und fest.", aliases: ["ziegenfelle", "goatskin"], glyph: { shape: "square", color: "#a89a80" }, icon: "items/ziegenfell.png", locks: ITEM_LOCKS },
		{ key: "talg", parent: "ding", typeclass: "Produce", name: "Talg", desc: "Ein Klumpen weißer Talg. Mit Leinen zieht man daraus Kerzen.", aliases: ["rindertalg", "tallow"], glyph: { shape: "square", color: "#f0e8d0" }, icon: "items/talg.png", locks: ITEM_LOCKS },
		{ key: "schmalz", parent: "ding", typeclass: "Produce", name: "Schmalz", desc: "Ein Topf Schmalz. Aufs Brot gestrichen macht es lange satt.", aliases: ["gänseschmalz", "schweineschmalz", "lard"], glyph: { shape: "circle", color: "#f4ecd8" }, icon: "items/schmalz.png", locks: ITEM_LOCKS },
		{ key: "borsten", parent: "ding", typeclass: "Produce", name: "Borsten", desc: "Steife Schweineborsten. Gesa kauft sie für Bürsten und Pinsel.", aliases: ["borste", "bristles"], glyph: { shape: "diamond", color: "#d8b0a0" }, icon: "items/borsten.png", locks: ITEM_LOCKS },
		{ key: "grillhaehnchen", parent: "ding", typeclass: "Produce", name: "Grillhähnchen", desc: "Ein goldbraunes Grillhähnchen, knusprig und heiß.", aliases: ["grillhähnchen", "brathähnchen", "brathaehnchen", "roast chicken"], glyph: { shape: "circle", color: "#c8782a" }, icon: "items/grillhaehnchen.png", turns: { afterMs: 14 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		{ key: "huehnersuppe", parent: "ding", typeclass: "Produce", name: "Hühnersuppe", desc: "Eine Schüssel Hühnersuppe mit Möhren und Kohl.", aliases: ["hühnersuppe", "suppe", "chicken soup", "soup"], glyph: { shape: "circle", color: "#e8c060" }, icon: "items/huehnersuppe.png", turns: { afterMs: 14 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		// the galley of the large ship (docs/schiff-plan-2026-12-07.en.md step 3): sold aboard, a fish cooked there
		{ key: "zwieback", parent: "ding", typeclass: "Produce", name: "Zwieback", desc: "Zweimal gebackenes Brot aus der Kombüse, hart und haltbar.", aliases: ["schiffszwieback", "ship's biscuit", "biscuit", "rusk"], glyph: { shape: "square", color: "#c89a5a" }, icon: "items/zwieback.png", locks: ITEM_LOCKS },
		{ key: "fischsuppe", parent: "ding", typeclass: "Produce", name: "Fischsuppe", desc: "Eine Schüssel Fischsuppe aus der Kombüse des großen Schiffs.", aliases: ["fish soup"], glyph: { shape: "circle", color: "#e0d0a0" }, icon: "items/fischsuppe.png", turns: { afterMs: 14 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		{ key: "entenbraten", parent: "ding", typeclass: "Produce", name: "Entenbraten", desc: "Ein knuspriger Entenbraten.", aliases: ["roast duck"], glyph: { shape: "circle", color: "#a05a2a" }, icon: "items/entenbraten.png", turns: { afterMs: 14 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		{ key: "gaensebraten", parent: "ding", typeclass: "Produce", name: "Gänsebraten", desc: "Ein großer Gänsebraten, ein Festessen.", aliases: ["gänsebraten", "roast goose"], glyph: { shape: "circle", color: "#b8702a" }, icon: "items/gaensebraten.png", turns: { afterMs: 14 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		{ key: "lammbraten", parent: "ding", typeclass: "Produce", name: "Lammbraten", desc: "Eine Lammkeule, mit Kräutern gebraten.", aliases: ["lammkeule", "roast lamb", "leg of lamb"], glyph: { shape: "circle", color: "#9a5030" }, icon: "items/lammbraten.png", turns: { afterMs: 14 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		{ key: "eintopf", parent: "ding", typeclass: "Produce", name: "Eintopf", desc: "Ein Topf Ziegeneintopf mit Kartoffeln und Rüben. Wärmt und macht lange satt.", aliases: ["ziegeneintopf", "stew"], glyph: { shape: "circle", color: "#9a6a3a" }, icon: "items/eintopf.png", turns: { afterMs: 14 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		{ key: "schweinebraten", parent: "ding", typeclass: "Produce", name: "Schweinebraten", desc: "Ein Schweinebraten mit Kruste.", aliases: ["roast pork"], glyph: { shape: "circle", color: "#b06030" }, icon: "items/schweinebraten.png", turns: { afterMs: 14 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		{ key: "bratwurst", parent: "ding", typeclass: "Produce", name: "Bratwurst", desc: "Eine Bratwurst vom Schwein.", aliases: ["bratwürste", "bratwuerste", "wurst", "würste", "wuerste", "sausage", "sausages"], glyph: { shape: "diamond", color: "#c07848" }, icon: "items/bratwurst.png", turns: { afterMs: 14 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		{ key: "steak", parent: "ding", typeclass: "Produce", name: "Steak", desc: "Ein kurz gebratenes Steak vom Rinderfilet.", aliases: ["steaks"], glyph: { shape: "diamond", color: "#8a3a2a" }, icon: "items/steak.png", turns: { afterMs: 14 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		{ key: "rinderbraten", parent: "ding", typeclass: "Produce", name: "Rinderbraten", desc: "Ein schwerer Rinderbraten, in Scheiben geschnitten.", aliases: ["roast beef"], glyph: { shape: "circle", color: "#7a3a2a" }, icon: "items/rinderbraten.png", turns: { afterMs: 14 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		{ key: "speck", parent: "ding", typeclass: "Produce", name: "Speck", desc: "Geräucherter Bauchspeck. Hält lange und schmeckt nach Rauch.", aliases: ["räucherspeck", "raeucherspeck", "bacon"], glyph: { shape: "square", color: "#c87868" }, icon: "items/speck.png", locks: ITEM_LOCKS },
		{ key: "schinken", parent: "ding", typeclass: "Produce", name: "Schinken", desc: "Ein geräucherter Schinken. Hält lange, Händler zahlen gut dafür.", aliases: ["räucherschinken", "raeucherschinken", "ham"], glyph: { shape: "circle", color: "#c0605a" }, icon: "items/schinken.png", locks: ITEM_LOCKS },
		{ key: "raeucherwurst", parent: "ding", typeclass: "Produce", name: "Räucherwurst", desc: "Eine geräucherte Wurst, hart und haltbar.", aliases: ["räucherwurst", "räucherwürste", "mettwurst", "smoked sausage"], glyph: { shape: "diamond", color: "#8a4a32" }, icon: "items/raeucherwurst.png", locks: ITEM_LOCKS },
		{ key: "schmalzbrot", parent: "ding", typeclass: "Produce", name: "Schmalzbrot", desc: "Eine Scheibe Brot mit Schmalz.", aliases: ["schmalzbrote", "dripping bread"], glyph: { shape: "square", color: "#d8b878" }, icon: "items/schmalzbrot.png", turns: { afterMs: 14 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		{ key: "ruehrei", parent: "ding", typeclass: "Produce", name: "Rührei", desc: "Eine Pfanne Rührei, am Herd der Hütte gemacht.", aliases: ["rührei", "ruehreier", "scrambled eggs"], glyph: { shape: "circle", color: "#f0d050" }, icon: "items/ruehrei.png", turns: { afterMs: 14 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		{ key: "pfannkuchen", parent: "ding", typeclass: "Produce", name: "Pfannkuchen", desc: "Ein Pfannkuchen aus Ei, Mehl und Milch.", aliases: ["eierkuchen", "pancake", "pancakes"], glyph: { shape: "circle", color: "#e8b860" }, icon: "items/pfannkuchen.png", turns: { afterMs: 14 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		{ key: "kuchen", parent: "ding", typeclass: "Produce", name: "Kuchen", desc: "Ein runder Honigkuchen aus dem Backhaus. Die Schenke zahlt gut dafür.", aliases: ["honigkuchen", "torte", "cake"], glyph: { shape: "circle", color: "#d8a060" }, icon: "items/kuchen.png", turns: { afterMs: 14 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		{ key: "honigbrot", parent: "ding", typeclass: "Produce", name: "Honigbrot", desc: "Eine Scheibe Brot, dick mit Honig bestrichen.", aliases: ["honigbrote", "honey bread"], glyph: { shape: "square", color: "#e0a848" }, icon: "items/honigbrot.png", turns: { afterMs: 14 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		// docs/schlachten.en.md step 2: the butcher's knife, salt, cured and dried meat, bones, leather goods, the young animals
		{ key: "schlachtmesser", parent: "ding", typeclass: "Tool", name: "Schlachtmesser", desc: "Eine breite Klinge aus geschliffenem Stein an einem Bohlengriff. Zum Schlachten hält sie viel länger als ein Muschelmesser.", aliases: ["fleischermesser", "hackmesser", "butcher's knife", "butcher knife", "cleaver"], glyph: { shape: "diamond", color: "#9aa0a8" }, icon: "items/schlachtmesser.png", locks: ITEM_LOCKS, wear: 20 },
		{ key: "salz", parent: "ding", typeclass: "Produce", name: "Salz", desc: "Grobes weißes Meersalz aus dem Salzgarten. Es macht Fleisch haltbar und Leder geschmeidig.", aliases: ["meersalz", "salt", "sea salt"], glyph: { shape: "circle", color: "#f4f4ee" }, icon: "items/salz.png", locks: ITEM_LOCKS },
		{ key: "poekelfleisch", parent: "ding", typeclass: "Produce", name: "Pökelfleisch", desc: "Fleisch, in Salz eingelegt. Es hält ewig; die Fischer nehmen es mit auf lange Fahrten.", aliases: ["pökelfleisch", "pökel", "poekel", "cured meat", "salt meat", "salted meat"], glyph: { shape: "square", color: "#b0504a" }, icon: "items/poekelfleisch.png", locks: ITEM_LOCKS },
		{ key: "trockenfleisch", parent: "ding", typeclass: "Produce", name: "Trockenfleisch", desc: "Gesalzenes Rindfleisch, im Rauch getrocknet, zäh und leicht.", aliases: ["dörrfleisch", "doerrfleisch", "dried meat", "jerky", "dried beef"], glyph: { shape: "square", color: "#7a3a2a" }, icon: "items/trockenfleisch.png", locks: ITEM_LOCKS },
		{ key: "knochen", parent: "ding", typeclass: "Produce", name: "Knochen", desc: "Ein paar Knochen vom Schlachten. In der Windmühle gemahlen, werden sie zu Knochenmehl.", aliases: ["knochen", "bones", "bone"], glyph: { shape: "diamond", color: "#e8e0c8" }, icon: "items/knochen.png", locks: ITEM_LOCKS },
		{ key: "knochenmehl", parent: "ding", typeclass: "Produce", name: "Knochenmehl", desc: "Fein gemahlene Knochen, ein guter Dünger für den Acker.", aliases: ["dünger", "duenger", "bone meal", "bonemeal", "fertiliser", "fertilizer"], glyph: { shape: "circle", color: "#ddd4b8" }, icon: "items/knochenmehl.png", locks: ITEM_LOCKS },
		{ key: "ledertasche", parent: "ding", typeclass: "Gear", name: "Ledertasche", desc: "Eine feste Tasche aus Leder, über die Schulter getragen. Wer sie trägt, kann mehr mitnehmen.", aliases: ["tasche", "umhängetasche", "leather bag", "bag"], glyph: { shape: "square", color: "#8a5a32" }, icon: "items/ledertasche.png", locks: ITEM_LOCKS },
		// clothes and their dyes (engine/commands/clothes.ts); a dyed garment has its own name and picture
		{ key: "leinenkleid", parent: "ding", typeclass: "Gear", name: "Leinenkleid", desc: "Ein langes Kleid aus Leinen, leicht und fest. Man kann es färben.", aliases: ["kleid", "linen dress", "dress"], glyph: { shape: "square", color: "#e6dcc4" }, icon: "items/leinenkleid.png", locks: ITEM_LOCKS },
		{ key: "leinenhemd", parent: "ding", typeclass: "Gear", name: "Leinenhemd", desc: "Ein weites Hemd aus Leinen. Man kann es färben.", aliases: ["hemd", "linen shirt", "shirt"], glyph: { shape: "square", color: "#e6dcc4" }, icon: "items/leinenhemd.png", locks: ITEM_LOCKS },
		{ key: "leinenhose", parent: "ding", typeclass: "Gear", name: "Leinenhose", desc: "Eine feste Hose aus Leinen. Man kann sie färben.", aliases: ["hose", "linen trousers", "trousers", "pants"], glyph: { shape: "square", color: "#e6dcc4" }, icon: "items/leinenhose.png", locks: ITEM_LOCKS },
		{ key: "samen-waid", parent: "ding", typeclass: "Seed", name: "Waidsamen", desc: "Dunkle Schoten mit den Samen des Färberwaids.", aliases: ["woad seeds"], glyph: { shape: "circle", color: "#3a3a5a" }, icon: "items/samen-waid.png", locks: ITEM_LOCKS },
		{ key: "waid", parent: "ding", typeclass: "Produce", name: "Färberwaid", desc: "Bläulich grüne Blätter mit gelben Blüten. Daraus wird blaue Farbe.", aliases: ["waid", "woad"], glyph: { shape: "circle", color: "#6a9a8a" }, icon: "items/waid.png", locks: ITEM_LOCKS },
		{ key: "samen-krapp", parent: "ding", typeclass: "Seed", name: "Krappsamen", desc: "Kleine runde, dunkle Samen des Färberkrapps.", aliases: ["madder seeds"], glyph: { shape: "circle", color: "#4a2a2a" }, icon: "items/samen-krapp.png", locks: ITEM_LOCKS },
		{ key: "krapp", parent: "ding", typeclass: "Produce", name: "Färberkrapp", desc: "Lange rote Wurzeln. Daraus wird rote Farbe.", aliases: ["krapp", "madder"], glyph: { shape: "circle", color: "#a8402a" }, icon: "items/krapp.png", locks: ITEM_LOCKS },
		{ key: "samen-faerberkamille", parent: "ding", typeclass: "Seed", name: "Färberkamillensamen", desc: "Feine helle Samen der Färberkamille.", aliases: ["färberkamillensamen", "dyer's chamomile seeds", "dyers chamomile seeds"], glyph: { shape: "circle", color: "#e8d890" }, icon: "items/samen-faerberkamille.png", locks: ITEM_LOCKS },
		{ key: "faerberkamille", parent: "ding", typeclass: "Produce", name: "Färberkamille", desc: "Leuchtend gelbe Blüten. Daraus wird gelbe Farbe.", aliases: ["färberkamillen", "dyer's chamomile", "dyers chamomile"], glyph: { shape: "circle", color: "#f0c020" }, icon: "items/faerberkamille.png", locks: ITEM_LOCKS },
		{ key: "farbe-blau", parent: "ding", typeclass: "Gear", name: "Blaue Farbe", desc: "Ein Topf blaue Farbe aus Färberwaid. Damit färbt man Kleidung.", aliases: ["blaue farbe", "blue dye"], glyph: { shape: "circle", color: "#3a5fa8" }, icon: "items/farbe-blau.png", locks: ITEM_LOCKS },
		{ key: "farbe-rot", parent: "ding", typeclass: "Gear", name: "Rote Farbe", desc: "Ein Topf rote Farbe aus Färberkrapp. Damit färbt man Kleidung.", aliases: ["rote farbe", "red dye"], glyph: { shape: "circle", color: "#b03a2c" }, icon: "items/farbe-rot.png", locks: ITEM_LOCKS },
		{ key: "farbe-gelb", parent: "ding", typeclass: "Gear", name: "Gelbe Farbe", desc: "Ein Topf gelbe Farbe aus Färberkamille. Damit färbt man Kleidung.", aliases: ["gelbe farbe", "yellow dye"], glyph: { shape: "circle", color: "#e0b030" }, icon: "items/farbe-gelb.png", locks: ITEM_LOCKS },
		{ key: "lederstiefel", parent: "ding", typeclass: "Gear", name: "Lederstiefel", desc: "Ein Paar feste Stiefel aus Leder, gut für Klippen und nassen Sand.", aliases: ["stiefel", "leather boots", "boots"], glyph: { shape: "square", color: "#6a4428" }, icon: "items/lederstiefel.png", locks: ITEM_LOCKS },
		{ key: "kueken", parent: "ding", typeclass: "Livestock", name: "Küken", desc: "Ein flaumiges gelbes Küken. Im Hühnerstall wächst es in drei Tagen zum Huhn heran; bis dahin legt es nichts.", aliases: ["küken", "kueken", "kücken", "chick", "chicks"], glyph: { shape: "circle", color: "#f0d050" }, icon: "items/kueken.png", turns: { afterMs: 3 * 24 * 3600_000, into: "huhn" }, locks: ITEM_LOCKS },
		{ key: "gruenabfall", parent: "ding", typeclass: "Produce", name: "Grünabfall", desc: "Gras, Unkraut und welkes Grün. Auf dem Kompost wird guter Dünger daraus.", aliases: ["grünabfälle", "gruenabfall", "grasschnitt", "abfall", "green waste", "grass cuttings"], glyph: { shape: "circle", color: "#7f9a4a" }, icon: "items/gruenabfall.png", locks: ITEM_LOCKS },
		{ key: "superduenger", parent: "ding", typeclass: "Produce", name: "Superdünger", desc: "Reifer, dunkler Kompost, der nach Wald riecht. Auf dem Beet wächst alles schneller und braucht seltener Wasser, auf dem Acker verdoppelt er die Ernte.", aliases: ["superduenger", "komposterde", "super fertiliser", "ripe compost"], glyph: { shape: "circle", color: "#4a3424" }, icon: "items/superduenger.png", locks: ITEM_LOCKS },
		{ key: "kraftfutter", parent: "ding", typeclass: "Produce", name: "Kraftfutter", desc: "Hafer und Rüben, geschrotet und gemischt. Ein Stück macht ein Tier sieben Tage satt.", aliases: ["strong feed", "tierfutter"], glyph: { shape: "circle", color: "#c89a5a" }, icon: "items/kraftfutter.png", locks: ITEM_LOCKS },
		{ key: "ferkel", parent: "ding", typeclass: "Livestock", name: "Ferkel", desc: "Ein kleines rosa Ferkel. Im Gehege wächst es in drei Tagen zum Schwein heran; bis dahin findet es nichts.", aliases: ["ferkel", "ferkelchen", "piglet", "piglets"], glyph: { shape: "circle", color: "#f2b8b4" }, icon: "items/ferkel.png", turns: { afterMs: 3 * 24 * 3600_000, into: "schwein" }, locks: ITEM_LOCKS },
		{ key: "festessen", parent: "ding", typeclass: "Produce", name: "Festessen", desc: "Eine Platte für ein ganzes Fest: Braten, Brot und Bier. Es macht für einen ganzen Tag satt.", aliases: ["festmahl", "festschmaus", "feast"], glyph: { shape: "square", color: "#c88a3a" }, icon: "items/festessen.png", turns: { afterMs: 14 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		// pigs root in the pen and turn up truffles (animals below)
		{ key: "schwein", parent: "ding", typeclass: "Livestock", name: "Schwein", desc: "Ein rosa Hausschwein mit Ringelschwanz. Es frisst Kartoffeln und Rüben und wühlt im Gehege den Boden um; dabei findet es ab und zu eine Trüffel.", aliases: ["schweine", "sau", "säue", "saeue", "pig", "pigs", "swine"], glyph: { shape: "circle", color: "#e8a0a0" }, icon: "items/schwein.png", locks: ITEM_LOCKS },
		{ key: "trueffel", parent: "ding", typeclass: "Produce", name: "Trüffel", desc: "Eine knollige schwarze Trüffel, die ein Schwein aus dem Boden gewühlt hat. Sie duftet stark, Köche zahlen viel dafür.", aliases: ["trüffeln", "trueffeln", "truffle", "truffles"], glyph: { shape: "circle", color: "#4a3428" }, icon: "items/trueffel.png", locks: ITEM_LOCKS },
		{ key: "ziege", parent: "ding", typeclass: "Livestock", name: "Ziege", desc: "Eine neugierige Ziege mit Bart. Sie gibt jeden Tag Milch und frisst fast alles.", aliases: ["ziegen", "geiß", "geiss", "goat"], glyph: { shape: "circle", color: "#a89a80" }, icon: "items/ziege.png", locks: ITEM_LOCKS },
		{ key: "ei", parent: "ding", typeclass: "Produce", name: "Ei", desc: "Ein braunes Ei, noch warm aus dem Nest.", aliases: ["eier", "egg", "eggs"], glyph: { shape: "circle", color: "#e8d0a8" }, icon: "items/ei.png", locks: ITEM_LOCKS },
		{ key: "wolle", parent: "ding", typeclass: "Produce", name: "Wolle", desc: "Ein Knäuel geschorener Wolle, fettig und warm.", aliases: ["schafwolle", "wool"], glyph: { shape: "circle", color: "#f0ece0" }, icon: "items/wolle.png", locks: ITEM_LOCKS },
		{ key: "milch", parent: "ding", typeclass: "Produce", name: "Milch", desc: "Eine Kanne frische Milch.", aliases: ["ziegenmilch", "kanne milch", "krug", "milk"], glyph: { shape: "square", color: "#f4f1e8" }, icon: "items/milch.png", locks: ITEM_LOCKS },
		{ key: "ente", parent: "ding", typeclass: "Livestock", name: "Ente", desc: "Eine schnatternde Ente mit grünem Spiegel. Sie legt Eier und frisst Tang wie ein Huhn.", aliases: ["enten", "duck"], glyph: { shape: "circle", color: "#6a8a5a" }, icon: "items/ente.png", locks: ITEM_LOCKS },
		{ key: "gans", parent: "ding", typeclass: "Livestock", name: "Gans", desc: "Eine weiße Gans, wachsam und laut. Wo Gänse sind, kommt kein Hase unbemerkt an die Beete.", aliases: ["gänse", "gaense", "goose"], glyph: { shape: "circle", color: "#f0ece0" }, icon: "items/gans.png", locks: ITEM_LOCKS },
		// bees (animals below): a colony lives in a hive, eats flowers and gives honey, now and then wax
		// the fish pond: young fish to put in (Gesa sells them), the fish one angles for, and what the hearth makes of them
		{ key: "setzkarpfen", parent: "ding", typeclass: "Livestock", name: "Setzkarpfen", desc: "Ein junger Karpfen in einem Eimer Wasser. Im Fischteich lebt er weiter und bekommt Nachwuchs.", aliases: ["young carp"], glyph: { shape: "diamond", color: "#8a7a3a" }, icon: "items/setzkarpfen.png", locks: ITEM_LOCKS },
		{ key: "setzforelle", parent: "ding", typeclass: "Livestock", name: "Setzforelle", desc: "Eine junge Bachforelle in einem Eimer mit kühlem Wasser. Im Fischteich lebt sie weiter und bekommt Nachwuchs.", aliases: ["setzforellen", "young trout"], glyph: { shape: "diamond", color: "#9a8a5a" }, icon: "items/setzforelle.png", locks: ITEM_LOCKS },
		{ key: "karpfen", parent: "ding", typeclass: "Produce", name: "Karpfen", desc: "Ein kräftiger Karpfen aus dem Fischteich, golden geschuppt.", aliases: ["carp"], glyph: { shape: "diamond", color: "#a8863a" }, icon: "items/karpfen.png", locks: ITEM_LOCKS },
		{ key: "forelle", parent: "ding", typeclass: "Produce", name: "Forelle", desc: "Eine Bachforelle aus dem Fischteich mit roten Tupfen an den Seiten.", aliases: ["forellen", "bachforelle", "trout"], glyph: { shape: "diamond", color: "#a89a6a" }, icon: "items/forelle.png", locks: ITEM_LOCKS },
		{ key: "grillkarpfen", parent: "ding", typeclass: "Produce", name: "Grillkarpfen", desc: "Ein Karpfen vom Grill, außen knusprig, innen zart.", aliases: ["gegrillter karpfen", "grilled carp"], glyph: { shape: "diamond", color: "#b0702a" }, icon: "items/grillkarpfen.png", turns: { afterMs: 14 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		{ key: "grillforelle", parent: "ding", typeclass: "Produce", name: "Grillforelle", desc: "Eine Forelle vom Grill mit krosser Haut.", aliases: ["grillforellen", "gegrillte forelle", "grilled trout"], glyph: { shape: "diamond", color: "#a8642a" }, icon: "items/grillforelle.png", turns: { afterMs: 14 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		{ key: "bienenvolk", parent: "ding", typeclass: "Livestock", name: "Bienenvolk", desc: "Ein Korb voller summender Bienen. Sie fliegen auf Blumen und machen daraus Honig.", aliases: ["bienenvölker", "bienenvoelker", "bienen", "biene", "volk", "bees", "bee colony", "colony"], glyph: { shape: "circle", color: "#d8a83a" }, icon: "items/bienenvolk.png", locks: ITEM_LOCKS },
		{ key: "honig", parent: "ding", typeclass: "Produce", name: "Honig", desc: "Ein Topf goldener Honig, dick und süß. Er macht satt und hält ewig.", aliases: ["honigtopf", "honey"], glyph: { shape: "circle", color: "#e8a830" }, icon: "items/honig.png", locks: ITEM_LOCKS },
		{ key: "wachs", parent: "ding", typeclass: "Produce", name: "Wachs", desc: "Ein Klumpen gelbes Bienenwachs. Daraus zieht man Kerzen.", aliases: ["bienenwachs", "wax", "beeswax"], glyph: { shape: "square", color: "#e8d070" }, icon: "items/wachs.png", locks: ITEM_LOCKS },
		{ key: "kerze", parent: "ding", typeclass: "Produce", name: "Kerze", desc: "Eine Bienenwachskerze mit einem Docht aus Leinen. Die Kapelle nimmt sie als Opfergabe, Marta kauft sie.", aliases: ["kerzen", "candle", "candles"], glyph: { shape: "square", color: "#f4e8b0" }, icon: "items/kerze.png", locks: ITEM_LOCKS },
		{ key: "daunen", parent: "ding", typeclass: "Produce", name: "Daunen", desc: "Eine Handvoll weicher Gänsedaunen.", aliases: ["daune", "federn", "down"], glyph: { shape: "circle", color: "#f4f1e8" }, icon: "items/daunen.png", locks: ITEM_LOCKS },
		{ key: "tuch", parent: "ding", typeclass: "Gear", name: "Tuch", desc: "Ein Stück gewebtes Wolltuch, dicht und warm.", aliases: ["wolltuch", "stoff", "cloth"], glyph: { shape: "square", color: "#8a6a9a" }, icon: "items/tuch.png", locks: ITEM_LOCKS },
		{ key: "decke", parent: "ding", typeclass: "Gear", name: "Daunendecke", desc: "Eine Decke aus Wolltuch, mit Daunen gefüllt. Ein Schatz für jede Aussteuer.", aliases: ["down quilt", "bettdecke", "blanket"], glyph: { shape: "square", color: "#c8b0d8" }, icon: "items/decke.png", locks: ITEM_LOCKS },
		{ key: "kissen", parent: "ding", typeclass: "Gear", name: "Federkissen", desc: "Ein Kissen aus Wolltuch, mit Hühner- und Entenfedern gestopft.", aliases: ["kopfkissen", "feather pillow", "pillow", "cushion"], glyph: { shape: "square", color: "#e8e0f0" }, icon: "items/kissen.png", locks: ITEM_LOCKS },
		{ key: "kaese", parent: "ding", typeclass: "Produce", name: "Käse", desc: "Ein kleiner Laib Ziegenkäse, am Herd der Hütte gemacht.", aliases: ["käse", "ziegenkäse", "cheese"], glyph: { shape: "circle", color: "#e8c870" }, icon: "items/kaese.png", locks: ITEM_LOCKS },
		{ key: "hund", parent: "ding", typeclass: "Livestock", name: "Hund", desc: "Ein zotteliger Hofhund. Er wacht über den ganzen Raum: Solange er satt ist, kommen kein Hase an die Beete, kein Reh an die Äcker und kein Fuchs in den Hühnerstall. Neben einem deiner Bauten lässt „einstallen hund“ ihn dort wachen, „ausstallen hund“ nimmt ihn wieder mit. Er frisst Eier, Brot, Käse und Milch; „füttere hund“ (jeder darf) macht ihn einen Tag satt, bis zu zwei Wochen im Voraus. „wache“ zeigt, wer im Raum wacht.", aliases: ["hunde", "hofhund", "dog"], glyph: { shape: "circle", color: "#8a6a4a" }, icon: "items/hund.png", locks: ITEM_LOCKS },
		{ key: "katze", parent: "ding", typeclass: "Livestock", name: "Katze", desc: "Eine getigerte Katze. Sie hält die Mäuse von jeder Truhe im Raum fern, solange sie satt ist: Korn, Mehl, Brot und Käse bleiben dann ganz. Neben einem deiner Bauten lässt „einstallen katze“ sie dort wachen, „ausstallen katze“ nimmt sie wieder mit. Sie frisst Milch, Eier und Käse; „füttere katze“ (jeder darf) macht sie einen Tag satt, bis zu zwei Wochen im Voraus. „wache“ zeigt, wer im Raum wacht.", aliases: ["katzen", "kater", "cat"], glyph: { shape: "circle", color: "#c8904a" }, icon: "items/katze.png", locks: ITEM_LOCKS },
		// step 5: stone, rubble on the beaches and in quantity from a quarry; what a workshop makes
		{ key: "stein", parent: "ding", typeclass: "Stone", name: "Stein", desc: "Ein grauer Brocken, schwer und kantig. Geröll vom Hang, oder frisch aus dem Steinbruch.", aliases: ["steine", "brocken", "geröll", "stone", "rock"], glyph: { shape: "diamond", color: "#8d8f93" }, icon: "items/stein.png", locks: ITEM_LOCKS },
		{ key: "spitzhacke", parent: "ding", typeclass: "Tool", name: "Spitzhacke", desc: "Ein spitzer Stein an einem festen Stiel, mit Tangseil gezurrt. Damit bricht man Stein.", aliases: ["hacke", "pickaxe", "pick"], glyph: { shape: "diamond", color: "#77797d" }, icon: "items/spitzhacke.png", locks: ITEM_LOCKS, wear: 6 },
		{ key: "lehm", parent: "ding", typeclass: "Stone", name: "Lehm", desc: "Ein feuchter Klumpen aus der Lehmgrube, schwer und zäh.", aliases: ["klumpen", "clay"], glyph: { shape: "diamond", color: "#a9774d" }, icon: "items/lehm.png", locks: ITEM_LOCKS },
		{ key: "ziegel", parent: "ding", typeclass: "Stone", name: "Ziegel", desc: "Ein gebrannter Ziegel, hart und rot.", aliases: ["ziegelstein", "backstein", "brick"], glyph: { shape: "square", color: "#b4553a" }, icon: "items/ziegel.png", locks: ITEM_LOCKS },
		{ key: "bohle", parent: "ding", typeclass: "Gear", name: "Bohle", desc: "Ein gerade geschnittenes Brett aus Treibholz.", aliases: ["brett", "plank", "board"], glyph: { shape: "square", color: "#b0895a" }, icon: "items/bohle.png", locks: ITEM_LOCKS },
		{ key: "tauwerk", parent: "ding", typeclass: "Gear", name: "Tauwerk", desc: "Mehrere Tangseile zu einem starken Tau geschlagen.", aliases: ["cordage", "tau", "rigging"], glyph: { shape: "square", color: "#55794a" }, icon: "items/tauwerk.png", locks: ITEM_LOCKS },
		{ key: "gehaeuse", parent: "ding", typeclass: "Gear", name: "Gehäuse", desc: "Ein Kasten aus Bohlen, an den Ecken mit Stein beschwert. Er ist ein Teil der Automaten, die noch kommen; bis dahin lässt er sich für nichts verwenden.", aliases: ["gehäuse", "kasten", "casing"], glyph: { shape: "square", color: "#8f7048" }, icon: "items/gehaeuse.png", locks: ITEM_LOCKS },
		{ key: "mausefalle", parent: "ding", typeclass: "Gear", name: "Mausefalle", desc: "Ein Brettchen mit Bügel aus Muschelschale. In einer Truhe fängt sie jede Maus, die an das Korn will.", aliases: ["falle", "mousetrap", "trap"], glyph: { shape: "square", color: "#a08060" }, icon: "items/mausefalle.png", locks: ITEM_LOCKS },
		{ key: "wechsel", parent: "ding", typeclass: "Item", name: "Wechsel", desc: "Ein gesiegeltes Papier des Kontors. Die Münzen, die es nennt, zahlt jedes Kontor dem aus, der es bringt.", aliases: ["wechsel", "wechselbrief", "bill", "note"], glyph: { shape: "square", color: "#e8dcb0" }, icon: "items/wechsel.png", locks: ITEM_LOCKS },
		{ key: "kette", parent: "ding", typeclass: "Gem", name: "Bernsteinkette", desc: "Bernstein und Muscheln an einem Tangseil. Ein Schmuckstück für Kupferhafen.", aliases: ["amber necklace", "halskette", "necklace"], glyph: { shape: "diamond", color: "#ffb347" }, icon: "items/kette.png", locks: ITEM_LOCKS },
		// trees (docs/siedeln.en.md "Bäume", trees below): their seeds from the wild trees, the axe that fells them, the log
		// (it stands for driftwood: every recipe, site and fire takes it as such), the fruit and what is made of it
		{ key: "scheit", parent: "ding", typeclass: "Driftwood", stands: "treibholz", name: "Scheit", desc: "Ein gespaltenes Stück Holz von einem gefällten Baum. Es zählt überall wie Treibholz.", aliases: ["scheite", "holzscheit", "holzscheite", "holz", "treibholz", "log", "logs"], glyph: { shape: "square", color: "#a0703a" }, icon: "items/scheit.png", locks: ITEM_LOCKS },
		{ key: "axt", parent: "ding", typeclass: "Tool", name: "Axt", desc: "Ein geschliffener Stein an einem langen Stiel, mit Tangseil gezurrt. Damit fällt man einen Baum.", aliases: ["äxte", "aexte", "beil", "axe"], glyph: { shape: "diamond", color: "#8a7a6a" }, icon: "items/axt.png", locks: ITEM_LOCKS, wear: 6 },
		// what the workshop makes of planks (docs/siedeln.en.md "Trees"): a barrel and a crate keep things fresh in a chest, a table
		// makes a meal inside sate longer, shutters hold a building when its term runs out
		{ key: "fass", parent: "ding", typeclass: "Gear", name: "Fass", desc: "Ein Fass aus Bohlen, mit Tauwerk gebunden. In einer Truhe hält es Saft, Suppe und Fleisch doppelt so lange frisch.", aliases: ["fässer", "faesser", "faß", "barrel"], glyph: { shape: "circle", color: "#8a5a2e" }, icon: "items/fass.png", locks: ITEM_LOCKS },
		{ key: "obstkiste", parent: "ding", typeclass: "Gear", name: "Obstkiste", desc: "Eine luftige Kiste aus Bohlen. In einer Truhe hält sie Äpfel und Birnen doppelt so lange frisch.", aliases: ["obstkisten", "kiste", "crate", "fruit crate"], glyph: { shape: "square", color: "#b08a50" }, icon: "items/obstkiste.png", locks: ITEM_LOCKS },
		{ key: "speiseschrank", parent: "ding", typeclass: "Gear", name: "Speiseschrank", desc: "Ein Schrank aus Bohlen mit Gaze vor den Türen. In einer Truhe hält er Braten, Gebackenes und andere gekochte Speisen doppelt so lange frisch.", aliases: ["speiseschränke", "schrank", "cupboard", "food cupboard", "larder"], glyph: { shape: "square", color: "#a87a4a" }, icon: "items/speiseschrank.png", locks: ITEM_LOCKS },
		{ key: "tisch", parent: "ding", typeclass: "Gear", name: "Tisch", desc: "Ein Tisch aus Bohlen. Liegt er in der Truhe eines Hauses, macht ein Essen darin ein Viertel länger satt.", aliases: ["tische", "table"], glyph: { shape: "square", color: "#9a6a3a" }, icon: "items/tisch.png", locks: ITEM_LOCKS },
		{ key: "fensterlaeden", parent: "ding", typeclass: "Gear", name: "Fensterläden", desc: "Zwei Läden aus Bohlen. In der Truhe eines Baus halten sie ihn, wenn seine Zeit abläuft, noch einmal halb so lange; dann sind sie verbraucht.", aliases: ["fensterladen", "laeden", "läden", "shutters"], glyph: { shape: "square", color: "#6a8a5a" }, icon: "items/fensterlaeden.png", locks: ITEM_LOCKS },
		{ key: "samen-birke", parent: "ding", typeclass: "Seed", name: "Birkensamen", desc: "Winzige geflügelte Samen einer Birke. Mit einem Spaten gepflanzt wächst daraus ein Baum.", aliases: ["birkensame", "birke", "birch seeds"], glyph: { shape: "circle", color: "#d8d0b0" }, icon: "items/samen-birke.png", locks: ITEM_LOCKS },
		{ key: "weidensteckling", parent: "ding", typeclass: "Seed", name: "Weidensteckling", desc: "Ein frisch geschnittener Weidenzweig. In feuchte Erde gesteckt, schlägt er Wurzeln und wird eine Kopfweide.", aliases: ["weidenstecklinge", "steckling", "stecklinge", "weide", "kopfweide", "willow cutting"], glyph: { shape: "diamond", color: "#9ab86a" }, icon: "items/weidensteckling.png", locks: ITEM_LOCKS },
		{ key: "apfelkern", parent: "ding", typeclass: "Seed", name: "Apfelkerne", desc: "Ein paar braune Kerne aus einem Apfel. Gepflanzt wächst daraus ein Apfelbaum.", aliases: ["apfelkern", "kerne", "apfelbaum", "apple seeds"], glyph: { shape: "circle", color: "#6a4020" }, icon: "items/apfelkern.png", locks: ITEM_LOCKS },
		{ key: "birnenkern", parent: "ding", typeclass: "Seed", name: "Birnenkerne", desc: "Ein paar dunkle Kerne aus einer Birne. Gepflanzt wächst daraus ein Birnbaum.", aliases: ["birnenkern", "birnbaum", "pear seeds"], glyph: { shape: "circle", color: "#4a3018" }, icon: "items/birnenkern.png", locks: ITEM_LOCKS },
		{ key: "eichel", parent: "ding", typeclass: "Seed", name: "Eichel", desc: "Eine glänzende Eichel in ihrem Hütchen. Schweine fressen sie gern; gepflanzt wird eine Eiche daraus, langsam.", aliases: ["eicheln", "eiche", "acorn", "acorns"], glyph: { shape: "circle", color: "#9a7a3a" }, icon: "items/eichel.png", locks: ITEM_LOCKS },
		{ key: "apfel", parent: "ding", typeclass: "Produce", name: "Apfel", desc: "Ein rotbackiger Apfel, knackig und ein wenig sauer.", aliases: ["äpfel", "aepfel", "apple", "apples"], glyph: { shape: "circle", color: "#d8402a" }, icon: "items/apfel.png", turns: { afterMs: 7 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		{ key: "birne", parent: "ding", typeclass: "Produce", name: "Birne", desc: "Eine gelbe Birne, saftig und süß.", aliases: ["birnen", "pear", "pears"], glyph: { shape: "circle", color: "#c8c040" }, icon: "items/birne.png", turns: { afterMs: 14 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		{ key: "apfelsaft", parent: "ding", typeclass: "Produce", name: "Apfelsaft", desc: "Ein Krug trüber Apfelsaft, frisch gepresst.", aliases: ["saft", "apple juice", "juice"], glyph: { shape: "circle", color: "#e0b040" }, icon: "items/apfelsaft.png", turns: { afterMs: 10 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		{ key: "birnensaft", parent: "ding", typeclass: "Produce", name: "Birnensaft", desc: "Ein Krug süßer Birnensaft.", aliases: ["pear juice"], glyph: { shape: "circle", color: "#d8d070" }, icon: "items/birnensaft.png", turns: { afterMs: 10 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		// new plants and what is made of them (docs/handel-plan-2026-12-29.en.md, plants and the nature book)
		{ key: "samen-tomate", parent: "ding", typeclass: "Seed", name: "Tomatensamen", desc: "Flache, blasse Samen mit feinen Härchen.", aliases: ["tomato seeds", "tomatensame"], glyph: { shape: "circle", color: "#e8d8a0" }, icon: "items/samen-tomate.png", locks: ITEM_LOCKS },
		{ key: "tomate", parent: "ding", typeclass: "Produce", name: "Tomate", desc: "Eine rote, reife Tomate. Sie duftet nach Sommer.", aliases: ["tomaten", "tomato", "tomatoes"], glyph: { shape: "circle", color: "#d83a2a" }, icon: "items/tomate.png", turns: { afterMs: 7 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		{ key: "samen-kamille", parent: "ding", typeclass: "Seed", name: "Kamillensamen", desc: "Samen, so fein wie Staub.", aliases: ["chamomile seeds"], glyph: { shape: "circle", color: "#f0e8c0" }, icon: "items/samen-kamille.png", locks: ITEM_LOCKS },
		{ key: "kamille", parent: "ding", typeclass: "Produce", name: "Kamille", desc: "Kleine weiße Blüten mit gelber Mitte. Man trinkt sie als Tee.", aliases: ["kamillen", "kamillenblüten", "chamomile"], glyph: { shape: "circle", color: "#f4f0e0" }, icon: "items/kamille.png", locks: ITEM_LOCKS },
		{ key: "samen-minze", parent: "ding", typeclass: "Seed", name: "Minzsamen", desc: "Winzige braune Samen der Minze.", aliases: ["minzesamen", "mint seeds"], glyph: { shape: "circle", color: "#7a5a3a" }, icon: "items/samen-minze.png", locks: ITEM_LOCKS },
		{ key: "minze", parent: "ding", typeclass: "Produce", name: "Minze", desc: "Ein Bund Minze. Zerreibt man ein Blatt, riecht die ganze Hand danach.", aliases: ["minzen", "pfefferminze", "mint"], glyph: { shape: "circle", color: "#5aa860" }, icon: "items/minze.png", locks: ITEM_LOCKS },
		{ key: "samen-schnittlauch", parent: "ding", typeclass: "Seed", name: "Schnittlauchsamen", desc: "Kleine schwarze, kantige Samen.", aliases: ["chive seeds"], glyph: { shape: "circle", color: "#3a3a40" }, icon: "items/samen-schnittlauch.png", locks: ITEM_LOCKS },
		{ key: "schnittlauch", parent: "ding", typeclass: "Produce", name: "Schnittlauch", desc: "Ein Bund dünner grüner Röhren, scharf und frisch.", aliases: ["chives"], glyph: { shape: "circle", color: "#4f9a48" }, icon: "items/schnittlauch.png", locks: ITEM_LOCKS },
		{ key: "erbse", parent: "ding", typeclass: "Produce", name: "Erbse", desc: "Eine Schote voll runder grüner Erbsen. Man isst sie, oder man sät sie.", aliases: ["erbsen", "pea", "peas"], glyph: { shape: "circle", color: "#7cc054" }, icon: "items/erbse.png", locks: ITEM_LOCKS },
		{ key: "bohne", parent: "ding", typeclass: "Produce", name: "Buschbohne", desc: "Eine lange grüne Bohne. Man kocht sie, oder man lässt sie reifen und sät sie.", aliases: ["buschbohnen", "bohne", "bohnen", "bean", "beans"], glyph: { shape: "circle", color: "#5a9a3c" }, icon: "items/bohne.png", locks: ITEM_LOCKS },
		{ key: "sanddornkern", parent: "ding", typeclass: "Seed", name: "Sanddornkerne", desc: "Glänzende braune Kerne. Gepflanzt wächst daraus ein Sanddorn.", aliases: ["sanddornkern", "sea buckthorn seeds"], glyph: { shape: "circle", color: "#5a3a24" }, icon: "items/sanddornkern.png", locks: ITEM_LOCKS },
		{ key: "sanddorn", parent: "ding", typeclass: "Produce", name: "Sanddornbeeren", desc: "Leuchtend orange Beeren, sehr sauer und sehr gesund.", aliases: ["sanddorn", "sanddornbeere", "sea buckthorn", "sea buckthorn berries"], glyph: { shape: "circle", color: "#f08a1c" }, icon: "items/sanddorn.png", turns: { afterMs: 7 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		{ key: "kornelkern", parent: "ding", typeclass: "Seed", name: "Kornelkerne", desc: "Harte längliche Kerne. Gepflanzt wächst daraus eine Kornelkirsche.", aliases: ["kornelkern", "kornelkirschkern", "kornelkirschkerne", "cornel stones"], glyph: { shape: "circle", color: "#c8a878" }, icon: "items/kornelkern.png", locks: ITEM_LOCKS },
		{ key: "kornelkirsche", parent: "ding", typeclass: "Produce", name: "Kornelkirsche", desc: "Eine längliche dunkelrote Frucht. Reif schmeckt sie süß und sauer zugleich.", aliases: ["kornelkirschen", "kornelle", "cornelian cherry", "cornelian cherries"], glyph: { shape: "circle", color: "#a81c2c" }, icon: "items/kornelkirsche.png", turns: { afterMs: 7 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		{ key: "kraeutertee", parent: "ding", typeclass: "Produce", name: "Kräutertee", desc: "Eine Kanne heißer Tee aus Kamille und Minze.", aliases: ["kräutertee", "tee", "herbal tea", "tea"], glyph: { shape: "circle", color: "#c8b04a" }, icon: "items/kraeutertee.png", turns: { afterMs: 7 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		{ key: "tomatensuppe", parent: "ding", typeclass: "Produce", name: "Tomatensuppe", desc: "Eine Schüssel Tomatensuppe mit Schnittlauch darauf.", aliases: ["tomatensuppen", "tomato soup"], glyph: { shape: "circle", color: "#d8502c" }, icon: "items/tomatensuppe.png", turns: { afterMs: 7 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		{ key: "erbsensuppe", parent: "ding", typeclass: "Produce", name: "Erbsensuppe", desc: "Eine Schüssel dicke grüne Erbsensuppe. Sie macht lange satt.", aliases: ["erbsensuppen", "pea soup"], glyph: { shape: "circle", color: "#8aa848" }, icon: "items/erbsensuppe.png", turns: { afterMs: 7 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		{ key: "bohneneintopf", parent: "ding", typeclass: "Produce", name: "Bohneneintopf", desc: "Bohnen und Kartoffeln, lange im Topf gekocht.", aliases: ["bohneneintöpfe", "bean stew"], glyph: { shape: "circle", color: "#8a9a4a" }, icon: "items/bohneneintopf.png", turns: { afterMs: 7 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		{ key: "sanddornsaft", parent: "ding", typeclass: "Produce", name: "Sanddornsaft", desc: "Ein Krug orangeroter Saft, so sauer, dass man die Augen zukneift.", aliases: ["sea buckthorn juice"], glyph: { shape: "circle", color: "#f0962c" }, icon: "items/sanddornsaft.png", turns: { afterMs: 10 * 24 * 3600_000 }, locks: ITEM_LOCKS },
		{ key: "kornelkonfituere", parent: "ding", typeclass: "Produce", name: "Kornelkonfitüre", desc: "Ein Glas dunkelrote Konfitüre aus Kornelkirschen. Sie hält sich lange.", aliases: ["konfitüre", "marmelade", "cornelian jam", "jam"], glyph: { shape: "circle", color: "#8a1828" }, icon: "items/kornelkonfituere.png", locks: ITEM_LOCKS },
		{ key: "apfelkompott", parent: "ding", typeclass: "Produce", name: "Apfelkompott", desc: "Ein Glas gekochter Äpfel. Es hält sich lange.", aliases: ["kompott", "apfelmus", "stewed apples", "apple compote", "compote"], glyph: { shape: "circle", color: "#e8c070" }, icon: "items/apfelkompott.png", locks: ITEM_LOCKS },
		{ key: "birnenkompott", parent: "ding", typeclass: "Produce", name: "Birnenkompott", desc: "Ein Glas gekochter Birnen. Es hält sich lange.", aliases: ["stewed pears", "pear compote"], glyph: { shape: "circle", color: "#e0d890" }, icon: "items/birnenkompott.png", locks: ITEM_LOCKS },
	],
	objects: [
		{ itemId: "treibholz-1", proto: "treibholz", room: "graue-bucht", x: 5, y: 7 },
		{ itemId: "treibholz-2", proto: "treibholz", room: "graue-bucht", x: 17, y: 9 },
		{ itemId: "muschel-1", proto: "muschel", room: "graue-bucht", x: 14, y: 5 },
		{ itemId: "muschel-2", proto: "muschel", room: "klippenpfad", x: 12, y: 5 },
		// a few things in every other room, so a first walk finds something
		...ROOMS.filter((r) => r.roomId !== "graue-bucht" && r.roomId !== "klippenpfad").flatMap((r) => {
			const protos = r.island === "Tangriff" ? ["tang", "muschel", "treibholz"] : r.island === "Kupferhafen" ? ["muschel"] : ["treibholz", "muschel", "tang"];
			return scatter(r.ground, `${r.roomId}/things`, protos.length, ".,", [r.spawn]).map((c, i) => ({ itemId: `${r.roomId}-${i + 1}`, proto: protos[i]!, room: r.roomId, x: c.x, y: c.y }));
		}),
		{ itemId: "hain-bernstein", proto: "bernstein", room: "verlorener-hain", ...near("verlorener-hain", 6, 6) },
		{ itemId: "perlengrund-perle", proto: "perle", room: "perlengrund", ...near("perlengrund", 16, 10) },
	],
	exits: EXITS,
	help: [
		{ key: "intro", category: "Allgemein", text: "Willkommen im Archipel. Ihr haltet hier gemeinsam die Feuer am Brennen, denn wo Licht ist, weicht der Nebel. Sieh dich mit „look“ (schau) um, sprich mit „say“ (sag), geh mit Klicks auf die Karte, den Pfeiltasten oder „go <richtung>“ (geh). Was am Strand liegt, hebst du mit „get <ding>“ (nimm) auf. Alle Befehle gelten auf Englisch und Deutsch. Oben links zeigt die Übersichtskarte alle Inseln. Die ausführliche Hilfe öffnet das „?“ in der Kopfzeile." },
		{ key: "siedeln", category: "Allgemein", text: "Im Licht eines Feuers baut ihr gemeinsam. Einer steckt eine Baustelle ab, alle bringen Material und packen mit an. Bauen im Licht: wo ein Leuchtfeuer brennt, steckt „bau hütte“ neben dir eine Baustelle ab (registrierte Spieler; „bau“ zeigt die Pläne). Alle können liefern („liefere 3 treibholz“, zu viel bleibt bei dir) und mitarbeiten („arbeite“, danach ruhst du eine Weile), aus bis zu zwei Schritten Entfernung. Fehlt nichts mehr, steht der Bau, und an ihm steht, wer mitgebaut hat. „baustelle“ zeigt, was hier fehlt; die rechte Maustaste auf einer Baustelle bietet Liefern und Mitarbeiten an. Gepflasterte Wege, Ausgänge und der Platz am Feuer werden nie zugebaut, und jedes Feuer trägt nur so viele Bauten, wie sein Licht reicht (20 Punkte und 5 mehr für jeden Spieler, der dort in den letzten sieben Tagen eine Baustelle abgesteckt, ein Beet gegraben, einen Acker angelegt oder einen Baum gepflanzt hat, bis 40, dazu 20 mehr mit jeder Epoche der Insel; ein Leuchtturm ab der Stadt gibt seinem Feuer 20 mehr und trägt dessen Licht in die Räume gleich neben seinem, auf derselben Insel: dort kann man dann im Licht beider Feuer bauen, und der Nebel weicht, solange eines brennt; ein Feuer trägt einen Leuchtturm). Du hast höchstens eine offene Baustelle und zusammen 10 Baustellen und Bauten, mehr je weiter die Insel ist (15 im Dorf, 18 in der Stadt, 20 im Netz); Regentonne, Vogelscheuche, Ställe, Gehege, Bienenstock, Straße und Signalfeuer zählen nicht mit. Eine Baustelle ohne Fortschritt verfällt nach einer Woche. Die Hütte hat eine Truhe, die nur dir gehört („truhe“, „verstaue 3 muscheln“ oder „leg die muscheln in die truhe“, „entnimm 2 muscheln“). Hineinlegen geht von überall, bei mehreren Hütten mit Nummer oder Ort („verstaue 3 muscheln in 2“, „verstaue 3 muscheln in die hütte am anleger“); herausnehmen nur neben ihr. Die Truhe nimmt alles auf; du selbst trägst höchstens 1500 Last (Muscheln und Samen ½, Treibholz und Stein 2, Holzbündel und Tiere 4, Rind und Segelboot 8, sonst 1, Münzen nichts; eine Ledertasche trägt 250 mehr). Ein Bau hält 40 bis 60 Tage (Hütte, Ställe, Vogelscheuche und die ersten Bauten 40, Werkstatt, Lager und die Bauten der Stadt 45, Kapelle und Leuchtturm 60, ein Park 120); „repariere“ (etwas Material, je nach Bau, jeder darf helfen) bessert ihn aus. Wer ihn verfallen lässt, hat eine Ruine; was in der Truhe lag, holt „nachlass“ an der Ruine ab (einen Monat lang). „reiß die hütte ab“ gibt die Fläche frei und die Hälfte des Materials zurück, eine aufgegebene Baustelle alles Gelieferte. Nach jedem Arbeitspunkt ruhst du eine Weile (standardmäßig 15 Weltminuten, Essen und Segen kürzen es; der Betreiber stellt es ein)." },
		{ key: "garten", category: "Allgemein", text: "Ein Garten wächst mit der Zeit und will gepflegt werden. Du brauchst einen Spaten, Wasser und das Licht eines Feuers. Mit einem Spaten („craft spaten“: 2 Treibholz, 1 Tangseil) gräbt „umgraben“ neben dir ein Beet um (2×2, registrierte Spieler, höchstens drei, wo ein Feuer brennt). Samen findet „sammle samen“ in der wilden Flora (nicht immer; Strandnelke und Strandkohl fast überall, Dünenrose, Möhre und die Nebelblume nur auf manchen Inseln). „pflanze strandnelke“ setzt einen Samen ins Beet. Wasser gibt die Regentonne („bau regentonne“; „schöpfe“ füllt eine Kanne, sie füllt sich alle acht Stunden um eine, bei Sturmflut ganz); „gieße“ gießt das ganze Beet. Was zu lange trocken steht, welkt; Nebel und Unkraut lassen es langsamer wachsen, „jäte“ zieht Unkraut und Welkes. Reifes holt „ernte“ in die Tasche, mit neuen Samen. „pate <name>“ lässt jemanden, auch einen Gast, dein Beet gießen, jäten und ernten; „pate weg <name>“ beendet es. „beet“ zeigt die Beete hier, „beet aufgeben“ macht deins wieder zu Gras. Ein Beet, das zwei Wochen niemand pflegt, wächst zu. „umgraben zier“ gräbt ein Zierbeet (nur Blumen): reifen dort zwei Sorten nebeneinander, ist bei der Ernte manchmal ein Kreuzungssamen dabei, eine neue Sorte mit eigener Farbe, der ihr Züchter mit „benenne <name>“ einen Namen gibt. „umgraben gemeinschaft“ legt ein Gemeinschaftsbeet an (3×3, eins je Feuer): pflanzen darf jeder mit Konto, gießen, jäten und ernten alle. Samen verkauft die Gärtnerin Gesa am Markt von Kupferhafen. Wo kein Feuer brennt, kommen Hasen aus dem Nebel an die Beete und fressen nach einer Weile: „scheuche hase“ jagt sie fort, ein Zaun („zäune“: 2 Treibholz, 1 Tangseil) oder eine Vogelscheuche („bau vogelscheuche“) schützt dauerhaft. Größer als ein Beet ist der Acker: „help ackerbau“." },
		{ key: "bäume", category: "Allgemein", text: "Bäume wachsen über Tage und stehen dann, bis jemand sie fällt. Ihre Samen findet „sammle samen“, wo wilde Bäume stehen (Birkensamen, Weidenstecklinge, Apfelkerne, Birnenkerne, Eicheln), Gesa am Markt von Kupferhafen verkauft Birkensamen und Weidenstecklinge, und ein Kaufhaus hat einige Baumsamen im Regal; mit einem Spaten setzt „pflanze birkensamen“ einen Baum neben dich, im Licht eines Feuers (ein Feld, ein Lichtpunkt, höchstens acht je Spieler auf einer Insel; er zählt zum Bestand der Insel wie ein Beet). „baum“ zeigt, wie weit sie sind; die Tage zählen auf der zweiten Uhr: eine Birke steht in drei Tagen, ein Apfel- oder Birnbaum in vier, eine Eiche in sieben. „fälle“ fällt deinen ausgewachsenen Baum mit einer Axt („craft axt“): Er gibt Scheite, und ein Scheit zählt überall wie Treibholz; Birke und Kopfweide treiben aus dem Stumpf wieder aus. „ernte baum“ holt Äpfel, Birnen, Eicheln oder schneidet die Ruten der Kopfweide (Scheite und einen Steckling). Am Herd der Hütte wird aus dem Obst Saft („craft apfelsaft“) und Kompott („craft apfelkompott“); alles davon macht satt, und Schweine fressen Eicheln und Äpfel. In der Werkstatt gibt ein Scheit eine ganze Bohle („craft scheitbohle“); aus Bohlen werden Fass, Obstkiste und Speiseschrank (in der Truhe hält sich damit doppelt so lange, was hineingehört: Saft, Suppe und Fleisch, Obst, gekochte Speisen), Tisch (drinnen macht Essen länger satt) und Fensterläden (sie halten einen Bau, wenn seine Zeit abläuft, noch einmal halb so lange)." },
		{ key: "brot", category: "Allgemein", text: "Aus der Ernte wird mehr: aus Korn Mehl, aus Mehl Brot, aus Flachs Leinen. Mühle und Backhaus darf jeder benutzen. Eine Windmühle (erst wenn die Insel ein Dorf ist, „help epochen“; „bau windmühle“: 2×2, 8 Treibholz, 2 Tangseil, 2 Leinen für die Flügel, 16 Arbeit) mahlt Weizen, Gerste und Hafer zu Mehl, eine Stunde je Handvoll. „mahle alle weizen“ schüttet dein Korn hinein (bis 12 auf einmal, drei Säcke je Figur), egal wessen Mühle; was andere vor dir brachten, wird zuerst gemahlen. „mahle“ allein sagt, wie lange sie noch zu tun hat, „abholen“ holt dein fertiges Mehl. Bei Sturmflut auf ihrer Insel dreht sie schneller und mahlt sechs Stunden voraus. Fällt eine Mühle, bevor dein Korn gemahlen ist, holst du es an ihrer Stelle zurück. Im Backhaus („bau backhaus“, erst im Dorf: 6 Treibholz, 6 Muscheln, 1 Tangseil, 12 Arbeit) bäckt „backe brot“ aus 2 Mehl, einer Kanne Wasser und einem Scheit Treibholz drei Brote; backen darf jeder an jedem Backhaus. Aus Flachs spinnt man mit einer Spindel („craft spindel“: 1 Treibholz, 1 Muschel) Leinen: „craft leinen“ (3 Flachs). Brot, Mehl und Leinen kauft Marta am Markt von Kupferhafen, die Auftragstafeln fragen danach." },
		{ key: "ackerbau", category: "Allgemein", text: "Ein Acker ist ein großes Feld für viele Hände. Ihr sät gemeinsam, wartet ein paar Tage und bringt die Ernte zusammen ein. Mit einem Spaten bricht „flur anlegen“ neben dir einen Acker um (4×4, einer je Konto, im Licht eines Feuers, zwei Lichtpunkte). Wer ihn anlegte, wählt die Frucht: „bestelle gerste“ (auch Weizen, Hafer, Kartoffeln, Rüben, Flachs). Dann braucht er Saatgut (4 Stück: Korn ist sein eigenes Saatgut, für Rüben Rübensamen, für Flachs Leinsamen) und 2 Arbeit: jedes „bestelle“ bringt, was du davon trägst, und einen Arbeitspunkt (danach ruhst du eine Weile, wie an der Baustelle). Gerste, Hafer, Rüben- und Leinsamen findet „sammle samen“ in der wilden Flora, Weizen, Hafer und Kartoffeln verkauft Gesa am Markt von Kupferhafen. Nach zwei bis drei Tagen ist der Acker reif und bleibt es zwei Tage: jedes „ernte“ an ihm („ernte flur“, wenn auch ein Beet nah ist) ist ein Arbeitspunkt (8 für einen Acker) und gibt dir deinen Anteil; allein dauert das mit der Ruhe nach jedem Arbeitspunkt knapp zwei Weltstunden, acht Hände bringen ihn auf einmal ein. Danach wird er überreif, und jeder Anteil ist nur noch halb so groß; noch zwei Tage später ist die Frucht verdorben. „flur offen“ lässt jeden mitsäen und -ernten (jeder behält seinen Anteil), „flur zu“ schließt ihn wieder. Fruchtfolge: dieselbe Art (Getreide, Hackfrucht, Rüben, Flachs) zweimal hintereinander macht den Boden müde, er gibt weniger; eine andere Frucht oder drei Tage Brache heilen ihn. „flur“ zeigt die Äcker hier und ihren Boden, „flur aufgeben“ macht deinen wieder zu Gras; ein Acker, an dem zwei Wochen niemand arbeitet, verwildert. Äcker legt man erst an, wenn die Insel ein Dorf ist („help epochen“). Was man aus Korn und Flachs macht: „help brot“; wen die Äcker noch füttern: „help tiere“; wer sonst an ihnen frisst: „help wild“." },
		{ key: "tiere", category: "Allgemein", text: "Tiere leben in einem Stall, Gehege, Bienenstock oder Fischteich, der dir gehört. Du fütterst sie, und sie geben Eier, Milch, Wolle, Daunen, Trüffel oder Honig. Hühner wohnen im Hühnerstall („bau hühnerstall“: 2×1, 4 Treibholz, 1 Tangseil, 6 Arbeit, bis 6 Hühner), Schafe, Ziegen, Enten, Gänse oder Schweine im Gehege („bau gehege“, erst im Dorf: 3×3, 8 Treibholz, 4 Tangseil, 8 Arbeit, bis 4 Tiere einer Art), ab der Stadt auch Rinder (Kühe), Bienenvölker im Bienenstock („bau bienenstock“: 1×1, 2 Treibholz, 2 Tangseil, 4 Arbeit, bis 3 Völker). Bienen fressen Blumen (Strandnelke, Dünenrose und Nebelblume aus dem Zier- oder Gartenbeet, Hopfen aus dem Gartenbeet); satt geben sie alle zwei Tage einen Topf Honig und auf drei Töpfe einen Klumpen Wachs. Honig macht satt, aus 2 Wachs und 1 Leinen zieht „craft kerze“ am Herd einer Hütte zwei Kerzen. Du hast bis zu fünf Ställe. Tiere verkauft Gesa am Markt von Kupferhafen; „einstallen huhn“ bringt eines, das du trägst, in deinen Stall, „ausstallen“ holt eins heraus. „füttere“ (jeder darf) gibt Futter aus deiner Tasche: ein Futter macht ein Tier einen echten Tag satt; vorfüttern geht für bis zu zwei Wochen, die du fort bist. Hühner fressen Tang, Kohl, Möhren und Korn, Enten Tang, Kohl und Korn, Schafe und Gänse Rüben, Hafer, Gerste, Kohl und Tang, Ziegen dazu Möhren, Rinder Hafer, Gerste, Rüben und Kohl, Schweine Kartoffeln, Rüben, Möhren, Kohl, Hafer, Gerste, Eicheln und Äpfel. Satt legen Hühner und Enten jeden Tag ein Ei, eine Ziege gibt jeden Tag Milch, ein Rind zweimal am Tag und auf vier Kannen ein Stück Leder, ein Schaf alle zwei Tage Wolle, eine Gans alle drei Tage Daunen, ein Schwein wühlt alle drei Tage eine Trüffel aus dem Boden; hungrige geben nichts, bis wieder gefüttert wird. Satte Gänse halten Wache: in ihrem Raum kommt kein Hase an die Beete und kein Fuchs in den Stall. Was sonst aus dem Nebel kommt und wer davor schützt: „help wild“. Bis zu drei je Tier warten im Stall: „einsammeln“ (auch „sammle eier“, „melke“, „schere“) holt sie. Zwei satte Tiere einer Art bekommen ab und zu ein Junges, bis der Stall voll ist; bei Hühnern schlüpft ein Küken, bei Schweinen kommt ein Ferkel, die erst heranwachsen. „stall“ zeigt, wie es den Tieren neben dir geht. Was daraus wird: am Webstuhl („bau webstuhl“: 2×1, 6 Treibholz, 2 Tangseil, 8 Arbeit) webt „craft tuch“ aus 3 Wolle mit einer Spindel ein Tuch, „craft decke“ aus 2 Tuch und 3 Daunen eine Daunendecke, „craft kissen“ aus 1 Tuch und 4 Federn (vom Schlachten eines Huhns oder einer Ente) ein Federkissen; am Herd einer Hütte macht „craft käse“ aus 3 Milch und einem Scheit Treibholz einen Käse. Eier, Wolle, Milch und Daunen kauft Gesa, Tuch, Decken, Kissen, Käse und Trüffel Marta, Trüffel auch Kalle (Graue Bucht und Kupferhafen) und Momme in der Krabbenbucht; die Auftragstafeln fragen danach. Schlachten: „schlachte“ neben deinem Stall oder Gehege (mit einem Schlachtmesser aus der Werkstatt oder einem Muschelmesser; das letzte Paar bleibt) gibt Fleisch, Felle, Talg, Schmalz und Knochen, mit einer Metzgerei im Ort ein Stück Fleisch mehr; am Herd einer Hütte und in der Räucherei werden daraus Braten, Suppen, Würste, Speck und Schinken („craft grillhähnchen“, „craft schinken“). Rohes Fleisch verdirbt nach drei Tagen, Gekochtes nach fünf; Geräuchertes und Gepökeltes (mit Salz aus dem Salzgarten, „harke“) hält. Felle gerbt die Gerberei zu Leder, Knochen mahlt die Windmühle zu Knochenmehl, das einen Acker düngt („dünge“). Gesa verkauft Küken und Ferkel, die im Stall in drei Tagen heranwachsen. Wilma am Markt von Kupferhafen kauft Fleisch und verkauft Wurst, Speck und Salz. Mehr im Hilfe-Artikel Tiere." },
		{ key: "wild", category: "Allgemein", text: "Wo kein Feuer brennt, kommen Tiere aus dem Nebel an das, was ihr anbaut und haltet. Sie fressen erst nach einer Weile, du hast also Zeit. Je dichter der Nebel, desto mehr kommt, nachts doppelt so viel. Hasen knabbern an den Beeten, Rehe fressen sich an einem wachsenden Acker satt (er gibt dann weniger, aber nie weniger als gut die Hälfte), Füchse holen fast nur nachts ein Huhn aus dem Stall (nie das letzte), Mäuse nagen an Korn, Mehl, Brot und Käse in der Truhe eines Baus (Hütte, Lagerhaus, Räucherei, Metzgerei) (nie am letzten Stück), Möwen holen sich bei Tag Fisch vom Gestell einer Räucherei (nie den letzten). Wer vorher bis drei Schritte herankommt, jagt das Tier mit „scheuche hase“ (auch reh, fuchs, maus, möwe) fort, und nichts ist verloren. Dauerhaft schützen ein Zaun („zäune“ neben einem Beet: 2 Treibholz, 1 Tangseil; neben deinem Acker: 6 Treibholz, 2 Tangseil; neben deinem Hühnerstall: 3 Treibholz, 1 Tangseil), die Vogelscheuche (Beete und Äcker in drei Feldern) die Mausefalle in der Truhe („craft mausefalle“: 1 Treibholz, 2 Muscheln, 1 Tangseil) und ein Netz über dem Gestell der Räucherei („verstaue netz“ neben ihr). Und Wächter, solange sie satt sind: Gänse halten Hasen und Füchse aus dem ganzen Raum fern, ein Hund Hasen, Rehe und Füchse, eine Katze die Mäuse. Hund und Katze verkauft Gesa; „einstallen hund“ lässt ihn an einem deiner Bauten wachen, „füttere hund“ (jeder darf; Hunde fressen Eier, Brot, Käse und Milch, Katzen Milch, Eier und Käse) macht ihn einen Tag satt, „ausstallen hund“ nimmt ihn wieder mit. „wache“ zeigt, wer im Raum wacht." },
		{ key: "epochen", category: "Allgemein", text: "Eine Insel wächst durch das, was auf ihr steht. Sind genug Hütten, Beete und Felder da, öffnen sich neue Baupläne. Jede Insel steht auf einer Stufe, erst Fischerdorf, dann Dorf, Stadt und Netz. Sie zählt ihren gehaltenen Bestand: jeden Bau, jedes Beet, jeden Acker, jeden gepflanzten Baum und jede fertige Straße, die noch stehen, mit so vielen Punkten, wie sie vom Licht eines Feuers nehmen (Hütte, Beet, Baum, Hühnerstall, Bienenstock, Regentonne, Vogelscheuche, Steg, Webstuhl je 1; Acker, Gemeinschaftsbeet, fertige Straße, Windmühle, Backhaus, Gehege, Lehmgrube, Räucherei, Metzgerei, Salzgarten, Gewächshaus, Signalfeuer je 2; Lagerhaus, Steinbruch, Ziegelei, Kapelle, Werkstatt, Gerberei, Leuchtturm, Brauerei, Glashütte je 3; Kontor, Werft, Bahnhof je 4; Kaufhaus 5; Rathaus 6; Park 9). Ab 15 Punkten wird die Insel ein Dorf, ab 40 eine Stadt, ab 80 ein Netz (der Betreiber kann die Schwellen ändern). Im Dorf kommen Windmühle, Backhaus, Gehege, Webstuhl, Äcker, Lagerhaus, Steinbruch, Lehmgrube, Ziegelei, Werkstatt, Kapelle, Metzgerei, Salzgarten und Straße dazu, und jedes Feuer der Insel trägt 20 Lichtpunkte mehr (in der Stadt 40, im Netz 60). In der Stadt kommen Rathaus, Park, Kaufhaus, Kontor, Leuchtturm, Brauerei, Glashütte, Werft, Gewächshaus, Gerberei und Rinder im Gehege dazu, im Netz Bahnhof, Signalfeuer und das Beamen (help weltkarte). Verfällt zu viel, fällt die Insel zurück: was steht, arbeitet weiter, nur neue Pläne der höheren Stufe warten. Ein Dorf baut man also gemeinsam, und Beete zählen so viel wie Bauten. „epoche“ zeigt die Stufe und die Punkte dieser Insel, in der Kopfzeile steht sie als „Epoche: x“." },
		{ key: "lagerhaus", category: "Allgemein", text: "Ein Lagerhaus ist das gemeinsame Lager eines Dorfs, „bau lagerhaus“ steckt eines ab (ab Epoche Dorf). Neben ihm zeigt „lager“, was darin liegt, „verstaue 3 treibholz“ legt ein, „entnimm 3 treibholz“ nimmt heraus, „lager log“ zeigt, wer zuletzt etwas bewegt hat. Ohne Siedlung darf nur der Besitzer heran. In einer Siedlung dürfen alle, je Welttag aber nur begrenzt nehmen: Fremde 2 Dinge, Helfer 5, Siedler 20. In einer geschlossenen Siedlung dürfen Fremde gar nicht heran. Solange etwas darin liegt, lässt es sich in einer Siedlung nicht abreißen. Verfällt es dort, liegt sein Inhalt offen an seinem Platz, nicht im Nachlass des Besitzers." },
		{ key: "stein", category: "Allgemein", text: "Stein liegt als Geröll an den Stränden, aber nur wenig. In Menge kommt er aus einem Steinbruch (ab Epoche Dorf): Mit einer Spitzhacke („craft spitzhacke“) bricht „breche“ daneben 3 Stein, danach ruhst du eine Weile. Jeder darf an jedem Steinbruch brechen, in einer geschlossenen Siedlung nur Helfer und Siedler. Aus Stein baut man die Werkstatt. Neben ihr gibt es Bohle, Tauwerk und Gehäuse, und Werkzeug nutzt sich dort nur halb so schnell ab." },
		{ key: "kapelle", category: "Allgemein", text: "Eine Kapelle (ab Epoche Dorf) braucht Stein, Ziegel und Bohlen. Daneben gibt „opfere <ding>“ eine Perle, einen Bernstein, eine Kerze, ein Brot, eine Blume, einen Braten oder ein Festessen hin; dafür ruhst du einen Tag lang nach der Arbeit nur halb so lange. Niemand muss das tun." },
		{ key: "kaufhaus", category: "Allgemein", text: "Ein Kaufhaus (ab Stadt) kauft und verkauft auch, wenn niemand am Marktbrett steht. „laden“ zeigt Regal und Preise: Leeres ist teuer, Volles billig. „laden kaufe <ding>“ und „laden verkaufe <ding>“ handeln. Es zahlt aus der eigenen Kasse; der Besitzer füllt sie mit „laden einlegen <n>“ und nimmt mit „laden entnehme <n>“. Hat die Siedlung eine Steuer und steht ein Lagerhaus im Raum, zahlt der Käufer sie zum Preis dazu, und sie geht ins Lager. Mit „laden bestelle <n> <ding> für <m>“ bestellt der Besitzer Ware (höchstens 3 Bestellungen, je bis 20 Stück). Sie steht auf allen Auftragstafeln der Gegend; jeder andere bringt sie mit „laden liefere <ding>“ und bekommt m Münzen je Stück aus der Kasse, „laden storniere <ding>“ zieht sie zurück. Die versprochenen Münzen bleiben in der Kasse, der Besitzer kann sie nicht entnehmen. Sein Umsatz zählt im Rang der Siedlung. Im Kontor leiht „kredit <n> gegen <ding>“ Münzen gegen ein Pfand; „tilge“ zahlt sie mit einem Zehntel Zinsen binnen sieben Tagen zurück, sonst gehört das Pfand dem Kontor. „wechsel <n>“ legt dort n Münzen in einen Wechsel (das Kontor behält eine Münze): ein Papier, das du weitergeben, verkaufen oder mitnehmen kannst, auch in andere Regionen; jedes Kontor zahlt es mit „wechsel einlösen“ aus. „schaufle“ gräbt mit dem Spaten Sand am Strand; die Glashütte macht daraus Glas, die Brauerei aus Gerste und Hopfen Bier (Hopfen wächst wild auf Nebelholm, Rauchholm und den Schären; seine Samen findet „sammle samen“, im Beet wächst er an einer Stange). Zu Booten und Luke: „help boote“." },
		{ key: "fischen", category: "Allgemein", text: "An einem Steg (er liegt auf dem Wasser, mit einem Ende am Ufer: „bau steg“ am Strand) wirft „wirf netz“ das Netz aus: meist Fisch, manchmal etwas Treibgut, selten Bernstein. Danach ruhst du wie nach anderer Arbeit. In einer Räucherei macht „craft räucherfisch“ aus zwei Fischen und Holz zwei Räucherfische. Auf ihrem Gestell lagert Fisch („verstaue fisch“ neben ihr); wo kein Feuer den Nebel fernhält, ist er dort nur unter einem Netz sicher vor den Möwen. Mit „iss <ding>“ wirst du satt: Satt ruhst du nach der Arbeit kürzer, ein Festessen hält einen ganzen Tag. Hunger gibt es nicht." },
		{ key: "jahreszeiten", category: "Allgemein", text: "Das Jahr hat Frühling, Sommer, Herbst und Winter, die Länge stellt der Betreiber ein. „time“ nennt die Jahreszeit. Im Winter wächst draußen nichts: Beete und Äcker stehen still, nichts geht verloren, im Frühling geht es weiter. Unter Glas wächst es weiter: in einem Gewächshaus (ab Stadt, braucht Glas) liegen drei Beete, „betrete“ führt hinein, und Beete bis drei Felder daneben wachsen ebenfalls durch. Das Erntefest gibt es nur im Herbst, die Blumenschau im Frühling und Sommer, Regatten nicht im Winter." },
		{ key: "boote", category: "Allgemein", text: "Ein Ruderboot (Werkstatt) fährt mit „rudere <ort>“ von Steg zu Steg einer Insel, ein Segelboot (Werft, ab Stadt) mit „segle <insel>“ vom Steg in die Bucht jeder Insel, auch in eine andere Gegend. Das Boot bleibt ein Ding in deinem Gepäck. Jedes Boot hat eine Luke: Neben einem Steg lädt „luke lade [n|alle] <ding>“ ein (8 Dinge im Ruderboot, 20 im Segelboot), „luke entlade alle“ holt alles wieder heraus, „luke“ zeigt, was darin liegt. Die Ladung fährt mit dem Boot, auch wenn du es weitergibst; ein Boot mit Ladung lässt sich nicht verkaufen. „fest regatta“ am Steg lässt Boote mit „zeige <boot>“ um die Wette segeln, ein Segelboot schlägt ein Ruderboot. Zum großen Schiff: „help fahrplan“." },
		{ key: "strasse", category: "Allgemein", text: "Eine Straße (ab Dorf) verbindet zwei Orte einer Insel für den Karren. Sie wird geplant: „straße plane <ort>“ zieht eine Trasse von der Mitte dieses Orts durch den Ausgang bis zur Mitte des Nachbarorts, entlang der Pflasterwege. Darüber stimmen die Siedler beider Orte ab (wer dort eine Hütte hat oder als Siedler aufgenommen ist), mit „straße ja“ oder „straße nein“, zwei Tage lang; mehr Ja als Nein, und sie wird gebaut. Stimmt dort sonst niemand ab, wird gleich gebaut. Eine beschlossene Straße muss in 14 Tagen fertig sein, sonst fällt sie weg; fertig zählt sie 2 Punkte zur Epoche der Insel, solange sie steht. Neben der Trasse liefern alle („liefere stein“) und arbeiten mit („arbeite“), jede Arbeit pflastert ein Stück weiter; je zwei Felder kosten einen Stein, dazu 2 Treibholz. Fertig hält sie 45 Tage, „straße repariere“ (2 Stein) bessert sie aus. Auf der Trasse geht man, gebaut wird dort nichts. „straße“ zeigt die Straßen hier. Ein Karren (Werkstatt) fährt nur auf Straßen: „karren stelle“ stellt ihn neben dir ab, „karren lade <ding>“ legt ein Stück darauf (bis 20 liegen darauf), „karren fahre <ort>“ schickt ihn los, und er fährt allein, einen Raum je Weltstunde. Dort holt „karren entlade“ die Ladung, so viel du noch trägst, „karren nimm“ nimmt den leeren Karren wieder mit." },
		{ key: "fahrplan", category: "Allgemein", text: "Die Fähren fahren jederzeit nach Bedarf. Das große Schiff fährt nur von Insel zu Insel, von Bucht zu Bucht, und es ist eines: Es fährt eine Runde über alle Inseln und liegt in jeder Bucht eine Weile, nie in zwei zugleich. Du siehst es in der Bucht einlaufen und ablegen, und auf der Weltkarte seine Route und wo es gerade fährt. „fahrplan“ sagt, wo es ist und wann es hier liegt. „einschiffen <insel>“ geht für 3 Münzen an Bord, solange es hier liegt: du fährst mit, bis es die Insel erreicht hat, und gehst dort von Bord („ausschiffen“ geschieht von selbst). An Bord gehst du nicht umher, aber du kannst dich umsehen, lesen und reden; auch in eine andere Gegend. Innerhalb einer Insel fährt kein Schiff: dort gehst du zu Fuß, ruderst („help boote“) oder nimmst die Inselbahn („help inselbahn“)." },
		{ key: "weltkarte", category: "Allgemein", text: "Die Weltkarte zeigt alle Orte des Archipels: wo du bist, wo deine Bauten, Baustellen, Beete und Äcker liegen und welche Feuer brennen. Am Rechner vergrößert ein Klick sie, am Handy öffnet der Raumname sie als Seite; ein Ort lässt sich anklicken oder antippen. Ab der Epoche Netz springt „beam <ort>“ (auch „beame“, „beamen“) von jedem Ort zu einem brennenden Feuer, ohne die Wege zu laufen. Nur das Ziel braucht ein brennendes Feuer, dein Standort nicht. Es kostet Münzen nach der Entfernung auf der Karte (standardmäßig eine je Feld, mindestens eine), danach ruhst du 10 Weltminuten, bevor du wieder beamst. „beam“ allein zeigt die Ziele und die Pause. Auf der Karte erscheinen nach dem Antippen eines brennenden Feuers die Linie, der Preis und „Hierher beamen“. Preis, Pause und Stufe stellt der Betreiber ein." },
		{ key: "inselbahn", category: "Allgemein", text: "Ein Bahnhof (ab der Epoche Netz) macht einen Raum zum Halt der Inselbahn; ein Raum hat höchstens einen Bahnhof. Zwischen den Bahnhöfen einer Insel liegen Gleise, du siehst sie auf der Karte; sie versperren niemandem den Weg. Der Zug hält einen Fahrplan: Alle 20 Weltminuten steht er zehn Minuten lang an jedem Bahnhof, dann siehst du ihn am Bahnsteig. Solange er steht, fährt „zug <ort>“ neben einem Bahnhof für eine Münze zu jedem anderen Bahnhof derselben Insel; „zug“ allein zeigt die Halte und wann der Zug kommt. Fracht: „zug sende [n|alle] <ding> nach <ort>“ gibt bis zu 20 Dinge für eine Münze auf; sie warten am Ziel auf dich, „zug abholen“ holt sie dort, so viel du noch trägst. Holst du sie nicht binnen sieben Tagen, oder fällt der Bahnhof, liegen sie dort als Nachlass („nachlass“). Die Bahn bleibt auf ihrer Insel, zu den anderen Inseln fährt das große Schiff („help fahrplan“)." },
		{ key: "wetter", category: "Allgemein", text: "Jede Insel hat ihren Wind: Flaute, leichte Brise, frischer Wind oder Sturm. Er ändert sich alle paar Stunden um eine Stufe, eine Sturmflut bringt sofort Sturm. „wetter“ sagt, wie er steht. Eine Mühle mahlt mit dem Wind, der weht, wenn man ihr das Korn bringt: bei Flaute halb so schnell, bei Sturm doppelt so schnell." },
		{ key: "fest", category: "Allgemein", text: "Beim Park feiert eine Siedlung: Ein Siedler eröffnet mit „fest blumen“ eine Blumenschau oder mit „fest ernte“ ein Erntefest. Zwei Tage lang gibt jeder Registrierte am Park mit „zeige <ding>“ etwas dazu: eine Blume zur Schau, wobei eine benannte Sorte vor einer gezüchteten und diese vor einer wilden liegt, oder beliebig viel Ernte zum Fest, wobei die größte Menge siegt. Was gezeigt ist, bleibt beim Fest. Die Figuren der Welt machen mit und zählen als Teilnehmer. Machen mindestens zwei mit, wartet der Preis von 10 Münzen dort im „nachlass“; gewinnt eine Figur, bleibt es bei der Ehre. Danach ruht die Siedlung eine Woche. „pflege“ setzt einmal am Tag eine Blume in den Park: Das steht in deinem Ruf, und wer in den letzten sieben Tagen pflegte, zählt in „siedlung rang“." },
		{ key: "rathaus", category: "Allgemein", text: "Ein Rathaus (ab Epoche Stadt) braucht Ziegel, Stein und Bohlen. Steht es in einer Siedlung, entscheiden die Siedler gemeinsam: „antrag zu“, „antrag offen“ oder „antrag <text>“ stellt daneben einen Antrag, „antrag grünzone“, „antrag wegerecht“ oder „antrag zone frei“ überall im Ort einen für die Fläche um dich: In einer Grünzone gehen nur Beete, Bäume, Parks und Gewächshäuser, auf einem Wegerecht gar nichts. „antrag abriss“ stellt den Bau neben dir zur Abstimmung; was von ihm bleibt, holt der Besitzer dort mit „nachlass“ ab. „antrag steuer <n>“ setzt, wie viele Münzen je Stück eine Entnahme aus dem Lagerhaus kostet; sie bleiben im Lager. „stimme ja“ oder „stimme nein“ gilt einen Tag lang. Mehr Ja als Nein trägt ihn; Abriss und Steuer brauchen zwei Ja-Stimmen, wo zwei Siedler wohnen. „siedlung zu“ allein geht dann nicht mehr." },
		{ key: "lehm", category: "Allgemein", text: "Lehm kommt aus einer Lehmgrube (ab Epoche Dorf): Mit einem Spaten sticht „steche“ daneben 3 Lehm, danach ruhst du eine Weile. Neben einer Ziegelei brennt „craft ziegel“ aus 3 Lehm und 1 Treibholz 3 Ziegel." },
		{ key: "siedlungen", category: "Allgemein", text: "Eine Siedlung ist eine Gemeinschaft an einem Ort, mit Namen und eigenen Regeln. Nachbarn gründen sie, wenn dort genug Hütten stehen. Stehen in einem Raum drei Hütten von mindestens zwei Besitzern, gründet „siedlung gründen <name>“ eine (wer dort eine Hütte hat, darf das; Gäste nicht). Wer dort eine Hütte hat, ist Siedler; andere nimmt ein Siedler mit „siedlung aufnehmen <name>“ auf, „siedlung aufnehmen <name> helfer“ als Helfer; ein Gast ist höchstens Helfer. „siedlung entlassen <name>“ nimmt das zurück. Anfangs ist eine Siedlung offen, jeder darf bauen und helfen. „siedlung zu“ schließt sie: dann legen dort nur Siedler Baustellen, Beete und Äcker an, liefern und arbeiten nur Siedler und Helfer. „siedlung offen“ hebt das auf. Was schon steht, bleibt, wem es gehört. Stehen zu wenige Hütten, endet die Siedlung von selbst. „siedlung“ zeigt die Siedlung hier." },
		{ key: "chat", category: "Allgemein", text: "Im Chat schreibst du mit einzelnen Leuten oder einer kleinen Gruppe, auch über die Inseln hinweg. Vor dem ersten Gespräch richtest du einmal ein Passwort ein. Er ist Ende-zu-Ende verschlüsselt: nur die Mitglieder eines Gesprächs können es lesen, kein Admin. Richte ihn im Reiter „Chats“ neben dem Log mit einem eigenen Chat-Passwort ein (nicht dein Login-Passwort); vergisst du es, sind deine Verläufe verloren; „Verlauf sichern“ speichert sie als Datei. Ein Gespräch beginnt mit „chat <name> <text>“ (tell, flüstere) oder per rechter Maustaste (langes Tippen) auf eine Figur: „Chat mit …“. Gruppen: „gruppe neu <name>“, „gruppe lade <spieler> in <gruppe>“, „gruppe annehmen <gruppe>“ oder „gruppe ablehnen <gruppe>“, „gruppe verlasse <gruppe>“, „gruppe entferne <spieler> aus <gruppe>“, „gruppe <gruppe> <text>“; „gruppe“ allein zeigt deine Gruppen. „ignoriere <name>“ sperrt Nachrichten und Einladungen, „erlaube <name>“ hebt es auf. Gäste können chatten, aber keine Gruppe gründen oder einladen." },
		{ key: "inseln", category: "Welt", text: "Fähren verbinden die Inseln, solange der Nebel es zulässt. Acht Inseln liegen im Nebel: die Graue Insel, Möwenfels im Norden und dahinter die Schären, die Handelsstadt Kupferhafen im Osten und dahinter Rauchholm mit seinem Köhlerwald, Tangriff mit Wrack und Perlen im Süden und dahinter Krabbensand mit dem Watt, und Nebelholm im Westen, wo niemand das Feuer hütet. Fähren (Kähne) verbinden sie: am Klippenkopf nach Möwenfels und Kupferhafen, am Anleger nach Tangriff, im Fischerdorf nach Nebelholm, im Hafenviertel nach Tangriff, an der Alten Warte zu den Schären, am Speicher nach Rauchholm, am Perlengrund nach Krabbensand. Ist der Nebel zu dicht, fährt kein Kahn; brennende Feuer halten die Wege offen." },
		{ key: "signalketten", category: "Allgemein", text: "Ein Signalfeuer (ab der Epoche Netz) ist ein kleiner Bau, einer je Raum. Stehen Signalfeuer in Räumen nebeneinander, auch über eine Fähre zu einer Nachbarinsel derselben Gegend, und stehen sie im Licht von wenigstens zwei Feuern, bilden sie eine Kette. Solange jedes dieser Feuer brennt, teilen sie ihr Licht: Du baust im Licht jedes Feuers der Kette, wo immer eines von ihnen hinreicht. Geht eines aus, ist die Kette unterbrochen, und jedes Feuer leuchtet wieder für sich. „signalfeuer“ zeigt die Ketten deiner Insel, welches Feuer fehlt, und welche Insel dieser Gegend ihre Kette am längsten ohne Unterbrechung brennen ließ." },
		{ key: "leuchtfeuer", category: "Welt", text: "Die Feuer halten die Welt zusammen. Wo eines brennt, ist der Nebel licht und die Wege sind offen. Jede Insel hat eines, die Graue Insel zwei; das erste steht im Kopfsteinring der Grauen Bucht. Treibholz ins Feuer legen (put treibholz in feuer, oder: lege holz ins feuer) hält es am Brennen; jedes Scheit gibt zehn Minuten, ein Holzbündel vierzig, ein Fass Tran eine Stunde (Tran gibt es bei Marta auf dem Markt von Kupferhafen). Ohne Feuer steigt der Nebel, bis er die Wege verschluckt; nur den Weg zu dem Feuer, das den Ort erhellt, findet man immer. Die Bauten im Licht eines erloschenen Feuers arbeiten weiter, aber Pflanzen und Bäume wachsen langsamer, das Wild kommt, nichts Neues wird abgesteckt, Signalketten brechen und niemand beamt dorthin. Die Hüterinnen und Hüter zahlen für Holz. „ruf“ zeigt, was du beigetragen hast; „kanal hafen <text>“ hören alle." },
		{ key: "handel", category: "Welt", text: "Ihr tauscht direkt oder kauft und verkauft am Marktbrett, bezahlt wird in Münzen. Tauschen: offer <dinge> an <person> [für <dinge>] (z. B. offer 3 treibholz an Jorin für 2 münzen, nach Art und Anzahl); das Angebot gilt zwei Minuten, solange beide am Ort sind. Die andere Seite nimmt mit accept an oder lehnt mit decline ab. Auch die Leute der Inseln tauschen: sprich sie an, sie sagen dir, was sie kaufen und verkaufen, und manche bieten dir von selbst etwas an. Märkte stehen in der Grauen Bucht, in Kupferhafen, im Riffdorf, in Schärenhafen, Rauchhafen und der Krabbenbucht: markt zeigt die Angebote, markt biete <ding> für <n>, markt kaufe <nr>, markt zurück <nr>; die Preise sind auf jeder Insel andere. Ein Angebot hängt sieben Tage. Am Markt steht auch das Winterlager: Es kauft immer alles, so viel du bringst („winterlager verkaufe alle muscheln“), und verkauft dir, was du brauchst („winterlager kaufe 3 brot“). Einmal in der Woche kommt das Handelsschiff an jeden Markt und zahlt mehr; „handelsschiff“ zeigt, wann und was es sucht. Handwerk: craft zeigt die Rezepte, craft <rezept> stellt her. Aufträge hängen an denselben Orten, je nach Epoche der Insel: auftrag, auftrag nimm <nr>, auftrag liefere, auftrag aufgeben gibt ihn zurück. Gäste können nicht tauschen oder handeln." },
		{ key: "sturmflut", category: "Welt", text: "Ab und zu wirft eine Sturmflut viel Strandgut auf einen Strand, manchmal Bernstein, Perlen und Tran. Der Hafenkanal meldet, wo; wer schnell ist, findet am meisten. Sie füllt auch die Regentonnen ihrer Insel und treibt ihre Mühlen an." },
		{ key: "bauen", category: "Bauen", text: "Das hier ist nur für Figuren mit Builder-Rechten; Hütten baut jeder mit Konto mit „bau“ („help siedeln“). Builder formen die Welt: dig/grabe, open/öffne, create/erschaffe, spawn/erzeuge, set/setze, tag/markiere, lock/sperre, examine/untersuche, destroy/vernichte. Jeder Befehl gilt auf Englisch und Deutsch. „help <befehl>“ erklärt jeden. Lock-Strings: zugriff:ausdruck;… mit all(), none(), perm(Stufe), id(figur), holds(ding), guest(), not, and, or." },
	],
	beacons: [
		{ beaconId: "feuer-bucht", name: "Leuchtfeuer", aliases: ["feuer", "fire", "beacon", "leuchtturm"], room: "graue-bucht", x: 9, y: 10, covers: ["graue-bucht", "klippenpfad"] },
		{ beaconId: "feuer-anleger", name: "Feuerkorb am Anleger", aliases: FIRE_ALIASES, room: "anleger", x: plazaOf("anleger").x, y: plazaOf("anleger").y, covers: ["anleger", "duenen", "salzwiesen", "torfmoor", "fischerdorf", "klippenkopf"] },
		{ beaconId: "feuer-warte", name: "Feuer der Alten Warte", aliases: FIRE_ALIASES, room: "alte-warte", x: plazaOf("alte-warte").x, y: plazaOf("alte-warte").y, covers: ["alte-warte", "moewennest", "moewenfels-strand", "vogelklippen"] },
		{ beaconId: "feuer-kai", name: "Hafenfeuer", aliases: FIRE_ALIASES, room: "kupferhafen-markt", x: 9, y: 6, covers: ["kupferhafen-markt", "kupferhafen-kai", "werft", "speicher", "hafenviertel"] },
		{ beaconId: "feuer-riff", name: "Rifffeuer", aliases: FIRE_ALIASES, room: "riffdorf", x: plazaOf("riffdorf").x, y: plazaOf("riffdorf").y, covers: ["riffdorf", "tang-strand", "wrackbucht", "perlengrund"] },
		{ beaconId: "feuer-steinkreis", name: "Feuer im Steinkreis", aliases: FIRE_ALIASES, room: "steinkreis", x: plazaOf("steinkreis").x, y: plazaOf("steinkreis").y, covers: ["steinkreis", "nebelholm-ufer", "moorwald", "verlorener-hain"] },
		{ beaconId: "feuer-schaeren", name: "Schärenfeuer", aliases: FIRE_ALIASES, room: "schaerenhafen", x: plazaOf("schaerenhafen").x, y: plazaOf("schaerenhafen").y, covers: ["schaerenhafen", "robbenbank", "leuchtklippe", "seehundstrand"] },
		{ beaconId: "feuer-rauch", name: "Feuer von Rauchhafen", aliases: FIRE_ALIASES, room: "rauchhafen", x: plazaOf("rauchhafen").x, y: plazaOf("rauchhafen").y, covers: ["rauchhafen", "koehlerwald", "schwarzer-strand", "kraterhang"] },
		{ beaconId: "feuer-krabbe", name: "Feuer der Krabbenbucht", aliases: FIRE_ALIASES, room: "krabbenbucht", x: plazaOf("krabbenbucht").x, y: plazaOf("krabbenbucht").y, covers: ["krabbenbucht", "salzgarten", "watt", "muschelbank"] },
	],
	fire: { fuel: { treibholz: 10 * 60_000, holzbuendel: 40 * 60_000, tran: 60 * 60_000 }, maxMs: 2 * 3600_000 },
	fog: { max: 3, start: 2, stepMs: 2 * 60_000 },
	flood: {
		everyMs: 60_000, lifetimeMs: 5 * 60_000,
		// driftwood and kelp are always there to build with, on every island (more with more people on it)
		staples: { lifetimeMs: 30 * 60_000, perTide: 3, things: [{ proto: "treibholz", perIsland: 20 }, { proto: "tang", perIsland: 14 }, { proto: "muschel", perIsland: 12 }, { proto: "stein", perIsland: 6 }] }, // the places have grown to four times their size: enough to be found on them
		rooms: [
			{ room: "graue-bucht", tile: ".", max: 4 },
			{ room: "fischerdorf", tile: ".", max: 2 },
			{ room: "torfmoor", tile: ".", max: 2, protos: [{ proto: "tang", weight: 3 }, { proto: "treibholz", weight: 1 }] },
			{ room: "salzwiesen", tile: ".", max: 3 },
			{ room: "anleger", tile: ".", max: 2 },
			{ room: "klippenkopf", tile: ".", max: 2 },
			{ room: "moewenfels-strand", tile: ".", max: 3, protos: [{ proto: "muschel", weight: 3 }, { proto: "treibholz", weight: 2 }, { proto: "tang", weight: 1 }] },
			{ room: "vogelklippen", tile: ".", max: 2, protos: [{ proto: "muschel", weight: 1 }] },
			{ room: "kupferhafen-kai", tile: ".", max: 1 },
			{ room: "tang-strand", tile: ".", max: 3, protos: [{ proto: "tang", weight: 4 }, { proto: "treibholz", weight: 1 }] },
			{ room: "wrackbucht", tile: ".", max: 3, protos: [{ proto: "treibholz", weight: 4 }, { proto: "tang", weight: 2 }, { proto: "bernstein", weight: 1 }] },
			{ room: "perlengrund", tile: ".", max: 2, protos: [{ proto: "muschel", weight: 5 }, { proto: "perle", weight: 1 }] },
			{ room: "nebelholm-ufer", tile: ".", max: 2 },
			{ room: "verlorener-hain", tile: ".", max: 1, protos: [{ proto: "treibholz", weight: 3 }, { proto: "bernstein", weight: 1 }] },
			{ room: "schaerenhafen", tile: ".", max: 3 },
			{ room: "robbenbank", tile: ".", max: 3, protos: [{ proto: "treibholz", weight: 2 }, { proto: "muschel", weight: 2 }] },
			{ room: "seehundstrand", tile: ".", max: 3, protos: [{ proto: "muschel", weight: 3 }, { proto: "treibholz", weight: 2 }, { proto: "tang", weight: 1 }] },
			{ room: "rauchhafen", tile: ".", max: 3 },
			{ room: "schwarzer-strand", tile: ".", max: 3, protos: [{ proto: "treibholz", weight: 4 }, { proto: "bernstein", weight: 1 }] },
			{ room: "krabbenbucht", tile: ".", max: 3 },
			{ room: "watt", tile: ".", max: 3, protos: [{ proto: "muschel", weight: 3 }, { proto: "tang", weight: 2 }, { proto: "treibholz", weight: 2 }] },
			{ room: "muschelbank", tile: ".", max: 2, protos: [{ proto: "muschel", weight: 5 }, { proto: "perle", weight: 1 }] },
		],
		protos: [{ proto: "treibholz", weight: 3 }, { proto: "muschel", weight: 1 }],
	},
	storm: {
		everyMs: 20 * 60_000, count: 6, channel: "hafen",
		rooms: ["wrackbucht", "tang-strand", "moewenfels-strand", "salzwiesen", "nebelholm-ufer", "fischerdorf", "perlengrund", "seehundstrand", "schwarzer-strand", "watt"],
		protos: [{ proto: "treibholz", weight: 5 }, { proto: "tang", weight: 3 }, { proto: "muschel", weight: 3 }, { proto: "bernstein", weight: 1 }, { proto: "perle", weight: 1 }, { proto: "tran", weight: 1 }],
	},
	channels: ["hafen"],
	npcs: NPCS,
	currency: "muenze",
	// what a figure carries: 1500 load (setting pack.max), a thing weighs 1 unless named here; coins weigh nothing; a chest takes everything
	pack: {
		max: 1500,
		load: {
			// small things: half
			muschel: 0.5, perle: 0.5, bernstein: 0.5, kette: 0.5, wachs: 0.5, kerze: 0.5, daunen: 0.5, wechsel: 0,
			salz: 0.5, knochenmehl: 0.5, "samen-strandnelke": 0.5, "samen-duenenrose": 0.5, "samen-nebelblume": 0.5, "samen-strandkohl": 0.5, "samen-moehre": 0.5, "samen-hopfen": 0.5, "samen-ruebe": 0.5, leinsamen: 0.5, "samen-birke": 0.5, apfelkern: 0.5, birnenkern: 0.5, eichel: 0.5, "samen-tomate": 0.5, "samen-waid": 0.5, "samen-krapp": 0.5, "samen-faerberkamille": 0.5, waid: 0.5, krapp: 0.5, faerberkamille: 0.5, "samen-kamille": 0.5, "samen-minze": 0.5, "samen-schnittlauch": 0.5, sanddornkern: 0.5, kornelkern: 0.5, kamille: 0.5, minze: 0.5, schnittlauch: 0.5,
			// bulky ones: two
			treibholz: 2, tangseil: 2, stein: 2, kohl: 2, ziegel: 2, bohle: 2, tauwerk: 2, obstkiste: 2, speiseschrank: 3, fensterlaeden: 2, lehm: 2, hund: 2, katze: 2, ferkel: 2,
			// heavy ones: four, a cow and a sailing boat eight
			holzbuendel: 4, huhn: 4, ente: 4, gans: 4, schaf: 4, ziege: 4, schwein: 4, bienenvolk: 4, ruderboot: 4, karren: 4, fass: 4, tisch: 4,
			rind: 8, segelboot: 8,
		},
		// a leather bag (docs/schlachten.en.md): carried, it adds 250 to what a figure carries, however many one has
		bags: { ledertasche: 250 },
	},
	market: { rooms: ["graue-bucht", "kupferhafen-markt", "riffdorf", "schaerenhafen", "rauchhafen", "krabbenbucht"], listMs: 7 * 24 * 3600_000, npcListMs: 24 * 3600_000 },
	// docs/siedeln.en.md: building, first the hut (step 1)
	building: {
		shutters: { proto: "fensterlaeden", share: 0.5 },
		store: { quota: { fremder: 2, helfer: 5, siedler: 20 }, logKeepMs: 3 * 24 * 3600_000, logShow: 12 },
		lightPoints: 20, lightPerEpoch: 20, lightGrowth: { perPlayer: 5, max: 40, activeMs: 7 * 24 * 3600_000 }, siteWorldMs: 7 * 24 * 3600_000, maxSites: 1, maxBuildings: 10, grace: { version: 61, ms: 14 * 24 * 3600_000 }, uncounted: ["steg", "leuchtturm", "regentonne", "komposthaufen", "teich", "vogelscheuche", "huehnerstall", "gehege", "bienenstock", "fischteich", "signalfeuer"], ruinWorldMs: 10 * 24 * 3600_000, estateWorldMs: 30 * 24 * 3600_000,
		plans: [
			{ key: "huette", name: "Hütte", dative: "einer Hütte", aliases: ["hütte", "hut"], w: 2, h: 2, needs: [{ proto: "treibholz", count: 6 }, { proto: "tangseil", count: 2 }], work: 20, points: 1, keepWorldMs: 40 * 24 * 3600_000, keepSetting: "keep.bau", color: "#8a6a44", chest: 12, repair: [{ proto: "treibholz", count: 1 }],
				// inside: the hearth cooks the hut's recipes, the chest is the hut's, the bed is for sleep (docs/innenraeume.en.md)
				interior: {
					ground: ["#######", "#_____#", "#_____#", "#_____#", "#_____#", "###_###"], spawn: { x: 3, y: 4 }, door: { x: 3, y: 5 },
					furniture: [
						{ kind: "herd", name: "Herd", x: 1, y: 1, use: "cook", desc: "Ein gemauerter Herd mit einer Pfanne darauf. Hier kocht man, was man in der Hütte macht." },
						{ kind: "bett", name: "Bett", x: 5, y: 1, use: "sleep", desc: "Ein Bett aus Treibholz mit einer Decke aus Tang." },
						{ kind: "tisch", name: "Tisch", x: 1, y: 3, desc: "Ein grober Tisch mit einer Bank." },
						{ kind: "truhe", name: "Truhe", x: 5, y: 3, use: "chest", desc: "Die Truhe der Hütte." },
					],
				} },
			// water for the beds (garden below): it gains a can every eight world hours, up to six, and is full after a storm surge
			// keeps the hares from the beds within three cells (wild below); it stands 40 days without repair
			{ key: "vogelscheuche", name: "Vogelscheuche", dative: "einer Vogelscheuche", aliases: ["strohmann", "scarecrow"], w: 1, h: 1, needs: [{ proto: "treibholz", count: 2 }, { proto: "tangseil", count: 1 }], work: 3, points: 1, keepWorldMs: 40 * 24 * 3600_000, keepSetting: "keep.scheuche", color: "#b08a4a", repair: [{ proto: "tang", count: 1 }] },
			// step 3 part 2: the windmill grinds grain to flour (mill below), its sails are linen; the bakery's oven bakes it
			{ key: "windmuehle", epoch: 2, name: "Windmühle", dative: "einer Windmühle", aliases: ["windmühle", "mühle", "muehle", "windmill", "mill"], w: 2, h: 2, needs: [{ proto: "treibholz", count: 8 }, { proto: "tangseil", count: 2 }, { proto: "leinen", count: 2 }], work: 16, points: 2, keepWorldMs: 40 * 24 * 3600_000, keepSetting: "keep.bau", color: "#c8b48a", repair: [{ proto: "treibholz", count: 1 }] },
			{ key: "backhaus", epoch: 2, name: "Backhaus", dative: "einem Backhaus", aliases: ["bäckerei", "baeckerei", "ofen", "bakery", "bakehouse"], w: 2, h: 2, needs: [{ proto: "treibholz", count: 6 }, { proto: "muschel", count: 6 }, { proto: "tangseil", count: 1 }], work: 12, points: 2, keepWorldMs: 40 * 24 * 3600_000, keepSetting: "keep.bau", color: "#b0604a", repair: [{ proto: "muschel", count: 1 }],
				interior: {
					ground: ["#######", "#_____#", "#_____#", "#_____#", "#_____#", "###_###"], spawn: { x: 3, y: 4 }, door: { x: 3, y: 5 },
					furniture: [
						{ kind: "ofen", name: "Ofen", x: 2, y: 1, use: "cook", desc: "Ein gewölbter Ofen aus Lehm auf Feldsteinen; im Mundloch glüht die Glut. Hier bäckt man, was das Backhaus macht." },
						{ kind: "backtrog", name: "Backtrog", x: 5, y: 2, desc: "Ein langer Trog aus Holz, in dem der Teig ruht; daneben lehnt ein Mehlsack." },
					],
				} },
			// step 3 part 3: hens in the coop, sheep or goats in the pen (animals below)
			{ key: "huehnerstall", name: "Hühnerstall", dative: "einem Hühnerstall", aliases: ["hühnerstall", "stall", "coop", "henhouse"], w: 2, h: 1, needs: [{ proto: "treibholz", count: 4 }, { proto: "tangseil", count: 1 }], work: 6, points: 1, keepWorldMs: 40 * 24 * 3600_000, keepSetting: "keep.bau", color: "#a0784a", repair: [{ proto: "treibholz", count: 1 }] },
			// bees: a straw hive on a post (animals below), up to three colonies
			{ key: "bienenstock", name: "Bienenstock", dative: "einem Bienenstock", aliases: ["bienenkorb", "imkerei", "hive", "beehive"], w: 1, h: 1, needs: [{ proto: "treibholz", count: 2 }, { proto: "tangseil", count: 2 }], work: 4, points: 1, keepWorldMs: 40 * 24 * 3600_000, keepSetting: "keep.bau", color: "#d8a83a", repair: [{ proto: "tangseil", count: 1 }] },
			{ key: "gehege", epoch: 2, name: "Gehege", dative: "einem Gehege", aliases: ["koppel", "pferch", "pen", "paddock"], w: 3, h: 3, needs: [{ proto: "treibholz", count: 8 }, { proto: "tangseil", count: 4 }], work: 8, points: 2, keepWorldMs: 40 * 24 * 3600_000, keepSetting: "keep.bau", color: "#8a7a4a", repair: [{ proto: "treibholz", count: 1 }] },
			// the loom: wool to cloth, cloth and down to a blanket (recipes "at" it)
			{ key: "webstuhl", epoch: 2, name: "Webstuhl", dative: "einem Webstuhl", aliases: ["webhütte", "webhuette", "loom"], w: 2, h: 1, needs: [{ proto: "treibholz", count: 6 }, { proto: "tangseil", count: 2 }], work: 8, points: 1, keepWorldMs: 40 * 24 * 3600_000, keepSetting: "keep.bau", color: "#7a5a8a", repair: [{ proto: "treibholz", count: 1 }] },
			// step 5: the village's common store; a settlement shares it by rank, with a quota and a log (building.store)
			{ key: "lagerhaus", epoch: 2, store: true, name: "Lagerhaus", dative: "einem Lagerhaus", aliases: ["lager", "speicher", "warehouse", "depot"], w: 3, h: 2, needs: [{ proto: "treibholz", count: 12 }, { proto: "tangseil", count: 4 }, { proto: "muschel", count: 6 }], work: 20, points: 3, keepWorldMs: 45 * 24 * 3600_000, keepSetting: "keep.lager", color: "#7a6a52", chest: 120, repair: [{ proto: "treibholz", count: 3 }, { proto: "tangseil", count: 1 }] },
			// step 5: stone in quantity ("breche", quarry below), and the workshop: its recipes, and tools that last there
			{ key: "steinbruch", epoch: 2, name: "Steinbruch", dative: "einem Steinbruch", aliases: ["bruch", "quarry"], w: 2, h: 2, needs: [{ proto: "treibholz", count: 8 }, { proto: "tangseil", count: 3 }, { proto: "stein", count: 4 }], work: 16, points: 3, keepWorldMs: 45 * 24 * 3600_000, keepSetting: "keep.lager", color: "#8d8f93", repair: [{ proto: "treibholz", count: 2 }, { proto: "tangseil", count: 1 }] },
			{ key: "lehmgrube", epoch: 2, name: "Lehmgrube", dative: "einer Lehmgrube", aliases: ["grube", "clay pit"], w: 2, h: 2, needs: [{ proto: "treibholz", count: 6 }, { proto: "tangseil", count: 2 }, { proto: "stein", count: 2 }], work: 12, points: 2, keepWorldMs: 45 * 24 * 3600_000, keepSetting: "keep.lager", color: "#a9774d", repair: [{ proto: "treibholz", count: 2 }] },
			{ key: "ziegelei", epoch: 2, name: "Ziegelei", dative: "einer Ziegelei", aliases: ["brennofen", "brickworks"], w: 2, h: 2, needs: [{ proto: "stein", count: 8 }, { proto: "treibholz", count: 6 }, { proto: "lehm", count: 6 }], work: 20, points: 3, keepWorldMs: 45 * 24 * 3600_000, keepSetting: "keep.lager", color: "#b4553a", repair: [{ proto: "stein", count: 1 }, { proto: "lehm", count: 2 }] },
			{ key: "kapelle", epoch: 2, name: "Kapelle", dative: "einer Kapelle", aliases: ["chapel"], w: 3, h: 2, needs: [{ proto: "stein", count: 10 }, { proto: "ziegel", count: 12 }, { proto: "bohle", count: 4 }], work: 30, points: 3, keepWorldMs: 60 * 24 * 3600_000, keepSetting: "keep.kapelle", color: "#d8d2c2", repair: [{ proto: "ziegel", count: 2 }] },
			{ key: "park", epoch: 3, green: true, name: "Park", dative: "einem Park", aliases: ["garten", "anlage"], w: 4, h: 4, needs: [{ proto: "ziegel", count: 10 }, { proto: "stein", count: 6 }, { proto: "strandnelke", count: 6 }, { proto: "duenenrose", count: 4 }], work: 30, points: 9, keepWorldMs: 120 * 24 * 3600_000, keepSetting: "keep.park", color: "#6f9f5a", repair: [{ proto: "strandnelke", count: 2 }] },
			{ key: "steg", water: true, name: "Steg", dative: "einem Steg", aliases: ["jetty", "anleger"], w: 2, h: 1, needs: [{ proto: "treibholz", count: 6 }], work: 6, points: 0, keepWorldMs: 40 * 24 * 3600_000, keepSetting: "keep.bau", color: "#8a6a44", repair: [{ proto: "treibholz", count: 1 }] },
			{ key: "raeucherei", name: "Räucherei", dative: "einer Räucherei", aliases: ["smokehouse", "raeucherhaus"], chest: 12, w: 2, h: 2, needs: [{ proto: "treibholz", count: 10 }, { proto: "tangseil", count: 2 }], work: 12, points: 2, keepWorldMs: 40 * 24 * 3600_000, keepSetting: "keep.bau", color: "#5a4a3a", repair: [{ proto: "treibholz", count: 2 }] },
			// docs/schlachten.en.md step 2: the butcher's shop (slaughtering gives more in its room, salted sausage and cured meat), the salt garden, the tannery
			{ key: "metzgerei", epoch: 2, name: "Metzgerei", dative: "einer Metzgerei", aliases: ["fleischerei", "schlachterei", "butcher", "butcher's shop", "butchery"], chest: 12, w: 2, h: 2, needs: [{ proto: "stein", count: 6 }, { proto: "bohle", count: 4 }, { proto: "treibholz", count: 4 }], work: 20, points: 2, keepWorldMs: 40 * 24 * 3600_000, keepSetting: "keep.bau", color: "#a85a4a", repair: [{ proto: "bohle", count: 1 }],
				interior: {
					ground: ["#######", "#_____#", "#_____#", "#_____#", "#_____#", "###_###"], spawn: { x: 3, y: 4 }, door: { x: 3, y: 5 },
					furniture: [
						{ kind: "hackklotz", name: "Hackklotz", x: 2, y: 2, use: "cook", desc: "Ein dicker Klotz mit einem Beil darin. Hier schlachtet man ein mitgebrachtes Tier und macht Wurst und Pökelfleisch." },
						{ kind: "haken", name: "Fleischhaken", x: 4, y: 1, desc: "Ein Balken mit eisernen Haken: ein Schinken, eine Speckseite, eine Kette Würste." },
						{ kind: "poekelfass", name: "Pökelfass", x: 5, y: 3, use: "chest", desc: "Das Fass der Metzgerei, in Salzlake; es ist ihre Truhe." },
					],
				} },
			{ key: "salzgarten", epoch: 2, name: "Salzgarten", dative: "einem Salzgarten", aliases: ["saline", "salzbecken", "salt garden", "saltern", "salt pan"], w: 2, h: 2, needs: [{ proto: "stein", count: 4 }, { proto: "lehm", count: 4 }, { proto: "treibholz", count: 2 }], work: 12, points: 2, keepWorldMs: 40 * 24 * 3600_000, keepSetting: "keep.bau", color: "#e4e0d4", repair: [{ proto: "lehm", count: 1 }] },
			{ key: "gerberei", epoch: 3, name: "Gerberei", dative: "einer Gerberei", aliases: ["lohgerberei", "tannery"], w: 2, h: 2, needs: [{ proto: "stein", count: 8 }, { proto: "bohle", count: 6 }, { proto: "ziegel", count: 4 }], work: 28, points: 3, keepWorldMs: 45 * 24 * 3600_000, keepSetting: "keep.lager", color: "#7a5a3a", repair: [{ proto: "bohle", count: 2 }] },
			{ key: "leuchtturm", epoch: 3, lightBonus: 20, lightRooms: 1, name: "Leuchtturm", dative: "einem Leuchtturm", aliases: ["lighthouse", "turm"], w: 2, h: 2, needs: [{ proto: "stein", count: 16 }, { proto: "ziegel", count: 10 }, { proto: "tran", count: 2 }], work: 40, points: 3, keepWorldMs: 60 * 24 * 3600_000, keepSetting: "keep.kapelle", color: "#c8c0b0", repair: [{ proto: "stein", count: 2 }] },
			{ key: "kaufhaus", epoch: 3, name: "Kaufhaus", dative: "einem Kaufhaus", aliases: ["laden", "shop", "store"], w: 4, h: 3, needs: [{ proto: "ziegel", count: 14 }, { proto: "bohle", count: 8 }, { proto: "stein", count: 6 }], work: 36, points: 5, keepWorldMs: 45 * 24 * 3600_000, keepSetting: "keep.lager", color: "#a07a50", repair: [{ proto: "bohle", count: 2 }] },
			{ key: "kontor", epoch: 3, name: "Kontor", dative: "einem Kontor", aliases: ["bank", "counting house"], w: 3, h: 2, needs: [{ proto: "ziegel", count: 10 }, { proto: "stein", count: 6 }], work: 24, points: 4, keepWorldMs: 45 * 24 * 3600_000, keepSetting: "keep.lager", color: "#8a7a6a", repair: [{ proto: "ziegel", count: 2 }] },
			{ key: "brauerei", epoch: 3, name: "Brauerei", dative: "einer Brauerei", aliases: ["brewery"], w: 3, h: 2, needs: [{ proto: "ziegel", count: 8 }, { proto: "bohle", count: 6 }], work: 24, points: 3, keepWorldMs: 45 * 24 * 3600_000, keepSetting: "keep.lager", color: "#8a5a3a", repair: [{ proto: "bohle", count: 2 }] },
			{ key: "glashuette", epoch: 3, name: "Glashütte", dative: "einer Glashütte", aliases: ["glashütte", "glassworks"], w: 3, h: 2, needs: [{ proto: "ziegel", count: 12 }, { proto: "stein", count: 6 }], work: 28, points: 3, keepWorldMs: 45 * 24 * 3600_000, keepSetting: "keep.lager", color: "#6a8a9a", repair: [{ proto: "ziegel", count: 2 }] },
			{ key: "werft", epoch: 3, name: "Werft", dative: "einer Werft", aliases: ["shipyard"], w: 4, h: 3, shore: true, needs: [{ proto: "bohle", count: 14 }, { proto: "tauwerk", count: 4 }, { proto: "stein", count: 6 }], work: 36, points: 4, keepWorldMs: 45 * 24 * 3600_000, keepSetting: "keep.lager", color: "#6a5a3a", repair: [{ proto: "bohle", count: 2 }] },
			{ key: "gewaechshaus", epoch: 3, green: true, name: "Gewächshaus", dative: "einem Gewächshaus", aliases: ["gewächshaus", "greenhouse"], w: 3, h: 2, needs: [{ proto: "glas", count: 8 }, { proto: "bohle", count: 6 }], work: 20, points: 2, keepWorldMs: 45 * 24 * 3600_000, keepSetting: "keep.lager", color: "#a8d0c8", repair: [{ proto: "glas", count: 1 }],
				// inside: three beds that grow through the winter, the owner's garden and flower bed and a community bed for its
				// guests (docs/innenraeume.en.md "Greenhouse"); the beds outside within reach grow on as well (garden.greenhouse)
				interior: {
					ground: ["##########", "#________#", "#________#", "#________#", "#________#", "#________#", "####_#####"], spawn: { x: 4, y: 5 }, door: { x: 4, y: 6 },
					furniture: [
						{ kind: "pflanztisch", name: "Pflanztisch", x: 8, y: 5, desc: "Ein Tisch voll Töpfe, Erde und Stecklinge unter dem Glas. Unter den Scheiben ist es warm, auch wenn es draußen friert." },
						// fills from the glass roof as a rain barrel does (garden barrelWater, kept on the Building): „schöpfe“ beside it
						{ kind: "wasserfass", name: "Wasserfass", x: 1, y: 3, use: "water", desc: "Ein Fass unter der Dachrinne; das Glasdach füllt es wie eine Regentonne. „schöpfe“ füllt daneben eine Kanne." },
					],
					beds: [{ x: 1, y: 1, w: 2, h: 2 }, { kind: "zier", x: 1, y: 4, w: 2, h: 2 }, { kind: "gemein", x: 6, y: 1, w: 3, h: 3 }],
				} },
			// a signal fire: two or more in rooms one way apart, in the light of two fires, are a chain (fire.ts chainsOf)
			{ key: "signalfeuer", epoch: 4, onePerRoom: true, signal: true, name: "Signalfeuer", dative: "einem Signalfeuer", aliases: ["signal", "signal fire", "feuerkorb"], w: 1, h: 1, needs: [{ proto: "stein", count: 6 }, { proto: "ziegel", count: 2 }, { proto: "tran", count: 1 }], work: 10, points: 2, keepWorldMs: 45 * 24 * 3600_000, keepSetting: "keep.lager", color: "#d4622a", repair: [{ proto: "stein", count: 1 }] },
			{ key: "bahnhof", epoch: 4, onePerRoom: true, name: "Bahnhof", dative: "einem Bahnhof", aliases: ["station"], w: 3, h: 2, needs: [{ proto: "ziegel", count: 12 }, { proto: "bohle", count: 10 }, { proto: "stein", count: 8 }, { proto: "tauwerk", count: 2 }], work: 32, points: 4, keepWorldMs: 45 * 24 * 3600_000, keepSetting: "keep.lager", color: "#7a5a4a", repair: [{ proto: "bohle", count: 2 }] },
			{ key: "rathaus", epoch: 3, name: "Rathaus", dative: "einem Rathaus", aliases: ["townhall", "stadthaus"], w: 4, h: 3, needs: [{ proto: "ziegel", count: 16 }, { proto: "stein", count: 10 }, { proto: "bohle", count: 6 }], work: 40, points: 6, keepWorldMs: 45 * 24 * 3600_000, keepSetting: "keep.lager", color: "#9c6b4e", repair: [{ proto: "ziegel", count: 2 }] },
			{ key: "werkstatt", epoch: 2, sparesTools: true, name: "Werkstatt", dative: "einer Werkstatt", aliases: ["tischlerei", "seilerei", "workshop"], w: 3, h: 2, needs: [{ proto: "treibholz", count: 10 }, { proto: "stein", count: 8 }, { proto: "tangseil", count: 4 }], work: 24, points: 3, keepWorldMs: 45 * 24 * 3600_000, keepSetting: "keep.lager", color: "#7f5f3f", repair: [{ proto: "treibholz", count: 3 }, { proto: "stein", count: 1 }] },
			{ key: "komposthaufen", name: "Komposthaufen", dative: "einem Komposthaufen", aliases: ["kompost", "compost", "compost heap"], w: 1, h: 1, needs: [{ proto: "treibholz", count: 3 }], work: 3, points: 1, keepWorldMs: 40 * 24 * 3600_000, keepSetting: "keep.bau", color: "#6b4f32", repair: [{ proto: "treibholz", count: 1 }] },
			{ key: "regentonne", name: "Regentonne", dative: "einer Regentonne", aliases: ["tonne", "barrel", "rain-barrel"], w: 1, h: 1, needs: [{ proto: "treibholz", count: 3 }, { proto: "tangseil", count: 1 }], work: 4, points: 1, keepWorldMs: 40 * 24 * 3600_000, keepSetting: "keep.bau", color: "#5e7a8a", repair: [{ proto: "treibholz", count: 1 }] },
			// a pond: frogs and dragonflies come to it (meadow)
			// fish to angle for (animals below); the frogs and dragonflies want the other pond, fish eat their spawn
			{ key: "fischteich", name: "Fischteich", dative: "einem Fischteich", aliases: ["karpfenteich", "forellenteich", "fish-pond", "fish pond"], w: 2, h: 2, needs: [{ proto: "stein", count: 6 }, { proto: "tang", count: 2 }], work: 8, points: 1, keepWorldMs: 40 * 24 * 3600_000, keepSetting: "keep.bau", color: "#3f7f9a", repair: [{ proto: "tang", count: 1 }] },
			{ key: "teich", name: "Teich", dative: "einem Teich", aliases: ["tümpel", "tuempel", "gartenteich", "pond"], w: 2, h: 2, needs: [{ proto: "stein", count: 4 }, { proto: "tang", count: 2 }], work: 8, points: 1, keepWorldMs: 40 * 24 * 3600_000, keepSetting: "keep.bau", color: "#4a8ab8", repair: [{ proto: "tang", count: 1 }] },
		],
	},
	// docs/siedeln.en.md "Gärten", step 2: beds of 2×2 in the light (and one community bed of 3×3 per fire), five sorts
	// from the wild flora; flowers side by side in a flower bed cross now and then
	garden: {
		greenhouse: { plan: "gewaechshaus", reach: 3 },
		bed: { w: 2, h: 2, points: 1, keepWorldMs: 14 * 24 * 3600_000 }, perPlant: 3, minGrowMs: 24 * 3600_000, commons: { w: 3, h: 3, points: 0, start: ["strandkohl", "moehre", "strandnelke", "strandkohl", "moehre", "strandnelke"] }, crossChance: 0.25, maxBeds: 3, spade: "spaten", can: "wasserkanne", barrel: "regentonne", barrelCap: 6, barrelFillWorldMs: 8 * 3600_000,
		thirstWorldMs: 36 * 3600_000, seedRestWorldMs: 10 * 60_000, seedChance: 0.5,
		decor: { flowers: ["*", "+", "o", "x"], herbs: ["i", "w", "v"] },
		sorts: [
			{ key: "strandnelke", model: "flower", name: "Strandnelke", aliases: ["nelke"], kind: "zier", seed: "samen-strandnelke", grow: [6 * 3600_000, 18 * 3600_000], ripeWorldMs: 6 * 24 * 3600_000, yields: { proto: "strandnelke", count: 1 }, color: "#e88fb0", wild: { decor: "flowers" } },
			{ key: "duenenrose", model: "rose", name: "Dünenrose", aliases: ["rose"], kind: "zier", seed: "samen-duenenrose", grow: [8 * 3600_000, 24 * 3600_000], ripeWorldMs: 6 * 24 * 3600_000, yields: { proto: "duenenrose", count: 1 }, color: "#d9476b", wild: { decor: "flowers", islands: ["Graue Insel", "Krabbensand", "Möwenfels"] } },
			{ key: "nebelblume", model: "mist", name: "Nebelblume", aliases: [], kind: "zier", seed: "samen-nebelblume", grow: [12 * 3600_000, 36 * 3600_000], ripeWorldMs: 9 * 24 * 3600_000, yields: { proto: "nebelblume", count: 1 }, color: "#9fb6e8", wild: { decor: "flowers", islands: ["Nebelholm"] } },
			{ key: "strandkohl", model: "cabbage", name: "Strandkohl", aliases: ["kohl"], kind: "nutz", seed: "samen-strandkohl", grow: [6 * 3600_000, 24 * 3600_000], ripeWorldMs: 3 * 24 * 3600_000, yields: { proto: "kohl", count: 2 }, color: "#7fae6a", wild: { decor: "herbs" } },
			{ key: "moehre", model: "carrot", name: "Möhre", aliases: ["wilde möhre"], kind: "nutz", seed: "samen-moehre", grow: [6 * 3600_000, 18 * 3600_000], ripeWorldMs: 3 * 24 * 3600_000, yields: { proto: "moehre", count: 2 }, color: "#e8902c", wild: { decor: "herbs", islands: ["Graue Insel", "Kupferhafen", "Rauchholm", "Krabbensand"] } },
			{ key: "hopfen", model: "hops", name: "Hopfen", aliases: ["wilder hopfen", "hops"], kind: "nutz", seed: "samen-hopfen", grow: [12 * 3600_000, 30 * 3600_000], ripeWorldMs: 6 * 24 * 3600_000, yields: { proto: "hopfen", count: 2 }, color: "#a8d070", wild: { decor: "herbs", islands: ["Nebelholm", "Rauchholm", "Schären"] } },
			// tomatoes are no wild plant here: Gesa sells the seed
			{ key: "tomate", model: "tomato", name: "Tomate", aliases: ["tomaten", "tomato"], kind: "nutz", seed: "samen-tomate", grow: [12 * 3600_000, 30 * 3600_000], ripeWorldMs: 4 * 24 * 3600_000, yields: { proto: "tomate", count: 2 }, color: "#d83a2a" },
			{ key: "kamille", model: "chamomile", name: "Kamille", aliases: ["chamomile"], kind: "nutz", seed: "samen-kamille", grow: [6 * 3600_000, 18 * 3600_000], ripeWorldMs: 6 * 24 * 3600_000, yields: { proto: "kamille", count: 2 }, color: "#f8f4ea", wild: { decor: "herbs", islands: ["Graue Insel", "Kupferhafen", "Krabbensand", "Möwenfels"] } },
			{ key: "minze", model: "mint", name: "Minze", aliases: ["pfefferminze", "mint"], kind: "nutz", seed: "samen-minze", grow: [6 * 3600_000, 18 * 3600_000], ripeWorldMs: 6 * 24 * 3600_000, yields: { proto: "minze", count: 2 }, color: "#5aa860", wild: { decor: "herbs", islands: ["Nebelholm", "Rauchholm", "Schären"] } },
			{ key: "schnittlauch", model: "chives", name: "Schnittlauch", aliases: ["chives"], kind: "nutz", seed: "samen-schnittlauch", grow: [6 * 3600_000, 14 * 3600_000], ripeWorldMs: 6 * 24 * 3600_000, yields: { proto: "schnittlauch", count: 2 }, color: "#b88ad8", wild: { decor: "herbs", islands: ["Graue Insel", "Schären", "Rauchholm"] } },
			// the dyers' plants (clothes)
			{ key: "waid", model: "woad", name: "Färberwaid", aliases: ["waid", "woad"], kind: "nutz", seed: "samen-waid", grow: [8 * 3600_000, 22 * 3600_000], ripeWorldMs: 6 * 24 * 3600_000, yields: { proto: "waid", count: 2 }, color: "#e8d040", wild: { decor: "herbs", islands: ["Graue Insel", "Rauchholm", "Krabbensand"] } },
			{ key: "krapp", model: "madder", name: "Färberkrapp", aliases: ["krapp", "madder"], kind: "nutz", seed: "samen-krapp", grow: [12 * 3600_000, 30 * 3600_000], ripeWorldMs: 6 * 24 * 3600_000, yields: { proto: "krapp", count: 2 }, color: "#a8402a", wild: { decor: "herbs", islands: ["Kupferhafen", "Nebelholm", "Tangriff"] } },
			{ key: "faerberkamille", model: "chamomile", name: "Färberkamille", aliases: ["dyers chamomile"], kind: "nutz", seed: "samen-faerberkamille", grow: [6 * 3600_000, 18 * 3600_000], ripeWorldMs: 6 * 24 * 3600_000, yields: { proto: "faerberkamille", count: 2 }, color: "#f0c020", wild: { decor: "herbs", islands: ["Möwenfels", "Schären", "Graue Insel"] } },
		],
	},
	// docs/siedeln.en.md "Äcker und Getreide", step 3 part 1: fields of 4×4 in the light, sown and brought in by many hands;
	// barley, oats, beet and flax grow wild (their seed from "sammle samen"), wheat and potatoes come from Gesa
	fields: {
		epoch: 2, w: 4, h: 4, points: 2, maxFields: 1, keepWorldMs: 14 * 24 * 3600_000, seedPerCells: 4, sowPerCells: 8, harvestPerCells: 2,
		windowWorldMs: 2 * 24 * 3600_000, lateLoss: 0.5, tired: [1, 0.6, 0.35], fallowWorldMs: 3 * 24 * 3600_000,
		// bone meal from the mill: 2 on a growing field, half again as much harvest (docs/schlachten.en.md)
		dung: { proto: "knochenmehl", count: 2, factor: 1.5 },
		crops: [
			{ key: "weizen", model: "grain", name: "Weizen", aliases: ["wheat"], group: "Getreide", seed: "weizen", growWorldMs: 3 * 24 * 3600_000, yields: [{ proto: "weizen", perCell: 1 }], color: "#d9b44a" },
			{ key: "gerste", model: "grain", name: "Gerste", aliases: ["barley"], group: "Getreide", seed: "gerste", growWorldMs: 60 * 3600_000, yields: [{ proto: "gerste", perCell: 1 }], color: "#c8b06a", wild: { decor: "herbs" } },
			{ key: "hafer", model: "grain", name: "Hafer", aliases: ["oats"], group: "Getreide", seed: "hafer", growWorldMs: 2 * 24 * 3600_000, yields: [{ proto: "hafer", perCell: 1 }], color: "#cdbf8a", wild: { decor: "herbs", islands: ["Graue Insel", "Nebelholm", "Schären"] } },
			{ key: "kartoffel", model: "tuber", name: "Kartoffeln", aliases: ["kartoffel", "potato", "potatoes"], group: "Hackfrucht", seed: "kartoffel", growWorldMs: 3 * 24 * 3600_000, yields: [{ proto: "kartoffel", perCell: 1.5 }], color: "#6f8f3a" },
			{ key: "ruebe", model: "beet", name: "Rüben", aliases: ["rübe", "ruebe", "rueben", "beet"], group: "Rüben", seed: "samen-ruebe", growWorldMs: 2 * 24 * 3600_000, yields: [{ proto: "ruebe", perCell: 1 }, { proto: "samen-ruebe", perCell: 0.5 }], color: "#9a3a5a", wild: { decor: "herbs", islands: ["Graue Insel", "Kupferhafen", "Krabbensand"] } },
			{ key: "flachs", model: "flax", name: "Flachs", aliases: ["lein", "flax"], group: "Flachs", seed: "leinsamen", growWorldMs: 60 * 3600_000, yields: [{ proto: "flachs", perCell: 1 }, { proto: "leinsamen", perCell: 0.5 }], color: "#6a8fd0", wild: { decor: "flowers" } },
			// peas and beans feed the soil (their roots bind nitrogen from the air): what else grows there next gives a quarter more
			{ key: "erbse", model: "pea", name: "Erbsen", aliases: ["erbse", "pea", "peas"], group: "Hülsenfrüchte", enriches: 1.25, seed: "erbse", growWorldMs: 2 * 24 * 3600_000, yields: [{ proto: "erbse", perCell: 1.25 }], color: "#7cc054", wild: { decor: "herbs", islands: ["Graue Insel", "Kupferhafen", "Krabbensand"] } },
			{ key: "bohne", model: "bean", name: "Buschbohnen", aliases: ["buschbohne", "bohne", "bohnen", "bean", "beans"], group: "Hülsenfrüchte", enriches: 1.25, seed: "bohne", growWorldMs: 60 * 3600_000, yields: [{ proto: "bohne", perCell: 1.25 }], color: "#4f8a34" },
		],
	},
	// docs/siedeln.en.md "Bäume": a tree takes a cell and a point of light, grows over days of the second clock (its
	// stages times the patience) and stands until it is felled; birch and willow sprout again from the stump
	trees: {
		points: 1, maxTrees: 8, spade: "spaten", axe: "axt", decor: ["T", "A"], seedWeight: 3,
		sorts: [
			{ key: "birke", model: "birch", name: "Birke", a: "eine Birke", the: "die Birke", aliases: ["birken", "birch"], seed: "samen-birke", grow: [24 * 3600_000, 2 * 24 * 3600_000], fell: [{ proto: "scheit", count: 4 }], sprouts: true, color: "#e8e4d8", wild: { islands: ["Graue Insel", "Nebelholm", "Rauchholm"] } },
			{ key: "kopfweide", model: "willow", name: "Kopfweide", a: "eine Kopfweide", the: "die Kopfweide", aliases: ["weide", "weiden", "kopfweiden", "willow"], seed: "weidensteckling", grow: [24 * 3600_000, 24 * 3600_000], fell: [{ proto: "scheit", count: 2 }], sprouts: true, crop: { yields: [{ proto: "scheit", count: 2 }, { proto: "weidensteckling", count: 1 }], everyWorldMs: 2 * 24 * 3600_000, cut: true }, color: "#9ab86a", wild: { islands: ["Graue Insel", "Kupferhafen", "Krabbensand"] } },
			{ key: "apfelbaum", model: "apple", name: "Apfelbaum", a: "ein Apfelbaum", the: "den Apfelbaum", aliases: ["apfelbäume", "apfelbaeume", "apple tree"], seed: "apfelkern", grow: [2 * 24 * 3600_000, 2 * 24 * 3600_000], fell: [{ proto: "scheit", count: 3 }], crop: { yields: [{ proto: "apfel", count: 4 }], everyWorldMs: 24 * 3600_000, seedChance: 0.3 }, fruit: "Äpfel", color: "#d8402a", wild: { islands: ["Graue Insel", "Kupferhafen", "Rauchholm"] } },
			{ key: "birnbaum", model: "pear", name: "Birnbaum", a: "ein Birnbaum", the: "den Birnbaum", aliases: ["birnbäume", "birnbaeume", "pear tree"], seed: "birnenkern", grow: [2 * 24 * 3600_000, 2 * 24 * 3600_000], fell: [{ proto: "scheit", count: 3 }], crop: { yields: [{ proto: "birne", count: 4 }], everyWorldMs: 24 * 3600_000, seedChance: 0.3 }, fruit: "Birnen", color: "#c8c040", wild: { islands: ["Nebelholm", "Kupferhafen", "Krabbensand"] } },
			{ key: "eiche", model: "oak", name: "Eiche", a: "eine Eiche", the: "die Eiche", aliases: ["eichen", "oak"], seed: "eichel", grow: [3 * 24 * 3600_000, 4 * 24 * 3600_000], fell: [{ proto: "scheit", count: 10 }], crop: { yields: [{ proto: "eichel", count: 3 }], everyWorldMs: 2 * 24 * 3600_000 }, fruit: "Eicheln", color: "#6a8a3a", wild: { islands: ["Nebelholm", "Rauchholm"] } },
			{ key: "sanddorn", model: "buckthorn", bush: true, name: "Sanddorn", a: "ein Sanddorn", the: "den Sanddorn", aliases: ["sanddornstrauch", "sea buckthorn"], seed: "sanddornkern", grow: [24 * 3600_000, 2 * 24 * 3600_000], fell: [{ proto: "scheit", count: 1 }], sprouts: true, crop: { yields: [{ proto: "sanddorn", count: 3 }], everyWorldMs: 24 * 3600_000, seedChance: 0.3 }, fruit: "Beeren", color: "#f08a1c", wild: { islands: ["Graue Insel", "Krabbensand", "Schären", "Möwenfels"] } },
			{ key: "kornelkirsche", model: "cornel", bush: true, name: "Kornelkirsche", a: "eine Kornelkirsche", the: "die Kornelkirsche", aliases: ["kornelkirschen", "kornelle", "cornelian cherry"], seed: "kornelkern", grow: [2 * 24 * 3600_000, 2 * 24 * 3600_000], fell: [{ proto: "scheit", count: 2 }], sprouts: true, crop: { yields: [{ proto: "kornelkirsche", count: 3 }], everyWorldMs: 24 * 3600_000, seedChance: 0.3 }, fruit: "Kornelkirschen", color: "#a81c2c", wild: { islands: ["Nebelholm", "Kupferhafen", "Rauchholm"] } },
		],
	},
	// docs/siedeln.en.md "Epochen", step 4 part 1: an island's held stock (by light points) reaches the village at 15 points,
	// the town at 40, the net at 80 (settings epoch.dorf, epoch.stadt, epoch.netz); mill, bakery, pen, loom and fields
	// are village plans
	// docs/siedeln.en.md "Siedlungen und Besitz", step 4 part 2: three huts of two owners in a room may found a settlement
	settlement: { plan: "huette", huts: 3, owners: 2 },
	epochs: { names: ["Fischerdorf", "Dorf", "Stadt", "Netz"], a: ["ein Fischerdorf", "ein Dorf", "eine Stadt", "ein Netz"], checkWorldMs: 3600_000 },
	// docs/siedeln.en.md "Wild im Nebel", step 2 part 3: hares at the beds of rooms in fog, none while the fire burns
	wild: {
		checkWorldMs: 20 * 60_000, chance: [0, 0.04, 0.12, 0.25], nightFactor: 2, maxPerRoom: 2, eatAfterWorldMs: 30 * 60_000, scareReach: 3,
		hare: { name: "Hase", icon: "items/hase.png" }, fence: [{ proto: "treibholz", count: 2 }, { proto: "tangseil", count: 1 }], scarecrow: "vogelscheuche", scarecrowReach: 3,
		// step 3 part 4: deer graze the growing fields, foxes take a hen at night, mice eat grain and flour from the chests
		prey: [
			{ key: "reh", name: "Reh", aliases: ["rehe", "deer"], nom: "ein Reh", the: "das Reh", acc: "das Reh", none: "kein Reh", goes: "zieht", to: "an den Acker von {owner}", icon: "items/reh.png",
				chance: [0, 0.03, 0.08, 0.16], nightFactor: 2, eatAfterWorldMs: 45 * 60_000, bite: 0.15, keep: 0.55 },
			{ key: "fuchs", name: "Fuchs", aliases: ["füchse", "fuechse", "fox"], nom: "ein Fuchs", the: "der Fuchs", acc: "den Fuchs", none: "kein Fuchs", goes: "schleicht", to: "an den Stall von {owner}", icon: "items/fuchs.png",
				chance: [0, 0.03, 0.08, 0.15], nightFactor: 2, dayFactor: 0.1, eatAfterWorldMs: 30 * 60_000, houses: ["huehnerstall"] },
			{ key: "maus", name: "Maus", aliases: ["mäuse", "maeuse", "mouse"], nom: "eine Maus", the: "die Maus", acc: "die Maus", none: "keine Maus", goes: "huscht", to: "an die Truhe von {owner}", icon: "items/maus.png",
				chance: [0, 0.04, 0.1, 0.2], nightFactor: 2, eatAfterWorldMs: 30 * 60_000, eats: ["weizen", "gerste", "hafer", "mehl", "brot", "kaese", "bratwurst", "speck", "schinken", "raeucherwurst"], take: 2, trap: "mausefalle" },
			// step 7: gulls by day at the rack of a smokehouse (its chest); a net laid on it keeps them off
			{ key: "moewe", name: "Möwe", aliases: ["möwen", "moewen", "moewe", "gull", "seagull"], nom: "eine Möwe", the: "die Möwe", acc: "die Möwe", none: "keine Möwe", goes: "flattert", to: "an das Räuchergestell von {owner}", icon: "items/moewe.png",
				chance: [0, 0.05, 0.12, 0.22], nightFactor: 0.2, eatAfterWorldMs: 20 * 60_000, houses: ["raeucherei"], eats: ["fisch", "raeucherfisch", "speck", "schinken", "raeucherwurst", "trockenfleisch"], take: 2, trap: "netz" },
		],
		// fed, the geese keep hares and foxes from their room, a dog hares, deer and foxes, a cat the mice
		guards: [
			{ by: "gans", kinds: ["hase", "fuchs"], says: "Die Gänse schnattern los" },
			{ by: "hund", kinds: ["hase", "reh", "fuchs"], says: "Der Hund schlägt an" },
			{ by: "katze", kinds: ["maus"], says: "Die Katze springt" },
		],
		keepers: [
			{ key: "hund", proto: "hund", name: "Hund", the: "der Hund", acc: "den Hund", none: "kein Hund", feed: ["ei", "brot", "kaese", "milch"] },
			{ key: "katze", proto: "katze", name: "Katze", the: "die Katze", acc: "die Katze", none: "keine Katze", feed: ["milch", "ei", "kaese"] },
		],
		fieldFence: [{ proto: "treibholz", count: 6 }, { proto: "tangseil", count: 2 }], coopFence: [{ proto: "treibholz", count: 3 }, { proto: "tangseil", count: 1 }],
		// a fence of planks, without a rope
		fenceAlt: [{ proto: "bohle", count: 2 }], fieldFenceAlt: [{ proto: "bohle", count: 5 }], coopFenceAlt: [{ proto: "bohle", count: 3 }],
	},
	// docs/siedeln.en.md "Warenketten", step 3 part 2: grain to flour at the mill (an hour a handful, a storm surge on its
	// island grinds six hours ahead); flour to bread in the bakery's oven, flax to linen with a spindle
	quarry: { plan: "steinbruch", tool: "spitzhacke", makes: "stein", count: 3 },
	clay: { plan: "lehmgrube", tool: "spaten", makes: "lehm", count: 3 },
	// docs/schlachten.en.md: the salt garden gives 3 salt as work, without a tool ("harke")
	salt: { plan: "salzgarten", makes: "salz", count: 3 },
	townhall: { plan: "rathaus", voteWorldMs: 24 * 3600_000, zoneRadius: 3, maxTax: 5 },
	growth: { strip: 4, fullShare: 0.5, minW: 32, minH: 24, maxW: 48, maxH: 32, tile: "," },
	// docs/siedeln.en.md "Food": there is no hunger, whoever eats only rests less
	// what everybody works for together (engine/commands/goal.ts): the island of birds, freed part by part
	goal: {
		name: "Vogelinsel", perDay: 30, text: "Im Nebel westlich vom Möwennest liegt eine Insel voller Vögel. Gemeinsam holt ihr sie heraus, Teil für Teil. Alle dürfen helfen, vom ersten Tag an.",
		parts: [
			{ key: "kiesstrand", name: "Kiesstrand", desc: "Ein Strand aus runden Steinen. Dort braucht der Kahn einen Steg, damit er anlegen kann.", needs: [{ proto: "treibholz", count: 150 }, { proto: "bohle", count: 40 }, { proto: "tangseil", count: 30 }],
				done: "Der Nebel im Westen reißt auf! Ihr habt den Kiesstrand der Vogelinsel befreit. Vom Möwennest setzt jetzt ein Kahn über." },
			{ key: "schilfsee", name: "Schilfsee", desc: "Ein stiller See mit hohem Schilf, für Schwäne, Enten und Taucher." },
			{ key: "storchenwiese", name: "Storchenwiese", desc: "Eine feuchte Wiese voller Blumen, auf der Störche und Kiebitze leben." },
			{ key: "alter-wald", name: "Alter Wald", desc: "Hohe alte Bäume an einem klaren Bach, für Spechte, Eisvogel und Wasseramsel." },
			{ key: "falkenfels", name: "Falkenfels", desc: "Ein Felsen mit einem alten Leuchtturm. Sein Licht zeigt die nächste Insel." },
		],
	},
	ranks: [{ name: "Bekannt", points: 50 }, { name: "Geachtet", points: 150 }, { name: "Ehrenbürger_in", points: 400 }],
	// the meadow's animals (engine/commands/meadow.ts): they settle where someone made them a home, and help the beds there
	meadow: {
		chance: 0.08, stayMs: 2 * 24 * 3600_000, reach: 4, harvest: 0.12, harvestMost: 0.3, weeds: 0.15, weedsMost: 0.6,
		kinds: [
			{ key: "amsel", name: "Amsel", the: "die Amsel", none: "keine Amsel", aliases: ["amseln", "blackbird"], icon: "items/amsel.png", needs: [{ what: "tree", count: 3 }], wish: "drei ausgewachsene Bäume", comes: "Eine Amsel baut ihr Nest in einem Baum.", look: "Die Amsel hüpft ein Stück, bleibt stehen, legt den Kopf schief und zieht einen Wurm aus der Erde.", helps: "weeds" },
			{ key: "rotkehlchen", name: "Rotkehlchen", the: "das Rotkehlchen", none: "kein Rotkehlchen", aliases: ["robin"], icon: "items/rotkehlchen.png", needs: [{ what: "shrub", count: 2 }], wish: "zwei ausgewachsene Sträucher", comes: "Ein Rotkehlchen zieht in die Sträucher ein.", look: "Das Rotkehlchen sitzt auf einem Zweig, knickst und sieht dich mit großen dunklen Augen an.", helps: "weeds" },
			{ key: "steinkauz", name: "Steinkauz", the: "der Steinkauz", none: "kein Steinkauz", aliases: ["kauz", "eule", "little owl", "owl"], icon: "items/steinkauz.png", needs: [{ what: "tree", count: 1, of: ["kopfweide"] }], wish: "eine ausgewachsene Kopfweide", comes: "Ein Steinkauz bezieht die Höhle einer Kopfweide.", look: "Der Steinkauz sitzt still da, dreht den Kopf fast ganz nach hinten und blinzelt mit gelben Augen.", helps: "mice" },
			{ key: "schmetterling", name: "Tagpfauenauge", the: "das Tagpfauenauge", none: "kein Tagpfauenauge", aliases: ["schmetterling", "falter", "butterfly", "peacock butterfly"], icon: "items/schmetterling.png", needs: [{ what: "flower", count: 4 }], wish: "vier blühende Zierblumen", comes: "Ein Tagpfauenauge flattert um die Blumen.", look: "Das Tagpfauenauge klappt die Flügel auf, und vier große Augen sehen dich an.", helps: "harvest" },
			{ key: "hummel", name: "Hummel", the: "die Hummel", none: "keine Hummel", aliases: ["hummeln", "bumblebee"], icon: "items/hummel.png", needs: [{ what: "plant", count: 3, of: ["kamille", "minze", "schnittlauch", "tomate", "faerberkamille", "waid"] }], wish: "drei Kräuter oder Tomaten im Beet", comes: "Eine Hummel brummt von Kraut zu Kraut.", look: "Die Hummel krabbelt in eine Blüte, brummt laut und kommt gelb von Pollen wieder heraus.", helps: "harvest" },
			{ key: "marienkaefer", name: "Marienkäfer", the: "der Marienkäfer", none: "kein Marienkäfer", aliases: ["marienkäfer", "ladybird", "ladybug"], icon: "items/marienkaefer.png", needs: [{ what: "plant", count: 8 }], wish: "acht Pflanzen in den Beeten", comes: "Ein Marienkäfer landet auf einem Blatt.", look: "Der Marienkäfer läuft einen Stängel hoch, findet eine Blattlaus und frisst sie auf.", helps: "weeds" },
			{ key: "igel", name: "Igel", the: "der Igel", none: "kein Igel", aliases: ["hedgehog"], icon: "items/igel.png", needs: [{ what: "building", count: 1, of: ["komposthaufen"] }, { what: "shrub", count: 1 }], wish: "einen Komposthaufen und einen ausgewachsenen Strauch", comes: "Ein Igel zieht unter den Strauch am Komposthaufen.", look: "Der Igel schnauft durchs Gras, findet eine Schnecke und schmatzt.", helps: "weeds" },
			{ key: "frosch", name: "Grasfrosch", the: "der Grasfrosch", none: "kein Grasfrosch", aliases: ["frosch", "frog"], icon: "items/frosch.png", needs: [{ what: "building", count: 1, of: ["teich"] }], wish: "einen Teich", comes: "Ein Grasfrosch findet den Teich.", look: "Der Grasfrosch sitzt am Ufer, seine Kehle zuckt. Dann schnellt die Zunge heraus, und eine Mücke ist weg.", helps: "weeds" },
			{ key: "libelle", name: "Libelle", the: "die Libelle", none: "keine Libelle", aliases: ["libellen", "dragonfly"], icon: "items/libelle.png", needs: [{ what: "building", count: 1, of: ["teich"] }, { what: "flower", count: 2 }], wish: "einen Teich und zwei blühende Zierblumen", comes: "Eine Libelle schwirrt über den Teich.", look: "Die Libelle steht in der Luft, schießt zur Seite und steht wieder. Ihre Flügel glänzen in der Sonne." },
			{ key: "lerche", name: "Feldlerche", the: "die Feldlerche", none: "keine Feldlerche", aliases: ["lerche", "skylark"], icon: "items/lerche.png", needs: [{ what: "fallow", count: 1 }], wish: "einen Acker, der brach liegt", comes: "Eine Feldlerche brütet auf dem brachen Acker.", look: "Die Feldlerche steigt singend in den Himmel, bis sie nur noch ein Punkt ist.", helps: "weeds" },
			// the birds of the island in the fog
			{ key: "flussregenpfeifer", name: "Flussregenpfeifer", the: "der Flussregenpfeifer", none: "kein Flussregenpfeifer", aliases: ["regenpfeifer", "little ringed plover", "plover"], icon: "items/flussregenpfeifer.png", needs: [{ what: "place", count: 1, of: ["kiesstrand"] }], wish: "den Kiesstrand der Vogelinsel", comes: "Ein Flussregenpfeifer trippelt über den Kies.", look: "Der Flussregenpfeifer rennt ein Stück, bleibt plötzlich stehen, pickt etwas auf und rennt weiter." },
			{ key: "flussuferlaeufer", name: "Flussuferläufer", the: "der Flussuferläufer", none: "kein Flussuferläufer", aliases: ["uferläufer", "common sandpiper", "sandpiper"], icon: "items/flussuferlaeufer.png", needs: [{ what: "place", count: 1, of: ["kiesstrand"] }], wish: "den Kiesstrand der Vogelinsel", comes: "Ein Flussuferläufer landet am Wasser.", look: "Der Flussuferläufer steht auf einem Stein und wippt ununterbrochen mit dem Schwanz." },
			{ key: "kormoran", name: "Kormoran", the: "der Kormoran", none: "kein Kormoran", aliases: ["cormorant"], icon: "items/kormoran.png", needs: [{ what: "place", count: 1, of: ["kiesstrand"] }], wish: "den Kiesstrand der Vogelinsel", comes: "Ein Kormoran setzt sich auf einen Pfahl.", look: "Der Kormoran kommt vom Tauchen zurück, breitet die Flügel weit aus und lässt sie im Wind trocknen." },
			{ key: "graureiher", name: "Graureiher", the: "der Graureiher", none: "kein Graureiher", aliases: ["reiher", "fischreiher", "grey heron", "heron"], icon: "items/graureiher.png", needs: [{ what: "place", count: 1, of: ["kiesstrand"] }], wish: "den Kiesstrand der Vogelinsel", comes: "Ein Graureiher landet im flachen Wasser.", look: "Der Graureiher steht so still, dass man ihn für einen Ast hält. Dann stößt sein Schnabel blitzschnell ins Wasser." },
			{ key: "silberreiher", name: "Silberreiher", the: "der Silberreiher", none: "kein Silberreiher", aliases: ["great egret", "egret"], icon: "items/silberreiher.png", needs: [{ what: "place", count: 1, of: ["kiesstrand"] }], wish: "den Kiesstrand der Vogelinsel", comes: "Ein Silberreiher schwebt heran, ganz in Weiß.", look: "Der Silberreiher schreitet langsam durchs Wasser und hebt jeden Fuß ganz vorsichtig." },
		],
	},
	// clothes (engine/commands/clothes.ts): what one wears, and the colours made of the three dyes
	clothes: {
		plain: "#e6dcc4",
		garments: [{ proto: "leinenkleid", slot: "top", dress: true, ending: "es" }, { proto: "leinenhemd", slot: "top", ending: "es" }, { proto: "leinenhose", slot: "legs", ending: "e" }],
		colours: [
			{ key: "blau", name: "Blau", adjective: "Blau", color: "#3f6fb0", needs: ["farbe-blau"], words: ["blue"] },
			{ key: "rot", name: "Rot", adjective: "Rot", color: "#b5402f", needs: ["farbe-rot"], words: ["red"] },
			{ key: "gelb", name: "Gelb", adjective: "Gelb", color: "#e0b63a", needs: ["farbe-gelb"], words: ["yellow"] },
			{ key: "gruen", name: "Grün", adjective: "Grün", color: "#4f8f4a", needs: ["farbe-blau", "farbe-gelb"], words: ["grün", "green"] },
			{ key: "orange", name: "Orange", adjective: "Orangefarben", color: "#d9782c", needs: ["farbe-rot", "farbe-gelb"], words: ["orangefarben"] },
			{ key: "violett", name: "Violett", adjective: "Violett", color: "#7f5aa6", needs: ["farbe-blau", "farbe-rot"], words: ["lila", "purple", "violet"] },
		],
	},
	// the nature book (engine/commands/nature.ts): a page for each plant and animal, found by harvesting, gathering, keeping or meeting it
	nature: {
		points: 10,
		chapters: [
			{ key: "blumen", name: "Blumen und Kräuter", hint: "Suche mit „sammle samen“ zwischen wilden Blumen und Kräutern, auf jeder Insel wächst etwas anderes.", gift: { proto: "samen-nebelblume", count: 3 } },
			{ key: "feld", name: "Gemüse und Feldfrüchte", hint: "Manches wächst wild, Tomatensamen, Weizen, Kartoffeln und Bohnen hat Gesa am Markt von Kupferhafen.", gift: { proto: "superduenger", count: 3 } },
			{ key: "farben", name: "Färberpflanzen", hint: "Sie wachsen wild, jede auf anderen Inseln. Gesa am Markt von Kupferhafen hat ein paar Samen.", gift: { proto: "leinen", count: 2 } },
			{ key: "baum", name: "Bäume und Sträucher", hint: "Wo wilde Bäume stehen, findet „sammle samen“ ihre Kerne.", gift: { proto: "kornelkern", count: 2 } },
			{ key: "hof", name: "Tiere am Haus", hint: "Gesa verkauft Tiere; das Rind kommt erst in die Stadt.", gift: { proto: "kraftfutter", count: 6 } },
			{ key: "wiese", name: "Tiere der Wiese", hint: "Sie kommen von selbst, wenn sie ein Zuhause finden. Tippe ein graues Tier an, dann siehst du, was es sucht.", gift: { proto: "samen-nebelblume", count: 4 } },
			{ key: "suesswasser", name: "Tiere im Süßwasser", hint: "Bau einen Fischteich. Setzkarpfen und Setzforellen hat Gesa am Markt von Kupferhafen.", gift: { proto: "kraftfutter", count: 3 } },
			{ key: "vogelinsel", name: "Vögel der Vogelinsel", hint: "Sie leben auf der Insel im Nebel. Auf der Seite „Ziel“ siehst du, wie ihr sie gemeinsam herausholt.", gift: { proto: "daunen", count: 3 } },
			{ key: "wild", name: "Wilde Tiere", hint: "Sie kommen aus dem Nebel. Wer eines verscheucht, hat es aus der Nähe gesehen.", gift: { proto: "samen-nebelblume", count: 3 } },
		],
		pages: [
			{ key: "strandnelke", chapter: "blumen", name: "Strandnelke", latin: "Armeria maritima", of: ["strandnelke", "samen-strandnelke"], icon: "items/strandnelke.png", fact: "Sie wächst am Meer, wo andere Pflanzen am Salz eingehen. Über feine Drüsen in den Blättern scheidet sie das Salz wieder aus." },
			{ key: "duenenrose", chapter: "blumen", name: "Dünenrose", latin: "Rosa spinosissima", of: ["duenenrose", "samen-duenenrose"], icon: "items/duenenrose.png", fact: "Ihre Wurzeln laufen weit durch den Sand und halten die Düne fest. In den Hagebutten steckt viel Vitamin C." },
			{ key: "nebelblume", chapter: "blumen", name: "Nebelblume", of: ["nebelblume", "samen-nebelblume"], icon: "items/nebelblume.png", fact: "Diese Blume gibt es nur in dieser Welt. Echte Pflanzen in Nebelgebieten trinken aber wirklich Tropfen aus der Luft." },
			{ key: "kamille", chapter: "blumen", name: "Kamille", latin: "Matricaria chamomilla", of: ["kamille", "samen-kamille"], icon: "items/kamille.png", fact: "Schneidet man das gelbe Köpfchen der Echten Kamille auf, ist es innen hohl. Daran erkennt man sie." },
			{ key: "minze", chapter: "blumen", name: "Minze", latin: "Mentha", of: ["minze", "samen-minze"], icon: "items/minze.png", fact: "Sie breitet sich mit Ausläufern unter der Erde aus. Das Kühle auf der Zunge kommt vom Menthol: Es reizt die Nerven, die Kälte melden." },
			{ key: "schnittlauch", chapter: "blumen", name: "Schnittlauch", latin: "Allium schoenoprasum", of: ["schnittlauch", "samen-schnittlauch"], icon: "items/schnittlauch.png", fact: "Er ist mit Zwiebel und Knoblauch verwandt. Lässt man ihn blühen, freuen sich die Bienen über seine lila Kugeln." },
			{ key: "hopfen", chapter: "blumen", name: "Hopfen", latin: "Humulus lupulus", of: ["hopfen", "samen-hopfen"], icon: "items/hopfen.png", fact: "Er klettert immer rechtsherum an seiner Stange hoch und schafft an einem warmen Tag bis zu 30 Zentimeter." },
			{ key: "strandkohl", chapter: "feld", name: "Meerkohl", latin: "Crambe maritima", of: ["kohl", "samen-strandkohl"], icon: "items/kohl.png", fact: "Der echte Meerkohl wächst an Nord- und Ostsee. Seine Früchte schwimmen und kommen mit den Wellen zu neuen Stränden." },
			{ key: "moehre", chapter: "feld", name: "Möhre", latin: "Daucus carota", of: ["moehre", "samen-moehre"], icon: "items/moehre.png", fact: "Wilde Möhren sind weiß und dünn. Die orangen wurden erst von Menschen gezüchtet." },
			{ key: "tomate", chapter: "feld", name: "Tomate", latin: "Solanum lycopersicum", of: ["tomate", "samen-tomate"], icon: "items/tomate.png", fact: "Sie kommt aus Südamerika. Viele Leute in Europa hielten sie lange für giftig und zogen sie nur als Zierpflanze." },
			{ key: "erbse", chapter: "feld", name: "Erbse", latin: "Pisum sativum", of: ["erbse"], icon: "items/erbse.png", fact: "An ihren Wurzeln leben Bakterien, die Stickstoff aus der Luft holen. So düngt die Erbse den Boden für die nächste Pflanze." },
			{ key: "bohne", chapter: "feld", name: "Buschbohne", latin: "Phaseolus vulgaris", of: ["bohne"], icon: "items/bohne.png", fact: "Rohe Bohnen sind giftig, erst durch Kochen werden sie essbar. Auch Bohnen machen den Boden fruchtbar." },
			{ key: "kartoffel", chapter: "feld", name: "Kartoffel", latin: "Solanum tuberosum", of: ["kartoffel"], icon: "items/kartoffel.png", fact: "Die Knolle ist keine Wurzel, sondern ein verdickter Stängel unter der Erde. Die Menschen in den Anden bauen sie seit Jahrtausenden an." },
			{ key: "ruebe", chapter: "feld", name: "Rübe", latin: "Beta vulgaris", of: ["ruebe", "samen-ruebe"], icon: "items/ruebe.png", fact: "Im ersten Jahr sammelt sie Vorrat in ihrer Wurzel, erst im zweiten blüht sie." },
			{ key: "weizen", chapter: "feld", name: "Weizen", latin: "Triticum aestivum", of: ["weizen"], icon: "items/weizen.png", fact: "Er stammt von wilden Gräsern ab. Vor rund 10.000 Jahren begannen Menschen im Nahen Osten, ihn auszusäen." },
			{ key: "gerste", chapter: "feld", name: "Gerste", latin: "Hordeum vulgare", of: ["gerste"], icon: "items/gerste.png", fact: "An ihren langen Grannen erkennt man sie von weitem. Sie verträgt mehr Salz im Boden als Weizen." },
			{ key: "hafer", chapter: "feld", name: "Hafer", latin: "Avena sativa", of: ["hafer"], icon: "items/hafer.png", fact: "Seine Körner hängen einzeln an einer lockeren Rispe, nicht dicht in einer Ähre. Haferflocken sind gewalzte Haferkörner." },
			{ key: "flachs", chapter: "feld", name: "Flachs", latin: "Linum usitatissimum", of: ["flachs", "leinsamen"], icon: "items/flachs.png", fact: "Jede blaue Blüte ist nur einen Vormittag lang offen. Aus den Fasern der Stängel wird Leinen." },
			{ key: "waid", chapter: "farben", name: "Färberwaid", latin: "Isatis tinctoria", of: ["waid", "samen-waid"], icon: "items/waid.png", fact: "Er blüht gelb und färbt trotzdem blau. Der Stoff kommt grünlich aus dem Farbbad und wird erst an der Luft blau." },
			{ key: "krapp", chapter: "farben", name: "Färberkrapp", latin: "Rubia tinctorum", of: ["krapp", "samen-krapp"], icon: "items/krapp.png", fact: "Die Farbe steckt in den Wurzeln, und die brauchen etwa drei Jahre. Schon im alten Ägypten färbte man damit rot." },
			{ key: "faerberkamille", chapter: "farben", name: "Färberkamille", latin: "Cota tinctoria", of: ["faerberkamille", "samen-faerberkamille"], icon: "items/faerberkamille.png", fact: "Ihre Blüten färben Wolle und Leinen goldgelb. Mit blauem Waid überfärbt wird daraus Grün." },
			{ key: "birke", chapter: "baum", name: "Birke", latin: "Betula pendula", of: ["samen-birke"], icon: "items/samen-birke.png", fact: "Die weiße Rinde wirft das Sonnenlicht zurück, so heizt sich der Stamm im Winter nicht auf. Als einer der ersten Bäume wächst sie auf kahlem Boden." },
			{ key: "kopfweide", chapter: "baum", name: "Kopfweide", latin: "Salix alba", of: ["weidensteckling"], icon: "items/weidensteckling.png", fact: "Ein Ast in feuchter Erde genügt, und es wächst ein neuer Baum. In den Höhlen alter Kopfweiden wohnt gern der Steinkauz." },
			{ key: "apfelbaum", chapter: "baum", name: "Apfelbaum", latin: "Malus domestica", of: ["apfel", "apfelkern"], icon: "items/apfel.png", fact: "Aus dem Kern wächst fast nie wieder derselbe Apfel. Deshalb setzt man einen Zweig der guten Sorte auf einen anderen Baum: Das heißt Veredeln." },
			{ key: "birnbaum", chapter: "baum", name: "Birnbaum", latin: "Pyrus communis", of: ["birne", "birnenkern"], icon: "items/birne.png", fact: "Birnen reifen von innen nach außen. Man pflückt sie besser etwas zu früh und lässt sie liegen." },
			{ key: "eiche", chapter: "baum", name: "Eiche", latin: "Quercus robur", of: ["eichel"], icon: "items/eichel.png", fact: "Der Eichelhäher vergräbt im Herbst Tausende Eicheln. Aus denen, die er nicht wiederfindet, wachsen neue Eichen." },
			{ key: "sanddorn", chapter: "baum", name: "Sanddorn", latin: "Hippophae rhamnoides", of: ["sanddorn", "sanddornkern"], icon: "items/sanddorn.png", fact: "Es gibt männliche und weibliche Sträucher, nur die weiblichen tragen Beeren. Seine Wurzeln halten den Sand der Dünen fest." },
			{ key: "kornelkirsche", chapter: "baum", name: "Kornelkirsche", latin: "Cornus mas", of: ["kornelkirsche", "kornelkern"], icon: "items/kornelkirsche.png", fact: "Sie ist gar keine Kirsche, sondern ein Hartriegel. Schon im Februar oder März blüht sie gelb und füttert die ersten Bienen." },
			{ key: "huhn", chapter: "hof", name: "Huhn", latin: "Gallus gallus domesticus", of: ["huhn", "kueken"], icon: "items/huhn.png", fact: "Hühner können viele Artgenossen am Gesicht unterscheiden. Im Staub baden sie, um Milben loszuwerden." },
			{ key: "ente", chapter: "hof", name: "Ente", latin: "Anas platyrhynchos domesticus", of: ["ente"], icon: "items/ente.png", fact: "Ihr Gefieder ist gefettet, Wasser perlt einfach ab. Das Fett verteilt sie mit dem Schnabel." },
			{ key: "gans", chapter: "hof", name: "Gans", latin: "Anser anser domesticus", of: ["gans"], icon: "items/gans.png", fact: "Gänse bleiben ihrem Partner meist ein Leben lang treu. Kommt ein Fremder, schnattern sie lauter als mancher Wachhund." },
			{ key: "schaf", chapter: "hof", name: "Schaf", latin: "Ovis aries", of: ["schaf"], icon: "items/schaf.png", fact: "Schafe merken sich die Gesichter von mindestens 50 anderen Schafen, und das über Jahre." },
			{ key: "ziege", chapter: "hof", name: "Ziege", latin: "Capra hircus", of: ["ziege"], icon: "items/ziege.png", fact: "Ihre Pupillen sind waagerechte Schlitze. So sieht sie fast rundum, wenn sich ein Feind anschleicht." },
			{ key: "schwein", chapter: "hof", name: "Schwein", latin: "Sus scrofa domesticus", of: ["schwein", "ferkel"], icon: "items/schwein.png", fact: "Schweine sind sehr klug und reinlich. Sie wälzen sich im Schlamm, weil sie kaum schwitzen können und sich so kühlen." },
			{ key: "rind", chapter: "hof", name: "Rind", latin: "Bos taurus", of: ["rind"], icon: "items/rind.png", fact: "Es kaut sein Futter zweimal. Sein Magen hat vier Teile, und darin helfen winzige Lebewesen beim Verdauen von Gras." },
			{ key: "biene", chapter: "hof", name: "Honigbiene", latin: "Apis mellifera", of: ["bienenvolk"], icon: "items/bienenvolk.png", fact: "Hat eine Biene gute Blüten gefunden, tanzt sie im Stock. Der Tanz zeigt den anderen Richtung und Entfernung." },
			{ key: "hund", chapter: "hof", name: "Hund", latin: "Canis lupus familiaris", of: ["hund"], icon: "items/hund.png", fact: "Ein Hund riecht viel feiner als ein Mensch. Er stammt vom Wolf ab und lebt seit weit über 10.000 Jahren bei uns." },
			{ key: "katze", chapter: "hof", name: "Katze", latin: "Felis catus", of: ["katze"], icon: "items/katze.png", fact: "Ihre Schnurrhaare sind so empfindlich, dass sie damit im Dunkeln fühlt, ob sie durch eine Lücke passt." },
			{ key: "amsel", chapter: "wiese", name: "Amsel", latin: "Turdus merula", of: ["amsel"], icon: "items/amsel.png", fact: "Nur das Männchen ist schwarz mit gelbem Schnabel, das Weibchen ist braun. Sie singt gern ganz früh am Morgen." },
			{ key: "rotkehlchen", chapter: "wiese", name: "Rotkehlchen", latin: "Erithacus rubecula", of: ["rotkehlchen"], icon: "items/rotkehlchen.png", fact: "Auch das Weibchen singt, sogar im Winter. Sein Nest versteckt es nah am Boden in Hecken und Nischen." },
			{ key: "steinkauz", chapter: "wiese", name: "Steinkauz", latin: "Athene noctua", of: ["steinkauz"], icon: "items/steinkauz.png", fact: "Er ist kaum größer als eine Amsel. Er brütet in Baumhöhlen, am liebsten in alten Kopfweiden und Obstbäumen." },
			{ key: "schmetterling", chapter: "wiese", name: "Tagpfauenauge", latin: "Aglais io", of: ["schmetterling"], icon: "items/schmetterling.png", fact: "Die großen Augen auf den Flügeln erschrecken Vögel. Seine Raupen fressen fast nur Brennnesseln." },
			{ key: "hummel", chapter: "wiese", name: "Hummel", latin: "Bombus", of: ["hummel"], icon: "items/hummel.png", fact: "Ihr dichter Pelz hält sie warm, darum fliegt sie schon, wenn es Bienen noch zu kalt ist. Mit ihrem Brummen schüttelt sie Pollen aus Tomatenblüten." },
			{ key: "marienkaefer", chapter: "wiese", name: "Marienkäfer", latin: "Coccinella septempunctata", of: ["marienkaefer"], icon: "items/marienkaefer.png", fact: "Eine einzige Larve frisst Hunderte Blattläuse. Die Punkte verraten nicht das Alter, sondern die Art." },
			{ key: "igel", chapter: "wiese", name: "Igel", latin: "Erinaceus europaeus", of: ["igel"], icon: "items/igel.png", fact: "Er trägt mehrere Tausend Stacheln. Milch verträgt er nicht, aber über eine Schale Wasser freut er sich im Sommer." },
			{ key: "frosch", chapter: "wiese", name: "Grasfrosch", latin: "Rana temporaria", of: ["frosch"], icon: "items/frosch.png", fact: "Er trinkt nicht mit dem Maul, sondern nimmt Wasser durch die Haut auf. Im Frühling kehrt er oft zu dem Teich zurück, in dem er geschlüpft ist." },
			{ key: "libelle", chapter: "wiese", name: "Libelle", latin: "Odonata", of: ["libelle"], icon: "items/libelle.png", fact: "Ihre Larve lebt oft jahrelang im Wasser. Sie bewegt ihre vier Flügel einzeln und kann sogar rückwärts fliegen." },
			{ key: "lerche", chapter: "wiese", name: "Feldlerche", latin: "Alauda arvensis", of: ["lerche"], icon: "items/lerche.png", fact: "Sie brütet am Boden und singt hoch in der Luft. Brach liegende Äcker helfen ihr, dort findet sie Platz und Insekten." },
			{ key: "karpfen", chapter: "suesswasser", name: "Karpfen", latin: "Cyprinus carpio", of: ["karpfen", "setzkarpfen"], icon: "items/karpfen.png", fact: "Im Maul hat er keine Zähne. Er zermahlt sein Futter mit Schlundzähnen tief im Rachen, und mit den Barteln am Maul tastet er im Schlamm." },
			{ key: "forelle", chapter: "suesswasser", name: "Bachforelle", latin: "Salmo trutta", of: ["forelle", "setzforelle"], icon: "items/forelle.png", fact: "Sie braucht kühles, klares Wasser mit viel Sauerstoff. Zum Laichen schlägt das Weibchen mit dem Schwanz eine Mulde in den Kies." },
			{ key: "flussregenpfeifer", chapter: "vogelinsel", name: "Flussregenpfeifer", latin: "Charadrius dubius", of: ["flussregenpfeifer"], icon: "items/flussregenpfeifer.png", fact: "Er legt seine Eier einfach zwischen die Kieselsteine. Sie sehen selbst wie Steine aus, so findet sie kaum jemand." },
			{ key: "flussuferlaeufer", chapter: "vogelinsel", name: "Flussuferläufer", latin: "Actitis hypoleucos", of: ["flussuferlaeufer"], icon: "items/flussuferlaeufer.png", fact: "Er wippt fast immer mit dem Hinterteil. Beim Fliegen gleitet er ganz dicht über dem Wasser." },
			{ key: "kormoran", chapter: "vogelinsel", name: "Kormoran", latin: "Phalacrocorax carbo", of: ["kormoran"], icon: "items/kormoran.png", fact: "Seine Federn saugen sich voll Wasser, deshalb taucht er so gut. Danach muss er sie mit ausgebreiteten Flügeln trocknen." },
			{ key: "graureiher", chapter: "vogelinsel", name: "Graureiher", latin: "Ardea cinerea", of: ["graureiher"], icon: "items/graureiher.png", fact: "Im Flug zieht er den Hals ein wie ein S. Daran erkennt man ihn: Störche strecken ihren Hals beim Fliegen aus." },
			{ key: "silberreiher", chapter: "vogelinsel", name: "Silberreiher", latin: "Ardea alba", of: ["silberreiher"], icon: "items/silberreiher.png", fact: "Früher jagte man ihn wegen seiner langen Schmuckfedern, die auf Hüten steckten. Heute ist er geschützt und wieder oft zu sehen." },
			{ key: "hase", chapter: "wild", name: "Hase", latin: "Lepus europaeus", of: ["hase"], icon: "items/hase.png", fact: "Der Feldhase gräbt keinen Bau, er drückt sich in eine flache Mulde. Seine Jungen kommen mit Fell und offenen Augen zur Welt." },
			{ key: "reh", chapter: "wild", name: "Reh", latin: "Capreolus capreolus", of: ["reh"], icon: "items/reh.png", fact: "Das Reh ist nicht die Frau vom Hirsch, sondern eine eigene Art. Kitze liegen still im Gras und haben fast keinen Geruch." },
			{ key: "fuchs", chapter: "wild", name: "Fuchs", latin: "Vulpes vulpes", of: ["fuchs"], icon: "items/fuchs.png", fact: "Er hört eine Maus sogar unter dem Schnee. Dann springt er hoch und stößt mit der Nase voran hinein." },
			{ key: "maus", chapter: "wild", name: "Maus", latin: "Mus musculus", of: ["maus"], icon: "items/maus.png", fact: "Eine Maus passt durch ein Loch, das kaum breiter ist als ein Finger. Untereinander singen Mäuse so hoch, dass wir es nicht hören." },
			{ key: "moewe", chapter: "wild", name: "Möwe", latin: "Larus argentatus", of: ["moewe"], icon: "items/moewe.png", fact: "Sie kann Meerwasser trinken: Drüsen über den Augen scheiden das Salz wieder aus. Mit den Füßen trampelt sie auf dem Boden, damit Würmer hochkommen." },
		],
	},
	food: { foods: { kraeutertee: 4 * 3600_000, tomatensuppe: 6 * 3600_000, erbsensuppe: 8 * 3600_000, bohneneintopf: 8 * 3600_000, sanddornsaft: 3 * 3600_000, kornelkonfituere: 4 * 3600_000, tomate: 2 * 3600_000, erbse: 3600_000, sanddorn: 3600_000, kornelkirsche: 3600_000, grillhaehnchen: 8 * 3600_000, grillkarpfen: 9 * 3600_000, grillforelle: 8 * 3600_000, huehnersuppe: 8 * 3600_000, zwieback: 4 * 3600_000, fischsuppe: 8 * 3600_000, entenbraten: 10 * 3600_000, gaensebraten: 14 * 3600_000, lammbraten: 12 * 3600_000, eintopf: 10 * 3600_000, schweinebraten: 12 * 3600_000, bratwurst: 6 * 3600_000, steak: 10 * 3600_000, rinderbraten: 14 * 3600_000, speck: 6 * 3600_000, schinken: 10 * 3600_000, raeucherwurst: 8 * 3600_000, schmalzbrot: 6 * 3600_000, poekelfleisch: 8 * 3600_000, trockenfleisch: 8 * 3600_000, festessen: 24 * 3600_000, honig: 6 * 3600_000, brot: 12 * 3600_000, bier: 2 * 3600_000, raeucherfisch: 10 * 3600_000, kaese: 8 * 3600_000, fisch: 5 * 3600_000, ei: 4 * 3600_000, ruehrei: 8 * 3600_000, kohlsuppe: 6 * 3600_000, kohlroulade: 10 * 3600_000, sauerkraut: 4 * 3600_000, honigbrot: 8 * 3600_000, met: 3 * 3600_000, pfannkuchen: 6 * 3600_000, kuchen: 12 * 3600_000, moehre: 3 * 3600_000, kartoffel: 3 * 3600_000, apfel: 2 * 3600_000, birne: 2 * 3600_000, apfelsaft: 3 * 3600_000, birnensaft: 3 * 3600_000, apfelkompott: 6 * 3600_000, birnenkompott: 6 * 3600_000 }, maxWorldMs: 24 * 3600_000, restFactor: 1.5, table: { proto: "tisch", factor: 1.25 } },
	keeps: [
		{ proto: "fass", keeps: ["kraeutertee", "apfelsaft", "birnensaft", "sanddornsaft", "tomatensuppe", "erbsensuppe", "bohneneintopf", "kohlsuppe", "huehnersuppe", "fischsuppe", "eintopf", "huehnchen", "entenfleisch", "gaensefleisch", "lammfleisch", "ziegenfleisch", "schweinefleisch", "speckseite", "rindfleisch", "rinderfilet"], factor: 2 },
		{ proto: "obstkiste", keeps: ["apfel", "birne", "tomate", "sanddorn", "kornelkirsche"], factor: 2 },
		{ proto: "speiseschrank", keeps: ["kohlroulade", "grillhaehnchen", "grillkarpfen", "grillforelle", "entenbraten", "gaensebraten", "lammbraten", "schweinebraten", "bratwurst", "steak", "rinderbraten", "schmalzbrot", "ruehrei", "pfannkuchen", "kuchen", "honigbrot", "festessen"], factor: 2 },
	],
	fishing: { plan: "steg", net: "netz", catch: [{ proto: "fisch", weight: 16 }, { proto: "tang", weight: 3 }, { proto: "muschel", weight: 2 }, { proto: "bernstein", weight: 1 }] },
	shop: { plan: "kaufhaus", full: 10, buyShare: 0.7, turnoverPerPoint: 20, orders: 3, orderMax: 20, prices: { leinenkleid: 36, leinenhemd: 24, leinenhose: 24, "farbe-blau": 4, "farbe-rot": 4, "farbe-gelb": 4, treibholz: 2, tang: 1, muschel: 2, stein: 2, ziegel: 3, bohle: 5, tangseil: 3, mehl: 3, brot: 3, fisch: 2, raeucherfisch: 4, ei: 2, milch: 2, kaese: 10, wolle: 3, leder: 8, tuch: 12, leinen: 11, bier: 6, glas: 5, sand: 1, perle: 7, bernstein: 6, weizen: 2, kartoffel: 2, bratwurst: 3, speck: 9, schinken: 14, grillhaehnchen: 5, grillkarpfen: 5, grillforelle: 5, ruehrei: 8, pfannkuchen: 7, kuchen: 23, salz: 2, poekelfleisch: 8, trockenfleisch: 9, ledertasche: 17, eintopf: 4, entenbraten: 7, gaensebraten: 14, lammbraten: 14, schweinebraten: 14, rinderbraten: 14, steak: 7, huehnersuppe: 5, schmalzbrot: 3, festessen: 55, spaten: 9, spitzhacke: 14, spindel: 5, mausefalle: 12, muschelmesser: 8, schlachtmesser: 13, tauwerk: 12, gehaeuse: 25, karren: 31, ruderboot: 31, segelboot: 95, decke: 30, kissen: 16, lederstiefel: 19, holzbuendel: 8, kerze: 7, netz: 11, raeucherwurst: 6, kette: 17, honigbrot: 4, met: 7, kraftfutter: 3, kraeutertee: 3, tomatensuppe: 4, erbsensuppe: 4, bohneneintopf: 4, sanddornsaft: 3, kornelkonfituere: 4, kohlsuppe: 3, kohlroulade: 5, sauerkraut: 4, axt: 9, fass: 24, obstkiste: 15, speiseschrank: 36, tisch: 20, fensterlaeden: 13, apfel: 2, birne: 2, eichel: 2, apfelsaft: 4, birnensaft: 4, apfelkompott: 6, birnenkompott: 6, "samen-birke": 3, weidensteckling: 3, apfelkern: 3, birnenkern: 3 },
		// a store keeps a few tree seeds on its shelf, one of each coming back a world day (trade.ts restock)
		stock: { "samen-birke": 2, weidensteckling: 2, apfelkern: 2, birnenkern: 2, eichel: 2 } },
	// docs/handel-plan-2026-12-29.en.md: somebody always buys. The base prices here are for what the department store does not deal in
	depot: { buyShare: 0.5, fullPieces: 100, lateShare: 0.5, sellFactor: 2, maxPay: 250, maxPieces: 100, maxBuy: 50, maxSpend: 350, prices: { waid: 2, krapp: 2, faerberkamille: 2, tomate: 2, kamille: 2, minze: 2, schnittlauch: 2, erbse: 2, bohne: 2, sanddorn: 2, kornelkirsche: 2, kohl: 2, moehre: 2, hopfen: 2, gerste: 2, hafer: 2, ruebe: 2, flachs: 3, leinsamen: 2, strandnelke: 3, duenenrose: 4, nebelblume: 8, huhn: 5, schaf: 10, ziege: 8, rind: 24, schwein: 12, ente: 6, gans: 9, kueken: 3, ferkel: 6, bienenvolk: 8, setzkarpfen: 4, setzforelle: 4, karpfen: 3, forelle: 3, hund: 12, katze: 6, huehnchen: 3, entenfleisch: 3, gaensefleisch: 4, lammfleisch: 4, ziegenfleisch: 3, schweinefleisch: 4, speckseite: 3, rindfleisch: 4, rinderfilet: 8, federn: 2, schaffell: 5, ziegenfell: 4, talg: 2, schmalz: 3, borsten: 2, honig: 4, wachs: 3, daunen: 3, superduenger: 4, knochen: 1, knochenmehl: 2, lehm: 1, tran: 6, trueffel: 10, "samen-strandnelke": 2, "samen-duenenrose": 2, "samen-nebelblume": 8, "samen-strandkohl": 2, "samen-moehre": 2, "samen-hopfen": 2, "samen-ruebe": 2 } },
	// a market a day, Sunday free. What it seeks must not be made at a profit from things bought in the winter store (tests/depot.test.ts)
	tradeShip: {
		calls: ["graue-bucht", "kupferhafen-markt", "riffdorf", "schaerenhafen", "rauchhafen", "krabbenbucht"].map((room, weekday) => ({ room, weekday })),
		wants: ["muschel", "ei", "tuch", "holzbuendel", "milch", "kerze", "tangseil", "wolle", "kaese", "bernstein", "brot", "leinen", "apfel", "honig", "kuchen", "perle", "raeucherfisch"], wanted: 3, wantedFactor: 1.5, fullPieces: 50, lateShare: 0.5, maxPay: 250, maxPieces: 100 },
	// docs/handel-plan-2026-12-29.en.md step 3: waste becomes fertiliser, care for hire
	compost: { plan: "komposthaufen", per: 4, cap: 80, everyWorldMs: 6 * 3600_000, makes: "superduenger", waste: "gruenabfall", mown: 2, grass: ",", bedPlants: 12, fieldFactor: 2,
		takes: { gruenabfall: 1, tang: 1, waid: 1, krapp: 1, faerberkamille: 1, tomate: 2, erbse: 1, bohne: 1, kamille: 1, minze: 1, schnittlauch: 1, sanddorn: 1, kornelkirsche: 1, kohl: 2, moehre: 2, ruebe: 2, kartoffel: 2, apfel: 2, birne: 2, weizen: 1, gerste: 1, hafer: 1, flachs: 1, hopfen: 1, strandnelke: 1, duenenrose: 1, knochen: 2, federn: 1 } },
	care: { maxDays: 14, maxCoins: 200, maxTaken: 3, helper: "Geske, die Hofhelferin,", helperPay: 5, waitMs: 6 * 3600_000, missMs: 36 * 3600_000, dayMs: 18 * 3600_000, aheadMs: 2 * 24 * 3600_000, graceDays: 7 },
	// step 2: what a village reaches together. The orders pay what the ship pays for what it seeks (tests/depot.test.ts bounds both)
	village: { payFactor: 1.5, feastMs: 5 * 24 * 3600_000, restMs: 24 * 3600_000, maxPieces: 100, maxPay: 250, goal: 300, maxGoal: 10, festMs: 3 * 24 * 3600_000, light: 5, maxLight: 4,
		takes: ["bohne", "schnittlauch", "minze", "kamille", "kohl", "kartoffel", "ruebe", "apfel", "birne", "mehl", "weizen", "gerste", "hafer", "milch", "salz"],
		feasts: [
			{ key: "netze", proto: "tangseil", count: 30, text: "Die Fischer flicken vor dem Winter alle Netze und brauchen Tangseile.", done: "Die Netze sind dicht, die Boote können hinaus." },
			{ key: "muschelweg", proto: "muschel", count: 80, text: "Das Dorf streut einen weißen Muschelweg zum Hafen.", done: "Der Muschelweg leuchtet sogar im Nebel." },
			{ key: "fruehstueck", proto: "ei", count: 40, text: "Für das große Frühstück am Hafen werden Eier gesucht.", done: "Der ganze Hafen sitzt an einem langen Tisch." },
			{ key: "winterholz", proto: "holzbuendel", count: 15, text: "Die Alten im Dorf brauchen Holz für ihre Öfen.", done: "In jedem Haus brennt ein warmes Feuer." },
			{ key: "schulbrot", proto: "brot", count: 40, epoch: 2, text: "Die Schule am Hafen braucht Brot für die Kinder.", done: "Alle Kinder sind satt und singen ein Danklied." },
			{ key: "hochzeit", proto: "kuchen", count: 10, epoch: 2, text: "Zwei aus dem Dorf heiraten und wünschen sich Kuchen für alle Gäste.", done: "Die Hochzeit war ein Fest, von dem man noch lange erzählt." },
			{ key: "kaesemarkt", proto: "kaese", count: 15, epoch: 2, text: "Für den Käsemarkt fehlen noch Laibe.", done: "Der Käsemarkt war gut besucht." },
			{ key: "segel", proto: "tuch", count: 12, epoch: 2, text: "Ein altes Schiff bekommt neue Segel aus Tuch.", done: "Das alte Schiff fährt wieder unter vollen Segeln." },
			{ key: "lichterfest", proto: "kerze", count: 25, epoch: 2, text: "Zum Lichterfest soll in jedem Fenster eine Kerze stehen.", done: "In jedem Fenster steht ein Licht." },
		] },
	bank: { plan: "kontor", pledgeShare: 2, termWorldMs: 7 * 24 * 3600_000, interest: 0.1, note: { proto: "wechsel", max: 200, fee: 1 } },
	boat: { proto: "ruderboot", sail: "segelboot", hatch: { ruderboot: 8, segelboot: 20 } },
	sand: { tool: "spaten", makes: "sand", count: 2, tile: "." },
	cart: { road: "strasse", proto: "karren", capacity: 20, hopWorldMs: 3600_000,
		route: { epoch: 2, stone: "stein", stonePer: 2, woodProto: "treibholz", wood: 2, workPer: 4, minWork: 3, voteWorldMs: 2 * 24 * 3600_000, siteWorldMs: 14 * 24 * 3600_000, keepWorldMs: 45 * 24 * 3600_000, keepSetting: "keep.lager", repair: [{ proto: "stein", count: 2 }], points: 2 } },
	// the large ship (docs/schiff-plan-2026-12-07.en.md): its fare, its stay in a bay, its speed; a crew member owes
	// `crew.tasks` tasks a passage (anheuern), the lookout's draws, the galley's food and the price of cooking a fish, the board's orders
	liner: { fare: 3, stayWorldMs: 20 * 60_000, unitWorldMs: 12 * 60_000, crew: { tasks: 1, rope: "tangseil" },
		lookout: [{ proto: null, weight: 12 }, { proto: "treibholz", weight: 5 }, { proto: "bernstein", weight: 1 }],
		galley: { sells: [{ proto: "zwieback", price: 1 }, { proto: "fischsuppe", price: 2 }], cook: { from: "fisch", to: "fischsuppe", price: 1 } },
		// the board aboard (step 3b): three orders a loop, what the harbour masters want, paid about half again the store's price
		board: { orders: 3, wants: [{ proto: "treibholz", count: 4, pay: 12 }, { proto: "tangseil", count: 2, pay: 9 }, { proto: "raeucherfisch", count: 2, pay: 12 }, { proto: "ziegel", count: 4, pay: 18 }, { proto: "wolle", count: 3, pay: 14 }, { proto: "brot", count: 3, pay: 14 }, { proto: "kerze", count: 2, pay: 20 }, { proto: "bohle", count: 2, pay: 15 }, { proto: "glas", count: 2, pay: 15 }] } },
	rail: { plan: "bahnhof", fare: 1, everyWorldMs: 20 * 60_000, freight: { capacity: 20, keepWorldMs: 7 * 24 * 3600_000 } },
	wind: { stepMs: 6 * 3600_000, names: ["Flaute", "Eine leichte Brise", "Frischer Wind", "Sturm"], mill: [0.5, 1, 1.5, 2] },
	festival: { regatta: "steg", plan: "park", showWorldMs: 2 * 24 * 3600_000, restWorldMs: 7 * 24 * 3600_000, prize: 10, careWorldMs: 24 * 3600_000, tendedWorldMs: 7 * 24 * 3600_000 },
	chapel: { plan: "kapelle", offerings: ["perle", "bernstein", "kerze", "brot", "strandnelke", "duenenrose", "nebelblume", "gaensebraten", "lammbraten", "schweinebraten", "rinderbraten", "festessen"], blessWorldMs: 24 * 3600_000 },
	mill: { plan: "windmuehle", grinds: [{ from: "weizen", to: "mehl" }, { from: "gerste", to: "mehl" }, { from: "hafer", to: "mehl" }, { from: "knochen", to: "knochenmehl" }], unitWorldMs: 3600_000, maxLoad: 12, maxLoads: 3, stormWorldMs: 6 * 3600_000, keepWorldMs: 14 * 24 * 3600_000 },
	// docs/siedeln.en.md "Tiere auf dem Hof", step 3 part 3: one thing of feed keeps one animal a day; fed, a hen lays an egg a
	// day, a sheep gives wool every other day, a goat milk a day; two fed ones now and then get a young one
	animals: {
		maxHouses: 5, houses: { huehnerstall: 6, gehege: 4, bienenstock: 3, fischteich: 6 }, ponds: ["fischteich"], butcher: { tools: ["schlachtmesser", "muschelmesser"], keep: 2, shop: { plan: "metzgerei", bonus: 1 } }, feedWorldMs: 24 * 3600_000, fedMaxWorldMs: 14 * 24 * 3600_000, nestMax: 3, long: { kraftfutter: 7 },
		kinds: [
			{ key: "huhn", proto: "huhn", name: "Huhn", plural: "Hühner", plan: "huehnerstall", yields: "ei", everyWorldMs: 24 * 3600_000, feed: ["tang", "kohl", "moehre", "weizen", "gerste", "hafer", "kraftfutter"], breedWorldMs: 4 * 24 * 3600_000, slaughter: [{ proto: "huehnchen", count: 1 }, { proto: "federn", count: 2 }], young: "kueken" },
			{ key: "schaf", proto: "schaf", name: "Schaf", plural: "Schafe", plan: "gehege", yields: "wolle", everyWorldMs: 2 * 24 * 3600_000, feed: ["ruebe", "hafer", "gerste", "kohl", "tang", "kraftfutter"], breedWorldMs: 6 * 24 * 3600_000, slaughter: [{ proto: "lammfleisch", count: 3 }, { proto: "schaffell", count: 1 }, { proto: "talg", count: 1 }, { proto: "knochen", count: 1 }] },
			{ key: "ente", proto: "ente", name: "Ente", plural: "Enten", plan: "gehege", yields: "ei", everyWorldMs: 24 * 3600_000, feed: ["tang", "kohl", "weizen", "gerste", "hafer", "kraftfutter"], breedWorldMs: 4 * 24 * 3600_000, slaughter: [{ proto: "entenfleisch", count: 1 }, { proto: "federn", count: 2 }] },
			// the geese keep watch: fed, they keep the hares from every bed of their room (wild.guard)
			{ key: "gans", proto: "gans", name: "Gans", plural: "Gänse", plan: "gehege", yields: "daunen", everyWorldMs: 3 * 24 * 3600_000, feed: ["gerste", "hafer", "kohl", "ruebe", "tang", "kraftfutter"], breedWorldMs: 6 * 24 * 3600_000, slaughter: [{ proto: "gaensefleisch", count: 2 }, { proto: "daunen", count: 2 }, { proto: "schmalz", count: 1 }] },
			// cattle come with the town: milk by the day like a goat's but twice over, and no breeding worth a chain of its own
			{ key: "rind", epoch: 3, also: { proto: "leder", per: 4 }, proto: "rind", name: "Rind", plural: "Rinder", plan: "gehege", yields: "milch", everyWorldMs: 12 * 3600_000, feed: ["hafer", "gerste", "ruebe", "kohl", "kraftfutter"], breedWorldMs: 30 * 24 * 3600_000, slaughter: [{ proto: "rindfleisch", count: 4 }, { proto: "rinderfilet", count: 1 }, { proto: "leder", count: 2 }, { proto: "talg", count: 2 }, { proto: "knochen", count: 2 }] },
			// bees live on flowers (the ornamental bed's): honey every other day, a lump of wax for every three pots; a strong colony swarms now and then
			{ key: "biene", also: { proto: "wachs", per: 3 }, proto: "bienenvolk", name: "Bienenvolk", plural: "Bienenvölker", plan: "bienenstock", yields: "honig", everyWorldMs: 2 * 24 * 3600_000, feed: ["strandnelke", "duenenrose", "nebelblume", "hopfen"], breedWorldMs: 10 * 24 * 3600_000 },
			// fish of the fish pond: the carp eats grain, the trout hunts
			{ key: "karpfen", acc: "einen Karpfen", proto: "setzkarpfen", name: "Karpfen", plural: "Karpfen", plan: "fischteich", yields: "karpfen", everyWorldMs: 3 * 24 * 3600_000, feed: ["weizen", "gerste", "hafer", "kartoffel", "erbse", "kraftfutter"], breedWorldMs: 6 * 24 * 3600_000 },
			{ key: "forelle", proto: "setzforelle", name: "Forelle", plural: "Forellen", plan: "fischteich", yields: "forelle", everyWorldMs: 3 * 24 * 3600_000, feed: ["muschel", "fisch"], breedWorldMs: 6 * 24 * 3600_000 },
			// pigs eat what the fields give, potatoes above all, and root up a truffle every third day
			{ key: "schwein", proto: "schwein", name: "Schwein", plural: "Schweine", plan: "gehege", yields: "trueffel", everyWorldMs: 3 * 24 * 3600_000, feed: ["kartoffel", "ruebe", "moehre", "kohl", "hafer", "gerste", "eichel", "apfel", "kraftfutter"], breedWorldMs: 5 * 24 * 3600_000, slaughter: [{ proto: "schweinefleisch", count: 3 }, { proto: "speckseite", count: 2 }, { proto: "schmalz", count: 1 }, { proto: "borsten", count: 1 }, { proto: "knochen", count: 1 }], young: "ferkel" },
			{ key: "ziege", proto: "ziege", name: "Ziege", plural: "Ziegen", plan: "gehege", yields: "milch", everyWorldMs: 24 * 3600_000, feed: ["ruebe", "hafer", "gerste", "kohl", "moehre", "tang", "kraftfutter"], breedWorldMs: 5 * 24 * 3600_000, slaughter: [{ proto: "ziegenfleisch", count: 2 }, { proto: "ziegenfell", count: 1 }, { proto: "knochen", count: 1 }] },
		],
	},
	recipes: [
		{ key: "muschelmesser", name: "Muschelmesser", needs: [{ proto: "muschel", count: 2 }, { proto: "treibholz", count: 1 }], makes: "muschelmesser" },
		{ key: "holzbuendel", name: "Holzbündel", needs: [{ proto: "treibholz", count: 3 }], tool: "muschelmesser", makes: "holzbuendel" },
		{ key: "tangseil", name: "Tangseil", needs: [{ proto: "tang", count: 3 }], makes: "tangseil" },
		{ key: "spaten", name: "Spaten", needs: [{ proto: "treibholz", count: 2 }, { proto: "tangseil", count: 1 }], makes: "spaten" },
		{ key: "spindel", name: "Spindel", needs: [{ proto: "treibholz", count: 1 }, { proto: "muschel", count: 1 }], makes: "spindel" },
		{ key: "leinen", name: "Leinen", needs: [{ proto: "flachs", count: 3 }], tool: "spindel", makes: "leinen" },
		// what the farm gives, made on: wool to cloth at the loom, a blanket of cloth and down, a pillow of cloth and feathers, cheese at a hut's hearth
		{ key: "tuch", name: "Tuch", needs: [{ proto: "wolle", count: 3 }], tool: "spindel", makes: "tuch", at: "webstuhl" },
		{ key: "leinenkleid", name: "Leinenkleid", needs: [{ proto: "leinen", count: 3 }], makes: "leinenkleid", at: "webstuhl" },
		{ key: "leinenhemd", name: "Leinenhemd", needs: [{ proto: "leinen", count: 2 }], makes: "leinenhemd", at: "webstuhl" },
		{ key: "leinenhose", name: "Leinenhose", needs: [{ proto: "leinen", count: 2 }], makes: "leinenhose", at: "webstuhl" },
		{ key: "farbe-blau", name: "Blaue Farbe", needs: [{ proto: "waid", count: 3 }, { proto: "wasserkanne", count: 1 }], makes: "farbe-blau", count: 2, at: "huette" },
		{ key: "farbe-rot", name: "Rote Farbe", needs: [{ proto: "krapp", count: 3 }, { proto: "wasserkanne", count: 1 }], makes: "farbe-rot", count: 2, at: "huette" },
		{ key: "farbe-gelb", name: "Gelbe Farbe", needs: [{ proto: "faerberkamille", count: 3 }, { proto: "wasserkanne", count: 1 }], makes: "farbe-gelb", count: 2, at: "huette" },
		{ key: "decke", name: "Daunendecke", needs: [{ proto: "tuch", count: 2 }, { proto: "daunen", count: 3 }], makes: "decke", at: "webstuhl" },
		{ key: "kissen", name: "Federkissen", needs: [{ proto: "tuch", count: 1 }, { proto: "federn", count: 4 }], makes: "kissen", at: "webstuhl" },
		{ key: "kaese", name: "Käse", needs: [{ proto: "milch", count: 3 }, { proto: "treibholz", count: 1 }], makes: "kaese", at: "huette" },
		{ key: "kerze", name: "Kerze", needs: [{ proto: "wachs", count: 2 }, { proto: "leinen", count: 1 }], makes: "kerze", count: 2, at: "huette" },
		{ key: "spitzhacke", name: "Spitzhacke", needs: [{ proto: "treibholz", count: 2 }, { proto: "stein", count: 2 }, { proto: "tangseil", count: 1 }], makes: "spitzhacke" },
		{ key: "axt", name: "Axt", needs: [{ proto: "treibholz", count: 2 }, { proto: "stein", count: 1 }, { proto: "tangseil", count: 1 }], makes: "axt" },
		// the fruit of the trees: pressed to juice, stewed to compote at a hut's hearth
		{ key: "apfelsaft", name: "Apfelsaft", needs: [{ proto: "apfel", count: 3 }, { proto: "wasserkanne", count: 1 }], makes: "apfelsaft", count: 2, at: "huette" },
		{ key: "birnensaft", name: "Birnensaft", needs: [{ proto: "birne", count: 3 }, { proto: "wasserkanne", count: 1 }], makes: "birnensaft", count: 2, at: "huette" },
		{ key: "apfelkompott", name: "Apfelkompott", needs: [{ proto: "apfel", count: 4 }, { proto: "wasserkanne", count: 1 }, { proto: "treibholz", count: 1 }], makes: "apfelkompott", count: 2, at: "huette" },
		{ key: "birnenkompott", name: "Birnenkompott", needs: [{ proto: "birne", count: 4 }, { proto: "wasserkanne", count: 1 }, { proto: "treibholz", count: 1 }], makes: "birnenkompott", count: 2, at: "huette" },
		// step 5: only at a workshop; what the automata's bodies will be made of
		{ key: "ziegel", name: "Ziegel", needs: [{ proto: "lehm", count: 3 }, { proto: "treibholz", count: 1 }], makes: "ziegel", count: 3, at: "ziegelei" },
		{ key: "bohle", name: "Bohle", needs: [{ proto: "treibholz", count: 2 }], tool: "muschelmesser", makes: "bohle", at: "werkstatt" },
		// a log is driftwood to every recipe, but a plank takes one log where it takes two pieces of driftwood
		{ key: "scheitbohle", name: "Bohle aus Scheit", needs: [{ proto: "scheit", count: 1 }], tool: "muschelmesser", makes: "bohle", at: "werkstatt" },
		{ key: "fass", name: "Fass", needs: [{ proto: "bohle", count: 4 }, { proto: "tauwerk", count: 1 }], makes: "fass", at: "werkstatt" },
		{ key: "obstkiste", name: "Obstkiste", needs: [{ proto: "bohle", count: 3 }], tool: "muschelmesser", makes: "obstkiste", at: "werkstatt" },
		{ key: "speiseschrank", name: "Speiseschrank", needs: [{ proto: "bohle", count: 5 }, { proto: "leinen", count: 1 }], tool: "muschelmesser", makes: "speiseschrank", at: "werkstatt" },
		{ key: "tisch", name: "Tisch", needs: [{ proto: "bohle", count: 4 }, { proto: "tangseil", count: 1 }], makes: "tisch", at: "werkstatt" },
		{ key: "fensterlaeden", name: "Fensterläden", needs: [{ proto: "bohle", count: 2 }, { proto: "tangseil", count: 1 }], makes: "fensterlaeden", at: "werkstatt" },
		{ key: "tauwerk", name: "Tauwerk", needs: [{ proto: "tangseil", count: 3 }], makes: "tauwerk", at: "werkstatt" },
		{ key: "gehaeuse", name: "Gehäuse", needs: [{ proto: "bohle", count: 4 }, { proto: "stein", count: 2 }, { proto: "tangseil", count: 1 }], tool: "muschelmesser", makes: "gehaeuse", at: "werkstatt" },
		{ key: "mausefalle", name: "Mausefalle", needs: [{ proto: "treibholz", count: 1 }, { proto: "muschel", count: 2 }, { proto: "tangseil", count: 1 }], makes: "mausefalle" },
		{ key: "brot", name: "Brot", needs: [{ proto: "mehl", count: 2 }, { proto: "wasserkanne", count: 1 }, { proto: "treibholz", count: 1 }], makes: "brot", count: 3, at: "backhaus" },
		{ key: "bier", name: "Bier", needs: [{ proto: "gerste", count: 3 }, { proto: "hopfen", count: 1 }, { proto: "wasserkanne", count: 1 }], makes: "bier", count: 2, at: "brauerei" },
		{ key: "met", name: "Met", needs: [{ proto: "honig", count: 3 }, { proto: "wasserkanne", count: 1 }], makes: "met", count: 2, at: "brauerei" },
		{ key: "glas", name: "Glas", needs: [{ proto: "sand", count: 3 }, { proto: "treibholz", count: 2 }], makes: "glas", count: 2, at: "glashuette" },
		{ key: "segelboot", name: "Segelboot", needs: [{ proto: "bohle", count: 10 }, { proto: "leinen", count: 4 }, { proto: "tauwerk", count: 2 }], makes: "segelboot", at: "werft" },
		{ key: "karren", name: "Karren", needs: [{ proto: "bohle", count: 4 }, { proto: "tauwerk", count: 1 }], makes: "karren", at: "werkstatt" },
		{ key: "ruderboot", name: "Ruderboot", needs: [{ proto: "bohle", count: 6 }, { proto: "tangseil", count: 2 }], makes: "ruderboot", at: "werkstatt" },
		{ key: "raeucherfisch", name: "Räucherfisch", needs: [{ proto: "fisch", count: 2 }, { proto: "treibholz", count: 1 }], makes: "raeucherfisch", count: 2, at: "raeucherei" },
		{ key: "netz", name: "Netz", needs: [{ proto: "tangseil", count: 2 }], tool: "muschelmesser", makes: "netz" },
		// slaughtering (docs/schlachten.en.md): the hearth of a hut cooks, the smokehouse smokes; a sausage wants the knife
		{ key: "grillkarpfen", name: "Grillkarpfen", needs: [{ proto: "karpfen", count: 1 }, { proto: "treibholz", count: 1 }], makes: "grillkarpfen", at: "huette" },
		{ key: "grillforelle", name: "Grillforelle", needs: [{ proto: "forelle", count: 1 }, { proto: "treibholz", count: 1 }], makes: "grillforelle", at: "huette" },
		{ key: "grillhaehnchen", name: "Grillhähnchen", needs: [{ proto: "huehnchen", count: 1 }, { proto: "treibholz", count: 1 }], makes: "grillhaehnchen", at: "huette" },
		{ key: "huehnersuppe", name: "Hühnersuppe", needs: [{ proto: "huehnchen", count: 1 }, { proto: "moehre", count: 1 }, { proto: "kohl", count: 1 }, { proto: "wasserkanne", count: 1 }], makes: "huehnersuppe", count: 2, at: "huette" },
		{ key: "kraftfutter", name: "Kraftfutter", needs: [{ proto: "hafer", count: 2 }, { proto: "ruebe", count: 1 }], makes: "kraftfutter", count: 2 },
		{ key: "kraeutertee", name: "Kräutertee", needs: [{ proto: "kamille", count: 1 }, { proto: "minze", count: 1 }, { proto: "wasserkanne", count: 1 }], makes: "kraeutertee", count: 2, at: "huette" },
		{ key: "tomatensuppe", name: "Tomatensuppe", needs: [{ proto: "tomate", count: 3 }, { proto: "schnittlauch", count: 1 }, { proto: "wasserkanne", count: 1 }], makes: "tomatensuppe", count: 2, at: "huette" },
		{ key: "erbsensuppe", name: "Erbsensuppe", needs: [{ proto: "erbse", count: 4 }, { proto: "moehre", count: 1 }, { proto: "wasserkanne", count: 1 }], makes: "erbsensuppe", count: 2, at: "huette" },
		{ key: "bohneneintopf", name: "Bohneneintopf", needs: [{ proto: "bohne", count: 3 }, { proto: "kartoffel", count: 2 }, { proto: "wasserkanne", count: 1 }], makes: "bohneneintopf", count: 2, at: "huette" },
		{ key: "sanddornsaft", name: "Sanddornsaft", needs: [{ proto: "sanddorn", count: 3 }, { proto: "wasserkanne", count: 1 }], makes: "sanddornsaft", count: 2, at: "huette" },
		{ key: "kornelkonfituere", name: "Kornelkonfitüre", needs: [{ proto: "kornelkirsche", count: 4 }, { proto: "honig", count: 1 }, { proto: "treibholz", count: 1 }], makes: "kornelkonfituere", count: 2, at: "huette" },
		{ key: "kohlsuppe", name: "Kohlsuppe", needs: [{ proto: "kohl", count: 1 }, { proto: "kartoffel", count: 1 }, { proto: "wasserkanne", count: 1 }], makes: "kohlsuppe", count: 2, at: "huette" },
		{ key: "kohlroulade", name: "Kohlroulade", needs: [{ proto: "kohl", count: 2 }, { proto: "schweinefleisch", count: 1 }, { proto: "treibholz", count: 1 }], makes: "kohlroulade", count: 2, at: "huette" },
		{ key: "entenbraten", name: "Entenbraten", needs: [{ proto: "entenfleisch", count: 1 }, { proto: "treibholz", count: 1 }], makes: "entenbraten", at: "huette" },
		{ key: "gaensebraten", name: "Gänsebraten", needs: [{ proto: "gaensefleisch", count: 2 }, { proto: "treibholz", count: 1 }], makes: "gaensebraten", at: "huette" },
		{ key: "lammbraten", name: "Lammbraten", needs: [{ proto: "lammfleisch", count: 2 }, { proto: "treibholz", count: 1 }], makes: "lammbraten", at: "huette" },
		{ key: "eintopf", name: "Eintopf", needs: [{ proto: "ziegenfleisch", count: 1 }, { proto: "kartoffel", count: 2 }, { proto: "ruebe", count: 1 }, { proto: "wasserkanne", count: 1 }], makes: "eintopf", count: 3, at: "huette" },
		{ key: "schweinebraten", name: "Schweinebraten", needs: [{ proto: "schweinefleisch", count: 2 }, { proto: "treibholz", count: 1 }], makes: "schweinebraten", at: "huette" },
		{ key: "bratwurst", name: "Bratwurst", needs: [{ proto: "schweinefleisch", count: 2 }], tool: "muschelmesser", makes: "bratwurst", count: 3, at: "huette" },
		{ key: "steak", name: "Steak", needs: [{ proto: "rinderfilet", count: 1 }, { proto: "treibholz", count: 1 }], makes: "steak", count: 2, at: "huette" },
		{ key: "rinderbraten", name: "Rinderbraten", needs: [{ proto: "rindfleisch", count: 2 }, { proto: "treibholz", count: 1 }], makes: "rinderbraten", at: "huette" },
		{ key: "schmalzbrot", name: "Schmalzbrot", needs: [{ proto: "schmalz", count: 1 }, { proto: "brot", count: 1 }], makes: "schmalzbrot", count: 2, at: "huette" },
		{ key: "honigbrot", name: "Honigbrot", needs: [{ proto: "honig", count: 1 }, { proto: "brot", count: 1 }], makes: "honigbrot", count: 2, at: "huette" },
		{ key: "ruehrei", name: "Rührei", needs: [{ proto: "ei", count: 2 }, { proto: "treibholz", count: 1 }], makes: "ruehrei", at: "huette" },
		{ key: "pfannkuchen", name: "Pfannkuchen", needs: [{ proto: "ei", count: 2 }, { proto: "mehl", count: 1 }, { proto: "milch", count: 1 }, { proto: "treibholz", count: 1 }], makes: "pfannkuchen", count: 2, at: "huette" },
		{ key: "kuchen", name: "Kuchen", needs: [{ proto: "ei", count: 3 }, { proto: "mehl", count: 2 }, { proto: "milch", count: 1 }, { proto: "honig", count: 1 }], makes: "kuchen", at: "backhaus" },
		{ key: "talgkerze", name: "Talgkerze", needs: [{ proto: "talg", count: 2 }, { proto: "leinen", count: 1 }], makes: "kerze", count: 2, at: "huette" },
		{ key: "speck", name: "Speck", needs: [{ proto: "speckseite", count: 1 }, { proto: "treibholz", count: 1 }], makes: "speck", at: "raeucherei" },
		{ key: "schinken", name: "Schinken", needs: [{ proto: "schweinefleisch", count: 2 }, { proto: "treibholz", count: 1 }], makes: "schinken", at: "raeucherei" },
		{ key: "raeucherwurst", name: "Räucherwurst", needs: [{ proto: "bratwurst", count: 2 }, { proto: "treibholz", count: 1 }], makes: "raeucherwurst", count: 2, at: "raeucherei" },
		// step 2 (docs/schlachten.en.md): the butcher's knife, salt at the butcher's shop and the smokehouse, leather from the tannery, the feast
		{ key: "schlachtmesser", name: "Schlachtmesser", needs: [{ proto: "stein", count: 2 }, { proto: "bohle", count: 1 }, { proto: "tangseil", count: 1 }], makes: "schlachtmesser", at: "werkstatt" },
		{ key: "metzgerwurst", name: "Bratwurst mit Salz", needs: [{ proto: "schweinefleisch", count: 2 }, { proto: "salz", count: 1 }], tool: "schlachtmesser", makes: "bratwurst", count: 5, at: "metzgerei" },
		{ key: "poekelfleisch", name: "Pökelfleisch", needs: [{ proto: "schweinefleisch", count: 2 }, { proto: "salz", count: 1 }], makes: "poekelfleisch", count: 2, at: "metzgerei" },
		{ key: "sauerkraut", name: "Sauerkraut", needs: [{ proto: "kohl", count: 3 }, { proto: "salz", count: 1 }], makes: "sauerkraut", count: 2, at: "metzgerei" },
		{ key: "trockenfleisch", name: "Trockenfleisch", needs: [{ proto: "rindfleisch", count: 2 }, { proto: "salz", count: 1 }, { proto: "treibholz", count: 1 }], makes: "trockenfleisch", count: 2, at: "raeucherei" },
		{ key: "leder", name: "Leder", needs: [{ proto: "schaffell", count: 1 }, { proto: "salz", count: 1 }], makes: "leder", at: "gerberei" },
		{ key: "ziegenleder", name: "Ziegenleder", needs: [{ proto: "ziegenfell", count: 1 }, { proto: "salz", count: 1 }], makes: "leder", at: "gerberei" },
		{ key: "ledertasche", name: "Ledertasche", needs: [{ proto: "leder", count: 2 }, { proto: "tangseil", count: 1 }], tool: "muschelmesser", makes: "ledertasche", at: "werkstatt" },
		{ key: "lederstiefel", name: "Lederstiefel", needs: [{ proto: "leder", count: 3 }], tool: "muschelmesser", makes: "lederstiefel", at: "werkstatt" },
		{ key: "festessen", name: "Festessen", needs: [{ proto: "gaensebraten", count: 1 }, { proto: "schweinebraten", count: 1 }, { proto: "brot", count: 2 }, { proto: "bier", count: 2 }], makes: "festessen", at: "huette" },
		{ key: "kette", name: "Bernsteinkette", needs: [{ proto: "bernstein", count: 1 }, { proto: "muschel", count: 2 }, { proto: "tangseil", count: 1 }], tool: "muschelmesser", makes: "kette" },
	],
	orders: {
		rooms: ["graue-bucht", "kupferhafen-markt", "riffdorf", "schaerenhafen", "rauchhafen", "krabbenbucht"], max: 3, everyMs: 5 * 60_000, leaseMs: 30 * 60_000,
		kinds: [
			{ key: "holz", text: "Ines braucht 2 Treibholz für die Nacht.", needs: [{ proto: "treibholz", count: 2 }], reward: { proto: "muenze", count: 5 }, rooms: ["graue-bucht"] },
			{ key: "muscheln", text: "Bo sammelt Muscheln für Netzgewichte: 2 Stück.", needs: [{ proto: "muschel", count: 2 }], reward: { proto: "muenze", count: 3 }, rooms: ["graue-bucht"] },
			{ key: "buendel", text: "Für das Leuchtfeuer: ein Holzbündel.", needs: [{ proto: "holzbuendel", count: 1 }], reward: { proto: "muenze", count: 6 }, rooms: ["graue-bucht"] },
			{ key: "seile", text: "Die Werft braucht 2 Tangseile.", needs: [{ proto: "tangseil", count: 2 }], reward: { proto: "muenze", count: 7 }, rooms: ["kupferhafen-markt"] },
			{ key: "perle", text: "Ein Kaufmann aus dem Süden sucht eine Perle.", needs: [{ proto: "perle", count: 1 }], reward: { proto: "muenze", count: 6 }, rooms: ["kupferhafen-markt"] },
			{ key: "kaiholz", text: "Holz für die Kräne am Kai: 3 Treibholz.", needs: [{ proto: "treibholz", count: 3 }], reward: { proto: "muenze", count: 7 }, rooms: ["kupferhafen-markt"] },
			{ key: "kette", text: "Eine Braut in Kupferhafen wünscht sich eine Bernsteinkette.", needs: [{ proto: "kette", count: 1 }], reward: { proto: "muenze", count: 16 }, rooms: ["kupferhafen-markt"] },
			{ key: "netz", text: "Nele braucht ein Netz für die Riffischer.", needs: [{ proto: "netz", count: 1 }], reward: { proto: "muenze", count: 10 }, rooms: ["riffdorf"] },
			{ key: "riffholz", text: "Holz für das Rifffeuer: 2 Treibholz.", needs: [{ proto: "treibholz", count: 2 }], reward: { proto: "muenze", count: 7 }, rooms: ["riffdorf"] },
			{ key: "warte", text: "Für die Alte Warte: ein Fass Tran, das die ganze Nacht brennt.", needs: [{ proto: "tran", count: 1 }], reward: { proto: "muenze", count: 8 }, rooms: ["kupferhafen-markt"] },
			{ key: "bernstein", text: "Ein Sammler sucht Bernstein.", needs: [{ proto: "bernstein", count: 1 }], reward: { proto: "muenze", count: 5 }, rooms: ["riffdorf"] },
			{ key: "schaerenholz", text: "Arne braucht 2 Treibholz für das Schärenfeuer.", needs: [{ proto: "treibholz", count: 2 }], reward: { proto: "muenze", count: 5 }, rooms: ["schaerenhafen"] },
			{ key: "schaerenmuscheln", text: "Für die Netzgewichte der Robbenfänger: 3 Muscheln.", needs: [{ proto: "muschel", count: 3 }], reward: { proto: "muenze", count: 4 }, rooms: ["schaerenhafen"] },
			{ key: "rauchbuendel", text: "Kupferhafen bestellt 2 Holzbündel aus dem Köhlerwald.", needs: [{ proto: "holzbuendel", count: 2 }], reward: { proto: "muenze", count: 9 }, rooms: ["rauchhafen"] },
			{ key: "rauchbernstein", text: "Ein Händler aus Kupferhafen sucht Bernstein vom Schwarzen Strand.", needs: [{ proto: "bernstein", count: 1 }], reward: { proto: "muenze", count: 5 }, rooms: ["rauchhafen"] },
			{ key: "krabbenholz", text: "Holz für das Feuer der Krabbenbucht: 2 Treibholz.", needs: [{ proto: "treibholz", count: 2 }], reward: { proto: "muenze", count: 7 }, rooms: ["krabbenbucht"] },
			{ key: "nebelblume", text: "Gesa sucht eine Nebelblume von Nebelholm.", needs: [{ proto: "nebelblume", count: 1 }], reward: { proto: "muenze", count: 9 }, rooms: ["kupferhafen-markt"] },
			{ key: "rosen", text: "Für den Brautstrauß: 2 Dünenrosen.", needs: [{ proto: "duenenrose", count: 2 }], reward: { proto: "muenze", count: 7 }, rooms: ["kupferhafen-markt"] },
			{ key: "gemuese", text: "Die Schenke im Hafenviertel braucht 2 Kohl und 2 Möhren.", needs: [{ proto: "kohl", count: 2 }, { proto: "moehre", count: 2 }], reward: { proto: "muenze", count: 5 }, rooms: ["kupferhafen-markt"] },
			{ key: "nelken", text: "Ein Kapitän will seiner Liebsten 3 Strandnelken mitbringen.", needs: [{ proto: "strandnelke", count: 3 }], reward: { proto: "muenze", count: 6 }, rooms: ["graue-bucht"] },
			{ key: "brot", text: "Die Schenke im Hafenviertel braucht 3 Brote.", needs: [{ proto: "brot", count: 3 }], reward: { proto: "muenze", count: 9 }, rooms: ["kupferhafen-markt"], epoch: 2 },
			{ key: "mehl", text: "Ines will selbst backen: 2 Säcke Mehl.", needs: [{ proto: "mehl", count: 2 }], reward: { proto: "muenze", count: 4 }, rooms: ["graue-bucht"], epoch: 2 },
			{ key: "segel", text: "Die Werft näht ein Segel: 2 Ballen Leinen.", needs: [{ proto: "leinen", count: 2 }], reward: { proto: "muenze", count: 17 }, rooms: ["kupferhafen-markt"], epoch: 2 },
			{ key: "riffbrot", text: "Die Riffischer fahren lange hinaus: 2 Brote für die Fahrt.", needs: [{ proto: "brot", count: 2 }], reward: { proto: "muenze", count: 6 }, rooms: ["riffdorf"], epoch: 2 },
			{ key: "sauerkraut", text: "Die Riffischer fahren lange hinaus und nehmen Sauerkraut mit: 2 Töpfe.", needs: [{ proto: "sauerkraut", count: 2 }], reward: { proto: "muenze", count: 8 }, rooms: ["riffdorf"], epoch: 2 },
			{ key: "eier", text: "Die Schenke im Hafenviertel braucht 4 Eier.", needs: [{ proto: "ei", count: 4 }], reward: { proto: "muenze", count: 6 }, rooms: ["kupferhafen-markt"] },
			{ key: "kuchen", text: "Die Schenke im Hafenviertel will Kuchen zum Sonntag: 2 Honigkuchen.", needs: [{ proto: "kuchen", count: 2 }], reward: { proto: "muenze", count: 33 }, rooms: ["kupferhafen-markt"], epoch: 2 },
			{ key: "met", text: "Die Schenke im Hafenviertel schenkt zum Fest Met aus: 2 Krüge.", needs: [{ proto: "met", count: 2 }], reward: { proto: "muenze", count: 14 }, rooms: ["kupferhafen-markt"], epoch: 3 },
			{ key: "wolle", text: "Für warme Netzhandschuhe: 2 Knäuel Wolle.", needs: [{ proto: "wolle", count: 2 }], reward: { proto: "muenze", count: 6 }, rooms: ["graue-bucht", "riffdorf"], epoch: 2 },
			{ key: "milch", text: "Momme will Milch für die Kinder: 2 Kannen.", needs: [{ proto: "milch", count: 2 }], reward: { proto: "muenze", count: 4 }, rooms: ["krabbenbucht"], epoch: 2 },
			{ key: "tuch", text: "Der Schneider am Kai braucht 2 Stück Wolltuch.", needs: [{ proto: "tuch", count: 2 }], reward: { proto: "muenze", count: 17 }, rooms: ["kupferhafen-markt"], epoch: 2 },
			{ key: "decke", text: "Für eine Aussteuer: eine Daunendecke.", needs: [{ proto: "decke", count: 1 }], reward: { proto: "muenze", count: 24 }, rooms: ["kupferhafen-markt"], epoch: 2 },
			{ key: "honig", text: "Die Schenke im Hafenviertel will Honig für ihren Met: 2 Töpfe.", needs: [{ proto: "honig", count: 2 }], reward: { proto: "muenze", count: 7 }, rooms: ["kupferhafen-markt"] },
			{ key: "grillhaehnchen", text: "Die Schenke im Hafenviertel braucht 2 Grillhähnchen für den Abend.", needs: [{ proto: "grillhaehnchen", count: 2 }], reward: { proto: "muenze", count: 12 }, rooms: ["kupferhafen-markt"] },
			{ key: "bratwurst", text: "Bier und Wurst für die Schenke: 4 Bratwürste.", needs: [{ proto: "bratwurst", count: 4 }], reward: { proto: "muenze", count: 10 }, rooms: ["kupferhafen-markt"], epoch: 2 },
			{ key: "gaensebraten", text: "Für ein Fest im Hafenviertel: ein Gänsebraten.", needs: [{ proto: "gaensebraten", count: 1 }], reward: { proto: "muenze", count: 16 }, rooms: ["kupferhafen-markt"], epoch: 2 },
			{ key: "proviant", text: "Die Riffischer fahren lange hinaus: ein Schinken und ein Speck als Proviant.", needs: [{ proto: "schinken", count: 1 }, { proto: "speck", count: 1 }], reward: { proto: "muenze", count: 17 }, rooms: ["riffdorf"], epoch: 2 },
			{ key: "festessen", text: "Für das Erntefest im Park: ein Festessen für die ganze Stadt.", needs: [{ proto: "festessen", count: 1 }], reward: { proto: "muenze", count: 40 }, rooms: ["kupferhafen-markt"], epoch: 3 },
			{ key: "poekel", text: "Die Riffischer fahren eine Woche hinaus: 2 Pökelfleisch, das nicht verdirbt.", needs: [{ proto: "poekelfleisch", count: 2 }], reward: { proto: "muenze", count: 14 }, rooms: ["riffdorf"], epoch: 2 },
			{ key: "faehrproviant", text: "Die Fähre nach Süden braucht Proviant: 2 Trockenfleisch.", needs: [{ proto: "trockenfleisch", count: 2 }], reward: { proto: "muenze", count: 14 }, rooms: ["schaerenhafen", "kupferhafen-markt"], epoch: 3 },
			{ key: "stiefel", text: "Ein Lotse sucht feste Lederstiefel für die Klippen.", needs: [{ proto: "lederstiefel", count: 1 }], reward: { proto: "muenze", count: 16 }, rooms: ["kupferhafen-markt", "rauchhafen"], epoch: 3 },
			{ key: "trueffel", text: "Der Koch der Schenke im Hafenviertel sucht eine Trüffel.", needs: [{ proto: "trueffel", count: 1 }], reward: { proto: "muenze", count: 10 }, rooms: ["kupferhafen-markt"], epoch: 2 },
			{ key: "kaese", text: "Die Fischer im Riffdorf wollen Käse für die Fahrt: 2 Laibe.", needs: [{ proto: "kaese", count: 2 }], reward: { proto: "muenze", count: 15 }, rooms: ["riffdorf"], epoch: 2 },
			{ key: "krabbenseil", text: "Momme braucht ein Tangseil für die Krabbenkörbe.", needs: [{ proto: "tangseil", count: 1 }], reward: { proto: "muenze", count: 4 }, rooms: ["krabbenbucht"] },
		],
	},
	dig: {
		desc: "Ein neu entdecktes Stück Land im Nebel.",
		spawn: { x: 12, y: 8 },
		ground: [
			"~~~~~~~~~~~~~~~~~~~~~~~~",
			"~~~~~~~~~~~~~~~~~~~~~~~~",
			"~~~~~~~~~~~~~~~~~~~~~~~~",
			"~~~~~~..........~~~~~~~~",
			"~~~~................~~~~",
			"~~~..,,,,,,,,,,,,,...~~~",
			"~~..,,,,,,,,,,,,,,,,..~~",
			"~...,,,,,,,,,,,,,,,,,..~",
			"....,,,,,,,,,,,,,,,,,...",
			"~...,,,,,,,,,,,,,,,,,..~",
			"~~..,,,,,,,,,,,,,,,,..~~",
			"~~~..,,,,,,,,,,,,,,...~~",
			"~~~~................~~~~",
			"~~~~~~..........~~~~~~~~",
			"~~~~~~~~~~~~~~~~~~~~~~~~",
			"~~~~~~~~~~~~~~~~~~~~~~~~",
		],
	},
};

// The settlers (docs/siedeln.en.md "Wenige Spieler", server/npc/settlers.ts): figures that play like people where too few
// people play. Each lives in a room of one fire's light,
// spread over the nine fires. How many play at once is the setting settlers.min, less the people online.
const SETTLER_NAMES = ["Fenna", "Tjark", "Swantje", "Frauke", "Talea", "Ubbo", "Gesche", "Enno", "Neele", "Tomke", "Lüder", "Femke", "Keno", "Rieke", "Harm", "Anke",
	"Jelto", "Hilke", "Sönke", "Telse", "Wübbo", "Ebba", "Fiete", "Thees", "Inken", "Broder", "Hayo", "Silke", "Antje", "Folkert", "Gerda", "Heike", "Tamme", "Mareike", "Remmer", "Dörte",
	"Eilert", "Hedda", "Onno", "Wenke"];
// a quarter of the light stays free for people: three quarters of 20 is the 15 points of a village
world.settlers = { reserve: 0.25, maxBeds: 2 };
const settlers: NpcDef[] = [];
world.npcs.push(...SETTLER_NAMES.map((name, i): NpcDef => {
	const fire = world.beacons[i % world.beacons.length]!, room = fire.covers[Math.floor(i / world.beacons.length) % fire.covers.length]!;
	const r = world.rooms.find((x) => x.roomId === room)!;
	// a cell of its own near the room's spawn: nobody and nothing stands there from the start
	const taken = new Set([...world.npcs, ...settlers, ...world.objects, ...world.beacons, ...world.exits, r.spawn].filter((o) => !("room" in o) || o.room === room).map((o) => `${o.x},${o.y}`));
	let at = near(room, r.spawn.x, r.spawn.y + 1);
	for (let d = 1; taken.has(`${at.x},${at.y}`); d++) at = near(room, r.spawn.x + (d % 7) - 3, r.spawn.y + 1 + Math.floor(d / 7));
	// a cart for the way to the market, where its island has one (server/npc/settlers.ts haul)
	const cart = world.market.rooms.some((m) => fire.covers.includes(m)) ? { carry: [{ proto: "karren", count: 1 }] } : {};
	const s: NpcDef = { npcId: `siedler-${i + 1}`, name, skin: i % 5, room, ...at, script: "siedler", beacon: fire.beaconId, home: fire.covers, settler: true, ...cart };
	settlers.push(s);
	return s;
}));

// The villagers: two per fire, offline until a settlement in its light has five and ten buildings
const VILLAGER_NAMES = ["Alke", "Bendix", "Dirk", "Edda", "Fokke", "Geeske", "Hajo", "Ilka", "Jasper", "Kerrin", "Lorenz", "Maike", "Nanne", "Ocke", "Petra", "Rickmer", "Sinje", "Theda"];
const villagers: NpcDef[] = [];
world.npcs.push(...VILLAGER_NAMES.map((name, i): NpcDef => {
	const fire = world.beacons[i % world.beacons.length]!, room = fire.room, r = world.rooms.find((x) => x.roomId === room)!;
	const taken = new Set([...world.npcs, ...villagers, ...world.objects, ...world.beacons, ...world.exits, r.spawn].filter((o) => !("room" in o) || o.room === room).map((o) => `${o.x},${o.y}`));
	let at = near(room, r.spawn.x, r.spawn.y + 2);
	for (let d = 1; taken.has(`${at.x},${at.y}`); d++) at = near(room, r.spawn.x + (d % 7) - 3, r.spawn.y + 2 + Math.floor(d / 7));
	const v: NpcDef = { npcId: `dorf-${i + 1}`, name, skin: i % 5, room, ...at, script: "dorfbewohner", beacon: fire.beaconId, home: fire.covers, villager: i < world.beacons.length ? 1 : 2,
		carry: [{ proto: "wasserkanne", count: 1 }], lines: ["Schön, wie das Dorf wächst.", "Das Feuer hält uns zusammen.", "Hier bleibe ich."] };
	villagers.push(v);
	return v;
}));

// The plants come last: they keep clear of everything placed above (the spawn, the ways in and out, people, fires,
// things). Ground stays as it is, the hand-drawn rooms included.
for (const r of world.rooms) {
	const p = byId.get(r.roomId)!;
	const keep: Cell[] = [r.spawn, ...world.npcs.filter((n) => n.room === r.roomId), ...world.beacons.filter((b) => b.room === r.roomId),
		...world.objects.filter((o) => o.room === r.roomId), ...world.exits.filter((e) => e.room === r.roomId),
		...world.exits.filter((e) => e.destination === r.roomId).map((e) => e.arrive)];
	r.decor = plants(r.ground, r.roomId, p.flora ?? ISLANDS[p.island]!.flora, keep);
}
