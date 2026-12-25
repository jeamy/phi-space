//! Stacks of like things in a chest (`server/engine/stacks.ts`, docs/stapel-plan-2026-12-25.en.md stage 2). A `Stack`
//! entry stands for `count` things equal in every field but their id; `Space` shows them to the rules as things of their
//! own and takes one off the stack when one is taken. `compact_stacks` gathers, `unstack_all` is the way back.
use std::collections::HashMap;

use phi_json::{obj, Json};

use crate::j;
use crate::space::{fields, tmpl, Result, Space, FOREVER, HELD_WAIT_MS, NO_WAIT};

/// At most this many things go into a stack in one step: its batch also takes the old stack, writes and commits.
const PER_STEP: usize = 60;

/// The id of the entry a view of a stacked thing shows: `stk|<location>|<itemId>`.
const PREFIX: &str = "stk|";
/// A stack holds at most this many things (one step writes them all when it is dissolved).
pub const STACK_MAX: usize = 60;

fn view_id(location: &str, item: &str) -> String { format!("{PREFIX}{location}|{item}") }
/// (location, itemId) of a view's entry id.
pub fn of_view_id(id: Option<&Json>) -> Option<(String, String)> {
	let rest = id?.as_str()?.strip_prefix(PREFIX)?;
	rest.rfind('|').map(|i| (rest[..i].to_owned(), rest[i + 1..].to_owned()))
}
fn ids(f: &Json) -> Vec<String> { j::a(f, "ids").iter().filter_map(|x| x.as_str().map(str::to_owned)).collect() }

fn thing_fields(f: &Json, item: &str) -> Json {
	let mut t = j::object(j::at(f, "thing"));
	t.insert("itemId", Json::from(item));
	t.insert("location", j::at(f, "location").clone());
	Json::Object(t)
}

/// One thing of the stack `e`, as an Item entry.
pub fn thing(e: &Json, item: &str) -> Json {
	let f = fields(e);
	let mut out = j::object(e);
	out.insert("id", Json::from(view_id(j::s(f, "location"), item).as_str()));
	out.insert("type", j::at(f, "type").clone());
	out.insert("types", j::at(f, "types").clone());
	out.insert("fields", thing_fields(f, item));
	Json::Object(out)
}

/// What a template asks of the stacks: which to read, and what one of their things must match.
pub struct Wanted { pub stacks: Json, type_: Option<String>, fields: Vec<(String, Json)>, item: Option<String> }

impl Wanted {
	/// The things of `stack` the template finds.
	pub fn found(&self, stack: &Json, out: &mut Vec<(Json, String)>) {
		let f = fields(stack);
		if let Some(t) = &self.type_ { if !j::a(f, "types").iter().any(|x| x.as_str() == Some(t)) { return; } }
		for item in ids(f) {
			if self.item.as_ref().is_some_and(|w| *w != item) { continue; }
			let t = thing_fields(f, &item);
			if self.fields.iter().all(|(k, v)| t.get(k) == Some(v)) { out.push((stack.clone(), item)); }
		}
	}
}

/// None when a template cannot name a thing of a stack: it names neither a place nor the entry of such a thing.
pub fn wanted(t: &Json) -> Option<Wanted> {
	let type_ = t.get("type").and_then(Json::as_str);
	if type_ == Some("Stack") { return None; }
	let view = of_view_id(t.get("id"));
	if view.is_none() && t.get("id").is_some_and(|i| !i.is_null()) { return None; }
	let f = t.get("fields");
	let location = view.as_ref().map(|v| v.0.clone()).or_else(|| f.and_then(|f| f.get("location")).and_then(Json::as_str).map(str::to_owned));
	// a thing named by its id alone (a loader or a courier asking whether it exists) is looked for in every stack
	let by_id = if location.is_none() { f.and_then(|f| f.get("itemId")).and_then(Json::as_str).map(str::to_owned) } else { None };
	if location.is_none() && by_id.is_none() { return None; }
	let mut wanted = Vec::new();
	if let Some(Json::Object(o)) = f {
		for (k, v) in o.iter() { if !v.is_null() { wanted.push((k.to_owned(), v.clone())); } }
	}
	let stacks = match &location { Some(l) => tmpl("Stack", obj! { "location" => l.as_str() }), None => obj! { "type" => "Stack" } };
	Some(Wanted { stacks, type_: type_.map(str::to_owned), fields: wanted, item: view.map(|v| v.1).or(by_id) })
}

