//! The meadow's animals (`server/engine/commands/meadow.ts`): they settle in a place where someone made them a home and
//! leave a while after it is gone; they keep pests off the beds, pollinate, or keep the mice away. `wiese`, `beobachte`.
use phi_json::{obj, Json};

use super::build::{dist_to, give_back, no_article, Rect};
use super::nature::note_nature;
use super::wild::beside;
use crate::clock::{decay_now_of, world_now_of};
use crate::context::{msg, msg_transient, room_of, Ctx, MsgOpts};
use crate::deeds::credit_for;
use crate::fire::key_text;
use crate::j;
use crate::js;
use crate::source::{hex, random, random_bytes, time_now};
use crate::world::walkable;
use crate::space::{fields, not_understood, refuse, tmpl, Error, Result, Space, FOREVER, NO_WAIT};

fn txt(v: &Json) -> String { key_text(v) }
fn nt(n: f64) -> String { phi_json::number_text(n) }
fn cap(t: &str) -> String { let mut ch = t.chars(); ch.next().map_or_else(String::new, |f| f.to_uppercase().collect::<String>() + ch.as_str()) }
fn rect(f: &Json) -> Rect { Rect { x: j::n(f, "x"), y: j::n(f, "y"), w: j::n(f, "w"), h: j::n(f, "h") } }
fn cell(m: &Json) -> Rect { Rect { x: j::n(m, "x"), y: j::n(m, "y"), w: 1.0, h: 1.0 } }

struct Seen { beds: Vec<Json>, trees: Vec<Json>, fields: Vec<Json>, buildings: Vec<Json>, /** the places of the common goal that are freed */ open: Vec<String>, /** what stands for such a place among the homes */ place: Json }

/// `homes`: what of a place counts for a need (a bed as often as plants in it count).
fn homes<'a>(w: &Json, n: &Json, room: &str, s: &'a Seen) -> Vec<&'a Json> {
	let what = j::s(n, "what");
	let of = j::ao(n, "of").map(|l| l.iter().map(txt).collect::<Vec<String>>());
	let any = |k: &str| of.as_ref().is_none_or(|l| l.iter().any(|x| x == k));
	let here = |f: &&Json| j::s(f, "room") == room;
	match what {
		"tree" | "shrub" => s.trees.iter().filter(here).filter(|t| {
			let bush = j::by(j::a(j::at(w, "trees"), "sorts"), "key", j::s(t, "sort")).is_some_and(|x| j::b(x, "bush"));
			j::n(t, "stage") == 2.0 && bush == (what == "shrub") && any(j::s(t, "sort"))
		}).collect(),
		"building" => s.buildings.iter().filter(here).filter(|b| of.is_some() && any(j::s(b, "plan"))).collect(),
		"place" => if of.is_some() && any(room) && s.open.iter().any(|r| r == room) { vec![&s.place] } else { Vec::new() },
		"wild" => if of.is_some() && any(room) { vec![&s.place] } else { Vec::new() },
		"fallow" => s.fields.iter().filter(here).filter(|f| j::s(f, "stage") == "brach").collect(),
		_ => {
			let counts = |p: &Json| {
				let (sort, stage) = (j::s(p, "sort"), j::n(p, "stage"));
				if what == "flower" { stage == 2.0 && j::by(j::a(j::at(w, "garden"), "sorts"), "key", sort).is_some_and(|x| j::s(x, "kind") == "zier") } else { (stage == 1.0 || stage == 2.0) && any(sort) }
			};
			s.beds.iter().filter(here).flat_map(|b| j::a(b, "plants").iter().filter(|p| counts(p)).map(move |_| b).collect::<Vec<_>>()).collect()
		}
	}
}
/// `homeOf`: the pieces a kind lives by in a place; None when a need is not met.
fn home_of<'a>(w: &Json, k: &Json, room: &str, s: &'a Seen) -> Option<Vec<&'a Json>> {
	let mut out = Vec::new();
	for n in j::a(k, "needs") {
		let h = homes(w, n, room, s);
		let count = j::n(n, "count") as usize;
		if h.len() < count { return None; }
		out.extend(h.into_iter().take(count));
	}
	Some(out)
}

