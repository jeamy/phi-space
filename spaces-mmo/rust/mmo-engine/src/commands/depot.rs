//! The winter store and the trade ship (`server/engine/commands/depot.ts`): `winterlager` buys any ware for a small sure
//! price and sells it dearer, at every market board; `handelsschiff` pays the full price on the weekday it calls, more for
//! what it seeks. From a number of pieces a week on (WeekSale entries) both pay less; `ship_call_tick` tells an arrival.
use phi_json::{obj, Json};

use super::build::no_article;
use super::trade::{consume, proto_named};
use crate::context::{inventory, items_named, msg, Ctx, MsgOpts};
use crate::fire::key_text;
use crate::j;
use crate::js;
use crate::prototypes::{resolve_prototype, spawn, At};
use crate::source::time_now;
use crate::space::{fields, not_understood, refuse, tmpl, Error, Result, Space, NO_WAIT};
use crate::tradeship::{base_price, day_of, next_call, pay_for, wants_at, WEEKDAYS};

/// How long the count of a week's sales is kept (real time).
const TALLY_MS: f64 = 8.0 * 86_400_000.0;
fn txt(v: &Json) -> String { key_text(v) }
fn nt(n: f64) -> String { phi_json::number_text(n) }
fn coins_word(n: f64) -> String { format!("{} Münze{}", nt(n), if n == 1.0 { "" } else { "n" }) }
fn proto_name(w: &Json, proto: &str) -> String { j::by(j::a(w, "prototypes"), "key", proto).map_or_else(|| proto.to_owned(), |p| txt(j::at(p, "name"))) }
fn room_name(w: &Json, room: &str) -> String { j::by(j::ao(w, "allRooms").unwrap_or(j::a(w, "rooms")), "roomId", room).map_or_else(|| room.to_owned(), |r| txt(j::at(r, "name"))) }
fn lot(n: f64, name: &str) -> String { if n > 1.0 { format!("{}× {name}", nt(n)) } else { name.to_owned() } }
fn info() -> MsgOpts { MsgOpts::default() }
fn templ() -> MsgOpts { MsgOpts { templ: true, ..Default::default() } }