fn stack_entry(f: Json) -> Json { obj! { "type" => "Stack", "fields" => f } }

fn holding(f: &Json, ids: &[String]) -> Json {
	let mut o = j::object(f);
	o.insert("ids", Json::Array(ids.iter().map(|i| Json::from(i.as_str())).collect()));
	Json::Object(o)
}

/// Makes the things of the stack entry `id` entries of their own again, in one step of its own (not the caller's
/// transaction: it changes nothing a rule sees). False when it is gone or held for too long.
pub async fn dissolve(space: &Space, id: &Json) -> Result<bool> {
	let txn = space.create_transaction(30_000.0).await?;
	let r: Result<bool> = async {
		let Some(held) = space.take_if_exists_single(&obj! { "id" => id.clone() }, HELD_WAIT_MS, Some(&txn)).await? else { return Ok(false) };
		let f = fields(&held);
		let mut ops: Vec<Json> = ids(f).iter().map(|item| {
			let types: Vec<Json> = j::a(f, "types").iter().skip(1).cloned().collect();
			obj! { "op" => "write", "entry" => obj! { "type" => j::at(f, "type").clone(), "types" => Json::Array(types), "fields" => thing_fields(f, item) }, "txn" => txn.as_str(), "lease" => FOREVER }
		}).collect();
		ops.push(obj! { "op" => "commit", "txn" => txn.as_str() });
		space.batch(&ops).await?;
		Ok(true)
	}.await;
	if !matches!(r, Ok(true)) { let _ = space.abort(&txn).await; }
	r
}

/// `stackable`: things with a state of their own, animals and things that hold others stay single.
pub fn stackable(w: &Json, f: &Json) -> bool {
	for k in ["wear", "turnsAtMs", "listing", "seller", "expiresWorldMs"] { if f.get(k).is_some() { return false; } }
	for k in ["turns", "kept", "flotsam"] { if j::truthy(j::at(f, k)) { return false; } }
	let proto = j::s(f, "proto");
	if j::a(j::at(w, "wild"), "keepers").iter().any(|k| j::s(k, "proto") == proto) { return false; }
	if j::a(j::at(w, "animals"), "kinds").iter().any(|k| j::s(k, "proto") == proto || j::s(k, "young") == proto) { return false; }
	j::at(j::at(w, "boat"), "hatch").get(proto).is_none() && j::s(j::at(j::at(w, "bank"), "note"), "proto") != proto
}

/// JSON with the keys in order: what makes two things equal.
fn canonical(v: &Json) -> String {
	match v {
		Json::Array(a) => format!("[{}]", a.iter().map(canonical).collect::<Vec<_>>().join(",")),
		Json::Object(o) => {
			let mut pairs: Vec<(&str, &Json)> = o.iter().collect();
			pairs.sort_by(|a, b| a.0.cmp(b.0));
			format!("{{{}}}", pairs.iter().map(|(k, v)| format!("{}:{}", Json::from(*k).to_json_text(), canonical(v))).collect::<Vec<_>>().join(","))
		}
		other => other.to_json_text(),
	}
}

/// A lock on `location` within `txn`, seen by others at once (a unique write): its entry's id, or None when another
/// holds it. The step that commits takes it again, so nothing of it stays.
pub async fn sole(space: &Space, location: &str, txn: &str) -> Result<Option<String>> {
	let name = format!("stacks:{location}");
	match space.write_unique(&obj! { "type" => "Lock", "fields" => obj! { "name" => name.as_str() } }, Some(txn), 30_000.0, &["name"]).await {
		Ok(l) => Ok(Some(j::s(&l, "id").to_owned())),
		Err(e) if e.is_unique_refusal() => Ok(None),
		Err(e) => Err(e),
	}
}

