//! The observatory (`server/engine/commands/stars.ts`): `sterne` tells what is found in the real sky over a city, or looks at a constellation, the
//! Moon or a planet.
use phi_json::Json;

use super::nature::note_nature;
use crate::clock::world_now_of;
use crate::context::{msg, Ctx, MsgOpts};
use crate::j;
use crate::js;
use crate::space::{not_understood, refuse, Result};

/// `SEEN_FROM`, `highest`, `seenFrom` (`shared/sky.ts`): how high the middle of a constellation must rise over a place.
const SEEN_FROM: f64 = 8.0;
fn highest(dec: f64, lat: f64) -> f64 { 90.0 - (lat - dec).abs() }
fn seen_from(dec: f64, lat: f64) -> bool { highest(dec, lat) >= SEEN_FROM }

fn names(x: &Json) -> Vec<String> {
	let mut out = vec![j::s(x, "key").to_owned(), js::lower(j::s(x, "name"))];
	if j::b(x, "latin") { out.push(js::lower(j::s(x, "latin"))); }
	out.extend(j::strs(j::a(x, "aliases")).into_iter().map(str::to_owned));
	out
}
/// `aimed`: what is said apart into the thing looked at and the city at its end; the first city when none is named.
fn aimed<'a>(d: &'a Json, said: &str) -> (String, &'a Json) {
	let line = js::re(r"\s+aus$", "").replace(&js::lower(js::trim(said)), "");
	let cities = j::a(d, "cities");
	for city in cities {
		for n in names(city) {
			if line == n { return (String::new(), city); }
			if let Some(rest) = line.strip_suffix(&format!(" {n}")) {
				let what = js::re(r"\s+(?:von|über|ueber|aus|in|from|over)$", "").replace(rest, "");
				let what = js::re(r"^(?:von|über|ueber|aus|in|from|over)$", "").replace(&what, "");
				return (js::trim(&what).to_owned(), city);
			}
		}
	}
	(line.to_string(), &cities[0])
}

/// Runs the command of the module.
pub async fn run(c: &mut Ctx, _key: &str, arg: &str) -> Result<()> {
	let Some(d) = j::opt(c.w(), "sky").cloned() else { return refuse("In dieser Welt gibt es keine Sternwarte.") };
	if c.room() != j::s(&d, "room") { return refuse("Das große Fernrohr steht in der Sternwarte auf der Sterneninsel. „ziel“ zeigt, ob sie schon gebaut ist."); }
	let hour = crate::worldtime::calendar(world_now_of(&c.space, c.txn()).await?).1;
	if (4.0..21.0).contains(&hour) { return refuse(format!("Solange es hell ist, siehst du keine Sterne. Komm zwischen 21 und 4 Uhr wieder; jetzt ist es {} Uhr.", phi_json::number_text(hour))); }
	let (what, city) = aimed(&d, arg);
	let (figures, bodies, lat, place) = (j::a(&d, "figures"), j::a(&d, "bodies"), j::n(city, "lat"), j::s(city, "name"));
	let list = |xs: &mut dyn Iterator<Item = &Json>| xs.map(|f| j::s(f, "name")).collect::<Vec<_>>().join(", ");
	let up = list(&mut figures.iter().filter(|f| seen_from(j::n(f, "dec"), lat)));
	let me = c.char_id().to_owned();
	if what.is_empty() { return msg(c, &me, "look", &format!("Durch das große Fernrohr siehst du den Himmel über {place}. Im Lauf des Jahres ziehen vorbei: {up}. Dazu {}.", list(&mut bodies.iter())), MsgOpts::default()).await; }
	let figure = figures.iter().find(|x| names(x).contains(&what));
	let Some(x) = figure.or_else(|| bodies.iter().find(|x| names(x).contains(&what))) else { return not_understood(format!("„{}“ kennt das Himmelsbuch nicht. Über {place} findest du: {up}.", js::slice16(&what, 0, Some(30)))) };
	let name = j::s(x, "name");
	if let Some(dec) = figure.map(|f| j::n(f, "dec")).filter(|dec| !seen_from(*dec, lat)) {
		let from = j::a(&d, "cities").iter().reduce(|a, x| if highest(dec, j::n(x, "lat")) > highest(dec, j::n(a, "lat")) { x } else { a }).map_or("", |x| j::s(x, "name"));
		return refuse(format!("{name} steigt über {place} nie hoch genug über den Horizont. Schau von einer anderen Stadt, zum Beispiel von {from}."));
	}
	let text = if figure.is_some() { format!("{name} ({})\n{}", j::s(x, "latin"), j::s(x, "look")) } else { format!("{name}\n{}", j::s(x, "look")) };
	msg(c, &me, "look", &text, MsgOpts::default()).await?;
	note_nature(c, &[j::s(x, "key")]).await
}
