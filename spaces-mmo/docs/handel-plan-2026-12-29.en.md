# A purpose for work: demand, trades and a common goal

29 December 2026 · Steps 1 to 3, larger places and new plants with the nature book are built in TypeScript and Rust. Steps 4 to 6 are decided in outline.

## Why

Players tend beds and animals, but hardly anyone takes what they make. A trader starts with 10 to 20 coins and stops
buying a ware once it holds four pieces, a listing hung for one day, and the order boards ask for two or three pieces.
Work without a taker feels like a chore. The plan gives every ware a taker first and builds the goals on top of that.

## Standing rules

- **Nobody loses anything.** Things, coins, buildings, land, animals, reputation and open deals stay as they are. A new
  limit binds only what is newly begun. Before a step reaches the servers: a backup, the change on a copy, and a
  comparison of every account's belongings before and after.
- Care must not punish. What is new brings a bonus when done and no loss when left.
- Coins that the world pays out need a falling price and something to be spent on.

## Steps

1. **Winter store and trade ship** (built, below).
2. **Large orders and the village's stock** (built, below). Orders such as ten cakes for a wedding, open for days, filled by several
   people. Gifts fill a visible stock; a full one brings a winter festival, an empty one only lacks the bonus.
3. **Sustainability and less chore** (compost and care are built, below). Compost from waste and wilted plants becomes strong fertiliser; animals stay sated
   for much longer; care for hire: the wage is deposited, paid per day fulfilled, feed comes from the owner's chest and
   the yield goes there, slaughter only for the animals named; a figure of the game takes the job when nobody else does.
   Small jobs of the same kind (mowing, feeding a dog). Still open: what else sustainability means in the game, such as
   replanting after felling or resting soil.
4. **Path and reputation.** Collector, house builder, landowner, gardener, animal keeper, master. Reputation: 1 point for
   helping with others' beds, animals and buildings, 2 for a day of care fulfilled, 1 per 10 coins given to the stock,
   5 to 20 for a share in a large order, 2 per day of paid work given; care, work given and the stock together 15 a day at most. Known from 50, respected
   from 150, honorary citizen from 400; a rank reached is kept. Ranks show at the name, the house and the clothes.
   Titles of the month per island start anew each month. No list of the richest.
5. **Master trades.** One of each per island among those newly founded; two are needed for the rank of master, more are
   possible over time when nobody with fewer than two wants the place. Anyone may use a trade for a small capped fee; a
   figure of the game runs a missing one. A journeyman steps in after 14 days without the master; after 30 days the
   place is free, but never for a trade that stood before this rule, and what it holds is kept for its owner.
6. **The common goal.** Parts of a map from orders, fishing and helping lead to a treasure; it builds a special
   lighthouse, and that opens a new island in the fog.

## Step 1 as built

Commands `winterlager` and `handelsschiff` (`server/engine/commands/depot.ts`, `rust/mmo-engine/src/commands/depot.rs`),
the calendar and the prices as pure functions (`shared/tradeship.ts`, `rust/mmo-engine/src/tradeship.rs`), the numbers in the
world definition (`depot`, `tradeShip`; world version 59).

| | Winter store | Trade ship |
| --- | --- | --- |
| Where and when | every market board, always | one market a weekday, Monday to Saturday, real time |
| Pays | half the base price | the base price, 1.5 times for the three wares it seeks |
| Less from | the 101st piece: half of that | the 51st piece: half of that |
| Sells | at twice the base price | nothing |

- The count is per account, market, ware and week (`WeekSale`, ended by its lease). Halves of a coin are carried over.
- The base price is the department store's; `depot.prices` has the wares it does not deal in, animals and raw meat too.
- What the ship seeks is drawn in turn by the week, so it is known beforehand and equal in all regions.
- **No profit in a circle:** nothing bought in the winter store can be sold to the ship for more, neither as it is nor made
  into something nor slaughtered. `tests/depot.test.ts` checks every recipe and animal; it bounds `tradeShip.wants`.
- Used tools and bred sorts are not bought, so none is lost by „alle“.
- A listing and a wanted notice hang seven days; those of the figures of the game still one, so their prices follow their stock.

**The bound of a transaction.** Every thing and every coin is an entry, and a transaction holds 192 KiB. A coin that
changes hands costs about 800 bytes, one made or used up about 400. So 250 coins could not be paid in one purchase, and a
listing of a hundred shells for 150 coins could not have been bought. A sale therefore takes at most 100 pieces for 250
coins, and the market board hangs a great lot in parts of at most 50 pieces and 140 coins (`lotParts`). A single thing for
more than about 230 coins still cannot be paid at the board, as before; that needs coins that count as one entry
([stapel-plan-2026-12-25.en.md](stapel-plan-2026-12-25.en.md), stage 3) or payment by bill of exchange.

