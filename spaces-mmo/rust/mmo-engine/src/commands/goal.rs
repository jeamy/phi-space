//! The common goal (`server/engine/commands/goal.ts`): an island in the fog that everybody frees together, part by part;
//! `ziel`, the gifts of each region (GoalGift), what is freed (GoalDone), and the two pages of the book that show it.
use std::collections::HashSet;

use phi_json::{obj, Json, Object};

use super::build::{amount, human};
use super::trade::consume;
use crate::context::{inventory, items_named, msg, Ctx, MsgOpts};
use crate::deeds::{credit_for, deed_list, help_today, DAY_MOST};
use crate::fire::key_text;
use crate::j;
use crate::js;
use crate::source::time_now;
use crate::space::{fields, not_understood, refuse, tmpl, Result, Space, FOREVER};
use crate::tradeship::{base_price, day_of};

fn txt(v: &Json) -> String { key_text(v) }
fn nt(n: f64) -> String { phi_json::number_text(n) }
fn name_of(w: &Json, proto: &str) -> String { j::by(j::a(w, "prototypes"), "key", proto).map_or_else(|| proto.to_owned(), |p| txt(j::at(p, "name"))) }
async fn gifts_in(spaces: &[Space], part: &str) -> Result<Vec<Json>> {
	let mut out = Vec::new();
	for s in spaces { out.extend(s.read_all(&tmpl("GoalGift", obj! { "part" => part }), None).await?.iter().map(|e| fields(e).clone())); }
	Ok(out)
}
fn sum_of(gifts: &[Json], proto: &str) -> f64 { gifts.iter().map(|g| j::no(j::at(g, "gave"), proto).unwrap_or(0.0)).sum() }
fn pieces(g: &Json) -> f64 { j::entries(j::at(g, "gave")).map(|(_, n)| j::number(n)).sum() }
fn full(p: &Json, gifts: &[Json]) -> bool { let needs = j::a(p, "needs"); !needs.is_empty() && needs.iter().all(|n| sum_of(gifts, j::s(n, "proto")) >= j::n(n, "count")) }
async fn freed(space: &Space, part: &str) -> Result<bool> { Ok(space.peek(&tmpl("GoalDone", obj! { "part" => part }), None).await?.is_some()) }
/// `helpers`: who gave, the most first, one account once.
fn helpers(gifts: &[Json]) -> Vec<(String, f64)> {
	let mut by: Vec<(String, String, f64)> = Vec::new();
	for g in gifts {
		let (id, name, n) = (j::s(g, "accountId").to_owned(), txt(j::at(g, "name")), pieces(g));
		match by.iter_mut().find(|x| x.0 == id) { Some(x) => { x.1 = name; x.2 += n; } None => by.push((id, name, n)) }
	}
	by.sort_by(|a, b| b.2.total_cmp(&a.2).then_with(|| js::locale_compare(&a.1, &b.1)));
	by.into_iter().map(|(_, name, n)| (name, n)).collect()
}
fn spaces_of(c: &Ctx) -> Vec<Space> { std::iter::once(c.space.clone()).chain(c.elsewhere.iter().map(|(_, s)| s.clone())).collect() }
/// `current`: the part being freed now; None when all that can be freed yet is.
async fn current<'a>(space: &Space, d: &'a Json) -> Result<Option<&'a Json>> {
	for p in j::a(d, "parts") { if !freed(space, j::s(p, "key")).await? { return Ok(if j::a(p, "needs").is_empty() { None } else { Some(p) }); } }
	Ok(None)
}
/// `goalsIn`: the goals of the world, each freed part by part beside the others.
fn goals_in(w: &Json) -> Vec<&Json> { j::opt(w, "goal").map_or_else(Vec::new, |g| std::iter::once(g).chain(j::a(g, "more")).collect()) }
/// `refuseVeiled`: refuses the way to a part of the goal that still lies in the fog.
pub async fn refuse_veiled(c: &Ctx, room_id: &str) -> Result<()> {
	let w = c.w();
	let part = j::by(j::ao(w, "allRooms").unwrap_or(j::a(w, "rooms")), "roomId", room_id).and_then(|r| j::so(r, "goal")).filter(|p| !p.is_empty());
	let Some(d) = part.and_then(|p| goals_in(w).into_iter().find(|g| j::a(g, "parts").iter().any(|x| j::s(x, "key") == p))) else { return Ok(()) };
	if let Some(p) = part { if !freed(&c.space, p).await? { return refuse(format!("Dort liegt die {} noch im Nebel; kein Kahn findet hin. Ihr holt sie gemeinsam heraus: „ziel“ zeigt, was fehlt.", j::s(d, "name"))); } }
	Ok(())
}

