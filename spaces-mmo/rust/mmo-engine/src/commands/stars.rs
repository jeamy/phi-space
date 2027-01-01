//! The observatory (`server/engine/commands/stars.ts`): `sterne` tells which constellations stand in the sky, or looks at one.
use phi_json::Json;

use super::nature::note_nature;
use crate::clock::{season_now, world_now_of};
use crate::context::{msg, Ctx, MsgOpts};
use crate::j;
use crate::js;
use crate::space::{not_understood, refuse, Result};

const SEASONS: [&str; 4] = ["Frühling", "Sommer", "Herbst", "Winter"];

/// Runs the command of the module.
pub async fn run(c: &mut Ctx, _key: &str, arg: &str) -> Result<()> {
	let Some(d) = j::opt(c.w(), "sky").cloned() else { return refuse("In dieser Welt gibt es keine Sternwarte.") };
	if c.room() != j::s(&d, "room") { return refuse("Das große Fernrohr steht in der Sternwarte auf der Sterneninsel. „ziel“ zeigt, ob sie schon gebaut ist."); }
	let now = world_now_of(&c.space, c.txn()).await?;
	let hour = crate::worldtime::calendar(now).1;
	if (4.0..21.0).contains(&hour) { return refuse(format!("Solange es hell ist, siehst du keine Sterne. Komm zwischen 21 und 4 Uhr wieder; jetzt ist es {} Uhr.", phi_json::number_text(hour))); }
	let season = season_now(&c.space, now).await?;
	let figures = j::a(&d, "figures");
	let up: Vec<&Json> = figures.iter().filter(|f| season.is_none_or(|s| j::a(f, "seasons").iter().any(|x| x.as_f64() == Some(s)))).collect();
	let names = up.iter().map(|f| j::s(f, "name")).collect::<Vec<_>>().join(", ");
	let (said, me) = (js::lower(js::trim(arg)), c.char_id().to_owned());
	if said.is_empty() { return msg(c, &me, "look", &format!("Durch das große Fernrohr siehst du heute Nacht: {names}."), MsgOpts::default()).await; }
	let Some(f) = figures.iter().find(|x| j::s(x, "key") == said || js::lower(j::s(x, "name")) == said || js::lower(j::s(x, "latin")) == said || j::strs(j::a(x, "aliases")).contains(&said.as_str())) else {
		return not_understood(format!("Ein Sternbild „{}“ kennt das Himmelsbuch nicht. Heute Nacht siehst du: {names}.", js::slice16(js::trim(arg), 0, Some(30))));
	};
	if !up.iter().any(|x| std::ptr::eq(*x, f)) { return refuse(format!("{} steht jetzt nicht am Abendhimmel. Schau wieder im {}.", j::s(f, "name"), j::a(f, "seasons").iter().filter_map(Json::as_f64).map(|i| SEASONS[i as usize]).collect::<Vec<_>>().join(" oder im "))); }
	msg(c, &me, "look", &format!("{} ({})\n{}", j::s(f, "name"), j::s(f, "latin"), j::s(f, "look")), MsgOpts::default()).await?;
	note_nature(c, &[j::s(f, "key")]).await
}
