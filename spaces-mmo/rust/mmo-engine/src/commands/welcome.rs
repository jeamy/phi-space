//! The welcome (`server/engine/commands/welcome.ts`): company for who is new, a call for help, and bread and salt for a first house; `willkommen`,
//! `begrüße`, and the tick that tells companions and newcomers of each other over all regions.
use std::collections::HashSet;

use phi_json::{obj, Json};

use super::build::{dist_to, human, Rect};
use crate::clock::{patience_of, world_now_of};
use crate::context::{inventory, msg, to_player, Ctx, MsgOpts};
use crate::deeds::credit_for;
use crate::fire::key_text;
use crate::j;
use crate::js;
use crate::prototypes::{resolve_prototype, spawn, At};
use crate::rules::beside;
use crate::source::time_now;
use crate::space::{fields, not_understood, refuse, tmpl, Result, Space, FOREVER, NO_WAIT};

const DAY: f64 = 24.0 * 3_600_000.0;
const NEW_MS: f64 = 7.0 * DAY;
const GIFTS: [&str; 2] = ["brot", "salz"];
fn txt(f: &Json, k: &str) -> String { key_text(j::at(f, k)) }
fn spaces_of(c: &Ctx) -> Vec<Space> { std::iter::once(c.space.clone()).chain(c.elsewhere.iter().map(|(_, s)| s.clone())).collect() }
async fn all_of(spaces: &[Space], ty: &str) -> Result<Vec<Json>> {
	let mut out = Vec::new();
	for s in spaces { out.extend(s.read_all(&obj! { "type" => ty }, None).await?.iter().map(|e| fields(e).clone())); }
	Ok(out)
}
async fn own(c: &Ctx, ty: &str) -> Result<Option<Json>> { Ok(c.space.take_if_exists(&tmpl(ty, obj! { "charId" => c.char_id() }), 5_000.0, c.txn()).await?.map(|e| fields(&e).clone())) }
/// What was there (or nothing) with `set` on it, in the order of the TypeScript object.
fn with(had: Option<&Json>, set: Vec<(&str, Json)>) -> Json { let mut o = had.map_or_else(|| obj! {}, Clone::clone); for (k, v) in set { j::set(&mut o, k, v); } o }
fn who(c: &Ctx) -> Vec<(&'static str, Json)> { vec![("charId", Json::from(c.char_id())), ("accountId", c.account.as_ref().map_or(Json::Null, |a| j::at(a, "accountId").clone())), ("name", j::at(&c.actor, "name").clone())] }
fn charges(k: &Json) -> &[Json] { j::a(k, "charges") }
fn has_helper(n: &Json) -> bool { j::truthy(j::at(n, "helper")) }
/// `holds`: does this charge hold? Not when the newcomer answered anew since; one not found is on its way between regions, and keeps it.
fn holds(news: &[Json], y: &Json) -> bool { news.iter().find(|x| j::s(x, "charId") == j::s(y, "charId")).is_none_or(|n| j::b(n, "wants") && j::n(y, "at") >= j::n(n, "at")) }
fn held(news: &[Json], k: &Json) -> Vec<Json> { charges(k).iter().filter(|y| holds(news, y)).cloned().collect() }
fn without(f: &Json, keys: &[&str]) -> Json { let mut o = obj! {}; if let Json::Object(m) = f { for (k, v) in m.iter() { if !keys.contains(&k) { j::set(&mut o, k, v.clone()); } } } o }
/// `waitingFor`: who still looks for company, the longest waiting first.
fn waiting_for<'a>(news: &'a [Json], companions: &[Json], me: &str, now: f64) -> Vec<&'a Json> {
	let mut out: Vec<&Json> = news.iter().filter(|x| j::s(x, "charId") != me && j::b(x, "wants") && !has_helper(x) && now - j::n(x, "at") < 2.0 * NEW_MS && !companions.iter().any(|k| charges(k).iter().any(|y| j::s(y, "charId") == j::s(x, "charId") && holds(news, y)))).collect();
	out.sort_by(|a, b| j::n(a, "at").total_cmp(&j::n(b, "at")).then_with(|| js::locale_compare(j::s(a, "charId"), j::s(b, "charId"))));
	out
}

/// Runs a command of the module.
pub async fn run(c: &mut Ctx, key: &str, arg: &str) -> Result<()> { if key == "willkommen" { willkommen(c, arg).await } else { begruesse(c).await } }

