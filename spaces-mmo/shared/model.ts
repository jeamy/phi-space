// The entries of spaces-mmo (docs/evennia-abbildung.en.md). The world space holds the game; the accounts space only the
// credentials, the web sessions and the lock that keeps names unique. Every entry has its own id field (accountId,
// charId, …): a change is a take and a write, which gives the entry a new space id, so nothing refers to space ids.
import type { Fields } from "phi-spaces";
import type { Appearance } from "./appearance.ts";

/** World space. `guest` accounts carry a lease (renewed on activity); registered ones live until deleted. `perms`:
 *  levels granted on top (Builder); an admin has every level. */
export type AccountFields = { accountId: string; /** The name one logs in with; what others see is the character's name, which an alias changes. */ name: string; guest: boolean; admin: boolean; createdAt: number; touchedAt: number; perms?: string[]; npc?: boolean;
	/** A subadmin: the account (its id) of the first admin who made it one and may take it back. The first admin has none. */
	adminBy?: string;
	/** When it was registered (a guest that registers keeps its `createdAt`); older accounts lack it: `createdAt` then. */
	registeredAt?: number;
	/** An NPC that plays like a person (server/npc/settlers.ts): it may build and sow like one. */
	settler?: boolean };
/** One character per account; `guest` mirrors the account so the cleanup can find orphans. A character's location is
 *  always a room (`room`); items use `location`, which may also be a character. */
/** `ack`: the last numbered step of a page this character took (client/walk.ts): the connection and its step number,
 *  written with every such step, also one that could not be taken, so the page knows which of its steps are done. */
export type CharacterFields = { charId: string; accountId: string; name: string; room: string; x: number; y: number; skin: number; guest: boolean; ack?: { conn: string; seq: number };
	/** What the player chose for the figure in 3D (engine/appearance.ts, the `avatar` command); none: drawn from its id. */
	look?: Appearance;
	/** What it wears (engine/commands/clothes.ts): each the thing it was in the pack, by its id. */
	worn?: { top?: WornFields; legs?: WornFields };
	/** The horse it sits on (engine/commands/ride.ts): the thing it was in the pack, by its id. */
	rides?: { itemId: string; proto: string };
	/** Why the last step was not taken (engine/commands/default.ts: told once per reason); gone with the next move. */
	refused?: string;
	/** On board of the large ship, on its way to `island` (its bay `to`, landing at `spot`) until the world time `arriveWorldMs`: hidden from the rooms, no walking (engine/commands/passage.ts). */
	aboard?: { to: string; island: string; spot: { x: number; y: number }; arriveWorldMs: number; /** the bay it was boarded in (older entries: none) */ from?: string; /** signed on as crew (anheuern): the tasks it still owes this passage */ crew?: { owed: number } };
	/** an order taken from the board aboard the large ship (`tafel`): so many of a thing to the island's harbour master, for so many coins */
	shipOrder?: ShipOrder };
/** A passenger of the large ship, scanned by the tick that sends the landing when the time has come. */
export type PassageFields = { charId: string; to: string; arriveWorldMs: number };

export type WornFields = { itemId: string; proto: string; dye?: string };
/** How an object looks on the map until it has a sprite (no item graphics are licensed yet). */
export type Glyph = { shape: "circle" | "square" | "diamond"; color: string };
/** A thing: on the ground of a room (`location` = roomId, at x/y) or carried (`location` = charId, x/y = -1). The entry
 *  type is its typeclass, the supertypes include "Item" and "Object". */
export type ItemFields = { itemId: string; name: string; aliases: string[]; desc: string; location: string; x: number; y: number; glyph: Glyph; locks: string; proto: string; flotsam?: boolean; expiresWorldMs?: number;
	/** A tool: uses left (it breaks at 0). */ wear?: number;
	/** A thing that turns (PrototypeFields.turns): it spoils or grows up when the second clock reaches `turnsAtMs` (engine/sweep.ts); `turns` lets the sweep find it. */ turns?: true; turnsAtMs?: number;
	/** On the market board: `location` is "market", these name the listing and who gets it back. */ listing?: string; seller?: string;
	/** A bred sort (garden.ts): seeds and flowers of a crossing carry it, so it travels with them to other regions. */ variety?: Variety;
	/** The colour of a dyed garment (world.clothes.colours). */ dye?: string;
	/** Its own icon, of a prototype that stands for another (PrototypeFields.stands): a log keeps its look. */ icon?: string;
	/** The prototype it is of its own when it stands for another: a log is driftwood (`proto`) and a log (`of`), so a recipe
	 *  can ask for logs only (trade.ts craft). */ of?: string;
	/** It was kept fresh once by a barrel or a crate in its chest (WorldDef.keeps, sweep.ts): it turns later, once. */ kept?: true };
/** A crossing of two sorts in a flower bed (docs/siedeln.en.md "Vermehren und züchten"): its own colour and its breeder;
 *  `name` stays empty until the breeder names it (`benenne`). The thing keeps the prototype of the sort it grew from. */
export type Variety = { id: string; name: string; color: string; breeder: string; breederName: string };
/** A name given to a variety, `unique` on `nameKey` within its region's space. */
export type VarietyFields = { varietyId: string; name: string; nameKey: string; sort: string; color: string; breeder: string; breederName: string; at: number };
/** A way out of a room, on a cell of it; stepping on the cell or `go <name>` leads to `destination`, arriving at `arrive`. */
/** `w`×`h`: the exit's footprint from `x`,`y` (plan section 2.2: an area, s×s at scale s; absent: 1×1, a point of scale 1). */
export type ExitFields = { exitId: string; name: string; aliases: string[]; desc: string; location: string; destination: string; x: number; y: number; w?: number; h?: number; arrive: { x: number; y: number }; arriveGrowthRevision?: number; locks: string; fogMax?: number };
/** A label on an object (Tags cannot be array fields: templates match whole values). */
export type TagFields = { target: string; key: string; category: string };
/** A template to spawn items from; `parent` names the prototype whose fields it extends. */
/** `icon`: a picture of the thing, a 32×32 PNG below the world's assets (e.g. "items/tang.png"); without one the map
 *  draws its glyph. */