fn depot_here(c: &Ctx) -> Result<Json> {
	let Some(d) = j::opt(c.w(), "depot").cloned() else { return refuse("In dieser Welt gibt es kein Winterlager.") };
	if !j::strs(j::a(j::at(c.w(), "market"), "rooms")).contains(&c.room()) { return refuse("Das Winterlager steht an jedem Markt, neben dem Marktbrett."); }
	Ok(d)
}
fn no_guest(c: &Ctx) -> Result<Json> {
	match c.account.as_ref().filter(|a| !j::b(a, "guest")) { Some(a) => Ok(j::at(a, "accountId").clone()), None => refuse("Gäste können nicht tauschen oder handeln; registriere dich dafür.") }
}
/// `Rate`: who buys, and what of the base price it pays for a ware.
struct Rate { place: &'static str, share: f64, wants: Vec<String>, factor: f64, full: f64, late: f64, max_pay: f64, max_pieces: f64 }
impl Rate {
	fn share(&self, proto: &str) -> f64 { if self.wants.iter().any(|w| w == proto) { self.factor } else { self.share } }
}

/// `sellable`: a ware with a price, no worn tool, nothing of a bred sort.
pub fn sellable(w: &Json, f: &Json) -> bool {
	let proto = j::s(f, "proto");
	let wear = j::by(j::a(w, "prototypes"), "key", proto).and_then(|p| j::no(p, "wear"));
	proto != j::s(w, "currency") && base_price(w, proto) > 0.0 && !j::b(f, "variety") && match (j::no(f, "wear"), wear) { (Some(left), Some(new)) => left >= new, _ => true }
}
fn week_key(c: &Ctx, account_id: &Json, r: &Rate, proto: &str) -> Json { obj! { "accountId" => account_id.clone(), "room" => c.room(), "where" => r.place, "proto" => proto, "week" => day_of(time_now()).week } }

struct Sold { n: f64, name: String, pay: f64 }
/// `sell`: `[n|alle] <ding>` from the pack at the rate `r`, at most `max_pay` coins a sale.
async fn sell(c: &mut Ctx, r: &Rate, arg: &str, usage: &str) -> Result<Sold> {
	let account_id = no_guest(c)?;
	let w = c.world.clone();
	let Some(m) = js::caps(&js::re(r"^(?:(\d+|alles?|all)\s*[x×]?\s+)?(.+)$", "i"), &no_article(js::trim(arg))) else { return not_understood(usage) };
	let what = m[2].clone().unwrap_or_default();
	let inv = inventory(c).await?;
	let Some(hit) = items_named(&w, &inv, &what, None).into_iter().next().map(|e| fields(&e).clone()) else { return not_understood(format!("Du trägst nichts, was „{}“ heißt.", js::slice16(&what, 0, Some(30)))) };
	let proto = j::s(&hit, "proto").to_owned();
	let name = proto_name(&w, &proto);
	let base = base_price(&w, &proto);
	let currency = j::s(&w, "currency").to_owned();
	if proto == currency { return refuse("Münzen gegen Münzen zu tauschen ergibt nichts."); }
	if base == 0.0 { return refuse(format!("{name} kauft hier niemand an.")); }
	let good: Vec<Json> = inv.iter().map(fields).filter(|f| j::s(f, "proto") == proto && sellable(&w, f)).cloned().collect();
	if good.is_empty() { return refuse(format!("{name} wird nur unbenutzt und als gewöhnliche Sorte angekauft.")); }
	let asked = match m[1].as_deref() { None => 1.0, Some(d) if js::re(r"^\d+$", "").test(d) => js::to_number(d), Some(_) => good.len() as f64 };
	if asked < 1.0 { return not_understood(usage); }
	if asked > good.len() as f64 { return refuse(format!("Davon trägst du nur {}.", good.len())); }
	let key = week_key(c, &account_id, r, &proto);
	let mut had = 0.0;
	for e in c.space.read_all(&tmpl("WeekSale", key.clone()), c.txn()).await? {
		let Some(t) = c.space.take_if_exists(&obj! { "type" => "WeekSale", "id" => j::at(&e, "id").clone() }, NO_WAIT, c.txn()).await? else { return refuse("Du verkaufst hier gerade schon etwas; bitte noch einmal.") };
		had += j::n(fields(&t), "count");
	}
	let pay = |n: f64| pay_for(base, r.share(&proto), r.full, r.late, had, n);
	let mut n = asked.min(r.max_pieces);
	while n > 1.0 && pay(n) > r.max_pay { n -= 1.0; }
	let coins = pay(n);
	if coins < 1.0 { return refuse(format!("Für so wenig {name} gibt es keine ganze Münze; bring mehr davon.")); }
	let me = c.char_id().to_owned();
	for f in good.iter().take(n as usize) { consume(c, f, &me).await?; }
	let Some(p) = resolve_prototype(&c.space, &currency).await? else { return refuse("Der Lohn ist verschwunden.") };
	for _ in 0..coins as usize { spawn(&c.space, c.txn(), &w, &p, At { location: me.clone(), x: -1.0, y: -1.0, ..Default::default() }, &Json::Null).await?; }
	let mut tally = key;
	j::set(&mut tally, "count", had + n);
	c.space.write(&tmpl("WeekSale", tally), c.txn(), TALLY_MS).await?;
	if n < asked { msg(c, &me, "info", &format!("Auf einmal gehen höchstens {} Stück und {}: {} trägst du noch, verkaufe einfach weiter.", nt(r.max_pieces), coins_word(r.max_pay), lot(asked - n, &name)), info()).await?; }
	Ok(Sold { n, name, pay: coins })
}
/// `offers`: what one carries that is bought here, with what all of it would bring now.
async fn offers(c: &mut Ctx, r: &Rate) -> Result<Vec<String>> {
	let w = c.world.clone();
	let mut kinds: Vec<(String, f64)> = Vec::new();
	for e in inventory(c).await? {
		let f = fields(&e);
		if !sellable(&w, f) { continue; }
		let proto = j::s(f, "proto");
		match kinds.iter_mut().find(|(p, _)| p == proto) { Some(k) => k.1 += 1.0, None => kinds.push((proto.to_owned(), 1.0)) }
	}
	let account = c.account.as_ref().map(|a| j::at(a, "accountId").clone());
	let mut out = Vec::new();
	for (proto, n) in kinds {
		let had = match &account { Some(a) => c.space.read_all(&tmpl("WeekSale", week_key(c, a, r, &proto)), c.txn()).await?.iter().map(|e| j::n(fields(e), "count")).sum(), None => 0.0 };
		let pay = pay_for(base_price(&w, &proto), r.share(&proto), r.full, r.late, had, n);
		if pay > 0.0 { out.push(format!("{}: {}", lot(n, &proto_name(&w, &proto)), coins_word(pay))); }
	}
	Ok(out)
}
fn words(arg: &str) -> (String, String) {
	let parts: Vec<String> = js::re(r"\s+", "").split(js::trim(arg)).into_iter().map(|p| p.unwrap_or("").to_owned()).collect();
	(parts.first().cloned().unwrap_or_default(), parts.get(1..).unwrap_or(&[]).join(" "))
}

/// Runs a command of the module.
pub async fn run(c: &mut Ctx, key: &str, arg: &str) -> Result<()> {
	match key {
		"winterlager" => winterlager(c, arg).await,
		"handelsschiff" => handelsschiff(c, arg).await,
		k => Err(Error::Other(format!("unported: depot/{k}"))),
	}
}

const DEPOT_USAGE: &str = "So geht es: winterlager, winterlager verkaufe [n|alle] <ding>, winterlager kaufe [n] <ding>, winterlager preis <ding>.";
async fn winterlager(c: &mut Ctx, arg: &str) -> Result<()> {
	let d = depot_here(c)?;
	let w = c.world.clone();
	let me = c.char_id().to_owned();
	let (word, tail) = words(arg);
	let (share, full, late) = (j::n(&d, "buyShare"), j::n(&d, "fullPieces"), j::n(&d, "lateShare"));
	let rate = Rate { place: "lager", share, wants: Vec::new(), factor: 1.0, full, late, max_pay: j::n(&d, "maxPay"), max_pieces: j::n(&d, "maxPieces") };
	if word.is_empty() {
		let mine = offers(c, &rate).await?;
		return msg(c, &me, "info", &[
			"Das Winterlager kauft jede Ware, so viel du bringst, und verkauft dir, was du brauchst.".to_owned(),
			if mine.is_empty() { "Du trägst gerade nichts, was es kauft.".to_owned() } else { format!("Für das, was du trägst, zahlt es: {}.", mine.join("; ")) },
			"„winterlager verkaufe alle muscheln“, „winterlager kaufe 3 brot“, „winterlager preis schaf“. Das Handelsschiff zahlt mehr („handelsschiff“).".to_owned(),
		].join("\n"), info()).await;
	}
	if js::re(r"^(?:verkaufe|verkaufen|sell)$", "i").test(&word) {
		let s = sell(c, &rate, &tail, DEPOT_USAGE).await?;
		return msg(c, "*", "info", &format!("$you() $conj(verkaufst|verkauft) {} für {} ans Winterlager.", lot(s.n, &s.name), coins_word(s.pay)), templ()).await;
	}
	if js::re(r"^(?:kaufe|kaufen|buy|preis|preise|price)$", "i").test(&word) {
		let buys = js::re(r"^(?:kaufe|kaufen|buy)$", "i").test(&word);
		let Some(m) = js::caps(&js::re(r"^(?:(\d+)\s*[x×]?\s+)?(.+)$", "i"), &no_article(&tail)) else { return not_understood(DEPOT_USAGE) };
		let what = m[2].clone().unwrap_or_default();
		let p = proto_named(&w, &what);
		let base = p.map_or(0.0, |p| base_price(&w, j::s(p, "key")));
		let Some(p) = p.filter(|_| base != 0.0) else { return refuse(format!("{} führt das Winterlager nicht.", p.map_or_else(|| format!("„{}“", js::slice16(&what, 0, Some(30))), |p| txt(j::at(p, "name"))))) };
		let name = txt(j::at(p, "name"));
		let each = (base * j::n(&d, "sellFactor")).ceil();
		let n = m[1].as_deref().map_or(1.0, js::to_number);
		if !buys {
			// what it pays for one, or for as few as bring a whole coin
			let pay = |k: f64| pay_for(base, share, full, late, 0.0, k);
			let mut k = 1.0;
			while k < 10.0 && pay(k) < 1.0 { k += 1.0; }
			return msg(c, &me, "info", &format!("{name} im Winterlager: Kaufen kostet {} das Stück. Verkaufst du selbst welche, bekommst du für {} Stück {}.", coins_word(each), nt(k), coins_word(pay(k))), info()).await;
		}
		no_guest(c)?;
		let max = j::n(&d, "maxBuy");
		if n < 1.0 || n > max { return refuse(format!("Auf einmal gibt es 1 bis {} Stück.", nt(max))); }
		let price = each * n;
		let spend = j::n(&d, "maxSpend");
		if n > 1.0 && price > spend { return refuse(format!("Auf einmal geht das bis {}; nimm weniger Stück.", coins_word(spend))); }
		let currency = j::s(&w, "currency");
		let purse: Vec<Json> = inventory(c).await?.iter().map(fields).filter(|f| j::s(f, "proto") == currency).cloned().collect();
		if (purse.len() as f64) < price { return refuse(format!("Dafür brauchst du {}.", coins_word(price))); }
		let Some(made) = resolve_prototype(&c.space, j::s(p, "key")).await? else { return refuse(format!("{name} ist gerade nicht da.")) };
		for f in purse.iter().take(price as usize) { consume(c, f, &me).await?; }
		for _ in 0..n as usize { spawn(&c.space, c.txn(), &w, &made, At { location: me.clone(), x: -1.0, y: -1.0, ..Default::default() }, &Json::Null).await?; }
		return msg(c, "*", "info", &format!("$you() $conj(kaufst|kauft) {} für {} im Winterlager.", lot(n, &name), coins_word(price)), templ()).await;
	}
	not_understood(DEPOT_USAGE)
}

fn when(in_days: f64, weekday: f64) -> String { if in_days == 0.0 { "heute".to_owned() } else if in_days == 1.0 { "morgen".to_owned() } else { format!("am {}", WEEKDAYS[weekday as usize]) } }
const SHIP_USAGE: &str = "So geht es: handelsschiff, handelsschiff verkaufe [n|alle] <ding>.";
async fn handelsschiff(c: &mut Ctx, arg: &str) -> Result<()> {
	let w = c.world.clone();
	let Some(d) = j::opt(&w, "tradeShip") else { return refuse("In dieser Welt fährt kein Handelsschiff.") };
	let me = c.char_id().to_owned();
	let now = time_now();
	let here = next_call(d, c.room(), now);
	let rate = Rate { place: "schiff", share: 1.0, wants: here.map_or_else(Vec::new, |h| wants_at(d, c.room(), h.week)), factor: j::n(d, "wantedFactor"), full: j::n(d, "fullPieces"), late: j::n(d, "lateShare"), max_pay: j::n(d, "maxPay"), max_pieces: j::n(d, "maxPieces") };
	let (word, tail) = words(arg);
	if word.is_empty() {
		let mut calls: Vec<(f64, String)> = j::a(d, "calls").iter().filter_map(|x| {
			let room = j::s(x, "room");
			let n = next_call(d, room, now)?;
			Some((n.in_days, format!("  {}: {}, sucht {}", WEEKDAYS[n.weekday as usize], room_name(&w, room), wants_at(d, room, n.week).iter().map(|p| proto_name(&w, p)).collect::<Vec<_>>().join(", "))))
		}).collect();
		calls.sort_by(|a, b| a.0.total_cmp(&b.0));
		let mine = if here.is_some_and(|h| h.in_days == 0.0) { offers(c, &rate).await? } else { Vec::new() };
		let mut lines = vec![match here {
			Some(h) if h.in_days == 0.0 => "Das Handelsschiff liegt heute hier und kauft alle Waren („handelsschiff verkaufe alle muscheln“).".to_owned(),
			Some(h) => format!("Das Handelsschiff kommt {} hierher.", when(h.in_days, h.weekday)),
			None => "Hierher kommt das Handelsschiff nicht; es legt an den Märkten an.".to_owned(),
		}];
		if !mine.is_empty() { lines.push(format!("Für das, was du trägst, zahlt es: {}.", mine.join("; "))); }
		lines.push("Seine Fahrt, und wofür es mehr zahlt:".to_owned());
		lines.extend(calls.into_iter().map(|c| c.1));
		return msg(c, &me, "info", &lines.join("\n"), info()).await;
	}
	if !js::re(r"^(?:verkaufe|verkaufen|sell)$", "i").test(&word) { return not_understood(SHIP_USAGE); }
	let Some(h) = here else { return refuse("Hierher kommt das Handelsschiff nicht; es legt an den Märkten an.") };
	if h.in_days != 0.0 { return refuse(format!("Das Handelsschiff kommt erst {} hierher. Das Winterlager kauft jeden Tag.", when(h.in_days, h.weekday))); }
	let s = sell(c, &rate, &tail, SHIP_USAGE).await?;
	msg(c, "*", "info", &format!("$you() $conj(verkaufst|verkauft) {} für {} ans Handelsschiff.", lot(s.n, &s.name), coins_word(s.pay)), templ()).await
}

/// `shipCallTick`: the ship's arrival, told once a call in every room of the island it calls at (job "market").
pub async fn ship_call_tick(space: &Space, w: &Json, lease_ms: f64) -> Result<f64> {
	let Some(d) = j::opt(w, "tradeShip") else { return Ok(0.0) };
	let now = time_now();
	let today = day_of(now);
	let mut told = 0.0;
	for x in j::a(d, "calls") {
		let room = j::s(x, "room");
		if j::n(x, "weekday") != today.weekday { continue; }
		let Some(market) = j::by(j::a(w, "rooms"), "roomId", room) else { continue }; // a market of another region
		let call = obj! { "room" => room, "day" => today.day };
		if space.count(&tmpl("ShipCall", call.clone()), None).await? > 0.0 { continue; }
		let txn = space.create_transaction(10_000.0).await?;
		let r: Result<()> = async {
			space.write(&tmpl("ShipCall", call), Some(&txn), 2.0 * 86_400_000.0).await?;
			let text = format!("Das Handelsschiff liegt heute am Markt: {}. Es kauft alle Waren und zahlt mehr für {}.", txt(j::at(market, "name")), wants_at(d, room, today.week).iter().map(|p| proto_name(w, p)).collect::<Vec<_>>().join(", "));
			let island = j::s(market, "island");
			for r in j::a(w, "rooms") {
				if j::s(r, "roomId") != room && (island.is_empty() || j::s(r, "island") != island) { continue; }
				space.write(&tmpl("Msg", obj! { "room" => j::at(r, "roomId").clone(), "to" => "*", "kind" => "world", "text" => text.as_str(), "from" => "", "at" => now }), Some(&txn), lease_ms).await?;
			}
			space.commit(&txn).await
		}.await;
		if let Err(e) = r { let _ = space.abort(&txn).await; return Err(e); }
		told += 1.0;
	}
	Ok(told)
}