async fn willkommen(c: &mut Ctx, arg: &str) -> Result<()> {
	if c.account.as_ref().is_none_or(|a| j::b(a, "guest")) { return refuse("Begleitung und Hilfe gibt es mit einem Konto; registriere dich dafür."); }
	if !human(c) { return refuse("Das ist für die Menschen der Inseln."); }
	let parts: Vec<String> = js::re(r"\s+", "").split(js::trim(arg)).into_iter().map(|p| p.unwrap_or("").to_owned()).collect();
	let word = parts.first().cloned().unwrap_or_default();
	let said = js::trim(&parts.get(1..).unwrap_or(&[]).join(" ")).to_owned();
	let (me, now) = (c.char_id().to_owned(), time_now());
	let is = |re: &'static str| js::re(re, "i").test(&word);
	let say = |text: &str| text.to_owned();
	if is(r"^(?:ja|yes|nein|no)$") {
		let wants = is(r"^(?:ja|yes)$");
		let had = own(c, "Newcomer").await?;
		if let Some(h) = had.as_ref().filter(|h| wants && j::b(h, "wants") && (has_helper(h) || now - j::n(h, "at") < 2.0 * NEW_MS)) {
			c.space.write(&tmpl("Newcomer", with(Some(h), who(c))), c.txn(), FOREVER).await?;
			let text = if has_helper(h) { format!("Dich begleitet schon {}.", txt(h, "helperName")) } else { say("Dein Wunsch steht schon. Sobald sich jemand findet, bekommst du eine Nachricht.") };
			return msg(c, &me, "info", &text, MsgOpts::default()).await;
		}
		let mut set = who(c); set.extend([("wants", Json::Bool(wants)), ("at", Json::from(now))]);
		let kept = had.as_ref().map(|h| without(h, &["helper", "helperName"]));
		c.space.write(&tmpl("Newcomer", with(kept.as_ref(), set)), c.txn(), FOREVER).await?;
		if let Some(h) = had.as_ref().filter(|h| has_helper(h)) { return msg(c, &me, "info", &format!("Alles klar, ab jetzt gehst du allein weiter. {} erfährt davon. Unter „Willkommen und Hilfe“ kannst du dir jederzeit wieder Begleitung wünschen.", txt(h, "helperName")), MsgOpts::default()).await; }
		return msg(c, &me, "info", if wants { "Schön, dass du da bist! Wer gerade Neue begleitet, erfährt jetzt von dir. Sobald sich jemand findet, bekommst du eine Nachricht." } else { "Alles klar, schau dich in Ruhe um. Wenn du einmal Hilfe brauchst, schreib „willkommen hilf“ und deine Frage." }, MsgOpts::default()).await;
	}
	if is(r"^(?:hilf|hilfe|help)$") {
		if said.is_empty() { return not_understood("Was möchtest du fragen? Zum Beispiel: willkommen hilf wie baue ich ein Beet?"); }
		let had = own(c, "Newcomer").await?;
		let mut set = who(c);
		set.extend([("wants", Json::Bool(had.as_ref().is_some_and(|h| j::b(h, "wants")))), ("at", Json::from(had.as_ref().map_or(0.0, |h| j::n(h, "at")))), ("help", Json::from(js::slice16(&said, 0, Some(160)))), ("helpAt", Json::from(now))]);
		c.space.write(&tmpl("Newcomer", with(had.as_ref(), set)), c.txn(), FOREVER).await?;
		return msg(c, &me, "info", "Deine Frage ist unterwegs zu allen, die gern helfen. Wer antwortet, schreibt dir im Chat.", MsgOpts::default()).await;
	}
	if is(r"^(?:begleite|begleiten|accompany)$") {
		let had = own(c, "Companion").await?;
		let of = |k: &str, or: f64| Json::from(had.as_ref().and_then(|h| j::no(h, k)).unwrap_or(or));
		let mut set = who(c); set.extend([("at", of("at", now)), ("heard", of("heard", 0.0)), ("charges", Json::Array(had.as_ref().map_or_else(Vec::new, |h| charges(h).to_vec())))]);
		c.space.write(&tmpl("Companion", with(None, set)), c.txn(), FOREVER).await?;
		return msg(c, &me, "info", "Danke! Du erfährst jetzt, wenn jemand Neues Begleitung möchte oder um Hilfe bittet. „willkommen ruhe“ beendet es.", MsgOpts::default()).await;
	}
	if is(r"^(?:ruhe|rest|stop)$") {
		let Some(had) = own(c, "Companion").await?.filter(|h| !j::b(h, "off")) else { return refuse("Du begleitest gerade niemanden.") };
		c.space.write(&tmpl("Companion", with(Some(&had), vec![("charges", Json::Array(vec![])), ("off", Json::Bool(true))])), c.txn(), FOREVER).await?;
		return msg(c, &me, "info", "Du begleitest jetzt keine Neuen mehr. Danke für deine Hilfe!", MsgOpts::default()).await;
	}
	if is(r"^(?:nimm|take)$") {
		let low = js::lower(&said);
		let news = all_of(&spaces_of(c), "Newcomer").await?;
		let Some(n) = news.iter().find(|x| js::lower(j::s(x, "name")) == low).filter(|n| j::s(n, "charId") != me && j::b(n, "wants")) else { return not_understood(format!("„{}“ sucht gerade keine Begleitung.", js::slice16(&said, 0, Some(30)))) };
		let (id, name) = (j::s(n, "charId").to_owned(), txt(n, "name"));
		if has_helper(n) { return refuse(if j::s(n, "helper") == me { format!("Du begleitest {name} schon.") } else { format!("{name} wird schon von {} begleitet.", txt(n, "helperName")) }); }
		if all_of(&spaces_of(c), "Companion").await?.iter().any(|x| j::s(x, "charId") != me && charges(x).iter().any(|y| j::s(y, "charId") == id && holds(&news, y))) { return refuse(format!("{name} hat gerade schon jemanden gefunden.")); }
		let had = own(c, "Companion").await?;
		let of = |k: &str| Json::from(had.as_ref().and_then(|h| j::no(h, k)).unwrap_or(now));
		let mut list: Vec<Json> = had.as_ref().map_or_else(Vec::new, |h| charges(h).iter().filter(|x| j::s(x, "charId") != id).cloned().collect());
		list.push(obj! { "charId" => id.as_str(), "name" => j::at(n, "name").clone(), "at" => now });
		let mut set = who(c); set.extend([("at", of("at")), ("heard", of("heard")), ("charges", Json::Array(list))]);
		c.space.write(&tmpl("Companion", with(None, set)), c.txn(), FOREVER).await?;
		return msg(c, &me, "info", &format!("Du begleitest jetzt {name}. Schreib {name} am besten gleich im Chat."), MsgOpts::default()).await;
	}
	if !word.is_empty() { return not_understood("So geht es: willkommen ja, willkommen nein, willkommen hilf <frage>, willkommen begleite, willkommen ruhe, willkommen nimm <name>."); }
	let news = all_of(&spaces_of(c), "Newcomer").await?;
	let others = all_of(&spaces_of(c), "Companion").await?;
	let mine = news.iter().find(|x| j::s(x, "charId") == me);
	let waiting: Vec<String> = waiting_for(&news, &others, &me, now).iter().map(|x| txt(x, "name")).collect();
	let mut lines = vec![match mine { Some(m) if has_helper(m) => format!("Dich begleitet {}.", txt(m, "helperName")), Some(m) if j::b(m, "wants") => say("Du hast dir Begleitung gewünscht; noch hat sich niemand gefunden."), _ => say("„willkommen hilf <frage>“ bittet andere um Hilfe.") },
		match others.iter().find(|x| j::s(x, "charId") == me && !j::b(x, "off")).map(|o| held(&news, o)) { Some(l) => format!("Du begleitest Neue{}.", if l.is_empty() { String::new() } else { format!(": {}", l.iter().map(|x| txt(x, "name")).collect::<Vec<_>>().join(", ")) }), None => say("„willkommen begleite“: Du hilfst Neuen in den ersten Tagen.") }];
	if !waiting.is_empty() { lines.push(format!("Es warten: {}. „willkommen nimm <name>“ nimmt sich Zeit für jemanden.", waiting.join(", "))); }
	msg(c, &me, "look", &lines.join("\n"), MsgOpts::default()).await
}