/// `somewhere`: a cell of a place to live beside, any of its land.
fn somewhere(w: &Json, room: &str, grass: bool) -> Rect {
	let ground: Vec<String> = j::by(j::ao(w, "allRooms").unwrap_or(j::a(w, "rooms")), "roomId", room).map_or_else(Vec::new, |r| j::a(r, "ground").iter().map(txt).collect());
	let mut land = Vec::new();
	for (y, row) in ground.iter().enumerate() { for (x, t) in row.chars().enumerate() { if walkable(w, &ground, x as f64, y as f64) && (!grass || t == ',') { land.push((x as f64, y as f64)); } } }
	let i = (random() * land.len() as f64).floor() as usize % land.len().max(1);
	let (x, y) = land.get(i).copied().unwrap_or((0.0, 0.0));
	Rect { x, y, w: 1.0, h: 1.0 }
}
/// `lakeCells`: the cells of a place's lakes (water the sea at the rim does not reach) no farther than `reach` from land.
fn lake_cells(w: &Json, room: &str, reach: i64) -> Vec<(f64, f64)> {
	let ground: Vec<String> = j::by(j::a(w, "rooms"), "roomId", room).map_or_else(Vec::new, |r| j::a(r, "ground").iter().map(txt).collect());
	let (h, wide) = (ground.len() as i64, ground.first().map_or(0, |r| r.chars().count()) as i64);
	let land: Vec<bool> = (0..h * wide).map(|i| walkable(w, &ground, (i % wide) as f64, (i / wide) as f64)).collect();
	let inside = |x: i64, y: i64| x >= 0 && y >= 0 && x < wide && y < h;
	let mut sea = vec![false; land.len()];
	let mut todo: Vec<(i64, i64)> = (0..wide).flat_map(|x| [(x, 0), (x, h - 1)]).chain((0..h).flat_map(|y| [(0, y), (wide - 1, y)])).collect();
	while let Some((x, y)) = todo.pop() {
		if !inside(x, y) || land[(y * wide + x) as usize] || sea[(y * wide + x) as usize] { continue; }
		sea[(y * wide + x) as usize] = true;
		todo.extend([(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)]);
	}
	let near = |x: i64, y: i64| (-reach..=reach).any(|dy| (-reach..=reach).any(|dx| inside(x + dx, y + dy) && land[((y + dy) * wide + x + dx) as usize]));
	(0..h * wide).filter(|i| !land[*i as usize] && !sea[*i as usize] && near(i % wide, i / wide)).map(|i| ((i % wide) as f64, (i / wide) as f64)).collect()
}
/// `kindsOf`: the kinds one may meet in a place: those of the island in the fog only there.
fn kinds_of(d: &Json, room: &str) -> Vec<Json> { j::a(d, "kinds").iter().filter(|k| j::a(k, "needs").iter().all(|n| !matches!(j::s(n, "what"), "place" | "wild") || j::strs(j::a(n, "of")).contains(&room))).cloned().collect() }
fn is_wild(k: &Json) -> bool { j::a(k, "needs").iter().any(|n| j::s(n, "what") == "wild") }
/// `isNight`: dark enough for what shines, from nine in the evening to four.
fn is_night(world_ms: f64) -> bool { let h = crate::worldtime::calendar(world_ms).1; h >= 21.0 || h < 4.0 }