/// Runs a command of the module.
pub async fn run(c: &mut Ctx, _key: &str, arg: &str) -> Result<()> {
	let goals: Vec<Json> = goals_in(c.w()).into_iter().cloned().collect();
	if goals.is_empty() { return refuse("In dieser Welt gibt es kein gemeinsames Ziel."); }
	let parts: Vec<String> = js::re(r"\s+", "").split(js::trim(arg)).into_iter().map(|p| p.unwrap_or("").to_owned()).collect();
	let word = parts.first().cloned().unwrap_or_default();
	if !word.is_empty() {
		if !js::re(r"^(?:gib|geben|spende|spenden|give)$", "i").test(&word) { return not_understood("So geht es: ziel, ziel gib [n|alle] <ding>."); }
		return give(c, &goals, &parts.get(1..).unwrap_or(&[]).join(" ")).await;
	}
	let mut lines: Vec<String> = Vec::new();
	for d in &goals {
	if !lines.is_empty() { lines.push(String::new()); }
	lines.push(j::s(d, "text").to_owned());
	if let Some(p) = current(&c.space, d).await? {
		let gifts = gifts_in(&spaces_of(c), j::s(p, "key")).await?;
		let all = j::a(d, "parts");
		let at = all.iter().position(|x| j::s(x, "key") == j::s(p, "key")).unwrap_or(0) + 1;
		lines.push(format!("Teil {at} von {}: {}. {}", all.len(), j::s(p, "name"), j::s(p, "desc")));
		for n in j::a(p, "needs") { lines.push(format!("{}: {} von {}", name_of(c.w(), j::s(n, "proto")), nt(j::n(n, "count").min(sum_of(&gifts, j::s(n, "proto")))), nt(j::n(n, "count")))); }
		lines.push("„ziel gib 10 treibholz“ schickt etwas hin, von jedem Ort aus.".into());
		if !gifts.is_empty() { lines.push(format!("Geholfen haben: {}.", helpers(&gifts).into_iter().map(|h| h.0).collect::<Vec<_>>().join(", "))); }
	} else if j::a(d, "parts").iter().all(|p| !j::a(p, "needs").is_empty()) { lines.push("Geschafft! Das habt ihr gemeinsam gebaut.".into()); }
	else { lines.push("Was sich bis jetzt befreien lässt, ist befreit. Der nächste Teil der Insel kommt bald.".into()); }
	}
	let me = c.char_id().to_owned();
	msg(c, &me, "look", &lines.join("\n"), MsgOpts::default()).await
}

