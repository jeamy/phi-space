//! Large orders and the village's stock (`server/engine/commands/village.ts`): `bestellung` fills the order of a market board
//! together, `vorrat` gives food to the island's stock; a full one brings a festival and more light at the island's fires.
use phi_json::{obj, Json};

use super::build::{amount, days, human, plural};
use super::depot::sellable;
use super::epoch::{epoch_of, island_of};
use super::trade::consume;
use crate::clock::{decay_now_of, patience_of, world_now_of};
use crate::context::{inventory, items_named, msg, Ctx, MsgOpts};
use crate::deeds::credit_for;
use crate::fire::key_text;
use crate::j;
use crate::js;
use crate::prototypes::{resolve_prototype, spawn, At};
use crate::source::{hex, random_bytes, random_int, time_now};
use crate::space::{fields, not_understood, refuse, tmpl, Error, Result, Space, FOREVER, NO_WAIT};
use crate::tradeship::base_price;

fn txt(v: &Json) -> String { key_text(v) }
fn nt(n: f64) -> String { phi_json::number_text(n) }
fn coins_word(n: f64) -> String { plural(n, "Münze", "Münzen") }
fn name_of(w: &Json, proto: &str) -> String { j::by(j::a(w, "prototypes"), "key", proto).map_or_else(|| proto.to_owned(), |p| txt(j::at(p, "name"))) }
fn info() -> MsgOpts { MsgOpts::default() }
fn templ() -> MsgOpts { MsgOpts { templ: true, ..Default::default() } }
fn village_of(c: &Ctx) -> Result<Json> { match j::opt(c.w(), "village") { Some(d) => Ok(d.clone()), None => refuse("In dieser Welt gibt es das nicht.") } }
fn member(c: &Ctx) -> Result<String> {
	let Some(a) = c.account.as_ref().filter(|a| !j::b(a, "guest")) else { return refuse("Gäste können nicht tauschen oder handeln; registriere dich dafür.") };
	if !human(c) { return refuse("Das machen die Menschen des Dorfs."); }
	Ok(j::s(a, "accountId").to_owned())
}
fn at_market(c: &Ctx) -> bool { j::strs(j::a(j::at(c.w(), "market"), "rooms")).contains(&c.room()) }
fn give_to(by: &[Json], account_id: &str, name: &Json, n: f64) -> Vec<Json> {
	let mut out = by.to_vec();
	match out.iter_mut().find(|g| j::s(g, "accountId") == account_id) {
		Some(g) => { let sum = j::n(g, "n") + n; j::set(g, "name", name.clone()); j::set(g, "n", sum); }
		None => out.push(obj! { "accountId" => account_id, "name" => name.clone(), "n" => n }),
	}
	out
}
/// `byWorth`: who gave, the most first.
pub fn by_worth(by: &[Json]) -> Vec<Json> {
	let mut l = by.to_vec();
	l.sort_by(|a, b| j::n(b, "n").total_cmp(&j::n(a, "n")).then_with(|| js::locale_compare(j::s(a, "name"), j::s(b, "name"))));
	l
}
/// So many filled rounds of a stock are kept with their givers, and so many givers of each.
const PAST_ROUNDS: usize = 5;
const PAST_GIVERS: usize = 30;
/// `noted`: a gift to the stock, what it was noted with its worth.
fn noted(by: &[Json], account_id: &str, name: &Json, worth: f64, proto: &str, n: f64) -> Vec<Json> {
	let mut out = give_to(by, account_id, name, worth);
	if let Some(g) = out.iter_mut().find(|g| j::s(g, "accountId") == account_id) {
		if j::opt(g, "gave").is_none() && j::n(g, "n") > worth { j::set(g, "more", true); }
		let mut gave = j::opt(g, "gave").cloned().unwrap_or_else(|| obj! {});
		let sum = j::no(&gave, proto).unwrap_or(0.0) + n;
		j::set(&mut gave, proto, sum);
		j::set(g, "gave", gave);
	}
	out
}
fn thanks(by: &[Json]) -> String {
	by_worth(by).iter().take(5).map(|g| txt(j::at(g, "name"))).collect::<Vec<_>>().join(", ")
}
async fn tell_island(space: &Space, txn: &str, w: &Json, island: &str, room: &str, text: &str, lease_ms: f64) -> Result<()> {
	for r in j::a(w, "rooms") {
		if j::s(r, "roomId") != room && (island.is_empty() || j::s(r, "island") != island) { continue; }
		space.write(&tmpl("Msg", obj! { "room" => j::at(r, "roomId").clone(), "to" => "*", "kind" => "world", "text" => text, "from" => "", "at" => time_now() }), Some(txn), lease_ms).await?;
	}
	Ok(())
}
fn words(arg: &str) -> Vec<String> { js::re(r"\s+", "").split(js::trim(arg)).into_iter().map(|p| p.unwrap_or("").to_owned()).collect() }