async fn tell(space: &Space, lease_ms: f64, room: &str, text: &str, txn: &str) -> Result<()> {
	let m = obj! { "room" => room, "to" => "*", "kind" => "world", "text" => text, "from" => "", "at" => time_now() };
	space.write_with(&obj! { "type" => "Msg", "fields" => m }, Some(txn), lease_ms, msg_transient(space, "*", "world").await).await?;
	Ok(())
}
async fn meadow_in(space: &Space, room: Option<&str>) -> Result<Vec<Json>> {
	let t = match room { Some(r) => tmpl("Meadow", obj! { "room" => r }), None => obj! { "type" => "Meadow" } };
	Ok(space.read_all(&t, None).await?.iter().map(|e| fields(e).clone()).collect())
}
async fn done(space: &Space, txn: &str, r: Result<bool>) -> Result<bool> {
	match r {
		Ok(true) => { space.commit(txn).await?; Ok(true) }
		Ok(false) => { space.abort(txn).await?; Ok(false) }
		Err(e) => { let _ = space.abort(txn).await; if e.is_unique_refusal() { Ok(false) } else { Err(e) } }
	}
}

/// `meadowTick`: who has a home comes now and then, who lost it leaves after a while.
pub async fn meadow_tick(space: &Space, w: &Json, lease_ms: f64) -> Result<(f64, f64)> {
	let Some(d) = j::opt(w, "meadow") else { return Ok((0.0, 0.0)) };
	let all = |ty: &'static str| async move { Ok::<_, Error>(space.read_all(&obj! { "type" => ty }, None).await?.iter().map(|e| fields(e).clone()).collect::<Vec<Json>>()) };
	let s = Seen { beds: all("Bed").await?, trees: all("Tree").await?, fields: all("Field").await?, buildings: all("Building").await?, place: obj! { "x" => -1.0, "y" => -1.0, "w" => 1.0, "h" => 1.0, "accountId" => "npc-", "ownerName" => "" }, open: {
		let done = all("GoalDone").await?;
		j::a(w, "rooms").iter().filter(|r| j::so(r, "goal").is_some_and(|g| done.iter().any(|d| j::s(d, "part") == g))).map(|r| j::s(r, "roomId").to_owned()).collect()
	} };
	let live = meadow_in(space, None).await?;
	let kept = decay_now_of(space, None).await?;
	let night = is_night(world_now_of(space, None).await?);
	let kinds = j::a(d, "kinds");
	let (mut came, mut left) = (0.0, 0.0);
	for m in &live {
		let k = j::by(kinds, "key", j::s(m, "kind"));
		let home = k.is_some_and(|k| home_of(w, k, j::s(m, "room"), &s).is_some());
		let until = j::no(m, "untilWorldMs");
		if let Some(v) = k.and_then(|k| j::opt(k, "visit")).filter(|v| j::truthy(v)) {
			// one that only passes: gone when its time is up, or with the dark
			if until.unwrap_or(0.0) <= kept || (j::b(v, "night") && !night) {
				let txn = space.create_transaction(10_000.0).await?;
				let r = space.take_if_exists(&tmpl("Meadow", obj! { "meadowId" => j::at(m, "meadowId").clone() }), NO_WAIT, Some(&txn)).await.map(|e| e.is_some());
				if done(space, &txn, r).await? { left += 1.0; }
			}
			continue;
		}
		let goes = !home && until.is_some_and(|u| u <= kept);
		if !(goes || (home && until.is_some()) || (!home && until.is_none())) { continue; }
		let txn = space.create_transaction(10_000.0).await?;
		let r: Result<bool> = async {
			if space.take_if_exists(&tmpl("Meadow", obj! { "meadowId" => j::at(m, "meadowId").clone() }), NO_WAIT, Some(&txn)).await?.is_none() { return Ok(false); }
			if goes {
				if let Some(k) = k { tell(space, lease_ms, j::s(m, "room"), &format!("{} zieht weiter und sucht anderswo: {}.", cap(j::s(k, "the")), j::s(k, "wish")), &txn).await?; }
				return Ok(true);
			}
			let mut f = j::object(m);
			f.remove("untilWorldMs");
			if !home { f.insert("untilWorldMs", Json::from(kept + j::n(d, "stayMs"))); }
			space.write(&tmpl("Meadow", Json::Object(f)), Some(&txn), FOREVER).await?;
			Ok(true)
		}.await;
		if done(space, &txn, r).await? && goes { left += 1.0; }
	}
	let wild: Vec<String> = kinds.iter().flat_map(|k| j::a(k, "needs")).filter(|n| j::s(n, "what") == "wild").flat_map(|n| j::strs(j::a(n, "of"))).filter(|r| j::by(j::a(w, "rooms"), "roomId", r).is_some()).map(str::to_owned).collect();
	let rooms: std::collections::BTreeSet<&str> = s.beds.iter().chain(&s.trees).chain(&s.fields).chain(&s.buildings).map(|f| j::s(f, "room")).chain(s.open.iter().map(String::as_str)).chain(wild.iter().map(String::as_str)).filter(|r| !r.starts_with("in-")).collect();
	// each sits on a cell of its own
	let mut seats: Vec<(String, String)> = live.iter().map(|m| (j::s(m, "room").to_owned(), format!("{},{}", nt(j::n(m, "x")), nt(j::n(m, "y"))))).collect();
	for room in rooms {
		for k in kinds {
			let key = j::s(k, "key");
			if live.iter().any(|m| j::s(m, "room") == room && j::s(m, "kind") == key) { continue; }
			let Some(home) = home_of(w, k, room, &s) else { continue };
			let visit = j::at(k, "visit");
			if j::b(visit, "night") && !night { continue; }
			if random() >= j::no(visit, "chance").unwrap_or_else(|| j::n(d, "chance")) { continue; }
			let Some(first) = home.first() else { continue };
			let mut covered: Vec<String> = crate::occupancy::claimed_in(space, room, None).await?.into_keys().collect();
			covered.extend(seats.iter().filter(|(r, _)| r == room).map(|(_, c)| c.clone()));
			let at = if j::b(k, "swims") {
				let lake: Vec<(f64, f64)> = lake_cells(w, room, j::n(d, "reach") as i64 - 1).into_iter().filter(|(x, y)| !covered.contains(&format!("{},{}", nt(*x), nt(*y)))).collect();
				let i = (random() * lake.len() as f64).floor() as usize % lake.len().max(1);
				lake.get(i).copied()
			} else {
				let near = if j::n(first, "x") < 0.0 { somewhere(w, room, is_wild(k)) } else { rect(first) };
				beside(w, room, near, &covered)
			};
			let Some((x, y)) = at else { continue };
			let mut m = obj! { "meadowId" => format!("{key}-{}", hex(&random_bytes(5))), "kind" => key, "name" => j::at(k, "name").clone(), "room" => room, "x" => x, "y" => y, "at" => world_now_of(space, None).await? };
			if j::truthy(visit) { j::set(&mut m, "untilWorldMs", kept + j::n(visit, "stayMs")); }
			let txn = space.create_transaction(10_000.0).await?;
			let r: Result<bool> = async {
				space.write_unique(&tmpl("Meadow", m), Some(&txn), FOREVER, &["room", "kind"]).await?;
				tell(space, lease_ms, room, &format!("{} („beobachte {key}“)", j::s(k, "comes")), &txn).await?;
				// each maker of the home once, by the last of its pieces (a JavaScript Map keeps the first place and the last value)
				let mut makers: Vec<(&str, &Json)> = Vec::new();
				for h in home.iter().filter(|h| !j::s(h, "accountId").starts_with("npc-")) {
					match makers.iter_mut().find(|(a, _)| *a == j::s(h, "accountId")) { Some(x) => x.1 = j::at(h, "ownerName"), None => makers.push((j::s(h, "accountId"), j::at(h, "ownerName"))) }
				}
				for (account, name) in makers { credit_for(space, Some(&txn), account, name, "wiese", 1.0).await?; }
				Ok(true)
			}.await;
			if done(space, &txn, r).await? { came += 1.0; seats.push((room.to_owned(), format!("{},{}", nt(x), nt(y)))); }
		}
	}
	Ok((came, left))
}