async fn begruesse(c: &mut Ctx) -> Result<()> {
	let Some(a) = c.account.as_ref().filter(|a| !j::b(a, "guest")) else { return refuse("Gäste können noch niemanden begrüßen; registriere dich dafür.") };
	let account = j::s(a, "accountId").to_owned();
	if !human(c) { return refuse("Das ist für die Menschen der Inseln."); }
	let now = time_now();
	let at = (j::n(&c.actor, "x"), j::n(&c.actor, "y"));
	let near: Vec<String> = c.space.read_all(&tmpl("Building", obj! { "room" => c.room() }), None).await?.iter().map(fields).filter(|b| dist_to(at, Rect::of(b)) <= beside()).map(|b| j::s(b, "buildId").to_owned()).collect();
	let houses: Vec<Json> = c.space.read_all(&tmpl("HouseWelcome", obj! { "room" => c.room() }), None).await?.iter().map(|e| fields(e).clone()).filter(|h| near.iter().any(|b| b == j::s(h, "buildId")) && now - j::n(h, "at") < NEW_MS).collect();
	let brought = |x: &Json| j::a(x, "by").iter().any(|b| b.as_str() == Some(&account));
	let Some(h) = houses.iter().find(|x| j::s(x, "accountId") != account && !brought(x)).cloned() else {
		return refuse(if houses.iter().any(brought) { "Hier hast du schon Brot und Salz gebracht." } else if !houses.is_empty() { "Das ist dein eigenes Haus. Willkommen!" } else { "Neben dir steht kein Haus, das gerade erst bezogen wurde." });
	};
	let inv = inventory(c).await?;
	let gifts: Vec<Json> = GIFTS.iter().filter_map(|p| inv.iter().map(fields).find(|i| j::s(i, "proto") == *p).cloned()).collect();
	if gifts.len() < GIFTS.len() { return refuse("Zum Begrüßen brauchst du 1 Brot und 1 Salz."); }
	let Some(held) = c.space.take_if_exists(&tmpl("HouseWelcome", obj! { "buildId" => j::at(&h, "buildId").clone() }), 5_000.0, c.txn()).await? else { return refuse("Das ging gerade nicht; bitte noch einmal.") };
	let me = c.char_id().to_owned();
	for g in &gifts {
		let Some(e) = c.space.take(&tmpl("Item", obj! { "itemId" => j::at(g, "itemId").clone(), "location" => me.as_str() }), NO_WAIT, c.txn()).await? else { return refuse("Das ging gerade nicht; bitte noch einmal.") };
		let f = with(Some(fields(&e)), vec![("location", j::at(&h, "buildId").clone()), ("x", Json::from(-1.0)), ("y", Json::from(-1.0))]);
		let types: Vec<Json> = j::a(&e, "types").iter().skip(1).cloned().collect();
		c.space.write(&obj! { "type" => j::at(&e, "type").clone(), "types" => Json::Array(types), "fields" => f }, c.txn(), FOREVER).await?;
	}
	let mut by = j::a(fields(&held), "by").to_vec();
	by.push(Json::from(account.as_str()));
	c.space.write(&tmpl("HouseWelcome", with(Some(fields(&held)), vec![("by", Json::Array(by))])), c.txn(), FOREVER).await?;
	let name = j::at(&c.actor, "name").clone();
	credit_for(&c.space, c.txn(), &account, &name, "willkommen", 3.0).await?;
	let name = key_text(&name);
	msg(c, j::s(&h, "charId"), "info", &format!("{name} bringt dir Brot und Salz zu deinem neuen Haus. Beides liegt in der Truhe."), MsgOpts::default()).await?;
	msg(c, "*", "emote", &format!("{name} bringt {} Brot und Salz: Möge in diesem Haus nie etwas fehlen!", txt(&h, "ownerName")), MsgOpts::default()).await
}

