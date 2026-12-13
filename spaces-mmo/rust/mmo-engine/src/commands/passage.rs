//! The large ship (`server/engine/commands/passage.ts`), so far what a figure aboard is refused and the tick that lands
//! the figures whose time has come by an intent, `board` and `ausschiffen`.
use phi_json::{obj, Json};

use crate::clock::world_now_of;
use super::default::{crossing, place_in, relocate};
use crate::context::{msg, room_of, Ctx, MsgOpts};
use crate::js;
use crate::liner::{liner_of, next_stop, Timetable};
use crate::occupancy::release_spot;
use crate::travel::count_trip;
use crate::j;
use crate::source::{hex, random_bytes, time_now};
use crate::space::{fields, not_understood, refuse, tmpl, Error, Result, Space, FOREVER, NO_WAIT};
use crate::context::inventory;
use crate::source::random_int;
use super::build::{give_back, rested, tire};
use super::trade::consume;

/// What an aboard figure may do: look around, talk, read, eat, fish over the rail, sleep in a bunk
/// (docs/schiff-plan-2026-12-07.en.md step 1).
const ABOARD: [&str; 20] = ["look", "inventory", "who", "time", "reputation", "help", "fahrplan", "ausschiffen", "say", "emote", "epoche", "wetter", "iss", "wirf", "schlafe", "schrubbe", "spleiße", "ausguck", "kombüse", "tafel"];
/// `mayAboard`.
pub fn may_aboard(key: &str) -> bool { ABOARD.contains(&key) }
/// `doneTo`: whom what the actor does is told to: the room, or aboard the actor alone (it stands hidden in the bay it
/// boarded in).
pub fn done_to(c: &Ctx) -> String { if j::truthy(j::at(&c.actor, "aboard")) { c.char_id().to_owned() } else { "*".to_owned() } }

fn mins(ms: f64) -> f64 { 1f64.max((ms / 60_000.0).ceil()) }

/// `aboardText`.
pub async fn aboard_text(c: &Ctx) -> Result<String> {
	let a = j::at(&c.actor, "aboard");
	let now = crate::clock::world_now_of(&c.space, c.txn()).await?;
	Ok(format!("Du bist an Bord und fährst nach {}, Ankunft in etwa {} Weltminuten.", crate::fire::key_text(j::at(a, "island")), phi_json::number_text(mins(j::n(a, "arriveWorldMs") - now))))
}

/// `board`: goes aboard; the figure is hidden from the room and walks no more until the ship has reached `to`.
pub async fn board(c: &mut Ctx, to: &str, island: &str, spot: &Json, arrive: f64, from: Option<&str>, crew: Option<f64>) -> Result<()> {
	count_trip(c, "ship").await?;
	let now = world_now_of(&c.space, c.txn()).await?;
	msg(c, "*", "info", &format!("$you() $conj(gehst|geht) an Bord, nach {island}."), MsgOpts { templ: true, ..Default::default() }).await?;
	let Some(e) = c.space.take(&tmpl("Character", obj! { "charId" => c.char_id() }), 5_000.0, c.txn()).await? else { return refuse("Deine Figur ist gerade nicht greifbar; bitte noch einmal.") };
	let mut ch = fields(&e).clone();
	let mut aboard = obj! { "to" => to, "island" => island, "spot" => spot.clone(), "arriveWorldMs" => arrive };
	if let Some(f) = from { j::set(&mut aboard, "from", Json::from(f)); }
	if let Some(n) = crew { j::set(&mut aboard, "crew", obj! { "owed" => n }); }
	j::set(&mut ch, "aboard", aboard);
	if let Some(s) = &c.step { j::set(&mut ch, "ack", s.clone()); }
	c.space.write(&tmpl("Character", ch), c.txn(), FOREVER).await?;
	let me = c.char_id().to_owned();
	release_spot(&c.space, &c.txn, &me).await?;
	c.space.write(&tmpl("Passage", obj! { "charId" => me.as_str(), "to" => to, "arriveWorldMs" => arrive }), c.txn(), FOREVER).await?;
	msg(c, &me, "info", &format!("Das Schiff legt ab. Du fährst nach {island}, Ankunft in etwa {} Weltminuten.", phi_json::number_text(mins(arrive - now))), MsgOpts::default()).await?;
	if let Some(n) = crew { msg(c, &me, "info", &format!("Du hast angeheuert: {} an Bord (schrubbe, spleiße, ausguck), dann kostet die Fahrt nichts.", tasks(n)), MsgOpts::default()).await?; }
	Ok(())
}

