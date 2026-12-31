//! Care for hire (`server/engine/commands/care.ts`): `pflegeauftrag` hangs out a contract with the wage in it; whoever takes it looks
//! after everything of the owner's in a room with one line, from and into the owner's chests; a day is paid when nothing
//! is dry or hungry any more. Without a worker the world's helper does the days (`care_tick`).
use phi_json::{obj, Json};

use super::animals::{feed_days, settle_herd};
use super::build::{go_on, human, plan_of, plural};
use super::garden::{grow_now, next_due, per_plant, sort_of, stage_ms, thirst_of};
use super::trade::move_item;
use crate::clock::{decay_now_of, patience_of, world_now_of};
use crate::context::{inventory, msg, stem, to_player, Ctx, MsgOpts};
use crate::deeds::credit_for;
use crate::fire::{fog_of, key_text};
use crate::j;
use crate::js;
use crate::prototypes::{resolve_prototype, spawn, At};
use crate::source::{hex, random_bytes, random_int, time_now};
use crate::space::{fields, not_understood, refuse, tmpl, Error, Result, Space, FOREVER, NO_WAIT};

const DAY: f64 = 86_400_000.0;
const FEED_MAX: f64 = 40.0;
const FEED_ROOM: f64 = 120.0;
const TO_CHEST: f64 = 60.0;
fn txt(v: &Json) -> String { key_text(v) }
fn nt(n: f64) -> String { phi_json::number_text(n) }
fn info() -> MsgOpts { MsgOpts::default() }
fn coins_word(n: f64) -> String { plural(n, "Münze", "Münzen") }
fn days_word(n: f64) -> String { plural(n, "Tag", "Tage") }
fn name_of(w: &Json, proto: &str) -> String { j::by(j::a(w, "prototypes"), "key", proto).map_or_else(|| proto.to_owned(), |p| txt(j::at(p, "name"))) }
fn room_name(w: &Json, room: &str) -> String { j::by(j::ao(w, "allRooms").unwrap_or(j::a(w, "rooms")), "roomId", room).map_or_else(|| room.to_owned(), |r| txt(j::at(r, "name"))) }
fn room_names(w: &Json, rooms: &[String]) -> String { rooms.iter().map(|r| room_name(w, r)).collect::<Vec<_>>().join(", ") }

/// `Goods`: what a contract is about in this region.
struct Goods { beds: Vec<Json>, houses: Vec<Json>, guards: Vec<Json>, chests: Vec<Json>, all: Vec<Json> }
impl Goods {
	fn room_of_bed(&self, b: &Json) -> String {
		j::so(b, "of").filter(|o| !o.is_empty()).and_then(|o| j::by(&self.all, "buildId", o)).map_or_else(|| j::s(b, "room").to_owned(), |x| j::s(x, "room").to_owned())
	}
}
async fn goods_of(space: &Space, w: &Json, k: &Json, txn: Option<&str>) -> Result<Goods> {
	let account = j::at(k, "accountId").clone();
	let all: Vec<Json> = space.read_all(&tmpl("Building", obj! { "accountId" => account.clone() }), txn).await?.iter().map(|e| fields(e).clone()).collect();
	let beds = if j::b(k, "beds") { space.read_all(&tmpl("Bed", obj! { "accountId" => account }), txn).await?.iter().map(|e| fields(e).clone()).filter(|b| j::s(b, "kind") != "gemein").collect() } else { Vec::new() };
	let mut chests: Vec<Json> = all.iter().filter(|b| plan_of(w, j::s(b, "plan")).is_some_and(|p| j::b(p, "chest") && !j::b(p, "store"))).cloned().collect();
	chests.sort_by(|a, b| j::n(a, "builtAt").total_cmp(&j::n(b, "builtAt")).then_with(|| js::locale_compare(j::s(a, "buildId"), j::s(b, "buildId"))));
	let houses = if j::b(k, "herds") { all.iter().filter(|b| j::b(j::at(j::at(w, "animals"), "houses"), j::s(b, "plan")) && j::b(b, "herd")).cloned().collect() } else { Vec::new() };
	let guards = if j::b(k, "guards") { all.iter().filter(|b| j::b(b, "keeper")).cloned().collect() } else { Vec::new() };
	Ok(Goods { beds, houses, guards, chests, all })
}
async fn items_at(space: &Space, location: &str, txn: &str) -> Result<Vec<Json>> { Ok(space.read_all(&tmpl("Item", obj! { "location" => location }), Some(txn)).await?.iter().map(|e| fields(e).clone()).collect()) }
fn dry(w: &Json, b: &Json, now: f64, patient: f64) -> bool { j::a(b, "plants").iter().any(|p| j::n(p, "stage") < 2.0) && now - j::n(b, "wateredWorldMs") > (thirst_of(j::at(w, "garden"), b) * patient) / 2.0 }
fn kind_by<'a>(w: &'a Json, key: &str) -> Option<&'a Json> { j::by(j::a(j::at(w, "animals"), "kinds"), "key", key) }
fn keeper_by<'a>(w: &'a Json, key: &str) -> Option<&'a Json> { j::by(j::a(j::at(w, "wild"), "keepers"), "key", key) }