async fn give(c: &mut Ctx, goals: &[Json], arg: &str) -> Result<()> {
	let Some(a) = c.account.as_ref().filter(|a| !j::b(a, "guest")) else { return refuse("Gäste können noch nichts beisteuern; registriere dich dafür.") };
	let account = j::s(a, "accountId").to_owned();
	if !human(c) { return refuse("Das machen die Menschen der Inseln."); }
	let w = c.world.clone();
	let mut now: Vec<(&Json, &Json)> = Vec::new();
	for d in goals { if let Some(part) = current(&c.space, d).await? { now.push((d, part)); } }
	if now.is_empty() { return refuse("Gerade wird nichts gebraucht. Der nächste Teil der Insel kommt bald."); }
	let all: Vec<&Json> = now.iter().flat_map(|(_, p)| j::a(p, "needs")).collect();
	let mut names: Vec<String> = Vec::new();
	for n in &all { let name = name_of(&w, j::s(n, "proto")); if !names.contains(&name) { names.push(name); } }
	let wanted = names.join(", ");
	let (asked, name) = amount(arg);
	let inv: Vec<Json> = inventory(c).await?.into_iter().filter(|i| all.iter().any(|n| j::s(n, "proto") == j::s(fields(i), "proto")) && !j::truthy(j::at(fields(i), "variety"))).collect();
	let hit = if name.is_empty() { None } else { items_named(&w, &inv, &name, None).into_iter().next() };
	let Some(hit) = hit else {
		return not_understood(if name.is_empty() { format!("Was gibst du? Gebraucht werden: {wanted}. Zum Beispiel: ziel gib 10 {}", js::lower(wanted.split(", ").next().unwrap_or(""))) } else { format!("Davon trägst du nichts, oder es wird gerade nicht gebraucht. Gebraucht werden: {wanted}.") });
	};
	let proto = j::s(fields(&hit), "proto").to_owned();
	let mine: Vec<Json> = inv.iter().map(|i| fields(i).clone()).filter(|x| j::s(x, "proto") == proto).collect();
	// the first goal that still lacks it, else the first that wanted it
	let takes: Vec<(&Json, &Json)> = now.into_iter().filter(|(_, p)| j::a(p, "needs").iter().any(|n| j::s(n, "proto") == proto)).collect();
	let lacks = |p: &Json, g: &[Json]| j::a(p, "needs").iter().find(|n| j::s(n, "proto") == proto).map_or(0.0, |n| j::n(n, "count")) - sum_of(g, &proto);
	let (mut d, mut part) = takes[0];
	let mut gifts = gifts_in(&spaces_of(c), j::s(part, "key")).await?;
	for (od, op) in &takes[1..] { if lacks(part, &gifts) > 0.0 { break; } (d, part) = (od, op); gifts = gifts_in(&spaces_of(c), j::s(part, "key")).await?; }
	let needs = j::a(part, "needs");
	let part_key = j::s(part, "key");
	let missing = lacks(part, &gifts);
	if missing <= 0.0 {
		let still = needs.iter().filter(|n| sum_of(&gifts, j::s(n, "proto")) < j::n(n, "count")).map(|n| name_of(&w, j::s(n, "proto"))).collect::<Vec<_>>().join(", ");
		return refuse(format!("{} ist schon genug da. Gebraucht werden noch: {}.", name_of(&w, &proto), if still.is_empty() { "nichts".to_owned() } else { still }));
	}
	if asked.unwrap_or(1.0) < 1.0 || asked.unwrap_or(0.0) > mine.len() as f64 { return refuse(format!("Davon trägst du nur {}.", mine.len())); }
	let day = day_of(time_now()).day;
	let per_day = j::n(d, "perDay");
	let left = per_day - gifts.iter().filter(|g| j::s(g, "accountId") == account && j::no(g, "day") == Some(day)).map(|g| j::n(g, "today")).sum::<f64>();
	if left <= 0.0 { return refuse(format!("Heute hast du schon {} Stück gegeben. Mehr nimmt der Kahn von jedem am Tag nicht mit, damit alle mithelfen können. Morgen geht es weiter.", nt(per_day))); }
	let n = asked.unwrap_or(mine.len() as f64).min(missing).min(left);
	let held = c.space.take_if_exists(&tmpl("GoalGift", obj! { "part" => part_key, "accountId" => account.as_str() }), 5_000.0, c.txn()).await?;
	let had = held.as_ref().map(|e| fields(e).clone());
	let me = c.char_id().to_owned();
	for x in mine.iter().take(n as usize) { consume(c, x, &me).await?; }
	let mut gave = had.as_ref().map_or_else(Object::new, |h| j::object(j::at(h, "gave")));
	let had_of = gave.get(&proto).and_then(Json::as_f64).unwrap_or(0.0);
	gave.insert(proto.as_str(), Json::from(had_of + n));
	let had_worth = had.as_ref().map_or(0.0, |h| j::n(h, "worth"));
	let worth = had_worth + n * base_price(&w, &proto);
	let today = had.as_ref().filter(|h| j::no(h, "day") == Some(day)).map_or(0.0, |h| j::n(h, "today")) + n;
	let f = tmpl("GoalGift", obj! { "part" => part_key, "accountId" => account.as_str(), "name" => j::at(&c.actor, "name").clone(), "gave" => Json::Object(gave), "worth" => worth, "day" => day, "today" => today });
	let wrote = if held.is_some() { c.space.write(&f, c.txn(), FOREVER).await } else { c.space.write_unique(&f, c.txn(), FOREVER, &["part", "accountId"]).await };
	if let Err(x) = wrote { return if x.is_unique_refusal() { refuse("Das ging gerade nicht; bitte noch einmal.") } else { Err(x) }; }
	// a point for every 10 coins of worth, the first with the first piece
	let points = (worth / 10.0).ceil() - (had_worth / 10.0).ceil();
	if points > 0.0 { let who = j::at(&c.actor, "name").clone(); credit_for(&c.space, c.txn(), &account, &who, "ziel", points).await?; }
	msg(c, "*", "info", &format!("$you() $conj(gibst|gibt) {}× {} für die {}.", nt(n), name_of(&w, &proto), j::s(d, "name")), MsgOpts { templ: true, ..Default::default() }).await?;
	let have = |p: &str| sum_of(&gifts, p) + if p == proto { n } else { 0.0 };
	let open: Vec<String> = needs.iter().filter(|x| have(j::s(x, "proto")) < j::n(x, "count")).map(|x| format!("{} {}", nt(j::n(x, "count") - have(j::s(x, "proto"))), name_of(&w, j::s(x, "proto")))).collect();
	let text = if open.is_empty() { format!("Das war das letzte Stück für „{}“! Gleich lichtet sich dort der Nebel.", j::s(part, "name")) }
		else { format!("Danke! Für den Teil „{}“ fehlen noch: {}.{}", j::s(part, "name"), open.join(", "), if left - n > 0.0 { "" } else { " Für heute hast du genug gegeben; morgen geht es weiter." }) };
	msg(c, &me, "info", &text, MsgOpts::default()).await
}