/// Moves the stacks lying at `from` in `here` to `to` in `there`, as stacks (move_things, before it takes the single
/// things): written there first, without what is there already, then taken here. How many things it wrote.
pub async fn move_stacks(here: &Space, there: &Space, from: &str, to: &str, anywhere: bool) -> Result<usize> {
	let mut wrote = 0;
	for e in here.read_all_single(&tmpl("Stack", obj! { "location" => from }), None).await? {
		let f = fields(&e);
		let mut have: std::collections::HashSet<String> = Default::default();
		if anywhere {
			for item in ids(f) { if there.count(&tmpl("Item", obj! { "itemId" => item.as_str() }), None).await? > 0.0 { have.insert(item); } }
		} else {
			for x in there.read_all_single(&tmpl("Item", obj! { "location" => to }), None).await? { have.insert(j::s(fields(&x), "itemId").to_owned()); }
			for x in there.read_all_single(&tmpl("Stack", obj! { "location" => to }), None).await? { have.extend(ids(fields(&x))); }
		}
		let missing: Vec<String> = ids(f).into_iter().filter(|i| !have.contains(i)).collect();
		if !missing.is_empty() {
			let mut moved = j::object(f);
			moved.insert("location", Json::from(to));
			there.write(&stack_entry(holding(&Json::Object(moved), &missing)), None, FOREVER).await?;
		}
		wrote += missing.len();
		here.take_if_exists_single(&obj! { "id" => j::at(&e, "id").clone() }, HELD_WAIT_MS, None).await?;
	}
	Ok(wrote)
}

/// Gathers the like things lying at `location` into stacks; how many went in. Each step is one transaction.
pub async fn compact_stacks(space: &Space, w: &Json, location: &str) -> Result<usize> {
	let mut order: Vec<String> = Vec::new();
	let mut groups: HashMap<String, Vec<Json>> = HashMap::new();
	for e in space.read_all_single(&tmpl("Item", obj! { "location" => location }), None).await? {
		if !stackable(w, fields(&e)) { continue; }
		let mut alike = j::object(fields(&e));
		alike.remove("itemId");
		alike.remove("location");
		let key = canonical(&Json::Array(vec![j::at(&e, "types").clone(), Json::Object(alike)]));
		if !groups.contains_key(&key) { order.push(key.clone()); }
		groups.entry(key).or_default().push(e);
	}
	let mut gathered = 0;
	for key in order {
		let group = &groups[&key];
		// stacks of this kind with room left are filled first
		let kind = tmpl("Stack", obj! { "location" => location, "key" => key.as_str() });
		let open: Vec<Json> = space.read_all_single(&kind, None).await?.into_iter().filter(|e| ids(fields(e)).len() < STACK_MAX).collect();
		if group.len() < 2 && open.is_empty() { continue; }
		let mut rest = &group[..];
		let mut at = 0;
		while !rest.is_empty() {
			let txn = space.create_transaction(30_000.0).await?;
			let r: Result<usize> = async {
				// one gatherer at a place at a time: two that both read the same things would each write them into a stack. A
				// unique write is seen by others at once; the step that commits takes it again
				let Some(lock) = sole(space, location, &txn).await? else { rest = &[]; return Ok(0) };
				// held for reading first: the things stay visible, and nobody takes them, until one step swaps them for the stack
				let fill = match open.get(at) { Some(o) => space.read_if_exists_single(&obj! { "id" => j::at(o, "id").clone() }, NO_WAIT, Some(&txn)).await?, None => None };
				let f = match &fill {
					Some(e) => fields(e).clone(),
					None => {
						let first = &group[0];
						let mut t = j::object(fields(first));
						t.remove("itemId");
						t.remove("location");
						obj! { "location" => location, "key" => key.as_str(), "ids" => Json::Array(vec![]), "type" => j::at(first, "type").clone(), "types" => j::at(first, "types").clone(), "thing" => Json::Object(t) }
					}
				};
				let mut held_ids = ids(&f);
				let step = rest.len().min(STACK_MAX - held_ids.len()).min(PER_STEP);
				let mut ops = Vec::new();
				for e in &rest[..step] {
					let by_id = obj! { "id" => j::at(e, "id").clone() };
					if space.read_if_exists_single(&by_id, NO_WAIT, Some(&txn)).await?.is_some() {
						ops.push(obj! { "op" => "take", "template" => by_id, "txn" => txn.as_str() });
						held_ids.push(j::s(fields(e), "itemId").to_owned());
					}
				}
				rest = &rest[step..];
				let n = ops.len();
				if n == 0 { return Ok(0); }
				ops.push(obj! { "op" => "take", "template" => obj! { "id" => lock.as_str() }, "txn" => txn.as_str() });
				if let Some(e) = &fill { ops.push(obj! { "op" => "take", "template" => obj! { "id" => j::at(e, "id").clone() }, "txn" => txn.as_str() }); }
				ops.push(obj! { "op" => "write", "entry" => stack_entry(holding(&f, &held_ids)), "txn" => txn.as_str(), "lease" => FOREVER });
				ops.push(obj! { "op" => "commit", "txn" => txn.as_str() });
				space.batch(&ops).await?;
				Ok(n)
			}.await;
			at += 1;
			match r {
				Ok(n) if n > 0 => gathered += n,
				Ok(_) => space.abort(&txn).await?,
				Err(e) => { let _ = space.abort(&txn).await; return Err(e); }
			}
		}
	}
	Ok(gathered)
}