/// One visit: what it took and laid so far.
struct Visit<'a> { space: &'a Space, txn: &'a str, w: &'a Json, chests: &'a [Json], store: Option<String>, laid: f64, fed: f64 }
impl Visit<'_> {
	async fn take_item(&self, item_id: &Json, at: &str) -> Result<Option<Json>> { self.space.take_if_exists(&tmpl("Item", obj! { "itemId" => item_id.clone(), "location" => at }), NO_WAIT, Some(self.txn)).await }
	/// Lays things into the owner's chest, up to what one visit may write.
	async fn lay(&mut self, proto: &str, n: f64) -> Result<f64> {
		let Some(store) = self.store.clone().filter(|_| n > 0.0) else { return Ok(0.0) };
		let Some(p) = resolve_prototype(self.space, proto).await? else { return Ok(0.0) };
		let m = n.min(TO_CHEST - self.laid);
		for _ in 0..m.max(0.0) as usize { spawn(self.space, Some(self.txn), self.w, &p, At { location: store.clone(), x: -1.0, y: -1.0, ..Default::default() }, &Json::Null).await?; }
		self.laid += m;
		Ok(m)
	}
	/// Takes feed for one animal's `days` out of the owner's chests; the days it lasts.
	async fn feed(&mut self, kinds: &[Json], days: f64) -> Result<f64> {
		let (mut got, mut taken) = (0.0, 0.0);
		for chest in self.chests {
			let at = j::s(chest, "buildId");
			let items = items_at(self.space, at, self.txn).await?;
			for proto in j::strs(kinds) {
				for it in items.iter().filter(|i| j::s(i, "proto") == proto && !j::b(i, "variety")) {
					if got >= days || taken >= FEED_MAX || self.fed >= FEED_ROOM { return Ok(got); }
					if self.take_item(j::at(it, "itemId"), at).await?.is_some() { got += feed_days(j::at(self.w, "animals"), proto); taken += 1.0; self.fed += 1.0; }
				}
			}
		}
		Ok(got)
	}
	/// Slaughters what the contract still asks for of this house: the last pair stays, a knife of the owner's chest wears.
	async fn slaughter(&mut self, k: &mut Json, b: &Json, kind: &Json, n: f64, lacks: &mut Vec<String>) -> Result<f64> {
		let asked = j::n(j::at(k, "slaughter"), "count");
		let gives = j::a(kind, "slaughter").to_vec();
		let bt = j::opt(j::at(self.w, "animals"), "butcher").cloned();
		let want = asked.min(n - bt.as_ref().and_then(|b| j::no(b, "keep")).unwrap_or(2.0));
		let Some(bt) = bt.filter(|_| want >= 1.0 && self.store.is_some() && !gives.is_empty()) else { return Ok(0.0) };
		let tools = j::strs(j::a(&bt, "tools")).into_iter().map(str::to_owned).collect::<Vec<_>>();
		let mut knife: Option<(Json, String)> = None;
		for chest in self.chests {
			let at = j::s(chest, "buildId");
			let items = items_at(self.space, at, self.txn).await?;
			for tool in &tools { if knife.is_none() { if let Some(it) = items.iter().find(|i| j::s(i, "proto") == tool) { knife = Some((it.clone(), at.to_owned())); } } }
		}
		let Some((knife, knife_at)) = knife else { add(lacks, format!("ein {} zum Schlachten", name_of(self.w, tools.last().map_or("", String::as_str)))); return Ok(0.0) };
		let per: f64 = gives.iter().map(|x| j::n(x, "count")).sum();
		let house = j::s(b, "buildId").to_owned();
		let animals: Vec<Json> = items_at(self.space, &house, self.txn).await?.into_iter().filter(|i| j::at(i, "proto") == j::at(kind, "proto")).collect();
		let mut done = 0.0;
		let mut wear = j::no(&knife, "wear").unwrap_or(1.0);
		for a in &animals {
			if done >= want || wear < 1.0 || self.laid + per > TO_CHEST { break; }
			if self.take_item(j::at(a, "itemId"), &house).await?.is_none() { continue; }
			for x in &gives { self.lay(j::s(x, "proto"), j::n(x, "count")).await?; }
			done += 1.0; wear -= 1.0;
		}
		if done > 0.0 {
			if let Some(e) = self.take_item(j::at(&knife, "itemId"), &knife_at).await? { if wear > 0.0 { let mut f = fields(&e).clone(); j::set(&mut f, "wear", wear); self.space.write(&anew(&e, f), Some(self.txn), FOREVER).await?; } }
			if asked - done > 0.0 { let mut s = j::at(k, "slaughter").clone(); j::set(&mut s, "count", asked - done); j::set(k, "slaughter", s); } else { *k = j::without(k, "slaughter"); }
		}
		Ok(done)
	}
}
fn anew(e: &Json, f: Json) -> Json { obj! { "type" => j::at(e, "type").clone(), "types" => Json::Array(j::a(e, "types").iter().skip(1).cloned().collect()), "fields" => f } }
fn moved(e: &Json, to: &str) -> Json { let mut f = fields(e).clone(); j::set(&mut f, "location", to); j::set(&mut f, "x", -1.0); j::set(&mut f, "y", -1.0); anew(e, f) }
fn add(list: &mut Vec<String>, x: String) { if !list.contains(&x) { list.push(x); } }

