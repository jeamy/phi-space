// What the trade panel makes of the boards' lists (client/trade/market.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { stalls, tabsOf, waiting } from "../client/trade/market.ts";
import type { TradeView } from "../shared/frames.ts";

const l = (nr: number, itemName: string, price: number, sellerName: string, count = 1, mine = false) => ({ nr, itemName, count, price, sellerName, mine });
const empty: TradeView = { offersIn: [], offersOut: [], orders: null, myOrder: null, listings: null, wanted: null, care: [], myWanted: [], wantedDone: [], feast: null, stock: null, seedRestUntilWorldMs: null, workRestUntilWorldMs: null };

test("the same offer of a seller stands there once, by name, the cheapest piece first; one's own are not for sale to oneself", () => {
	const board = [l(1, "Rübe", 1, "Gesa"), l(2, "Rübe", 6, "jeamy", 6, true), l(3, "Kohl", 2, "Keno"), l(4, "Kohl", 2, "Keno"), l(5, "Strandnelke", 3, "Keno"), l(6, "Strandnelke", 3, "Gerda"), l(7, "Kohl", 3, "Gerda", 3)];
	assert.deepEqual(stalls(board).map((s) => [s.itemName, s.sellerName, s.count, s.times]), [["Kohl", "Gerda", 3, 1], ["Kohl", "Keno", 1, 2], ["Rübe", "Gesa", 1, 1], ["Strandnelke", "Keno", 1, 1], ["Strandnelke", "Gerda", 1, 1]]);
	assert.deepEqual(stalls(board, " KOH ").map((s) => s.itemName), ["Kohl", "Kohl"]);
	assert.deepEqual(stalls(board, "gibtsnicht"), []);
});

test("only the parts there is something in are shown, and the tabs count what waits for an answer", () => {
	assert.deepEqual(tabsOf(empty, false), []);
	assert.deepEqual(tabsOf(empty, true), ["tausch"]);
	assert.deepEqual(tabsOf({ ...empty, listings: [], orders: [] }, true), ["kaufen", "verkaufen", "auftraege", "tausch"]);
	const wanted = [{ nr: 1, protoName: "Kohl", count: 2, price: 5, buyerName: "Ines", mine: false, replies: [], traded: true, until: null }, { nr: 2, protoName: "Kohl", count: 1, price: 5, buyerName: "ich", mine: true, replies: [], traded: true, until: null }];
	assert.equal(waiting("verkaufen", { ...empty, wanted }, () => 2), 1, "one's own notice is none to deliver");
	assert.equal(waiting("verkaufen", { ...empty, wanted }, () => 1), 0);
	assert.equal(waiting("tausch", { ...empty, offersIn: [{ offerId: "o", fromName: "Gesa", giveNames: ["Münze"], want: [] }] }, () => 0), 1);
});