fn tasks(n: f64) -> String { if n == 1.0 { "eine Aufgabe".to_owned() } else { format!("{} Aufgaben", phi_json::number_text(n)) } }
fn coins(n: f64) -> String { format!("{} {}", phi_json::number_text(n), if n == 1.0 { "Münze" } else { "Münzen" }) }

/// `shipDebt`: what the figure owes the shipping line (ShipDebt), 0 without a debt.
pub async fn ship_debt(c: &Ctx) -> Result<f64> {
	Ok(c.space.peek(&tmpl("ShipDebt", obj! { "charId" => c.char_id() }), None).await?.map_or(0.0, |e| j::n(fields(&e), "coins")))
}

/// Runs a command of the module.
pub async fn run(c: &mut Ctx, key: &str, arg: &str) -> Result<()> {
	match key {
		"ausschiffen" => ausschiffen(c, arg).await,
		"schrubbe" => schrubbe(c).await,
		"spleiße" => spleisse(c).await,
		"ausguck" => ausguck(c).await,
		"kombüse" => kombuese(c, arg).await,
		"tafel" => tafel(c, arg).await,
		k => Err(Error::Other(format!("unported: passage/{k}"))),
	}
}

/// `toNextStop`: a passenger leaves at the next stop on the way instead; its destination becomes that stop.
async fn to_next_stop(c: &mut Ctx, a: &Json, now: f64) -> Result<Json> {
	let Some(t) = liner_of(c.w()) else { return refuse("In dieser Welt gibt es keinen Fahrplan.") };
	let Some((_, stop, in_ms)) = next_stop(&t, now, j::so(a, "from"), j::s(a, "to")) else {
		return refuse(format!("Der nächste Halt ist schon dein Ziel: {}, in etwa {} Weltminuten.", crate::fire::key_text(j::at(a, "island")), phi_json::number_text(mins(j::n(a, "arriveWorldMs") - now))));
	};
	let bay = j::by(j::ao(c.w(), "allRooms").unwrap_or(j::a(c.w(), "rooms")), "roomId", &stop.room).cloned();
	let mut to = a.clone();
	j::set(&mut to, "to", Json::from(stop.room.as_str()));
	j::set(&mut to, "island", Json::from(stop.island.as_str()));
	let spot = bay.as_ref().and_then(|b| j::opt(b, "spawn")).filter(|s| !s.is_null()).cloned().unwrap_or_else(|| j::at(a, "spot").clone());
	j::set(&mut to, "spot", spot);
	j::set(&mut to, "arriveWorldMs", Json::from(now + in_ms));
	if in_ms > 0.0 {
		let Some(e) = c.space.take(&tmpl("Character", obj! { "charId" => c.char_id() }), 5_000.0, c.txn()).await? else { return refuse("Deine Figur ist gerade nicht greifbar; bitte noch einmal.") };
		let mut ch = fields(&e).clone();
		j::set(&mut ch, "aboard", to.clone());
		c.space.write(&tmpl("Character", ch), c.txn(), FOREVER).await?;
		let me = c.char_id().to_owned();
		c.space.take_if_exists(&tmpl("Passage", obj! { "charId" => me.as_str() }), NO_WAIT, c.txn()).await?;
		c.space.write(&tmpl("Passage", obj! { "charId" => me.as_str(), "to" => j::at(&to, "to").clone(), "arriveWorldMs" => j::at(&to, "arriveWorldMs").clone() }), c.txn(), FOREVER).await?;
		msg(c, &me, "info", &format!("Du steigst beim nächsten Halt aus: {}, in etwa {} Weltminuten.", stop.island, phi_json::number_text(mins(in_ms))), MsgOpts::default()).await?;
	}
	Ok(to)
}