/// What a visit did, what was missing, and whether something of the contract stands in the room.
struct Done { did: Vec<String>, lacks: Vec<String>, any: bool }
/// `careRoom`: looks after what the owner has in `room`, in `txn`.
async fn care_room(space: &Space, txn: &str, w: &Json, k: &mut Json, room: &str) -> Result<Done> {
	let now = world_now_of(space, Some(txn)).await?;
	let kept = decay_now_of(space, Some(txn)).await?;
	let patient = patience_of(space, Some(txn)).await?;
	let g = goods_of(space, w, k, Some(txn)).await?;
	let (mut did, mut lacks): (Vec<String>, Vec<String>) = (Vec::new(), Vec::new());
	let store = g.chests.iter().find(|b| j::s(b, "room") == room).or(g.chests.first()).map(|b| j::s(b, "buildId").to_owned());
	let mut v = Visit { space, txn, w, chests: &g.chests, store, laid: 0.0, fed: 0.0 };
	let beds: Vec<&Json> = g.beds.iter().filter(|b| g.room_of_bed(b) == room).collect();
	let houses: Vec<&Json> = g.houses.iter().filter(|b| j::s(b, "room") == room).collect();
	let guards: Vec<&Json> = g.guards.iter().filter(|b| j::s(b, "room") == room).collect();
	let garden = j::at(w, "garden");
	let (mut watered, mut weeded, mut picked) = (0.0, 0.0, 0.0);
	for b0 in &beds {
		let Some(t) = space.take_if_exists(&tmpl("Bed", obj! { "bedId" => j::at(b0, "bedId").clone() }), NO_WAIT, Some(txn)).await? else { continue }; // someone is at it right now
		let mut b = fields(&t).clone();
		let mut plants = j::a(&b, "plants").to_vec();
		let wilted = plants.iter().filter(|p| j::n(p, "stage") == 3.0).count() as f64;
		if j::b(&b, "weedy") || wilted > 0.0 {
			j::set(&mut b, "weedy", false);
			plants.retain(|p| j::n(p, "stage") != 3.0);
			weeded += 1.0;
			if let Some(cd) = j::opt(w, "compost").filter(|_| wilted > 0.0) { v.lay(j::s(cd, "waste"), wilted).await?; }
		}
		let factor = grow_now(fog_of(space, j::s(&b, "room")).await?, &b);
		for p in plants.iter_mut() {
			if j::n(p, "stage") != 2.0 { continue; }
			let Some(sort) = sort_of(garden, j::s(p, "sort")) else { continue };
			// a bred sort is its breeder's: it is kept fresh for the owner
			if j::b(p, "variety") { let due = j::n(p, "dueWorldMs").max(now + j::n(sort, "ripeWorldMs") * patient); j::set(p, "dueWorldMs", due); continue; }
			let dung = j::no(&b, "dung").unwrap_or(0.0);
			let more = if dung != 0.0 { 1.0 } else { 0.0 };
			let y = j::at(sort, "yields");
			if v.store.is_none() || v.laid + j::n(y, "count") * per_plant(garden) + more > TO_CHEST { continue; }
			v.lay(j::s(y, "proto"), j::n(y, "count") * per_plant(garden) + more).await?;
			if dung != 0.0 { if dung - 1.0 != 0.0 { j::set(&mut b, "dung", dung - 1.0); } else { b = j::without(&b, "dung"); } }
			picked += 1.0;
			j::set(p, "stage", 0.0);
			j::set(p, "dueWorldMs", now + stage_ms(garden, sort, 0, factor, patient));
		}
		if plants.iter().any(|p| j::n(p, "stage") < 2.0) { let last = now.max(j::n(&b, "wateredWorldMs")); j::set(&mut b, "wateredWorldMs", last); watered += 1.0; }
		j::set(&mut b, "dueWorldMs", next_due(&plants));
		j::set(&mut b, "plants", Json::Array(plants));
		j::set(&mut b, "untilWorldMs", kept + j::n(j::at(garden, "bed"), "keepWorldMs"));
		space.write(&tmpl("Bed", b), Some(txn), FOREVER).await?;
	}
	if watered > 0.0 { did.push(format!("{} gegossen", plural(watered, "Beet", "Beete"))); }
	if weeded > 0.0 { did.push(format!("{} gejätet", plural(weeded, "Beet", "Beete"))); }
	if picked > 0.0 { did.push(format!("{} geerntet und nachgesät", plural(picked, "Pflanze", "Pflanzen"))); }
	if !beds.is_empty() && v.store.is_none() { add(&mut lacks, "eine Truhe für die Ernte".into()); }
	let ahead = now + j::n(j::at(w, "care"), "aheadMs") * patient;
	let take_house = |b: &Json| tmpl("Building", obj! { "buildId" => j::at(b, "buildId").clone() });
	for h0 in &houses {
		let Some(t) = space.take_if_exists(&take_house(h0), NO_WAIT, Some(txn)).await? else { continue };
		let h = settle_herd(space, txn, w, fields(&t), now).await?;
		let mut b = h.b.clone();
		if let (Some(kind), Some(mut herd)) = (h.k.as_ref().filter(|_| h.n > 0.0), j::opt(&b, "herd").cloned()) {
			let per = j::n(j::at(w, "animals"), "feedWorldMs") * patient / h.n;
			let from = now.max(j::n(&herd, "fedUntilWorldMs"));
			let need = ((ahead - from) / per).ceil();
			let many = txt(j::at(kind, "plural"));
			if need > 0.0 {
				let got = v.feed(j::a(kind, "feed"), need).await?;
				if got > 0.0 { j::set(&mut herd, "fedUntilWorldMs", from + got * per); did.push(format!("{many} gefüttert")); } else { add(&mut lacks, format!("Futter für {many}")); }
			}
			let goods = j::n(&herd, "goods");
			let yields = j::s(kind, "yields");
			// all a house gives or none of it: what a full visit cannot lay stays for the next, with what comes along with it (leather, wax)
			let whole = goods.floor();
			let fits = v.laid + whole + j::opt(kind, "also").map_or(0.0, |a| (whole / j::n(a, "per")).ceil()) <= TO_CHEST;
			let n = if fits { v.lay(yields, whole).await? } else { 0.0 };
			if n != 0.0 {
				j::set(&mut herd, "goods", goods - n);
				did.push(format!("{} {} eingesammelt", nt(n), name_of(w, yields)));
				if let Some(also) = j::opt(kind, "also") { let per = j::n(also, "per"); let more = if random_int(0.0, per) < n % per { 1.0 } else { 0.0 }; v.lay(j::s(also, "proto"), (n / per).floor() + more).await?; }
			}
			j::set(&mut b, "herd", herd);
			let killed = if j::opt(k, "slaughter").is_some_and(|s| j::at(s, "kind") == j::at(kind, "key")) { v.slaughter(k, &b, kind, h.n, &mut lacks).await? } else { 0.0 };
			if killed > 0.0 { did.push(format!("{} {} geschlachtet", nt(killed), if killed == 1.0 { txt(j::at(kind, "name")) } else { many })); }
		}
		space.write(&tmpl("Building", b), Some(txn), FOREVER).await?;
	}
	for g0 in &guards {
		let Some(t) = space.take_if_exists(&take_house(g0), NO_WAIT, Some(txn)).await? else { continue };
		let mut b = fields(&t).clone();
		let per = j::no(j::at(w, "animals"), "feedWorldMs").unwrap_or(DAY) * patient;
		if let (Some(mut keeper), true) = (j::opt(&b, "keeper").cloned(), j::opt(w, "animals").is_some()) {
			if let Some(kp) = keeper_by(w, j::s(&keeper, "kind")) {
				let from = now.max(j::n(&keeper, "fedUntilWorldMs"));
				let need = ((ahead - from) / per).ceil();
				let acc = txt(j::at(kp, "acc"));
				if need > 0.0 {
					let got = v.feed(j::a(kp, "feed"), need).await?;
					if got > 0.0 { j::set(&mut keeper, "fedUntilWorldMs", from + got * per); j::set(&mut b, "keeper", keeper); did.push(format!("{acc} gefüttert")); } else { add(&mut lacks, format!("Futter für {acc}")); }
				}
			}
		}
		space.write(&tmpl("Building", b), Some(txn), FOREVER).await?;
	}
	Ok(Done { did, lacks, any: beds.len() + houses.len() + guards.len() > 0 })
}

