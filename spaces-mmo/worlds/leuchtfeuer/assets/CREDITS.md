# Credits

All graphics in this directory come from [Intersect-Assets](https://github.com/AscensionGameDev/Intersect-Assets),
branch `main_full`, commit `7653835384e682819717a56405f4687845ed8d2f`, folder `resources/`. They are used unchanged
and are licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) as stated in the commit that added
each file. The game shows this attribution under "About".

| File | Original path | Authors | License (source commit) |
| --- | --- | --- | --- |
| `tilesets/Ground.png` | `resources/tilesets/Ground.png` | Zetasis | CC BY 4.0 (`1196a9f2a0`: "Tileset additions and updates by Zetasis! Licensed CC BY 4.0.") |
| `tilesets/Autotiles_Water.png` | `resources/tilesets/Autotiles_Water.png` | George, Murdoc, Zetasis | CC BY 4.0 (`f63e82f1b3`: "Water and Lava autotiles meeting various terrains. Credit goes to George, Murdoc, and Zetasis for making several extras. Licensed CC BY 4.0.") |
| `entities/Misc_George.png` | `resources/entities/Misc_George.png` | PixelFox | CC BY 4.0 (`db524ad177`: "Characters and Monsters from PixelFox. Licensed CC BY 4.0.") |
| `entities/Misc_PixelFox.png` | `resources/entities/Misc_PixelFox.png` | PixelFox | CC BY 4.0 (`db524ad177`) |
| `entities/Misc_jcsnider.png` | `resources/entities/Misc_jcsnider.png` | PixelFox | CC BY 4.0 (`db524ad177`) |
| `entities/Misc_Zetasis.png` | `resources/entities/Misc_Zetasis.png` | Zetasis, after designs by PixelFox | CC BY 4.0 (`58b2c06c3e`: "Sprites commissioned from Zetasis. Draws from PixelFox's original designs. Licensed CC BY 4.0.") |
| `entities/Misc_Kibbelz.png` | `resources/entities/Misc_Kibbelz.png` | Zetasis, after designs by PixelFox | CC BY 4.0 (`58b2c06c3e`) |

Item icons of the pack (mostly CC BY-SA 3.0) are deliberately not included.

## Plants (`tilesets/Plants.png`)