async fn ausschiffen(c: &mut Ctx, arg: &str) -> Result<()> {
	let mut a = j::at(&c.actor, "aboard").clone();
	if !j::truthy(&a) { return refuse("Du bist nicht an Bord eines Schiffs."); }
	let now = world_now_of(&c.space, c.txn()).await?;
	// the next stop on the way: the destination moves there; lying there now, the figure lands at once
	if js::re(r"^(n(ä|ae|a)chste[rnm]?|next|halt|hier)\b", "i").test(js::trim(arg)) { a = to_next_stop(c, &a, now).await?; if now < j::n(&a, "arriveWorldMs") { return Ok(()); } }
	if now < j::n(&a, "arriveWorldMs") { return refuse(aboard_text(c).await?); }
	// asleep in a bunk: the landing wakes it (sleep.rs); the rested works go along to another region (handover.rs FIGURE_STATES)
	{
		let txn = c.txn.clone();
		let me = c.char_id().to_owned();
		if let Some(w) = super::sleep::wake(&c.space, &txn, &me).await? { msg(c, &me, "info", &super::sleep::woke_text(&w), MsgOpts::default()).await?; }
	}
	// an order of the board for this island goes to its harbour master (step 3b), so its pay may meet the fare below
	let mine = j::at(&c.actor, "shipOrder").clone();
	if j::truthy(&mine) && j::at(&mine, "island") == j::at(&a, "island") { deliver(c, &mine, false).await?; }
	// a crew member with tasks owed pays the fare after all, or owes it (step 3)
	if j::truthy(j::at(&a, "crew")) && j::n(j::at(&a, "crew"), "owed") > 0.0 { unworked(c).await?; }
	// the figure is free again: no longer aboard, the passage entry gone, then to the bay
	let Some(e) = c.space.take(&tmpl("Character", obj! { "charId" => c.char_id() }), 5_000.0, c.txn()).await? else { return refuse("Deine Figur ist gerade nicht greifbar; bitte noch einmal.") };
	c.space.write(&tmpl("Character", j::without(fields(&e), "aboard")), c.txn(), FOREVER).await?;
	let me = c.char_id().to_owned();
	c.space.take_if_exists(&tmpl("Passage", obj! { "charId" => me.as_str() }), NO_WAIT, c.txn()).await?;
	let to = j::s(&a, "to").to_owned();
	if let Some(to_region) = crossing(c.w(), &to)? {
		crate::commands::default::drop_offers(c).await?;
		let from = j::s(c.w(), "region").to_owned();
		return crate::handover::hand_off(c, &from, &to_region, &to, j::at(&a, "spot"), 0.0).await;
	}
	let dest = room_of(c, Some(&to)).await?;
	let spot = j::at(&a, "spot");
	let cell = place_in(c, &dest, (j::n(spot, "x"), j::n(spot, "y")), false, &[]).await?;
	let dest_id = j::s(&dest, "roomId").to_owned();
	relocate(c, &dest_id, cell, false, None).await?;
	msg(c, "*", "info", &format!("$you() $conj(kommst|kommt) in {} an.", crate::fire::key_text(j::at(&a, "island"))), MsgOpts { templ: true, room: Some(dest_id), ..Default::default() }).await
}

/// `passageTick` : the landings whose time has come, as intents of the figures. How many were sent.
pub async fn passage_tick(space: &Space, _lease_ms: f64) -> Result<f64> {
	let passages = space.read_all(&obj! { "type" => "Passage" }, None).await?;
	if passages.is_empty() { return Ok(0.0); }
	let now = world_now_of(space, None).await?;
	let mut sent = 0.0;
	for e in &passages {
		let p = fields(e);
		if j::n(p, "arriveWorldMs") > now || space.count(&tmpl("Intent", obj! { "charId" => j::at(p, "charId").clone() }), None).await? != 0.0 { continue; }
		space.write(&tmpl("Intent", obj! { "intentId" => hex(&random_bytes(8)), "charId" => j::at(p, "charId").clone(), "line" => "ausschiffen", "at" => time_now() }), None, 30_000.0).await?;
		sent += 1.0;
	}
	Ok(sent)
}