fn sorted(mut l: Vec<String>) -> Vec<String> { js::utf16_sort(&mut l); l.dedup(); l }
/// `careOpen`: the rooms where something of the contract is still dry or hungry (hungry only with feed for it in the chests).
async fn care_open(space: &Space, w: &Json, k: &Json, txn: Option<&str>) -> Result<Vec<String>> {
	let now = world_now_of(space, txn).await?;
	let patient = patience_of(space, txn).await?;
	let g = goods_of(space, w, k, txn).await?;
	let mut out: Vec<String> = Vec::new();
	let mut larder: Vec<String> = Vec::new();
	if !g.houses.is_empty() || !g.guards.is_empty() {
		for chest in &g.chests { for e in space.read_all(&tmpl("Item", obj! { "location" => j::at(chest, "buildId").clone() }), txn).await? { if !j::b(fields(&e), "variety") { add(&mut larder, txt(j::at(fields(&e), "proto"))); } } } // a bred flower is no feed
	}
	let has_feed = |k: &Json| j::strs(j::a(k, "feed")).iter().any(|p| larder.iter().any(|x| x == p));
	for b in &g.beds { if dry(w, b, now, patient) { out.push(g.room_of_bed(b)); } }
	let soon = now + (j::n(j::at(w, "care"), "aheadMs") / 4.0) * patient;
	for b in &g.houses {
		let herd = j::at(b, "herd");
		if let Some(kind) = kind_by(w, j::s(herd, "kind")).filter(|x| j::n(herd, "fedUntilWorldMs") < soon && has_feed(x)) {
			if space.count(&tmpl("Item", obj! { "location" => j::at(b, "buildId").clone(), "proto" => j::at(kind, "proto").clone() }), txn).await? > 0.0 { out.push(j::s(b, "room").to_owned()); }
		}
	}
	for b in &g.guards { let kp = j::at(b, "keeper"); if keeper_by(w, j::s(kp, "kind")).is_some_and(|x| j::n(kp, "fedUntilWorldMs") < soon && has_feed(x)) { out.push(j::s(b, "room").to_owned()); } }
	Ok(sorted(out))
}
async fn care_rooms(space: &Space, w: &Json, k: &Json) -> Result<Vec<String>> {
	let g = goods_of(space, w, k, None).await?;
	Ok(sorted(g.beds.iter().map(|b| g.room_of_bed(b)).chain(g.houses.iter().chain(&g.guards).map(|b| j::s(b, "room").to_owned())).collect()))
}

/// `refund`: what is left of the wage goes back to the owner, or waits as an estate while it is in another region.
async fn refund(space: &Space, txn: &str, w: &Json, k: &Json, kept: f64) -> Result<f64> {
	let care_id = j::s(k, "careId");
	let coins = items_at(space, care_id, txn).await?;
	if coins.is_empty() { return Ok(0.0); }
	let here = space.count(&tmpl("Character", obj! { "charId" => j::at(k, "owner").clone() }), Some(txn)).await? > 0.0;
	let to = if here { j::s(k, "owner").to_owned() } else { format!("est-{care_id}") };
	let mut n = 0.0;
	for it in &coins {
		let Some(e) = space.take_if_exists(&tmpl("Item", obj! { "itemId" => j::at(it, "itemId").clone(), "location" => care_id }), NO_WAIT, Some(txn)).await? else { continue };
		space.write(&moved(&e, &to), Some(txn), FOREVER).await?;
		n += 1.0;
	}
	if n > 0.0 && !here { space.write(&tmpl("Estate", obj! { "estateId" => to.as_str(), "accountId" => j::at(k, "accountId").clone(), "ownerName" => j::at(k, "ownerName").clone(), "room" => j::at(k, "room").clone(), "name" => "Pflegeauftrag", "untilWorldMs" => kept + j::no(j::at(w, "building"), "estateWorldMs").unwrap_or(30.0 * DAY) }), Some(txn), FOREVER).await?; }
	Ok(n)
}
async fn tell(space: &Space, txn: &str, k: &Json, to: &str, text: &str) -> Result<()> {
	to_player(space, &obj! { "room" => j::at(k, "room").clone(), "to" => to, "kind" => "info", "text" => text, "from" => "Pflegeauftrag", "fromId" => "care", "at" => time_now() }, Some(txn)).await
}
fn what_of(w: &Json, k: &Json) -> String {
	let mut l = Vec::new();
	if j::b(k, "beds") { l.push("Beete".to_owned()); }
	if j::b(k, "herds") { l.push("Tiere".to_owned()); }
	if j::b(k, "guards") { l.push("Hund und Katze".to_owned()); }
	if let Some(s) = j::opt(k, "slaughter") { let n = j::n(s, "count"); let kind = kind_by(w, j::s(s, "kind")); l.push(format!("schlachten: {} {}", nt(n), kind.map_or_else(|| "undefined".to_owned(), |x| txt(j::at(x, if n == 1.0 { "name" } else { "plural" }))))); }
	l.join(", ")
}
fn line_of(k: &Json) -> String { format!("{}: {}; noch {} zu je {}", txt(j::at(k, "ownerName")), txt(j::at(k, "what")), days_word(j::n(k, "left")), coins_word(j::n(k, "pay"))) }
async fn all(c: &Ctx) -> Result<Vec<Json>> {
	let mut l: Vec<Json> = c.space.read_all(&obj! { "type" => "Care" }, c.txn()).await?.iter().map(|e| fields(e).clone()).collect();
	l.sort_by(|a, b| j::n(a, "at").total_cmp(&j::n(b, "at")).then_with(|| js::locale_compare(j::s(a, "careId"), j::s(b, "careId"))));
	Ok(l)
}
async fn take_care(c: &Ctx, k: &Json) -> Result<Json> {
	match c.space.take_if_exists(&tmpl("Care", obj! { "careId" => j::at(k, "careId").clone() }), 5_000.0, c.txn()).await? { Some(e) => Ok(fields(&e).clone()), None => refuse("Dieser Pflegeauftrag ist gerade nicht greifbar; bitte noch einmal.") }
}
async fn put_care(space: &Space, txn: &str, k: &Json) -> Result<()> { space.write(&tmpl("Care", k.clone()), Some(txn), FOREVER).await.map(|_| ()) }
fn is_worker(k: &Json, me: &str) -> bool { j::so(k, "worker") == Some(me) }

