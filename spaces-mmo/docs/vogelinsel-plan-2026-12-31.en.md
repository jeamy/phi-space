# The island of birds: the first island freed from the fog

31 December 2026 · Parts 1 (Kiesstrand) and 2 (Schilfsee) and the book's pages "Ich", "Natur", "Ziel" are built (world version 64), the rest is a draft. The goal of the game for everybody ([handel-plan](handel-plan-2026-12-29.en.md), "The common goal").
German names are those of the game.

## What stays

The eight islands stay as they are. The new one lies in the fog west of the Möwennest and is a shadow on the map from the start, so everyone, newcomers
too, sees that there is something to find.

## Five parts, one after the other

Each part is a place of its own. It is freed for good once its task is full, for everybody. Anyone may give or help from the first day; what is given
is counted by name. Nothing can be taken away from another, and an unfinished part waits as long as it takes.

| Part | What it takes (in kind) | Who lives there |
| --- | --- | --- |
| 1. Kiesstrand | driftwood, planks, rope: a pier for the ferry | Flussregenpfeifer, Flussuferläufer, Kormoran, Graureiher, Silberreiher |
| 2. Schilfsee (fresh water) | stone, kelp, willow cuttings: banks and reeds | Stockente, Reiherente, Tafelente, Gänsesäger, Höckerschwan, Graugans, Nilgans, Haubentaucher, Zwergtaucher, Blässhuhn, Teichralle, Rohrdommel, Teichrohrsänger, Rohrweihe |
| 3. Storchenwiese | flower seeds, compost, hay from mowing | Weißstorch, Kiebitz, Großer Brachvogel, Wachtel, Fasan, Braunkehlchen, Nachtigall |
| 4. Alter Wald with a brook | trees planted, soup and bread for the helpers | Buntspecht, Schwarzspecht, Grünspecht, Dreizehenspecht, Kleiber, Waldbaumläufer, Gartenbaumläufer, Haubenmeise, Tannenmeise, Fichtenkreuzschnabel, Waldkauz, Haselhuhn, Schwarzstorch, Wasseramsel, Eisvogel, Gebirgsstelze |
| 5. Falkenfels | bricks, glass, oil: the old lighthouse mended | Felsenschwalbe, Fischadler, Seeadler |

The lighthouse of Falkenfels carries the plaque with the names of all who helped. Its light shows the shadow of the next island.

## Birds that come to every island

They settle like the animals of the meadow, by what someone made for them, and may also be seen on the new island: Kohlmeise, Blaumeise, Buchfink,
Haussperling, Feldsperling, Zaunkönig, Star, Mönchsgrasmücke, Stieglitz, Elster, Eichelhäher, Rabenkrähe, Dohle, Ringeltaube, Türkentaube,
Mauersegler, Rauchschwalbe, Mehlschwalbe, Hausrotschwanz, Turmfalke. New homes for them: a nesting box, old walls, a hedge, a barn (a coop or a pen).

With Amsel, Rotkehlchen, Steinkauz, Feldlerche and the gull this makes 70 wild birds: 65 new ones, 45 of them only on the island. The nature book gets a
chapter "Vögel im Garten" and one "Vogelinsel"; the four already there stay on their pages.

## A brood in a tree (idea of the players)

- A bird that lives in a place may brood in a grown tree there, whoever planted it: a nest with one egg, then a chick, then it flies off. Three to four days of
  the second clock in all, one brood a tree at a time, not in winter.
- **Little work:** the birds manage alone. Whoever lays out feed once or twice (oats, berries, or a worm from the compost heap) makes it a day shorter and gets a point
  of reputation, within the day's 20. Nobody is told off for not feeding, and no brood is ever lost.
- When the young one flies off, the owner of the tree and all who fed it get points and the mark "Jungvogel" on that bird's page in the nature book.
- **While there is a nest the tree is not felled**, by nobody, and the page says how long it lasts. A tree with a nest does not lapse either.

## Birds kept at home

Wellensittich, Nymphensittich, Zebrafink and Kanarienvogel live in an aviary, at least two together, as they do not do well alone; they are bred and bought, never
caught. The large parrots (Graupapagei, Kakadu) live wild on a later, warm island, where one watches them.

