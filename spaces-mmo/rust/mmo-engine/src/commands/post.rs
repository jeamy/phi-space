//! Presents by post (`server/engine/commands/post.ts`): `schicke`, `post`, `auspacken`; the Parcel, its way to the region its receiver
//! stands in, and back to its sender when nobody fetched it.
use phi_json::{obj, Json, Object};

use super::build::{amount, human};
use crate::clock::decay_now_of;
use crate::context::{check, inventory, items_named, msg, to_player, Ctx, MsgOpts};
use crate::fire::key_text;
use crate::handover::holders_of;
use crate::j;
use crate::js;
use crate::source::{hex, random_bytes, time_now};
use crate::space::{fields, not_understood, refuse, tmpl, Error, Result, Space, FOREVER, NO_WAIT};
use crate::tradeship::day_of;
use crate::transfer::{move_things, MoveOptions};

const DAY: f64 = 24.0 * 3_600_000.0;
fn nt(n: f64) -> String { phi_json::number_text(n) }
fn txt(f: &Json, k: &str) -> String { key_text(j::at(f, k)) }
fn spaces_of(c: &Ctx) -> Vec<Space> { std::iter::once(c.space.clone()).chain(c.elsewhere.iter().map(|(_, s)| s.clone())).collect() }
/// `players`: the registered players' figures of all regions, also those on a ferry; by name.
async fn players(spaces: &[Space]) -> Result<Vec<Json>> {
	let mut by: Vec<Json> = Vec::new();
	let mut set = |ch: Json| match by.iter_mut().find(|x| j::s(x, "charId") == j::s(&ch, "charId")) { Some(x) => *x = ch, None => by.push(ch) };
	for s in spaces {
		for e in s.read_all(&obj! { "type" => "Handover" }, None).await? { set(j::at(fields(&e), "character").clone()); }
		for e in s.read_all(&obj! { "type" => "Character" }, None).await? { set(fields(&e).clone()); }
	}
	by.retain(|ch| !j::b(ch, "guest") && !j::s(ch, "charId").starts_with("npc-"));
	by.sort_by(|a, b| js::locale_compare(j::s(a, "name"), j::s(b, "name")));
	Ok(by)
}
async fn sent_today(spaces: &[Space], account: &str) -> Result<f64> {
	let (mut n, day) = (0.0, day_of(time_now()).day);
	for s in spaces { for e in s.read_all(&tmpl("PostDay", obj! { "accountId" => account }), None).await? { if j::no(fields(&e), "day") == Some(day) { n += j::n(fields(&e), "n"); } } }
	Ok(n)
}
/// `parcelsOf`: by `holder` or `from`, the oldest first.
async fn parcels_of(spaces: &[Space], by: &str, who: &str) -> Result<Vec<Json>> {
	let mut f = Object::new();
	f.insert(by, Json::from(who));
	let t = tmpl("Parcel", Json::Object(f));
	let mut out = Vec::new();
	for s in spaces { out.extend(s.read_all(&t, None).await?.iter().map(|e| fields(e).clone())); }
	out.sort_by(|a, b| j::n(a, "at").total_cmp(&j::n(b, "at")).then_with(|| js::locale_compare(j::s(a, "parcelId"), j::s(b, "parcelId"))));
	Ok(out)
}
fn what_of(p: &Json) -> String { format!("{}× {}", nt(j::n(p, "count")), txt(p, "name")) }
async fn tell(space: &Space, txn: &str, room: &str, p: &Json) -> Result<()> {
	let text = if j::b(p, "back") { format!("Dein Päckchen an {} ist zurück: {}. Es wurde nicht abgeholt. „auspacken“ öffnet es.", txt(p, "toName"), what_of(p)) } else { format!("Ein Päckchen von {} ist da! „auspacken“ öffnet es.", txt(p, "fromName")) };
	to_player(space, &obj! { "room" => room, "to" => j::at(p, "holder").clone(), "kind" => "info", "text" => text, "from" => "Geschenkpost", "fromId" => "post", "at" => time_now() }, Some(txn)).await
}
fn anew(e: &Json, f: Object) -> Json {
	let types: Vec<Json> = j::a(e, "types").iter().skip(1).cloned().collect();
	obj! { "type" => j::at(e, "type").clone(), "types" => Json::Array(types), "fields" => Json::Object(f) }
}
fn with(p: &Json, set: &[(&str, Json)]) -> Json { let mut o = j::object(p); for (k, v) in set { o.insert(*k, v.clone()); } Json::Object(o) }