/// `unworked`: a crew member lands with tasks owed: the shipping line takes the fare from its bag, or writes what it owes.
async fn unworked(c: &mut Ctx) -> Result<()> {
	let fare = j::no(j::at(c.w(), "liner"), "fare").unwrap_or(0.0);
	if fare == 0.0 { return Ok(()); }
	let currency = j::at(c.w(), "currency").clone();
	let me = c.char_id().to_owned();
	let purse: Vec<Json> = inventory(c).await?.into_iter().filter(|i| *j::at(fields(i), "proto") == currency).collect();
	if purse.len() as f64 >= fare {
		for m in purse.iter().take(fare as usize) { consume(c, fields(m), &me).await?; }
		return msg(c, &me, "info", &format!("Für die Heuer hast du an Bord nicht gearbeitet: Die Reederei nimmt dir die {} Münzen für die Fahrt ab.", phi_json::number_text(fare)), MsgOpts::default()).await;
	}
	let held = c.space.take_if_exists(&tmpl("ShipDebt", obj! { "charId" => me.as_str() }), NO_WAIT, c.txn()).await?;
	let owed = held.as_ref().map_or(0.0, |h| j::n(fields(h), "coins")) + fare;
	c.space.write(&tmpl("ShipDebt", obj! { "charId" => me.as_str(), "coins" => owed }), c.txn(), FOREVER).await?;
	msg(c, &me, "info", &format!("Für die Heuer hast du an Bord nicht gearbeitet und kannst die Fahrt nicht zahlen: Du schuldest der Reederei {} Münzen. „einschiffen“ zahlt sie beim nächsten Mal mit, anheuern darfst du bis dahin nicht.", phi_json::number_text(owed)), MsgOpts::default()).await
}

fn aboard_only(c: &Ctx) -> Result<()> { if j::truthy(j::at(&c.actor, "aboard")) { Ok(()) } else { refuse("Das geht nur an Bord des großen Schiffs.") } }

/// `didTask`: a task aboard is done: a deed for the reputation, and a crew member owes one task less.
async fn did_task(c: &mut Ctx) -> Result<()> {
	crate::deeds::credit_deed(c, "schiff").await?;
	let a = j::at(&c.actor, "aboard").clone();
	let owed = j::no(j::at(&a, "crew"), "owed").unwrap_or(0.0);
	if !j::truthy(j::at(&a, "crew")) || owed <= 0.0 { return Ok(()); }
	let Some(e) = c.space.take(&tmpl("Character", obj! { "charId" => c.char_id() }), 5_000.0, c.txn()).await? else { return refuse("Deine Figur ist gerade nicht greifbar; bitte noch einmal.") };
	let mut ch = fields(&e).clone();
	let mut aboard = j::at(&ch, "aboard").clone();
	j::set(&mut aboard, "crew", obj! { "owed" => owed - 1.0 });
	j::set(&mut ch, "aboard", aboard);
	c.space.write(&tmpl("Character", ch), c.txn(), FOREVER).await?;
	let me = c.char_id().to_owned();
	let text = if owed - 1.0 > 0.0 { format!("Für die Heuer noch {}.", tasks(owed - 1.0)) } else { "Deine Heuer ist abgearbeitet: Die Fahrt kostet dich nichts.".to_owned() };
	msg(c, &me, "info", &text, MsgOpts::default()).await
}

fn name_of(w: &Json, key: &str) -> String { j::by(j::a(w, "prototypes"), "key", key).map_or_else(|| key.to_owned(), |p| crate::fire::key_text(j::at(p, "name"))) }

async fn schrubbe(c: &mut Ctx) -> Result<()> {
	aboard_only(c)?;
	let (now, rest) = rested(c).await?;
	tire(c, now, rest.as_ref()).await?;
	let me = c.char_id().to_owned();
	msg(c, &me, "info", "Du schrubbst das Deck, bis die Planken glänzen.", MsgOpts::default()).await?;
	did_task(c).await
}