const OFFER_USAGE: &str = "So geht es: pflegeauftrag biete 7 tage für 6, dazu wenn du willst „nur beete“, „nur tiere“ oder „nur hund“, „schlachte 2 hühner“ und „sofort“.";
async fn offer(c: &mut Ctx, d: &Json, arg: &str) -> Result<()> {
	let w = c.world.clone();
	let Some(account) = c.account.clone().filter(|a| !j::b(a, "guest")) else { return refuse("Gäste vergeben keine Pflegeaufträge; registriere dich dafür.") };
	if !human(c) { return refuse("Pflegeaufträge vergeben nur Menschen."); }
	let Some(m) = js::caps(&js::re(r"^(\d+)\s*(?:tage?n?|days?)\s+(?:für|fuer|for|zu|je)\s+(?:je\s+)?(\d+)(?:\s*(?:münzen?|muenzen?|coins?))?(.*)$", "i"), js::trim(arg)) else { return not_understood(OFFER_USAGE) };
	let (days, pay) = (js::to_number(m[1].as_deref().unwrap_or("")), js::to_number(m[2].as_deref().unwrap_or("")));
	let mut rest = js::trim(m[3].as_deref().unwrap_or("")).to_owned();
	let (max_days, max_coins) = (j::n(d, "maxDays"), j::n(d, "maxCoins"));
	if days < 1.0 || days > max_days { return refuse(format!("Ein Pflegeauftrag geht über 1 bis {} Tage.", nt(max_days))); }
	if pay < 1.0 || days * pay > max_coins { return refuse(format!("Der Lohn ist mindestens eine Münze am Tag und zusammen höchstens {}.", coins_word(max_coins))); }
	let now = js::re(r"(?:^|\s)(?:sofort|now)\b", "i").test(&rest);
	rest = js::trim(&js::re(r"(?:^|\s)(?:sofort|now)\b", "gi").replace(&rest, " ")).to_owned();
	let mut slaughter = Json::Null;
	if let Some(cut) = js::caps(&js::re(r"(?:^|\s)(?:und\s+)?(?:schlachte|schlachten|slaughter)\s+(\d+)\s+(\S+)", "i"), &rest) {
		let word = cut[2].clone().unwrap_or_default();
		let said = stem(&word);
		let n = js::to_number(cut[1].as_deref().unwrap_or(""));
		let kind = j::a(j::at(&w, "animals"), "kinds").iter().find(|x| {
			let own = [j::s(x, "key"), j::s(x, "name"), j::s(x, "plural")];
			own.iter().copied().chain(j::by(j::a(&w, "prototypes"), "key", j::s(x, "proto")).map_or_else(Vec::new, |p| j::strs(j::a(p, "aliases")))).any(|a| stem(a) == said)
		});
		let Some(kind) = kind.filter(|x| !j::a(x, "slaughter").is_empty() && n >= 1.0) else { return refuse(format!("„{}“ wird nicht geschlachtet.", js::slice16(&word, 0, Some(30)))) };
		slaughter = obj! { "kind" => j::at(kind, "key").clone(), "count" => n.min(20.0) };
		rest = js::trim(&rest.replacen(cut[0].as_deref().unwrap_or(""), " ", 1)).to_owned();
	}
	let only = js::caps(&js::re(r"^(?:nur|only)\s+(?:(beete?|beds?)|(tiere?|animals?)|(hund|katze|wachen?|dog|cat))$", "i"), &rest);
	if !rest.is_empty() && only.is_none() { return not_understood(OFFER_USAGE); }
	let said = |i: usize| only.as_ref().is_none_or(|o| o[i].is_some());
	let cuts = !slaughter.is_null();
	let (beds, herds, guards) = (said(1), said(2) || cuts, said(2) || said(3));
	let account_id = j::at(&account, "accountId").clone();
	if all(c).await?.iter().any(|k| *j::at(k, "accountId") == account_id) { return refuse("Du hast in dieser Gegend schon einen Pflegeauftrag; „pflegeauftrag ab“ beendet ihn."); }
	let g = goods_of(&c.space, &w, &obj! { "accountId" => account_id.clone(), "beds" => beds, "herds" => herds, "guards" => guards }, c.txn()).await?;
	let (beds, herds, guards) = (beds && !g.beds.is_empty(), herds && !g.houses.is_empty(), guards && !g.guards.is_empty());
	if !beds && !herds && !guards { return refuse("In dieser Gegend hast du nichts, was gepflegt werden könnte."); }
	let currency = j::s(&w, "currency").to_owned();
	let purse: Vec<Json> = inventory(c).await?.iter().map(fields).filter(|f| j::s(f, "proto") == currency).cloned().collect();
	if (purse.len() as f64) < days * pay { return refuse(format!("Dafür brauchst du {}; sie liegen beim Auftrag und werden Tag für Tag ausgezahlt.", coins_word(days * pay))); }
	let kept = decay_now_of(&c.space, c.txn()).await?;
	let me = c.char_id().to_owned();
	let care_id = format!("care-{}", hex(&random_bytes(6)));
	let mut k = obj! { "careId" => care_id.as_str(), "room" => c.room(), "owner" => me.as_str(), "ownerName" => j::at(&c.actor, "name").clone(), "accountId" => account_id, "beds" => beds, "herds" => herds, "guards" => guards };
	if cuts { j::set(&mut k, "slaughter", slaughter); }
	let what = what_of(&w, &k);
	for (key, v) in [("what", Json::from(what.as_str())), ("days", Json::from(days)), ("left", Json::from(days)), ("pay", Json::from(pay)), ("lastDay", Json::from(0.0)), ("dueWorldMs", Json::from(kept + if now { 0.0 } else { j::n(d, "waitMs") })), ("untilWorldMs", Json::from(kept + (days + j::n(d, "graceDays")) * DAY)), ("at", Json::from(time_now()))] { j::set(&mut k, key, v); }
	for f in purse.iter().take((days * pay) as usize) { move_item(c, f, &me, &care_id, &[]).await?; }
	put_care(&c.space, &c.txn, &k).await?;
	let text = format!("{} sucht Pflege für {} zu je {}: {what}.", txt(j::at(&c.actor, "name")), days_word(days), coins_word(pay));
	msg(c, "*", "info", &text, info()).await?;
	let helper = txt(j::at(d, "helper"));
	let hint = if pay >= j::n(d, "helperPay") { format!("Findet sich niemand, übernimmt {helper} den Auftrag{}.", if now { " gleich" } else { "" }) } else { format!("{helper} springt erst ab {} am Tag ein.", coins_word(j::n(d, "helperPay"))) };
	msg(c, &me, "info", &format!("Futter kommt aus deinen Truhen, Ernte und Erträge gehen hinein{}. {hint}", if g.chests.is_empty() { "; du hast hier aber noch keine Truhe" } else { "" }), info()).await
}