export type PrototypeFields = { key: string; parent: string | null; typeclass: string; name: string; desc: string; aliases: string[]; glyph: Glyph; locks: string; wear?: number; icon?: string;
	/** A thing that counts as another: it is spawned with that prototype (`proto`) under its own name, words, look and
	 *  icon, so whatever wants the other takes it (a log from a tree is driftwood to every recipe and site). */ stands?: string; /** It turns after `afterMs` of the second clock (the decay clock: real days by default): into `into` (a young animal grows up), or into nothing (fresh meat spoils). */ turns?: { afterMs: number; into?: string } };
/** A beacon: where a fire can burn. It is also the lock every change of its fire takes (feeding, the fire tick), so
 *  two players feeding at once cannot light two flames. `lit` is what the fire tick last saw. */
/** `w`×`h`: the fire's footprint from `x`,`y`, as an exit's. */
export type BeaconFields = { beaconId: string; name: string; aliases: string[]; room: string; x: number; y: number; w?: number; h?: number; covers: string[]; lit: boolean };
/** A fire: it burns while the world time is before `until` (world milliseconds, docs/weltzeit.en.md); it stays as an entry
 *  when it has gone out, and the clock decides. `litAt`: since when it burns, in world time. */
export type FlameFields = { beaconId: string; until: number; litAt: number };
/** What a character has put into a beacon (its reputation there). */
export type ContributionFields = { beaconId: string; charId: string; name: string; pieces: number; ms: number };
/** The fog of a room, 0 (clear) to the world's maximum; the fog tick raises it without fire and lowers it with fire. */
export type FogFields = { room: string; level: number };
/** An island's epoch (engine/commands/epoch.ts): written by the count only when it changes; none means the first.
 *  `points`: the held stock it was reached with. */
/** A settlement (engine/commands/settlement.ts), one per room: `members` lists who was taken in (hut owners are settlers
 *  without it), `closed`: the ranks count. */
export type SettlementMember = { accountId: string; name: string; rank: "helfer" | "siedler" };
export type SettlementFields = { settlementId: string; name: string; nameKey: string; room: string; founder: string; founderName: string; members: SettlementMember[]; closed: boolean; at: number; /** Coins per thing taken from the warehouse or bought at a store here, set by a town hall; they go into the warehouse. */ tax?: number; /** Before this world time no new festival (engine/commands/festival.ts). */ showRestWorldMs?: number };
/** A road (engine/commands/road.ts): planned from the middle of one room through a door to the middle of the next, on one
 *  island; the settlers of both rooms vote on it (`state` "vote" until `voteUntil`), then it is built together ("build"
 *  until `untilWorldMs`; `work` paves its cells in order) and links the two rooms for carts while it stands ("built" until
 *  `untilWorldMs`). All terms are on the decay clock. `voters`: the accounts that may vote; `pair`: the two rooms sorted
 *  (one road per pair). */
export type RouteFields = { routeId: string; pair: string; island: string; rooms: [string, string]; names: [string, string];
	cells: Array<{ room: string; x: number; y: number }>; state: "vote" | "build" | "built"; planner: string; plannerName: string; accountId: string;
	voters: string[]; yes: string[]; no: string[]; /** the figures that voted (a vote is cast once; the page hides it from them) */ votedBy?: string[]; voteUntil: number; needs: Array<{ proto: string; name: string; count: number; have: number }>;
	work: number; workNeed: number; by: Record<string, number>; untilWorldMs: number; at: number; points: number };
/** A road's cells in one of its rooms, as builders read them (engine/commands/road.ts roadCellsIn): written when the road
 *  is planned and taken when it goes, only by a holder of its island's and both rooms' locks. A delivery, a vote or a
 *  mend rewrites the Route and its Road parts, never this, so the cells stay visible meanwhile. */
export type RoadCellsFields = { routeId: string; room: string; cells: Array<{ x: number; y: number }> };
/** A road's part in one room, what a page draws (written with its Route): its cells in order from the door or to it,
 *  how many are paved, its state and what it lacks. */
export type RoadFields = { roadId: string; routeId: string; room: string; to: string; name: string; cells: Array<{ x: number; y: number }>; paved: number; state: RouteFields["state"]; missing: string; votes: string; votedBy?: string[]; /** while it is voted on: the accounts that may vote (the page offers the vote to them only) */ voters?: string[]; /** a finished road's term on the second clock (the page offers mending near its end) */ untilWorldMs?: number };
/** A festival of a settlement, one per room (`unique`), ending at `endsWorldMs`. */
/** The wind of an island: an index into `WorldDef.wind.names`. */
/** What a room grew by (engine/commands/growth.ts), so that a new version of the world file keeps it. */
export type RoomGrowthStep = { axis: "x" | "y"; at: number; size: number; fill: string[] };
export type RoomGrowthFields = { roomId: string; east: number; south: number; steps?: RoomGrowthStep[]; baseWidth?: number; baseHeight?: number };
/** A registered player who built in a fire's light: the light grows with them (engine/commands/build.ts lightFor). */
export type FireBuilderFields = { beaconId: string; accountId: string; atWorldMs: number };
/** A figure that has eaten, until when (engine/commands/food.ts). */
export type SatedFields = { charId: string; untilWorldMs: number };
/** A loan of a counting house (engine/commands/shop.ts): its pledge lies at `loanId`; `untilWorldMs` in the second clock. */
/** What an account sold of a ware this week at a market, to the winter store or the trade ship (engine/commands/depot.ts): from a
 *  number of pieces on they pay less. `week`: shared/tradeship.ts dayOf; its lease ends it. */