Cut unchanged (32 px cells, rearranged onto one small sheet) from `resources/tilesets/Overworld.png` of the same commit.
Authors: George (AGD), commissioned and extended by Murdoc; licensed CC BY 4.0 (`7b19f8ee6b`: "Tilesets commissioned by
Murdoc. Includes, and is based off tiles originally released by George at AGD. Licensed CC BY 4.0. Original Tiles
Release: https://www.ascensiongamedev.com/topic/742-16x16-custom-assets/"). The game tints some of the white flowers.

| Cut in `Plants.png` (x, y, w×h px) | Cell of `Overworld.png` (column, row of the 32 px grid) |
| --- | --- |
| 0, 0, 32×32 flowers | (2, 4) |
| 32, 0, 32×32 flowers | (3, 4) |
| 64, 0, 32×32 flowers | (4, 4) |
| 96, 0, 32×32 flower stalk | (1, 4) |
| 128, 0, 32×32 leafy plant | (0, 4) |
| 160, 0, 32×32 fern | (2, 5) |
| 192, 0, 32×32 rose bush | (3, 6) |
| 224, 0, 32×32 round bush | (4, 6) |
| 0, 32, 32×64 small tree | (5, 6) and (5, 7) |
| 32, 32, 32×64 conifer | (2, 6) and (2, 7) |

## Item icons (`items/`)

32×32 icons cut unchanged from the sheet `#1 - Transparent Icons.png` of
[Shikashi's Fantasy Icons Pack](https://shikashipx.itch.io/shikashis-fantasy-icons-pack) v2 (19 April 2020) by
**Matt Firth (shikashipx)**, licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (as stated on the itch.io
page). Many icons of the pack are based on designs from [game-icons.net](https://game-icons.net) (CC BY 3.0).

| File | Icon of the pack (column, row of the 32 px sheet) |
| --- | --- |
| `items/treibholz.png` | wood (0, 17) |
| `items/holzbuendel.png` | wooden beam (11, 19) |
| `items/muschel.png` | fossil (13, 16) |
| `items/tang.png` | herb (15, 11) |
| `items/muenze.png` | crown coin (7, 12) |
| `items/muschelmesser.png` | broad dagger (6, 5) |
| `items/tangseil.png` | rope (13, 10) |
| `items/bernstein.png` | orange orb (3, 18) |
| `items/kette.png` | gold necklace (6, 8) |
| `items/tran.png` | full orange flask (7, 19) |

`items/perle.png` is `I_Opal.png` of [496 pixel art icons for medieval/fantasy RPG](https://opengameart.org/node/39455)
by Henrique Lazarini (7Soul1), [CC0](https://creativecommons.org/publicdomain/zero/1.0/), its one-pixel transparent
border cut off (34 → 32 px).

`items/netz.png` was drawn for this world in the style and with the colours of the pack above, by the script
`items-src/net.py` (same license as this project).

The garden's things (`items/spaten.png`, `items/wasserkanne.png`, the six `items/samen-*.png`, `items/strandnelke.png`,
`items/duenenrose.png`, `items/nebelblume.png`, `items/kohl.png`, `items/moehre.png`, `items/hopfen.png`), the hare (`items/hase.png`) and the field crops
(`items/weizen.png`, `items/gerste.png`, `items/hafer.png`, `items/kartoffel.png`, `items/ruebe.png`,
`items/samen-ruebe.png`, `items/flachs.png`, `items/leinsamen.png`) and what mill, bakery and spindle make of them
(`items/mehl.png`, `items/brot.png`, `items/spindel.png`, `items/leinen.png`), the farm's animals and what they give
(`items/huhn.png`, `items/schaf.png`, `items/ziege.png`, `items/ei.png`, `items/wolle.png`, `items/milch.png`, `items/ente.png`, `items/gans.png`, `items/daunen.png`), and what is made of
it (`items/tuch.png`, `items/decke.png`, `items/kaese.png`), the counting house's bill (`items/wechsel.png`), the other wild from the fog (`items/reh.png`, `items/fuchs.png`, `items/moewe.png`,
`items/maus.png`) and the guards against it (`items/hund.png`, `items/katze.png`, `items/mausefalle.png`), and stone and the workshop's things (`items/stein.png`, `items/spitzhacke.png`, `items/bohle.png`, `items/tauwerk.png`, `items/gehaeuse.png`) were drawn for this world in the
same way, by the script `items-src/garden.py` (same license as this project).

The plants of the nature book's update (tomato, chamomile, mint, chives, pea, bean, sea buckthorn, cornelian cherry), their seeds and what is cooked of them
were drawn the same way, by the script `items-src/plants.py` (same license as this project).


The harbour's things (`items/rind.png`, `items/leder.png`, `items/fisch.png`, `items/raeucherfisch.png`, `items/bier.png`, `items/sand.png`, `items/glas.png`, `items/ruderboot.png`, `items/segelboot.png`, `items/karren.png`) were drawn the same way, by the
script `items-src/harbour.py` (same license as this project).

The beekeeper's things (`items/bienenvolk.png`, `items/honig.png`, `items/wachs.png`, `items/kerze.png`) were drawn the same way, by the
script `items-src/bees.py` (same license as this project).

The pig and the truffle it roots up (`items/schwein.png`, `items/trueffel.png`) were drawn the same way, by the
script `items-src/pigs.py` (same license as this project).

What slaughtering gives and what the hearth and the smokehouse make of it (the raw meats, fells, feathers, tallow, lard,
bristles, roasts, soups, sausages, bacon, ham and bread with lard: `items/huehnchen.png` … `items/schmalzbrot.png`; then
the butcher's knife, salt, cured and dried meat, bones, bone meal, the leather bag and boots, the chick, the piglet, the
feast and the feather pillow: `items/schlachtmesser.png` … `items/festessen.png` and `items/kissen.png`, the keys of the prototypes in `world.ts`) were drawn the same way, by the script `items-src/meat.py` (same license as this project).

What the eggs make (scrambled eggs, pancakes and a cake: `items/ruehrei.png`, `items/pfannkuchen.png`, `items/kuchen.png`)
were drawn the same way, by the script `items-src/eggs.py` (same license as this project).

The tiles of a building's inside (floor planks and a timbered wall: `tilesets/Interior.png`) were drawn by the script
`items-src/interior.py` (same license as this project).

What the honey makes (honey bread and a jug of mead: `items/honigbrot.png`, `items/met.png`) were drawn the same way, by
the script `items-src/honey.py` (same license as this project).

What the cabbage makes (sauerkraut, cabbage soup and cabbage rolls: `items/sauerkraut.png`, `items/kohlsuppe.png`,
`items/kohlroulade.png`) were drawn the same way, by the script `items-src/cabbage.py` (same license as this project).

What the galley of the large ship sells (ship's biscuit and fish soup: `items/zwieback.png`, `items/fischsuppe.png`) were
drawn the same way, by the script `items-src/galley.py` (same license as this project).

What the trees give and need (a log, an axe, the seeds of birch, willow, apple, pear and oak, apples, pears, their juice
and compote: `items/scheit.png`, `items/axt.png`, `items/samen-birke.png`, `items/weidensteckling.png`,
`items/apfelkern.png`, `items/birnenkern.png`, `items/eichel.png`, `items/apfel.png`, `items/birne.png`,
`items/apfelsaft.png`, `items/birnensaft.png`, `items/apfelkompott.png`, `items/birnenkompott.png`) were drawn the same
way, by the script `items-src/trees.py` (same license as this project).

What the workshop makes of planks (a barrel, a fruit crate, a table, shutters and a food cupboard: `items/fass.png`,
`items/obstkiste.png`, `items/tisch.png`, `items/fensterlaeden.png`, `items/speiseschrank.png`) were drawn the same way, by the script
`items-src/planks.py` (same license as this project).

## Surfaces of the 3D view (`public/materials/`)

The photographed surfaces of the 3D view's ground (`client/ground3d.ts`) come from [Poly Haven](https://polyhaven.com)
and are licensed [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) (no attribution required; given here all
the same). Each folder holds the 1k JPEG maps of one asset, downloaded 2026-11-18 and recompressed (metadata removed,
quality 80 to 88): `color.jpg` (the asset's "Diffuse"), `normal.jpg` ("nor_gl") and `arm.jpg` ("arm": ambient
occlusion, roughness and metalness in the red, green and blue channels). They are not in this directory, because the
page serves them itself (`/materials/<name>/…`) and they do not belong to one world.

| Folder | Poly Haven asset | Authors | Used for |
| --- | --- | --- | --- |
| `public/materials/sand/` | [`sand_01`](https://polyhaven.com/a/sand_01) | Rob Tuytel | sand (`.`) |
| `public/materials/grass/` | [`leafy_grass`](https://polyhaven.com/a/leafy_grass) | Charlotte Baglioni | grass (`,`) |
| `public/materials/paving/` | [`cobblestone_floor_08`](https://polyhaven.com/a/cobblestone_floor_08) | Rob Tuytel | paving (`:`) |
| `public/materials/rock/` | [`rock_face_03`](https://polyhaven.com/a/rock_face_03) | Dario Barresi, Rico Cilliers | the earth of a terrace's wall |
| `public/materials/planks/` | [`wood_planks`](https://polyhaven.com/a/wood_planks) | Amal Kumar | a building's floor (`_`) |
| `public/materials/plaster/` | [`white_rough_plaster`](https://polyhaven.com/a/white_rough_plaster) | Rob Tuytel | a building's walls (`#`) |

The models' surfaces (`client/surfaces3d.ts`) come from Poly Haven as well, CC0, downloaded 2026-11-19: `color.jpg` and
`arm.jpg` only, scaled to 512 pixels (quality 84, metadata removed); the stone and the plaster of the models reuse
`rock` and `plaster` above.

| Folder | Poly Haven asset | Authors | Used for |
| --- | --- | --- | --- |
| `public/materials/bark/` | [`bark_brown_02`](https://polyhaven.com/a/bark_brown_02) | Rob Tuytel | trunks |
| `public/materials/thatch/` | [`reed_roof_03`](https://polyhaven.com/a/reed_roof_03) | Rob Tuytel | thatched roofs |
| `public/materials/brick/` | [`red_brick_03`](https://polyhaven.com/a/red_brick_03) | Rob Tuytel | brick walls and chimneys |
| `public/materials/slate/` | [`roof_slates_02`](https://polyhaven.com/a/roof_slates_02) | Rob Tuytel | slate roofs |
| `public/materials/wood/` | [`weathered_planks`](https://polyhaven.com/a/weathered_planks) | Dario Barresi, Dimitrios Savva | timber, planks, barrels |
| `public/materials/soil/` | [`brown_mud`](https://polyhaven.com/a/brown_mud) | Rob Tuytel | dug earth of beds and fields (`client/soil3d.ts`, `color.jpg` only, downloaded 2026-12-27) |

The meadow's animals (blackbird, robin, skylark, little owl, peacock butterfly, bumblebee, ladybird, hedgehog, frog, dragonfly) were drawn the same way, by the
script `items-src/meadow.py` (same license as this project).

The crops, the green manure and the dishes of 2027 were drawn by the script `items-src/fields.py` for this game, the plants of the gardens and the ferns by `items-src/gardens.py`, the llama, horse, donkey, turkey, rabbit and what they give by `items-src/farm.py`, the birds of the reed lake and its reeds by `items-src/lake.py`, the berries, fruit, shrubs and flowers of 2 January 2027 and their dishes by `items-src/orchard.py`, the garden birds, butterflies, pond animals and last shrubs by `items-src/wildlife.py`, the kitchen herbs, their dishes and the ant hill by `items-src/herbs.py`.

The treasures and the rare animals of the islands were drawn by the script `items-src/islands.py` for this game.

The bulbs, spring flowers, herbs and mushrooms, the squirrel, stag, wild boar, glow-worms, mole and the two butterflies of 2027 were drawn the same way, by the script `items-src/newyear.py`
(same license as this project).

The fish of the fish pond (carp and brown trout, the young ones in a bucket, grilled) were drawn the same way, by the script `items-src/fishpond.py` (same
license as this project).

The clothes (a linen dress, shirt and trousers, each also in six colours), the dyers' plants with their seeds and the pots of dye were drawn the same way,
by the script `items-src/clothes.py` (same license as this project).

## The nature book's drawings (`nature/`)

One SVG for each page of the nature book, by the page's key, drawn for this world as `items-src/nature-drawings.md` says (same license as this project).

## The sky of the observatory (`client/sky/sky-data.json`)

Written by `scripts/sky-data.ts` from the data of [asciisky](https://asciisky.eibrain.org/):

- star positions and magnitudes: Hipparcos Catalogue, ESA 1997;
- star names: IAU Catalog of Star Names (WGSN), CC BY; names of the constellations and the Milky Way: [d3-celestial](https://github.com/ofrohn/d3-celestial), Olaf Frohn (BSD 3-Clause), the Milky Way after the outline catalogue of Jose R. Vieira;
- lines of the constellations: [Stellarium](https://stellarium.org/).

The planets' places follow the mean elements of E. M. Standish (JPL), the Moon's Jean Meeus, Astronomical Algorithms. The plates of the Moon and the planets in the
nature book were drawn for this world by `items-src/planets.py`, those of the constellations by `items-src/stars.py` (same license as this project).