struct Settled { paid: f64, ended: bool }
/// `settleDay`: a day is done: its wage is paid (the helper's leaves the world), the days left go down, the last ends it.
async fn settle_day(space: &Space, txn: &str, w: &Json, k: &mut Json, kept: f64) -> Result<Settled> {
	let care_id = j::s(k, "careId").to_owned();
	let worker = j::so(k, "worker").map(str::to_owned);
	let mut paid = 0.0;
	for it in items_at(space, &care_id, txn).await?.iter().take(j::n(k, "pay") as usize) {
		let Some(e) = space.take_if_exists(&tmpl("Item", obj! { "itemId" => j::at(it, "itemId").clone(), "location" => care_id.as_str() }), NO_WAIT, Some(txn)).await? else { continue };
		if let Some(wk) = &worker { space.write(&moved(&e, wk), Some(txn), FOREVER).await?; }
		paid += 1.0;
	}
	let left = j::n(k, "left") - 1.0;
	j::set(k, "left", left);
	j::set(k, "lastDay", kept);
	j::set(k, "dueWorldMs", kept + j::n(j::at(w, "care"), "missMs"));
	if let (Some(_), Some(acc)) = (&worker, j::so(k, "workerAccount")) {
		credit_for(space, Some(txn), acc, j::at(k, "workerName"), "pflege", 2.0).await?;
		credit_for(space, Some(txn), j::s(k, "accountId"), j::at(k, "ownerName"), "lohn", 2.0).await?;
	}
	let ended = left <= 0.0;
	if ended { refund(space, txn, w, k, kept).await?; }
	Ok(Settled { paid, ended })
}
fn day_text(k: &Json, did: &[String], lacks: &[String]) -> String {
	let (days, left) = (j::n(k, "days"), j::n(k, "left"));
	format!("{} hat heute nach deinem Hof gesehen (Tag {} von {}){}.{}{}", txt(j::at(k, "workerName")), nt(days - left), nt(days), if did.is_empty() { String::new() } else { format!(": {}", did.join(", ")) }, if lacks.is_empty() { String::new() } else { format!(" Es fehlte: {}.", lacks.join(", ")) }, if left <= 0.0 { " Damit ist der Pflegeauftrag erfüllt." } else { "" })
}

async fn work(c: &mut Ctx) -> Result<()> {
	let w = c.world.clone();
	let d = j::at(&w, "care").clone();
	let me = c.char_id().to_owned();
	let mine: Vec<Json> = all(c).await?.into_iter().filter(|k| is_worker(k, &me)).collect();
	if mine.is_empty() { return refuse("Du hast in dieser Gegend keinen Pflegeauftrag übernommen. An den Märkten hängen sie aus („pflegeauftrag“)."); }
	let kept = decay_now_of(&c.space, c.txn()).await?;
	let mut lines: Vec<String> = Vec::new();
	let (mut any, mut busy) = (false, false);
	let room = c.room().to_owned();
	for m in &mine {
		// one yard a command: each is as much as a transaction holds
		if busy { lines.push(format!("Für {} tippe „pflegeauftrag arbeite“ noch einmal.", txt(j::at(m, "ownerName")))); continue; }
		let mut k = take_care(c, m).await?;
		let r = care_room(&c.space, &c.txn, &w, &mut k, &room).await?;
		if !r.any { put_care(&c.space, &c.txn, &k).await?; continue; }
		any = true;
		busy = !r.did.is_empty();
		let owner = txt(j::at(&k, "ownerName"));
		if busy { let text = format!("{} sieht nach dem Hof von {owner}: {}.", txt(j::at(&c.actor, "name")), r.did.join(", ")); msg(c, "*", "emote", &text, info()).await?; }
		if !r.lacks.is_empty() { lines.push(format!("Bei {owner} fehlt: {}. Das ist nicht deine Schuld; {owner} erfährt es.", r.lacks.join(", "))); }
		let open = care_open(&c.space, &w, &k, c.txn()).await?;
		let last = j::n(&k, "lastDay");
		if !open.is_empty() { lines.push(format!("Für {owner} ist noch etwas zu tun: {}.", room_names(&w, &open))); }
		else if last != 0.0 && kept - last < j::n(&d, "dayMs") { lines.push(format!("Bei {owner} ist für heute alles getan; der nächste Lohn kommt morgen.")); }
		else {
			// the work and the wage are both as much as a transaction holds: the wage is the character's next command
			let list = |l: &[String]| Json::Array(l.iter().map(|x| Json::from(x.as_str())).collect());
			j::set(&mut k, "seen", obj! { "at" => kept, "did" => list(&r.did), "lacks" => list(&r.lacks) });
			go_on(c, "pflegeauftrag lohn").await?;
		}
		put_care(&c.space, &c.txn, &k).await?;
	}
	if !any {
		let mut l = Vec::new();
		for k in &mine { l.push(format!("{} ({})", txt(j::at(k, "ownerName")), room_names(&w, &care_rooms(&c.space, &w, k).await?))); }
		return refuse(format!("Hier steht nichts, was du pflegst. Geh zu: {}.", l.join("; ")));
	}
	if lines.is_empty() { return Ok(()); }
	msg(c, &me, "info", &lines.join("\n"), info()).await
}
/// `wages`: pays the days whose work the visit before finished; `arbeite` sends it.
async fn wages(c: &mut Ctx) -> Result<()> {
	let w = c.world.clone();
	let me = c.char_id().to_owned();
	let kept = decay_now_of(&c.space, c.txn()).await?;
	let Some(m) = all(c).await?.into_iter().find(|k| is_worker(k, &me) && j::b(k, "seen")) else { return refuse("Erst die Arbeit: „pflegeauftrag arbeite“ auf dem Hof, den du pflegst.") };
	let mut k = take_care(c, &m).await?;
	let Some(seen) = j::opt(&k, "seen").cloned().filter(|_| is_worker(&k, &me)) else { return refuse("Dieser Pflegeauftrag ist gerade nicht greifbar; bitte noch einmal.") };
	k = j::without(&k, "seen");
	let s = settle_day(&c.space, &c.txn, &w, &mut k, kept).await?;
	let list = |f: &str| j::strs(j::a(&seen, f)).into_iter().map(str::to_owned).collect::<Vec<_>>();
	tell(&c.space, &c.txn, &k, j::s(&k, "owner"), &day_text(&k, &list("did"), &list("lacks"))).await?;
	if !s.ended { put_care(&c.space, &c.txn, &k).await?; }
	msg(c, &me, "info", &format!("Der Tag bei {} ist geschafft: Du bekommst {}.{}", txt(j::at(&k, "ownerName")), coins_word(s.paid), if s.ended { " Der Pflegeauftrag ist erfüllt, danke!".to_owned() } else { format!(" Es bleiben {}.", days_word(j::n(&k, "left"))) }), info()).await
}

