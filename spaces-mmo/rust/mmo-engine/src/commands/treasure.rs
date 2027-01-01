//! Something special on every island (`server/engine/commands/treasure.ts`): `suche` looks for the treasure of a place, once a day.
use phi_json::{obj, Json};

use super::build::{give_back, human};
use crate::context::{msg, Ctx, MsgOpts};
use crate::fire::key_text;
use crate::j;
use crate::source::{random, time_now};
use crate::space::{fields, refuse, tmpl, Result, FOREVER};
use crate::tradeship::day_of;

/// Runs the command of the module.
pub async fn run(c: &mut Ctx, _key: &str, _arg: &str) -> Result<()> {
	let Some(d) = j::opt(c.w(), "treasures").cloned() else { return refuse("In dieser Welt gibt es keine Inselschätze.") };
	let w = c.world.clone();
	let places = j::a(&d, "places");
	let Some(place) = j::by(places, "room", c.room()) else {
		let rooms = j::ao(&w, "allRooms").unwrap_or(j::a(&w, "rooms"));
		let list = places.iter().map(|p| { let id = j::s(p, "room"); let r = j::by(rooms, "roomId", id); format!("{} ({})", r.map_or(id, |r| j::s(r, "name")), r.and_then(|r| j::so(r, "island")).unwrap_or("")) }).collect::<Vec<_>>().join(", ");
		return refuse(format!("Hier liegt kein Inselschatz. Suchen lohnt sich hier: {list}."));
	};
	let Some(a) = c.account.as_ref().filter(|a| !j::b(a, "guest")) else { return refuse("Gäste können noch keine Schätze suchen; registriere dich dafür.") };
	let account = j::s(a, "accountId").to_owned();
	if !human(c) { return refuse("Die Schätze sind für die Menschen der Inseln."); }
	let (key, day, room) = (tmpl("TreasureHunt", obj! { "accountId" => account.as_str() }), day_of(time_now()).day, c.room().to_owned());
	let mut today = 0;
	for s in std::iter::once(&c.space).chain(c.elsewhere.iter().map(|(_, s)| s)) { for e in s.read_all(&key, None).await? { if j::no(fields(&e), "day") == Some(day) { today += j::a(fields(&e), "rooms").len(); } } }
	let had = c.space.take_if_exists(&key, 5_000.0, c.txn()).await?.map(|e| fields(&e).clone());
	let mut rooms: Vec<Json> = had.as_ref().filter(|h| j::no(h, "day") == Some(day)).map_or_else(Vec::new, |h| j::a(h, "rooms").to_vec());
	if rooms.iter().any(|r| r.as_str() == Some(&room)) { return refuse("Hier hast du heute schon gesucht. Morgen kann wieder etwas da sein."); }
	let per_day = j::n(&d, "perDay");
	if today as f64 >= per_day { return refuse(format!("Du hast heute schon an {} Orten gesucht. Morgen geht es weiter.", phi_json::number_text(per_day))); }
	let mut tries = had.as_ref().map_or_else(phi_json::Object::new, |h| j::object(j::at(h, "tries")));
	let count = tries.get(&room).and_then(Json::as_f64).unwrap_or(0.0) + 1.0;
	let lucky = random() < j::n(place, "chance") || count >= j::n(place, "sure");
	rooms.push(Json::from(room.as_str()));
	tries.insert(room.as_str(), Json::from(if lucky { 0.0 } else { count }));
	c.space.write(&tmpl("TreasureHunt", obj! { "accountId" => account.as_str(), "day" => day, "rooms" => Json::Array(rooms), "tries" => Json::Object(tries) }), c.txn(), FOREVER).await?;
	let (me, search) = (c.char_id().to_owned(), j::s(place, "search"));
	if !lucky {
		let got = give_back(c, &[(j::s(place, "small").to_owned(), 1.0)]).await?;
		return msg(c, &me, "info", &format!("{search} Diesmal findest du nur {}. Aber wer weiß, was morgen hier liegt.", got.join(", ")), MsgOpts::default()).await;
	}
	let finds = j::a(place, "finds");
	let mut at = random() * finds.iter().map(|x| j::n(x, "weight")).sum::<f64>();
	let find = finds.iter().find(|x| { at -= j::n(x, "weight"); at < 0.0 }).or(finds.last()).map_or("", |x| j::s(x, "proto"));
	let got = give_back(c, &[(find.to_owned(), 1.0)]).await?;
	msg(c, &me, "info", &format!("{search} Da leuchtet etwas: Du hast einen Inselschatz gefunden! {}.", got.join(", ")), MsgOpts::default()).await?;
	let others = c.space.read_all(&tmpl("Character", obj! { "room" => room.as_str() }), None).await?;
	if others.iter().any(|e| { let id = j::s(fields(e), "charId"); id != me && !id.starts_with("npc-") }) { msg(c, "*", "info", &format!("{} hat hier einen Inselschatz gefunden!", key_text(j::at(&c.actor, "name"))), MsgOpts::default()).await?; }
	Ok(())
}
