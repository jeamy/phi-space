//! The walk both engines take (docs/rust-portierung.en.md, R8.2): two space servers in memory (`spaces-mmo/tests/r8/space-server.ts`, the limits of the game's space process), the
//! TypeScript engine on one through `spaces-mmo/tests/r8/engine-driver.ts` (imported from the oracle of tests/common), this
//! crate on the other, the same seed and clock; after every step both spaces hold the same entries in the same order.
//! A test file takes it with `#[path = "common/walk.rs"] mod walk;` (after `mod common;`).
#![allow(dead_code)]
use std::cell::Cell;
use std::io::{BufRead, BufReader, Write};
use std::path::Path;
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::rc::Rc;
use std::time::{Duration, Instant};

use mmo_engine::loader::{load_into_space, LoadOptions};
use mmo_engine::model::world_lock;
use mmo_engine::source::{set_source, Seeded};
use mmo_engine::execute::Worker;
use mmo_engine::worker::run_job;
use mmo_engine::space::{Space, FOREVER};
use phi_json::{obj, Json};
use phi_spaces_client::{connect_space, ConnectOptions};

use crate::common::{oracle, repo};

struct Kill(Child);
impl Drop for Kill { fn drop(&mut self) { let _ = self.0.kill(); let _ = self.0.wait(); } }

/// A space server in memory on a unix socket of its own, with the limits of the game's space process
/// (`spaces-mmo/tests/r8/space-server.ts`).
fn space_server(dir: &Path, name: &str) -> (Kill, String) {
	let sock = dir.join(format!("{name}.sock"));
	let _ = std::fs::remove_file(&sock);
	let child = Command::new("node").current_dir(repo().join("spaces-mmo")).args(["--experimental-strip-types", "--no-warnings", "tests/r8/space-server.ts"]).arg(format!("unix:{}", sock.display()))
		.stdout(Stdio::null()).spawn().expect("node on PATH");
	let t0 = Instant::now();
	while !sock.exists() { assert!(t0.elapsed() < Duration::from_secs(30), "the space server did not start"); std::thread::sleep(Duration::from_millis(50)); }
	(Kill(child), format!("unix:{}", sock.display()))
}

/// The TypeScript engine. Its V8 coverage goes to target/tmp/coverage/<walk> (`spaces-mmo/tests/r8/uncovered.ts` lists
/// what no walk reached); dropped, it is let end by itself first, so that the coverage is written.
struct Driver { child: Option<Child>, stdin: Option<ChildStdin>, stdout: BufReader<ChildStdout> }

impl Drop for Driver {
	fn drop(&mut self) {
		drop(self.stdin.take());
		let Some(mut child) = self.child.take() else { return };
		let t0 = Instant::now();
		while t0.elapsed() < Duration::from_secs(10) { if let Ok(Some(_)) = child.try_wait() { return; } std::thread::sleep(Duration::from_millis(20)); }
		let _ = child.kill();
		let _ = child.wait();
	}
}

impl Driver {
	fn start(name: &str, address: &str, seed: u32, clock: f64) -> Self {
		let coverage = Path::new(env!("CARGO_TARGET_TMPDIR")).join("coverage").join(name);
		let _ = std::fs::remove_dir_all(&coverage);
		let mut child = Command::new("node").env("NODE_V8_COVERAGE", &coverage).current_dir(repo().join("spaces-mmo")).args(["--experimental-strip-types", "--no-warnings", "tests/r8/engine-driver.ts"]).arg(oracle()).arg(address).arg(seed.to_string()).arg(phi_json::number_text(clock))
			.stdin(Stdio::piped()).stdout(Stdio::piped()).spawn().expect("node on PATH");
		let (stdin, stdout) = (child.stdin.take().unwrap(), BufReader::new(child.stdout.take().unwrap()));
		Self { child: Some(child), stdin: Some(stdin), stdout }
	}
	fn call(&mut self, line: Json) -> Json {
		writeln!(self.stdin.as_mut().unwrap(), "{}", line.to_json_text()).unwrap();
		let mut text = String::new();
		self.stdout.read_line(&mut text).unwrap();
		assert!(!text.is_empty(), "the TypeScript driver ended");
		phi_json::parse(text.trim()).expect("a JSON line")
	}
}