## Rules

- Watching a bird never harms it: no nests are robbed, no bird is caught.
- Nobody builds in the breeding places; huts stand at the pier.
- Contests of a week count what teams and single players gave, each among their own kind; the island itself is common to all.

## One book for all of it

A figure's points, the nature book, the community book and the goal are one book with four pages, "Ich", "Natur", "Gemeinschaft", "Ziel", behind the
one button there is now for the nature book.

- **Ich:** reputation by what it came from, the next rank, how much of the day's 20 points of help is left, one's trades.
- **Natur:** the nature book as it is.
- **Gemeinschaft:** players with their trades, teams with what they look for and their points.
- **Ziel:** the island in the fog, how full each part's task is, what is missing, the plaque.

## Part 1 as built

`server/engine/commands/goal.ts`, `rust/mmo-engine/src/commands/goal.rs`, `goal` and `ranks` in the world definition. Tests: `tests/goal.test.ts`, the walk
`common_goal`.

- **Giving:** `ziel gib`, from any place, or the book. An entry `GoalGift` an account and part in the region it was given in; sums are taken over all regions.
  30 pieces a day at most from one account, a point of reputation for every 10 coins of worth.
- **Freeing:** the job "orders" of each region writes `GoalDone` when the sum is full and tells its rooms. A room with `goal` is closed before (`refuseVeiled`), a shadow on the
  overview (`veiled`), no stop of the large ship and no aim for a boat. No fire covers it, so nothing is built there.
- **The birds** live there by themselves (`meadow` need "place"), one of a kind, and are watched for their pages.
- **The book** (`client/BookPanel.tsx`): `GET /api/ich`, `/api/naturbuch`, `/api/ziel`.

## Part 2 as built (world 83)

Room `schilfsee` west of the Kiesstrand, reached on foot from there once its part is full: 120 stone, 80 kelp, 30 willow cuttings. Fourteen birds, a chapter of their own in the
nature book ("Vögel am Schilfsee"). Nine of them swim (`swims` of a meadow kind): their place is on the lake, found as the water the sea at the room's rim does not reach, near enough
to the land to be watched (`lakeCells`). The reeds are decor (`reeds` in `islands.ts`), the plank way is scenery and no jetty: no boat lands, no net is cast.

## Later islands (ideas of the players)

Each has something of its own: animals, plants or kinds of rock (which would get a chapter in the nature book).

- **Alpeninsel:** the rare plants of the mountains by their heights ([naturliste](naturliste-2026-12-31.en.md)), rocks and crystals
- **Mittelmeerinsel:** warm, with olives, lavender, lizards and the animals of warm waters
- **Orchideeninsel, Roseninsel, Schlangeninsel** (harmless and protected snakes, only watched)

**Two kinds of new islands** (proposed 31 December 2026):

1. **Nature islands** are for all and stay as they are: nobody builds, digs or fells there. Only the pier and the lighthouse stand. Watching, walking and meeting.
2. **Settling islands** are for building. A new one is freed when the others fill up, measured by the active players and by the light and land still free, so that whoever
   comes later finds room. The eight islands stay as they are and go on growing at their rims as before.

## Fish ponds (idea of imgrid, 31 December 2026; proposed, not built)

Brown trout and carp are put into a pond as young fish, fed, caught and grilled. Proposed as a pond of its own ("Fischteich") beside the
pond for frogs and dragonflies: fish eat spawn and larvae, so the two do not go together, and nobody's frog has to leave. Trout want clear,
cool, moving water, carp still and warm water with plants. The last pair stays, as in a coop. Belongs to the freshwater animals of step 2.

## To think over in the new year (imgrid, 31 December 2026, evening)

An island should be balanced and not scattered: a scarecrow near a bed or field, not anywhere, and not a fourth where three stand already; beds, barrels and
the rest in proportion. To be proposed on 1 January: a scarecrow only within its reach of a bed or field and only where none guards that already (the same
for the barrel, by the way one carries the water), and the island's page says what it lacks, so whoever builds that gets a point of reputation.