export type WeekSaleFields = { accountId: string; room: string; where: "lager" | "schiff"; proto: string; week: number; count: number };
/** A delivery order of a department store (shop.ts): `count` more of `proto` wanted, `reward` coins each from its till. */
export type ShopOrderFields = { orderId: string; buildId: string; room: string; storeName: string; ownerName: string; proto: string; protoName: string; count: number; reward: number };
export type LoanFields = { loanId: string; buildId: string; room: string; accountId: string; charId: string; charName: string; owed: number; untilWorldMs: number };
/** A cart (engine/commands/cart.ts): its cargo lies at `cartId`, `path` the rooms still ahead, the next at `dueWorldMs`. */
/** Things the island railway carried for their sender (engine/commands/cart.ts `zug sende`): they lie at `freightId` and
 *  wait beside the station `buildId` in `room` until the sender fetches them (`zug abholen`); left too long, or when that
 *  station is gone, they become the sender's estate there (build.ts buildSweep). */
/** An island's signal fire chain (engine/fire.ts chainTick): since when a burning chain links it (0: none does), and its
 *  longest run so far, in world ms, with the world time it ended. */
export type FireChainFields = { island: string; since: number; best: number; bestAt: number };
export type FreightFields = { freightId: string; accountId: string; charId: string; ownerName: string; room: string; buildId: string; untilWorldMs: number };
export type CartFields = { cartId: string; accountId: string; charId: string; ownerName: string; room: string; x: number; y: number; path: string[]; dueWorldMs: number;
	/** A standing route (`karren pendel`): at `from` it loads from its owner's chests there (only `proto`, if named), at `to` it
	 *  unloads into its owner's chests there, and goes back; it never goes empty. */
	route?: { from: string; to: string; proto?: string } };
export type WindFields = { island: string; level: number };
export type ShowKind = "blumen" | "ernte" | "regatta";
export type ShowFields = { showId: string; room: string; settlementId: string; settlementName: string; kind: ShowKind; byName: string; endsWorldMs: number };
/** What one account shows at a festival; `score`: the worth of the flower, or the count of the crops. */
export type ShowEntryFields = { showId: string; accountId: string; charName: string; name: string; score: number; at: number; /** A settler of the world (npc/settlers.ts): wins no coins. */ figure?: boolean };
/** The tending of the park of a room by one account: `points` how often, `lastWorldMs` the last time. */
export type ParkCareFields = { room: string; accountId: string; charName: string; points: number; lastWorldMs: number };
/** A service to the community (engine/deeds.ts), one per account and kind in the region where it was done: `points` how
 *  often. "beet": planted, watered, weeded or harvested the community bed; "bau": repaired someone else's building;
 *  "tiere": fed someone else's animals; "pflege", "lohn": days of care done and paid for (care.ts); "vorrat", "fest": gifts to the
 *  village's stock and parts of large orders (village.ts), these four in points. They count for the reputation beside the beacons and the parks. */
export type DeedFields = { accountId: string; kind: "beet" | "bau" | "tiere" | "schiff" | "pflege" | "lohn" | "vorrat" | "fest" | "natur" | "wiese" | "garten" | "ziel" | "willkommen" | "insel" | "schenke"; charName: string; points: number; lastAt: number; /** the points of the day (shared/tradeship.ts dayOf) `day`, for the most a day gives (DAY_MOST) */ day?: number; today?: number };
/** What a figure owes the shipping line of the large ship: a crew member that landed with tasks owed and without the fare
 *  (docs/schiff-plan-2026-12-07.en.md step 3). Its own state: it goes along to another region (handover.ts FIGURE_STATES). */
export type ShipDebtFields = { charId: string; coins: number };
/** An order of a harbour master, taken from the board aboard the large ship (docs/schiff-plan-2026-12-07.en.md step 3b). */
export type ShipOrder = { island: string; proto: string; /** the thing's name, for the page */ name: string; count: number; pay: number };
/** A line of a warehouse's log: who laid in or took what (`kind`), counted for the quota by world time. */
/** What a site pays for (docs/siedeln.en.md, engine/commands/siteorder.ts): `proto` "" is work; the coins lie at `orderId`. */
export type SiteOrderFields = { orderId: string; buildId: string; siteName: string; room: string; x: number; y: number; w: number; h: number; ownerName: string; proto: string; name: string; left: number; pay: number; at: number };
/** A motion at a town hall (engine/commands/townhall.ts), one per room: `kind` "zu" and "offen" change the settlement, "text" is only recorded. */
export type MotionFields = { motionId: string; room: string; settlementId: string; settlementName: string; by: string; byName: string; kind: MotionKind; text: string; endsWorldMs: number; tax?: number; zone?: { x: number; y: number; w: number; h: number }; /** What `abriss` would take down. */ target?: { buildId: string; name: string; ownerName: string } };
export type MotionKind = "zu" | "offen" | "text" | "gruen" | "weg" | "frei" | "steuer" | "abriss";
/** A zone a town hall set: "gruen" keeps it for beds and green plans, "weg" keeps it free of everything. */
export type ZoneFields = { zoneId: string; room: string; settlementId: string; kind: "gruen" | "weg"; x: number; y: number; w: number; h: number };
/** A settler's vote on a motion, an entry of its own: the motion keeps its claim on the room (a taken entry still holds it). */
export type VoteFields = { motionId: string; accountId: string; yes: boolean };
/** A blessing of the chapel (engine/commands/chapel.ts): until then the rest after work is halved. */
export type BlessingFields = { charId: string; untilWorldMs: number };
export type StoreLogFields = { logId: string; buildId: string; accountId: string; name: string; kind: "ein" | "aus"; itemName: string; count: number; worldMs: number; at: number };
export type EpochFields = { island: string; epoch: number; points: number; at: number };
/** A recurring job (Evennia's Script/TickerHandler): due at `due`; the world worker that takes it runs it once. */
/** The world's clock (docs/weltzeit.en.md), one entry per world: the world time is `worldAnchorMs + (now - realAnchorMs) * rate`
 *  (unless `paused`). A change takes the entry and writes it again with both anchors moved to the moment of the change. */
