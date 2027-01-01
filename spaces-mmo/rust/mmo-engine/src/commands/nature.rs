//! The nature book (`server/engine/commands/nature.ts`): a page for each plant and animal, found by harvesting, gathering,
//! keeping or meeting it; one NatureBook a figure, which goes along to another region.
use std::collections::BTreeSet;

use phi_json::{obj, Json};

use super::build::no_article;
use crate::context::{inventory, msg, Ctx, MsgOpts};
use crate::deeds::credit_for;
use crate::fire::key_text;
use crate::j;
use crate::js;
use crate::prototypes::{resolve_prototype, spawn, At};
use crate::space::{fields, not_understood, refuse, tmpl, Result, FOREVER, NO_WAIT};

fn txt(v: &Json) -> String { key_text(v) }
fn nt(n: f64) -> String { phi_json::number_text(n) }
fn has(l: &[String], k: &str) -> bool { l.iter().any(|x| x == k) }
fn reads(c: &Ctx) -> bool { !j::b(&c.actor, "guest") && !c.char_id().starts_with("npc-") }
async fn book_of(c: &Ctx) -> Result<(Vec<String>, Vec<String>)> {
	let e = c.space.peek(&tmpl("NatureBook", obj! { "charId" => c.char_id() }), c.txn()).await?;
	let list = |k: &str| e.as_ref().map_or_else(Vec::new, |e| j::strs(j::a(fields(e), k)).into_iter().map(str::to_owned).collect::<Vec<String>>());
	Ok((list("pages"), list("gifts")))
}
fn chapter_full(d: &Json, chapter: &str, pages: &[String]) -> bool { j::a(d, "pages").iter().all(|p| j::s(p, "chapter") != chapter || has(pages, j::s(p, "key"))) }

/// `noteNature`: the pages about any of `what` (prototypes, or a kind of wild) not found yet are found now.
pub async fn note_nature(c: &Ctx, what: &[&str]) -> Result<()> {
	let Some(d) = j::opt(c.w(), "nature") else { return Ok(()) };
	if !reads(c) { return Ok(()); }
	let about: Vec<&Json> = j::a(d, "pages").iter().filter(|p| j::strs(j::a(p, "of")).iter().any(|x| what.contains(x))).collect();
	if about.is_empty() { return Ok(()); }
	let (had, mut gifts) = book_of(c).await?;
	let fresh: Vec<&Json> = about.into_iter().filter(|p| !has(&had, j::s(p, "key"))).collect();
	let mut now = had.clone();
	now.extend(fresh.iter().map(|p| j::s(p, "key").to_owned()));
	let due: Vec<&Json> = j::a(d, "chapters").iter().filter(|ch| { let key = j::s(ch, "key"); chapter_full(d, key, &now) && (!chapter_full(d, key, &had) || (j::b(ch, "split") && !has(&gifts, key))) }).collect();
	if fresh.is_empty() && due.is_empty() { return Ok(()); }
	for ch in &due { let key = j::s(ch, "key"); if j::b(ch, "split") && !has(&gifts, key) { gifts.push(key.to_owned()); } }
	let me = c.char_id().to_owned();
	let account = j::s(&c.actor, "accountId").to_owned();
	c.space.take_if_exists(&tmpl("NatureBook", obj! { "charId" => me.as_str() }), NO_WAIT, c.txn()).await?;
	let mut book = obj! { "charId" => me.as_str(), "accountId" => account.as_str(), "pages" => phi_json::strings(&now) };
	if !gifts.is_empty() { j::set(&mut book, "gifts", phi_json::strings(&gifts)); }
	c.space.write(&tmpl("NatureBook", book), c.txn(), FOREVER).await?;
	if let Some(first) = fresh.first() {
	let text = if fresh.len() == 1 { format!("Neue Seite im Naturbuch: {}. {}{}", txt(j::at(first, "name")), txt(j::at(first, "fact")), latin_line(first)) }
		else { format!("{} neue Seiten im Naturbuch: {}.", fresh.len(), fresh.iter().map(|p| txt(j::at(p, "name"))).collect::<Vec<_>>().join(", ")) };
	msg(c, &me, "info", &text, MsgOpts::default()).await?;
	}
	for ch in due {
		let gift = j::at(ch, "gift");
		let p = resolve_prototype(&c.space, j::s(gift, "proto")).await?;
		if let Some(p) = &p {
			for _ in 0..j::n(gift, "count") as usize { spawn(&c.space, c.txn(), c.w(), p, At { location: me.clone(), x: -1.0, y: -1.0, ..Default::default() }, &Json::Null).await?; }
		}
		let points = j::n(d, "points");
		credit_for(&c.space, c.txn(), &account, j::at(&c.actor, "name"), "natur", points).await?;
		msg(c, &me, "info", &format!("Das Kapitel „{}“ ist vollständig! Du bekommst {} Punkte Ruf{}.", txt(j::at(ch, "name")), nt(points), p.map_or_else(String::new, |p| format!(" und {}× {}", nt(j::n(gift, "count")), txt(j::at(&p, "name"))))), MsgOpts::default()).await?;
	}
	Ok(())
}