async fn spleisse(c: &mut Ctx) -> Result<()> {
	aboard_only(c)?;
	let rope = j::opt(j::at(c.w(), "liner"), "crew").map(|cr| j::s(cr, "rope").to_owned()).filter(|r| !r.is_empty());
	let it = match &rope { Some(r) => inventory(c).await?.into_iter().find(|i| j::s(fields(i), "proto") == r), None => None };
	let Some(it) = it else { return refuse(format!("Zum Spleißen brauchst du {}.", rope.as_deref().map_or_else(|| "ein Seil".to_owned(), |r| j::by(j::a(c.w(), "prototypes"), "key", r).map_or_else(|| "ein Seil".to_owned(), |p| crate::fire::key_text(j::at(p, "name")))))) };
	let (now, rest) = rested(c).await?;
	let me = c.char_id().to_owned();
	let f = fields(&it).clone();
	consume(c, &f, &me).await?;
	tire(c, now, rest.as_ref()).await?;
	msg(c, &me, "info", &format!("Du spleißt {} in die Takelage.", crate::fire::key_text(j::at(&f, "name"))), MsgOpts::default()).await?;
	did_task(c).await
}

async fn ausguck(c: &mut Ctx) -> Result<()> {
	aboard_only(c)?;
	let draws = j::ao(j::at(c.w(), "liner"), "lookout").map(|x| x.to_vec()).unwrap_or_default();
	let (now, rest) = rested(c).await?;
	let total = draws.iter().fold(0.0, |n, x| n + j::n(x, "weight"));
	let mut r = random_int(0.0, total.max(1.0));
	let got = draws.iter().find(|x| { r -= j::n(x, "weight"); r < 0.0 }).and_then(|x| x.get("proto")).and_then(Json::as_str).map(str::to_owned);
	if let Some(p) = &got { give_back(c, &[(p.clone(), 1.0)]).await?; }
	tire(c, now, rest.as_ref()).await?;
	let me = c.char_id().to_owned();
	let text = match &got { Some(p) => format!("Vom Ausguck siehst du {} treiben; der Bootsmann fischt es für dich heraus.", name_of(c.w(), p)), None => "Vom Ausguck siehst du nur Wasser, Wind und Möwen.".to_owned() };
	msg(c, &me, "info", &text, MsgOpts::default()).await?;
	did_task(c).await
}

/// Pays `price` coins from the bag, or refuses.
async fn pay(c: &mut Ctx, price: f64) -> Result<()> {
	let currency = j::at(c.w(), "currency").clone();
	let me = c.char_id().to_owned();
	let purse: Vec<Json> = inventory(c).await?.into_iter().filter(|i| *j::at(fields(i), "proto") == currency).collect();
	if (purse.len() as f64) < price { return refuse(format!("Das kostet {}.", coins(price))); }
	for m in purse.iter().take(price as usize) { consume(c, fields(m), &me).await?; }
	Ok(())
}

async fn kombuese(c: &mut Ctx, arg: &str) -> Result<()> {
	aboard_only(c)?;
	let Some(g) = j::opt(j::at(c.w(), "liner"), "galley").filter(|g| j::truthy(g)).cloned() else { return refuse("Dieses Schiff hat keine Kombüse.") };
	let sells = j::a(&g, "sells").to_vec();
	let cook = j::at(&g, "cook").clone();
	let w = c.w().clone();
	let me = c.char_id().to_owned();
	let word = js::lower(js::trim(arg));
	if word.is_empty() {
		let list = sells.iter().map(|s| format!("{} ({})", name_of(&w, j::s(s, "proto")), coins(j::n(s, "price")))).collect::<Vec<_>>().join(", ");
		let first = js::lower(&name_of(&w, sells.first().map_or("", |s| j::s(s, "proto"))));
		return msg(c, &me, "info", &format!("Der Smutje hat: {list}. „kombüse {first}“ kauft, „kombüse koche“ macht aus {} {} für {}.", name_of(&w, j::s(&cook, "from")), name_of(&w, j::s(&cook, "to")), coins(j::n(&cook, "price"))), MsgOpts::default()).await;
	}
	if js::re(r"^(koche|kochen|cook)\b", "").test(&word) {
		let from = j::s(&cook, "from").to_owned();
		let Some(it) = inventory(c).await?.into_iter().find(|i| j::s(fields(i), "proto") == from) else { return refuse(format!("Zum Kochen brauchst du {}.", name_of(&w, &from))) };
		pay(c, j::n(&cook, "price")).await?;
		let f = fields(&it).clone();
		consume(c, &f, &me).await?;
		give_back(c, &[(j::s(&cook, "to").to_owned(), 1.0)]).await?;
		return msg(c, &me, "info", &format!("Der Smutje kocht dir aus {} {}.", crate::fire::key_text(j::at(&f, "name")), name_of(&w, j::s(&cook, "to"))), MsgOpts::default()).await;
	}
	let sell = sells.iter().find(|s| {
		let p = j::by(j::a(&w, "prototypes"), "key", j::s(s, "proto"));
		let mut names = vec![j::s(s, "proto").to_owned(), p.map_or_else(String::new, |p| crate::fire::key_text(j::at(p, "name")))];
		if let Some(p) = p { names.extend(j::a(p, "aliases").iter().filter_map(Json::as_str).map(str::to_owned)); }
		names.iter().any(|n| js::lower(n) == word)
	}).cloned();
	let Some(sell) = sell else { return not_understood(format!("Der Smutje hat: {}.", sells.iter().map(|s| name_of(&w, j::s(s, "proto"))).collect::<Vec<_>>().join(", "))) };
	pay(c, j::n(&sell, "price")).await?;
	give_back(c, &[(j::s(&sell, "proto").to_owned(), 1.0)]).await?;
	msg(c, &me, "info", &format!("Du kaufst beim Smutje {} für {}.", name_of(&w, j::s(&sell, "proto")), coins(j::n(&sell, "price"))), MsgOpts::default()).await
}