/// `meadowHelp`: the kinds that help in this way and live in a place.
pub async fn meadow_help(space: &Space, w: &Json, room: &str, helps: &str) -> Result<Vec<Json>> {
	let Some(d) = j::opt(w, "meadow") else { return Ok(Vec::new()) };
	let live = meadow_in(space, Some(room)).await?;
	Ok(j::a(d, "kinds").iter().filter(|k| j::s(k, "helps") == helps && live.iter().any(|m| j::s(m, "kind") == j::s(k, "key"))).cloned().collect())
}
/// `pollinated`: the chance that a ripe plant gives one more for its pollinators.
pub fn pollinated(d: &Json, kinds: usize) -> f64 { j::n(d, "harvestMost").min(j::n(d, "harvest") * kinds as f64) }
/// `weedsLeft`: what is left of the weeds' chance with those that keep the beds healthy.
pub fn weeds_left(d: &Json, kinds: usize) -> f64 { (1.0 - j::n(d, "weedsMost")).max(1.0 - j::n(d, "weeds") * kinds as f64) }
/// `owlRooms`: the places where an animal keeps the mice away, with what it does.
pub async fn owl_rooms(space: &Space, w: &Json) -> Result<Vec<(String, String)>> {
	let Some(d) = j::opt(w, "meadow") else { return Ok(Vec::new()) };
	let owls: Vec<&Json> = j::a(d, "kinds").iter().filter(|k| j::s(k, "helps") == "mice").collect();
	if owls.is_empty() { return Ok(Vec::new()); }
	Ok(meadow_in(space, None).await?.iter().filter_map(|m| owls.iter().find(|k| j::s(k, "key") == j::s(m, "kind")).map(|k| (j::s(m, "room").to_owned(), format!("{} ruft", cap(j::s(k, "the")))))).collect())
}

