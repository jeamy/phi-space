//! Compost and mowing (`server/engine/commands/compost.ts`): `kompost` lays waste on a heap, where `per` parts ripen to one piece
//! of fertiliser every `everyWorldMs`, counted on when a command touches it; `mähe` cuts grass for it.
use phi_json::{obj, Json};

use super::build::{amount, at_cell, dist_to, give_back, plan_of, put_back, rested, take_near, tire, Rect};
use super::garden::proto_name;
use super::trade::consume;
use crate::clock::world_now_of;
use crate::context::{inventory, items_named, msg, room_of, Ctx, MsgOpts};
use crate::fire::key_text;
use crate::j;
use crate::js;
use crate::rules::beside;
use crate::space::{fields, not_understood, refuse, tmpl, Error, Result};

fn txt(v: &Json) -> String { key_text(v) }
fn nt(n: f64) -> String { phi_json::number_text(n) }
fn compost_def(c: &Ctx) -> Result<Json> { match j::opt(c.w(), "compost") { Some(d) => Ok(d.clone()), None => refuse("In dieser Welt gibt es keinen Kompost.") } }
const AT_ONCE: f64 = 60.0;

/// `compostNow`: the heap (raw, ready, atWorldMs) brought up to `now`.
pub fn compost_now(d: &Json, h: Option<&Json>, now: f64) -> (f64, f64, f64) {
	let get = |k: &str, or: f64| h.and_then(|h| j::no(h, k)).unwrap_or(or);
	let (at, raw, ready) = (get("atWorldMs", now), get("raw", 0.0), get("ready", 0.0));
	let (per, every) = (j::n(d, "per"), j::n(d, "everyWorldMs"));
	let made = (raw / per).floor().min(((now - at) / every).floor().max(0.0));
	let left = raw - made * per;
	(left, ready + made, if left >= per { at + made * every } else { now })
}
fn heap(h: (f64, f64, f64)) -> Json { obj! { "raw" => h.0, "ready" => h.1, "atWorldMs" => h.2 } }
fn hours(ms: f64) -> String {
	let h = js::round(ms / 3_600_000.0);
	if h >= 1.0 { format!("{} {}", nt(h), if h == 1.0 { "Stunde" } else { "Stunden" }) } else { format!("{} Minuten", nt(1f64.max(js::round(ms / 60_000.0)))) }
}
fn heap_text(c: &Ctx, d: &Json, b: &Json, h: (f64, f64, f64), now: f64) -> String {
	let makes = proto_name(c, j::s(d, "makes"));
	let per = j::n(d, "per");
	let next = if h.0 >= per { format!("das nächste in etwa {}", hours(h.2 + j::n(d, "everyWorldMs") - now)) } else { format!("für das nächste fehlt noch etwas ({}/{})", nt(h.0), nt(per)) };
	format!("{} von {}: {}; {next}.", txt(j::at(b, "name")), txt(j::at(b, "ownerName")), if h.1 != 0.0 { format!("{}× {makes} fertig („kompost nimm“)", nt(h.1)) } else { format!("noch kein {makes} fertig") })
}
fn with_heap(b: &Json, h: (f64, f64, f64)) -> Json { let mut nb = b.clone(); j::set(&mut nb, "compost", heap(h)); nb }

/// Runs a command of the module.
pub async fn run(c: &mut Ctx, key: &str, arg: &str) -> Result<()> {
	match key { "kompost" => kompost(c, arg).await, "mähe" => maehe(c).await, k => Err(Error::Other(format!("unported: compost/{k}"))) }
}