/** `rate` drives the life of the world; `decayRate` from `decayAnchorMs` drives what must wait for people who are away (docs/weltzeit.en.md "Two rates"). A clock without them has both as one. */
export type WorldClockFields = { worldId: string; epoch: number; realAnchorMs: number; worldAnchorMs: number; rate: number; paused: boolean; version: number; decayAnchorMs?: number; decayRate?: number };
/** A date in world time (docs/weltzeit.en.md): fires once when the world time reaches `dueWorldMs`. `kind` names the handler
 *  (server/engine/worldevents.ts); `scheduleId` is the deterministic key (one entry per id). `missed`: what a late one does
 *  (the clock was behind: a restart, a pause): `once` runs it, `coalesce` runs it once and goes on from now; a later
 *  `replay-bounded` is not implemented. */
export type WorldScheduleFields = { scheduleId: string; clockEpoch: number; dueWorldMs: number; kind: string; payload: Record<string, unknown>; missed: "once" | "coalesce" | "replay-bounded" };
/** What a schedule leaves for the processes that watch the world: one entry per `eventId` (`evening:e1:d183`), so a day's
 *  event exists once however many workers run the schedule. It lapses (real time) after a few minutes. */
export type WorldEventFields = { eventId: string; kind: string; worldMs: number; epoch: number; day: number };
/** A direct trade: `from` offers the items `give` (still in its pack until accepted) to `to`, for `want` (names and
 *  counts, taken from `to`'s pack on accept). Accepting moves all of it in one transaction or nothing. */
export type OfferFields = { offerId: string; from: string; fromName: string; to: string; toName: string; give: string[]; giveNames: string[]; want: Array<{ name: string; count: number }>; room: string; at: number };
/** A listing on the market board (one thing, or a lot of one kind: „markt biete 10 muscheln für 15“): the items wait in escrow (location "market") until bought, withdrawn or the lease
 *  ends (then the market ticker gives it back). Prices are counted in coins (prototype `currency` of the world). */
export type ListingFields = { listingId: string; seller: string; sellerName: string; /** the first of the lot (all of it carries `listing`) */ itemId: string; itemName: string; /** how many of the thing, for `price` together (absent: one) */ count?: number; price: number; room: string; at: number; expiresWorldMs?: number };
/** A message to one player from someone or something else (a purchase from its listing, a delivery, a gift, its cart
 *  arrived): kept 14 days, not leased like a Msg, so it is not lost while the player is away. The web process tells it
 *  the moment the player is online, or when it next comes, and then takes the entry (engine/context.ts toPlayer). */
export type NoticeFields = MsgFields & { noticeId: string; charId: string; /** shown once already (the page has it in its log; a new page gets it with its first hello) */ told?: boolean };
/** A wanted notice on the market board: the buyer's coins wait in escrow (location "market", `listing` = `wantedId`,
 *  `seller` = the buyer) until someone delivers a thing of `proto`, the buyer withdraws it or it lapses like a listing
 *  (then the market ticker gives the coins back). */
export type WantedFields = { wantedId: string; buyer: string; buyerName: string; proto: string; protoName: string; /** how many, for `price` together (absent: one) */ count?: number; price: number; room: string; at: number; expiresWorldMs?: number;
	/** Who would deliver, and for how much (more than `price`): a trader's or a player's answer („markt antworte <nr> ab <n>“);
	 *  `ask` 0: it sells it but has none right now („markt antworte <nr> keins“). */ replies?: Array<{ charId: string; name: string; ask: number }> };
/** What became of a player's notice, kept WANTED_DONE_MS for its own list (the page's "Meine Gesuche"): `by` delivered it for `paid`, or nobody did ("") and it lapsed; `at` real ms. */
export type WantedDoneFields = { wantedId: string; buyer: string; protoName: string; count?: number; paid: number; room: string; by: string; at: number };
/** A job on the order board (master–worker): posted by the world, taken by one player, delivered for a reward. */
export type OrderFields = { orderId: string; kind: string; text: string; needs: Array<{ proto: string; count: number }>; reward: { proto: string; count: number }; takenBy: string; room: string; expiresWorldMs?: number };
/** A help topic of the world. */
export type HelpEntryFields = { key: string; category: string; text: string };
/** Which version of a world's definition the space holds (written by the loader). */
export type WorldLoadedFields = { worldId: string; version: number; at: number };
/** A room of the loaded world: its grid of tile keys, one string per row. */
export type RoomFields = { roomId: string; name: string; desc: string; ground: string[]; decor?: string[]; spawn?: { x: number; y: number }; map?: { x: number; y: number }; island?: string;
	/** A building's inside (engine/commands/interior.ts): whose building and where it stood, for when it is gone. */
	building?: Pick<BuildingFields, "buildId" | "name" | "room" | "x" | "y" | "w" | "h" | "accountId" | "ownerName"> };
