//! What one has stored and where (`server/engine/commands/stores.ts`, GET /api/lager).
use phi_json::{obj, Json};

use super::build::plan_of;
use crate::j;
use crate::js;
use crate::space::{fields, tmpl, Result, Space};

/// `storesView`.
pub async fn stores_view(w: &Json, spaces: &[Space], account: &str) -> Result<Json> {
	let rooms = j::ao(w, "allRooms").unwrap_or(j::a(w, "rooms"));
	let mut places: Vec<Json> = Vec::new();
	for s in spaces {
		for e in s.read_all(&tmpl("Building", obj! { "accountId" => account }), None).await? {
			let b = fields(&e);
			if !plan_of(w, j::s(b, "plan")).is_some_and(|p| j::truthy(j::at(p, "chest")) && !j::b(p, "store")) { continue; }
			let mut things: Vec<(String, Json, f64)> = Vec::new();
			for i in s.read_all(&tmpl("Item", obj! { "location" => j::at(b, "buildId").clone() }), None).await? {
				let name = j::s(fields(&i), "name").to_owned();
				match things.iter_mut().find(|t| t.0 == name) { Some(t) => t.2 += 1.0, None => {
					// a thing carries a picture only where it is not its prototype's
					let own = j::at(fields(&i), "icon");
					let icon = if j::truthy(own) { own.clone() } else { j::by(j::a(w, "prototypes"), "key", j::s(fields(&i), "proto")).map_or(Json::Null, |p| j::at(p, "icon").clone()) };
					things.push((name, icon, 1.0));
				} }
			}
			things.sort_by(|a, b| js::locale_compare(&a.0, &b.0));
			let list = things.into_iter().map(|(name, icon, n)| {
				let mut o = obj! { "name" => name };
				if j::truthy(&icon) { j::set(&mut o, "icon", format!("/assets/{}/{}", j::s(w, "id"), icon.as_str().unwrap_or_default())); }
				j::set(&mut o, "n", n);
				o
			}).collect();
			let room = j::by(rooms, "roomId", j::s(b, "room"));
			places.push(obj! { "id" => j::at(b, "buildId").clone(), "name" => j::at(b, "name").clone(), "place" => room.map_or(j::at(b, "room"), |r| j::at(r, "name")).clone(), "island" => room.and_then(|r| j::so(r, "island")).unwrap_or(""), "things" => Json::Array(list) });
		}
	}
	places.sort_by(|a, b| js::locale_compare(j::s(a, "place"), j::s(b, "place")).then_with(|| js::locale_compare(j::s(a, "id"), j::s(b, "id"))));
	Ok(obj! { "places" => Json::Array(places) })
}
