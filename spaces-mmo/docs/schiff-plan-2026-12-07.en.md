# The large ship as part of the journey (plan, 2026-12-07)

The large ship (`shared/liner.ts`, `server/engine/commands/passage.ts`, docs/siedeln.en.md step 8) is a way to get from
island to island, and nothing more: the figure goes aboard, disappears from the bay, and a bar says when it arrives. This
plan makes the crossing a part of the game: one stands at the rail and sees the islands pass, eats, fishes, sleeps, meets
the other passengers, and can work the passage instead of paying for it.

## Where it stands

- **The crossing takes real time.** Leuchtfeuer's legs take 34 to 119 world minutes (`unitWorldMs` 12 minutes per map
  cell; Rauchholm → Krabbensand is the longest), the ship lies 20 minutes in each bay, one loop takes about 9½ hours. At the
  default clock (`SPACES_MMO_TIME_SCALE` 1) a world minute is a real one.
- **A passenger is a state of its figure, not a place** (`Character.aboard`, a `Passage` entry). The figure stays in the
  room of the bay it boarded in, hidden there; the landing is an intent of the garden tick (`ausschiffen`), across regions
  by the handover.
- **Aboard only twelve commands run** (`ABOARD` in `passage.ts` and `passage.rs`): look, inventory, who, time,
  reputation, help, fahrplan, ausschiffen, say, emote, epoche, wetter. Not even `iss`.
- **The page shows the bay boarded in**, without the own figure, and the bar "An Bord des Großen Schiffs → island ·
  Ankunft in etwa N Weltminuten" with the button for the next stop.
- **Where the ship is, is a pure function of the world time** (`shipState`, `seaWays`, `alongWay`): the page knows at any
  moment which leg it sails, how far along, and which islands lie beside it, without an entry of the space.
- **Passengers do not see one another**, and what a passenger says or does goes to the bay it boarded in, where nobody
  sees it.

## Constraints

- Game rules change in the TypeScript and the Rust engine in the same commit (docs/rust-portierung.en.md R8.2, checkpoint
  5 onwards); big runs the Rust engine. Each new rule gets a stack test that runs on both (`tests/stack.ts` with
  `SPACES_MMO_WORLD_CMD`), and the engine walks (`engine_walk.rs` `crossing_regions`, `the ship` in the region walk) keep
  passing against the frozen oracle.
- The timetable stays a pure function of the world time: weather or events change what happens aboard, never when the
  ship arrives.
- A passenger stays a state of its figure in its region's space until step 3 says otherwise; the handover at the landing
  is unchanged.

## Step 1: what there is, aboard, and the view from the rail

**Rules (TS and Rust).**
- `iss` aboard: the same food, the same `Sated` entry. A satiated passenger lands satiated.
- `wirf netz` aboard: over the rail, with one's own net, without a jetty; the catch table of `fishing.catch`, the same rest
  after it.
- `schlafe` aboard: in a bunk. It writes the `Sleep` entry as in a house; the next command wakes the figure, as in a
  house, and the landing wakes it too (the intent `ausschiffen` lands it and says how long it slept). Rested works count
  as after a bed.
- What a passenger does aboard is told to the passenger alone, not to the bay it boarded in.
- `ABOARD` gains `iss`, `wirf`, `schlafe`.
- **The figure's own state crosses regions** (the user's word of 2026-12-07): a meal (`Sated`), the rested works of a sleep
  (`Rested`), the rest after a work (`WorkRest`), the chapel's blessing (`Blessing`) and the pause after a beam
  (`BeamRest`) go with the handover (`FIGURE_STATES` in `handover.ts` and `handover.rs`), on a landing in another region
  as on every other crossing. Before, they stayed in the region left, so a crossing lost a meal and shook off a rest.

**Page.**
- The view from the rail: while aboard, the map is the sea in 3D, the ship's deck in the middle, the islands at their
  places on the world map as blocks with their previews (`islandBlock`, the atlas), moving past as the ship sails its way
  (`seaWays`, `alongWay`); dragging turns the view, a pinch comes closer. The light is the hour's (`atmosphere3d`), the
  water the room's water. In the 2D view the map shows the world map with the ship on its route instead of the bay.
- The bar aboard names the island beside the ship ("Steuerbord: Rauchholm") and offers the net (with a net in the bag)
  and the bunk; eating stays in the bag, as on land.
- The help says what can be done aboard.

**Done when:** the stack test boards, eats, fishes, sleeps and lands on both engines (TypeScript and Rust world
processes), the handover test carries the five states, the engine walks pass against the oracle moved to the rules'
commit, the view from the rail was looked at in Chrome (desktop and phone width) on a crossing
with the clock set forward.