/** A character being played right now: held by the web process with a short lease while the WebSocket is open. */
export type SessionFields = { sessionId: string; charId: string; accountId: string };
/** One command line, written by the web process (or later an NPC), taken by a world worker. */
/** `step`: a numbered step of a page (its connection and number), acknowledged on the character. */
/** The most intents one character may have waiting: the gateway takes no more (a command that fails stays waiting for
 *  its lease, so a flood of them would grow without end), and the world worker's window reaches past that many of each
 *  character it skips (code audit 2026-11-30, finding 12). mmo-engine model.rs MAX_WAITING_INTENTS. */
export const MAX_WAITING_INTENTS = 32;
export type IntentFields = { intentId: string; charId: string; line: string; at: number; /** the player reads English */ lang?: "en"; asked?: string; step?: { conn: string; seq: number } };
/** A sentence no rule understood, for the model process to turn into a command (an Intent with `asked`). */
/** A line for the model to read; `why`: why the command itself refused it, said when the model cannot read it either. */
export type TranslateFields = { reqId: string; charId: string; accountId: string; guest: boolean; line: string; room: string; at: number; why?: string; lang?: "en" };
/** What an awake model NPC asks the model process (server/model-npc.ts; the npc process has no model access): the prompts
 *  it built, its budget key's day limit and the world day it counts on. Leased as long as the asker waits. */
export type ThinkFields = { thinkId: string; npcId: string; worldId: string; system: string; user: string; maxTokens: number; perDay: number; day?: string };
/** The model process's answer to a Think (same `thinkId`): the model's text, or none (calls off, no model, a limit reached,
 *  a failed call). */
export type ThoughtFields = { thinkId: string; text?: string };
/** Output: to one character (`to` = its charId), to everyone in `room` (`to` = "*"), or to everyone on a channel
 *  (`to` = "#hafen"). With `actor` (a charId) the text
 *  holds FuncParser calls ($you(), $conj(a|b)) that the gateway renders for each reader. */
/** `fromId`: the speaker's charId (NPCs start with "npc-"), so model NPCs answer people, not each other. */
export type MsgFields = { room: string; to: string; kind: MsgKind; text: string; from: string; at: number; /** whoever said it reads English: a model NPC answers so */ lang?: "en"; actor?: string; fromId?: string; help?: HelpView };
/** The answer of `help` in parts, for the page's command window (the text stays for the log and text mode): the intro,
 *  the commands (every name, the arguments, what it does), the topics, or one topic. */
export type HelpView = { intro?: string; commands?: Array<{ names: string[]; usage: string; text: string }>; topics?: string[]; topic?: { key: string; category: string; text: string } };
export type MsgKind = "say" | "emote" | "system" | "look" | "error" | "help" | "who" | "info" | "channel" | "world";

/** Accounts space. `key` is the lower-cased name; a `pending` credential belongs to a registration in progress. */
/** An alias in use: names are unique across logins and aliases, so nobody can pass for someone else. */
export type NameAliasFields = { key: string; name: string; accountId: string };
export type CredentialFields = { key: string; name: string; accountId: string; salt: string; hash: string; state: "pending" | "active" };
/** A web login: `key` is the SHA-256 of the cookie value (the cookie itself is never stored). */
export type WebSessionFields = { key: string; accountId: string; at: number };
/** The one lock entry every registration takes (in a transaction) while it checks and claims a name. */
export const NAMES_LOCK = { type: "Lock", fields: { name: "names" } } as const;
/** World space: one token per character. A world worker takes it (in the command's transaction) before it takes the
 *  character's oldest intent and writes it back on commit, so one character's commands run one after another, in
 *  order, while other characters' commands run in parallel on other workers. */
export const actorToken = (charId: string) => ({ type: "ActorToken", fields: { charId } });
/** World space: the cell a character stands on while it is online (engine/occupancy.ts). Written with the space's
 *  `unique` check on room and cell, so two characters never hold one cell, without a lock on the room. */
export type SpotFields = { room: string; x: number; y: number; charId: string; name: string };
/** World space: the lock a world worker takes while it loads the world definition, so two loading at once cannot
 *  both spawn the placed items. */
export const WORLD_LOCK = { type: "Lock", fields: { name: "world" } } as const;
/** World space: a growth run's turn before new commands (engine/commands/growth.ts, the owner's decision 2026-11-27):
 *  written, outside a transaction, before the run takes WORLD_LOCK for a room with a step and taken when the room is
 *  done; while one is visible the world workers start no command, so the commands that read WORLD_LOCK run out and the
 *  run gets it. Its lease (GROWTH_TURN_MS) ends a turn whose run died. */
export const GROWTH_TURN = { type: "GrowthTurn" } as const;
export type GrowthTurnFields = { roomId: string };
/** World space: the lock under which an npc process claims a role (so two processes never play one) and under which
 *  an NPC is woken (so no more than SPACES_MMO_NPC_MAX are awake). */
export const NPC_LOCK = { type: "Lock", fields: { name: "npc" } } as const;
/** An npc process plays this role while the lease lives. */
export type NpcOwnerFields = { npcId: string; owner: string };
/** A model NPC is awake (answers with the model) while this lives; its lease is renewed whenever it is spoken to. */
/** A model role that is awake until a world time (docs/weltzeit.en.md); the sweep removes it when that has passed. */
export type NpcAwakeFields = { npcId: string; since: number; untilWorldMs: number };
/** What a model NPC remembers (≤ 4 KiB), written by itself with NOTE lines. */
export type NpcMemoryFields = { npcId: string; text: string };

