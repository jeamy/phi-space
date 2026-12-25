# Stacking like things: plan

25 December 2026 · Stage 1 is built; stages 2 and 3 are proposed.

## Why

Every thing is an entry of its own and carries its name, description, aliases, glyph and locks. Measured on big on
24 December 2026:

| Region | Item entries | Entries if identical things were stacked (about) |
| --- | --- | --- |
| west | 29,200 | 600 |
| nord | 24,100 | 440 |
| ost | 5,800 | 630 |
| sued | 690 | 150 |

Most of them lie in the chests of the settlers' huts. A chest has no limit and keeps none; a pack is limited by load.
A crossing to another region moves a pack thing by thing, and a greeting sends every one of them to the page.

Not chosen: a central store for packs and chests. A transaction holds within one space, so every craft, trade and
feeding would need two-step orders, and the number of entries would stay.

## Stage 1: the greeting (built)

A page that connects with `packs=1` gets the like things outside its room as one view with the other ids in `more`
(`shared/packs.ts`, `pack_objs` in `rust/mmo-web`), and takes them apart on arrival. Nothing in the space changes and a
page that does not ask gets what it got before. Later `obj` frames stay single.

## Stage 2: stacks in chests

**Entry.** A new type `Stack`: `{ location, proto, key, count, thing }`. `thing` is the fields of the `Item` without
`itemId`; `key` is a hash of `thing` and the type chain. `Stack` is not an `Item`: code that does not know stacks sees
fewer things, never twice the same.

**What stacks.** Things that are equal in every field but `itemId`. Single stay: things with their own state (`wear`,
`turns`, `turnsAtMs`, `kept`, `listing`), animals and guard animals, and holders of other things (a boat's hatch, a
bill of exchange).

**Making stacks.** A sweep in the world worker gathers the things of a chest, a bounded number per tick, each round in
one transaction. Depositing stays as it is (it writes `Item`s). The same sweep converts what is there today, so there is
no one-off migration.

**Using them.** One helper takes `n` things out of a stack as ordinary `Item`s with fresh ids, in the caller's
transaction. Whoever needs particular things calls it first, so most rules stay as they are. To go through:

- chest commands (`truhe`, `verstaue`, `entnimm`, the chest's capacity) in `commands/build.ts`
- the end of a building: demolition, ruin, estate; the store of a warehouse (`holdsGoods` in `townhall.ts`)
- the sweeps that read a chest: keeping fresh, feeding, shutting in (`build.ts`, `wild.ts`, `animals.ts`)
- courier and cart orders that load from or unload into a chest
- the load of a chest (`pack.ts`), and the views of a chest in both web processes
- settler NPCs where they read a chest's content
- region migration and the moving scripts (`handover`, `migrate-*`)

Both engines (TypeScript and `rust/mmo-engine`) change together and are held against each other by the walks.

**Rollback.** An admin script turns every stack back into `Item`s. It is written and tested before the sweep is turned
on. The sweep is switched by a setting, off by default.

**Acceptance.** The same commands give the same answers with and without stacks; the number of things per kind and
location is the same before and after a sweep, after an interrupted sweep and after the rollback; a backup is taken
before the sweep is turned on in production.

## Stage 3: stacks in packs

The same entry with a figure as `location`. It shortens the crossing to another region, and it touches every rule that
reads or changes a pack (crafting, trading, gifts, building, feeding, fishing). Decide after stage 2 has run.
