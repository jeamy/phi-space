//! Services to the community (`server/engine/deeds.ts`): one Deed per account and kind, for the reputation.
use phi_json::{obj, Json};

use crate::context::Ctx;
use crate::j;
use crate::space::{fields, tmpl, Result, Space, FOREVER, NO_WAIT};

/// The most points a real day gives an account for these together (in a region).
pub const DAY_MOST: f64 = 20.0;
const CAPPED: [&str; 10] = ["beet", "bau", "tiere", "garten", "pflege", "lohn", "vorrat", "wiese", "insel", "schenke"];
/// `creditFor`: `n` more of `kind` for an account, whoever's command or job it is.
pub async fn credit_for(space: &Space, txn: Option<&str>, account_id: &str, char_name: &Json, kind: &str, mut n: f64) -> Result<()> {
	let day = crate::tradeship::day_of(crate::source::time_now()).day;
	let of_today = |d: &Json| if j::no(d, "day") == Some(day) { j::no(d, "today").unwrap_or(0.0) } else { 0.0 };
	let capped = CAPPED.contains(&kind);
	if capped {
		let today: f64 = space.read_all(&tmpl("Deed", obj! { "accountId" => account_id }), txn).await?.iter().map(|e| of_today(fields(e))).sum();
		n = n.min(DAY_MOST - today);
		if n <= 0.0 { return Ok(()); }
	}
	let held = space.take_if_exists(&tmpl("Deed", obj! { "accountId" => account_id, "kind" => kind }), NO_WAIT, txn).await?;
	let points = held.as_ref().map_or(0.0, |e| j::no(fields(e), "points").unwrap_or(0.0));
	let mut f = obj! { "accountId" => account_id, "kind" => kind, "charName" => char_name.clone(), "points" => points + n, "lastAt" => crate::source::time_now() };
	if capped { j::set(&mut f, "day", day); j::set(&mut f, "today", held.as_ref().map_or(0.0, |e| of_today(fields(e))) + n); }
	space.write(&obj! { "type" => "Deed", "fields" => f }, txn, FOREVER).await?;
	Ok(())
}
/// `creditDeed`: one more of `kind` for the actor's account.
pub async fn credit_deed(c: &Ctx, kind: &str) -> Result<()> {
	let Some(a) = &c.account else { return Ok(()) };
	credit_for(&c.space, c.txn(), j::s(a, "accountId"), j::at(&c.actor, "name"), kind, 1.0).await
}

/// The kinds of deeds, in the order they are told, with their words.
const KINDS: [(&str, &str); 15] = [("beet", "× am Gemeinschaftsbeet"), ("bau", "× fremde Bauten ausgebessert"), ("tiere", "× fremde Tiere gefüttert"), ("schiff", "× an Bord des großen Schiffs gearbeitet"), ("pflege", " Punkte für gepflegte Höfe"), ("lohn", " Punkte für vergebene Arbeit"), ("vorrat", " Punkte für den Dorfvorrat"), ("fest", " Punkte für große Bestellungen"), ("natur", " Punkte für das Naturbuch"), ("wiese", " Punkte für neuen Lebensraum"), ("garten", "× fremde Beete gepflegt"), ("ziel", " Punkte für das gemeinsame Ziel"), ("willkommen", " Punkte für das Willkommen"), ("insel", " Punkte für Bauten, die fehlten"), ("schenke", " Gäste in der Schenke bewirtet")];

/// `deedsOf`: an account's deeds by kind (KINDS), summed over the spaces.
pub async fn deeds_of(spaces: &[&Space], account_id: &str) -> Result<[f64; 15]> {
	let mut out = [0.0; 15];
	for space in spaces {
		let rows = space.read_all(&tmpl("Deed", obj! { "accountId" => account_id }), None).await.unwrap_or_default();
		for e in rows {
			let d = fields(&e);
			let Some(i) = KINDS.iter().position(|(k, _)| *k == j::s(d, "kind")) else { continue };
			let n = j::number(j::at(d, "points"));
			out[i] += if n.is_nan() || n == 0.0 { 0.0 } else { n };
		}
	}
	Ok(out)
}

/// `deedText`.
pub fn deed_text(d: [f64; 15]) -> String {
	KINDS.iter().zip(d).filter(|(_, k)| *k != 0.0).map(|((_, t), k)| format!("{}{t}", phi_json::number_text(k))).collect::<Vec<_>>().join(", ")
}

/// `LABELS`: what each kind is called on one's own page of the book.
const LABELS: [(&str, &str); 15] = [("beet", "Am Gemeinschaftsbeet geholfen"), ("bau", "Fremde Bauten ausgebessert"), ("tiere", "Fremde Tiere gefüttert"), ("schiff", "An Bord des großen Schiffs gearbeitet"), ("pflege", "Höfe gepflegt"), ("lohn", "Arbeit vergeben"),
	("vorrat", "Dem Dorfvorrat gegeben"), ("fest", "Große Bestellungen erfüllt"), ("natur", "Kapitel im Naturbuch gefüllt"), ("wiese", "Tieren ein Zuhause geschaffen"), ("garten", "Fremde Beete gepflegt"), ("ziel", "Für das gemeinsame Ziel gegeben"), ("willkommen", "Neue willkommen geheißen"), ("insel", "Gebaut, was einer Insel fehlte"), ("schenke", "Runden ausgegeben")];
/// `deedList`: an account's deeds over all regions by kind, for that page.
pub fn deed_list(deeds: &[Json]) -> Vec<(String, f64)> {
	LABELS.iter().map(|(k, label)| ((*label).to_owned(), deeds.iter().filter(|d| j::s(d, "kind") == *k).map(|d| { let n = j::number(j::at(d, "points")); if n.is_nan() { 0.0 } else { n } }).sum::<f64>())).filter(|x| x.1 > 0.0).collect()
}
/// `helpToday`: the points of help that count to the day's most, so far today.
pub fn help_today(deeds: &[Json]) -> f64 {
	let day = crate::tradeship::day_of(crate::source::time_now()).day;
	deeds.iter().filter(|d| j::no(d, "day") == Some(day)).map(|d| j::no(d, "today").unwrap_or(0.0)).sum()
}