## Steps 2 and 3 as built

World version 60. Tests: `tests/village.test.ts`, the walk `village_life` in `rust/mmo-engine/tests/engine_walk.rs`.

**Compost** (`compost.ts`, `compost.rs`). A heap (1×1, from the fishing village) takes waste from anyone; four parts ripen to one
super fertiliser in six world hours, counted on when a command touches the heap. One piece on a bed lasts for twelve
harvested plants: growth a quarter faster, water half as often, one more of each plant. Two on a growing field double its
harvest. Green waste comes from weeding, `mähe` and spoiled food, which used to vanish.

**Less chore** (world data). A bed goes 36 hours without water instead of 16, animals can be fed for 14 days ahead instead
of 3, strong feed (2 oats and 1 beet give 2) keeps an animal for seven days, raw meat keeps 7 days instead of 3 and cooked
food 14 instead of 5.

**Care for hire** (`care.ts`, `care.rs`, entry `Care`). The wage for all days lies in the contract. The worker types one line in each
room with something of the owner's: everything there is watered, weeded, harvested, sown again, fed, collected and, where
asked, slaughtered, from and into the owner's chests. The day is paid when nothing in the region is dry or hungry any more, once
in 18 hours at most. What cannot be fed for want of feed does not count against the worker; the owner is told. The wage is paid by a command of its own that
`arbeite` sends after the last visit (`lohn`), as work and wage together can exceed a transaction. A house whose yield no longer
fits a visit (60 things into the chest) keeps it for the next. Water given in winter never shortens the spring's. A worker
away for 36 hours loses the contract. After six hours without anyone the world's helper takes it from 5 coins a day; her
wage leaves the world. She does not walk about: `careTick` does her day. Bred flowers are left standing, the last pair of
a herd stays. A contract covers one region, without fields and trees.

**Large orders** (`village.ts`, `village.rs`, entry `Feast`). One a market board for five days, then a day of rest; paid per piece at 1.5
times the base price, so the list keeps to wares that cannot be made at a profit from the winter store. When full, each giver gains 5
to 20 points by the share.

**The village's stock** (entry `VillageStock`, one an island). Gifts of food count their base price; full at 300, each next at 300 more,
up to 3,000. Full: three days of halved rests for the island, and five light points at each of its fires for good, four times at
most. It never goes down.

Deeds of the kinds `pflege`, `lohn`, `vorrat` and `fest` are kept in points for the ranks of step 4; the first three together
give an account at most 15 a real day in a region (`deeds.ts` DAY_MOST), so two friends gain nothing by hiring each other in
circles. Spoiled food becomes green waste only in a player's pack and in a building.

## Larger places, as built

Every place grows on its own to 32×24 (twice the area), a strip a run, and from half built on to 48×32 (`growth` in the world definition; roads count
as built and grow through the seam). The setting `land.min` = 0 keeps a place that is not full as it is. Where the sea stops a side a
place stays smaller. A growth larger than a transaction is left out, the other places grow all the same. Seeds that would tire a
fallow field are grey in its menu, with the reason and what suits it now.

## New plants and the nature book, as built

World version 61. Tests: `tests/nature.test.ts`, the walk `nature_book` in `rust/mmo-engine/tests/engine_walk.rs`.

- **Beds:** tomato (the seed only from Gesa), chamomile, mint, chives. **Fields:** peas and beans, group legumes. **Shrubs:** sea buckthorn and
  cornelian cherry, trees of the kind `bush`, which sprout again when felled. Six things of the hut's hearth are made of them.
- **Peas and beans feed the soil** (`CropDef.enriches`): the next crop of another group gives a quarter more. Nothing new is stored, the
  field's `lastGroup` tells it, and a rest does not take it away.
- **Nature book** (`nature.ts`, `nature.rs`, entry `NatureBook`, one a figure; it goes along to another region): 40 pages in five chapters, each with a true
  fact. `giveBack` notes what one harvests or gathers, `scheuche` a wild animal, and opening the book what one carries and keeps. A
  full chapter gives a gift and 10 points of reputation (deed `natur`) once. The page reads `GET /api/naturbuch`.
- **A new term, once** (`building.grace`): when a store of a world before version 61 is loaded, buildings and estates of players whose term is
  over stand 14 days more. On the servers the sweep had been stuck at a very full hut; without this, what it had left standing would have fallen
  with the update that mends it.

## The meadow's animals, as built

World version 62. `server/engine/commands/meadow.ts`, `rust/mmo-engine/src/commands/meadow.rs`, the numbers and kinds in the world definition
(`meadow`), entry `Meadow` (one of a kind a place). Tests: `tests/meadow.test.ts`, the walk `meadow_life`.