/// Runs a command of the module.
pub async fn run(c: &mut Ctx, key: &str, arg: &str) -> Result<()> {
	let Some(d) = j::opt(c.w(), "post").cloned() else { return refuse("In dieser Welt gibt es keine Post.") };
	match key { "schicke" => send(c, &d, arg).await, "post" => list(c, &d).await, _ => unpack(c, arg).await }
}

async fn send(c: &mut Ctx, d: &Json, arg: &str) -> Result<()> {
	let Some(a) = c.account.as_ref().filter(|a| !j::b(a, "guest")) else { return refuse("Gäste können noch nichts verschicken; registriere dich dafür.") };
	let account = j::s(a, "accountId").to_owned();
	if !human(c) { return refuse("Die Post ist für die Menschen der Inseln."); }
	let Some(m) = js::caps(&js::re(r"^(.+?)\s+(?:an|to|für)\s+([^:]+?)\s*(?::\s*(.*))?$", "i"), js::trim(arg)) else { return not_understood("So geht es: schicke [n|alle] <ding> an <person>: <ein paar Worte>") };
	let (m1, to) = (m[1].clone().unwrap_or_default(), m[2].clone().unwrap_or_default());
	let (asked, name) = amount(&m1);
	let inv = inventory(c).await?;
	let hits = items_named(c.w(), &inv, &name, None);
	let Some(item) = hits.first().map(|i| fields(i).clone()) else { return not_understood(format!("Du trägst nichts, was „{}“ heißt.", js::slice16(&name, 0, Some(30)))) };
	let same: Vec<Json> = hits.iter().map(|i| fields(i).clone()).filter(|f| j::at(f, "proto") == j::at(&item, "proto")).collect();
	let (most, item_name) = (j::n(d, "perParcel"), txt(&item, "name"));
	let n = asked.unwrap_or((same.len() as f64).min(most));
	if n < 1.0 || n > most { return refuse(format!("In ein Päckchen passen 1 bis {} Stück.", nt(most))); }
	if (same.len() as f64) < n { return refuse(format!("Du trägst nur {}× {item_name}.", same.len())); }
	let spaces = spaces_of(c);
	let low = js::lower(&to);
	let Some(who) = players(&spaces).await?.into_iter().find(|ch| js::lower(j::s(ch, "name")) == low) else { return not_understood(format!("Eine Mitspielerin oder einen Mitspieler namens „{}“ gibt es nicht.", js::slice16(&to, 0, Some(30)))) };
	let me = c.char_id().to_owned();
	let (holder, to_name) = (j::s(&who, "charId").to_owned(), txt(&who, "name"));
	if holder == me { return refuse("Dir selbst brauchst du nichts zu schicken."); }
	check(c, j::s(&item, "locks"), "give", &format!("{item_name} lässt sich nicht weitergeben.")).await?;
	let per_day = j::n(d, "perDay");
	if sent_today(&spaces, &account).await? >= per_day { return refuse(format!("Heute hast du schon {} Päckchen verschickt. Morgen geht es weiter.", nt(per_day))); }
	let parcel = format!("pak-{}", hex(&random_bytes(6)));
	let kept = decay_now_of(&c.space, c.txn()).await?;
	for one in same.iter().take(n as usize) {
		let Some(e) = c.space.take(&tmpl("Item", obj! { "itemId" => j::at(one, "itemId").clone(), "location" => me.as_str() }), NO_WAIT, c.txn()).await? else { return refuse(format!("{item_name} ist gerade nicht greifbar.")) };
		let mut g = j::object(fields(&e));
		g.insert("location", Json::from(parcel.as_str())); g.insert("x", Json::from(-1.0)); g.insert("y", Json::from(-1.0));
		if j::b(fields(&e), "turns") { if let Some(at) = j::no(fields(&e), "turnsAtMs") { g.remove("turns"); g.insert("turnsAtMs", Json::from((at - kept).max(0.0))); } }
		c.space.write(&anew(&e, g), c.txn(), FOREVER).await?;
	}
	let words = js::slice16(js::trim(m[3].as_deref().unwrap_or("")), 0, Some(j::n(d, "words") as isize)).to_owned();
	let here = c.space.read_all(&tmpl("Character", obj! { "charId" => holder.as_str() }), None).await?.first().map(|e| j::s(fields(e), "room").to_owned());
	let p = obj! { "parcelId" => parcel.as_str(), "holder" => holder.as_str(), "from" => me.as_str(), "fromName" => j::at(&c.actor, "name").clone(), "fromAccount" => account.as_str(), "toName" => j::at(&who, "name").clone(),
		"proto" => j::at(&item, "proto").clone(), "name" => j::at(&item, "name").clone(), "count" => n, "words" => words, "at" => time_now(), "told" => Json::Bool(here.is_some()) };
	c.space.write(&tmpl("Parcel", p.clone()), c.txn(), FOREVER).await?;
	let had = c.space.take_if_exists(&tmpl("PostDay", obj! { "accountId" => account.as_str() }), 5_000.0, c.txn()).await?;
	let day = day_of(time_now()).day;
	let was = had.as_ref().map(fields).filter(|f| j::no(f, "day") == Some(day)).map_or(0.0, |f| j::n(f, "n"));
	c.space.write(&tmpl("PostDay", obj! { "accountId" => account.as_str(), "day" => day, "n" => was + 1.0 }), c.txn(), FOREVER).await?;
	if let Some(room) = here { tell(&c.space, &c.txn, &room, &p).await?; }
	msg(c, &me, "info", &format!("Dein Päckchen mit {} ist unterwegs zu {to_name}.", what_of(&p)), MsgOpts::default()).await
}