/** Building (docs/siedeln.en.md): a site where people deliver and work until its plan is done. `buildId` stays the same
 *  when the site becomes a building. `needs`: per prototype what the plan asks and what was delivered; `work`/`workNeed`
 *  the work points; `human`/`other`: what people and what NPCs or automata gave (at most half may come from others).
 *  `beaconId`: the fire whose light it uses (engine/build.ts). The site lapses at `untilWorldMs` without progress. */
export type SiteFields = { buildId: string; plan: string; name: string; room: string; x: number; y: number; w: number; h: number; owner: string; ownerName: string; accountId: string;
	needs: Array<{ proto: string; name: string; count: number; have: number }>; work: number; workNeed: number; human: number; other: number; beaconId: string; points: number; by: Record<string, number>; untilWorldMs: number; at: number };
/** A finished building; it stands while it is kept (`untilWorldMs`, renewed by repairs). `by`: who built it, with what they gave. */
export type BuildingFields = { /** a seat (shared/seats.ts) turned by so many quarters clockwise, `drehe` */ turn?: number; buildId: string; plan: string; name: string; room: string; x: number; y: number; w: number; h: number; owner: string; ownerName: string; accountId: string; beaconId: string; points: number; by: Record<string, number>; untilWorldMs: number; builtAt: number;
	/** It counts to the island's stock only where it serves a bed or field (engine/commands/balance.ts); points it counts more, as the island lacked it. */
	near?: true; extra?: number;
	/** A rain barrel's cans at `waterAtWorldMs`; it gains one every so often (engine/commands/garden.ts barrelWater). */
	water?: number; waterAtWorldMs?: number;
	/** A mill's: when the last load waiting is ground (engine/commands/mill.ts); a new load starts there. */
	busyUntilWorldMs?: number;
	/** A compost heap's (engine/commands/compost.ts). */
	compost?: CompostFields;
	/** A coop's or pen's herd (engine/commands/animals.ts): the animals lie in it as things (location: the buildId); here
	 *  their kind, how long they are fed, and since `atWorldMs` what they gave (`goods`) and how near a young one is
	 *  (`bred`), both counted on when the herd is next touched. */
	herd?: HerdFields;
	/** A dog or cat left here as a guard (engine/commands/animals.ts; it lies in it as a thing, like a herd): its kind and
	 *  how long it is fed. `fenced`: a coop with a fence round it (the foxes do not get in). */
	keeper?: { kind: string; fedUntilWorldMs: number }; fenced?: boolean; /** Who the owner let into its inside (`einladen`). */ guests?: Array<{ charId: string; name: string }>; /** Coins a department store turned over (engine/commands/shop.ts). */ turnover?: number };
/** What lies on a compost heap at `atWorldMs`: `raw` parts still ripening, `ready` pieces of fertiliser; counted on when it is next touched. */
export type CompostFields = { raw: number; ready: number; atWorldMs: number };
/** A care contract (engine/commands/care.ts), hung out at the board of `room`; the wage not paid yet lies at `careId`. `what`: what it
 *  covers, in words; `slaughter`: how many of a kind are still to be slaughtered; `left` of `days` are unpaid, the last paid at
 *  `lastDay`. `worker`: who took it, or `helper`: the world's helper does it. `dueWorldMs`: when an open one goes to the helper, or
 *  one whose worker stays away hangs out again. All dates on the second clock. */
export type CareFields = { careId: string; room: string; owner: string; ownerName: string; accountId: string; beds: boolean; herds: boolean; guards: boolean; slaughter?: { kind: string; count: number }; what: string; days: number; left: number; pay: number;
	worker?: string; workerName?: string; workerAccount?: string; helper?: boolean; lastDay: number; dueWorldMs: number; untilWorldMs: number; at: number;
	/** The worker's last visit after which nothing was left to do: its day is paid by the next command (`lohn`), and what is told of it. */ seen?: { at: number; did: string[]; lacks: string[] } };
/** What an account gave to a part of the common goal in this region (engine/commands/goal.ts), one entry each: pieces by thing, their `worth` in coins, and
 *  how many pieces on the day `day` (shared/tradeship.ts dayOf). */
/** A present on its way or waiting (engine/commands/post.ts): its things lie at `parcelId`. `holder`: who may open it, the receiver, or the
 *  sender once it came `back`. `told`: the holder knows of it. `at`: real time. PostDay: how many an account sent on `day` from one region. */
export type ParcelFields = { parcelId: string; holder: string; from: string; fromName: string; fromAccount: string; toName: string; proto: string; name: string; count: number; words: string; at: number; told: boolean; back?: boolean };
/** The welcome (engine/commands/welcome.ts): who is new and may want company (`at`), with a call for help; who accompanies, and heard of calls until
 *  `heard`; a first house greeted with bread and salt, and the accounts that brought some. All times real. */