- **Ten kinds** settle by themselves where a place has what they live by, whoever it belongs to: blackbird (three grown trees), robin (two grown
  shrubs), little owl (a pollard willow), peacock butterfly (four ornamental flowers in bloom), bumblebee (three herbs or tomatoes), ladybird
  (eight plants in beds), hedgehog (compost heap and shrub), frog (pond), dragonfly (pond and flowers), skylark (fallow field). The pond is a new plan (`teich`).
- **They only help:** pollinators give a ripe plant 12 % chance each of one more (30 % at most), others take 15 % each of the weeds'
  chance (60 % at most), the little owl keeps the mice away as a fed cat does. The harvest of a care contract has no such bonus.
- The job runs with the wild (`wild`, every 20 world minutes), chance 8 % a check. Without its home an animal stays two days of the second clock.
- `wiese` tells who lives here and what the others look for, `beobachte` watches one from four cells and finds its page in the nature
  book (chapter "Tiere der Wiese"). An animal is an object of kind `animal` with `friend`; the scarecrow, the guards and `scheuche` leave it alone.
- Making a home for a new animal and planting a tree give a point of reputation each (deed `wiese`), bounded a day with care and the stock.

## Clothes, as built

World version 63. `server/engine/commands/clothes.ts`, `rust/mmo-engine/src/commands/clothes.rs`, `clothes` in the world definition. Tests:
`tests/clothes.test.ts`, the walk `clothes`.

- **Garments:** linen dress, shirt and trousers from the loom. A garment is a thing; its colour is the field `dye`, with a name and a picture of its own.
- **Worn** it is part of the figure (`Character.worn`, by slot `top` and `legs`, with the thing's id): it weighs nothing, cannot be sold or
  dropped, crosses to other regions with the figure, and comes back into the pack as the same thing. `belongings` counts it.
- **Dyes:** woad, madder and dyer's chamomile (beds, wild, seed from Gesa) become blue, red and yellow dye at a hut's hearth; `färbe` mixes green,
  orange and purple of two. The nature book has a chapter for the three.
- **Seen by all** (`CharView.worn`): the 3D figure takes cut and colours (`client/figure3d.ts`), the flat map paints the sprite's cloth on a copy
  of its sheet (`client/clothes2d.ts`). The panel "Figur" and the pack have buttons.

## Leaving a place, as built

A figure leaves a place only at the marked patch on its rim (`client/exits.ts`): by heading out over that rim, or by tapping the patch. A walk goes round
every exit but the tapped one, and a key along the rim stops at it. Green marks a way on the island, blue a ferry; the arrows point out. Nobody builds
within one cell of it (as before). A building that would wall in someone else who stands there is refused with that person's name.

## The common goal and the community book (draft, to be decided)

Asked for by the players on 31 December 2026; nothing of it is built. The islands there are stay as they are. New islands come before the master trades, so that
everyone, newcomers too, knows the goal of the game from the first day.

- **The goal, told at once:** together you free new islands from the fog. A stage takes a common store of goods and several kinds of help; every
  player may join in at once, without a rank. A plaque at the lighthouse names everyone who helped. What is freed stays free for all.
- **The community book** lists players with the trades they practise and the teams with what they look for; everyone may read it.
  - A trade is entered from a number of things made in it. Two or more trades make a master. Helpers without a trade are entered as helpers.
  - A team has at most 12 members, found by a master of two trades. It advertises ("Metzgerin und Gerberin suchen eine Gärtnerin").
  - One team at a time; changing is free at any time, but a running contest counts for the team one began it in.
- **Contests** between teams run for a week with a task that changes, measured by share per active member so that small teams can win too; prizes are coins, shells,
  seeds or an ornament, and something for all who took part. Nothing is ever taken from the losers. No list of the richest.
- **The nature book gives a rank** beside the reputation, shown at the name: by its number of pages.

Decided on 31 December 2026:

- **No limit on masters per island.** This replaces "one of each per island" of step 5: any number may practise a trade on an island.
- **Playing alone is no drawback.** Single players compete with single players, teams with teams, for prizes of the same worth.
- **A change of team** counts from the next contest on; points of the running one stay with the old team.
- **Every prize is useful or beautiful and belongs to the winner:** it can be used, placed, given away and sold. No prize that only takes up room.
  Everyone shapes their own home as they like.

- **The first new island is an island of birds.** It is freed piece by piece by everyone together, teams and single players alike, and belongs to all.
- **An inn of a team** (idea of the same day, for a later level): the team agrees on an hour to meet there. Whoever treats the others to a drink or a
  dish gains reputation; for each other member who takes it the team gains points. It is open at any hour, so nobody who cannot come at the agreed one loses
  anything. Bounded a day like the other deeds. Watering the bed of another as a sponsor gives no reputation yet (only the community bed does) and should.

Open: whether the trades are counted from now on or from what the stores show, and what may be seen of a player who does not want to be in the book.
