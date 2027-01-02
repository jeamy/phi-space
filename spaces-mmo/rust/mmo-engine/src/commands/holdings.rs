//! What one has built, dug and planted (`server/engine/commands/holdings.ts`, GET /api/bauten).
use std::collections::HashMap;

use phi_json::{obj, Json};

use super::field::crop_of;
use super::garden::{bed_word, plant_name};
use crate::j;
use crate::js;
use crate::space::{fields, tmpl, Result, Space};

const KINDS: [&str; 6] = ["building", "site", "bed", "field", "tree", "ruin"];

/// Names counted, the most first.
fn counted(names: Vec<String>) -> Vec<Json> {
	let mut m: Vec<(String, f64)> = Vec::new();
	for n in names { match m.iter_mut().find(|x| x.0 == n) { Some(x) => x.1 += 1.0, None => m.push((n, 1.0)) } }
	m.sort_by(|a, b| b.1.total_cmp(&a.1).then_with(|| js::locale_compare(&a.0, &b.0)));
	m.into_iter().map(|(name, n)| obj! { "name" => name, "n" => n }).collect()
}
/// Where a room lies: its name and its island. One the world does not name was dug by a builder, or is the inside of a building, which
/// is where that building stands.
async fn place_of(w: &Json, s: &Space, id: &str) -> Result<(String, String)> {
	let rooms = j::ao(w, "allRooms").unwrap_or(j::a(w, "rooms"));
	let named = |r: &Json| (j::s(r, "name").to_owned(), j::so(r, "island").unwrap_or("").to_owned());
	let (mut at, mut inside) = (id.to_owned(), Vec::new());
	loop {
		if let Some(r) = j::by(rooms, "roomId", &at) { let (n, i) = named(r); return Ok((join(n, &inside), i)); }
		let Some(e) = s.read_all(&tmpl("Room", obj! { "roomId" => at.as_str() }), None).await?.into_iter().next() else { return Ok((join(at, &inside), String::new())) };
		match j::opt(fields(&e), "building") {
			Some(b) if inside.len() < 4 => { inside.push(j::s(b, "name").to_owned()); at = j::s(b, "room").to_owned(); }
			_ => { let (n, i) = named(fields(&e)); return Ok((join(n, &inside), i)); }
		}
	}
}
fn join(place: String, inside: &[String]) -> String { inside.iter().rev().fold(place, |p, b| format!("{p}: {b}")) }

/// `holdingsView`.
pub async fn holdings_view(w: &Json, spaces: &[Space], account: &str) -> Result<Json> {
	let mut items: Vec<Json> = Vec::new();
	let text = |s: &str| Json::from(s);
	for s in spaces {
		let mut places: HashMap<String, (String, String)> = HashMap::new();
		let mut groves: Vec<(String, Json, f64, f64)> = Vec::new();
		for ty in ["Building", "Site", "Bed", "Field", "Ruin", "Tree"] {
			for e in s.read_all(&tmpl(ty, obj! { "accountId" => account }), None).await? {
				let f = fields(&e);
				let room = j::s(f, "room");
				if !places.contains_key(room) { let p = place_of(w, s, room).await?; places.insert(room.to_owned(), p); }
				let (place, island) = &places[room];
				let item = |kind: &str, id: Json, name: Json, things: Vec<Json>, notes: Vec<Json>| obj! { "id" => id, "kind" => kind, "name" => name, "n" => 1.0, "place" => place.as_str(), "island" => island.as_str(), "x" => j::at(f, "x").clone(), "y" => j::at(f, "y").clone(), "things" => Json::Array(things), "notes" => Json::Array(notes) };
				let (id, name) = (j::at(f, "buildId").clone(), j::at(f, "name").clone());
				items.push(match ty {
					"Building" => item("building", id, name, vec![], vec![]),
					"Ruin" => item("ruin", id, name, vec![], vec![text("verfallen")]),
					"Site" => {
						let mut lacks: Vec<Json> = j::a(f, "needs").iter().filter(|n| j::n(n, "have") < j::n(n, "count")).map(|n| obj! { "name" => j::at(n, "name").clone(), "n" => j::n(n, "count") - j::n(n, "have") }).collect();
						if j::n(f, "work") < j::n(f, "workNeed") { lacks.push(obj! { "name" => "Arbeit", "n" => j::n(f, "workNeed") - j::n(f, "work") }); }
						item("site", id, name, lacks, vec![text("es fehlt noch")])
					}
					"Bed" => {
						let plants = j::a(f, "plants");
						let stage = |k: f64| plants.iter().filter(|p| j::n(p, "stage") == k).count();
						let (ripe, dead) = (stage(2.0), stage(3.0));
						let mut notes = Vec::new();
						if plants.is_empty() { notes.push(text("leer")); }
						if ripe > 0 { notes.push(Json::from(format!("{ripe} reif"))); }
						if dead > 0 { notes.push(Json::from(format!("{dead} verwelkt"))); }
						if j::b(f, "weedy") { notes.push(text("Unkraut wächst")); }
						item("bed", j::at(f, "bedId").clone(), text(bed_word(f)), j::opt(w, "garden").map_or_else(Vec::new, |g| counted(plants.iter().map(|p| plant_name(g, p)).collect())), notes)
					}
					"Field" => {
						let crop = crop_of(j::at(w, "fields"), j::at(f, "crop")).map(|c| obj! { "name" => j::at(c, "name").clone(), "n" => 1.0 });
						let note = match j::s(f, "stage") { "brach" => "liegt brach", "saat" => "wird gesät", "waechst" => "wächst", "reif" => "reif", _ => "überreif" };
						item("field", j::at(f, "fieldId").clone(), text("Acker"), crop.into_iter().collect(), vec![text(note)])
					}
					_ => {
						// the trees of a sort in a place together
						let (sort, ripe) = (j::s(f, "sort"), if j::b(f, "ripe") { 1.0 } else { 0.0 });
						let key = format!("{room}:{sort}");
						if let Some(g) = groves.iter_mut().find(|g| g.0 == key) { g.2 += 1.0; g.3 += ripe; continue; }
						let name = j::by(j::a(j::at(w, "trees"), "sorts"), "key", sort).map_or_else(|| text(sort), |t| j::at(t, "name").clone());
						groves.push((key.clone(), obj! { "id" => key, "kind" => "tree", "name" => name, "place" => place.as_str(), "island" => island.as_str(), "things" => Json::Array(vec![]) }, 1.0, ripe));
						continue;
					}
				});
			}
		}
		for (_, mut g, n, ripe) in groves {
			j::set(&mut g, "n", n);
			j::set(&mut g, "notes", Json::Array(if ripe > 0.0 { vec![Json::from(format!("{} reif", js::number_text(ripe)))] } else { vec![] }));
			items.push(g);
		}
	}
	let rank = |x: &Json| KINDS.iter().position(|k| *k == j::s(x, "kind"));
	let by = |a: &Json, b: &Json, k: &str| js::locale_compare(j::s(a, k), j::s(b, k));
	let cell = |x: &Json, k: &str| j::no(x, k).unwrap_or(0.0);
	items.sort_by(|a, b| by(a, b, "island").then_with(|| by(a, b, "place")).then_with(|| rank(a).cmp(&rank(b))).then_with(|| by(a, b, "name")).then_with(|| cell(a, "y").total_cmp(&cell(b, "y"))).then_with(|| cell(a, "x").total_cmp(&cell(b, "x"))).then_with(|| by(a, b, "id")));
	Ok(obj! { "items" => Json::Array(items) })
}