**State (2026-12-07).** Built: the rules in `passage.ts`/`passage.rs` (`ABOARD`, `doneTo`, the landing wakes), `food`,
`fishing` (the rail is the jetty, its own sentence aboard), `sleep` (`bunk`; `wokenBy` aboard lets the due landing
through), the five states in `handover.ts`/`handover.rs`; the page: `client/voyage.ts` (the chart, `shipOn`, `abeam`; the
world map uses it too), `client/VoyageView3D.tsx` (sea, islands as land columns at their places on the chart, their names,
the steamer rolling on the swell; drag turns and tilts, pinch and wheel zoom), the 2D view shows the world map aboard, the
bar names the island beside the ship and offers food, net and bunk. Tests: `tests/harbour.test.ts` "aboard the large
ship …" (TypeScript and with `SPACES_MMO_WORLD_CMD`/`SPACES_MMO_SPACE_SERVER` on the Rust binaries), `tests/regions.test.ts`
(the five states cross), `tests/voyage.test.ts`. Looked at in Chrome at 1568 and 400 px wide: the ship, the islands beside
it, the bar, eating and fishing from its buttons; found and fixed there: the ship's material needs the occlusion's
uniforms (`installAo`), and the 2D map taken off the page while pixi loaded reported a WebGL failure and switched the page
to text (`MapView.tsx` now stops quietly). Seen and left: from the deck the islands are flat blocks of their preview
tiles, without trees or houses.

## Step 2: fellow passengers

One deck per crossing: whoever sails the same leg of the same loop sees the others standing at the rail and hears what
they say; settlers that take the ship (`byShip` in `server/npc/economy.ts`) stand there too. The deck is a place for the
page only (no walking, places at the rail); `say` and `emote` aboard go to the deck instead of the bay. Open: where the
deck lives when passengers come from two regions (the ship's leg crosses a region border): the region of the leg's start
holds it, or each region its own half.

**State (2026-12-07).** Built, in both engines and both web processes: `say` and `emote` aboard write their Msg with the
room `DECK` (`@deck`, `shared/liner.ts`, `liner.rs`), which belongs to no region, so the web process keeps it from every
region; a page whose figure is aboard is greeted with the deck (every figure aboard and online, settlers too, which hold
sessions) and the deck's recent lines, hears `@deck` instead of its bay, and sees passengers come aboard and leave
(`#deck` in `gateway.ts`, `deck` in `gateway.rs`); its own figure going aboard or ashore greets it anew. The deck is no
place of the space: the open question above is answered by the web process, which follows all regions. The view from the
rail shows the passengers as figures on deck with their names, the own one first. Tests: `tests/harbour.test.ts` "the
deck of the large ship" and `tests/regions-live.test.ts` "… one deck" (two regions), both also with `SPACES_MMO_WEB_CMD`,
`SPACES_MMO_WORLD_CMD` and `SPACES_MMO_SPACE_SERVER` on the Rust binaries. Looked at in Chrome: two passengers on deck, a
line said by one in the log of the other. Fixed on the way (f4855ba): the ship's way keeps three cells off the land (it
lay at the quay with its hull in the land), and it sails over the middles of the way's cells.

## Step 3: working the passage and the galley

- **Anheuern:** instead of 3 coins, `anheuern` boards for free and asks for work on the way: one task per leg, the
  passenger lands with "Schuld" if it is not done (it pays the fare then, or the reputation with the shipping line drops).
- **Tasks aboard**, each a command with the rest after it: the lookout (`ausguck`: a sighting at random times of the
  leg, flotsam, whales, a storm front; the first to report gets a small reward), splicing rope (`spleiße`: tangseil from
  the own bag, reputation), mending sail (`flicke segel`: cloth), loading in the bay (`lade`, while the ship lies there).
- **The galley:** a cook (a script figure of the ship, not of an island) sells ship's food (Zwieback, Fischsuppe, Grog)
  and cooks the catch from the rail for a coin; a meal at his table sates longer, as at a table in a house.
- **Orders aboard:** a board with orders for the islands of this loop ("bring 3 Käse nach Kupferhafen"), as the order
  boards on land.

## Step 4: events and encounters

Storm on a leg (`wind` step "Sturm"): heavy sea, seasickness (the next work takes twice the rest, ginger from the cook
helps), more for the lookout; a castaway in the water (the model figure "Schiffbrüchiger" of docs/modell-npcs.en.md);
the captain's dinner on the longest leg once a world day. Passengers from the model tell of the island they sail to.

## Order and decisions

Step 1 first (it changes the page most and the rules least), then step 2, then 3 and 4. Steps 3 and 4 add world data
(the cook, the ship's food, the tasks): world version, `world:json`, and the walks follow with a comparison case.