/// `goalTick`: a part whose sum over all regions is full is freed here, and everyone here is told (job "orders").
pub async fn goal_tick(space: &Space, w: &Json, others: &[Space], lease_ms: f64) -> Result<f64> {
	let spaces: Vec<Space> = std::iter::once(space.clone()).chain(others.iter().cloned()).collect();
	let mut done = 0.0;
	for d in goals_in(w) { done += free_next(space, w, d, &spaces, lease_ms).await?; }
	Ok(done)
}
async fn free_next(space: &Space, w: &Json, d: &Json, spaces: &[Space], lease_ms: f64) -> Result<f64> {
	let Some(part) = current(space, d).await? else { return Ok(0.0) };
	if !full(part, &gifts_in(spaces, j::s(part, "key")).await?) { return Ok(0.0); }
	let txn = space.create_transaction(10_000.0).await?;
	let r: Result<()> = async {
		space.write_unique(&tmpl("GoalDone", obj! { "part" => j::s(part, "key"), "at" => time_now() }), Some(&txn), FOREVER, &["part"]).await?;
		for r in j::a(w, "rooms") { space.write(&tmpl("Msg", obj! { "room" => j::at(r, "roomId").clone(), "to" => "*", "kind" => "world", "text" => j::at(part, "done").clone(), "from" => "", "at" => time_now() }), Some(&txn), lease_ms).await?; }
		Ok(())
	}.await;
	match r {
		Ok(()) => { space.commit(&txn).await?; Ok(1.0) }
		Err(e) => { let _ = space.abort(&txn).await; if e.is_unique_refusal() { Ok(0.0) } else { Err(e) } }
	}
}

/// `goalView`: the goal as the book shows it, for an account.
pub async fn goal_view(w: &Json, spaces: &[Space], account: &str) -> Result<Json> {
	let mut views = Vec::new();
	for d in goals_in(w) { views.push(one_goal(w, d, spaces, account).await?); }
	if views.is_empty() { return Ok(Json::Null); }
	let mut first = views.remove(0);
	if !views.is_empty() { j::set(&mut first, "more", Json::Array(views)); }
	Ok(first)
}
async fn one_goal(w: &Json, d: &Json, spaces: &[Space], account: &str) -> Result<Json> {
	let mut done: HashSet<String> = HashSet::new();
	for s in spaces { for e in s.read_all(&obj! { "type" => "GoalDone" }, None).await? { done.insert(j::s(fields(&e), "part").to_owned()); } }
	let day = day_of(time_now()).day;
	let (mut open, mut left) = (true, j::n(d, "perDay"));
	let mut parts = Vec::new();
	for p in j::a(d, "parts") {
		let key = j::s(p, "key");
		let is_done = done.contains(key);
		let now = open && !is_done && !j::a(p, "needs").is_empty();
		let gifts = if is_done || now { gifts_in(spaces, key).await? } else { Vec::new() };
		if now { left -= gifts.iter().filter(|g| j::s(g, "accountId") == account && j::no(g, "day") == Some(day)).map(|g| j::n(g, "today")).sum::<f64>(); }
		if !is_done { open = false; }
		let needs: Vec<Json> = j::a(p, "needs").iter().map(|n| {
			let proto = j::s(n, "proto");
			let icon = j::by(j::a(w, "prototypes"), "key", proto).and_then(|x| j::so(x, "icon")).unwrap_or("");
			obj! { "name" => name_of(w, proto), "icon" => format!("/assets/{}/{icon}", j::s(w, "id")), "have" => j::n(n, "count").min(sum_of(&gifts, proto)), "count" => j::n(n, "count") }
		}).collect();
		parts.push(obj! { "name" => j::at(p, "name").clone(), "desc" => j::at(p, "desc").clone(), "state" => if is_done { "done" } else if now { "now" } else { "later" }, "needs" => Json::Array(needs),
			"helpers" => Json::Array(helpers(&gifts).into_iter().map(|(name, n)| obj! { "name" => name, "n" => n }).collect()) });
	}
	Ok(obj! { "name" => j::at(d, "name").clone(), "text" => j::at(d, "text").clone(), "perDay" => j::n(d, "perDay"), "left" => left.max(0.0), "parts" => Json::Array(parts) })
}

