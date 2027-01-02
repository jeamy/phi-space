//! Sitting and lying in the open (`server/engine/commands/seats.ts`): `setzen` beside a lounger or a chair puts the figure on it.
use phi_json::{obj, Json};

use super::build::{cells, dist_to, refusal_locked, Rect};
use super::default::{place_in, relocate};
use crate::context::{msg, room_of, Ctx, MsgOpts};
use crate::fire::key_text;
use crate::j;
use crate::js;
use crate::occupancy::{cell_key, footprint, occupied_in, take_footprint, write_footprint};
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

/// `TURNS`: what one may turn, each with the words that name it.
const TURNS: [(&str, &[&str]); 5] = [("strandliege", &["liege", "lounger"]), ("gartensessel", &["sessel", "stuhl", "chair"]), ("gewaechshaus", &["gewächshaus", "gewaechshaus", "greenhouse"]), ("mauer", &["mauer", "wall"]), ("bach", &["bach", "brook"])];

/// `drehe`: one's own seat or greenhouse beside one turned a quarter clockwise, round its corner, its middle or its other corner; by a half where
/// none of these cells are free.
async fn drehe(c: &mut Ctx, arg: &str) -> Result<()> {
	let said = js::lower(js::trim(arg));
	let kind = TURNS.iter().find(|(_, words)| words.iter().any(|x| said.contains(x))).map(|(k, _)| *k);
	let at_me = (j::n(&c.actor, "x"), j::n(&c.actor, "y"));
	let far = |e: &Json| dist_to(at_me, Rect::of(fields(e)));
	let mut near: Vec<Json> = c.space.read_all(&tmpl("Building", obj! { "room" => c.room() }), None).await?.into_iter().filter(|e| { let p = j::s(fields(e), "plan"); TURNS.iter().any(|(k, _)| *k == p) && kind.is_none_or(|k| k == p) && far(e) <= beside() }).collect();
	near.sort_by(|a, b| far(a).total_cmp(&far(b)).then_with(|| js::locale_compare(j::s(fields(a), "buildId"), j::s(fields(b), "buildId"))));
	let Some(first) = near.first() else { return refuse("Neben dir steht nichts zum Drehen: keine Liege, kein Sessel, kein Gewächshaus, keine Mauer und kein Bach.") };
	let me = c.char_id().to_owned();
	let acc = c.account.as_ref().map(|a| j::s(a, "accountId").to_owned());
	let Some(mine) = near.iter().find(|e| j::s(fields(e), "owner") == me || acc.as_deref().is_some_and(|a| a == j::s(fields(e), "accountId"))) else { return refuse(format!("Das gehört {}; drehen darf nur, wer es gebaut hat.", key_text(j::at(fields(first), "ownerName")))) };
	let b = fields(mine).clone();
	let id = j::s(&b, "buildId").to_owned();
	let room = room_of(c, None).await?;
	let room_id = j::s(&room, "roomId").to_owned();
	let old = Rect::of(&b);
	let k = old.w - old.h;
	let mut at = if k == 0.0 { Some(old) } else { None };
	if k != 0.0 {
		crate::room_lock::hold_room_or_refuse(&c.space, &c.txn, &room_id).await?;
		// it stands there already: a green zone keeps it from nothing
		for d in [0.0, (k / 2.0).trunc(), k] {
			let r = Rect { x: old.x + d, y: old.y - d, w: old.h, h: old.w };
			if refusal_locked(c, &room, r, true, false, Some(&Json::from(id.as_str())), true).await?.is_none() { at = Some(r); break; }
		}
	}
	let Some(t) = c.space.take_if_exists(&obj! { "id" => j::at(mine, "id").clone() }, NO_WAIT, c.txn()).await? else { return refuse("Das ist gerade in Benutzung; bitte gleich noch einmal.") };
	let txn = c.txn().unwrap_or("").to_owned();
	if let Some(at) = at.filter(|_| k != 0.0) {
		take_footprint(&c.space, &txn, &room_id, &id).await?;
		write_footprint(&c.space, &txn, footprint(&room_id, &id, &at.json()), true).await?;
	}
	let stands = at.unwrap_or(old);
	let mut f = fields(&t).clone();
	for (k, v) in [("x", stands.x), ("y", stands.y), ("w", stands.w), ("h", stands.h)] { j::set(&mut f, k, v); }
	j::set(&mut f, "turn", (j::no(&b, "turn").unwrap_or(0.0) + if at.is_some() { 1.0 } else { 2.0 }) % 4.0);
	let types: Vec<Json> = j::a(&t, "types").iter().skip(1).cloned().collect();
	c.space.write(&obj! { "type" => j::at(&t, "type").clone(), "types" => Json::Array(types), "fields" => f.clone() }, c.txn(), FOREVER).await?;
	if does(j::s(&b, "plan")).is_none() {
		super::interior::turn_interior(&c.space, &txn, c.w(), &f, old).await?;
		// whoever turned it over its own feet steps off beside it
		if dist_to(at_me, stands) == 0.0 {
			let avoid: Vec<String> = cells(stands).iter().map(|p| cell_key(p.0, p.1)).collect();
			let off = place_in(c, &room, at_me, false, &avoid).await?;
			relocate(c, &room_id, off, false, None).await?;
		}
	}
	let name = key_text(j::at(&b, "name"));
	msg(c, &me, "info", &if at.is_some() { format!("Gedreht: {name}.") } else { format!("Halb gedreht: {name}. Für ein Viertel ist daneben kein Platz.") }, MsgOpts::default()).await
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
