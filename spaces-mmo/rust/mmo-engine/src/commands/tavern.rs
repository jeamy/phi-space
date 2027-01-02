//! The tavern (`server/engine/commands/tavern.ts`): `runde` stands everybody a round beside one, `prost` takes a portion of it.
use phi_json::{obj, Json};

use super::build::{dist_to, site_reach, Rect};
use super::food::sate;
use super::trade::consume;
use crate::context::{inventory, items_named, msg, Ctx, MsgOpts};
use crate::deeds::credit_for;
use crate::fire::key_text;
use crate::j;
use crate::js;
use crate::prototypes::{resolve_prototype, spawn, At};
use crate::source::{hex, random_bytes, time_now};
use crate::space::{fields, not_understood, refuse, tmpl, Result, FOREVER, NO_WAIT};

const TAVERN: &str = "schenke";
const MAX_ROUNDS: usize = 3;
const MAX_PORTIONS: f64 = 20.0;
const THANKS_MS: f64 = 24.0 * 3_600_000.0;

pub async fn run(c: &mut Ctx, key: &str, arg: &str) -> Result<()> { if key == "runde" { runde(c, arg).await } else { prost(c, arg).await } }

fn info() -> MsgOpts { MsgOpts::default() }
fn nt(n: f64) -> String { phi_json::number_text(n) }

async fn tavern_near(c: &Ctx) -> Result<Option<Json>> {
	let me = (j::n(&c.actor, "x"), j::n(&c.actor, "y"));
	let far = |b: &Json| dist_to(me, Rect::of(b));
	let mut all: Vec<Json> = c.space.read_all(&tmpl("Building", obj! { "room" => c.room(), "plan" => TAVERN }), None).await?.iter().map(|e| fields(e).clone()).filter(|b| far(b) <= site_reach()).collect();
	all.sort_by(|a, b| far(a).total_cmp(&far(b)).then_with(|| js::locale_compare(j::s(a, "buildId"), j::s(b, "buildId"))));
	Ok(all.into_iter().next())
}
async fn rounds_here(c: &Ctx) -> Result<Vec<Json>> {
	let mut all: Vec<Json> = c.space.read_all(&tmpl("Round", obj! { "room" => c.room() }), c.txn()).await?.iter().map(|e| fields(e).clone()).collect();
	all.sort_by(|a, b| j::n(a, "at").total_cmp(&j::n(b, "at")).then_with(|| js::locale_compare(j::s(a, "roundId"), j::s(b, "roundId"))));
	Ok(all)
}
fn shown(r: &Json) -> String { format!("{}× {} von {}", nt(j::n(r, "left")), j::s(r, "name"), key_text(j::at(r, "hostName"))) }

async fn runde(c: &mut Ctx, arg: &str) -> Result<()> {
	let a = js::trim(arg).to_owned();
	let acc = c.account.as_ref().map(|a| j::s(a, "accountId").to_owned());
	let me = c.char_id().to_owned();
	let mine = |r: &Json| acc.as_deref().is_some_and(|a| a == j::s(r, "accountId"));
	// what is left of one's own: also where the tavern is gone
	if js::re(r"^(?:zurück|zurueck|back)$", "i").test(&a) {
		let own: Vec<Json> = rounds_here(c).await?.into_iter().filter(|r| mine(r)).collect();
		if own.is_empty() { return refuse("Hier steht keine Runde von dir."); }
		let mut got = Vec::new();
		for r in &own {
			let p = resolve_prototype(&c.space, j::s(r, "proto")).await?;
			let Some(p) = p else { return refuse("Davon nimmt gerade jemand; bitte noch einmal.") };
			if c.space.take_if_exists(&tmpl("Round", obj! { "roundId" => j::at(r, "roundId").clone() }), NO_WAIT, c.txn()).await?.is_none() { return refuse("Davon nimmt gerade jemand; bitte noch einmal."); }
			for _ in 0..j::n(r, "left") as usize { spawn(&c.space, c.txn(), c.w(), &p, At { location: me.clone(), x: -1.0, y: -1.0, ..Default::default() }, &Json::Null).await?; }
			got.push(format!("{}× {}", nt(j::n(r, "left")), j::s(r, "name")));
		}
		return msg(c, &me, "info", &format!("Du packst den Rest wieder ein: {}.", got.join(", ")), info()).await;
	}
	let Some(b) = tavern_near(c).await? else { return refuse("Eine Runde gibt man an einer Schenke aus; hier steht keine („bau schenke“, ab Epoche Dorf).") };
	let here = rounds_here(c).await?;
	if a.is_empty() {
		let text = if here.is_empty() { "In der Schenke steht gerade nichts bereit. „runde 5 bier“ gibt eine Runde aus.".to_owned() } else { format!("In der Schenke stehen bereit: {}. „prost“ nimmt eine Portion.", here.iter().map(shown).collect::<Vec<_>>().join(", ")) };
		return msg(c, &me, "look", &text, info()).await;
	}
	let Some(account) = acc.clone().filter(|_| !c.account.as_ref().is_some_and(|a| j::b(a, "guest"))) else { return refuse("Gäste dürfen mittrinken, aber keine Runde ausgeben; registriere dich dafür.") };
	let m = js::re(r"^(?:(\d+)\s+)?(.+)$", "").exec(&a);
	let (count, word) = m.as_ref().map_or((None, a.clone()), |m| (m.group(&a, 1).filter(|s| !s.is_empty()).map(js::to_number), m.group(&a, 2).unwrap_or("").to_owned()));
	let inv = inventory(c).await?;
	let Some(first) = items_named(c.w(), &inv, &word, None).into_iter().next().map(|e| fields(&e).clone()) else { return not_understood(format!("Du trägst nichts, was „{}“ heißt.", js::slice16(&word, 0, Some(30)))) };
	let (proto, name) = (j::s(&first, "proto").to_owned(), key_text(j::at(&first, "name")));
	if j::no(j::at(j::at(c.w(), "food"), "foods"), &proto).unwrap_or(0.0) == 0.0 { return refuse(format!("{name} kann man nicht ausgeben: Eine Runde ist etwas zu essen oder zu trinken.")); }
	if here.iter().filter(|r| mine(r)).count() >= MAX_ROUNDS { return refuse(format!("Hier stehen schon {MAX_ROUNDS} Runden von dir. Lass sie erst leer werden, oder nimm sie mit „runde zurück“ wieder mit.")); }
	let stock: Vec<Json> = inventory(c).await?.iter().map(|i| fields(i).clone()).filter(|i| j::s(i, "proto") == proto).collect();
	let n = count.unwrap_or(1.0).min(MAX_PORTIONS);
	if n < 1.0 { return not_understood("Wie viele? Zum Beispiel: runde 5 bier"); }
	if (stock.len() as f64) < n { return refuse(format!("Du hast nur {}× {name} bei dir.", stock.len())); }
	for i in stock.iter().take(n as usize) { consume(c, i, &me).await?; }
	let host = j::at(&c.actor, "name").clone();
	let r = obj! { "roundId" => format!("round-{}", hex(&random_bytes(6))), "room" => c.room(), "buildId" => j::at(&b, "buildId").clone(), "hostId" => me.as_str(), "hostName" => host.clone(), "accountId" => account, "proto" => proto, "name" => name.as_str(), "left" => n, "by" => Json::Array(vec![]), "at" => time_now() };
	c.space.write(&tmpl("Round", r), c.txn(), FOREVER).await?;
	let host = key_text(&host);
	msg(c, "*", "emote", &format!("{host} gibt eine Runde aus: {}× {name}. „prost“ nimmt eine Portion.", nt(n)), info()).await?;
	if let Some(ch) = j::so(j::at(c.w(), "storm"), "channel").filter(|c| !c.is_empty()).map(str::to_owned) {
		let place = j::by(j::a(c.w(), "rooms"), "roomId", c.room()).map_or_else(|| c.room().to_owned(), |r| key_text(j::at(r, "name")));
		msg(c, &format!("#{ch}"), "channel", &format!("[{ch}] {host} gibt in der Schenke eine Runde aus: {}× {name}, {place}.", nt(n)), info()).await?;
	}
	Ok(())
}