/// `tell`: in a transaction of its own the entry as it is now, rewritten with what was told; the credit for `who` with it.
async fn tell(space: &Space, ty: &str, char_id: &str, lines: &[String], change: impl FnOnce(&Json) -> Json, credit: Option<&Json>, now: f64) -> Result<f64> {
	let Some(room) = space.read_all(&tmpl("Character", obj! { "charId" => char_id }), None).await?.first().map(|e| j::s(fields(e), "room").to_owned()) else { return Ok(0.0) }; // on a ferry just now
	let txn = space.create_transaction(10_000.0).await?;
	let r: Result<bool> = async {
		let Some(e) = space.take_if_exists(&tmpl(ty, obj! { "charId" => char_id }), NO_WAIT, Some(&txn)).await? else { return Ok(false) };
		space.write(&tmpl(ty, change(fields(&e))), Some(&txn), FOREVER).await?;
		for text in lines { to_player(space, &obj! { "room" => room.as_str(), "to" => char_id, "kind" => "info", "text" => text.as_str(), "from" => "Willkommen", "fromId" => "willkommen", "at" => now }, Some(&txn)).await?; }
		if let Some(k) = credit { credit_for(space, Some(&txn), j::s(k, "accountId"), j::at(k, "name"), "willkommen", 5.0).await?; }
		Ok(true)
	}.await;
	match r {
		Ok(true) => { space.commit(&txn).await?; Ok(1.0) }
		Ok(false) => { space.abort(&txn).await?; Ok(0.0) }
		Err(e) => { let _ = space.abort(&txn).await; Err(e) }
	}
}