/// Runs a command of the module.
pub async fn run(c: &mut Ctx, key: &str, arg: &str) -> Result<()> {
	match key { "bestellung" => bestellung(c, arg).await, "vorrat" => vorrat(c, arg).await, k => Err(Error::Other(format!("unported: village/{k}"))) }
}

async fn bestellung(c: &mut Ctx, arg: &str) -> Result<()> {
	let d = village_of(c)?;
	let w = c.world.clone();
	if !at_market(c) { return refuse("Große Bestellungen hängen an den Märkten."); }
	let parts = words(arg);
	let word = parts.first().cloned().unwrap_or_default();
	let Some(e) = c.space.peek(&tmpl("Feast", obj! { "room" => c.room() }), c.txn()).await? else { return refuse("Gerade hängt hier keine große Bestellung; in ein, zwei Tagen kommt wieder eine.") };
	let me = c.char_id().to_owned();
	if word.is_empty() {
		let f = fields(&e);
		let left = j::n(f, "untilWorldMs") - decay_now_of(&c.space, c.txn()).await?;
		let by = j::a(f, "by");
		return msg(c, &me, "info", &format!("{} Es fehlen noch {} von {} {}; je Stück {}. Sie hängt noch {}. „bestellung liefere alle“ bringt, was du davon trägst.{}", txt(j::at(f, "text")), nt(j::n(f, "count") - j::n(f, "have")), nt(j::n(f, "count")), txt(j::at(f, "name")), coins_word(j::n(f, "pay")), days(left),
			if by.is_empty() { String::new() } else { format!(" Geholfen haben: {}.", thanks(by)) }), info()).await;
	}
	if !js::re(r"^(?:liefere|liefern|bringe|deliver)$", "i").test(&word) { return not_understood("So geht es: bestellung, bestellung liefere [n|alle]."); }
	let account_id = member(c)?;
	let Some(t) = c.space.take_if_exists(&tmpl("Feast", obj! { "feastId" => j::at(fields(&e), "feastId").clone() }), 5_000.0, c.txn()).await? else { return refuse("Gerade liefert jemand anderes; bitte noch einmal.") };
	let f = fields(&t).clone();
	let said = js::caps(&js::re(r"^(\d+|alles?|all)?", "i"), parts.get(1).map_or("", String::as_str)).and_then(|m| m[1].clone()).filter(|s| !s.is_empty());
	let proto = j::s(&f, "proto").to_owned();
	let mine: Vec<Json> = inventory(c).await?.iter().map(fields).filter(|x| j::s(x, "proto") == proto && sellable(&w, x)).cloned().collect();
	let name = txt(j::at(&f, "name"));
	if mine.is_empty() { return refuse(format!("{name} trägst du nicht bei dir.")); }
	let asked = match &said { None => 1.0, Some(s) if js::re(r"^\d+$", "").test(s) => js::to_number(s), Some(_) => mine.len() as f64 };
	if asked < 1.0 || asked > mine.len() as f64 { return refuse(format!("Davon trägst du nur {}.", mine.len())); }
	let (count, have, pay) = (j::n(&f, "count"), j::n(&f, "have"), j::n(&f, "pay"));
	let n = asked.min(count - have).min(j::n(&d, "maxPieces")).min(1f64.max((j::n(&d, "maxPay") / pay).floor()));
	for x in mine.iter().take(n as usize) { consume(c, x, &me).await?; }
	if let Some(coin) = resolve_prototype(&c.space, j::s(&w, "currency")).await? {
		for _ in 0..(n * pay) as usize { spawn(&c.space, c.txn(), &w, &coin, At { location: me.clone(), x: -1.0, y: -1.0, ..Default::default() }, &Json::Null).await?; }
	}
	let by = give_to(j::a(&f, "by"), &account_id, j::at(&c.actor, "name"), n);
	msg(c, "*", "info", &format!("$you() $conj(lieferst|liefert) {}× {name} für die Bestellung und $conj(bekommst|bekommt) {}.", nt(n), coins_word(n * pay)), templ()).await?;
	if have + n < count {
		let mut next = f.clone();
		j::set(&mut next, "have", have + n);
		j::set(&mut next, "by", Json::Array(by));
		c.space.write(&tmpl("Feast", next), c.txn(), FOREVER).await?;
		return msg(c, &me, "info", &format!("Es fehlen noch {}.{}", nt(count - have - n), if n < asked { " Liefere einfach weiter." } else { "" }), info()).await;
	}
	for g in &by { credit_for(&c.space, c.txn(), j::s(g, "accountId"), j::at(g, "name"), "fest", 5f64.max(20f64.min(js::round(20.0 * j::n(g, "n") / count)))).await?; }
	let room = j::s(&f, "room").to_owned();
	let rest = decay_now_of(&c.space, c.txn()).await? + j::n(&d, "restMs");
	c.space.write(&tmpl("FeastRest", obj! { "room" => room.as_str(), "untilWorldMs" => rest }), c.txn(), FOREVER).await?;
	tell_island(&c.space, &c.txn, &w, &island_of(&w, &room).unwrap_or_default(), &room, &format!("Die große Bestellung ist erfüllt: {}× {name}! {} Danke an {}.", nt(count), txt(j::at(&f, "done")), thanks(&by)), c.msg_lease_ms).await
}