/// `pflegeauftrag`.
pub async fn pflegeauftrag(c: &mut Ctx, arg: &str) -> Result<()> {
	let w = c.world.clone();
	let Some(d) = j::opt(&w, "care").filter(|_| j::opt(&w, "garden").is_some()).cloned() else { return refuse("In dieser Welt gibt es keine Pflegeaufträge.") };
	let parts: Vec<String> = js::re(r"\s+", "").split(js::trim(arg)).into_iter().map(|p| p.unwrap_or("").to_owned()).collect();
	let word = parts.first().cloned().unwrap_or_default();
	let rest = parts.get(1..).unwrap_or(&[]).to_vec();
	let me = c.char_id().to_owned();
	let account_id = c.account.as_ref().map(|a| j::at(a, "accountId").clone());
	let board = j::strs(j::a(j::at(&w, "market"), "rooms")).contains(&c.room());
	let everything = all(c).await?;
	let here: Vec<&Json> = everything.iter().filter(|k| !j::b(k, "worker") && !j::b(k, "helper") && j::s(k, "room") == c.room()).collect();
	let own: Vec<&Json> = everything.iter().filter(|k| account_id.as_ref() == Some(j::at(k, "accountId"))).collect();
	let taken: Vec<&Json> = everything.iter().filter(|k| is_worker(k, &me)).collect();
	let is = |p: &'static str| js::re(p, "i").test(&word);
	if word.is_empty() {
		let mut lines: Vec<String> = Vec::new();
		if board { if here.is_empty() { lines.push("Gerade sucht hier niemand Pflege.".into()); } else { lines.push("Gesucht wird Pflege („pflegeauftrag nimm <nr>“):".into()); lines.extend(here.iter().enumerate().map(|(i, k)| format!("  {}. {}", i + 1, line_of(k)))); } }
		for k in &own { lines.push(format!("Dein Auftrag: {}; noch {}, {}.", txt(j::at(k, "what")), days_word(j::n(k, "left")), if j::b(k, "workerName") { format!("es kümmert sich {}", txt(j::at(k, "workerName"))) } else { "noch hat ihn niemand übernommen".into() })); }
		for k in &taken { lines.push(format!("Du pflegst für {}: {}; noch {}. Orte: {} („pflegeauftrag arbeite“ dort).", txt(j::at(k, "ownerName")), txt(j::at(k, "what")), days_word(j::n(k, "left")), room_names(&w, &care_rooms(&c.space, &w, k).await?))); }
		if !board && own.is_empty() && taken.is_empty() { lines.push("Pflegeaufträge hängen an den Märkten. „pflegeauftrag biete 7 tage für 6“ vergibt dort einen.".into()); }
		return msg(c, &me, "info", &lines.join("\n"), info()).await;
	}
	if is(r"^(?:arbeite|arbeiten|versorge|work)$") { return work(c).await; }
	if is(r"^(?:lohn|wage)$") { return wages(c).await; }
	if is(r"^(?:biete|suche|vergib|offer)$") {
		if !board { return refuse("Pflegeaufträge vergibst du an einem Markt."); }
		return offer(c, &d, &rest.join(" ")).await;
	}
	let nr = rest.first().map_or(f64::NAN, |s| js::to_number(s));
	if is(r"^(?:nimm|take)$") {
		let Some(account_id) = account_id.filter(|_| c.account.as_ref().is_some_and(|a| !j::b(a, "guest"))) else { return refuse("Gäste übernehmen keine Pflegeaufträge; registriere dich dafür.") };
		let k0 = if nr >= 1.0 && nr.fract() == 0.0 { here.get(nr as usize - 1) } else { None };
		let Some(k0) = k0 else { return refuse("Diese Nummer hängt hier nicht. „pflegeauftrag“ zeigt, was aushängt.") };
		if *j::at(k0, "accountId") == account_id { return refuse("Das ist dein eigener Pflegeauftrag."); }
		if taken.len() as f64 >= j::n(&d, "maxTaken") { return refuse(format!("Mehr als {} Höfe pflegt niemand zugleich.", nt(j::n(&d, "maxTaken")))); }
		let mut k = take_care(c, k0).await?;
		if j::b(&k, "worker") || j::b(&k, "helper") { return refuse("Zu spät – den hat gerade jemand übernommen."); }
		let name = j::at(&c.actor, "name").clone();
		let due = decay_now_of(&c.space, c.txn()).await? + j::n(&d, "missMs");
		for (key, v) in [("worker", Json::from(me.as_str())), ("workerName", name.clone()), ("workerAccount", account_id), ("dueWorldMs", Json::from(due))] { j::set(&mut k, key, v); }
		put_care(&c.space, &c.txn, &k).await?;
		tell(&c.space, &c.txn, &k, j::s(&k, "owner"), &format!("{} übernimmt deinen Pflegeauftrag.", txt(&name))).await?;
		let rooms = room_names(&w, &care_rooms(&c.space, &w, &k).await?);
		return msg(c, &me, "info", &format!("Du pflegst ab jetzt den Hof von {}: {}. Geh einmal am Tag hin und tippe dort „pflegeauftrag arbeite“: {rooms}. Futter liegt in den Truhen, den Lohn ({}) gibt es für jeden Tag.", txt(j::at(&k, "ownerName")), txt(j::at(&k, "what")), coins_word(j::n(&k, "pay"))), info()).await;
	}
	if is(r"^(?:aufgeben|abandon)$") {
		let i = (if nr.is_nan() || nr == 0.0 { 1.0 } else { nr } - 1.0).max(0.0);
		let Some(k0) = taken.get(i as usize).filter(|_| i.fract() == 0.0) else { return refuse("Du hast in dieser Gegend keinen Pflegeauftrag übernommen.") };
		let mut k = take_care(c, k0).await?;
		let due = decay_now_of(&c.space, c.txn()).await? + j::n(&d, "waitMs");
		reopen(&c.space, &c.txn, &mut k, due).await?;
		tell(&c.space, &c.txn, &k, j::s(&k, "owner"), &format!("{} gibt deinen Pflegeauftrag zurück; er hängt wieder aus.", txt(j::at(&c.actor, "name")))).await?;
		return msg(c, &me, "info", &format!("Du gibst den Pflegeauftrag von {} zurück.", txt(j::at(&k, "ownerName"))), info()).await;
	}
	if is(r"^(?:ab|beenden|zurück|zurueck|cancel)$") {
		let Some(k0) = own.first() else { return refuse("Du hast in dieser Gegend keinen Pflegeauftrag.") };
		let k = take_care(c, k0).await?;
		let kept = decay_now_of(&c.space, c.txn()).await?;
		let back = refund(&c.space, &c.txn, &w, &k, kept).await?;
		if let Some(wk) = j::so(&k, "worker") { tell(&c.space, &c.txn, &k, wk, &format!("{} ist wieder da und beendet den Pflegeauftrag. Danke für deine Hilfe!", txt(j::at(&k, "ownerName")))).await?; }
		return msg(c, &me, "info", &format!("Dein Pflegeauftrag ist beendet; du bekommst {} zurück.", coins_word(back)), info()).await;
	}
	not_understood("So geht es: pflegeauftrag, pflegeauftrag biete <n> tage für <n>, pflegeauftrag nimm <nr>, pflegeauftrag arbeite, pflegeauftrag aufgeben, pflegeauftrag ab.")
}