/// The change stream as a web process reads it (`StackViews` of stacks.ts): a stack's puts and dels become those of its
/// things, so that the gateway shows them like any other thing. A thing keeps its itemId in and out of a stack.
#[derive(Default)]
pub struct StackViews {
	/// entry (with its region) → the stack it is
	entries: HashMap<String, Json>,
}

impl StackViews {
	pub fn translate(&mut self, region: &str, ops: &[Json]) -> Vec<Json> {
		let mut out = Vec::with_capacity(ops.len());
		// view id → (stack, itemId), in the order met
		let mut before: Vec<String> = Vec::new();
		let mut after: Vec<(String, Json, String)> = Vec::new();
		for op in ops {
			let key = format!("{region}:{}", j::s(op, "id"));
			if j::s(op, "op") == "put" && j::s(op, "type") == "Stack" {
				let f = fields(op);
				for item in ids(f) { after.push((view_id(j::s(f, "location"), &item), op.clone(), item)); }
				self.entries.insert(key, op.clone());
			} else if j::s(op, "op") == "del" && self.entries.contains_key(&key) {
				let e = self.entries.remove(&key).expect("present");
				let f = fields(&e);
				for item in ids(f) {
					let id = view_id(j::s(f, "location"), &item);
					match after.iter().position(|a| a.0 == id) { Some(i) => { after.remove(i); } None => before.push(id) }
				}
			} else { out.push(op.clone()); }
		}
		// what a stack still holds after the batch is not shown anew; the rest comes after the other ops, so that a thing
		// that left its stack for an entry of its own stays shown
		for (id, stack, item) in after {
			if let Some(i) = before.iter().position(|b| *b == id) { before.remove(i); continue; }
			let t = thing(&stack, &item);
			out.push(obj! { "op" => "put", "id" => id.as_str(), "type" => j::at(&t, "type").clone(), "types" => j::at(&t, "types").clone(), "fields" => fields(&t).clone() });
		}
		for id in before { out.push(obj! { "op" => "del", "id" => id.as_str() }); }
		out
	}
	/// Forgets what a region's stream showed (it is read again).
	pub fn reset(&mut self, region: &str) {
		let prefix = format!("{region}:");
		self.entries.retain(|k, _| !k.starts_with(&prefix));
	}
}

/// The chests of a space (of buildings and of estates), and with `packs` the figures' packs, with their like things
/// gathered; how many went into stacks.
pub async fn compact_places(space: &Space, w: &Json, packs: bool) -> Result<usize> {
	let mut places: Vec<String> = Vec::new();
	for (ty, key) in [("Building", "buildId"), ("Estate", "estateId"), ("Character", "charId")].into_iter().take(if packs { 3 } else { 2 }) {
		for e in space.read_all_single(&obj! { "type" => ty }, None).await? { places.push(j::s(fields(&e), key).to_owned()); }
	}
	let mut gathered = 0;
	for place in places { gathered += compact_stacks(space, w, &place).await?; }
	Ok(gathered)
}

/// The way back: every stack's things as entries of their own again; how many came out.
pub async fn unstack_all(space: &Space) -> Result<usize> {
	let mut out = 0;
	loop {
		let Some(e) = space.read_limit(&obj! { "type" => "Stack" }, 1, None).await?.into_iter().next() else { return Ok(out) };
		if dissolve(space, j::at(&e, "id")).await? { out += ids(fields(&e)).len(); }
	}
}