/** `at`: since when the answer holds (a charge taken before it is over); `thanked`: the accounts that got their reputation for this one. */
export type NewcomerFields = { charId: string; accountId: string; name: string; wants: boolean; at: number; thanked?: string[]; helper?: string; helperName?: string; help?: string; helpAt?: number };
/** A round somebody stands in a tavern (engine/commands/tavern.ts): `left` portions of `proto`; `by`: who had one. */
export type RoundFields = { roundId: string; room: string; buildId: string; hostId: string; hostName: string; accountId: string; proto: string; name: string; left: number; by: string[]; at: number };
export type CompanionFields = { charId: string; accountId: string; name: string; at: number; heard: number; charges: Array<{ charId: string; name: string; at: number }>; /** accompanies nobody any more */ off?: true };
export type HouseWelcomeFields = { accountId: string; charId: string; ownerName: string; buildId: string; room: string; by: string[]; at: number };
/** Where an account looked for treasures on `day` (engine/commands/treasure.ts), and how often in vain in each place. */
export type TreasureHuntFields = { accountId: string; day: number; rooms: string[]; tries: Record<string, number> };
export type PostDayFields = { accountId: string; day: number; n: number };
export type GoalGiftFields = { part: string; accountId: string; name: string; gave: Record<string, number>; worth: number; day: number; today: number };
/** A part of the common goal that is freed, one entry a part in each region's space. */
export type GoalDoneFields = { part: string; at: number };
/** An animal of the meadow that settled in a place (engine/commands/meadow.ts), one of a kind a place; `untilWorldMs` (second clock): its home is gone, it leaves then. */
export type MeadowFields = { meadowId: string; kind: string; name: string; room: string; x: number; y: number; at: number; untilWorldMs?: number };
/** The pages of the nature book a figure has found (engine/commands/nature.ts), one entry a figure; it goes along to another region. */
/** `gifts`: the chapters that came by a division (`split`) whose gift was given: one may be full the moment it comes. */
export type NatureBookFields = { charId: string; accountId: string; pages: string[]; gifts?: string[] };
/** What an account wrote on a page of its nature book (server/notes.ts), one entry a page, in the accounts space. */
export type NatureNoteFields = { accountId: string; page: string; text: string; at: number };
/** One account's part in something given together. */
export type GiftFields = { accountId: string; name: string; n: number; /** the stock: how many of each ware; `more`: gifts from before these were kept are in `n` too */ gave?: Record<string, number>; more?: true };
/** A large order of a market board (engine/commands/village.ts), one per room: `have` of `count` are in, `pay` coins a piece; `done`: what is said when it is full. */
export type FeastFields = { feastId: string; room: string; text: string; done: string; proto: string; name: string; count: number; have: number; pay: number; by: GiftFields[]; untilWorldMs: number };
/** A board rests from large orders until then (second clock). */
export type FeastRestFields = { room: string; untilWorldMs: number };
/** The stock of an island (engine/commands/village.ts): what this round's gifts are worth, how often it was full, until when (world time) the island celebrates. */
export type VillageStockFields = { island: string; points: number; level: number; festUntilWorldMs: number; by: GiftFields[];
	/** The last rounds that filled it (at most PAST_ROUNDS), the oldest first: the level reached, when (real ms), who gave. */ past?: Array<{ level: number; at: number; by: GiftFields[] }> };
export type HerdFields = { kind: string; fedUntilWorldMs: number; atWorldMs: number; goods: number; bred: number };
/** A load of grain at a mill (`buildId`, its place kept so it is found when the mill is gone): `count` of `from`, ground
 *  to `to` at `readyWorldMs` for the figure that brought it. A load whose mill fell before it was ground gives its grain
 *  back (`to` = `from`). It goes, unfetched, at `untilWorldMs`. */
export type MillLoadFields = { loadId: string; buildId: string; room: string; x: number; y: number; w: number; h: number; charId: string; name: string; from: string; to: string; count: number; readyWorldMs: number; untilWorldMs: number };
/** A plant in a bed, at a cell of it: its sort, its stage (0 seed, 1 sprout, 2 ripe, 3 wilted) and when the next is due. */
export type BedPlant = { x: number; y: number; sort: string; stage: 0 | 1 | 2 | 3; dueWorldMs: number; variety?: Variety };
/** A bed (docs/siedeln.en.md "Gärten"): cells like a building's (Plot entries), its plants inside it, so a stage change or
 *  a watering is one write of the bed whatever grows in it. `dueWorldMs`: the earliest date of its plants (the garden
 *  tick looks at nothing else); `wateredWorldMs`: the last watering; `sponsors`: who may tend it besides the owner;
 *  `untilWorldMs`: a bed nobody tends goes back to grass. `kind`: a flower bed ("zier": flowers only, and only there
 *  sorts cross) or a community bed ("gemein": everyone may tend it); without one a garden bed of the owner's.
 *  `fenced`: a fence keeps the hares out (engine/commands/wild.ts). */
export type BedFields = { kind?: "zier" | "gemein" | "gemuese" | "bauern"; /** A community bed: who planted, watered or weeded it on that real day, and so may harvest. */ helped?: { day: number; by: string[] }; fenced?: boolean; /** Compost on it: for so many more harvested plants it is rich (garden.ts growNow, thirstOf). */ dung?: number; /** The building whose inside it lies in (interior.ts): laid with it, goes with it. */ of?: string; bedId: string; room: string; x: number; y: number; w: number; h: number; owner: string; ownerName: string; accountId: string; beaconId: string; points: number;
	sponsors: Array<{ charId: string; name: string }>; plants: BedPlant[]; wateredWorldMs: number; weedy: boolean; dueWorldMs: number; untilWorldMs: number; at: number };
/** A tree (docs/siedeln.en.md "Bäume", engine/commands/trees.ts): a footprint of `gridScale` × `gridScale` cells (one cell at
 *  scale 1; `w` and `h` both equal the world's gridScale, which the planting and the grid migration hold) in the light of a
 *  fire. `stage`: seedling, young, grown; `dueWorldMs`: when it grows on, or when its crop is ripe (FOREVER: nothing comes);
 *  `ripe`: its crop hangs ready to be picked. */