async fn kompost(c: &mut Ctx, arg: &str) -> Result<()> {
	let d = compost_def(c)?;
	let parts: Vec<String> = js::re(r"\s+", "").split(js::trim(arg)).into_iter().map(|p| p.unwrap_or("").to_owned()).collect();
	let word = parts.first().cloned().unwrap_or_default();
	let tail = parts.get(1..).unwrap_or(&[]).join(" ");
	let plan = j::s(&d, "plan").to_owned();
	let account = c.account.as_ref().map(|a| j::at(a, "accountId").clone());
	let own = |b: &Json| account.as_ref() == Some(j::at(b, "accountId"));
	let me_at = (j::n(&c.actor, "x"), j::n(&c.actor, "y"));
	let mine_near = c.space.read_all(&tmpl("Building", obj! { "room" => c.room(), "plan" => plan.as_str() }), None).await?.iter().any(|e| { let b = fields(e); own(b) && dist_to(me_at, Rect::of(b)) <= beside() && at_cell(c, b) });
	let Ok(b) = take_near(c, "Building", "buildId", beside(), &|b: &Json| j::s(b, "plan") == plan && (!mine_near || own(b))).await? else {
		let dative = plan_of(c.w(), &plan).and_then(|p| j::so(p, "dative")).map_or_else(|| "einen Komposthaufen".to_owned(), |t| js::re("^einem ", "").replace(t, "einen "));
		return not_understood(format!("Geh direkt neben {dative} („bau komposthaufen“ steckt einen ab)."));
	};
	let now = world_now_of(&c.space, c.txn()).await?;
	let h = compost_now(&d, j::opt(&b, "compost"), now);
	let me = c.char_id().to_owned();
	let info = MsgOpts::default;
	if word.is_empty() { put_back(c, &with_heap(&b, h)).await?; let t = heap_text(c, &d, &b, h, now); return msg(c, &me, "info", &t, info()).await; }
	if js::re(r"^(?:fülle|fuelle|füllen|fill|add)$", "i").test(&word) {
		let (n, name) = amount(&tail);
		let takes = j::at(&d, "takes").clone();
		let inv: Vec<Json> = inventory(c).await?.into_iter().filter(|i| j::b(&takes, j::s(fields(i), "proto"))).collect();
		let hit = if name.is_empty() { None } else { items_named(c.w(), &inv, &name, None).into_iter().next() };
		let Some(hit) = hit else {
			let names = j::entries(&takes).map(|(p, _)| proto_name(c, p)).collect::<Vec<_>>().join(", ");
			return refuse(format!("Auf den Kompost kommen: {names}.{}", if name.is_empty() { String::new() } else { format!(" Davon trägst du kein „{}“.", js::slice16(&name, 0, Some(30))) }));
		};
		let proto = j::s(fields(&hit), "proto").to_owned();
		let have: Vec<Json> = inv.iter().map(fields).filter(|f| j::s(f, "proto") == proto && !j::b(f, "variety")).cloned().collect();
		let worth = j::n(&takes, &proto);
		let room = ((j::n(&d, "cap") - h.0) / worth).floor();
		if room < 1.0 { return refuse("Der Komposthaufen ist voll; lass ihn erst reifen."); }
		let k = n.unwrap_or(f64::INFINITY).min(have.len() as f64).min(room).min(AT_ONCE);
		if k < 1.0 { return refuse("Davon trägst du nichts Gewöhnliches."); }
		for f in have.iter().take(k as usize) { consume(c, f, &me).await?; }
		let next = (h.0 + k * worth, h.1, if h.0 >= j::n(&d, "per") { h.2 } else { now });
		put_back(c, &with_heap(&b, next)).await?;
		let text = format!("{} legt {} {} auf den Kompost.", txt(j::at(&c.actor, "name")), nt(k), proto_name(c, &proto));
		msg(c, "*", "emote", &text, info()).await?;
		let t = heap_text(c, &d, &b, next, now);
		return msg(c, &me, "info", &t, info()).await;
	}
	if js::re(r"^(?:nimm|nehmen|leere|leeren|take)$", "i").test(&word) {
		let owner = txt(j::at(&b, "ownerName"));
		if !own(&b) { return refuse(format!("Der Komposthaufen gehört {owner}; füllen darf ihn jeder, nehmen nur {owner}.")); }
		if h.1 == 0.0 { return refuse(heap_text(c, &d, &b, h, now)); }
		let k = h.1.min(AT_ONCE);
		put_back(c, &with_heap(&b, (h.0, h.1 - k, h.2))).await?;
		let got = give_back(c, &[(j::s(&d, "makes").to_owned(), k)]).await?;
		return msg(c, &me, "info", &format!("Du nimmst {} vom Kompost. Neben einem Beet oder Acker streut ihn „dünge“.", got.join(", ")), info()).await;
	}
	not_understood("So geht es: kompost, kompost fülle [n|alle] <ding>, kompost nimm.")
}

async fn maehe(c: &mut Ctx) -> Result<()> {
	let d = compost_def(c)?;
	let room = room_of(c, None).await?;
	let ground = j::a(&room, "ground");
	let (x, y) = (j::n(&c.actor, "x"), j::n(&c.actor, "y"));
	let tile = ground.get(y as usize).and_then(Json::as_str).and_then(|r| r.chars().nth(x as usize)).map(String::from);
	if c.room().starts_with("in-") || tile.as_deref() != Some(j::s(&d, "grass")) { return refuse("Hier wächst kein Gras; stell dich auf eine Wiese."); }
	let (now, rest) = rested(c).await?;
	tire(c, now, rest.as_ref()).await?;
	let got = give_back(c, &[(j::s(&d, "waste").to_owned(), j::n(&d, "mown"))]).await?;
	let text = format!("{} mäht ein Stück Wiese.", txt(j::at(&c.actor, "name")));
	msg(c, "*", "emote", &text, MsgOpts::default()).await?;
	let me = c.char_id().to_owned();
	msg(c, &me, "info", &format!("Du hast {} gemäht.", got.join(", ")), MsgOpts::default()).await
}