fn order_text(w: &Json, o: &Json) -> String { format!("{} × {} nach {} für {}", phi_json::number_text(j::n(o, "count")), name_of(w, j::s(o, "proto")), crate::fire::key_text(j::at(o, "island")), coins(j::n(o, "pay"))) }

/// `boardAt`: the board of the loop the ship sails at `now`: `orders` orders, the wants and the islands of the loop each
/// taken in turn.
pub fn board_at(w: &Json, t: &Timetable, now: f64) -> Vec<Json> {
	let b = j::at(j::at(w, "liner"), "board");
	let wants = j::ao(b, "wants").unwrap_or(&[]);
	if wants.is_empty() || t.stops.is_empty() { return Vec::new(); }
	let orders = j::n(b, "orders");
	let base = (now / t.cycle_ms).floor() * orders;
	let n = (orders.max(0.0) as usize).min(t.stops.len());
	(0..n).map(|i| {
		let k = base + i as f64;
		let want = &wants[(k % wants.len() as f64) as usize];
		obj! { "island" => t.stops[(k % t.stops.len() as f64) as usize].island.as_str(), "proto" => j::at(want, "proto").clone(), "name" => name_of(w, j::s(want, "proto")), "count" => j::at(want, "count").clone(), "pay" => j::at(want, "pay").clone() }
	}).collect()
}

/// `setOrder`: writes the figure's order (or takes it away).
async fn set_order(c: &mut Ctx, o: Option<&Json>) -> Result<()> {
	let Some(e) = c.space.take(&tmpl("Character", obj! { "charId" => c.char_id() }), 5_000.0, c.txn()).await? else { return refuse("Deine Figur ist gerade nicht greifbar; bitte noch einmal.") };
	let mut ch = j::without(fields(&e), "shipOrder");
	if let Some(o) = o { j::set(&mut ch, "shipOrder", o.clone()); }
	c.space.write(&tmpl("Character", ch), c.txn(), FOREVER).await?;
	Ok(())
}

/// `deliver`: the order goes to the harbour master of its island; without all its things it stays (`asked`: refused).
async fn deliver(c: &mut Ctx, o: &Json, asked: bool) -> Result<()> {
	let w = c.w().clone();
	let me = c.char_id().to_owned();
	let proto = j::s(o, "proto").to_owned();
	let count = j::n(o, "count");
	let have: Vec<Json> = inventory(c).await?.into_iter().filter(|i| j::s(fields(i), "proto") == proto).collect();
	if (have.len() as f64) < count {
		let text = format!("Für deinen Auftrag fehlen dir noch {} × {}; der Hafenmeister von {} wartet darauf.", phi_json::number_text(count - have.len() as f64), name_of(&w, &proto), crate::fire::key_text(j::at(o, "island")));
		if asked { return refuse(text); }
		return msg(c, &me, "info", &text, MsgOpts::default()).await;
	}
	for it in have.iter().take(count as usize) { consume(c, fields(it), &me).await?; }
	give_back(c, &[(j::s(&w, "currency").to_owned(), j::n(o, "pay"))]).await?;
	set_order(c, None).await?;
	crate::deeds::credit_deed(c, "schiff").await?;
	msg(c, &me, "info", &format!("Der Hafenmeister von {} nimmt {} × {} ab und zahlt dir {}.", crate::fire::key_text(j::at(o, "island")), phi_json::number_text(count), name_of(&w, &proto), coins(j::n(o, "pay"))), MsgOpts::default()).await
}