async fn list(c: &mut Ctx, d: &Json) -> Result<()> {
	let (spaces, me) = (spaces_of(c), c.char_id().to_owned());
	let mine = parcels_of(&spaces, "holder", &me).await?;
	let sent = parcels_of(&spaces, "from", &me).await?;
	let mut lines: Vec<String> = mine.iter().map(|p| if j::b(p, "back") { format!("Zurück von {}: {}.", txt(p, "toName"), what_of(p)) } else { format!("Ein Päckchen von {}.", txt(p, "fromName")) }).collect();
	lines.push(if mine.is_empty() { "Für dich ist gerade kein Päckchen da." } else { "„auspacken“ öffnet das älteste." }.to_owned());
	for p in sent.iter().filter(|p| !j::b(p, "back")) { lines.push(format!("Noch nicht ausgepackt: {} an {}.", what_of(p), txt(p, "toName"))); }
	if let Some(a) = c.account.as_ref().filter(|a| !j::b(a, "guest")) {
		let left = (j::n(d, "perDay") - sent_today(&spaces, j::s(a, "accountId")).await?).max(0.0);
		lines.push(format!("Heute kannst du noch {} Päckchen verschicken: „schicke muschel an <person>: viele Grüße“.", nt(left)));
	}
	msg(c, &me, "look", &lines.join("\n"), MsgOpts::default()).await
}

async fn unpack(c: &mut Ctx, arg: &str) -> Result<()> {
	let me = c.char_id().to_owned();
	let from = js::lower(&js::re(r"^(?:von|from)\s+", "i").replace(js::trim(arg), ""));
	let fits = |p: &&Json| from.is_empty() || js::lower(&txt(p, if j::b(p, "back") { "toName" } else { "fromName" })) == from;
	let here = parcels_of(std::slice::from_ref(&c.space), "holder", &me).await?;
	let Some(p) = here.iter().find(fits).cloned() else {
		return refuse(if parcels_of(&spaces_of(c), "holder", &me).await?.iter().any(|p| fits(&p)) { "Das Päckchen ist noch unterwegs zu dir. Gleich ist es da." } else { "Für dich ist gerade kein Päckchen da." });
	};
	let id = j::s(&p, "parcelId");
	if c.space.take_if_exists(&tmpl("Parcel", obj! { "parcelId" => id }), 5_000.0, c.txn()).await?.is_none() { return refuse("Das ging gerade nicht; bitte noch einmal."); }
	let kept = decay_now_of(&c.space, c.txn()).await?;
	for one in c.space.read_all(&tmpl("Item", obj! { "location" => id }), c.txn()).await? {
		let Some(e) = c.space.take(&tmpl("Item", obj! { "itemId" => j::at(fields(&one), "itemId").clone(), "location" => id }), NO_WAIT, c.txn()).await? else { return refuse("Das ging gerade nicht; bitte noch einmal.") };
		let mut g = j::object(fields(&e));
		g.insert("location", Json::from(me.as_str())); g.insert("x", Json::from(-1.0)); g.insert("y", Json::from(-1.0));
		if !j::b(fields(&e), "turns") { if let Some(left) = j::no(fields(&e), "turnsAtMs") { g.insert("turns", Json::Bool(true)); g.insert("turnsAtMs", Json::from(kept + left)); } }
		c.space.write(&anew(&e, g), c.txn(), FOREVER).await?;
	}
	let back = j::b(&p, "back");
	let text = if back { format!("Du packst dein Päckchen an {} wieder aus: {}.", txt(&p, "toName"), what_of(&p)) } else { format!("Du packst das Päckchen von {} aus: {}.", txt(&p, "fromName"), what_of(&p)) };
	msg(c, &me, "info", &text, MsgOpts::default()).await?;
	if !back && !j::s(&p, "words").is_empty() { msg(c, &me, "info", &format!("Dabei liegt ein Zettel von {}: „{}“", txt(&p, "fromName"), j::s(&p, "words")), MsgOpts::default()).await?; }
	Ok(())
}