async fn reopen(space: &Space, txn: &str, k: &mut Json, due: f64) -> Result<()> {
	for f in ["worker", "workerName", "workerAccount", "seen"] { *k = j::without(k, f); }
	j::set(k, "dueWorldMs", due);
	put_care(space, txn, k).await
}

/// Takes the contract in a transaction of its own and commits what `fn` did with it; false: nothing, and it is aborted.
async fn within<'a, F, Fut>(space: &'a Space, care_id: &'a str, run: F) -> Result<f64> where F: FnOnce(String, Json) -> Fut, Fut: std::future::Future<Output = Result<bool>> + 'a {
	let txn = space.create_transaction(10_000.0).await?;
	let r: Result<bool> = async {
		let Some(e) = space.take_if_exists(&tmpl("Care", obj! { "careId" => care_id }), NO_WAIT, Some(&txn)).await? else { return Ok(false) };
		run(txn.clone(), fields(&e).clone()).await
	}.await;
	match r {
		Ok(true) => { space.commit(&txn).await?; Ok(1.0) }
		Ok(false) => { space.abort(&txn).await?; Ok(0.0) }
		Err(e) => { let _ = space.abort(&txn).await; Err::<f64, Error>(e) }
	}
}

/// `careTick`: the contracts' recurring job (in "garden").
pub async fn care_tick(space: &Space, w: &Json) -> Result<f64> {
	let Some(d) = j::opt(w, "care").filter(|_| j::opt(w, "garden").is_some()) else { return Ok(0.0) };
	let kept = decay_now_of(space, None).await?;
	let mut done = 0.0;
	for e in space.read_all(&obj! { "type" => "Care" }, None).await? {
		let k0 = fields(&e).clone();
		let id = j::s(&k0, "careId").to_owned();
		let (worker, helper, due, last) = (j::b(&k0, "worker"), j::b(&k0, "helper"), j::n(&k0, "dueWorldMs"), j::n(&k0, "lastDay"));
		if j::n(&k0, "untilWorldMs") <= kept {
			done += within(space, &id, |txn, k| async move {
				let back = refund(space, &txn, w, &k, kept).await?;
				tell(space, &txn, &k, j::s(&k, "owner"), &format!("Dein Pflegeauftrag ist abgelaufen; {} bekommst du zurück.", coins_word(back))).await?;
				Ok(true)
			}).await?;
		} else if worker && due <= kept {
			done += within(space, &id, |txn, mut k| async move {
				let Some(wk) = j::so(&k, "worker").map(str::to_owned).filter(|_| j::n(&k, "dueWorldMs") <= kept) else { return Ok(false) };
				tell(space, &txn, &k, &wk, &format!("Du warst lange nicht auf dem Hof von {}; der Pflegeauftrag hängt wieder aus.", txt(j::at(&k, "ownerName")))).await?;
				reopen(space, &txn, &mut k, kept).await?;
				Ok(true)
			}).await?;
		} else if !worker && !helper && j::n(&k0, "pay") >= j::n(d, "helperPay") && due <= kept {
			done += within(space, &id, |txn, mut k| async move {
				if j::b(&k, "worker") || j::b(&k, "helper") { return Ok(false); }
				j::set(&mut k, "helper", true);
				j::set(&mut k, "workerName", j::at(d, "helper").clone());
				put_care(space, &txn, &k).await?;
				tell(space, &txn, &k, j::s(&k, "owner"), &format!("{} übernimmt deinen Pflegeauftrag.", txt(j::at(d, "helper")))).await?;
				Ok(true)
			}).await?;
		} else if helper && (last == 0.0 || kept - last >= DAY) {
			// a room a transaction, then the day
			let seen = std::cell::RefCell::new((Vec::<String>::new(), Vec::<String>::new()));
			let seen = &seen;
			for room in care_rooms(space, w, &k0).await? {
				done += within(space, &id, |txn, mut k| async move {
					let r = care_room(space, &txn, w, &mut k, &room).await?;
					{ let mut s = seen.borrow_mut(); s.0.extend(r.did); for x in r.lacks { add(&mut s.1, x); } }
					put_care(space, &txn, &k).await?;
					Ok(true)
				}).await?;
			}
			let (did, lacks) = seen.borrow().clone();
			let (did, lacks) = (&did, &lacks);
			done += within(space, &id, |txn, mut k| async move {
				let last = j::n(&k, "lastDay");
				if !j::b(&k, "helper") || (last != 0.0 && kept - last < DAY) { return Ok(false); } // another worker of the world paid it
				let s = settle_day(space, &txn, w, &mut k, kept).await?;
				tell(space, &txn, &k, j::s(&k, "owner"), &day_text(&k, did, lacks)).await?;
				if !s.ended { put_care(space, &txn, &k).await?; }
				Ok(true)
			}).await?;
		}
	}
	Ok(done)
}