/// `around`: what the figure carries and what of its beds, fields, trees and animals stands in this region.
async fn around(c: &mut Ctx) -> Result<BTreeSet<String>> {
	let mut out: BTreeSet<String> = inventory(c).await?.iter().map(|i| j::s(fields(i), "proto").to_owned()).collect();
	let w = c.w();
	let key = obj! { "accountId" => j::at(&c.actor, "accountId").clone() };
	let of = |part: &str, list: &str, key: &str, give: &str| j::by(j::a(j::at(w, part), list), "key", key).map(|s| j::s(s, give).to_owned());
	for e in c.space.read_all(&tmpl("Bed", key.clone()), None).await? { for p in j::a(fields(&e), "plants") { out.extend(of("garden", "sorts", j::s(p, "sort"), "seed")); } }
	for e in c.space.read_all(&tmpl("Field", key.clone()), None).await? { if let Some(k) = j::so(fields(&e), "crop") { out.extend(of("fields", "crops", k, "seed")); } }
	for e in c.space.read_all(&tmpl("Tree", key.clone()), None).await? { out.extend(of("trees", "sorts", j::s(fields(&e), "sort"), "seed")); }
	for e in c.space.read_all(&tmpl("Building", key.clone()), None).await? {
		if let Some(h) = j::opt(fields(&e), "herd") { out.extend(of("animals", "kinds", j::s(h, "kind"), "proto")); }
		if let Some(k) = j::opt(fields(&e), "keeper") { out.extend(of("wild", "keepers", j::s(k, "kind"), "proto")); }
	}
	Ok(out)
}