fn helps_text(h: &str) -> &'static str {
	match h {
		"weeds" => "Hilft hier: weniger Schädlinge und Unkraut in den Beeten.",
		"harvest" => "Hilft hier: bestäubt die Beete, bei der Ernte gibt es manchmal eins mehr.",
		"mice" => "Hilft hier: keine Mäuse an den Truhen.",
		_ => "Hilft keinem Beet, ist aber schön anzusehen.",
	}
}

/// Runs a command of the module.
pub async fn run(c: &mut Ctx, key: &str, arg: &str) -> Result<()> {
	let Some(d) = j::opt(c.w(), "meadow").cloned() else { return refuse("In dieser Welt gibt es keine Wiesentiere.") };
	match key { "beobachte" => beobachte(c, &d, arg).await, "wiese" => wiese(c, &d).await, "pilz" => pilz(c, &d, arg).await, k => Err(Error::Other(format!("unported: meadow/{k}"))) }
}

async fn beobachte(c: &mut Ctx, d: &Json, arg: &str) -> Result<()> {
	let kinds = j::a(d, "kinds");
	let word = no_article(&js::lower(js::trim(arg)));
	let named = if word.is_empty() { None } else { kinds.iter().find(|k| j::s(k, "key") == word || js::lower(j::s(k, "name")) == word || j::strs(j::a(k, "aliases")).contains(&word.as_str())) };
	if !word.is_empty() && named.is_none() { return not_understood(format!("Beobachten kannst du die Tiere der Wiese: {}.", kinds.iter().map(|k| txt(j::at(k, "name"))).collect::<Vec<_>>().join(", "))); }
	let mut here: Vec<Json> = meadow_in(&c.space, Some(c.room())).await?.into_iter().filter(|m| named.is_none_or(|k| j::s(m, "kind") == j::s(k, "key"))).collect();
	let at = (j::n(&c.actor, "x"), j::n(&c.actor, "y"));
	here.sort_by(|a, b| dist_to(at, cell(a)).total_cmp(&dist_to(at, cell(b))).then_with(|| js::locale_compare(j::s(a, "meadowId"), j::s(b, "meadowId"))));
	let Some(m) = here.first() else { return refuse(named.map_or_else(|| "Hier lebt noch kein Tier der Wiese. „wiese“ zeigt, was sie suchen.".to_owned(), |k| if is_wild(k) { format!("Hier ist gerade {} zu sehen. Halte Ausschau: {}.", j::s(k, "none"), j::s(k, "wish")) } else { format!("Hier lebt {}. Das Tier sucht: {}.", j::s(k, "none"), j::s(k, "wish")) })) };
	let Some(k) = j::by(kinds, "key", j::s(m, "kind")) else { return Err(Error::Other("an unknown animal of the meadow".into())) };
	let reach = j::n(d, "reach");
	if dist_to(at, cell(m)) > reach { return not_understood(format!("Geh leise näher heran: {} ist zu weit weg (höchstens {} Schritte).", j::s(k, "the"), nt(reach))); }
	let me = c.char_id().to_owned();
	let latin = j::by(j::a(j::at(c.w(), "nature"), "pages"), "key", j::s(k, "key")).filter(|p| j::truthy(j::at(p, "latin"))).map_or_else(String::new, |p| format!(" ({})", j::s(p, "latin")));
	msg(c, &me, "look", &format!("{}{latin}\n{}\n{}", j::s(k, "name"), j::s(k, "look"), j::so(k, "hint").unwrap_or_else(|| helps_text(j::s(k, "helps")))), MsgOpts::default()).await?;
	note_nature(c, &[j::s(k, "key")]).await
}