/// `meView`: one's own page of the book: the reputation by what it came from, the rank, what a day still counts.
pub async fn me_view(w: &Json, spaces: &[Space], char_id: &str, account: &str, name: &str, guest: bool) -> Json {
	let mut rows: [Vec<Json>; 4] = Default::default();
	for (i, (ty, key, id)) in [("Deed", "accountId", account), ("Contribution", "charId", char_id), ("ParkCare", "accountId", account), ("NatureBook", "charId", char_id)].into_iter().enumerate() {
		let mut f = Object::new();
		f.insert(key, Json::from(id));
		let t = tmpl(ty, Json::Object(f));
		for s in spaces { rows[i].extend(s.read_all(&t, None).await.unwrap_or_default().iter().map(|e| fields(e).clone())); }
	}
	// a day's most counts in each region by itself (deeds.rs): here that of the region the figure stands in
	let mut today = None;
	for s in spaces {
		if today.is_some() || s.read_all(&tmpl("Character", obj! { "charId" => char_id }), None).await.unwrap_or_default().is_empty() { continue; }
		today = Some(s.read_all(&tmpl("Deed", obj! { "accountId" => account }), None).await.unwrap_or_default().iter().map(|e| fields(e).clone()).collect::<Vec<_>>());
	}
	let sum = |l: &[Json], k: &str| l.iter().map(|x| j::number(j::at(x, k))).sum::<f64>();
	let (wood, parks) = (sum(&rows[1], "pieces"), sum(&rows[2], "points"));
	let mut points: Vec<(String, f64)> = Vec::new();
	if wood > 0.0 { points.push(("Holz in Leuchtfeuer gelegt".into(), wood)); }
	if parks > 0.0 { points.push(("Parks gepflegt".into(), parks)); }
	points.extend(deed_list(&rows[0]));
	points.sort_by(|a, b| b.1.total_cmp(&a.1));
	let total: f64 = points.iter().map(|p| p.1).sum();
	let ranks = j::a(w, "ranks");
	let pages: HashSet<&str> = rows[3].iter().flat_map(|b| j::strs(j::a(b, "pages"))).collect();
	let mut o = Object::new();
	o.insert("name", Json::from(name));
	o.insert("guest", Json::Bool(guest));
	o.insert("ranks", Json::Array(ranks.to_vec()));
	o.insert("total", Json::from(total));
	o.insert("points", Json::Array(points.into_iter().map(|(label, n)| obj! { "label" => label, "n" => n }).collect()));
	if let Some(r) = ranks.iter().rfind(|r| total >= j::n(r, "points")) { o.insert("rank", j::at(r, "name").clone()); }
	if let Some(r) = ranks.iter().find(|r| total < j::n(r, "points")) { o.insert("next", obj! { "name" => j::at(r, "name").clone(), "missing" => j::n(r, "points") - total }); }
	o.insert("help", obj! { "most" => DAY_MOST, "left" => (DAY_MOST - help_today(today.as_ref().unwrap_or(&rows[0]))).max(0.0) });
	o.insert("pages", obj! { "found" => pages.len() as f64, "of" => j::a(j::at(w, "nature"), "pages").len() as f64 });
	Json::Object(o)
}