/// `stockGoal`.
pub fn stock_goal(d: &Json, level: f64) -> f64 { j::n(d, "goal") * (level.min(j::n(d, "maxGoal") - 1.0) + 1.0) }
fn fresh_stock(island: &str) -> Json { obj! { "island" => island, "points" => 0.0, "level" => 0.0, "festUntilWorldMs" => 0.0, "by" => Json::Array(vec![]) } }
/// `villageLight`: light points the village's growth adds to each fire of its island.
pub async fn village_light(space: &Space, w: &Json, island: &str, txn: Option<&str>) -> Result<f64> {
	let Some(d) = j::opt(w, "village") else { return Ok(0.0) };
	Ok(space.peek(&tmpl("VillageStock", obj! { "island" => island }), txn).await?.map_or(0.0, |e| j::n(fields(&e), "level").min(j::n(d, "maxLight")) * j::n(d, "light")))
}
/// `celebrates`: whether the island of `room` celebrates its full stock.
pub async fn celebrates(space: &Space, w: &Json, room: &str, now: f64) -> Result<bool> {
	if j::opt(w, "village").is_none() { return Ok(false); }
	Ok(space.peek(&tmpl("VillageStock", obj! { "island" => island_of(w, room).unwrap_or_default() }), None).await?.is_some_and(|e| j::n(fields(&e), "festUntilWorldMs") > now))
}