/// Runs a command of the module.
pub async fn run(c: &mut Ctx, _key: &str, arg: &str) -> Result<()> {
	let Some(d) = j::opt(c.w(), "nature").cloned() else { return refuse("In dieser Welt gibt es kein Naturbuch.") };
	if !reads(c) { return refuse("Ein Naturbuch führen registrierte Spieler; registriere dich dafür."); }
	let what = around(c).await?;
	note_nature(c, &what.iter().map(String::as_str).collect::<Vec<_>>()).await?;
	let arg = js::trim(arg);
	if js::re(r"^(?:aufschlagen|open)$", "i").test(arg) { return Ok(()); }
	let (had, _) = book_of(c).await?;
	let me = c.char_id().to_owned();
	if !arg.is_empty() {
		let n = no_article(&js::lower(arg));
		let Some(p) = j::a(&d, "pages").iter().find(|p| j::s(p, "key") == n || js::lower(j::s(p, "name")) == n) else { return not_understood(format!("Eine Seite „{}“ gibt es im Naturbuch nicht.", js::slice16(arg, 0, Some(30)))) };
		if !has(&had, j::s(p, "key")) { return refuse(format!("Die Seite „{}“ hast du noch nicht gefunden. {}", txt(j::at(p, "name")), j::so(p, "how").unwrap_or_else(|| j::by(j::a(&d, "chapters"), "key", j::s(p, "chapter")).map_or("", |x| j::s(x, "hint"))))); }
		return msg(c, &me, "look", &format!("{}: {}{}{}", txt(j::at(p, "name")), txt(j::at(p, "fact")), if j::b(p, "story") { format!("\n{}", j::s(p, "story")) } else { String::new() }, latin_line(p)), MsgOpts::default()).await;
	}
	let mut lines = vec![format!("Dein Naturbuch hat {} von {} Seiten.", had.len(), j::a(&d, "pages").len())];
	for ch in j::a(&d, "chapters") {
		let pages: Vec<&Json> = j::a(&d, "pages").iter().filter(|p| j::s(p, "chapter") == j::s(ch, "key")).collect();
		let found: Vec<String> = pages.iter().filter(|p| has(&had, j::s(p, "key"))).map(|p| txt(j::at(p, "name"))).collect();
		lines.push(format!("{}: {}/{}{}", txt(j::at(ch, "name")), found.len(), pages.len(), if found.is_empty() { String::new() } else { format!(" ({})", found.join(", ")) }));
	}
	msg(c, &me, "look", &lines.join("\n"), MsgOpts::default()).await
}

/// `latinLine`: a page's last line, the scientific name.
fn latin_line(p: &Json) -> String { if j::truthy(j::at(p, "latin")) { format!("\nWissenschaftlicher Name: {}", j::s(p, "latin")) } else { String::new() } }

/// `natureView`: the book as the page shows it; a page not found yet comes without its fact.
pub fn nature_view(w: &Json, found: &[String]) -> Json {
	let d = j::at(w, "nature");
	obj! { "chapters" => Json::Array(j::a(d, "chapters").iter().map(|ch| {
		let gift = j::at(ch, "gift");
		let name = j::by(j::a(w, "prototypes"), "key", j::s(gift, "proto")).map_or_else(|| j::s(gift, "proto").to_owned(), |p| txt(j::at(p, "name")));
		let mut v = obj! { "key" => j::at(ch, "key").clone() };
		if j::truthy(j::at(ch, "part")) { j::set(&mut v, "part", j::at(ch, "part").clone()); }
		for (k, x) in j::entries(&obj! { "name" => j::at(ch, "name").clone(), "hint" => j::at(ch, "hint").clone(), "gift" => format!("{}× {name}", nt(j::n(gift, "count"))), "points" => j::n(d, "points"),
			"pages" => Json::Array(j::a(d, "pages").iter().filter(|p| j::at(p, "chapter") == j::at(ch, "key")).map(|p| {
				let got = has(found, j::s(p, "key"));
				let mut o = obj! { "key" => j::at(p, "key").clone(), "name" => j::at(p, "name").clone() };
				if j::truthy(j::at(p, "latin")) { j::set(&mut o, "latin", j::at(p, "latin").clone()); }
				j::set(&mut o, "icon", format!("/assets/{}/{}", j::s(w, "id"), j::s(p, "icon")));
				j::set(&mut o, "found", got);
				if got { j::set(&mut o, "fact", j::at(p, "fact").clone()); if j::b(p, "story") { j::set(&mut o, "story", j::at(p, "story").clone()); } }
				else {
					let how = if j::truthy(j::at(p, "how")) { j::at(p, "how").clone() } else { j::by(j::a(j::at(w, "meadow"), "kinds"), "key", j::s(p, "key")).map_or_else(|| j::at(ch, "hint").clone(), |k| Json::from(format!("Sucht: {}.", j::s(k, "wish")))) };
					j::set(&mut o, "how", how);
				}
				o
			}).collect()) }) { j::set(&mut v, k, x.clone()); }
		v
	}).collect()) }
}