async fn prost(c: &mut Ctx, arg: &str) -> Result<()> {
	if tavern_near(c).await?.is_none() { return refuse("Hier ist keine Schenke in der Nähe."); }
	let here = rounds_here(c).await?;
	let said = js::lower(js::trim(arg));
	let me = c.char_id().to_owned();
	let who = c.account.as_ref().map_or_else(|| me.clone(), |a| j::s(a, "accountId").to_owned());
	if here.is_empty() { return refuse("In der Schenke steht gerade nichts bereit. „runde 5 bier“ gibt eine Runde aus."); }
	let named: Vec<&Json> = here.iter().filter(|r| said.is_empty() || js::lower(j::s(r, "name")) == said || j::s(r, "proto") == said).collect();
	if named.is_empty() { return not_understood(format!("Das steht hier nicht bereit. Es gibt: {}.", here.iter().map(shown).collect::<Vec<_>>().join(", "))); }
	let Some(r) = named.into_iter().find(|r| !j::a(r, "by").iter().any(|b| b.as_str() == Some(who.as_str()))) else { return refuse("Von jeder Runde nimmt man eine Portion; du hattest deine schon.") };
	let Some(e) = c.space.take_if_exists(&tmpl("Round", obj! { "roundId" => j::at(r, "roundId").clone() }), NO_WAIT, c.txn()).await? else { return refuse("Da greift gerade jemand anders zu; bitte noch einmal.") };
	let now = fields(&e).clone();
	if j::n(&now, "left") > 1.0 {
		let mut next = now.clone();
		j::set(&mut next, "left", j::n(&now, "left") - 1.0);
		let mut by = j::a(&now, "by").to_vec();
		by.push(Json::from(who.as_str()));
		j::set(&mut next, "by", Json::Array(by));
		c.space.write(&tmpl("Round", next), c.txn(), FOREVER).await?;
	}
	sate(c, j::s(&now, "proto")).await?;
	let host = key_text(j::at(&now, "hostName"));
	msg(c, "*", "emote", &format!("{} nimmt {} und prostet {} zu.", key_text(j::at(&c.actor, "name")), j::s(&now, "name"), if j::s(&now, "hostId") == me { "allen" } else { &host }), info()).await?;
	if c.account.as_ref().is_none_or(|a| j::b(a, "guest")) || j::s(&now, "accountId") == who { return Ok(()); }
	let key = tmpl("RoundThanks", obj! { "hostId" => j::at(&now, "accountId").clone(), "guestId" => who.as_str() });
	if c.space.read_if_exists(&key, NO_WAIT, c.txn()).await?.is_some() { return Ok(()); }
	c.space.write(&key, c.txn(), THANKS_MS).await?;
	credit_for(&c.space, c.txn(), j::s(&now, "accountId"), j::at(&now, "hostName"), "schenke", 1.0).await
}
