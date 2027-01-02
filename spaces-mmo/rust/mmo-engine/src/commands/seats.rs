//! Sitting and lying in the open (`server/engine/commands/seats.ts`): `setzen` beside a lounger or a chair puts the figure on it.
use phi_json::{obj, Json};

use super::build::{dist_to, refusal_locked, Rect};
use super::default::relocate;
use crate::context::{msg, room_of, Ctx, MsgOpts};
use crate::fire::key_text;
use crate::j;
use crate::js;
use crate::occupancy::{footprint, occupied_in, take_footprint, write_footprint};
use crate::rules::beside;
use crate::space::{fields, refuse, tmpl, Result, FOREVER, NO_WAIT};

/// `SEATS` (`shared/seats.ts`).
fn does(plan: &str) -> Option<&'static str> {
	match plan {
		"strandliege" => Some("legt sich auf die Strandliege und schaut in den Himmel."),
		"gartensessel" => Some("macht es sich im Gartensessel bequem."),
		_ => None,
	}
}

/// `kindOf`: the kind of seat a line names.
fn kind_of(arg: &str) -> Option<&'static str> {
	let said = js::lower(js::trim(arg));
	let has = |words: &[&str]| words.iter().any(|x| said.contains(x));
	if has(&["liege", "lounger"]) { Some("strandliege") } else if has(&["sessel", "stuhl", "chair"]) { Some("gartensessel") } else { None }
}

pub async fn run(c: &mut Ctx, key: &str, arg: &str) -> Result<()> { if key == "drehe" { drehe(c, arg).await } else { setzen(c, arg).await } }

/// `drehe`: one's own seat beside one turned a quarter clockwise, a lounger by a half where the other cells are not free.
async fn drehe(c: &mut Ctx, arg: &str) -> Result<()> {
	let kind = kind_of(arg);
	let at_me = (j::n(&c.actor, "x"), j::n(&c.actor, "y"));
	let far = |e: &Json| dist_to(at_me, Rect::of(fields(e)));
	let mut near: Vec<Json> = c.space.read_all(&tmpl("Building", obj! { "room" => c.room() }), None).await?.into_iter().filter(|e| { let p = j::s(fields(e), "plan"); does(p).is_some() && kind.is_none_or(|k| k == p) && far(e) <= beside() }).collect();
	near.sort_by(|a, b| far(a).total_cmp(&far(b)).then_with(|| js::locale_compare(j::s(fields(a), "buildId"), j::s(fields(b), "buildId"))));
	let Some(first) = near.first() else { return refuse("Neben dir steht keine Liege und kein Sessel zum Drehen.") };
	let me = c.char_id().to_owned();
	let acc = c.account.as_ref().map(|a| j::s(a, "accountId").to_owned());
	let Some(mine) = near.iter().find(|e| j::s(fields(e), "owner") == me || acc.as_deref().is_some_and(|a| a == j::s(fields(e), "accountId"))) else { return refuse(format!("Das gehört {}; drehen darf nur, wer es gebaut hat.", key_text(j::at(fields(first), "ownerName")))) };
	let b = fields(mine).clone();
	let id = j::s(&b, "buildId").to_owned();
	let room = room_of(c, None).await?;
	let room_id = j::s(&room, "roomId").to_owned();
	let old = Rect::of(&b);
	let long = old.w != old.h;
	let rect = Rect { x: old.x, y: old.y, w: old.h, h: old.w };
	if long { crate::room_lock::hold_room_or_refuse(&c.space, &c.txn, &room_id).await?; }
	let quarter = !long || refusal_locked(c, &room, rect, false, false, Some(&Json::from(id.as_str())), true).await?.is_none();
	let Some(t) = c.space.take_if_exists(&obj! { "id" => j::at(mine, "id").clone() }, NO_WAIT, c.txn()).await? else { return refuse("Das ist gerade in Benutzung; bitte gleich noch einmal.") };
	let at = if quarter { rect } else { old };
	if long && quarter {
		let txn = c.txn().unwrap_or("").to_owned();
		take_footprint(&c.space, &txn, &room_id, &id).await?;
		write_footprint(&c.space, &txn, footprint(&room_id, &id, &at.json()), true).await?;
	}
	let mut f = fields(&t).clone();
	for (k, v) in [("x", at.x), ("y", at.y), ("w", at.w), ("h", at.h)] { j::set(&mut f, k, v); }
	j::set(&mut f, "turn", (j::no(&b, "turn").unwrap_or(0.0) + if quarter { 1.0 } else { 2.0 }) % 4.0);
	let types: Vec<Json> = j::a(&t, "types").iter().skip(1).cloned().collect();
	c.space.write(&obj! { "type" => j::at(&t, "type").clone(), "types" => Json::Array(types), "fields" => f }, c.txn(), FOREVER).await?;
	let name = key_text(j::at(&b, "name"));
	msg(c, &me, "info", &if quarter { format!("Gedreht: {name}.") } else { format!("Halb gedreht: {name}. Für ein Viertel ist daneben kein Platz.") }, MsgOpts::default()).await
}

/// `setzen`.
pub async fn setzen(c: &mut Ctx, arg: &str) -> Result<()> {
	if j::truthy(j::at(&c.actor, "rides")) { return refuse("Steig erst vom Pferd („absteigen“)."); }
	// named: that kind; else whatever stands nearest
	let kind = kind_of(arg);
	let me = (j::n(&c.actor, "x"), j::n(&c.actor, "y"));
	let far = |b: &Json| dist_to(me, Rect::of(b));
	let mut seats: Vec<Json> = c.space.read_all(&tmpl("Building", obj! { "room" => c.room() }), None).await?.iter().map(|e| fields(e).clone()).filter(|b| does(j::s(b, "plan")).is_some() && kind.is_none_or(|k| k == j::s(b, "plan")) && far(b) <= beside()).collect();
	seats.sort_by(|a, b| far(a).total_cmp(&far(b)).then_with(|| js::locale_compare(j::s(a, "buildId"), j::s(b, "buildId"))));
	let Some(first) = seats.first() else { return refuse("Neben dir steht nichts zum Sitzen. „bau strandliege“ und „bau gartensessel“ stellen etwas auf.") };
	if far(first) == 0.0 { return refuse("Du hast es dir schon bequem gemacht."); }
	let room = c.room().to_owned();
	let taken = occupied_in(&c.space, &room, Some(c.char_id())).await?;
	let on = |b: &Json| taken.iter().find(|(k, _)| { let mut p = k.split(',').map(js::to_number); dist_to((p.next().unwrap_or(f64::NAN), p.next().unwrap_or(f64::NAN)), Rect::of(b)) == 0.0 }).map(|(_, n)| n.clone());
	let Some(free) = seats.iter().find(|b| on(b).is_none()) else { return refuse(format!("Da sitzt schon {}.", on(first).unwrap_or_default())) };
	relocate(c, &room, (j::n(free, "x"), j::n(free, "y")), true, None).await?;
	let text = format!("{} {}", key_text(j::at(&c.actor, "name")), does(j::s(free, "plan")).unwrap_or_default());
	msg(c, "*", "emote", &text, MsgOpts::default()).await
}