/// `welcomeTick` (job "market").
pub async fn welcome_tick(space: &Space, w: &Json, others: &[Space]) -> Result<f64> {
	let all: Vec<Space> = std::iter::once(space.clone()).chain(others.iter().cloned()).collect();
	let now = time_now();
	let mine: Vec<Json> = space.read_all(&obj! { "type" => "Companion" }, None).await?.iter().map(|e| fields(e).clone()).collect();
	let here: Vec<Json> = space.read_all(&obj! { "type" => "Newcomer" }, None).await?.iter().map(|e| fields(e).clone()).collect();
	let news = if mine.is_empty() { Vec::new() } else { all_of(&all, "Newcomer").await? };
	let companions = if mine.is_empty() && here.is_empty() { Vec::new() } else { all_of(&all, "Companion").await? };
	let mut did = 0.0;
	for k in &mine {
		if j::b(k, "off") { continue; }
		let (id, heard) = (j::s(k, "charId"), j::n(k, "heard"));
		let mut lines: Vec<String> = charges(k).iter().filter(|y| !holds(&news, y)).map(|y| { let name = txt(y, "name"); format!("{name} schaut sich jetzt allein weiter um. Danke, dass du {name} begleitet hast!") }).collect();
		lines.extend(waiting_for(&news, &companions, id, now).iter().filter(|n| j::n(n, "at") > heard).map(|n| { let name = txt(n, "name"); format!("{name} ist neu auf den Inseln und freut sich über Begleitung. „willkommen nimm {name}“, wenn du Zeit hast.") }));
		lines.extend(news.iter().filter(|n| j::s(n, "charId") != id && j::truthy(j::at(n, "help")) && j::no(n, "helpAt").unwrap_or(0.0) > heard && (!has_helper(n) || j::s(n, "helper") == id)).map(|n| format!("{} bittet um Hilfe: „{}“ Antworte im Chat.", txt(n, "name"), txt(n, "help"))));
		if !lines.is_empty() { did += tell(space, "Companion", id, &lines, |f| with(Some(f), vec![("heard", Json::from(now)), ("charges", Json::Array(held(&news, f)))]), None, now).await?; }
	}
	for n in &here {
		let id = j::s(n, "charId");
		if has_helper(n) {
			// its companion stopped: the wish stands anew, and all who accompany hear of it
			if let Some(mate) = companions.iter().find(|x| j::s(x, "charId") == j::s(n, "helper") && j::b(x, "off")) { did += tell(space, "Newcomer", id, &[format!("{} kann dich gerade nicht weiter begleiten. Dein Wunsch steht wieder; sobald sich jemand findet, bekommst du eine Nachricht.", txt(mate, "name"))], |f| with(Some(&without(f, &["helper", "helperName"])), vec![("at", Json::from(now))]), None, now).await?; }
			continue;
		}
		if !j::b(n, "wants") { continue; }
		let Some(k) = companions.iter().find(|x| charges(x).iter().any(|y| j::s(y, "charId") == id && j::n(y, "at") >= j::n(n, "at"))) else { continue };
		let first = !j::a(n, "thanked").iter().any(|a| a == j::at(k, "accountId")); // once for each two
		did += tell(space, "Newcomer", id, &[format!("{} begleitet dich in deinen ersten Tagen. Frag ruhig alles, am besten im Chat!", txt(k, "name"))], |f| { let mut thanked = j::a(f, "thanked").to_vec(); if !thanked.contains(j::at(k, "accountId")) { thanked.push(j::at(k, "accountId").clone()); } with(Some(f), vec![("helper", j::at(k, "charId").clone()), ("helperName", j::at(k, "name").clone()), ("thanked", Json::Array(thanked))]) }, Some(k).filter(|_| first), now).await?;
	}
	Ok(did + greet_houses(space, w, &all, now).await?)
}
async fn greet_houses(space: &Space, w: &Json, all: &[Space], now: f64) -> Result<f64> {
	let since = world_now_of(space, None).await? - DAY * patience_of(space, None).await?;
	let mut fresh: Vec<Json> = space.read_all(&tmpl("Building", obj! { "plan" => "huette" }), None).await?.iter().map(|e| fields(e).clone()).filter(|b| j::n(b, "builtAt") > since && !j::s(b, "accountId").starts_with("npc-") && !j::s(b, "owner").starts_with("npc-")).collect();
	if fresh.is_empty() { return Ok(0.0); }
	fresh.sort_by(|a, b| j::n(a, "builtAt").total_cmp(&j::n(b, "builtAt")).then_with(|| js::locale_compare(j::s(a, "buildId"), j::s(b, "buildId"))));
	let mut known: HashSet<String> = all_of(all, "HouseWelcome").await?.iter().map(|h| j::s(h, "accountId").to_owned()).collect();
	let mut did = 0.0;
	for b in &fresh {
		if !known.insert(j::s(b, "accountId").to_owned()) { continue; }
		let txn = space.create_transaction(10_000.0).await?;
		let r: Result<()> = async {
			space.write_unique(&tmpl("HouseWelcome", obj! { "accountId" => j::at(b, "accountId").clone(), "charId" => j::at(b, "owner").clone(), "ownerName" => j::at(b, "ownerName").clone(), "buildId" => j::at(b, "buildId").clone(), "room" => j::at(b, "room").clone(), "by" => Json::Array(vec![]), "at" => now }), Some(&txn), FOREVER, &["accountId"]).await?;
			for proto in GIFTS { if let Some(p) = resolve_prototype(space, proto).await? { spawn(space, Some(&txn), w, &p, At { location: j::s(b, "buildId").to_owned(), x: -1.0, y: -1.0, ..Default::default() }, &Json::Null).await?; } }
			to_player(space, &obj! { "room" => j::at(b, "room").clone(), "to" => j::at(b, "owner").clone(), "kind" => "info", "text" => format!("Willkommen in deiner neuen {}! Die Nachbarn haben dir Brot und Salz in die Truhe gelegt: Möge in diesem Haus nie etwas fehlen.", txt(b, "name")), "from" => "Willkommen", "fromId" => "willkommen", "at" => now }, Some(&txn)).await
		}.await;
		match r {
			Ok(()) => { space.commit(&txn).await?; did += 1.0; }
			Err(e) => { let _ = space.abort(&txn).await; if !e.is_unique_refusal() { return Err(e); } }
		}
	}
	Ok(did)
}