/// Every entry as the JSON text of [type, types, fields] with sorted keys, in the space's order (the driver's `dump`).
async fn dump(space: &Space) -> Vec<String> {
	let out: Vec<String> = space.read_all(&obj! {}, None).await.expect("readAll").iter().map(|e| {
		let row = Json::Array(vec![e.get("type").cloned().unwrap_or(Json::Null), e.get("types").cloned().unwrap_or(Json::Null), e.get("fields").cloned().unwrap_or(Json::Null)]);
		row.canonical().expect("finite")
	}).collect();
	out
}

fn compare(step: &str, ts: &Json, rust: &[String]) {
	assert_eq!(ts.get("ok"), Some(&Json::Bool(true)), "{step}: TypeScript {}", ts.to_json_text());
	let ts: Vec<String> = ts.get("result").and_then(Json::as_array).expect("a dump").iter().map(|x| x.as_str().unwrap().to_owned()).collect();
	let only = |a: &[String], b: &[String]| -> Vec<String> { let bs: std::collections::HashSet<&String> = b.iter().collect(); a.iter().filter(|x| !bs.contains(x)).take(4).cloned().collect() };
	let (a, b) = (only(&ts, rust), only(rust, &ts));
	assert!(a.is_empty() && b.is_empty() && ts.len() == rust.len(), "{step}: {} entries in TypeScript, {} in Rust\nonly in TypeScript:\n  {}\nonly in Rust:\n  {}", ts.len(), rust.len(), a.join("\n  "), b.join("\n  "));
	// the same order too: what a command finds first (peek, a take of one of several) is the first the space lists
	if let Some(i) = ts.iter().zip(rust).position(|(x, y)| x != y) { panic!("{step}: the same entries in another order, from entry {i}:\n  TypeScript {}\n  Rust       {}", ts[i], rust[i]); }
}

/// A region of a walk with regions: its Rust space, the copy of it, its part of the world.
struct Region { id: String, space: Space, mirror: Option<Rc<mmo_engine::mirror::Mirror>>, w: Json }

/// One comparison (`by_hand`: the objects written, the plots written or objects taken, and the rooms written by `write`/`take`): the two spaces, the TypeScript driver, the Rust engine's space and clock. With regions a pair of
/// spaces per region; `space`, `w` and the copy are the current region's (`region`).
pub struct Walk { ts: Driver, _servers: Vec<Kill>, pub space: Space, pub clock: Rc<Cell<f64>>, pub w: Json, rt: tokio::runtime::Runtime, local: tokio::task::LocalSet, intents: usize, mirror: Option<Rc<mmo_engine::mirror::Mirror>>, regions: Vec<Region>, full: Json, by_hand: (std::collections::HashSet<String>, std::collections::HashSet<String>, std::collections::HashSet<String>) }

impl Walk {
	pub fn new(name: &str, seed: u32, start: f64) -> Self { Self::start(name, seed, start, &[]) }
	/// A walk on the world split into `regions` (the first one current): a pair of spaces for each.
	pub fn regions(name: &str, seed: u32, start: f64, regions: &[&str]) -> Self { Self::start(name, seed, start, regions) }

