//! Sitting and lying in the open (`server/engine/commands/seats.ts`): `setzen` beside a lounger or a chair puts the figure on it.
use phi_json::{obj, Json};

use super::build::{dist_to, Rect};
use super::default::relocate;
use crate::context::{msg, Ctx, MsgOpts};
use crate::fire::key_text;
use crate::j;
use crate::js;
use crate::occupancy::occupied_in;
use crate::rules::beside;
use crate::space::{fields, refuse, tmpl, Result};

/// `SEATS` (`shared/seats.ts`).
fn does(plan: &str) -> Option<&'static str> {
	match plan {
		"strandliege" => Some("legt sich auf die Strandliege und schaut in den Himmel."),
		"gartensessel" => Some("macht es sich im Gartensessel bequem."),
		_ => None,
	}
}

/// `setzen`.
pub async fn setzen(c: &mut Ctx, arg: &str) -> Result<()> {
	if j::truthy(j::at(&c.actor, "rides")) { return refuse("Steig erst vom Pferd („absteigen“)."); }
	// named: that kind; else whatever stands nearest
	let said = js::lower(js::trim(arg));
	let has = |words: &[&str]| words.iter().any(|x| said.contains(x));
	let kind = if has(&["liege", "lounger"]) { Some("strandliege") } else if has(&["sessel", "stuhl", "chair"]) { Some("gartensessel") } else { None };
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