async fn tafel(c: &mut Ctx, arg: &str) -> Result<()> {
	let word = js::lower(js::trim(arg));
	let mine = j::opt(&c.actor, "shipOrder").filter(|o| j::truthy(o)).cloned();
	let t = liner_of(c.w());
	let w = c.w().clone();
	let me = c.char_id().to_owned();
	if js::re(r"^(ab|weg|zurück|zurueck|lass|drop)(\s|$)", "").test(&word) {
		let Some(mine) = mine else { return refuse("Du hast keinen Auftrag von der Tafel.") };
		set_order(c, None).await?;
		return msg(c, &me, "info", &format!("Du gibst den Auftrag zurück: {}.", order_text(&w, &mine)), MsgOpts::default()).await;
	}
	if !j::truthy(j::at(&c.actor, "aboard")) {
		// on land: in the bay of its island the order is delivered; elsewhere the figure is told what it carries
		let bay = t.as_ref().and_then(|t| t.stops.iter().find(|s| s.room == c.room()).map(|s| s.island.clone()));
		if let Some(mine) = &mine {
			if bay.as_deref() == Some(j::s(mine, "island")) { return deliver(c, mine, true).await; }
			return msg(c, &me, "info", &format!("Dein Auftrag: {}. Du lieferst bei der Landung auf {} ab oder mit „tafel“ in der Bucht dort.", order_text(&w, mine), crate::fire::key_text(j::at(mine, "island"))), MsgOpts::default()).await;
		}
		return refuse("Die Tafel mit den Aufträgen hängt an Bord des großen Schiffs.");
	}
	let (Some(t), true) = (t, j::truthy(j::at(j::at(&w, "liner"), "board"))) else { return refuse("Auf diesem Schiff hängt keine Tafel.") };
	let now = world_now_of(&c.space, c.txn()).await?;
	let board = board_at(&w, &t, now);
	let list = board.iter().enumerate().map(|(i, o)| format!("{}. {} sucht {} × {} für {}", i + 1, crate::fire::key_text(j::at(o, "island")), phi_json::number_text(j::n(o, "count")), name_of(&w, j::s(o, "proto")), coins(j::n(o, "pay")))).collect::<Vec<_>>().join("; ");
	if word.is_empty() {
		let tail = match &mine { Some(m) => format!(" Dein Auftrag: {} („tafel ab“ gibt ihn zurück).", order_text(&w, m)), None => " „tafel 1“ nimmt einen an.".to_owned() };
		return msg(c, &me, "info", &format!("An der Tafel hängen die Aufträge der Hafenmeister: {list}.{tail}"), MsgOpts::default()).await;
	}
	let n = if !word.is_empty() && word.bytes().all(|b| b.is_ascii_digit()) { word.parse::<usize>().ok() } else { None };
	let Some(o) = n.and_then(|n| n.checked_sub(1)).and_then(|i| board.get(i)).cloned() else { return not_understood(format!("An der Tafel hängen: {list}.")) };
	if let Some(m) = &mine { return refuse(format!("Du hast schon einen Auftrag: {}. „tafel ab“ gibt ihn zurück.", order_text(&w, m))); }
	set_order(c, Some(&o)).await?;
	msg(c, &me, "info", &format!("Du nimmst den Auftrag: {}. Du lieferst bei der Landung auf {} ab oder mit „tafel“ in der Bucht dort.", order_text(&w, &o), crate::fire::key_text(j::at(&o, "island"))), MsgOpts::default()).await
}