	fn start(name: &str, seed: u32, start: f64, regions: &[&str]) -> Self {
		let dir = Path::new(env!("CARGO_TARGET_TMPDIR")).join(format!("engine-walk-{name}"));
		std::fs::create_dir_all(&dir).unwrap();
		let ids: Vec<&str> = if regions.is_empty() { vec![""] } else { regions.to_vec() };
		let mut servers = Vec::new();
		let (mut ts_addr, mut rust_addr) = (Vec::new(), Vec::new());
		for id in &ids {
			let (a, addr_a) = space_server(&dir, &format!("ts{id}"));
			let (b, addr_b) = space_server(&dir, &format!("rust{id}"));
			servers.push(a);
			servers.push(b);
			ts_addr.push(if regions.is_empty() { addr_a } else { format!("{id}={addr_a}") });
			rust_addr.push(addr_b);
		}
		let ts = Driver::start(name, &ts_addr.join(","), seed, start);
		let clock = Rc::new(Cell::new(start));
		let c = clock.clone();
		set_source(Some(Rc::new(Seeded::new(seed, move || c.get()))));
		let full = mmo_engine::world::load_world(&oracle().join("spaces-mmo"), "leuchtfeuer").expect("the world");
		let rt = tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap();
		let local = tokio::task::LocalSet::new();
		let mut list = Vec::new();
		for (id, addr) in ids.iter().zip(&rust_addr) {
			let space = local.block_on(&rt, async {
				let (remote, _t) = connect_space(addr, ConnectOptions::default()).expect("connect");
				let space = Space::new(remote);
				space.write(&world_lock(), None, FOREVER).await.expect("the lock");
				space
			});
			// the copy the commands read their snapshot from, as the driver's (R8_SERVE: mirror by default, as in production)
			let mirror = matches!(std::env::var("R8_SERVE").as_deref(), Err(_) | Ok("mirror")).then(|| Rc::new(mmo_engine::mirror::Mirror::new(space.remote().clone())));
			if let Some(m) = &mirror { local.block_on(&rt, m.fresh()).expect("the first copy"); }
			let w = if regions.is_empty() { full.clone() } else { mmo_engine::regions::region_world(&full, id).expect("the region") };
			list.push(Region { id: (*id).to_owned(), space, mirror, w });
		}
		let first = &list[0];
		let (space, w, mirror) = (first.space.clone(), first.w.clone(), first.mirror.clone());
		let regions = if regions.is_empty() { Vec::new() } else { list };
		Self { ts, _servers: servers, space, clock, w, rt, local, intents: 0, mirror, regions, full, by_hand: Default::default() }
	}
	/// With regions: every later step goes to region `id` on both sides.
	pub fn region(&mut self, id: &str) {
		let t = self.ts.call(obj! { "op" => "region", "id" => id });
		assert_eq!(t.get("ok"), Some(&Json::Bool(true)), "region: {}", t.to_json_text());
		let r = self.regions.iter().find(|r| r.id == id).expect("a region of the walk");
		(self.space, self.w, self.mirror) = (r.space.clone(), r.w.clone(), r.mirror.clone());
	}
	/// The current region's id.
	pub fn current(&self) -> String { self.regions.iter().find(|r| r.space.key() == self.space.key()).map_or_else(String::new, |r| r.id.clone()) }
	/// The other regions' spaces, in the walk's order (world-host.ts `others`).
	fn others(&self) -> Vec<(String, Space)> { self.regions.iter().filter(|r| r.space.key() != self.space.key()).map(|r| (r.id.clone(), r.space.plain())).collect() }
	/// Every region compared, the current one again current after.
	pub fn compare_all(&mut self, step: &str) {
		let here = self.current();
		let ids: Vec<String> = self.regions.iter().map(|r| r.id.clone()).collect();
		for id in &ids { self.region(id); self.compare(&format!("{step} ({id})")); }
		self.region(&here);
	}
	/// One round of the current region's orders out of it (handovers, then couriers) on both sides; how many.
	pub fn deliver(&mut self) -> f64 {
		use mmo_engine::transfer::{carry_waiting, Carrier};
		let t = self.ts.call(obj! { "op" => "deliver" });
		assert_eq!(t.get("ok"), Some(&Json::Bool(true)), "deliver: {}", t.to_json_text());
		let others = self.others();
		let r = self.run(async {
			let mut n = 0;
			for carrier in [Carrier::Handover, Carrier::Courier] { n += carry_waiting(&self.space.plain(), &others, carrier, &self.full).await?; }
			mmo_engine::space::Result::Ok(n)
		}).expect("the Rust deliver");
		assert_eq!(t.get("result").and_then(Json::as_f64), Some(r as f64), "deliver: how many");
		r as f64
	}
	pub fn run<T>(&self, f: impl std::future::Future<Output = T>) -> T { self.local.block_on(&self.rt, f) }
	pub fn at(&mut self, ms: f64) { self.clock.set(ms); self.ts.call(obj! { "op" => "clock", "at" => ms }); }
	pub fn compare(&mut self, step: &str) {
		let ts = self.ts.call(obj! { "op" => "dump" });
		let rust = self.run(dump(&self.space));
		compare(step, &ts, &rust);
		// the objects' footprints give the occupancy of their Footprint entries (src/footprints.rs, the stack's check in
		// tests/stack.ts): both spaces hold the same entries, so this holds the Rust query on every state a walk reaches
		let all = self.run(self.space.read_all(&obj! {}, None)).expect("readAll");
		// what the walk wrote or took by hand (`write`, `take`) is left out as tests/stack.ts does: only a fixture's object
		// without a Footprint entry, or a Footprint entry without its object
		let (mut plotted, mut objects) = (std::collections::HashSet::new(), std::collections::HashSet::new());
		for e in &all { if let Some(id) = mmo_engine::footprints::occupancy_id(e) { if mmo_engine::j::s(e, "type") == "Footprint" { plotted.insert(id); } else { objects.insert(id); } } }
		let (written, loose) = (&self.by_hand.0, &self.by_hand.1);
		let mut report = mmo_engine::footprints::store_occupancy_report(&all, false, &|id| (written.contains(id) && !plotted.contains(id)) || (loose.contains(id) && !objects.contains(id)), false);
		// one lock per room and island (room_lock.rs), but for rooms the walk wrote by hand
		let rooms = &self.by_hand.2;
		report.extend(mmo_engine::room_lock::lock_report(&all, &|r| rooms.contains(r)));
		// every road its RoadCells entries (road.rs road_report)
		report.extend(mmo_engine::commands::road::road_report(&all));
		assert!(report.is_empty(), "{step}: objects, Footprint entries and locks differ\n  {}", report.iter().take(20).cloned().collect::<Vec<_>>().join("\n  "));
	}
	pub fn load(&mut self, replace: bool) {
		let t = self.ts.call(obj! { "op" => "load", "world" => "leuchtfeuer", "replace" => replace });
		let r = self.run(load_into_space(&self.space, &self.w, LoadOptions { replace, txn_ms: None, elsewhere: (!self.regions.is_empty()).then(|| self.others().into_iter().map(|(_, s)| s).collect()) })).expect("the Rust load");
		assert_eq!(t.get("result"), Some(&r.to_json()), "load: the result");
	}
	/// How many entries of the Rust space contain `text` (a walk shows that it did something).
	pub fn entries_with(&mut self, text: &str) -> usize { self.run(dump(&self.space)).iter().filter(|e| e.contains(text)).count() }
	/// An account, its character and token (a Session when `online`), written alike on both sides.
	pub fn player(&mut self, n: usize, room: &str, at: (f64, f64), online: bool) -> String { self.player_as(n, room, at, online, true) }
	pub fn player_as(&mut self, n: usize, room: &str, at: (f64, f64), online: bool, guest: bool) -> String {
		let (account_id, char_id) = (format!("a-walk{n}"), format!("c-walk{n}"));
		let name = if guest { format!("Strandläufer-{}", 1000 + n) } else { format!("Wanderer{n}") };
		let account = obj! { "accountId" => account_id.as_str(), "name" => name.as_str(), "guest" => guest, "admin" => false, "createdAt" => START, "touchedAt" => START };
		let s = self.scale();
		let ch = obj! { "charId" => char_id.as_str(), "accountId" => account_id.as_str(), "name" => name.as_str(), "room" => room, "x" => at.0 * s, "y" => at.1 * s, "skin" => (n % 4) as f64, "guest" => guest };
		let session = online.then(|| format!("s-walk{n}"));
		let t = self.ts.call(obj! { "op" => "player", "account" => account.clone(), "char" => ch.clone(), "session" => session.clone().map_or(Json::Null, Json::from) });
		assert_eq!(t.get("ok"), Some(&Json::Bool(true)), "player: {}", t.to_json_text());
		self.run(async {
			let txn = self.space.create_transaction(10_000.0).await.unwrap();
			mmo_engine::room_growth::pin_terrain(&self.space, &txn).await.unwrap();
			self.space.write(&obj! { "type" => "Account", "fields" => account }, Some(&txn), FOREVER).await.unwrap();
			self.space.write(&obj! { "type" => "Character", "fields" => ch }, Some(&txn), FOREVER).await.unwrap();
			self.space.write(&mmo_engine::model::actor_token(&char_id), Some(&txn), FOREVER).await.unwrap();
			self.space.commit(&txn).await.unwrap();
			if let Some(s) = session { self.space.write(&obj! { "type" => "Session", "fields" => obj! { "sessionId" => s, "charId" => char_id.as_str(), "accountId" => account_id.as_str() } }, None, FOREVER).await.unwrap(); }
		});
		char_id
	}
	/// The grid scale of the world this walk loaded (SPACES_MMO_GRID_SCALE): the walks are written in cells of scale 1,
	/// and `write`, `player` and `cmd` take them to the world's cells as the grid migration does (plan section 6, case 3).
	pub fn scale(&self) -> f64 { mmo_engine::rules::grid_scale() }
	/// An entry written by a walk in cells of scale 1, taken to the world's cells and written alike on both sides.
	pub fn write(&mut self, mut entry: Json) {
		let s = self.scale();
		if s != 1.0 { scale_entry(&mut entry, s); }
		self.write_raw(entry);
	}
	/// An entry already in the world's cells (read from the space, or made from the loaded world), written alike on both sides (FOREVER).
	pub fn write_raw(&mut self, entry: Json) {
		// the game reads Footprint entries only: a plot would be an obstacle that is not (tests/stack.ts throws the same)
		assert!(mmo_engine::j::s(&entry, "type") != "Plot", "a walk wrote a Plot entry: the occupancy is in Footprint entries now");
		if let Some(id) = mmo_engine::footprints::occupancy_id(&entry) { if mmo_engine::j::s(&entry, "type") == "Footprint" { self.by_hand.1.insert(id); } else { self.by_hand.0.insert(id); } }
		let f = mmo_engine::j::at(&entry, "fields");
		if mmo_engine::j::s(&entry, "type") == "Room" { if let Some(r) = mmo_engine::j::so(f, "roomId") { self.by_hand.2.insert(r.to_owned()); } }
		if mmo_engine::j::s(&entry, "type") == "RoomLock" { if let Some(r) = mmo_engine::j::so(f, "room") { self.by_hand.2.insert(r.to_owned()); } }
		let t = self.ts.call(obj! { "op" => "write", "entry" => entry.clone() });
		assert_eq!(t.get("ok"), Some(&Json::Bool(true)), "write: {}", t.to_json_text());
		self.run(self.space.write(&entry, None, FOREVER)).expect("the write");
	}
	/// One entry taken away alike on both sides (whether there was one).
	pub fn take(&mut self, template: Json) -> bool {
		let t = self.ts.call(obj! { "op" => "take", "template" => template.clone() });
		let r = self.run(self.space.take_if_exists(&template, mmo_engine::space::NO_WAIT, None)).expect("the take");
		for e in r.iter().chain(std::iter::once(&template)) { if let Some(id) = mmo_engine::footprints::occupancy_id(e) { self.by_hand.1.insert(id); } }
		let r = r.is_some();
		assert_eq!(t.get("result"), Some(&Json::Bool(r)), "take: {}", t.to_json_text());
		r
	}
	/// One tick of a job alone on both sides, as the job runs it (in stableTerrain, on spatialWorld): what it returned.
	pub fn call(&mut self, f: &str, room: Option<&str>) -> Json {
		use mmo_engine::commands::{cart, epoch, festival, field, garden, mill, settlement, shop, townhall, wild, wind};
		use mmo_engine::room_growth::{end_terrain, spatial_world, stable_terrain};
		let t = self.ts.call(obj! { "op" => "call", "fn" => f, "room" => room.map_or(Json::Null, Json::from) });
		assert_eq!(t.get("ok"), Some(&Json::Bool(true)), "call {f}: {}", t.to_json_text());
		let r = self.run(async {
			let txn = stable_terrain(&self.space).await?;
			let r: mmo_engine::space::Result<Json> = async {
				let live = spatial_world(&self.space, &self.w).await?;
				Ok(match f {
					"settlementTick" => Json::from(settlement::settlement_tick(&self.space, &live, 600_000.0).await?),
					"epochTick" => Json::Array(epoch::epoch_tick(&self.space, &live, 600_000.0).await?.into_iter().map(|(i, e)| obj! { "island" => i, "epoch" => e }).collect()),
					"motionTick" => Json::from(townhall::motion_tick(&self.space, &live, 600_000.0).await?),
					"stormRaisesWind" => { wind::storm_raises_wind(&self.space, &live, room, 600_000.0).await?; Json::Null }
					"loanTick" => Json::from(shop::loan_tick(&self.space, &live, 600_000.0).await?),
					"showTick" => Json::from(festival::show_tick(&self.space, &live, 600_000.0).await?),
					"stormTurnsMills" => { mill::storm_turns_mills(&self.space, &live, room).await?; Json::Null }
					"gardenTick" => Json::from(garden::garden_tick(&self.space, &live).await?),
					"treeTick" => Json::from(mmo_engine::commands::trees::tree_tick(&self.space, &live).await?),
					"fieldTick" => Json::from(field::field_tick(&self.space, &live, 600_000.0).await?),
					"stormFillsBarrels" => { garden::storm_fills_barrels(&self.space, &live, room).await?; Json::Null }
					"cartTick" => Json::from(cart::cart_tick(&self.space, &live, 600_000.0).await?),
					"wildTick" => { let (came, ate) = wild::wild_tick(&self.space, &live, 600_000.0).await?; obj! { "came" => came, "ate" => ate } }
					_ => panic!("unknown call {f}"),
				})
			}.await;
			end_terrain(&self.space, &txn).await?;
			r
		}).expect("the Rust call");
		assert_eq!(t.get("result"), Some(&r), "call {f}: what it returned");
		r
	}
	/// An entry of the Rust space (the walks compare both after every step, so it is the TypeScript one too).
	pub fn peek(&mut self, template: Json) -> Option<Json> { self.run(self.space.peek(&template, None)).expect("the peek") }
	/// One command line of `char_id` on both sides; what serve said (the same on both).
	pub fn cmd(&mut self, char_id: &str, line: &str, step: Option<Json>) -> String { self.cmd_as(char_id, line, step, None, None) }
	/// `cmd` with what the model process sets: the sentence it translated, the player's language.
	pub fn cmd_as(&mut self, char_id: &str, line: &str, step: Option<Json>, asked: Option<&str>, lang: Option<&str>) -> String {
		let scaled = scale_line(line, self.scale());
		let line = scaled.as_str();
		self.intents += 1;
		let intent_id = format!("i-{}", self.intents);
		let t = self.ts.call(obj! { "op" => "cmd", "charId" => char_id, "intentId" => intent_id.as_str(), "line" => line, "step" => step.clone().unwrap_or(Json::Null), "asked" => asked.map_or(Json::Null, Json::from), "lang" => lang.map_or(Json::Null, Json::from) });
		assert_eq!(t.get("ok"), Some(&Json::Bool(true)), "cmd {line}: {}", t.to_json_text());
		let mut f = obj! { "intentId" => intent_id.as_str(), "charId" => char_id, "line" => line, "at" => self.clock.get() };
		if let Some(s) = step { j_set(&mut f, "step", s); }
		if let Some(a) = asked { j_set(&mut f, "asked", Json::from(a)); }
		if let Some(l) = lang { j_set(&mut f, "lang", Json::from(l)); }
		let worker = Worker { space: self.space.clone(), w: Rc::new(self.w.clone()), msg_lease_ms: 600_000.0, txn_ms: 15_000.0, mirror: self.mirror.clone(), elsewhere: self.others(), batch: self.mirror.is_some(), spatial: Default::default() };
		let r = self.run(async {
			self.space.write(&obj! { "type" => "Intent", "fields" => f }, None, 30_000.0).await.expect("the intent");
			worker.serve(char_id).await
		}).unwrap_or_else(|e| format!("failed: {e}"));
		let ts = t.get("result").and_then(Json::as_str).unwrap_or("").to_owned();
		assert_eq!(ts, r, "{line}: what serve said");
		r
	}
	/// Where a character stands in the Rust space.
	pub fn where_is(&mut self, char_id: &str) -> (String, f64, f64) {
		let e = self.run(self.space.peek(&obj! { "type" => "Character", "fields" => obj! { "charId" => char_id } }, None)).unwrap().expect("the character");
		let f = e.get("fields").unwrap();
		(f.get("room").and_then(Json::as_str).unwrap().to_owned(), f.get("x").and_then(Json::as_f64).unwrap(), f.get("y").and_then(Json::as_f64).unwrap())
	}
	pub fn tick(&mut self, job: &str) {
		let t = self.ts.call(obj! { "op" => "tick", "world" => "leuchtfeuer", "job" => job });
		let others: Vec<Space> = if job == "market" { self.others().into_iter().map(|(_, s)| s).collect() } else { Vec::new() };
		let r = self.run(run_job(&self.space, &self.w, job, 600_000.0, &self.space, &others));
		assert_eq!(t.get("ok") == Some(&Json::Bool(true)), r.is_ok(), "{job}: TypeScript {}, Rust {:?}", t.to_json_text(), r.err());
	}
}