async fn vorrat(c: &mut Ctx, arg: &str) -> Result<()> {
	let d = village_of(c)?;
	let w = c.world.clone();
	if !at_market(c) { return refuse("Der Dorfvorrat liegt an den Märkten."); }
	let island = island_of(&w, c.room()).unwrap_or_default();
	let takes = |p: &str| (j::strs(j::a(&d, "takes")).contains(&p) || j::b(j::at(j::at(&w, "food"), "foods"), p)) && base_price(&w, p) > 0.0;
	let parts = words(arg);
	let word = parts.first().cloned().unwrap_or_default();
	let now = world_now_of(&c.space, c.txn()).await?;
	let me = c.char_id().to_owned();
	if word.is_empty() {
		let v = c.space.peek(&tmpl("VillageStock", obj! { "island" => island.as_str() }), c.txn()).await?.map_or_else(|| fresh_stock(&island), |e| fields(&e).clone());
		let (points, level) = (j::n(&v, "points"), j::n(&v, "level"));
		let goal = stock_goal(&d, level);
		let mut lines = vec![format!("Der Dorfvorrat ({island}) ist zu {} % gefüllt ({} von {}).{}", nt((100.0 * points / goal).floor()), nt(points), nt(goal), if level != 0.0 { format!(" Er war schon {}× voll.", nt(level)) } else { String::new() })];
		if j::n(&v, "festUntilWorldMs") > now { lines.push("Das Dorf feiert: Nach der Arbeit ruhst du nur halb so lange.".into()); }
		lines.push("Ist er voll, feiert die ganze Insel, und an ihren Feuern ist Platz für mehr Bauten. „vorrat gib 5 brot“ spendet Lebensmittel.".into());
		if !j::a(&v, "by").is_empty() { lines.push(format!("Gegeben haben: {}.", by_worth(j::a(&v, "by")).iter().take(10).map(|g| format!("{} ({})", txt(j::at(g, "name")), nt(j::n(g, "n")))).collect::<Vec<_>>().join(", "))); }
		return msg(c, &me, "info", &lines.join("\n"), info()).await;
	}
	if !js::re(r"^(?:gib|geben|spende|spenden|give)$", "i").test(&word) { return not_understood("So geht es: vorrat, vorrat gib [n|alle] <ding>."); }
	let account_id = member(c)?;
	let (asked, name) = amount(&parts.get(1..).unwrap_or(&[]).join(" "));
	let inv = inventory(c).await?;
	let hit = if name.is_empty() { None } else {
		let food: Vec<Json> = inv.iter().filter(|e| takes(j::s(fields(e), "proto"))).cloned().collect();
		items_named(&w, &food, &name, None).into_iter().next().or_else(|| items_named(&w, &inv, &name, None).into_iter().next())
	};
	let Some(hit) = hit else { return not_understood(if name.is_empty() { "Was gibst du? Zum Beispiel: vorrat gib 5 brot".to_owned() } else { format!("Du trägst nichts, was „{}“ heißt.", js::slice16(&name, 0, Some(30))) }) };
	let proto = j::s(fields(&hit), "proto").to_owned();
	if !takes(&proto) { return refuse(format!("{} gehört nicht in den Dorfvorrat; gebraucht werden Lebensmittel.", name_of(&w, &proto))); }
	let mine: Vec<Json> = inv.iter().map(fields).filter(|x| j::s(x, "proto") == proto && sellable(&w, x)).cloned().collect();
	if mine.is_empty() || asked.unwrap_or(1.0) < 1.0 || asked.unwrap_or(0.0) > mine.len() as f64 { return refuse(format!("Davon trägst du nur {}.", mine.len())); }
	let n = asked.unwrap_or(mine.len() as f64).min(j::n(&d, "maxPieces"));
	let worth = n * base_price(&w, &proto);
	let t = c.space.take_if_exists(&tmpl("VillageStock", obj! { "island" => island.as_str() }), 5_000.0, c.txn()).await?;
	let v = t.as_ref().map_or_else(|| fresh_stock(&island), |e| fields(e).clone());
	for x in mine.iter().take(n as usize) { consume(c, x, &me).await?; }
	let before = j::a(&v, "by").iter().find(|g| j::s(g, "accountId") == account_id).map_or(0.0, |g| j::n(g, "n"));
	let by = noted(j::a(&v, "by"), &account_id, j::at(&c.actor, "name"), worth, &proto, n);
	let points = j::n(&v, "points") + worth;
	let level = j::n(&v, "level");
	let goal = stock_goal(&d, level);
	let credit = ((before + worth) / 10.0).floor() - (before / 10.0).floor();
	if credit != 0.0 { let who = j::at(&c.actor, "name").clone(); credit_for(&c.space, c.txn(), &account_id, &who, "vorrat", credit).await?; }
	msg(c, "*", "info", &format!("$you() $conj(gibst|gibt) {}× {} in den Dorfvorrat.", nt(n), name_of(&w, &proto)), templ()).await?;
	// a great gift fills more than one
	let (mut up, mut left) = (level, points);
	while left >= stock_goal(&d, up) { left -= stock_goal(&d, up); up += 1.0; }
	let full = up > level;
	let mut next = v.clone();
	if full {
		let fest = now + j::n(&d, "festMs") * patience_of(&c.space, c.txn()).await?;
		let mut past = j::a(&v, "past").to_vec();
		past.push(obj! { "level" => up, "at" => time_now(), "by" => Json::Array(by_worth(&by).into_iter().take(PAST_GIVERS).collect()) });
		let past = past.split_off(past.len().saturating_sub(PAST_ROUNDS));
		for (k, x) in [("past", Json::Array(past)), ("points", Json::from(left)), ("level", Json::from(up)), ("festUntilWorldMs", Json::from(fest)), ("by", Json::Array(vec![]))] { j::set(&mut next, k, x); }
	} else { j::set(&mut next, "points", points); j::set(&mut next, "by", Json::Array(by.clone())); }
	let e = tmpl("VillageStock", next);
	let wrote = if t.is_some() { c.space.write(&e, c.txn(), FOREVER).await } else { c.space.write_unique(&e, c.txn(), FOREVER, &["island"]).await };
	if let Err(x) = wrote { return if x.is_unique_refusal() { refuse("Gerade gibt jemand anderes etwas; bitte noch einmal.") } else { Err(x) }; }
	if !full { return msg(c, &me, "info", &format!("Der Dorfvorrat ist jetzt zu {} % gefüllt.", nt((100.0 * points / goal).floor())), info()).await; }
	let room = c.room().to_owned();
	tell_island(&c.space, &c.txn, &w, &island, &room, &format!("Der Dorfvorrat ist voll, und die ganze Insel feiert ein Dorffest! {} lang ruht jeder nach der Arbeit nur halb so lange.{} Danke an {}.", days(j::n(&d, "festMs")), if level < j::n(&d, "maxLight") { " An allen Feuern der Insel ist jetzt Platz für mehr Bauten." } else { "" }, thanks(&by)), c.msg_lease_ms).await
}

