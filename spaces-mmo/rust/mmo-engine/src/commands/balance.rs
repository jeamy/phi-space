//! An island in balance (`server/engine/commands/balance.ts`): a new scarecrow or barrel counts only where it serves a bed or field no older one
//! serves, and a plan the island lacks is worth a point more.
use phi_json::{obj, Json};

use super::epoch::{epoch_name, epoch_of, island_of, island_points, thresholds};
use crate::clock::decay_now_of;
use crate::j;
use crate::js;
use crate::space::{fields, tmpl, Result, Space};

fn dim(v: &Json, k: &str) -> f64 { j::no(v, k).unwrap_or(1.0) }
fn gap(a: &Json, b: &Json) -> f64 {
	let (ax, ay, aw, ah) = (j::n(a, "x"), j::n(a, "y"), dim(a, "w"), dim(a, "h"));
	let (bx, by, bw, bh) = (j::n(b, "x"), j::n(b, "y"), dim(b, "w"), dim(b, "h"));
	0f64.max(bx - (ax + aw - 1.0)).max(ax - (bx + bw - 1.0)).max(by - (ay + ah - 1.0)).max(ay - (by + bh - 1.0))
}
fn balance(w: &Json) -> &Json { j::at(j::at(w, "epochs"), "balance") }
fn stands(f: &Json, now: f64) -> bool { j::n(f, "untilWorldMs") > now }

/// `weighed`: what each of `buildings` counts to its island's stock, in their order; `areas`: the beds and fields that stand.
pub fn weighed(w: &Json, buildings: &[Json], areas: &[Json]) -> Vec<f64> {
	let reach = j::at(balance(w), "reach");
	let mut order: Vec<usize> = (0..buildings.len()).collect();
	order.sort_by(|a, b| { let (x, y) = (&buildings[*a], &buildings[*b]); j::b(x, "near").cmp(&j::b(y, "near")).then_with(|| j::n(x, "builtAt").total_cmp(&j::n(y, "builtAt"))).then_with(|| js::locale_compare(j::s(x, "buildId"), j::s(y, "buildId"))) });
	let mut served: Vec<(&str, usize)> = Vec::new();
	let mut out = vec![0.0; buildings.len()];
	for i in order {
		let b = &buildings[i];
		let (plan, points) = (j::s(b, "plan"), j::no(b, "points").unwrap_or(1.0) + j::no(b, "extra").unwrap_or(0.0));
		let Some(r) = j::no(reach, plan) else { out[i] = points; continue };
		let mut fresh = false;
		for (k, a) in areas.iter().enumerate() {
			if j::at(a, "room") == j::at(b, "room") && gap(a, b) <= r && !served.contains(&(plan, k)) { served.push((plan, k)); fresh = true; }
		}
		out[i] = if !j::b(b, "near") || fresh { points } else { 0.0 };
	}
	out
}

/// `lacksOf`: the plans `island` lacks at `epoch` (key and name), the most useful first.
pub async fn lacks_of(space: &Space, w: &Json, island: &str, epoch: f64) -> Result<Vec<Json>> {
	let d = balance(w);
	if d.is_null() { return Ok(vec![]); }
	let now = decay_now_of(space, None).await?;
	let all = space.read_all(&obj! { "type" => "Building" }, None).await?;
	let has: Vec<&str> = all.iter().map(fields).filter(|b| stands(b, now) && island_of(w, j::s(b, "room")).as_deref() == Some(island)).map(|b| j::s(b, "plan")).collect();
	let plans = j::a(j::at(w, "building"), "plans");
	Ok(j::strs(j::a(d, "wants")).into_iter().filter_map(|key| j::by(plans, "key", key).filter(|p| !has.contains(&key) && j::no(p, "epoch").unwrap_or(1.0) <= epoch).map(|p| obj! { "key" => key, "name" => j::at(p, "name").clone() })).take(j::n(d, "show") as usize).collect())
}
/// `wouldCount`: whether what is staked out as `b` would count, as the room stands now.
pub async fn would_count(space: &Space, w: &Json, b: &Json) -> Result<bool> {
	let now = decay_now_of(space, None).await?;
	let room = || obj! { "room" => j::at(b, "room").clone() };
	let mut standing: Vec<Json> = space.read_all(&tmpl("Building", room()), None).await?.iter().map(|e| fields(e).clone()).filter(|x| stands(x, now)).collect();
	let mut areas: Vec<Json> = Vec::new();
	for ty in ["Bed", "Field"] { areas.extend(space.read_all(&tmpl(ty, room()), None).await?.iter().map(|e| fields(e).clone()).filter(|x| stands(x, now))); }
	standing.push(b.clone());
	Ok(weighed(w, &standing, &areas).last().is_some_and(|n| *n > 0.0))
}
/// `isNear`: people's scarecrows and barrels are weighed, the islanders' count as ever.
pub fn is_near(w: &Json, plan: &str, account: &str) -> bool { j::no(j::at(balance(w), "reach"), plan).is_some() && !account.starts_with("npc-") }

/// `islandView` (GET /api/insel).
pub async fn island_view(space: &Space, w: &Json, room: &str) -> Result<Json> {
	let Some(island) = island_of(w, room).filter(|i| !i.is_empty()) else { return Ok(Json::Null) };
	let names = j::a(j::at(w, "epochs"), "names").len() as f64;
	if names == 0.0 { return Ok(Json::Null); }
	let epoch = epoch_of(space, Some(&island), None).await?;
	let limits = thresholds(space).await?;
	let points = island_points(space, w, decay_now_of(space, None).await?).await?.into_iter().find(|(k, _)| *k == island).map_or(0.0, |(_, t)| t.points);
	let mut o = obj! { "island" => island.as_str(), "stage" => epoch_name(w, epoch), "points" => points };
	if epoch < names { j::set(&mut o, "next", obj! { "stage" => epoch_name(w, epoch + 1.0), "points" => limits.get((epoch - 1.0) as usize).copied().unwrap_or(0.0) }); }
	j::set(&mut o, "lacks", Json::Array(lacks_of(space, w, &island, epoch).await?));
	Ok(o)
}