/// `welcomeView` (GET /api/willkommen).
pub async fn welcome_view(spaces: &[Space], char_id: &str, account: &str, guest: bool) -> Result<Json> {
	let now = time_now();
	let (news, companions) = (all_of(spaces, "Newcomer").await?, all_of(spaces, "Companion").await?);
	let mine = news.iter().find(|x| j::s(x, "charId") == char_id);
	let offer = companions.iter().find(|x| j::s(x, "charId") == char_id && !j::b(x, "off"));
	let mut since = None;
	for s in spaces { if since.is_none() { since = s.read_all(&tmpl("Account", obj! { "accountId" => account }), None).await?.first().map(|e| j::no(fields(e), "registeredAt").unwrap_or_else(|| j::n(fields(e), "createdAt"))); } }
	let names = |l: &[Json]| Json::Array(l.iter().map(|x| j::at(x, "name").clone()).collect());
	let mut o = obj! { "fresh" => Json::Bool(!guest && mine.is_none() && since.is_some_and(|t| now - t < NEW_MS)) };
	if let Some(m) = mine { j::set(&mut o, "wants", Json::Bool(j::b(m, "wants"))); if j::truthy(j::at(m, "helperName")) { j::set(&mut o, "helper", j::at(m, "helperName").clone()); } }
	j::set(&mut o, "offers", Json::Bool(offer.is_some()));
	j::set(&mut o, "charges", offer.map_or_else(|| Json::Array(vec![]), |k| names(&held(&news, k))));
	j::set(&mut o, "waiting", Json::Array(waiting_for(&news, &companions, char_id, now).iter().map(|x| j::at(x, "name").clone()).collect()));
	j::set(&mut o, "companions", Json::from(companions.iter().filter(|x| j::s(x, "charId") != char_id && !j::b(x, "off")).count() as f64));
	Ok(o)
}