pub fn j_set(v: &mut Json, k: &str, x: Json) { if let Json::Object(o) = v { o.insert(k, x); } }

/// The fields of an entry that hold cells, by type (shared/grid-format.ts GRID_CLASSES, the types the walks write):
/// an area's `x,y,w,h` and a point's `x,y` × `s`; a fire or an exit, a cell at scale 1, gets `w = h = s`; a road's
/// cells doubled with the cell between two neighbours inserted (scripts/migrate-grid.ts `scaleRouteCells`, without
/// the bridge to a fire); a thing not lying anywhere keeps `-1`. Room and RoomGrowth are the world's own.
pub fn scale_entry(entry: &mut Json, s: f64) {
	let ty = mmo_engine::j::s(entry, "type").to_owned();
	if let Some(f) = field(entry, "fields") { scale_fields(f, &ty, s); }
}
fn field<'a>(o: &'a mut Json, k: &str) -> Option<&'a mut Json> { o.as_object_mut()?.get_mut(k) }
fn point(o: &mut Json, s: f64) { for k in ["x", "y"] { if let Some(Json::Number(v)) = field(o, k) { if *v >= 0.0 { *v *= s; } } } }
fn area(o: &mut Json, s: f64) { for k in ["x", "y", "w", "h"] { if let Some(Json::Number(v)) = field(o, k) { *v *= s; } } }
fn scale_fields(f: &mut Json, ty: &str, s: f64) {
	match ty {
		"Site" | "Building" | "Ruin" | "Scenery" | "Field" | "Tree" | "Zone" | "MillLoad" | "SiteOrder" | "Footprint" => area(f, s),
		"Bed" => { area(f, s); if let Some(a) = field(f, "plants").and_then(Json::as_array_mut) { for x in a { point(x, s); } } }
		"Motion" => { if let Some(z) = field(f, "zone") { area(z, s); } }
		"Beacon" | "Exit" => {
			point(f, s);
			for k in ["w", "h"] { let w = f.get(k).and_then(Json::as_f64).unwrap_or(1.0); j_set(f, k, Json::from(w * s)); }
			if let Some(a) = field(f, "arrive") { point(a, s); }
		}
		"Character" | "Spot" | "Item" | "Animal" | "Cart" => { point(f, s); if let Some(p) = field(f, "aboard").and_then(|a| field(a, "spot")) { point(p, s); } }
		"Handover" => { if let Some(c) = field(f, "character") { scale_fields(c, "Character", s); } }
		"Route" | "Road" | "RoadCells" => { if let Some(c) = field(f, "cells") { let cells = scale_cells(c.as_array_mut().map(|a| a.as_slice()).unwrap_or(&[]), s); *c = Json::Array(cells); } }
		_ => {}
	}
}
fn scale_cells(cells: &[Json], s: f64) -> Vec<Json> {
	let n = |c: &Json, k: &str| c.get(k).and_then(Json::as_f64).unwrap();
	let mut out = Vec::new();
	for (i, c) in cells.iter().enumerate() {
		if let Some(p) = i.checked_sub(1).map(|i| &cells[i]) {
			if p.get("room") == c.get("room") {
				let (dx, dy) = (n(c, "x") - n(p, "x"), n(c, "y") - n(p, "y"));
				let mut m = c.clone();
				j_set(&mut m, "x", Json::from(n(p, "x") * s + dx * (s - 1.0)));
				j_set(&mut m, "y", Json::from(n(p, "y") * s + dy * (s - 1.0)));
				out.push(m);
			}
		}
		let mut m = c.clone();
		j_set(&mut m, "x", Json::from(n(c, "x") * s));
		j_set(&mut m, "y", Json::from(n(c, "y") * s));
		out.push(m);
	}
	out
}
/// The verbs whose last two numbers are a cell (the walks' lines; `step` and `schritt` take a direction, not a cell).
const CELL_VERBS: &[&str] = &["move ", "bau ", "baue ", "baum ansehen ", "baustelle ", "beet ", "einsammeln ", "flur anlegen ", "flur ansehen ", "fälle ", "pflanze ", "räume ", "rücke ", "umgraben ", "verschiebe ", "versetze "];
/// A walk's command line in cells of scale 1 at the world's scale: a menu's `@x,y` and the cell at the end of a line of
/// `CELL_VERBS` × `s`.
pub fn scale_line(line: &str, s: f64) -> String {
	if s == 1.0 { return line.to_owned(); }
	// a menu's cell, " @x,y", in any line
	let at = |w: &str| -> Option<String> { let (x, y) = w.strip_prefix('@')?.split_once(',')?; Some(format!("@{},{}", (x.parse::<i64>().ok()? as f64 * s) as i64, (y.parse::<i64>().ok()? as f64 * s) as i64)) };
	let line = line.split(' ').map(|w| at(w).unwrap_or_else(|| w.to_owned())).collect::<Vec<_>>().join(" ");
	let line = line.as_str();
	if !CELL_VERBS.iter().any(|v| line.starts_with(v)) { return line.to_owned(); }
	let words: Vec<&str> = line.split(' ').collect();
	let k = words.len();
	if k < 3 { return line.to_owned(); }
	let (Ok(x), Ok(y)) = (words[k - 2].parse::<i64>(), words[k - 1].parse::<i64>()) else { return line.to_owned() };
	let mut w: Vec<String> = words[..k - 2].iter().map(|s| s.to_string()).collect();
	w.push(format!("{}", (x as f64 * s) as i64));
	w.push(format!("{}", (y as f64 * s) as i64));
	w.join(" ")
}

/// A small generator of its own for the walk's choices (not the engine's source).
pub struct Dice(pub u64);
impl Dice { pub fn next(&mut self, n: u64) -> u64 { self.0 = self.0.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407); (self.0 >> 33) % n } }

pub const START: f64 = 1_794_139_200_000.0; // 2026-11-08 12:00 UTC

