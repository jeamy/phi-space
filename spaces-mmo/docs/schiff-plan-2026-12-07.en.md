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

The rules (both engines, the commands in `passage.ts`/`passage.rs`; the world data in `liner` of `world.ts`):

- **Anheuern:** `anheuern <insel>` boards as `einschiffen` does, without the fare: the figure is crew (`aboard.crew`, with
  `owed` = `liner.crew.tasks` tasks). Each task aboard lowers `owed`. Landing with tasks owed, the shipping line takes the
  fare from the bag; without the coins it writes the debt (`ShipDebt`, the figure's own state: it goes along to another
  region with the handover). While a debt stands `anheuern` is refused, and `einschiffen` takes the fare and the debt
  together and clears it.
- **Tasks aboard** (any figure aboard, crew or passenger; each a work with the rest after it, as on land, and a deed
  of the kind `schiff` for the reputation):
  - `schrubbe` scrubs the deck: nothing needed.
  - `spleiße` splices rope: one `tangseil` from the bag.
  - `ausguck` keeps the lookout: one draw from `liner.lookout` (mostly water and gulls, now and then drift wood, rarely
    amber), the find given to the figure.
- **The galley** (`kombüse`, aboard only): the cook sells what `liner.galley.sells` lists (Zwieback, Fischsuppe) for
  coins, `kombüse <ding>` buys one; `kombüse koche` cooks a fish from the bag into a Fischsuppe for `liner.galley.cook`'s
  price. Zwieback and Fischsuppe are new things of the world, food that sates (`food.foods`).
- What a task or the galley says is told to the figure alone (`doneTo`).

The page: the menu of a bay where the ship lies offers "Anheuern nach …" beside "Mitfahren nach …"; the bar aboard shows
the tasks still owed and offers the lookout, scrubbing and the galley. The help says all of it.

Left for later (step 3b, below): orders for the islands of the loop on a board aboard, and the cook as a figure one sees on deck.

**State (2026-12-07).** Built, in both engines: `anheuern` (`goAboard` in `fishing.ts`/`go_aboard` in `fishing.rs`, crew
with `liner.crew.tasks` owed), `schrubbe`, `spleiße`, `ausguck`, `kombüse` and the landing's `unworked` (`passage.ts`,
`passage.rs`), the deed kind `schiff` (`deeds.ts`, `deeds.rs`: "× an Bord des großen Schiffs gearbeitet"), `ShipDebt` in
`FIGURE_STATES`; the things Zwieback and Fischsuppe (drawn by `assets/items-src/galley.py`), world version 57; both web
processes send `aboard.crew` to the page, which shows "Heuer: noch eine Aufgabe", the buttons Ausguck, Deck schrubben and
Kombüse, and "Anheuern nach …" in the bay's menu. Tests: `tests/harbour.test.ts` "working the passage" (a worked passage,
the galley, a debt, the debt paid, the fare taken), on TypeScript and on the Rust web, world and space. Looked at in
Chrome at desktop and phone width: the bar with the crew line and the new buttons; the lookout done from its button.
Seen: the bar reflows when the crew line goes, so a button moves under a finger that taps twice quickly.

**Step 3b (2026-12-08).** The rules (both engines, `passage.ts`/`passage.rs`; the world data in `liner.board`):

- **The board** (`tafel`, aboard): each loop of the ship (`cycleMs` of the timetable) it shows `liner.board.orders` orders
  of the harbour masters, the wants of `liner.board.wants` (so many of a thing for so many coins, about half again the
  store's price) and the islands of the loop each taken in turn (`boardAt`), so every region reads the same board from
  the world time alone and no entry holds it. `tafel <nummer>` takes one: the order is a field of the figure
  (`Character.shipOrder`, with the thing's name for the page), so it goes along with the handover; one at a time,
  `tafel ab` gives it back, anywhere.
- **Delivery:** landing on the order's island, the harbour master takes the things from the bag and pays (before a crew
  member's fare is asked, so the pay may meet it), with a deed of the kind `schiff`; without all of them the order stays
  and the figure is told what it lacks. On land, `tafel` in the island's bay delivers (refused while something lacks);
  elsewhere it says what the figure carries.
- **The page:** the bar aboard shows the order taken ("Auftrag: 4 × Ziegel → Krabbensand · 18 Münzen") and offers
  **Tafel**; the menu at the ship in the order's bay offers **Auftrag abliefern**. On deck in the 3D view the cook stands
  in white before the deckhouse and the board hangs on its forward wall, each with its name; a tap on the cook opens the
  galley, a tap on the board the board (`onDeck` of `VoyageView3D`). The cook is the page's alone: no figure of the space.

**State (2026-12-08).** Built as above, world version 58. Tests: `tests/harbour.test.ts` "the board aboard" (the list, a
number not on it, an order taken, a second refused, a landing without all of it, the delivery in the bay, the delivery
with the landing paying a crew member's fare, given back), on TypeScript and on the Rust web, world and space; the walk
`on_the_water` reads the board, takes, refuses and gives back orders, keeps one for the island it sails to and delivers
it at the landing. Looked at in Chrome at phone width: the order in the bar, the cook and the board on deck, a tap on each.

## Step 4: events and encounters

Storm on a leg (`wind` step "Sturm"): heavy sea, seasickness (the next work takes twice the rest, ginger from the cook
helps), more for the lookout; a castaway in the water (the model figure "Schiffbrüchiger" of docs/modell-npcs.en.md);
the captain's dinner on the longest leg once a world day. Passengers from the model tell of the island they sail to.

## Order and decisions

Step 1 first (it changes the page most and the rules least), then step 2, then 3 and 4. Steps 3 and 4 add world data
(the cook, the ship's food, the tasks): world version, `world:json`, and the walks follow with a comparison case.