/// `postTick`: every parcel here is told, carried after its receiver, or sent back when nobody fetched it (job "market").
pub async fn post_tick(space: &Space, w: &Json, others: &[Space]) -> Result<f64> {
	let Some(d) = j::opt(w, "post") else { return Ok(0.0) };
	let mut did = 0.0;
	for seen in space.read_all(&obj! { "type" => "Parcel" }, None).await? {
		let was = fields(&seen);
		let late = !j::b(was, "back") && time_now() - j::n(was, "at") > j::n(d, "keepMs");
		let p = if late { with(was, &[("holder", j::at(was, "from").clone()), ("back", Json::Bool(true)), ("told", Json::Bool(false))]) } else { was.clone() };
		let who = tmpl("Character", obj! { "charId" => j::at(&p, "holder").clone() });
		let here = space.read_all(&who, None).await?.first().map(|e| j::s(fields(e), "room").to_owned());
		let mut there: Option<&Space> = None;
		if here.is_none() { for s in others { if s.count(&who, None).await? > 0.0 { there = Some(s); break; } } }
		if !late && (if here.is_some() { j::b(&p, "told") } else { there.is_none() }) { continue; } // lies where it belongs, or its receiver is on a ferry just now
		let txn = space.create_transaction(60_000.0).await?;
		let r: Result<bool> = async {
			if space.take_if_exists(&obj! { "id" => seen.get("id").cloned().unwrap_or(Json::Null) }, NO_WAIT, Some(&txn)).await?.is_none() { return Ok(false); } // opened or carried right now
			if let Some(there) = there {
				// an earlier try may have got as far as writing it there, and it may be opened since: then nothing of it is left here
				let id = j::s(&p, "parcelId");
				move_things(space, there, id, id, &MoveOptions { holders: holders_of(w), anywhere: true }).await?;
				if there.count(&tmpl("Parcel", obj! { "parcelId" => id }), None).await? == 0.0 && there.count(&tmpl("Item", obj! { "location" => id }), None).await? > 0.0 { there.write(&tmpl("Parcel", with(&p, &[("told", Json::Bool(false))])), None, FOREVER).await?; }
			} else {
				if let Some(room) = &here { tell(space, &txn, room, &p).await?; }
				space.write(&tmpl("Parcel", with(&p, &[("told", Json::Bool(here.is_some()))])), Some(&txn), FOREVER).await?;
			}
			Ok(true)
		}.await;
		match r {
			Ok(true) => { space.commit(&txn).await?; did += 1.0; }
			Ok(false) => space.abort(&txn).await?,
			Err(e) => { let _ = space.abort(&txn).await; return Err(e); }
		}
	}
	Ok(did)
}

/// `postView`: the post as its page shows it (GET /api/post).
pub async fn post_view(w: &Json, spaces: &[Space], char_id: &str, account: &str, guest: bool) -> std::result::Result<Json, Error> {
	let Some(d) = j::opt(w, "post") else { return Ok(Json::Null) };
	let icon = |p: &Json| format!("/assets/{}/{}", j::s(w, "id"), j::by(j::a(w, "prototypes"), "key", j::s(p, "proto")).and_then(|x| j::so(x, "icon")).unwrap_or(""));
	let left = if guest { 0.0 } else { (j::n(d, "perDay") - sent_today(spaces, account).await?).max(0.0) };
	let people: Vec<Json> = players(spaces).await?.iter().filter(|ch| j::s(ch, "charId") != char_id).map(|ch| j::at(ch, "name").clone()).collect();
	let mine: Vec<Json> = parcels_of(spaces, "holder", char_id).await?.iter().map(|p| if j::b(p, "back") { obj! { "id" => j::at(p, "parcelId").clone(), "from" => j::at(p, "toName").clone(), "back" => Json::Bool(true), "what" => what_of(p), "icon" => icon(p) } }
		else { obj! { "id" => j::at(p, "parcelId").clone(), "from" => j::at(p, "fromName").clone() } }).collect();
	let sent: Vec<Json> = parcels_of(spaces, "from", char_id).await?.iter().filter(|p| !j::b(p, "back")).map(|p| obj! { "id" => j::at(p, "parcelId").clone(), "to" => j::at(p, "toName").clone(), "what" => what_of(p), "icon" => icon(p) }).collect();
	Ok(obj! { "left" => left, "perParcel" => j::at(d, "perParcel").clone(), "words" => j::at(d, "words").clone(), "days" => (j::n(d, "keepMs") / DAY).round(), "people" => Json::Array(people), "mine" => Json::Array(mine), "sent" => Json::Array(sent) })
}