async fn pilz(c: &mut Ctx, d: &Json, arg: &str) -> Result<()> {
	let kinds = j::a(d, "kinds");
	let picks = |k: &Json| j::truthy(j::at(k, "pick"));
	let word = no_article(&js::lower(js::trim(arg)));
	let named = if word.is_empty() { None } else { kinds.iter().find(|k| j::s(k, "key") == word || js::lower(j::s(k, "name")) == word || j::strs(j::a(k, "aliases")).contains(&word.as_str())) };
	if let Some(k) = named.filter(|k| !picks(k)) { return refuse(j::so(k, "hint").map_or_else(|| format!("{} ist kein Pilz zum Sammeln.", cap(j::s(k, "the"))), str::to_owned)); }
	if !word.is_empty() && named.is_none() { return not_understood(format!("Sammeln kannst du: {}.", kinds.iter().filter(|k| picks(k)).map(|k| txt(j::at(k, "name"))).collect::<Vec<_>>().join(", "))); }
	let mut here: Vec<Json> = meadow_in(&c.space, Some(c.room())).await?.into_iter().filter(|m| match named { Some(k) => j::s(m, "kind") == j::s(k, "key"), None => j::by(kinds, "key", j::s(m, "kind")).is_some_and(picks) }).collect();
	let at = (j::n(&c.actor, "x"), j::n(&c.actor, "y"));
	here.sort_by(|a, b| dist_to(at, cell(a)).total_cmp(&dist_to(at, cell(b))).then_with(|| js::locale_compare(j::s(a, "meadowId"), j::s(b, "meadowId"))));
	let Some(m) = here.first() else { return refuse("Hier steht gerade kein Pilz zum Sammeln. Pilze wachsen im Wald und auf Wiesen.") };
	let Some(k) = j::by(kinds, "key", j::s(m, "kind")) else { return Err(Error::Other("an unknown mushroom".into())) };
	if dist_to(at, cell(m)) > crate::rules::site_reach() { return not_understood(format!("Geh näher heran (höchstens zwei Schritte): {} steht weiter weg.", cap(j::s(k, "the")))); }
	if c.space.take_if_exists(&tmpl("Meadow", obj! { "meadowId" => j::at(m, "meadowId").clone() }), NO_WAIT, c.txn()).await?.is_none() { return refuse("Den hat gerade jemand anderes gesammelt."); }
	let p = j::at(k, "pick");
	let got = give_back(c, &[(txt(j::at(p, "proto")), j::n(p, "count"))]).await?;
	let me = c.char_id().to_owned();
	msg(c, &me, "info", &format!("Du drehst den Pilz vorsichtig aus dem Boden: {}. In ein paar Stunden wächst vielleicht ein neuer nach.", got.join(", ")), MsgOpts::default()).await?;
	note_nature(c, &[j::s(k, "key")]).await
}