/// `feastTick`: the boards' large orders (job "orders").
pub async fn feast_tick(space: &Space, w: &Json) -> Result<f64> {
	let Some(d) = j::opt(w, "village") else { return Ok(0.0) };
	let kept = decay_now_of(space, None).await?;
	let mut done = 0.0;
	for room in j::strs(j::a(j::at(w, "market"), "rooms")) {
		if j::by(j::a(w, "rooms"), "roomId", room).is_none() { continue; } // a market of another region
		let e = space.peek(&tmpl("Feast", obj! { "room" => room }), None).await?;
		let rest = space.peek(&tmpl("FeastRest", obj! { "room" => room }), None).await?;
		if e.as_ref().or(rest.as_ref()).is_some_and(|x| j::n(fields(x), "untilWorldMs") > kept) { continue; }
		let epoch = epoch_of(space, island_of(w, room).as_deref(), None).await?;
		let kinds: Vec<&Json> = j::a(d, "feasts").iter().filter(|k| j::no(k, "epoch").unwrap_or(1.0) <= epoch).collect();
		if e.is_none() && kinds.is_empty() { continue; }
		let txn = space.create_transaction(10_000.0).await?;
		let r: Result<bool> = async {
			if let Some(old) = e.as_ref().or(rest.as_ref()) {
				if space.take_if_exists(&obj! { "type" => if e.is_some() { "Feast" } else { "FeastRest" }, "id" => j::at(old, "id").clone() }, NO_WAIT, Some(&txn)).await?.is_none() { return Ok(false); }
			}
			if e.is_some() { space.write(&tmpl("FeastRest", obj! { "room" => room, "untilWorldMs" => kept + j::n(d, "restMs") }), Some(&txn), FOREVER).await?; return Ok(true); }
			let k = kinds[random_int(0.0, kinds.len() as f64) as usize];
			let proto = j::s(k, "proto");
			let f = obj! { "feastId" => format!("fest-{}", hex(&random_bytes(6))), "room" => room, "text" => j::at(k, "text").clone(), "done" => j::at(k, "done").clone(), "proto" => proto, "name" => name_of(w, proto), "count" => j::n(k, "count"), "have" => 0.0, "pay" => (base_price(w, proto) * j::n(d, "payFactor")).floor(), "by" => Json::Array(vec![]), "untilWorldMs" => kept + j::n(d, "feastMs") };
			space.write_unique(&tmpl("Feast", f), Some(&txn), FOREVER, &["room"]).await?;
			Ok(true)
		}.await;
		match r {
			Ok(true) => { space.commit(&txn).await?; done += 1.0; }
			Ok(false) => space.abort(&txn).await?,
			Err(x) => { let _ = space.abort(&txn).await; if !x.is_unique_refusal() { return Err(x); } }
		}
	}
	Ok(done)
}