export type TreeFields = { treeId: string; sort: string; room: string; x: number; y: number; w: number; h: number; owner: string; ownerName: string; accountId: string; beaconId: string; points: number;
	stage: 0 | 1 | 2; dueWorldMs: number; ripe?: true; at: number };
/** A field (docs/siedeln.en.md "Äcker und Getreide", engine/commands/field.ts): one entry over its cells (Plot entries like a
 *  building's), one crop at a time. `stage`: fallow, being sown (seed and work delivered so far), growing, ripe, late
 *  (the window passed: each share loses part). `dueWorldMs`: the next stage the field tick writes (ripe, late, lost);
 *  `yields`: what the whole harvest gives (fixed when the sowing is done), handed out in shares per work point;
 *  `lastGroup`/`tired`: the crop group harvested last and how often in a row (the soil's counter); `open`: everyone may
 *  sow and harvest, not only the owner. `human`/`other`: work points by people and by NPCs or automata. */
export type FieldFields = { fieldId: string; room: string; x: number; y: number; w: number; h: number; owner: string; ownerName: string; accountId: string; beaconId: string; points: number; open?: boolean;
	stage: "brach" | "saat" | "waechst" | "reif" | "spaet"; crop: string | null; seeds: number; seedNeed: number; work: number; workNeed: number; yields: Array<{ proto: string; count: number }>; soil: number;
	by: Record<string, number>; human: number; other: number; lastGroup: string | null; tired: number; lastHarvestWorldMs: number; dueWorldMs: number; untilWorldMs: number; at: number; /** Fertilised for the crop growing now (`dünge`). */ dunged?: boolean;
	/** A fence round the field (the deer stay out); how often deer grazed the crop growing now (each bite costs yield). */
	fenced?: boolean; grazed?: number };
/** Wild from the fog at a bed, a field, a coop or a chest (engine/commands/wild.ts): it eats at `eatsAtWorldMs` unless someone scares it off
 *  before (a take of this entry: whoever comes first saves the bed). */
export type AnimalFields = { animalId: string; kind: "hase" | "reh" | "fuchs" | "maus" | "moewe"; name: string; room: string; x: number; y: number; bedId?: string; eatsAtWorldMs: number; at: number;
	/** What the other kinds came for: a field (reh), a coop (fuchs), a building with a chest (maus). */
	target?: string };
/** How long a figure waits before it looks for wild seeds in this room again (the sweep removes it). */
/** The pause after a beam (`beam`): until when the figure cannot beam again, in world time. */
export type BeamRestFields = { charId: string; untilWorldMs: number };
export type SeedRestFields = { charId: string; room: string; untilWorldMs: number };
/** What is left of a building that was not kept: it still covers its cells until `untilWorldMs` (the sweep removes it). */
export type RuinFields = { buildId: string; plan: string; name: string; room: string; x: number; y: number; w: number; h: number; owner: string; ownerName: string; accountId: string; untilWorldMs: number };
/** What lay in a chest of a building that fell into ruin: its things wait (location `estateId`) for their owner until
 *  `untilWorldMs`, then they are gone. */
export type EstateFields = { estateId: string; accountId: string; ownerName: string; room: string; name: string; untilWorldMs: number };
/** A piece of the world's scenery (worlds/<id>/scenery.ts): `left` the work it still takes. */
export type SceneryFields = { sceneryId: string; room: string; x: number; y: number; w: number; h: number; model: string; name: string; fixed?: boolean; through?: boolean; work: number; left: number; yields: Array<{ proto: string; count: number }>;
	/** A furnishing of a building's inside (docs/innenraeume.en.md): the building, what it is for, what it says of itself. */
	of?: string; plan?: string; owner?: string; use?: "cook" | "chest" | "sleep" | "water"; desc?: string };
/** One cell an object stood on in the legacy occupancy format (one entry per cell, `unique` on room and cell). Only
 *  the migration to footprints reads it (scripts/migrate-footprints.ts); a store that still holds one is refused. */
export type PlotFields = { room: string; x: number; y: number; of: string };
/** The cells an object stands on (docs/3d-welt-und-raster-plan-2026-11-21.en.md section 3, "Occupancy"): one entry per
 *  object, `of` its ID, the rectangle from `x`,`y` (top left) `w` wide and `h` high, `unique` on room and `of`. Written
 *  and taken only by a holder of the room's lock (engine/room-lock.ts), never by what only changes the object (a
 *  delivery, a watering, a tick), so it stays readable while another transaction holds the object. */
export type FootprintFields = { room: string; of: string; x: number; y: number; w: number; h: number };
/** How much of a fire's light the sites and buildings that use it take (engine/build.ts, "Lichtpunkte"). */
export type LightUseFields = { beaconId: string; used: number };
/** A character's work at a site makes it tired until `untilWorldMs` (the sweep removes it). */
export type WorkRestFields = { charId: string; untilWorldMs: number };
/** A figure asleep in a bed since `sinceWorldMs` (engine/commands/sleep.ts); `bed` is the furnishing's sceneryId. */
export type SleepFields = { charId: string; name: string; room: string; bed: string; sinceWorldMs: number };
/** The works a figure does without a rest after them, from its last sleep (engine/commands/sleep.ts); gone at 0. */
export type RestedFields = { charId: string; left: number };

export const asFields = <T extends object>(f: T): Fields => f as unknown as Fields;
export const fieldsOf = <T>(e: { fields: Fields }): T => e.fields as unknown as T;