/// `WISHES`: how many kinds `wiese` tells the wishes of; the nature book has them all.
const WISHES: usize = 12;
async fn wiese(c: &mut Ctx, d: &Json) -> Result<()> {
	let kinds = kinds_of(d, c.room());
	let room = room_of(c, None).await?;
	let w = c.world.clone();
	let island_of = |r: &str| j::by(j::a(&w, "rooms"), "roomId", r).and_then(|r| j::so(r, "island")).filter(|i| !i.is_empty()).map(str::to_owned);
	let island = island_of(c.room());
	let all = meadow_in(&c.space, None).await?;
	let set = |keep: &dyn Fn(&Json) -> bool| all.iter().filter(|m| keep(m)).map(|m| j::s(m, "kind").to_owned()).collect::<std::collections::BTreeSet<String>>();
	let here = set(&|m| j::s(m, "room") == c.room());
	let on = set(&|m| island.is_some() && island_of(j::s(m, "room")) == island);
	let mut lines = vec![format!("{}: {} von {} Arten der Wiese leben hier{}.", txt(j::at(&room, "name")), here.len(), kinds.len(), if on.len() > here.len() { format!(", auf der ganzen Insel {}", on.len()) } else { String::new() })];
	let lives: Vec<String> = kinds.iter().filter(|k| here.contains(j::s(k, "key"))).map(|k| txt(j::at(k, "name"))).collect();
	if !lives.is_empty() { lines.push(format!("Hier leben: {}.", lives.join(", "))); }
	// first those that lack the least here, as what one could do next
	let in_room = async |ty: &str| -> Result<Vec<Json>> { Ok(c.space.read_all(&tmpl(ty, obj! { "room" => c.room() }), None).await?.iter().map(|e| fields(e).clone()).collect()) };
	let s = Seen { beds: in_room("Bed").await?, trees: in_room("Tree").await?, fields: in_room("Field").await?, buildings: in_room("Building").await?, place: obj! {}, open: Vec::new() };
	let lacks = |k: &Json| j::a(k, "needs").iter().filter(|n| homes(&w, n, c.room(), &s).len() < j::n(n, "count") as usize).count();
	let (passing, mut wishes): (Vec<&Json>, Vec<&Json>) = kinds.iter().map(|k| -> &Json { k }).filter(|k| !here.contains(j::s(k, "key"))).partition(|k| is_wild(k));
	wishes.sort_by_cached_key(|k| lacks(k));
	lines.extend(wishes.iter().take(WISHES).map(|k| format!("{} sucht: {}.", txt(j::at(k, "name")), j::s(k, "wish"))));
	if wishes.len() > WISHES { lines.push(format!("Was die anderen {} Arten suchen, steht im Naturbuch.", wishes.len() - WISHES)); }
	if !passing.is_empty() { lines.push(format!("Manchmal zeigen sich hier: {}.", passing.iter().map(|k| txt(j::at(k, "name"))).collect::<Vec<_>>().join(", "))); }
	let me = c.char_id().to_owned();
	msg(c, &me, "look", &lines.join("\n"), MsgOpts::default()).await
}
