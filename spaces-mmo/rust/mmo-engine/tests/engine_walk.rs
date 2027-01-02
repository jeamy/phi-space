//! The Rust engine against the frozen TypeScript engine (docs/rust-portierung.en.md, R8.2): two space servers in memory
//! (`src/standalone.ts`), the TypeScript engine on one through `spaces-mmo/tests/r8/engine-driver.ts` (imported from the
//! oracle of tests/common), this crate on the other, the same seed and clock; after every step both spaces hold the
//! same entries in the same order (type, types and fields; the ids are the servers' own).
mod common;
#[path = "common/walk.rs"]
mod walk;

use phi_json::{obj, Json};
use walk::{Dice, Walk, START};

/// A fixture's Footprint entry (model.ts FootprintFields), as the game writes one for an object on cells.
fn print(room: &str, of: &str, x: f64, y: f64, w: f64, h: f64) -> Json { obj! { "type" => "Footprint", "fields" => obj! { "room" => room, "of" => of, "x" => x, "y" => y, "w" => w, "h" => h } } }

#[test]
fn loading_the_world() {
	let mut w = Walk::new("load", 7, START);
	for (i, replace) in [false, false, true].into_iter().enumerate() {
		w.at(START + i as f64 * 60_000.0);
		w.load(replace);
		w.compare(&format!("load {i} (replace {replace})"));
	}
	// a placed thing that is gone, and a bed on its cell meanwhile: a newer world lays it beside the bed
	assert!(w.take(obj! { "type" => "Item", "fields" => obj! { "itemId" => "anleger-1" } }), "the placed wood");
	w.write(print("anleger", "bed-x", 12.0, 0.0, 6.0, 6.0));
	w.load(true);
	w.compare("laid beside the bed");
	assert!(w.entries_with(r#""itemId":"anleger-1""#) == 1, "the wood is not back");
	// a start leaves a full fire burning in a world that lives 24 times as fast as it decays, and takes one dated beyond what a fire holds
	let mut c = w.peek(obj! { "type" => "WorldClock" }).unwrap().get("fields").cloned().unwrap();
	assert!(w.take(obj! { "type" => "WorldClock" }));
	walk::j_set(&mut c, "rate", Json::from(24.0)); walk::j_set(&mut c, "decayRate", Json::from(1.0)); let anchor = c.get("worldAnchorMs").cloned().unwrap(); walk::j_set(&mut c, "decayAnchorMs", anchor);
	w.write(obj! { "type" => "WorldClock", "fields" => c });
	let now = world_now(&mut w, START + 120_000.0);
	w.write(obj! { "type" => "Flame", "fields" => obj! { "beaconId" => "feuer-bucht", "until" => now + 24.0 * 7_200_000.0, "litAt" => now } });
	w.write(obj! { "type" => "Flame", "fields" => obj! { "beaconId" => "feuer-anleger", "until" => now + 1e12, "litAt" => now } });
	w.load(false);
	w.compare("the fires after a start");
	assert!(w.entries_with(r#""until":"#) == 1, "one fire burns on");
}

#[test]
fn the_weather() {
	let mut w = Walk::new("weather", 11, START);
	w.load(false);
	for round in 0..8 {
		w.at(START + (round + 1) as f64 * 20.0 * 60_000.0);
		for job in ["fire", "fog", "flood"] {
			w.tick(job);
			w.compare(&format!("round {round}, {job}"));
		}
	}
	let (flotsam, fog, washed) = (w.entries_with(r#""flotsam":true"#), w.entries_with("Nebel"), w.entries_with("Die Flut spült"));
	eprintln!("the weather: {flotsam} pieces of flotsam, {fog} fog messages, {washed} tide messages");
	assert!(flotsam > 0 && fog > 0 && washed > 0, "the walk did nothing");
}

/// Walking: a character steps about the world (toward the exits of its room mostly, into walls, onto another one, with
/// and without a page's step number, a few malformed steps), now and then the fog thickens; every step on both sides.
#[test]
fn walking() {
	let mut w = Walk::new("walking", 13, START);
	w.load(false);
	let a = w.player(1, "graue-bucht", (10.0, 8.0), true);
	let b = w.player(2, "graue-bucht", (11.0, 8.0), true);
	w.compare("players");
	let mut dice = Dice(5);
	let (mut said, mut rooms) = (std::collections::BTreeMap::<String, usize>::new(), std::collections::BTreeSet::<String>::new());
	for i in 0..320 {
		w.at(START + i as f64 * 7_000.0);
		if i % 90 == 60 { w.tick("fog"); w.compare(&format!("fog before step {i}")); }
		let (room, x, y) = w.where_is(&a);
		rooms.insert(room.clone());
		let exits: Vec<(f64, f64)> = w.w.get("exits").and_then(Json::as_array).unwrap().iter().filter(|e| e.get("room").and_then(Json::as_str) == Some(room.as_str())).map(|e| (e.get("x").and_then(Json::as_f64).unwrap(), e.get("y").and_then(Json::as_f64).unwrap())).collect();
		let line = match dice.next(20) {
			0 => "step 1 1".to_owned(),
			1 => "step x".to_owned(),
			2 => "step  0   -1".to_owned(),
			n if n < 14 && !exits.is_empty() => {
				// the first cell of the way to one of the room's exits
				let target = exits[(i / 45) % exits.len()];
				let def = w.w.get("rooms").and_then(Json::as_array).unwrap().iter().find(|r| r.get("roomId").and_then(Json::as_str) == Some(room.as_str())).unwrap();
				let ground = mmo_engine::room_growth::rows(def.get("ground").unwrap());
				// at scale 2 two cells of the way in one line are one double step (plan section 3, "Movement")
				let s = w.scale();
				match mmo_engine::world::find_path(&w.w, &ground, (x, y), target, (200.0 * s) as usize, []) {
					Some(p) if !p.is_empty() => {
						let (dx, dy) = (p[0].0 - x, p[0].1 - y);
						if s > 1.0 && p.len() > 1 && (p[1].0 - p[0].0, p[1].1 - p[0].1) == (dx, dy) { format!("step {} {}", 2.0 * dx, 2.0 * dy) } else { format!("step {dx} {dy}") }
					}
					_ => "step 1 0".to_owned(),
				}
			}
			_ => ["step 1 0", "step -1 0", "step 0 1", "step 0 -1"][dice.next(4) as usize].to_owned(),
		};
		let step = (dice.next(3) > 0).then(|| obj! { "conn" => "k1", "seq" => i as f64 });
		let who = if dice.next(6) == 0 { &b } else { &a };
		let r = w.cmd(who, &line, step);
		*said.entry(js_cut(&r)).or_default() += 1;
		w.compare(&format!("step {i}: {line} -> {r}"));
	}
	eprintln!("walking: {said:?}, rooms {rooms:?}");
	assert!(rooms.len() > 1, "the walk never left its room");
}

fn js_cut(r: &str) -> String { r.chars().take(70).collect() }

/// The commands of default.ts and what every line goes through (the command sets, the exits as commands, help, the
/// translation rules, the pack): a guest and a registered player look, talk, pick up, put into the fire, drop, give,
/// walk out and back, and type what is not a command.
#[test]
fn talking() {
	let mut w = Walk::new("talking", 17, START);
	w.load(false);
	let a = w.player(1, "graue-bucht", (10.0, 8.0), true);
	let b = w.player_as(2, "graue-bucht", (11.0, 8.0), true, false);
	w.compare("players");
	let script: &[(&str, &str)] = &[
		("a", "look"), ("a", "schau"), ("a", "l leuchtfeuer"), ("a", "look muschel"), ("a", "look ost"), ("a", "look wander"), ("a", "look niemand"), ("a", "schau dich um"),
		("a", "say hallo"), ("a", "'moin"), ("a", ":winkt"), ("a", "emote"), ("a", "say"), ("a", "hallo Wanderer2, wie geht's?"), ("a", "moin"), ("b", "Strandläufer-1001: komm her"),
		("a", "who"), ("a", "wer"), ("a", "wer ist da"), ("a", "help"), ("b", "hilfe"), ("a", "help step"), ("a", "help geh"), ("a", "help gibtsnicht"), ("a", "?"), ("a", "help intro"),
		("a", "inventory"), ("a", "i"), ("a", "was trage ich"),
		("a", "move 5 7"), ("a", "get treibholz"), ("a", "nimm das treibholz auf"), ("a", "get muschel"), ("a", "move 14 5"), ("a", "heb muschel"), ("a", "inventar"),
		("a", "move 9 9"), ("a", "put treibholz in feuer"), ("a", "lege muschel ins feuer"), ("a", "wirf alle hölzer ins feuer"), ("a", "look leuchtfeuer"),
		("a", "drop muschel"), ("a", "get muschel"), ("a", "give muschel an Wanderer2"), ("a", "move 10 9"), ("b", "move 9 8"),
		("b", "move 17 9"), ("b", "get treibholz"), ("b", "move 10 8"), ("b", "give treibholz an Strandläufer-1001"), ("b", "gib Strandläufer-1001 das treibholz"), ("a", "give 2 treibholz an Wanderer2"), ("a", "give 99 treibholz an Wanderer2"), ("a", "give treibholz an niemand"), ("a", "give treibholz"),
		("a", "lege zwei hölzer ins feuer"), ("a", "put alle muscheln in feuer"), ("a", "put grosses holz in feuer"), ("a", "put drei stück tang in feuer"), ("a", "reputation"), ("b", "ruf"),
		("a", "channel"), ("a", "kanal hafen hallo alle"), ("a", "kanal welt x"), ("a", "kanal hafen"), ("a", "chan HAFEN laut"),
		("a", "tanze"), ("a", "Tanze wild"), ("a", "step"), ("a", "schritt 1 0"), ("a", "move 99 99"), ("a", "move a b"), ("a", "move 1"), ("a", "arrive"),
		("a", "gehe nach osten"), ("a", "look"), ("a", "west"), ("a", "go"), ("a", "go nirgendwo"), ("a", "geh süd"), ("a", "nord"), ("a", "lauf richtung klippenpfad"),
		("b", "inventory"), ("b", "drop treibholz"), ("b", "look treibholz"),
	];
	let mut refused = 0;
	for (i, (who, line)) in script.iter().enumerate() {
		w.at(START + i as f64 * 11_000.0);
		let id = if *who == "a" { a.clone() } else { b.clone() };
		let r = w.cmd(&id, line, None);
		if r.starts_with("refused") { refused += 1; }
		eprintln!("{who}: {line} -> {r}");
		w.compare(&format!("{i}: {who} {line} -> {r}"));
	}
	assert!(refused > 5 && refused < script.len() / 2, "{refused} of {} refused", script.len());
}

/// Who stands where: a cell held by one who went offline is taken over, one held by one who is online refuses, someone
/// on one's own cell sends one to the nearest free cell, and leaving a room ends the offers made there (the other side
/// told by a Notice).
#[test]
fn crowding() {
	let mut w = Walk::new("crowding", 19, START);
	w.load(false);
	let a = w.player(1, "graue-bucht", (10.0, 8.0), true);
	let b = w.player_as(2, "graue-bucht", (12.0, 8.0), true, false);
	let c = w.player(3, "graue-bucht", (11.0, 8.0), false);
	let spot = |ch: &str, name: &str, x: f64, y: f64| obj! { "type" => "Spot", "fields" => obj! { "room" => "graue-bucht", "x" => x, "y" => y, "charId" => ch, "name" => name } };
	w.write(spot(&b, "Wanderer2", 12.0, 8.0));
	w.write(spot(&c, "Strandläufer-1003", 11.0, 8.0));
	w.compare("spots");
	let offer = |id: &str, from: &str, to: &str| obj! { "type" => "Offer", "fields" => obj! { "offerId" => id, "from" => from, "fromName" => "x", "to" => to, "toName" => "y", "give" => Json::Array(vec![]), "giveNames" => Json::Array(vec![]), "want" => Json::Array(vec![]), "room" => "graue-bucht", "at" => START } };
	let mut said = Vec::new();
	let mut run = |w: &mut Walk, i: usize, who: &str, line: &str, step: Option<Json>| {
		w.at(START + i as f64 * 9_000.0);
		let r = w.cmd(who, line, step);
		eprintln!("{line} -> {r}");
		w.compare(&format!("{i}: {line} -> {r}"));
		said.push(r);
	};
	// one cell of scale 1 to the east: a double step at scale 2
	let east = format!("step {} 0", w.scale());
	run(&mut w, 0, &a, &east, None); // onto the offline one's Spot
	run(&mut w, 1, &a, &east, None); // onto the online one's
	run(&mut w, 2, &a, &east, Some(obj! { "conn" => "k", "seq" => 1.0 })); // the same, a page's step: answered
	run(&mut w, 3, &a, &east, Some(obj! { "conn" => "k", "seq" => 2.0 })); // told once
	w.write(spot(&b, "Wanderer2", 11.0, 8.0)); // someone on its cell
	run(&mut w, 4, &a, "arrive", None);
	run(&mut w, 5, &a, "move 8 8", None);
	run(&mut w, 6, &b, "move 9 8", None);
	run(&mut w, 7, &a, "move 10 8", None); // the way round the other
	w.write(offer("o-1", &a, &b));
	w.write(offer("o-2", &b, &a));
	run(&mut w, 8, &a, "ost", None);
	run(&mut w, 9, &b, "look", None);
	// at scale 2 the refused second leg of a double step keeps the first and tells it as an error message (default.ts step)
	assert!(said.iter().any(|r| r.contains("Dort steht schon Wanderer2")) || w.entries_with("Dort steht schon Wanderer2") >= 1, "{said:?}");
	assert!(w.entries_with(r#""Notice""#) >= 1, "no notice");
}

/// Registered player `n` stands somewhere else (its character taken and written again as the accounts write it).
fn stand(w: &mut Walk, n: usize, room: &str, x: f64, y: f64) {
	assert!(w.take(obj! { "type" => "Character", "fields" => obj! { "charId" => format!("c-walk{n}") } }));
	w.write(obj! { "type" => "Character", "fields" => obj! { "charId" => format!("c-walk{n}"), "accountId" => format!("a-walk{n}"), "name" => format!("Wanderer{n}"), "room" => room, "x" => x, "y" => y, "skin" => (n % 4) as f64, "guest" => false } });
}

/// A thing of the world's prototype `proto` at `location`, as spawn writes it.
fn thing(w: &Json, id: &str, proto: &str, location: &str) -> Json {
	let p = w.get("prototypes").and_then(Json::as_array).unwrap().iter().find(|p| p.get("key").and_then(Json::as_str) == Some(proto)).unwrap();
	let f = obj! { "itemId" => id, "name" => p.get("name").cloned().unwrap(), "aliases" => p.get("aliases").cloned().unwrap_or(Json::Array(vec![])), "desc" => p.get("desc").cloned().unwrap_or(Json::from("")), "location" => location, "x" => -1.0, "y" => -1.0, "locks" => p.get("locks").cloned().unwrap(), "proto" => proto };
	obj! { "type" => "Item", "fields" => f }
}

/// Building (build.ts, siteorder.ts): refusals of where and what, a site staked out under one's feet, wages hung out and
/// paid, delivering and working until the hut stands, its chest, repair, demolition, a ruin cleared with the estate
/// waiting in it, a warehouse in a closed settlement with its quota and tax, and a fire whose light is out or used up.
#[test]
fn building() {
	let mut w = Walk::new("building", 23, START);
	w.load(false);
	let a = w.player_as(1, "graue-bucht", (5.0, 13.0), true, false);
	let b = w.player_as(2, "graue-bucht", (7.0, 13.0), true, false);
	let g = w.player(3, "graue-bucht", (4.0, 12.0), true);
	let d = w.player_as(4, "anleger", (16.0, 4.0), true, false);
	let world = w.w.clone();
	let mut n = 0;
	let mut give = |w: &mut Walk, to: &str, proto: &str, k: usize| { for _ in 0..k { n += 1; w.write(thing(&world, &format!("t-{n}"), proto, to)); } };
	give(&mut w, &a, "treibholz", 6);
	give(&mut w, &a, "tangseil", 3);
	give(&mut w, &a, "muenze", 12);
	give(&mut w, &a, "muschel", 2);
	give(&mut w, &b, "treibholz", 4);
	give(&mut w, &b, "tangseil", 1);
	give(&mut w, &g, "treibholz", 2);
	w.write(obj! { "type" => "Flame", "fields" => obj! { "beaconId" => "feuer-bucht", "until" => 9e15, "litAt" => 0.0 } });
	w.write(obj! { "type" => "Zone", "fields" => obj! { "zoneId" => "z-1", "room" => "graue-bucht", "kind" => "weg", "x" => 1.0, "y" => 8.0, "w" => 2.0, "h" => 2.0 } });
	w.compare("setup");
	let i = std::cell::Cell::new(0);
	let mut said = Vec::new();
	let mut run = |w: &mut Walk, who: &str, line: &str| {
		i.set(i.get() + 1);
		let i = i.get();
		w.at(START + i as f64 * 13_000.0);
		let r = w.cmd(who, line, None);
		eprintln!("{who}: {line} -> {r}");
		w.compare(&format!("{i}: {who} {line} -> {r}"));
		said.push(r);
	};
	for (who, line) in [
		(&d, "bau hütte"), (&a, "bau"), (&g, "bau hütte"), (&a, "bau gibtsnicht"), (&a, "bau strasse"), (&a, "bau hütte 30 30"), (&a, "bau hütte 1 1"), (&a, "bau hütte 1 8"),
		(&a, "bau hütte 8 9"), (&a, "bau hütte 22 7"), (&a, "bau hütte 4 6"), (&a, "bau hütte 14 10"), (&a, "bau hütte 12 6"), (&a, "bau hütte 5 12"), (&a, "bau steg"), (&a, "baustelle"), (&a, "arbeite"), (&a, "aushang"),
		(&a, "bau eine hütte 5 13"), (&a, "bau regentonne"), (&a, "baustelle"), (&a, "baustelle 5 13"), (&a, "baustelle 3 3"), (&b, "bau hütte 30 30"),
		(&a, "aushang"), (&b, "aushang ab"), (&a, "aushang 2 treibholz je 1"), (&a, "aushang 3 arbeit je 1"), (&a, "aushang 2 holz je 1"), (&a, "aushang 3 muscheln je 1"),
		(&a, "aushang x"), (&a, "aushang 1 arbeit je 0"), (&a, "aushang 50 tangseil je 9"), (&a, "aushang"), (&b, "baustelle"),
		(&b, "liefere 2 treibholz"), (&a, "move 5 9"), (&b, "move 4 9"), (&g, "move 3 9"), (&b, "liefere 2 treibholz"), (&a, "aushang 1 tangseil je 1"), (&a, "aushang ab"), (&a, "aushang ab"), (&a, "aushang 2 arbeit je 1"), (&a, "aushang 1 tangseil je 2"), (&b, "liefere muschel"), (&a, "liefere muschel"), (&a, "liefere 6 treibholz an die hütte"), (&a, "liefere treibholz"), (&a, "aushang 1 treibholz je 1"), (&a, "liefere tangseil zur baustelle"),
		(&b, "liefere tangseil"), (&a, "liefere"), (&g, "liefere treibholz"),
		(&a, "arbeite"), (&a, "arbeite"), (&b, "arbeite an der baustelle"), (&g, "arbeite"),
	] { run(&mut w, who, line); }
	w.write(obj! { "type" => "Setting", "fields" => obj! { "key" => "work.rest", "value" => 0.0 } });
	i.set(i.get() + 2_000); // the rest of the first work is over
	for k in 0..19 { run(&mut w, if k % 3 == 0 { &b } else { &a }, "arbeite"); }
	let hut = |id: &str, room: &str| obj! { "type" => "Building", "fields" => obj! { "buildId" => id, "plan" => "huette", "name" => "Hütte", "room" => room, "x" => 3.0, "y" => 3.0, "w" => 2.0, "h" => 2.0, "owner" => "c-walk1", "ownerName" => "Wanderer1", "accountId" => "a-walk1", "beaconId" => "feuer-anleger", "points" => 1.0, "by" => obj! {}, "untilWorldMs" => 9e15, "builtAt" => 0.0 } };
	w.write(hut("h-2", "duenen"));
	for (who, line) in [
		(&a, "arbeite"), (&a, "aushang"), (&a, "baustelle"), (&a, "truhe"), (&a, "verstaue muschel in hütte"), (&a, "verstaue 2 muscheln"), (&a, "kiste"), (&a, "verstaue alle münzen in 1"), (&a, "verstaue holz in 2"),
		(&a, "verstaue holz in meine hütte"), (&a, "verstaue holz in die hütte am kai"), (&a, "verstaue stein"), (&a, "truhe"), (&a, "entnimm muschel"), (&a, "entnimm 5 muscheln aus der truhe"),
		(&a, "entnimm stein"), (&a, "entnimm alle münzen"), (&b, "truhe"), (&b, "verstaue treibholz"), (&a, "lager"), (&a, "repariere"), (&b, "repariere hütte"), (&g, "repariere"),
		(&a, "baustelle"), (&b, "abriss"), (&a, "abriss die hütte"), (&a, "baustelle"), (&a, "inventory"),
		(&a, "bau hühnerstall"), (&a, "abriss baustelle"), (&a, "abriss"), (&a, "nachlass"), (&a, "verstaue muschel"), (&a, "entnimm muschel"),
	] { run(&mut w, who, line); }
	w.write(hut("h-3", "salzwiesen"));
	give(&mut w, &a, "muschel", 3);
	for (who, line) in [(&a, "verstaue muschel"), (&a, "verstaue muschel in hütte"), (&a, "verstaue muschel in 2"), (&a, "verstaue muschel in die hütte in den salzwiesen"), (&a, "verstaue muschel in die hütte in den dünen"), (&a, "verstaue muschel in die hütte am kai")] { run(&mut w, who, line); }
	// a ruin of someone else with its estate, and a warehouse in a closed settlement
	w.write(print("graue-bucht", "r-1", 3.0, 9.0, 2.0, 1.0));
	w.write(obj! { "type" => "Ruin", "fields" => obj! { "buildId" => "r-1", "plan" => "huette", "name" => "Hütte", "room" => "graue-bucht", "x" => 3.0, "y" => 9.0, "w" => 2.0, "h" => 1.0, "owner" => "c-old", "ownerName" => "Alte", "accountId" => "a-walk1", "untilWorldMs" => 9e15 } });
	w.write(obj! { "type" => "Estate", "fields" => obj! { "estateId" => "est-r-1", "accountId" => "a-walk1", "ownerName" => "Wanderer1", "room" => "graue-bucht", "name" => "Hütte", "untilWorldMs" => 9e15 } });
	give(&mut w, "est-r-1", "muschel", 2);
	w.write(print("graue-bucht", "l-1", 19.0, 12.0, 3.0, 2.0));
	w.write(obj! { "type" => "Building", "fields" => obj! { "buildId" => "l-1", "plan" => "lagerhaus", "name" => "Lagerhaus", "room" => "graue-bucht", "x" => 19.0, "y" => 12.0, "w" => 3.0, "h" => 2.0, "owner" => b.as_str(), "ownerName" => "Wanderer2", "accountId" => "a-walk2", "beaconId" => "feuer-bucht", "points" => 3.0, "by" => obj! {}, "untilWorldMs" => 9e15, "builtAt" => 0.0 } });
	give(&mut w, &b, "muenze", 3);
	give(&mut w, &b, "treibholz", 6);
	w.write(print("graue-bucht", "v-1", 6.0, 11.0, 1.0, 1.0));
	w.write(obj! { "type" => "Building", "fields" => obj! { "buildId" => "v-1", "plan" => "vogelscheuche", "name" => "Vogelscheuche", "room" => "graue-bucht", "x" => 6.0, "y" => 11.0, "w" => 1.0, "h" => 1.0, "owner" => "c-walk1", "ownerName" => "Wanderer1", "accountId" => "a-walk1", "beaconId" => "feuer-bucht", "points" => 1.0, "by" => obj! {}, "untilWorldMs" => 9e15, "builtAt" => 0.0 } });
	w.compare("ruin and warehouse");
	for (who, line) in [
		(&a, "move 5 10"), (&a, "truhe"), (&g, "move 5 8"), (&g, "abriss ruine"), (&a, "abriss ruine der hütte"), (&a, "nachlass"), (&a, "nachlass"),
		(&b, "move 18 13"), (&a, "move 18 11"), (&a, "lager"), (&b, "lager"), (&b, "verstaue 2 treibholz"), (&b, "verstaue treibholz ins lager"), (&b, "verstaue 3 holz"), (&b, "lager log"), (&b, "lager x"),
		(&b, "entnimm treibholz"), (&a, "verstaue treibholz"), (&b, "truhe"),
	] { run(&mut w, who, line); }
	w.write(obj! { "type" => "Settlement", "fields" => obj! { "room" => "graue-bucht", "name" => "Graubucht", "closed" => true, "members" => Json::Array(vec![obj! { "accountId" => "a-walk2", "rank" => "helfer" }]), "tax" => 1.0 } });
	for (who, line) in [(&a, "lager"), (&a, "liefere treibholz"), (&b, "lager"), (&b, "entnimm 2 treibholz"), (&b, "entnimm alle treibholz"), (&b, "lager"), (&b, "lager log"), (&b, "abriss lagerhaus"), (&a, "bau hütte")] { run(&mut w, who, line); }
	// the fire of the landing: out, then lit with its light used up
	run(&mut w, &d, "bau hütte");
	w.write(obj! { "type" => "Flame", "fields" => obj! { "beaconId" => "feuer-anleger", "until" => 9e15, "litAt" => 0.0 } });
	w.write(obj! { "type" => "LightUse", "fields" => obj! { "beaconId" => "feuer-anleger", "used" => 100.0 } });
	run(&mut w, &d, "bau hütte");
	run(&mut w, &d, "bau regentonne");
	// a fire carries one lighthouse: with one standing in its light, a second is refused
	assert!(w.take(obj! { "type" => "LightUse", "fields" => obj! { "beaconId" => "feuer-anleger" } }));
	w.write(obj! { "type" => "Setting", "fields" => obj! { "key" => "epoch.force", "value" => 3.0 } });
	w.write(obj! { "type" => "Building", "fields" => obj! { "buildId" => "lt-1", "plan" => "leuchtturm", "name" => "Leuchtturm", "room" => "anleger", "x" => 1.0, "y" => 1.0, "w" => 2.0, "h" => 2.0, "owner" => "c-walk9", "ownerName" => "Wanderer9", "accountId" => "a-walk9", "beaconId" => "feuer-anleger", "points" => 3.0, "by" => obj! {}, "untilWorldMs" => 9e15, "builtAt" => 0.0 } });
	run(&mut w, &d, "bau leuchtturm");
	assert!(said.last().is_some_and(|r| r.contains("Ein Feuer trägt höchstens einen Bau „Leuchtturm“")), "{:?}", said.last());
	assert!(said.iter().any(|r| r == "ran") && said.iter().filter(|r| r.starts_with("refused")).count() > 20, "{said:?}");
	assert!(w.entries_with("steht! Mitgebaut") >= 1, "the hut never stood");
	// orders whose sites are gone: the coins come into the pack of who hung them out, and stay where nobody of the name is
	for (id, name) in [("so-gone-1", "Wanderer1"), ("so-gone-2", "Niemand")] {
		w.write(obj! { "type" => "SiteOrder", "fields" => obj! { "orderId" => id, "buildId" => format!("gone-{id}"), "siteName" => "Hütte", "room" => "duenen", "x" => 1.0, "y" => 1.0, "w" => 2.0, "h" => 2.0, "ownerName" => name, "proto" => "", "name" => "Arbeit", "left" => 2.0, "pay" => 1.0, "at" => 1.0 } });
		give(&mut w, id, "muenze", 2);
	}
	w.tick("sweep");
	w.compare("the orders without a site");
	assert!(w.entries_with(r#""orderId":"so-gone-1""#) == 0 && w.entries_with(r#""orderId":"so-gone-2""#) == 1, "the orders without a site");
	// a bed of a room that grew before its plants went with it: the sweep puts them back into it, one sown since keeps its place
	let plant = |x: f64, y: f64, sort: &str| obj! { "x" => x, "y" => y, "sort" => sort, "stage" => 0.0, "dueWorldMs" => 9e15 };
	w.write(obj! { "type" => "Bed", "fields" => obj! { "bedId" => "bed-stray", "room" => "duenen", "x" => 10.0, "y" => 12.0, "w" => 2.0, "h" => 2.0, "owner" => "c-walk1", "ownerName" => "Wanderer1", "accountId" => "a-walk1", "beaconId" => "", "points" => 0.0, "sponsors" => Json::Array(vec![]),
		"plants" => Json::Array(vec![plant(11.0, 4.0, "moehre"), plant(10.0, 12.0, "tulpe"), plant(10.0, 4.0, "strandkohl")]), "wateredWorldMs" => 1.0, "weedy" => false, "dueWorldMs" => 9e15, "untilWorldMs" => 9e15, "at" => 1.0 } });
	w.tick("sweep");
	w.compare("the plants in their bed");
	assert!(w.entries_with(r#""y":4,"sort""#) == 0 && w.entries_with("bed-stray") >= 1, "the plants stay outside");
}

/// Trade (trade.ts): offers between two with their refusals, the market board's listings and wanted notices (answered,
/// delivered for less, withdrawn), crafting with a tool that wears and breaks, the order board, and the ticks that post
/// orders, restock a trader and give back what lies in escrow for a listing that lapsed.
#[test]
fn trading() {
	let mut w = Walk::new("trading", 29, START);
	w.load(false);
	let a = w.player_as(1, "graue-bucht", (5.0, 13.0), true, false);
	let b = w.player_as(2, "graue-bucht", (7.0, 13.0), true, false);
	let g = w.player(3, "graue-bucht", (4.0, 12.0), true);
	let d = w.player_as(4, "anleger", (16.0, 4.0), true, false);
	let world = w.w.clone();
	let mut n = 0;
	let mut give = |w: &mut Walk, to: &str, proto: &str, k: usize| { for _ in 0..k { n += 1; w.write(thing(&world, &format!("t-{n}"), proto, to)); } };
	give(&mut w, &a, "treibholz", 14);
	give(&mut w, &a, "muschel", 8);
	give(&mut w, &a, "muenze", 10);
	give(&mut w, &a, "tangseil", 2);
	give(&mut w, &b, "treibholz", 3);
	give(&mut w, &b, "muenze", 12);
	give(&mut w, &g, "treibholz", 1);
	w.compare("setup");
	let i = std::cell::Cell::new(0);
	let mut said = Vec::new();
	let mut run = |w: &mut Walk, who: &str, line: &str| {
		i.set(i.get() + 1);
		let i = i.get();
		w.at(START + i as f64 * 7_000.0);
		let r = w.cmd(who, line, None);
		eprintln!("{who}: {line} -> {r}");
		w.compare(&format!("{i}: {who} {line} -> {r}"));
		said.push(r);
	};
	// offers
	for (who, line) in [
		(&d, "markt"), (&d, "order"), (&g, "offer treibholz an Wanderer1"), (&g, "accept"), (&g, "decline"),
		(&a, "offer"), (&a, "offer treibholz an Niemand"), (&a, "offer stein an Wanderer2"), (&a, "offer 20 treibholz an Wanderer2"), (&a, "offer treibhol an Wanderer2"),
		(&a, "offer 2 treibholz an Wanderer2 für 1 münze"), (&b, "decline Wanderer1"), (&b, "decline"), (&a, "offer muschel an Wanderer2"), (&b, "accept Wanderer1"),
		(&a, "offer 2 treibholz und muschel an Wanderer2 für 2 münzen, muschel"), (&b, "accept"), (&a, "offer treibholz an Wanderer2 für 3 perlen"), (&b, "accept"), (&b, "accept Niemand"),
		(&a, "offer zurück"), (&a, "offer zurück"), (&a, "offer 2 muscheln an Strandläufer-1003"), (&g, "decline"),
		(&a, "offer treibholz an Wanderer2"), (&a, "offer muschel an Wanderer2"), (&a, "offer zurück"),
	] { run(&mut w, who, line); }
	// an offer whose things are gone, one whose giver left, one of a guest
	give(&mut w, &a, "perle", 1);
	for (who, line) in [(&a, "offer perle an Wanderer2"), (&a, "drop perle"), (&b, "accept"), (&a, "get perle"), (&a, "offer muschel an Wanderer2")] { run(&mut w, who, line); }
	stand(&mut w, 1, "duenen", 5.0, 5.0);
	run(&mut w, &b, "accept");
	stand(&mut w, 1, "graue-bucht", 5.0, 13.0);
	w.write(obj! { "type" => "Offer", "fields" => obj! { "offerId" => "o-g", "from" => g.as_str(), "fromName" => "Strandläufer-1003", "to" => b.as_str(), "toName" => "Wanderer2", "give" => Json::Array(vec![Json::from("t-50")]), "giveNames" => Json::Array(vec![Json::from("Treibholz")]), "want" => Json::Array(vec![]), "room" => "graue-bucht", "at" => 1.0 } });
	run(&mut w, &b, "accept Strandläufer-1003");
	// the market board: listings
	for (who, line) in [
		(&g, "markt"), (&g, "markt biete treibholz für 2"), (&a, "markt"), (&a, "markt biete treibholz für 0"), (&a, "markt biete"), (&a, "markt biete stein für 3"),
		(&a, "markt biete münze für 3"), (&a, "markt biete 3 treibholz für 5"), (&a, "markt biete muschel für 2 münzen"), (&a, "markt biete 30 muscheln für 9"), (&b, "markt biete treibholz um 1"), (&a, "markt"),
		(&b, "markt kaufe 9"), (&b, "markt kaufe muschel"), (&b, "markt kaufe gans"), (&a, "markt kaufe treibholz"), (&a, "markt kaufe 3 treibholz für 6"), (&b, "markt kaufe treibholz"),
		(&b, "markt kaufe 3 treibholz für 5"), (&a, "markt zurück 1"), (&a, "markt zurück 7"), (&b, "markt zurück 1"), (&a, "markt kaufe 1"),
		(&a, "markt biete 2 muscheln für 4"), (&a, "markt biete treibholz für 900"), (&b, "markt kaufe 2 muscheln für 3"), (&b, "markt kaufe 2"), (&b, "markt zurück 1"), (&a, "markt zurück 1"), (&a, "markt"), (&a, "markt hm"),
		(&a, "markt kaufe"), (&a, "markt zurück 1"),
	] { run(&mut w, who, line); }
	// the cheapest of two lots, one who cannot pay a single coin, a lot by its count and price, one's own by number
	stand(&mut w, 4, "graue-bucht", 8.0, 12.0);
	give(&mut w, &b, "muschel", 1);
	for (who, line) in [(&b, "markt biete muschel für 1"), (&a, "markt biete muschel für 2"), (&d, "markt kaufe muschel"), (&a, "markt kaufe 1 muschel für 1"), (&a, "markt kaufe 1"), (&a, "markt zurück 1")] { run(&mut w, who, line); }
	// a lot from one's chest
	w.write(obj! { "type" => "Building", "fields" => obj! { "buildId" => "h-a", "plan" => "huette", "name" => "Hütte", "room" => "graue-bucht", "x" => 20.0, "y" => 2.0, "w" => 2.0, "h" => 2.0, "owner" => a.as_str(), "ownerName" => "Wanderer1", "accountId" => "a-walk1", "beaconId" => "feuer-bucht", "points" => 1.0, "by" => obj! {}, "untilWorldMs" => 9e15, "builtAt" => 0.0 } });
	give(&mut w, "h-a", "muschel", 2);
	for (who, line) in [(&a, "markt biete muschel aus hütte für 3"), (&a, "markt biete stein aus hütte für 3"), (&a, "markt"), (&a, "markt zurück 1"), (&a, "truhe")] { run(&mut w, who, line); }
	// wanted notices
	for (who, line) in [
		(&a, "markt suche ziege für 5"), (&a, "markt suche gibtsnicht für 5"), (&a, "markt suche münze für 3"), (&a, "markt suche ziege"), (&a, "markt suche ziege für 5000"),
		(&a, "markt suche 2 treibholz für 3"), (&a, "markt suche netz für 2"), (&a, "markt suche spaten für 1"), (&a, "markt suche eine perle für 90"), (&a, "markt suche tang für 1"), (&a, "markt suche tang für 1"),
		(&a, "markt"), (&b, "markt antworte 1 ab 9"), (&b, "markt antworte 1 ab 3"), (&b, "markt antworte 1 keins"), (&b, "markt antworte 1 x"), (&b, "markt antworte 1 ab 5000"), (&a, "markt antworte 1 ab 9"),
		(&b, "markt antworte 1 ab 8"), (&a, "markt"), (&b, "markt liefere 1"), (&b, "markt liefere 9"), (&b, "markt liefere 2 x"), (&a, "markt liefere 2"), (&b, "markt liefere 3"),
		(&b, "markt liefere 2 für 2"), (&b, "markt suche zurück 1"), (&a, "markt suche zurück 9"), (&a, "markt suche zurück 1"), (&a, "markt"), (&a, "inventory"), (&b, "inventory"),
		(&a, "markt suche"), (&a, "markt suche 2 muscheln für 4"), (&b, "markt antworte 4 ab 7"), (&d, "markt antworte 4 keins"), (&a, "markt"),
		(&a, "markt suche erhöhe 4"), (&a, "markt suche erhöhe 4 auf 4"), (&a, "markt suche erhöhe 4 auf 999"), (&a, "markt suche erhöhe 4 auf 2000"), (&b, "markt suche erhöhe 4 auf 9"), (&a, "markt suche erhöhe 44 auf 9"), (&a, "markt suche erhöhe 4 auf 5"), (&a, "markt"), (&d, "markt liefere 4"),
	] { run(&mut w, who, line); }
	give(&mut w, &d, "muschel", 1);
	run(&mut w, &d, "markt liefere 4");
	give(&mut w, &d, "muschel", 1);
	for (who, line) in [(&d, "markt liefere 4"), (&a, "markt")] { run(&mut w, who, line); }
	// crafting, beside a workshop and without one: a knife without wear breaks at once, then there is none
	give(&mut w, &a, "muschelmesser", 1);
	give(&mut w, &a, "treibholz", 6);
	w.write(obj! { "type" => "Building", "fields" => obj! { "buildId" => "wb-1", "plan" => "webstuhl", "name" => "Webstuhl", "room" => "graue-bucht", "x" => 24.0, "y" => 8.0, "w" => 2.0, "h" => 1.0, "owner" => b.as_str(), "ownerName" => "Wanderer2", "accountId" => "a-walk2", "beaconId" => "feuer-bucht", "points" => 1.0, "by" => obj! {}, "untilWorldMs" => 9e15, "builtAt" => 0.0 } });
	for (who, line) in [(&a, "craft holzbuendel"), (&a, "craft holzbuendel")] { run(&mut w, who, line); }
	for (who, line) in [
		(&g, "craft"), (&a, "craft gibtsnicht"), (&a, "craft muschelmesser"), (&a, "craft 25 netz"), (&a, "craft 0 netz"), (&a, "craft tuch"), (&a, "craft kaese"), (&a, "craft spaten"),
		(&a, "craft 2 netze"), (&a, "craft drei holzbündel"), (&a, "craft muschelmesser"), (&a, "craft 2 holzbuendel"), (&a, "craft tangseil"), (&a, "craft seil"), (&a, "baue hütte 30 30"), (&a, "inventory"),
	] { run(&mut w, who, line); }
	w.write(obj! { "type" => "Building", "fields" => obj! { "buildId" => "ws-1", "plan" => "werkstatt", "name" => "Werkstatt", "room" => "graue-bucht", "x" => 5.0, "y" => 14.0, "w" => 2.0, "h" => 1.0, "owner" => b.as_str(), "ownerName" => "Wanderer2", "accountId" => "a-walk2", "beaconId" => "feuer-bucht", "points" => 3.0, "by" => obj! {}, "untilWorldMs" => 9e15, "builtAt" => 0.0 } });
	give(&mut w, &a, "treibholz", 9);
	give(&mut w, &a, "muschel", 2);
	for (who, line) in [(&a, "craft muschelmesser"), (&a, "craft 3 holzbuendel"), (&a, "craft 9 muschelmesser"), (&a, "inventory")] { run(&mut w, who, line); }
	// the order board, with a site's and a store's orders on it
	for (who, line) in [(&a, "order"), (&a, "order nimm 1"), (&a, "order liefere")] { run(&mut w, who, line); }
	for _ in 0..4 { w.tick("orders"); }
	w.write(obj! { "type" => "SiteOrder", "fields" => obj! { "orderId" => "so-1", "buildId" => "s-9", "siteName" => "Hütte", "room" => "graue-bucht", "ownerName" => "Wanderer2", "proto" => "treibholz", "name" => "Treibholz", "left" => 2.0, "pay" => 1.0, "at" => 0.0 } });
	w.write(obj! { "type" => "Building", "fields" => obj! { "buildId" => "k-1", "plan" => "kaufhaus", "name" => "Kaufhaus", "room" => "graue-bucht", "x" => 20.0, "y" => 12.0, "w" => 2.0, "h" => 2.0, "owner" => b.as_str(), "ownerName" => "Wanderer2", "accountId" => "a-walk2", "beaconId" => "feuer-bucht", "points" => 3.0, "by" => obj! {}, "untilWorldMs" => 9e15, "builtAt" => 0.0 } });
	for (id, at, reward) in [("so-k1", "k-1", 1.0), ("so-k2", "k-gone", 1.0), ("so-k3", "k-1", 3.0)] { w.write(obj! { "type" => "ShopOrder", "fields" => obj! { "shopOrderId" => id, "buildId" => at, "storeName" => "Kaufhaus", "ownerName" => "Wanderer2", "room" => "graue-bucht", "proto" => "muschel", "protoName" => "Muschel", "count" => 4.0, "reward" => reward } }); }
	w.write(obj! { "type" => "Order", "fields" => obj! { "orderId" => "j-zz", "kind" => "buendel", "text" => "Ein Bündel.", "needs" => Json::Array(vec![obj! { "proto" => "holzbuendel", "count" => 1.0 }]), "reward" => obj! { "proto" => "muenze", "count" => 2.0 }, "takenBy" => "", "room" => "graue-bucht", "expiresWorldMs" => 9e15 } });
	give(&mut w, &a, "muschel", 4);
	give(&mut w, &a, "treibholz", 4);
	for (who, line) in [
		(&a, "order"), (&g, "order nimm 1"), (&a, "order liefere"), (&a, "order nimm 9"), (&a, "order nimm 1"), (&a, "order nimm 2"), (&a, "order"), (&a, "order aufgeben"), (&a, "order aufgeben"),
		(&a, "order nimm 2"), (&a, "order x"), (&a, "order liefere"), (&b, "order nimm 1"), (&b, "order liefere"), (&a, "order"), (&a, "inventory"),
	] { run(&mut w, who, line); }
	// the market's tick: a lot whose listing lapsed goes back, a trader gets back what it sold
	w.write(obj! { "type" => "Item", "fields" => { let mut t = thing(&w.w, "t-lapsed", "perle", "market").get("fields").cloned().unwrap(); walk::j_set(&mut t, "listing", Json::from("l-gone")); walk::j_set(&mut t, "seller", Json::from(b.as_str())); t } });
	w.write(obj! { "type" => "Item", "fields" => { let mut t = thing(&w.w, "t-loose", "perle", "market").get("fields").cloned().unwrap(); walk::j_set(&mut t, "listing", Json::from("w-gone")); t } });
	assert!(w.take(obj! { "type" => "Item", "fields" => obj! { "location" => "npc-jorin", "proto" => "muschelmesser" } }), "Jorin's knife");
	w.tick("market");
	w.tick("market");
	w.at(START + 30.0 * 3_600_000.0);
	w.tick("market");
	w.tick("market");
	// a restock entry for what the trader has again goes
	w.write(obj! { "type" => "Restock", "fields" => obj! { "charId" => "npc-jorin", "proto" => "muschelmesser", "nextWorldMs" => 0.0 } });
	w.tick("market");
	w.compare("market ticks");
	// a trader's coins over what it starts with go to one of the region that is short: Kalle spent all his, Jorin got 15
	while w.take(obj! { "type" => "Item", "fields" => obj! { "location" => "npc-kalle", "proto" => "muenze" } }) {}
	give(&mut w, "npc-jorin", "muenze", 15);
	w.tick("market");
	w.compare("coins shared");
	assert!(w.entries_with(r#""location":"npc-kalle""#) >= 12, "Kalle got no coins");
	// lots and notices posted at the same moment, in the order of their ids
	for id in ["l-t2", "l-t1"] { w.write(obj! { "type" => "Listing", "fields" => obj! { "listingId" => id, "seller" => "c-x", "sellerName" => "X", "itemId" => "i-x", "itemName" => "Perle", "price" => 5.0, "room" => "graue-bucht", "at" => 1.0, "expiresWorldMs" => 9e15 } }); }
	for id in ["w-t2", "w-t1"] { w.write(obj! { "type" => "Wanted", "fields" => obj! { "wantedId" => id, "buyer" => "c-x", "buyerName" => "X", "proto" => "perle", "protoName" => "Perle", "price" => 5.0, "room" => "graue-bucht", "at" => 1.0, "expiresWorldMs" => 9e15 } }); }
	run(&mut w, &a, "markt");
	assert!(said.iter().filter(|r| r.as_str() == "ran").count() > 30 && said.iter().filter(|r| r.starts_with("refused")).count() > 30, "{said:?}");
	// the restock entry written above went (what a trader only buys has its own, `-<proto>`, shipOff)
	assert!(w.entries_with(r#""proto":"muschelmesser","nextWorldMs":0}"#) == 0 && w.entries_with("t-lapsed") == 1, "the ticks did nothing");
}

/// The small modules: eating (food.ts), offering at a chapel (chapel.ts), the signal fire chains (signal.ts), clearing
/// scenery (scenery.ts), breaking stone and cutting clay (quarry.ts), the wind with its tick (wind.ts), and the world's
/// clock for everyone and for an admin (clock.ts).
#[test]
fn small_things() {
	let mut w = Walk::new("small", 31, START);
	w.load(false);
	let a = w.player_as(1, "graue-bucht", (5.0, 13.0), true, false);
	let b = w.player_as(2, "graue-bucht", (14.0, 8.0), true, false);
	let g = w.player(3, "graue-bucht", (4.0, 12.0), true);
	// b is the admin
	assert!(w.take(obj! { "type" => "Account", "fields" => obj! { "accountId" => "a-walk2" } }));
	w.write(obj! { "type" => "Account", "fields" => obj! { "accountId" => "a-walk2", "name" => "Wanderer2", "guest" => false, "admin" => true, "createdAt" => START, "touchedAt" => START } });
	let world = w.w.clone();
	let mut n = 0;
	let mut give = |w: &mut Walk, to: &str, proto: &str, k: usize, wear: Option<f64>| { for _ in 0..k { n += 1; let t = thing(&world, &format!("t-{n}"), proto, to); let t = match wear { Some(x) => { let mut f = t.get("fields").cloned().unwrap(); walk::j_set(&mut f, "wear", Json::from(x)); obj! { "type" => "Item", "fields" => f } } None => t }; w.write(t); } };
	give(&mut w, &a, "brot", 1, None);
	give(&mut w, &a, "ei", 1, None);
	give(&mut w, &a, "treibholz", 1, None);
	give(&mut w, &a, "perle", 2, None);
	give(&mut w, &g, "ei", 1, None);
	w.write(obj! { "type" => "Setting", "fields" => obj! { "key" => "work.rest", "value" => 0.0 } });
	w.compare("setup");
	let i = std::cell::Cell::new(0);
	let mut said = Vec::new();
	let mut run = |w: &mut Walk, who: &str, line: &str| {
		i.set(i.get() + 1);
		let i = i.get();
		w.at(START + i as f64 * 11_000.0);
		let r = w.cmd(who, line, None);
		eprintln!("{who}: {line} -> {r}");
		w.compare(&format!("{i}: {who} {line} -> {r}"));
		said.push(r);
	};
	let building = |id: &str, plan: &str, name: &str, room: &str, x: f64, y: f64, beacon: &str| obj! { "type" => "Building", "fields" => obj! { "buildId" => id, "plan" => plan, "name" => name, "room" => room, "x" => x, "y" => y, "w" => 2.0, "h" => 2.0, "owner" => "c-walk9", "ownerName" => "Jemand", "accountId" => "a-walk9", "beaconId" => beacon, "points" => 1.0, "by" => obj! {}, "untilWorldMs" => 9e15, "builtAt" => 0.0 } };
	// eating and offering
	for (who, line) in [(&a, "iss"), (&a, "iss stein"), (&a, "iss treibholz"), (&a, "iss brot"), (&a, "iss ei"), (&g, "esse ei"), (&a, "opfere perle")] { run(&mut w, who, line); }
	w.write(building("k-1", "kapelle", "Kapelle", "graue-bucht", 6.0, 14.0, "feuer-bucht"));
	for (who, line) in [(&a, "opfere"), (&a, "opfere stein"), (&a, "opfere treibholz"), (&a, "opfere perle"), (&a, "opfere perle")] { run(&mut w, who, line); }
	// signal fires: none, a chain out, a chain lit, and the runs of the region
	run(&mut w, &a, "signalfeuer");
	w.write(building("sf-1", "signalfeuer", "Signalfeuer", "graue-bucht", 2.0, 14.0, "feuer-bucht"));
	w.write(building("sf-2", "signalfeuer", "Signalfeuer", "duenen", 3.0, 3.0, "feuer-anleger"));
	w.write(obj! { "type" => "Flame", "fields" => obj! { "beaconId" => "feuer-bucht", "until" => 9e15, "litAt" => 0.0 } });
	run(&mut w, &a, "signalfeuer");
	w.write(obj! { "type" => "Flame", "fields" => obj! { "beaconId" => "feuer-anleger", "until" => 9e15, "litAt" => 0.0 } });
	w.write(obj! { "type" => "FireChain", "fields" => obj! { "island" => "Graue Insel", "since" => 1.0, "best" => 5.0 } });
	w.write(obj! { "type" => "FireChain", "fields" => obj! { "island" => "Nordinsel", "since" => 0.0, "best" => 3_600_000.0 } });
	w.write(obj! { "type" => "FireChain", "fields" => obj! { "island" => "Westinsel", "since" => 0.0, "best" => 60_000.0 } });
	w.write(obj! { "type" => "FireChain", "fields" => obj! { "island" => "Ostinsel", "since" => 0.0, "best" => 60_000.0 } });
	w.write(obj! { "type" => "FireChain", "fields" => obj! { "island" => "Kupferinsel", "since" => 0.0, "best" => 72.0 * 3_600_000.0 } });
	w.write(obj! { "type" => "FireChain", "fields" => obj! { "island" => "Leer", "since" => 0.0, "best" => 0.0 } });
	for (who, line) in [(&a, "signalfeuer"), (&g, "signale")] { run(&mut w, who, line); }
	// scenery beside b: the old boat in four works, the market stand stays
	for (who, line) in [(&a, "räume"), (&b, "räume 13 10"), (&b, "räume 1 1"), (&b, "räume"), (&b, "räume 14 6"), (&b, "räume"), (&b, "räume"), (&b, "räume"), (&b, "inventory")] { run(&mut w, who, line); }
	w.write(obj! { "type" => "Scenery", "fields" => obj! { "sceneryId" => "s-fass", "room" => "graue-bucht", "x" => 15.0, "y" => 9.0, "w" => 1.0, "h" => 1.0, "model" => "fass", "name" => "Fass", "work" => 1.0, "left" => 1.0, "yields" => Json::Array(vec![]) } });
	run(&mut w, &b, "räume");
	// a quarry and a clay pit beside a
	run(&mut w, &a, "breche");
	w.write(building("q-1", "steinbruch", "Steinbruch", "graue-bucht", 3.0, 12.0, "feuer-bucht"));
	w.write(building("q-2", "lehmgrube", "Lehmgrube", "graue-bucht", 5.0, 11.0, "feuer-bucht"));
	run(&mut w, &a, "breche");
	give(&mut w, &a, "spitzhacke", 1, Some(2.0));
	give(&mut w, &a, "spaten", 1, None);
	for (who, line) in [(&a, "breche"), (&a, "breche"), (&a, "breche"), (&a, "steche"), (&a, "stechen"), (&g, "steche"), (&a, "inventory")] { run(&mut w, who, line); }
	// a salt garden needs no tool; what the buildings beside one make (craft hier), a steak that spoils, a bag that carries more
	run(&mut w, &a, "harke");
	w.write(building("sg-1", "salzgarten", "Salzgarten", "graue-bucht", 4.0, 14.0, "feuer-bucht"));
	for (who, line) in [(&a, "harke"), (&a, "salz"), (&g, "harke"), (&b, "craft hier"), (&a, "craft hier")] { run(&mut w, who, line); }
	w.write(building("hu-1", "huette", "Hütte", "graue-bucht", 13.0, 9.0, "feuer-bucht"));
	w.write(building("ws-1", "werkstatt", "Werkstatt", "graue-bucht", 15.0, 6.0, "feuer-bucht"));
	run(&mut w, &b, "craft hier");
	give(&mut w, &b, "rinderfilet", 1, None);
	give(&mut w, &b, "treibholz", 3, None);
	give(&mut w, &b, "ledertasche", 1, None);
	for (who, line) in [(&b, "craft here"), (&b, "craft steak"), (&b, "craft"), (&b, "inventory")] { run(&mut w, who, line); }
	// a load that grows with the bag carried: the pack's limit counts it
	w.write(obj! { "type" => "Scenery", "fields" => obj! { "sceneryId" => "s-kiste", "room" => "graue-bucht", "x" => 13.0, "y" => 7.0, "w" => 1.0, "h" => 1.0, "model" => "kiste", "name" => "Kiste", "work" => 1.0, "left" => 1.0, "yields" => Json::Array(vec![obj! { "proto" => "treibholz", "count" => 3.0 }]) } });
	run(&mut w, &b, "räume");
	// the wind, the fog
	run(&mut w, &a, "wetter");
	for _ in 0..6 { w.tick("wind"); }
	run(&mut w, &a, "wetter");
	w.write(obj! { "type" => "Fog", "fields" => obj! { "room" => "graue-bucht", "level" => 2.0 } });
	for k in 0..8 { w.tick("wind"); if k % 2 == 1 { run(&mut w, &a, "wind"); } }
	for level in [3.0, 0.0, 7.0] {
		w.take(obj! { "type" => "Wind", "fields" => obj! { "island" => "Graue Insel" } });
		w.write(obj! { "type" => "Wind", "fields" => obj! { "island" => "Graue Insel", "level" => level } });
		run(&mut w, &a, "wetter");
	}
	assert!(w.take(obj! { "type" => "Fog", "fields" => obj! { "room" => "graue-bucht" } }));
	run(&mut w, &a, "wetter");
	w.call("stormRaisesWind", Some("graue-bucht"));
	w.call("stormRaisesWind", Some("graue-bucht"));
	w.call("stormRaisesWind", None);
	w.tick("wind");
	run(&mut w, &a, "wetter");
	// the clock
	for (who, line) in [
		(&a, "time"), (&a, "clock"), (&b, "clock"), (&b, "clock pause"), (&b, "clock pause"), (&a, "zeit"), (&b, "clock weiter"), (&b, "clock weiter"), (&b, "clock rate 0"),
		(&b, "clock rate"), (&b, "clock rate 2,5"), (&b, "clock verfall 3"), (&b, "clock verfall x"), (&b, "clock x"), (&b, "clock status"), (&b, "clock rate 1"), (&b, "clock verfall 1"), (&b, "uhr stand"), (&a, "time"), (&b, "clock rate 0,5"), (&b, "clock rate 1"),
	] { run(&mut w, who, line); }
	w.write(obj! { "type" => "Setting", "fields" => obj! { "key" => "year.days", "value" => 0.0 } });
	run(&mut w, &a, "time");
	assert!(said.iter().filter(|r| r.as_str() == "ran").count() > 25 && said.iter().filter(|r| r.starts_with("refused")).count() > 15, "{said:?}");
	let counts = (w.entries_with("SceneryGone"), w.entries_with(r#""Blessing""#), w.entries_with(r#""Sated""#));
	assert_eq!(counts, (3, 1, 2), "nothing happened");
}

/// Settlements and their hall (settlement.ts, epoch.ts, townhall.ts): founding one with its refusals, taking in and letting
/// go, closing and opening, the rank of the region's settlements, the island's epoch, motions with their votes, and the
/// ticks of the epoch job that decide the motions, count the epoch and end a settlement whose huts are gone.
#[test]
fn settling() {
	let mut w = Walk::new("settling", 37, START);
	w.load(false);
	let a = w.player_as(1, "graue-bucht", (5.0, 13.0), true, false);
	let b = w.player_as(2, "graue-bucht", (7.0, 13.0), true, false);
	let g = w.player(3, "graue-bucht", (4.0, 12.0), true);
	let e = w.player_as(4, "graue-bucht", (6.0, 11.0), true, false);
	let d = w.player_as(5, "anleger", (16.0, 4.0), true, false);
	let at_room = |id: &str, plan: &str, name: &str, room: &str, x: f64, y: f64, wh: (f64, f64), owner: usize, points: Option<f64>| {
		let mut f = obj! { "buildId" => id, "plan" => plan, "name" => name, "room" => room, "x" => x, "y" => y, "w" => wh.0, "h" => wh.1, "owner" => format!("c-walk{owner}"), "ownerName" => format!("Wanderer{owner}"), "accountId" => format!("a-walk{owner}"), "beaconId" => "feuer-bucht", "by" => obj! {}, "untilWorldMs" => 9e15, "builtAt" => 0.0 };
		if let Some(p) = points { walk::j_set(&mut f, "points", Json::from(p)); }
		obj! { "type" => "Building", "fields" => f }
	};
	let building = |id: &str, plan: &str, name: &str, x: f64, y: f64, wh: (f64, f64), owner: usize| at_room(id, plan, name, "graue-bucht", x, y, wh, owner, Some(1.0));
	w.write(building("h-1", "huette", "Hütte", 8.0, 15.0, (2.0, 2.0), 1));
	w.write(building("h-2", "huette", "Hütte", 11.0, 15.0, (2.0, 2.0), 1));
	w.write(obj! { "type" => "Field", "fields" => obj! { "fieldId" => "f-1", "room" => "graue-bucht", "points" => 2.0, "untilWorldMs" => 9e15 } });
	w.write(obj! { "type" => "Bed", "fields" => obj! { "bedId" => "b-1", "room" => "graue-bucht", "untilWorldMs" => 9e15 } });
	w.write(obj! { "type" => "Bed", "fields" => obj! { "bedId" => "b-2", "room" => "graue-bucht", "untilWorldMs" => 1.0 } });
	w.compare("setup");
	let i = std::cell::Cell::new(0);
	let mut said = Vec::new();
	let mut run = |w: &mut Walk, who: &str, line: &str| {
		i.set(i.get() + 1);
		let i = i.get();
		w.at(START + i as f64 * 9_000.0);
		let r = w.cmd(who, line, None);
		eprintln!("{who}: {line} -> {r}");
		w.compare(&format!("{i}: {who} {line} -> {r}"));
		said.push(r);
	};
	run(&mut w, &a, "siedlung gründen Graubucht");
	w.write(building("h-3", "huette", "Hütte", 20.0, 12.0, (2.0, 2.0), 2));
	for (who, line) in [
		(&a, "siedlung rang"), (&a, "siedlung"), (&g, "siedlung gründen Graubucht"), (&e, "siedlung gründen Graubucht"), (&a, "siedlung gründen X"), (&a, "siedlung zu"), (&a, "siedlung gründen  Graue   Bucht "),
		(&b, "siedlung gründen Zweite"), (&a, "siedlung"), (&a, "siedlung rang"), (&a, "siedlung x"), (&e, "siedlung zu"), (&a, "siedlung zu"), (&a, "siedlung schließen"), (&g, "siedlung"),
		(&a, "siedlung aufnehmen"), (&a, "siedlung aufnehmen Niemand"), (&a, "siedlung aufnehmen wanderer4 als helfer"), (&a, "siedlung aufnehmen Strandläufer-1003 auf"), (&a, "siedlung"), (&e, "siedlung"),
		(&a, "siedlung aufnehmen Wanderer4 siedler"), (&e, "siedlung"), (&a, "siedlung entlassen Niemand"), (&a, "siedlung entlassen wanderer4"), (&a, "siedlung offen"), (&d, "siedlung"),
		(&a, "epoche"), (&d, "epoch"),
	] { run(&mut w, who, line); }
	// a guest with a hut is a helper at most
	w.write(building("h-g", "huette", "Hütte", 14.0, 15.0, (2.0, 2.0), 3));
	run(&mut w, &g, "siedlung");
	for force in [3.0, 4.0, 5.0] {
		w.write(obj! { "type" => "Setting", "fields" => obj! { "key" => "epoch.force", "value" => force } });
		run(&mut w, &a, "epoche");
	}
	w.write(obj! { "type" => "Setting", "fields" => obj! { "key" => "epoch.force", "value" => 0.0 } });
	// the rank: a park tended, a store's turnover, a building without points, and a settlement in the dunes with two parks
	w.write(obj! { "type" => "ParkCare", "fields" => obj! { "room" => "graue-bucht", "charId" => "c-walk1", "lastWorldMs" => 9e15 } });
	w.write(building("p-1", "park", "Park", 14.0, 2.0, (4.0, 4.0), 2));
	w.write(obj! { "type" => "Building", "fields" => { let mut f = building("sh-1", "kaufhaus", "Kaufhaus", 24.0, 2.0, (2.0, 2.0), 2).get("fields").cloned().unwrap(); walk::j_set(&mut f, "turnover", Json::from(45.0)); f } });
	w.write(at_room("x-1", "brunnen", "Brunnen", "graue-bucht", 24.0, 5.0, (1.0, 1.0), 2, None));
	w.write(obj! { "type" => "Settlement", "fields" => obj! { "settlementId" => "s-d", "name" => "Dünendorf", "nameKey" => "dünendorf", "room" => "duenen", "founder" => "a-walk9", "founderName" => "Jemand", "members" => Json::Array(vec![]), "closed" => false, "at" => 0.0 } });
	w.write(obj! { "type" => "SettlementName", "fields" => obj! { "nameKey" => "dünendorf" } });
	w.write(obj! { "type" => "Zone", "fields" => obj! { "zoneId" => "z-d", "room" => "duenen", "settlementId" => "s-d", "kind" => "gruen", "x" => 1.0, "y" => 1.0, "w" => 2.0, "h" => 2.0 } });
	for (id, x) in [("p-d1", 2.0), ("p-d2", 8.0)] { w.write(at_room(id, "park", "Park", "duenen", x, 2.0, (4.0, 4.0), 2, Some(1.0))); }
	for (who, line) in [(&a, "siedlung rang"), (&a, "epoche")] { run(&mut w, who, line); }
	// the hall
	for (who, line) in [(&a, "antrag"), (&a, "antrag zu"), (&a, "antrag grünzone"), (&a, "antrag abriss"), (&a, "stimme ja"), (&d, "stimme ja")] { run(&mut w, who, line); }
	w.write(building("r-1", "rathaus", "Rathaus", 1.0, 12.0, (4.0, 3.0), 2));
	let long = format!("antrag {}", "lang ".repeat(30));
	for (who, line) in [
		(&e, "antrag zu"), (&a, "antrag steuer 9"), (&a, "antrag offen"), (&a, long.as_str()), (&a, "antrag abriss"), (&a, "siedlung zu"), (&a, "antrag zu"), (&a, "antrag"),
		(&a, "antrag offen"), (&b, "stimme ja"), (&b, "stimme nein"), (&b, "stimme vielleicht"), (&e, "stimme ja"), (&g, "stimme ja"), (&a, "antrag"),
	] { run(&mut w, who, line); }
	let drop_motion = |w: &mut Walk| { assert!(w.take(obj! { "type" => "Motion", "fields" => obj! { "room" => "graue-bucht" } })); };
	drop_motion(&mut w);
	for line in ["antrag grünzone", "antrag zone frei", "antrag steuer 3", "antrag wegerecht", "antrag das Dorf soll blühen"] { run(&mut w, &a, line); run(&mut w, &a, "antrag"); drop_motion(&mut w); }
	stand(&mut w, 1, "graue-bucht", 19.0, 11.0);
	for line in ["antrag zu", "antrag abriss", "antrag", "stimme ja"] { run(&mut w, &a, line); }
	drop_motion(&mut w);
	w.write(building("l-1", "lagerhaus", "Lagerhaus", 22.0, 9.0, (3.0, 2.0), 2));
	stand(&mut w, 1, "graue-bucht", 21.0, 11.0);
	run(&mut w, &a, "antrag abriss");
	w.write(thing(&w.w.clone(), "t-in", "treibholz", "l-1"));
	stand(&mut w, 1, "graue-bucht", 23.0, 8.0);
	run(&mut w, &a, "antrag abriss");
	stand(&mut w, 1, "graue-bucht", 12.0, 5.0);
	run(&mut w, &a, "antrag abriss");
	stand(&mut w, 4, "graue-bucht", 2.0, 11.0);
	run(&mut w, &e, "antrag zu");
	// closed, with a tax and zones (as carried motions leave it): the hall decides, a hut in the green zone is refused
	let s = w.peek(obj! { "type" => "Settlement", "fields" => obj! { "room" => "graue-bucht" } }).expect("the settlement");
	let mut sf = s.get("fields").cloned().unwrap();
	walk::j_set(&mut sf, "closed", Json::Bool(true));
	walk::j_set(&mut sf, "tax", Json::from(2.0));
	assert!(w.take(obj! { "type" => "Settlement", "fields" => obj! { "room" => "graue-bucht" } }));
	w.write(obj! { "type" => "Settlement", "fields" => sf });
	w.write(obj! { "type" => "Zone", "fields" => obj! { "zoneId" => "z-g", "room" => "graue-bucht", "kind" => "gruen", "x" => 2.0, "y" => 2.0, "w" => 3.0, "h" => 3.0 } });
	w.write(obj! { "type" => "Zone", "fields" => obj! { "zoneId" => "z-w", "room" => "graue-bucht", "kind" => "weg", "x" => 6.0, "y" => 2.0, "w" => 2.0, "h" => 2.0 } });
	w.write(obj! { "type" => "Flame", "fields" => obj! { "beaconId" => "feuer-bucht", "until" => 9e15, "litAt" => 0.0 } });
	stand(&mut w, 1, "graue-bucht", 5.0, 13.0);
	for (who, line) in [(&a, "siedlung"), (&a, "antrag zu"), (&a, "siedlung offen"), (&a, "bau hütte 2 2"), (&a, "bau hütte 6 2")] { run(&mut w, who, line); }
	// the count of the motions, a day later: a tax carried, a green zone tied, the zones lifted, demolitions
	let day = |w: &mut Walk| { i.set(i.get() + 10_000); w.at(START + i.get() as f64 * 9_000.0); };
	let decide = |w: &mut Walk, votes: &[(&str, bool)]| {
		let m = w.peek(obj! { "type" => "Motion", "fields" => obj! { "room" => "graue-bucht" } }).expect("a motion");
		let id = m.get("fields").and_then(|f| f.get("motionId")).cloned().unwrap();
		for (acc, yes) in votes {
			w.take(obj! { "type" => "Vote", "fields" => obj! { "motionId" => id.clone(), "accountId" => *acc } });
			w.write(obj! { "type" => "Vote", "fields" => obj! { "motionId" => id.clone(), "accountId" => *acc, "yes" => *yes } });
		}
		day(w);
		let ended = w.call("motionTick", None);
		eprintln!("motionTick -> {}", ended.to_json_text());
	};
	run(&mut w, &a, "antrag steuer 3");
	decide(&mut w, &[("a-walk2", true)]);
	run(&mut w, &a, "antrag grünzone");
	decide(&mut w, &[("a-walk2", false)]);
	// a green zone carried; the count before its end leaves it open
	run(&mut w, &a, "antrag grünzone");
	assert_eq!(w.call("motionTick", None), Json::from(0.0), "not yet");
	decide(&mut w, &[("a-walk2", true)]);
	run(&mut w, &a, "antrag zone frei");
	decide(&mut w, &[("a-walk2", true)]);
	run(&mut w, &a, "antrag offen");
	decide(&mut w, &[]);
	// the hut goes; the warehouse is emptied for the motion and filled again before the count; the next hut is gone first
	stand(&mut w, 1, "graue-bucht", 19.0, 11.0);
	run(&mut w, &a, "antrag abriss");
	decide(&mut w, &[("a-walk2", true)]);
	assert!(w.take(obj! { "type" => "Item", "fields" => obj! { "itemId" => "t-in" } }));
	stand(&mut w, 1, "graue-bucht", 23.0, 8.0);
	run(&mut w, &a, "antrag abriss");
	let t = thing(&w.w.clone(), "t-in", "treibholz", "l-1");
	w.write(t);
	decide(&mut w, &[("a-walk2", true)]);
	w.write(building("h-7", "huette", "Hütte", 20.0, 12.0, (2.0, 2.0), 2));
	stand(&mut w, 1, "graue-bucht", 19.0, 11.0);
	run(&mut w, &a, "antrag abriss");
	assert!(w.take(obj! { "type" => "Building", "fields" => obj! { "buildId" => "h-7" } }));
	decide(&mut w, &[("a-walk2", true)]);
	run(&mut w, &a, "siedlung");
	// a motion whose settlement is gone lapses
	stand(&mut w, 1, "graue-bucht", 5.0, 13.0);
	run(&mut w, &a, "antrag zu");
	let s = w.peek(obj! { "type" => "Settlement", "fields" => obj! { "room" => "graue-bucht" } }).expect("the settlement");
	assert!(w.take(obj! { "type" => "Settlement", "fields" => obj! { "room" => "graue-bucht" } }));
	decide(&mut w, &[]);
	w.write(obj! { "type" => "Settlement", "fields" => s.get("fields").cloned().unwrap() });
	// the epoch: the stock reaches a village, the count follows; it decays and falls back
	w.write(at_room("big-1", "werkstatt", "Werkstatt", "graue-bucht", 26.0, 12.0, (2.0, 1.0), 2, Some(20.0)));
	run(&mut w, &a, "epoche");
	assert_eq!(w.call("epochTick", None).as_array().map(Vec::len), Some(1), "the island rose");
	assert_eq!(w.call("epochTick", None).as_array().map(Vec::len), Some(0), "nothing changed");
	run(&mut w, &a, "epoche");
	assert!(w.take(obj! { "type" => "Building", "fields" => obj! { "buildId" => "big-1" } }));
	assert_eq!(w.call("epochTick", None).as_array().map(Vec::len), Some(1), "the island fell back");
	w.write(obj! { "type" => "Setting", "fields" => obj! { "key" => "epoch.force", "value" => 3.0 } });
	w.call("epochTick", None);
	w.write(obj! { "type" => "Setting", "fields" => obj! { "key" => "epoch.force", "value" => 0.0 } });
	w.call("epochTick", None);
	// the settlements: the dunes have no huts, then Graue Bucht loses its own; the name is free again
	assert_eq!(w.call("settlementTick", None), Json::from(1.0), "the dunes' settlement");
	for h in ["h-1", "h-2"] { assert!(w.take(obj! { "type" => "Building", "fields" => obj! { "buildId" => h } })); }
	assert_eq!(w.call("settlementTick", None), Json::from(1.0), "Graue Bucht");
	assert_eq!(w.call("settlementTick", None), Json::from(0.0), "nothing left");
	for (id, x) in [("h-4", 8.0), ("h-5", 11.0)] { w.write(building(id, "huette", "Hütte", x, 15.0, (2.0, 2.0), 1)); }
	w.write(building("h-6", "huette", "Hütte", 17.0, 15.0, (2.0, 2.0), 2));
	for (who, line) in [(&a, "siedlung"), (&a, "siedlung gründen Graue Bucht"), (&a, "siedlung rang")] { run(&mut w, who, line); }
	assert!(said.iter().filter(|r| r.as_str() == "ran").count() > 30 && said.iter().filter(|r| r.starts_with("refused")).count() > 20, "{said:?}");
	assert!(w.entries_with(r#""Settlement""#) >= 1 && w.entries_with(r#""Epoch""#) >= 1, "nothing was founded or counted");
}

/// The windmill (mill.ts): grinding with its refusals (no mill, not grain, nothing carried, too many sacks, none left), loads
/// that queue one after the other, a gale that grinds faster, a storm surge that grinds ahead on its island only, fetching
/// from too far, too early, in part and in whole, and the oven's recipes named with backe.
#[test]
fn milling() {
	let mut w = Walk::new("milling", 37, START);
	w.load(false);
	let a = w.player_as(1, "graue-bucht", (5.0, 13.0), true, false);
	let b = w.player_as(2, "graue-bucht", (7.0, 13.0), true, false);
	let g = w.player(3, "graue-bucht", (12.0, 8.0), true);
	let world = w.w.clone();
	let mut n = 0;
	let mut give = |w: &mut Walk, to: &str, proto: &str, k: usize| { for _ in 0..k { n += 1; w.write(thing(&world, &format!("t-{n}"), proto, to)); } };
	give(&mut w, &a, "weizen", 15);
	give(&mut w, &a, "gerste", 2);
	give(&mut w, &a, "knochen", 1);
	give(&mut w, &a, "treibholz", 2);
	give(&mut w, &a, "wasserkanne", 1);
	give(&mut w, &b, "weizen", 3);
	w.compare("setup");
	let at = std::cell::Cell::new(START);
	let mut said = Vec::new();
	let mut step = 0;
	let mut run = |w: &mut Walk, who: &str, line: &str, later: f64| {
		step += 1;
		at.set(at.get() + 11_000.0 + later);
		w.at(at.get());
		let r = w.cmd(who, line, None);
		eprintln!("{who}: {line} -> {r}");
		w.compare(&format!("{step}: {who} {line} -> {r}"));
		said.push(r);
	};
	let building = |id: &str, plan: &str, name: &str, room: &str, x: f64, y: f64| obj! { "type" => "Building", "fields" => obj! { "buildId" => id, "plan" => plan, "name" => name, "room" => room, "x" => x, "y" => y, "w" => 2.0, "h" => 2.0, "owner" => "c-walk9", "ownerName" => "Jemand", "accountId" => "a-walk9", "beaconId" => "feuer-bucht", "points" => 1.0, "by" => obj! {}, "untilWorldMs" => 9e15, "builtAt" => 0.0 } };
	for (who, line) in [(&a, "mahle"), (&a, "mahle weizen"), (&a, "abholen"), (&a, "backe"), (&a, "backe kuchen"), (&a, "backe laib")] { run(&mut w, who, line, 0.0); }
	w.write(building("m-1", "windmuehle", "Windmühle", "graue-bucht", 5.0, 11.0));
	w.write(building("m-2", "windmuehle", "Windmühle", "duenen", 3.0, 3.0));
	w.write(building("m-3", "windmuehle", "Windmühle", "kupferhafen-markt", 3.0, 3.0));
	w.write(obj! { "type" => "MillLoad", "fields" => obj! { "loadId" => "ml-2", "buildId" => "m-2", "room" => "duenen", "x" => 3.0, "y" => 3.0, "w" => 2.0, "h" => 2.0, "charId" => "c-walk9", "name" => "Jemand", "from" => "weizen", "to" => "mehl", "count" => 4.0, "readyWorldMs" => 9e13, "untilWorldMs" => 9e15 } });
	w.write(obj! { "type" => "MillLoad", "fields" => obj! { "loadId" => "ml-3", "buildId" => "m-3", "room" => "kupferhafen-markt", "x" => 3.0, "y" => 3.0, "w" => 2.0, "h" => 2.0, "charId" => "c-walk9", "name" => "Jemand", "from" => "weizen", "to" => "mehl", "count" => 4.0, "readyWorldMs" => 9e13, "untilWorldMs" => 9e15 } });
	for (who, line) in [
		(&g, "mahle"), (&g, "mahle weizen"), (&a, "mahle"), (&a, "mahle treibholz"), (&a, "mahle stein"), (&a, "mahle 3 weizen"), (&a, "mahle"),
		(&b, "mahle 0 weizen"), (&b, "mühle"), (&b, "mahle das weizen"), (&b, "mahle"), (&a, "abholen"),
	] { run(&mut w, who, line, 0.0); }
	w.take(obj! { "type" => "Wind", "fields" => obj! { "island" => "Graue Insel" } });
	w.write(obj! { "type" => "Wind", "fields" => obj! { "island" => "Graue Insel", "level" => 3.0 } });
	for (who, line) in [(&a, "mahle 13 weizen"), (&a, "mahle meine gerste"), (&a, "mahle knochen"), (&a, "mahle weizen"), (&a, "mahle")] { run(&mut w, who, line, 0.0); }
	w.call("stormTurnsMills", Some("graue-bucht"));
	for (who, line) in [(&a, "mahle"), (&b, "mahle")] { run(&mut w, who, line, 0.0); }
	stand(&mut w, 1, "graue-bucht", 9.0, 14.0);
	run(&mut w, &a, "abholen", 0.0);
	stand(&mut w, 1, "graue-bucht", 7.0, 12.0);
	for (who, line) in [(&a, "abholen"), (&a, "abholen"), (&a, "mahle")] { run(&mut w, who, line, 3_600_000.0); }
	w.call("stormTurnsMills", Some("klippenpfad"));
	w.call("stormTurnsMills", None);
	w.call("stormTurnsMills", Some("werft"));
	w.call("stormTurnsMills", Some("graue-bucht"));
	for (who, line) in [(&a, "mahle"), (&b, "abholen"), (&a, "abholen"), (&a, "mahle")] { run(&mut w, who, line, 0.0); }
	for (who, line) in [(&a, "abholen"), (&a, "abholen"), (&a, "inventory"), (&g, "abholen")] { run(&mut w, who, line, 40_000_000.0); }
	give(&mut w, &a, "gerste", 2);
	for (who, line) in [(&a, "mahle 1 gerste"), (&a, "mahle 1 gerste")] { run(&mut w, who, line, 0.0); }
	run(&mut w, &a, "abholen", 2_400_000.0);
	run(&mut w, &a, "mahle", 0.0);
	w.write(building("bh-1", "backhaus", "Backhaus", "graue-bucht", 8.0, 11.0));
	for (who, line) in [(&b, "backe"), (&a, "backe kuchen"), (&a, "backe das brot"), (&a, "inventory")] { run(&mut w, who, line, 0.0); }
	assert!(said.iter().filter(|r| r.as_str() == "ran").count() > 10 && said.iter().filter(|r| r.starts_with("refused")).count() > 10, "{said:?}");
	assert!(w.entries_with("Du holst") >= 1, "nothing was fetched");
}

/// Festivals (festival.ts): opening one with its refusals (no park, a guest, the season, no settlement, not a settler,
/// one open, the rest after one), showing flowers, a harvest and boats, tending the park, and the shows' end in the
/// epoch job: a prize as an estate, a figure winning for the settlement's honour, too few, and one whose settlement is gone.
#[test]
fn festivals() {
	let mut w = Walk::new("festivals", 41, START);
	w.load(false);
	let a = w.player_as(1, "graue-bucht", (5.0, 13.0), true, false);
	let b = w.player_as(2, "graue-bucht", (7.0, 13.0), true, false);
	let g = w.player(3, "graue-bucht", (4.0, 12.0), true);
	let e = w.player_as(4, "graue-bucht", (6.0, 13.0), true, false);
	assert!(w.take(obj! { "type" => "Account", "fields" => obj! { "accountId" => "a-walk4" } }));
	w.write(obj! { "type" => "Account", "fields" => obj! { "accountId" => "a-walk4", "name" => "Wanderer4", "guest" => false, "admin" => false, "settler" => true, "createdAt" => START, "touchedAt" => START } });
	let world = w.w.clone();
	let mut n = 0;
	let mut give = |w: &mut Walk, to: &str, proto: &str, k: usize, variety: Option<Json>| { for _ in 0..k { n += 1; let t = thing(&world, &format!("t-{n}"), proto, to); let t = match &variety { Some(v) => { let mut f = t.get("fields").cloned().unwrap(); walk::j_set(&mut f, "variety", v.clone()); obj! { "type" => "Item", "fields" => f } } None => t }; w.write(t); } };
	give(&mut w, &a, "strandnelke", 1, Some(obj! { "name" => "Abendrot", "color" => "rot" }));
	give(&mut w, &a, "strandnelke", 2, None);
	give(&mut w, &a, "treibholz", 1, None);
	give(&mut w, &b, "duenenrose", 1, Some(obj! { "color" => "gelb" }));
	give(&mut w, &e, "nebelblume", 1, None);
	give(&mut w, &g, "strandnelke", 1, None);
	w.compare("setup");
	let at = std::cell::Cell::new(START);
	let mut said = Vec::new();
	let mut step = 0;
	let mut run = |w: &mut Walk, who: &str, line: &str, later: f64| {
		step += 1;
		at.set(at.get() + 9_000.0 + later);
		w.at(at.get());
		let r = w.cmd(who, line, None);
		eprintln!("{who}: {line} -> {r}");
		w.compare(&format!("{step}: {who} {line} -> {r}"));
		said.push(r);
	};
	let building = |id: &str, plan: &str, name: &str, x: f64, y: f64, owner: usize| obj! { "type" => "Building", "fields" => obj! { "buildId" => id, "plan" => plan, "name" => name, "room" => "graue-bucht", "x" => x, "y" => y, "w" => 2.0, "h" => 2.0, "owner" => format!("c-walk{owner}"), "ownerName" => format!("Wanderer{owner}"), "accountId" => format!("a-walk{owner}"), "beaconId" => "feuer-bucht", "points" => 1.0, "by" => obj! {}, "untilWorldMs" => 9e15, "builtAt" => 0.0 } };
	let settlement = |rest: Option<f64>| { let mut f = obj! { "settlementId" => "s-1", "name" => "Graubucht", "room" => "graue-bucht", "members" => Json::Array(vec![]), "closed" => false }; if let Some(r) = rest { walk::j_set(&mut f, "showRestWorldMs", Json::from(r)); } obj! { "type" => "Settlement", "fields" => f } };
	for (who, line) in [(&a, "fest"), (&a, "fest tanz"), (&g, "fest blumen"), (&a, "fest blumen"), (&a, "pflege"), (&a, "zeige nelke"), (&g, "pflege")] { run(&mut w, who, line, 0.0); }
	w.write(building("p-1", "park", "Park", 5.0, 11.0, 9));
	for (who, line) in [(&a, "fest blumen"), (&a, "fest ernte"), (&a, "fest regatta"), (&a, "fest race")] { run(&mut w, who, line, 0.0); }
	w.write(obj! { "type" => "Setting", "fields" => obj! { "key" => "year.days", "value" => 0.0 } });
	run(&mut w, &a, "fest blumen", 0.0);
	w.write(building("h-1", "huette", "Hütte", 8.0, 15.0, 1));
	w.write(settlement(None));
	for (who, line) in [
		(&b, "fest blumen"), (&a, "fest Blumenschau"), (&a, "fest ernte"), (&a, "fest"), (&a, "zeige"), (&a, "zeige stein"), (&a, "zeige treibholz"),
		(&a, "zeige abendrot"), (&a, "zeige strandnelke"), (&b, "zeige rose"), (&e, "zeige nebelblume"), (&g, "zeige strandnelke"), (&a, "fest"),
		(&a, "pflege"), (&a, "pflege"), (&b, "pflege"), (&e, "pflegen"),
	] { run(&mut w, who, line, 0.0); }
	assert_eq!(w.call("showTick", None), Json::from(0.0));
	run(&mut w, &a, "fest", 200_000_000.0);
	assert_eq!(w.call("showTick", None), Json::from(1.0));
	for (who, line) in [(&a, "fest"), (&a, "fest blumen"), (&a, "nachlass"), (&a, "pflege")] { run(&mut w, who, line, 0.0); }
	// a harvest festival
	assert!(w.take(obj! { "type" => "Settlement", "fields" => obj! { "settlementId" => "s-1" } }));
	w.write(settlement(Some(1.0)));
	give(&mut w, &a, "weizen", 3, None);
	give(&mut w, &a, "samen-ruebe", 1, None);
	give(&mut w, &b, "kartoffel", 1, None);
	for (who, line) in [(&a, "fest harvest"), (&a, "zeige"), (&a, "zeige weizen"), (&a, "zeige weizen"), (&a, "zeige rübensamen"), (&b, "zeige kartoffel"), (&a, "fest"), (&e, "zeige nebelblume")] { run(&mut w, who, line, 0.0); }
	run(&mut w, &a, "fest", 200_000_000.0);
	assert_eq!(w.call("showTick", None), Json::from(1.0));
	// a regatta at the landing stage, with a figure among the crews
	assert!(w.take(obj! { "type" => "Settlement", "fields" => obj! { "settlementId" => "s-1" } }));
	w.write(settlement(None));
	give(&mut w, &a, "segelboot", 1, None);
	give(&mut w, &b, "ruderboot", 1, None);
	give(&mut w, &e, "ruderboot", 1, None);
	run(&mut w, &a, "fest regatta", 0.0);
	w.write(building("st-1", "steg", "Steg", 5.0, 14.0, 9));
	for (who, line) in [(&a, "fest regatta"), (&a, "zeige"), (&a, "zeige segelboot"), (&b, "zeige ruderboot"), (&e, "zeige ruderboot"), (&e, "zeige ruderboot"), (&a, "zeige weizen"), (&a, "fest"), (&a, "inventory")] { run(&mut w, who, line, 0.0); }
	run(&mut w, &a, "fest", 200_000_000.0);
	assert_eq!(w.call("showTick", None), Json::from(1.0));
	// one alone wins nothing; a show whose settlement is gone lapses
	assert!(w.take(obj! { "type" => "Settlement", "fields" => obj! { "settlementId" => "s-1" } }));
	w.write(settlement(None));
	give(&mut w, &a, "strandnelke", 1, None);
	for (who, line) in [(&a, "fest blumen"), (&a, "zeige strandnelke")] { run(&mut w, who, line, 0.0); }
	w.write(obj! { "type" => "Show", "fields" => obj! { "showId" => "sh-x", "room" => "duenen", "settlementId" => "s-gone", "settlementName" => "Fort", "kind" => "blumen", "byName" => "Jemand", "endsWorldMs" => 1.0 } });
	w.write(obj! { "type" => "ShowEntry", "fields" => obj! { "showId" => "sh-x", "accountId" => "a-walk9", "charName" => "Jemand", "name" => "Rose", "score" => 1.0, "at" => 1.0 } });
	run(&mut w, &a, "fest", 200_000_000.0);
	assert_eq!(w.call("showTick", None), Json::from(2.0));
	run(&mut w, &a, "fest", 0.0);
	// a figure wins for the settlement's honour; of equal ones the earlier is ahead
	assert!(w.take(obj! { "type" => "Settlement", "fields" => obj! { "settlementId" => "s-1" } }));
	w.write(settlement(None));
	give(&mut w, &a, "strandnelke", 1, None);
	give(&mut w, &b, "strandnelke", 1, None);
	give(&mut w, &e, "nebelblume", 1, Some(obj! { "name" => "Silberhauch" }));
	for (who, line) in [(&a, "fest blumen"), (&b, "zeige strandnelke"), (&a, "zeige strandnelke"), (&e, "zeige nebelblume"), (&a, "fest")] { run(&mut w, who, line, 0.0); }
	stand(&mut w, 2, "graue-bucht", 12.0, 8.0);
	run(&mut w, &b, "zeige strandnelke", 0.0);
	run(&mut w, &a, "fest", 200_000_000.0);
	assert_eq!(w.call("showTick", None), Json::from(1.0));
	assert!(said.iter().filter(|r| r.as_str() == "ran").count() > 15 && said.iter().filter(|r| r.starts_with("refused")).count() > 15, "{said:?}");
	assert_eq!(w.entries_with(r#""Estate""#), 2, "the prizes of the flower show and the harvest festival");
}

/// The department store and the counting house (shop.ts): the till filled and emptied by its owner, selling to the store
/// and buying from it at prices led by its stock, a settlement's tax on what is bought, delivery orders posted, delivered
/// in part and whole, cancelled, loans against a pledge, paid back, ended by their time with the house standing and gone,
/// and bills of exchange written and cashed.
#[test]
fn shops() {
	let mut w = Walk::new("shops", 43, START);
	w.load(false);
	let a = w.player_as(1, "graue-bucht", (5.0, 13.0), true, false);
	let b = w.player_as(2, "graue-bucht", (7.0, 13.0), true, false);
	let g = w.player(3, "graue-bucht", (12.0, 8.0), true);
	let world = w.w.clone();
	let mut n = 0;
	let mut give = |w: &mut Walk, to: &str, proto: &str, k: usize| { for _ in 0..k { n += 1; w.write(thing(&world, &format!("t-{n}"), proto, to)); } };
	give(&mut w, &b, "treibholz", 3);
	give(&mut w, &b, "perle", 1);
	give(&mut w, &b, "kerze", 1);
	give(&mut w, &b, "brot", 1);
	w.compare("setup");
	let at = std::cell::Cell::new(START);
	let mut said = Vec::new();
	let mut step = 0;
	let mut run = |w: &mut Walk, who: &str, line: &str, later: f64| {
		step += 1;
		at.set(at.get() + 9_000.0 + later);
		w.at(at.get());
		let r = w.cmd(who, line, None);
		eprintln!("{who}: {line} -> {r}");
		w.compare(&format!("{step}: {who} {line} -> {r}"));
		said.push(r);
	};
	let building = |id: &str, plan: &str, name: &str, x: f64, y: f64, wh: (f64, f64), owner: usize| obj! { "type" => "Building", "fields" => obj! { "buildId" => id, "plan" => plan, "name" => name, "room" => "graue-bucht", "x" => x, "y" => y, "w" => wh.0, "h" => wh.1, "owner" => format!("c-walk{owner}"), "ownerName" => format!("Wanderer{owner}"), "accountId" => format!("a-walk{owner}"), "beaconId" => "feuer-bucht", "points" => 1.0, "by" => obj! {}, "untilWorldMs" => 9e15, "builtAt" => 0.0 } };
	for (who, line) in [(&a, "laden"), (&b, "kredit 5 gegen perle"), (&b, "wechsel"), (&b, "wechsel 5"), (&b, "tilge")] { run(&mut w, who, line, 0.0); }
	w.write(building("k-1", "kaufhaus", "Kaufhaus", 5.0, 11.0, (2.0, 2.0), 1));
	w.write(building("ko-1", "kontor", "Kontor", 8.0, 11.0, (2.0, 2.0), 9));
	for (who, line) in [(&a, "laden"), (&a, "laden einlegen 5"), (&a, "laden einlegen x")] { run(&mut w, who, line, 0.0); }
	give(&mut w, &a, "muenze", 30);
	for (who, line) in [
		(&a, "laden einlegen 10"), (&a, "laden entnehme 3"), (&a, "laden entnehme 50"), (&b, "laden einlegen 2"), (&b, "laden"),
		(&b, "laden verkaufe treibholz"), (&b, "laden verkaufe treibholz"), (&b, "laden verkaufe perle"), (&b, "laden verkaufe gold"), (&b, "laden verkaufe xyzzy"), (&b, "laden verkaufe kerze"), (&a, "laden"),
		(&b, "laden kaufe stein"), (&b, "laden kaufe treibholz"), (&b, "laden kaufe brot"), (&b, "laden verkaufe brot"), (&b, "laden kaufe das brot"),
	] { run(&mut w, who, line, 0.0); }
	// a settlement's tax on what is bought at its store, kept in its warehouse
	w.write(obj! { "type" => "Settlement", "fields" => obj! { "settlementId" => "s-1", "room" => "graue-bucht", "name" => "Graubucht", "closed" => false, "members" => Json::Array(vec![]), "tax" => 1.0 } });
	run(&mut w, &b, "laden kaufe treibholz", 0.0);
	w.write(building("l-1", "lagerhaus", "Lagerhaus", 19.0, 12.0, (3.0, 2.0), 9));
	give(&mut w, &b, "muenze", 12);
	for (who, line) in [(&b, "laden kaufe treibholz"), (&b, "laden verkaufe treibholz"), (&b, "laden kaufe treibholz"), (&a, "laden")] { run(&mut w, who, line, 0.0); }
	// delivery orders
	give(&mut w, &b, "fisch", 5);
	for (who, line) in [
		(&b, "laden bestelle 5 fisch für 2"), (&a, "laden bestelle fisch"), (&a, "laden bestelle 5 kerze für 1"), (&a, "laden bestelle 0 fisch für 1"), (&a, "laden bestelle 21 fisch für 1"),
		(&a, "laden bestelle 3 fisch für 0"), (&a, "laden bestelle 9 fisch für 9"), (&a, "laden einlegen 15"), (&a, "laden bestelle 3 Fisch für 2"), (&a, "laden bestelle 2 fische für 1"),
		(&a, "laden bestelle 1 tang fuer 1"), (&a, "laden bestelle 1 Muschel for 1"), (&a, "laden bestelle 1 ei für 1"), (&a, "laden"), (&a, "laden entnehme 20"), (&a, "laden entnehme 2"),
		(&a, "laden liefere fisch"), (&b, "laden liefere stein"), (&b, "laden liefere kerze"), (&b, "laden liefere 2 fisch"), (&b, "laden"), (&b, "laden liefere alle fisch"), (&b, "laden liefere fisch"),
		(&a, "laden storniere tang"), (&a, "laden storniere gold"), (&a, "laden storniere"), (&b, "laden storniere muschel"), (&a, "laden storniere Muschel"), (&a, "laden tanz"), (&a, "laden einlegen -2"),
	] { run(&mut w, who, line, 0.0); }
	// loans
	for (who, line) in [(&g, "kredit"), (&b, "kredit"), (&b, "kredit x"), (&a, "kredit 2 gegen muenze"), (&b, "kredit 50 gegen perle"), (&b, "kredit 2 gegen kerze"), (&b, "kredit 2 gegen gold"), (&b, "kredit 2 gegen xyzzy"), (&b, "kredit 0 gegen perle"), (&b, "kredit 5 gegen perle")] { run(&mut w, who, line, 0.0); }
	give(&mut w, "ko-1", "muenze", 20);
	give(&mut w, &b, "perle", 1);
	for (who, line) in [(&b, "kredit 5 gegen die perle"), (&b, "kredit"), (&b, "kredit 3 gegen perle"), (&b, "inventory")] { run(&mut w, who, line, 0.0); }
	stand(&mut w, 2, "graue-bucht", 12.0, 9.0);
	run(&mut w, &b, "tilge", 0.0);
	stand(&mut w, 2, "graue-bucht", 7.0, 13.0);
	for (who, line) in [(&b, "tilge"), (&b, "tilge"), (&b, "kredit 4 gegen perle"), (&a, "tilge")] { run(&mut w, who, line, 0.0); }
	w.write(obj! { "type" => "Loan", "fields" => obj! { "loanId" => "loan-a", "buildId" => "ko-1", "room" => "graue-bucht", "accountId" => "a-walk1", "charId" => a.as_str(), "charName" => "Wanderer1", "owed" => 999.0, "untilWorldMs" => 9e15 } });
	stand(&mut w, 1, "graue-bucht", 10.0, 13.0);
	run(&mut w, &a, "tilge", 0.0);
	assert!(w.take(obj! { "type" => "Loan", "fields" => obj! { "loanId" => "loan-a" } }));
	stand(&mut w, 1, "graue-bucht", 5.0, 13.0);
	// a loan whose house is gone is paid back with nothing; one that ran out: the pledge to the house, or back
	w.write(obj! { "type" => "Loan", "fields" => obj! { "loanId" => "loan-x", "buildId" => "gone", "room" => "graue-bucht", "accountId" => "a-walk1", "charId" => a.as_str(), "charName" => "Wanderer1", "owed" => 3.0, "untilWorldMs" => 9e15 } });
	give(&mut w, "loan-x", "muschel", 1);
	run(&mut w, &a, "tilge", 0.0);
	w.write(obj! { "type" => "Loan", "fields" => obj! { "loanId" => "loan-y", "buildId" => "gone", "room" => "graue-bucht", "accountId" => "a-walk9", "charId" => a.as_str(), "charName" => "Wanderer1", "owed" => 3.0, "untilWorldMs" => 1.0 } });
	give(&mut w, "loan-y", "tang", 2);
	assert_eq!(w.call("loanTick", None), Json::from(1.0));
	run(&mut w, &b, "kredit", 700_000_000.0);
	assert_eq!(w.call("loanTick", None), Json::from(1.0));
	assert_eq!(w.call("loanTick", None), Json::from(0.0));
	for (who, line) in [(&b, "kredit"), (&b, "inventory"), (&a, "inventory")] { run(&mut w, who, line, 0.0); }
	// bills of exchange
	give(&mut w, &b, "muenze", 10);
	for (who, line) in [
		(&g, "wechsel 5"), (&b, "wechsel"), (&b, "wechsel einlösen"), (&b, "wechsel 500"), (&b, "wechsel x"), (&b, "wechsel 30"), (&b, "wechsel 4"), (&b, "wechsel 3 münzen"), (&b, "wechsel"),
		(&b, "inventory"), (&b, "wechsel einlösen"), (&b, "wechsel"), (&b, "wechsel 2"), (&b, "wechsel cash"),
	] { run(&mut w, who, line, 0.0); }
	stand(&mut w, 3, "graue-bucht", 10.0, 11.0);
	for (who, line) in [(&g, "wechsel 2"), (&g, "wechsel einlösen"), (&g, "laden"), (&g, "kredit 1 gegen x")] { run(&mut w, who, line, 0.0); }
	assert!(said.iter().filter(|r| r.as_str() == "ran").count() > 25 && said.iter().filter(|r| r.starts_with("refused")).count() > 30, "{said:?}");
}

/// The winter store and the trade ship (depot.ts, docs/handel-plan-2026-12-29.en.md): selling by count and all, the price that
/// falls with a week's pieces, halves carried over, the cap of one sale, what is not bought, buying, prices, guests, no
/// market here; the ship away, here, seeking, gone the next day, its arrival told once; a new week counts anew.
#[test]
fn winter_store_and_trade_ship() {
	let mut w = Walk::new("depot", 47, START); // a Sunday
	w.load(false);
	let a = w.player_as(1, "graue-bucht", (5.0, 13.0), true, false);
	let g = w.player(3, "graue-bucht", (4.0, 12.0), true);
	let d = w.player_as(4, "anleger", (16.0, 4.0), true, false);
	let world = w.w.clone();
	let mut n = 0;
	let mut give = |w: &mut Walk, to: &str, proto: &str, k: usize| { for _ in 0..k { n += 1; w.write(thing(&world, &format!("t-{n}"), proto, to)); } };
	for (proto, k) in [("muschel", 260), ("tang", 5), ("kuchen", 60), ("schaf", 2), ("muenze", 3), ("wasserkanne", 1), ("spaten", 1)] { give(&mut w, &a, proto, k); }
	give(&mut w, &g, "muschel", 4);
	give(&mut w, &d, "muschel", 4);
	let mut worn = thing(&world, "t-worn", "muschelmesser", &a);
	if let Json::Object(o) = &mut worn { let mut f = o.get("fields").unwrap().clone(); mmo_engine::j::set(&mut f, "wear", 1.0); o.insert("fields", f); }
	w.write(worn);
	w.compare("setup");
	const DAY: f64 = 86_400_000.0;
	let mut said = Vec::new();
	for (day, lines) in [
		(0.0, vec![(&a, "winterlager"), (&a, "winterlager verkaufe tang"), (&a, "winterlager verkaufe 3 tang"), (&a, "winterlager verkaufe tang"), (&a, "winterlager verkaufe alle muscheln"), (&a, "winterlager verkaufe 0 kuchen"), (&a, "winterlager verkaufe 70 kuchen"),
			(&a, "winterlager verkaufe alle kuchen"), (&a, "winterlager verkaufe ein schaf"), (&a, "winterlager verkaufe münze"), (&a, "winterlager verkaufe wasserkanne"), (&a, "winterlager verkaufe muschelmesser"), (&a, "winterlager verkaufe spaten"),
			(&a, "winterlager verkaufe xyzzy"), (&a, "winterlager verkaufe"), (&a, "winterlager preis schaf"), (&a, "winterlager preis scheit"), (&a, "winterlager preis xyzzy"), (&a, "winterlager kaufe 3 brot"), (&a, "winterlager kaufe schaf"), (&a, "winterlager kaufe 51 brot"),
			(&a, "winterlager kaufe 5 segelboot"), (&a, "markt biete 100 muscheln für 150"), (&a, "markt biete 101 muscheln für 150"), (&a, "markt suche 101 muscheln für 1"), (&a, "markt biete schaf für 150"), (&a, "markt biete 7 kuchen für 300"), (&a, "markt"), (&a, "markt zurück 1"), (&a, "winterlager tanze"), (&g, "winterlager"), (&g, "winterlager verkaufe muschel"), (&g, "winterlager kaufe brot"), (&d, "winterlager"), (&d, "handelsschiff"), (&d, "handelsschiff verkaufe muschel"),
			(&a, "handelsschiff"), (&a, "handelsschiff verkaufe muschel"), (&a, "inventory")]),
		(1.0, vec![(&a, "handelsschiff"), (&a, "handelsschiff verkaufe 10 kuchen"), (&a, "handelsschiff verkaufe schaf"), (&a, "handelsschiff tanze"), (&a, "winterlager"), (&g, "handelsschiff"), (&a, "inventory")]),
		(2.0, vec![(&a, "handelsschiff verkaufe kuchen"), (&a, "handelsschiff")]),
		(8.0, vec![(&a, "handelsschiff"), (&a, "handelsschiff verkaufe alle kuchen"), (&a, "winterlager")]),
	] {
		w.at(START + day * DAY);
		if day == 8.0 { give(&mut w, &a, "muschel", 100); }
		w.tick("market");
		w.compare(&format!("day {day}: the market's job"));
		w.tick("market");
		w.compare(&format!("day {day}: told once"));
		for (i, (who, line)) in lines.into_iter().enumerate() {
			w.at(START + day * DAY + (i as f64 + 1.0) * 9_000.0);
			let r = w.cmd(who, line, None);
			eprintln!("{who}: {line} -> {r}");
			w.compare(&format!("day {day}: {line} -> {r}"));
			said.push(r);
		}
	}
	assert!(said.iter().filter(|r| r.as_str() == "ran").count() > 20 && said.iter().filter(|r| r.starts_with("refused")).count() > 10, "{said:?}");
}

/// Nothing in a doorway: a cart left there is pushed aside by the job, one cannot be put down there; a jetty of the world's own is rowed from.
#[test]
fn doorways_and_landings() {
	let mut w = Walk::new("doorways", 76, START);
	w.load(false);
	let a = w.player_as(1, "fischerdorf", (4.0, 8.0), true, false);
	let world = w.w.clone();
	for (n, proto) in ["karren", "ruderboot", "netz", "tang"].iter().enumerate() { w.write(thing(&world, &format!("t-{n}"), proto, &a)); }
	w.write(obj! { "type" => "Flame", "fields" => obj! { "beaconId" => "feuer-dorf", "until" => 9e15, "litAt" => 0.0 } });
	for (id, room, x, y, due) in [("c-1", "graue-bucht", 0.0, 8.0, 9e15), ("c-2", "graue-bucht", 1.0, 8.0, 9e15), ("c-3", "graue-bucht", 12.0, 10.0, 9e15)] { w.write(obj! { "type" => "Cart", "fields" => obj! { "cartId" => id, "accountId" => "a-walk9", "charId" => "c-walk9", "ownerName" => "Jemand", "room" => room, "x" => x, "y" => y, "path" => Json::Array(vec![]), "dueWorldMs" => due } }); }
	w.compare("setup");
	for (i, line) in ["tick garden", "tick garden", "karren stelle", "wirf netz", "luke lade tang", "rudere", "rudere klippenkopf", "look", "rudere hier", "rudere fischerdorf", "move 9 11", "karren stelle"].iter().enumerate() {
		w.at(START + (i + 1) as f64 * 61_000.0);
		let r = if let Some(job) = line.strip_prefix("tick ") { w.tick(job); "tick".to_owned() } else { w.cmd(&a, line, None) };
		eprintln!("{line} -> {r}");
		w.compare(&format!("{line} -> {r}"));
	}
	assert!(!w.entries_with(r#""cartId":"c-1""#).eq(&0), "the cart is there");
}

/// Whatever stands somewhere keeps a side one can walk to (build.ts refusal): a barrel, a tree and a bed on the last one are refused
/// with the name of what would be closed off; beside it they are not.
#[test]
fn last_access() {
	let mut w = Walk::new("last_access", 74, START);
	w.load(false);
	let a = w.player_as(1, "graue-bucht", (5.0, 14.0), true, false);
	let world = w.w.clone();
	for (n, proto) in ["treibholz", "treibholz", "treibholz", "tangseil", "treibholz", "treibholz", "treibholz", "tangseil", "spaten", "samen-birke"].iter().enumerate() { w.write(thing(&world, &format!("t-{n}"), proto, &a)); }
	w.write(obj! { "type" => "Flame", "fields" => obj! { "beaconId" => "feuer-bucht", "until" => 9e15, "litAt" => 0.0 } });
	w.write(obj! { "type" => "Building", "fields" => obj! { "buildId" => "g-1", "plan" => "salzgarten", "name" => "Salzgarten", "room" => "graue-bucht", "x" => 5.0, "y" => 12.0, "w" => 1.0, "h" => 1.0, "owner" => "c-walk9", "ownerName" => "Mira", "accountId" => "a-walk9", "beaconId" => "feuer-bucht", "points" => 1.0, "by" => obj! {}, "untilWorldMs" => 9e15, "builtAt" => 0.0 } });
	w.write(print("graue-bucht", "g-1", 5.0, 12.0, 1.0, 1.0));
	for (id, x, y) in [("s-1", 4.0, 12.0), ("s-2", 6.0, 12.0), ("s-3", 5.0, 11.0)] { w.write(print("graue-bucht", id, x, y, 1.0, 1.0)); }
	w.compare("setup");
	let mut said = Vec::new();
	for (i, line) in ["bau regentonne 5 13", "pflanze birkensamen 5 13", "bau regentonne 4 13", "bau"].iter().enumerate() {
		w.at(START + (i + 1) as f64 * 13_000.0);
		let r = w.cmd(&a, line, None);
		eprintln!("{line} -> {r}");
		w.compare(&format!("{line} -> {r}"));
		said.push(r);
	}
	assert!(said[0].contains("Damit wäre der letzte Zugang versperrt: Salzgarten von Mira.") && said[1].contains("Salzgarten von Mira"), "{said:?}");
	assert_eq!(said[2], "ran");
}

/// The fish pond (animals.ts `ponds`): carp put in, fed, angled for, young ones born, taken out; the wrong kind, the wrong feed, slaughter.
#[test]
fn fish_pond() {
	let mut w = Walk::new("fish_pond", 75, START);
	w.load(false);
	let a = w.player_as(1, "graue-bucht", (5.0, 14.0), true, false);
	let b = w.player_as(2, "graue-bucht", (5.0, 11.0), true, false);
	let world = w.w.clone();
	let mut n = 0;
	for (proto, k) in [("setzkarpfen", 7), ("setzforelle", 1), ("weizen", 9), ("muschel", 1), ("muschelmesser", 1), ("huhn", 1)] { for _ in 0..k { n += 1; w.write(thing(&world, &format!("t-{n}"), proto, &a)); } }
	w.write(obj! { "type" => "Building", "fields" => obj! { "buildId" => "f-1", "plan" => "fischteich", "name" => "Fischteich", "room" => "graue-bucht", "x" => 5.0, "y" => 12.0, "w" => 2.0, "h" => 2.0, "owner" => "c-walk1", "ownerName" => "Wanderer1", "accountId" => "a-walk1", "beaconId" => "feuer-bucht", "points" => 1.0, "by" => obj! {}, "untilWorldMs" => 9e15, "builtAt" => 0.0 } });
	w.compare("setup");
	let mut at = START;
	let mut said = Vec::new();
	let day = 86_400_000.0;
	for (who, line, later) in [(&a, "stall", 0.0), (&a, "angle", 0.0), (&a, "ausstallen", 0.0), (&a, "einstallen huhn", 0.0), (&a, "einstallen setzkarpfen", 0.0), (&b, "ausstallen", 0.0), (&b, "angle", 0.0), (&a, "einsetzen setzkarpfen", 0.0), (&a, "einstallen setzforelle", 0.0), (&a, "füttere muschel", 0.0),
		(&a, "stall", 0.0), (&a, "füttere alle weizen", 0.0), (&a, "angle", 0.0), (&a, "schlachte", 0.0), (&a, "stall", 2.0 * day), (&a, "angle", 2.0 * day), (&a, "ausstallen", 0.0), (&a, "einstallen setzkarpfen", 0.0), (&a, "stall", 6.0 * day), (&a, "einstallen setzkarpfen", 0.0), (&a, "einstallen setzkarpfen", 0.0), (&a, "einstallen setzkarpfen", 0.0), (&a, "einstallen setzkarpfen", 0.0), (&a, "einstallen setzkarpfen", 0.0), (&a, "sammle karpfen", 0.0), (&a, "naturbuch karpfen", 0.0)] {
		at += 9_000.0 + later;
		w.at(at);
		let r = w.cmd(who, line, None);
		eprintln!("{who}: {line} -> {r}");
		w.compare(&format!("{line} -> {r}"));
		said.push(r);
	}
	assert!(said.iter().any(|r| r.contains("Der Teich ist voll (6)")) && said.iter().any(|r| r.contains("eine Art je Teich")), "{said:?}");
}

/// The wild things (meadow.ts "wild", `visit`, `pick`): they come by day and night, a mushroom is picked, poisonous ones are left, who
/// only passes goes again; and one's own pond becomes a fish pond (animals.ts fischteich).
#[test]
fn wild_things() {
	let mut w = Walk::new("wild_things", 77, START);
	w.load(false);
	let a = w.player_as(1, "koehlerwald", (12.0, 8.0), true, false);
	let world = w.w.clone();
	for (n, proto) in ["stein", "stein", "stein", "setzforelle", "setzkarpfen"].iter().enumerate() { w.write(thing(&world, &format!("t-{n}"), proto, &a)); }
	let mine = |id: &str, plan: &str, name: &str, x: f64| obj! { "type" => "Building", "fields" => obj! { "buildId" => id, "plan" => plan, "name" => name, "room" => "koehlerwald", "x" => x, "y" => 9.0, "w" => 2.0, "h" => 2.0, "owner" => "c-walk1", "ownerName" => "Wanderer1", "accountId" => "a-walk1", "beaconId" => "feuer-rauch", "points" => 1.0, "by" => obj! {}, "untilWorldMs" => 9e15, "builtAt" => 0.0 } };
	w.write(mine("p-1", "teich", "Teich", 12.0));
	for (key, name) in [("steinpilz", "Steinpilz"), ("fliegenpilz", "Fliegenpilz")] { w.write(obj! { "type" => "Meadow", "fields" => obj! { "meadowId" => format!("m-{key}"), "kind" => key, "name" => name, "room" => "koehlerwald", "x" => 11.0, "y" => 7.0, "at" => 0.0, "untilWorldMs" => 9e15 } }); }
	w.compare("setup");
	let mut at = START;
	let mut said = Vec::new();
	let mut run = |w: &mut Walk, line: &str, later: f64| {
		at += 61_000.0 + later;
		w.at(at);
		let r = if let Some(job) = line.strip_prefix("tick ") { w.tick(job); "tick".to_owned() } else { w.cmd(&a, line, None) };
		if r != "tick" { eprintln!("{line} -> {r}"); }
		w.compare(&format!("{line} -> {r}"));
		said.push(r);
	};
	for line in ["wiese", "pilz fliegenpilz", "pilz amsel", "pilz dings", "beobachte fliegenpilz", "pilz steinpilz", "pilz steinpilz", "beobachte hirsch", "einstallen setzforelle", "fischteich", "einstallen setzforelle", "fischteich", "stall"] { run(&mut w, line, 0.0); }
	// a day and a half in steps of half an hour: whoever comes, stays and goes, the glow-worms with the dark
	for _ in 0..72 { run(&mut w, "tick wild", 1_740_000.0); }
	for line in ["wiese", "pilz", "naturbuch pilze", "naturbuch steinpilz"] { run(&mut w, line, 0.0); }
	assert!(said.iter().any(|r| r.contains("Giftig")) && said.iter().any(|r| r.contains("wohnen Frösche")), "{said:?}");
}

/// The observatory (stars.ts) and the goal beside the first (goal.ts `more`).
#[test]
fn observatory() {
	let mut w = Walk::new("observatory", 61, START);
	w.load(false);
	let a = w.player_as(1, "sternenkap", (12.0, 11.0), true, false);
	let b = w.player_as(2, "leuchtklippe", (12.0, 2.0), true, false);
	let world = w.w.clone();
	let mut n = 0;
	for (p, k) in [("stein", 4), ("bohle", 3), ("glas", 1), ("treibholz", 2)] { for _ in 0..k { n += 1; w.write(thing(&world, &format!("t-{n}"), p, &a)); } }
	w.compare("setup");
	let at = std::cell::Cell::new(START);
	let mut said = Vec::new();
	let mut run = |w: &mut Walk, who: &str, line: &str, later: f64| {
		at.set(at.get() + 7_000.0 + later);
		w.at(at.get());
		let r = if let Some(job) = line.strip_prefix("tick ") { w.tick(job); "tick".to_owned() } else { w.cmd(who, line, None) };
		eprintln!("{line} -> {r}");
		w.compare(&format!("{line} -> {r}"));
		said.push(r);
	};
	for line in ["ziel", "ziel gib 2 stein", "ziel gib bohle", "ziel gib glas", "ziel gib treibholz", "ziel gib ei", "ziel"] { run(&mut w, &a, line, 0.0); }
	run(&mut w, &b, "sterneninsel", 0.0);
	for (who, part, gave) in [("x", "kiesstrand", obj! { "bohle" => 40.0 }), ("y", "sternwarte", obj! { "stein" => 79.0, "ziegel" => 40.0, "glas" => 20.0, "bohle" => 30.0 })] { w.write(obj! { "type" => "GoalGift", "fields" => obj! { "part" => part, "accountId" => who, "name" => who, "gave" => gave, "worth" => 1.0, "day" => 1.0, "today" => 0.0 } }); }
	for line in ["ziel gib bohle", "tick orders", "ziel", "ziel gib stein"] { run(&mut w, &a, line, 0.0); }
	run(&mut w, &b, "sterne", 0.0);
	run(&mut w, &b, "sterneninsel", 0.0);
	for _ in 0..16 { for line in ["sterne", "sterne orion", "sterne grosser wagen", "sterne Schwan sydney", "sterne Kreuz des Südens", "sterne kreuz des südens von Sydney aus", "sterne New York", "sterne saturn Lima", "sterne dings"] { run(&mut w, &a, line, 0.0); } run(&mut w, &a, "sternbild leo", 5.0 * 86_400_000.0 + 3.0 * 3_600_000.0); }
	assert!(said.iter().any(|r| r.contains("nie hoch genug über den Horizont")) && said.iter().any(|r| r.contains("Solange es hell")), "{said:?}");
}

/// The vegetable garden and the cottage garden (garden.ts `plots`): laid out once each, planted, harvested with good neighbours and many sorts.
#[test]
fn two_gardens() {
	let mut w = Walk::new("two_gardens", 29, START);
	w.load(false);
	let a = w.player_as(1, "graue-bucht", (5.0, 13.0), true, false);
	let world = w.w.clone();
	let mut n = 0;
	let mut give = |w: &mut Walk, proto: &str, k: usize| { for _ in 0..k { n += 1; w.write(thing(&world, &format!("t-{n}"), proto, "c-walk1")); } };
	for (p, k) in [("spaten", 1), ("samen-moehre", 3), ("steckzwiebel", 2), ("samen-margerite", 3), ("samen-lavendel", 1), ("samen-pfingstrose", 1), ("samen-tomate", 2), ("samen-schnittlauch", 2), ("samen-nebelblume", 1), ("wasserkanne", 9)] { give(&mut w, p, k); }
	w.write(obj! { "type" => "Flame", "fields" => obj! { "beaconId" => "feuer-bucht", "until" => 9e15, "litAt" => 0.0 } });
	w.compare("setup");
	let at = std::cell::Cell::new(START);
	let mut said = Vec::new();
	let mut run = |w: &mut Walk, line: &str, later: f64| {
		at.set(at.get() + 7_000.0 + later);
		w.at(at.get());
		let r = if let Some(job) = line.strip_prefix("tick ") { w.tick(job); "tick".to_owned() } else { w.cmd(&a, line, None) };
		if r != "tick" { eprintln!("{line} -> {r}"); }
		w.compare(&format!("{line} -> {r}"));
		said.push(r);
	};
	for line in ["umgraben gemüsegarten", "umgraben vegetable", "umgraben bauerngarten"] { run(&mut w, line, 0.0); }
	give(&mut w, "treibholz", 9);
	for line in ["pflanze 3 möhrensamen", "pflanze steckzwiebeln", "pflanze margerite", "pflanze tomate", "beet", "gieße", "umgraben cottage", "umgraben bauern", "beet"] { run(&mut w, line, 0.0); }
	for i in 0..6 { run(&mut w, "tick garden", 9.0 * 3_600_000.0); if i % 2 == 1 { run(&mut w, "gieße", 0.0); } }
	for line in ["beet", "ernte", "jäte", "beet aufgeben ja", "pflanze lavendel", "pflanze 2 margerite", "pflanze pfingstrose", "pflanze schnittlauch", "pflanze tomate", "pflanze nebelblume", "pflanze zwiebel", "zäune", "beet"] { run(&mut w, line, 0.0); }
	for i in 0..6 { run(&mut w, "tick garden", 9.0 * 3_600_000.0); if i % 2 == 1 { run(&mut w, "gieße", 0.0); } }
	for line in ["ernte", "beet", "beet aufgeben ja", "beet"] { run(&mut w, line, 0.0); }
	assert!(w.entries_with("Gute Nachbarn") + w.entries_with("So bunt") >= 1, "{said:?}");
}

/// Green manure and the other new crops (field.ts `green`, `hardy`), through a winter, and the early bloomers of a bed (garden.ts `spring`).
#[test]
fn green_manure() {
	let mut w = Walk::new("green_manure", 83, START);
	w.load(false);
	let a = w.player_as(1, "graue-bucht", (5.0, 13.0), true, false);
	let world = w.w.clone();
	let mut n = 0;
	let mut give = |w: &mut Walk, proto: &str, k: usize| { for _ in 0..k { n += 1; w.write(thing(&world, &format!("t-{n}"), proto, "c-walk1")); } };
	for (p, k) in [("samen-inkarnatklee", 4), ("mais", 4), ("samen-phacelia", 4), ("zwiebel-tulpe", 1), ("samen-strandnelke", 1)] { give(&mut w, p, k); }
	let field = |id: &str, crop: &str, x: f64, due: f64| obj! { "type" => "Field", "fields" => obj! { "fieldId" => id, "room" => "graue-bucht", "x" => x, "y" => 14.0, "w" => 4.0, "h" => 4.0, "owner" => "c-walk1", "ownerName" => "Wanderer1", "accountId" => "a-walk1", "beaconId" => "feuer-bucht", "points" => 2.0,
		"stage" => if crop.is_empty() { "brach" } else { "waechst" }, "crop" => if crop.is_empty() { Json::Null } else { Json::from(crop) }, "seeds" => 0.0, "seedNeed" => 0.0, "work" => 0.0, "workNeed" => 0.0, "yields" => Json::Array(vec![]), "soil" => 1.0, "by" => obj! {}, "human" => 0.0, "other" => 0.0,
		"lastGroup" => Json::Null, "tired" => 0.0, "lastHarvestWorldMs" => 0.0, "dueWorldMs" => due, "untilWorldMs" => 9e15, "at" => 0.0 } };
	w.write(field("f-1", "", 3.0, 9e15));
	let bed = |id: &str, x: f64| obj! { "type" => "Bed", "fields" => obj! { "bedId" => id, "room" => "anleger", "x" => x, "y" => 8.0, "w" => 2.0, "h" => 2.0, "owner" => "c-walk1", "ownerName" => "Wanderer1", "accountId" => "a-walk1", "beaconId" => "x", "points" => 1.0, "sponsors" => Json::Array(vec![]),
		"plants" => Json::Array(["tulpe", "strandnelke", "baerlauch"].iter().enumerate().map(|(i, s)| obj! { "x" => x + i as f64 % 2.0, "y" => 8.0, "sort" => *s, "stage" => 0.0, "dueWorldMs" => 1.0 }).collect()), "wateredWorldMs" => 0.0, "weedy" => false, "dueWorldMs" => 1.0, "untilWorldMs" => 9e15, "at" => 0.0 } };
	w.write(bed("b-1", 4.0));
	w.write(field("f-2", "raps", 12.0, 1.0));
	w.write(field("f-3", "winterwicke", 18.0, 1.0));
	w.compare("setup");
	let at = std::cell::Cell::new(START);
	let mut said = Vec::new();
	let mut run = |w: &mut Walk, line: &str, later: f64| {
		at.set(at.get() + 7_000.0 + later);
		w.at(at.get());
		let r = if let Some(job) = line.strip_prefix("tick ") { w.tick(job); "tick".to_owned() } else { w.cmd(&a, line, None) };
		if r != "tick" { eprintln!("{line} -> {r}"); }
		w.compare(&format!("{line} -> {r}"));
		said.push(r);
	};
	for line in ["bestelle", "bestelle inkarnatklee", "flur"] { run(&mut w, line, 0.0); }
	for line in ["bestelle", "tick garden", "flur", "ernte"] { run(&mut w, line, 3_600_000.0); }
	// two days at a time through a whole year: what grows in winter, what stands still, what waits for the spring
	for i in 0..30 { run(&mut w, "tick garden", 2.0 * 86_400_000.0); if i == 2 { for line in ["flur", "ernte flur", "ernte flur", "ernte flur", "flur", "bestelle mais", "bestelle", "flur"] { run(&mut w, line, 3_600_000.0); } } }
	assert!(said.iter().filter(|r| *r == "ran").count() >= 9, "{said:?}");
}

/// The treasures of the islands (treasure.ts): a place once a day, three places a day over two regions, and the search that is sure to find.
#[test]
fn island_treasures() {
	let mut w = Walk::regions("island_treasures", 17, START, &["west", "nord"]);
	for r in ["nord", "west"] { w.region(r); w.load(false); }
	let a = w.player_as(1, "salzwiesen", (12.0, 8.0), true, false);
	let b = w.player_as(2, "salzwiesen", (13.0, 8.0), true, false);
	let g = w.player_as(3, "salzwiesen", (14.0, 8.0), true, true);
	let c = w.player_as(4, "duenen", (12.0, 8.0), true, false);
	w.compare_all("setup");
	let mut at = START;
	let mut said = Vec::new();
	let mut run = |w: &mut Walk, region: &str, who: &str, line: &str, later: f64| {
		at += 7_000.0 + later;
		w.at(at);
		w.region(region);
		let r = w.cmd(who, line, None);
		eprintln!("{region} {who}: {line} -> {r}");
		w.compare_all(&format!("{region} {who}: {line} -> {r}"));
		said.push(r);
	};
	for who in [&a, &a, &g, &c] { run(&mut w, "west", who, "suche", 0.0); }
	// two places of today in the other region: nothing is left here
	w.region("nord");
	w.write(obj! { "type" => "TreasureHunt", "fields" => obj! { "accountId" => "a-walk2", "day" => mmo_engine::tradeship::day_of(START).day, "rooms" => Json::Array(vec![Json::from("a"), Json::from("b"), Json::from("c")]), "tries" => obj! {} } });
	run(&mut w, "west", &b, "suche", 0.0);
	for n in 0..28 { run(&mut w, "west", &a, "search", 86_400_000.0); if n % 9 == 0 { run(&mut w, "west", &b, "suche", 0.0); } }
	// all trees found before their chapter came by itself: its gift comes once, when the book is opened
	w.take(obj! { "type" => "NatureBook", "fields" => obj! { "charId" => b.as_str() } });
	w.write(obj! { "type" => "NatureBook", "fields" => obj! { "charId" => b.as_str(), "accountId" => "a-walk2", "pages" => phi_json::strings(&["birke", "kopfweide", "apfelbaum", "birnbaum", "eiche", "kohl", "salzblume"].map(str::to_owned)) } });
	w.write(thing(&w.w.clone(), "ei-1", "ei", &b)); w.write(thing(&w.w.clone(), "sb-1", "salzblume", &b));
	for line in ["naturbuch aufschlagen", "naturbuch aufschlagen", "naturbuch", "naturbuch hopfen", "naturbuch luchs"] { run(&mut w, "west", &b, line, 0.0); }
	assert_eq!(w.entries_with("\"gifts\""), 1);
	run(&mut w, "west", &a, "naturbuch salzblume", 0.0);
	assert!(said.iter().any(|r| r.contains("heute schon gesucht")) && said.iter().any(|r| r.contains("an 3 Orten")) && said.iter().any(|r| r.contains("Gäste")), "{said:?}");
	assert!(w.entries_with("salzblume") > 0, "28 days and no salt flower");
}

/// The farm animals of 2027 (world.ts animals): llama, horse, donkey, turkey and rabbit kept, fed, bred, and slaughtered where one may; a donkey led
/// along carries; dung on a bed and a field; a poncho woven, dyed and worn.
#[test]
fn llamas_and_friends() {
	let mut w = Walk::regions("llamas_and_friends", 93, START, &["west"]);
	w.region("west");
	w.load(false);
	let world = w.w.clone();
	let a = w.player_as(1, "graue-bucht", (8.0, 11.0), true, false);
	let mut n = 0;
	for (proto, k) in [("lama", 2), ("pferd", 2), ("esel", 2), ("truthahn", 3), ("kaninchen", 3), ("moehre", 20), ("mais", 12), ("mist", 4), ("lamawolle", 6), ("farbe-blau", 1), ("spindel", 1), ("schlachtmesser", 1), ("treibholz", 2), ("truthahnfleisch", 2), ("superduenger", 0), ("knochenmehl", 1)] { for _ in 0..k { n += 1; w.write(thing(&world, &format!("z-{n}"), proto, &a)); } }
	let house = |id: &str, plan: &str, name: &str, x: f64, y: f64| obj! { "type" => "Building", "fields" => obj! { "buildId" => id, "plan" => plan, "name" => name, "room" => "graue-bucht", "x" => x, "y" => y, "w" => 2.0, "h" => 1.0, "owner" => "c-walk1", "ownerName" => "Wanderer1", "accountId" => "a-walk1", "beaconId" => "feuer-bucht", "builtAt" => 0.0, "condition" => 100.0, "conditionAt" => START, "slots" => 20.0 } };
	w.write(house("p-1", "gehege", "Gehege", 8.0, 12.0));
	w.write(house("wb-1", "webstuhl", "Webstuhl", 9.0, 10.0));
	w.write(house("hu-1", "huette", "Hütte", 6.0, 10.0));
	w.compare_all("setup");
	let mut at = START;
	let mut said = Vec::new();
	let day = 86_400_000.0;
	let mut run = |w: &mut Walk, line: &str, later: f64| {
		at += 7_000.0 + later;
		w.at(at);
		let r = w.cmd(&a, line, None);
		eprintln!("{line} -> {r}");
		w.compare_all(&format!("{line} -> {r}"));
		said.push(r);
	};
	for (kind, feed) in [("lama", "möhre"), ("pferd", "möhre"), ("esel", "möhre"), ("truthahn", "mais"), ("kaninchen", "möhre")] {
		for line in [format!("einstallen {kind}"), format!("einstallen {kind}"), "stall".into(), "füttere mais".into(), format!("füttere alle {feed}"), "wache".into()] { run(&mut w, &line, 0.0); }
		for line in ["stall", "einsammeln", "stall"] { run(&mut w, line, 2.5 * day); }
		if kind == "truthahn" || kind == "kaninchen" { run(&mut w, &format!("einstallen {kind}"), 0.0); }
		for line in [format!("schlachte {kind}"), "schlachte".into()] { run(&mut w, &line, 0.0); }
		for _ in 0..5 { run(&mut w, "ausstallen", 0.0); }
	}
	for line in ["craft poncho", "craft lamapullover", "craft truthahnbraten", "färbe poncho blau", "trage blauer poncho", "trage lamapullover", "ausziehen", "iss truthahnbraten", "inventory", "dünge beet", "dünge", "naturbuch lama"] { run(&mut w, line, 0.0); }
	for t in ["schlachtet im Stall einen Truthahn", "Blauer Poncho", "Lamas werden nicht geschlachtet", "Lamawolle"] { assert!(w.entries_with(t) > 0 || said.iter().any(|r| r.contains(t)), "{t}: {said:?}"); }
}

/// An island in balance (balance.ts): what it lacks is told and worth a point more, a scarecrow and a barrel count only where they serve, what stood
/// counts as ever, the islanders' too.
#[test]
fn island_balance() {
	let mut w = Walk::regions("island_balance", 94, START, &["west"]);
	w.region("west");
	w.load(false);
	let world = w.w.clone();
	let a = w.player_as(1, "graue-bucht", (15.0, 12.0), true, false);
	w.write(obj! { "type" => "Flame", "fields" => obj! { "beaconId" => "feuer-bucht", "until" => 9e15, "litAt" => 0.0 } });
	let mut n = 0;
	for (proto, k) in [("treibholz", 60), ("tangseil", 20), ("spaten", 1)] { for _ in 0..k { n += 1; w.write(thing(&world, &format!("z-{n}"), proto, &a)); } }
	let house = |id: &str, plan: &str, account: &str, x: f64, y: f64| obj! { "type" => "Building", "fields" => obj! { "buildId" => id, "plan" => plan, "name" => plan, "room" => "graue-bucht", "x" => x, "y" => y, "w" => 1.0, "h" => 1.0, "owner" => "c-x", "ownerName" => "X", "accountId" => account, "beaconId" => "feuer-bucht", "points" => 1.0, "by" => obj! {}, "untilWorldMs" => 9e15, "builtAt" => 0.0 } };
	w.write(house("o-1", "vogelscheuche", "npc-siedler-1", 24.0, 3.0));
	w.compare_all("setup");
	let mut at = START;
	let mut said = Vec::new();
	let mut run = |w: &mut Walk, line: &str| {
		at += 3_600_000.0;
		w.at(at);
		let r = if let Some(job) = line.strip_prefix("tick ") { w.tick(job); "tick".to_owned() } else { w.cmd(&a, line, None) };
		eprintln!("{line} -> {r}");
		w.compare_all(&format!("{line} -> {r}"));
		said.push(r);
	};
	for plan in ["regentonne", "vogelscheuche", "regentonne", "huehnerstall"] {
		for line in ["epoche".to_owned(), format!("bau {plan}"), "liefere 9 treibholz".into(), "liefere 9 tangseil".into()] { run(&mut w, &line); }
		for _ in 0..7 { run(&mut w, "arbeite"); }
	}
	for line in ["move 17 13", "umgraben", "epoche", "bau vogelscheuche", "reputation", "tick epoch"] { run(&mut w, line); }
	for t in ["Graue Insel fehlt noch: Regentonne", "Ein Tipp: Hier versorgt die Tonne", "Genau das hat Graue Insel gefehlt"] { assert!(w.entries_with(t) > 0, "{t}: {said:?}"); }
}

/// Riding (ride.ts): on and off in all their forms, steps on horseback, a full pack at getting off.
#[test]
fn on_horseback() {
	let mut w = Walk::regions("on_horseback", 96, START, &["west"]);
	w.region("west");
	w.load(false);
	let world = w.w.clone();
	let a = w.player_as(1, "graue-bucht", (15.0, 12.0), true, false);
	let g = w.player_as(3, "graue-bucht", (17.0, 12.0), true, true);
	w.write(thing(&world, "h-1", "pferd", &a));
	w.write(thing(&world, "h-2", "pferd", &g));
	for n in 0..1 { w.write(thing(&world, &format!("s-{n}"), "strandnelke", &a)); }
	w.compare_all("setup");
	for (i, (who, line)) in [(&a, "absteigen"), (&a, "reite"), (&a, "reite"), (&a, "step 1 0"), (&a, "step 0 1"), (&a, "setzen"), (&a, "inventory"), (&a, "absteigen"), (&a, "inventory"), (&a, "aufsitzen"), (&a, "trage hose"), (&a, "dismount"), (&a, "drop pferd"), (&a, "ride"), (&g, "reite"), (&g, "absteigen")].into_iter().enumerate() {
		w.at(START + 9_000.0 * (i + 1) as f64);
		let r = w.cmd(who, line, None);
		eprintln!("{who}: {line} -> {r}");
		w.compare_all(&format!("{line} -> {r}"));
	}
	assert!(w.entries_with("steigt aufs Pferd") > 0);
}

/// The tavern (tavern.ts): rounds stood, taken, thanked for once a guest and day, taken back, refused.
#[test]
fn the_tavern() {
	let mut w = Walk::regions("the_tavern", 131, START, &["west"]);
	w.region("west");
	w.load(false);
	let world = w.w.clone();
	let a = w.player_as(1, "graue-bucht", (15.0, 12.0), true, false);
	let b = w.player_as(2, "graue-bucht", (17.0, 12.0), true, false);
	let g = w.player_as(3, "graue-bucht", (16.0, 12.0), false, false);
	let mut n = 0;
	for (proto, k) in [("bier", 7), ("brot", 2), ("met", 2), ("stein", 1)] { for _ in 0..k { n += 1; w.write(thing(&world, &format!("z-{n}"), proto, &a)); } }
	w.compare_all("setup");
	let mut at = START;
	let mut said = Vec::new();
	let mut run = |w: &mut Walk, who: &str, line: &str| {
		at += 60_000.0;
		w.at(at);
		let r = w.cmd(who, line, None);
		w.compare_all(&format!("{line} -> {r}"));
		said.push(format!("{line} -> {r}"));
	};
	for (who, line) in [(&a, "runde 2 bier"), (&a, "prost"), (&a, "runde zurück")] { run(&mut w, who, line); }
	w.write(obj! { "type" => "Building", "fields" => obj! { "buildId" => "pub", "plan" => "schenke", "name" => "Schenke", "room" => "graue-bucht", "x" => 15.0, "y" => 13.0, "w" => 3.0, "h" => 2.0, "owner" => "npc-x", "ownerName" => "Dorf", "accountId" => "npc-x", "beaconId" => "feuer-bucht", "points" => 2.0, "by" => obj! {}, "untilWorldMs" => 9e15, "builtAt" => 0.0 } });
	for (who, line) in [(&a, "runde"), (&b, "prost"), (&a, "runde stein"), (&a, "runde xyz"), (&a, "runde 0 bier"), (&a, "runde 30 bier"), (&a, "runde 3 bier"), (&a, "runde 2 brot"), (&a, "runde met"), (&a, "runde bier"), (&a, "runde"), (&g, "runde 1 bier"), (&g, "prost"), (&b, "prost"), (&b, "prost brot"),
		(&b, "prost kuchen"), (&b, "cheers"), (&b, "prost"), (&a, "prost bier"), (&a, "runde"), (&a, "runde zurück"), (&a, "round 2 bier"), (&b, "prost"), (&b, "ruf"), (&a, "ruf"), (&a, "reputation")] { run(&mut w, who, line); }
	for t in ["prostet Wanderer1 zu", "prostet allen zu", "gibt in der Schenke eine Runde aus", "\"RoundThanks\""] { assert!(w.entries_with(t) > 0, "{t}: {said:?}"); }
}

/// World 82: a lounger and a chair in the open, sat on, taken, left by a step; trees and bushes counted apart; the length of the hair.
#[test]
fn outdoor_seats() {
	let mut w = Walk::regions("outdoor_seats", 95, START, &["west"]);
	w.region("west");
	w.load(false);
	let world = w.w.clone();
	let a = w.player_as(1, "graue-bucht", (15.0, 12.0), true, false);
	let b = w.player_as(2, "graue-bucht", (17.0, 14.0), true, false);
	w.write(obj! { "type" => "Flame", "fields" => obj! { "beaconId" => "feuer-bucht", "until" => 9e15, "litAt" => 0.0 } });
	let mut n = 0;
	for (proto, k) in [("bohle", 8), ("leinen", 3), ("tangseil", 2), ("spaten", 1), ("samen-birke", 1), ("sanddornkern", 1), ("stein", 4)] { for _ in 0..k { n += 1; w.write(thing(&world, &format!("z-{n}"), proto, &a)); } }
	for k in 0..12 { w.write(obj! { "type" => "Tree", "fields" => obj! { "treeId" => format!("t-{k}"), "sort" => "birke", "room" => "graue-bucht", "x" => 2.0 + k as f64, "y" => 2.0, "w" => 1.0, "h" => 1.0, "owner" => "c-walk1", "ownerName" => "Wanderer1", "accountId" => "a-walk1", "beaconId" => "feuer-bucht", "points" => 1.0, "stage" => 0.0, "plantedWorldMs" => START } }); }
	w.compare_all("setup");
	let mut at = START;
	let mut said = Vec::new();
	let mut run = |w: &mut Walk, who: &str, line: &str| {
		at += 3_600_000.0;
		w.at(at);
		let r = w.cmd(who, line, None);
		eprintln!("{who}: {line} -> {r}");
		w.compare_all(&format!("{line} -> {r}"));
		said.push(r);
	};
	run(&mut w, &a, "setzen");
	for plan in ["strandliege", "gartensessel"] {
		for line in [format!("bau {plan}"), "liefere 9 bohle".into(), "liefere 9 leinen".into(), "liefere 9 tangseil".into(), "arbeite".into(), "arbeite".into(), "arbeite".into()] { run(&mut w, &a, &line); }
	}
	for (who, line) in [(&a, "setzen sessel"), (&a, "setzen"), (&b, "sit"), (&b, "hinlegen"), (&a, "step 1 0"), (&a, "step 0 1"), (&a, "step 0 1"), (&b, "setzen"), (&b, "drehe"), (&a, "drehe sessel"), (&a, "drehe liege"), (&a, "drehe liege"), (&a, "drehe"), (&a, "turn chair"), (&a, "setzen liege"), (&a, "lie"), (&a, "drehe liege"), (&a, "bau mauer"), (&a, "liefere 9 stein"), (&a, "arbeite"), (&a, "arbeite"), (&a, "arbeite"), (&a, "drehe mauer"), (&a, "turn wall")] { run(&mut w, who, line); }
	for line in ["pflanze birkensamen", "pflanze sanddornkern", "avatar haar 4 haarlänge 3", "avatar", "avatar haarlänge 9", "avatar länge 4 hut 2", "avatar"] { run(&mut w, &a, line); }
	for t in ["im Gartensessel bequem", "Haar Blond (Lang)", "Haar Blond (Zopf)"] { assert!(w.entries_with(t) > 0, "{t}: {said:?}"); }
	// the thirteenth birch here takes no light and is planted all the same
	assert!(!said.iter().any(|r| r.contains("Mehr als")), "{said:?}");
}

/// The welcome (welcome.ts): a newcomer's wish and call heard in another region, taken on there, told here; first huts greeted once, and bread and
/// salt brought by a neighbour.
#[test]
fn a_warm_welcome() {
	let mut w = Walk::regions("a_warm_welcome", 92, START, &["west", "nord"]);
	for r in ["nord", "west"] { w.region(r); w.load(false); }
	let world = w.w.clone();
	let a = w.player_as(1, "klippenkopf", (12.0, 8.0), true, false);
	let g = w.player_as(3, "klippenkopf", (13.0, 8.0), true, true);
	w.write(obj! { "type" => "Building", "fields" => obj! { "buildId" => "h-w", "plan" => "huette", "name" => "Hütte", "room" => "klippenkopf", "x" => 13.0, "y" => 9.0, "w" => 2.0, "h" => 2.0, "owner" => a.as_str(), "ownerName" => "Wanderer1", "accountId" => "a-walk1", "beaconId" => "", "builtAt" => START, "condition" => 100.0, "conditionAt" => START, "slots" => 20.0 } });
	w.region("nord");
	let b = w.player_as(2, "vogelklippen", (12.0, 8.0), true, false);
	w.region("west");
	let d = w.player_as(4, "klippenkopf", (12.0, 9.0), true, false);
	for (n, p) in ["brot", "salz", "brot", "salz"].iter().enumerate() { w.write(thing(&world, &format!("bs-{n}"), p, &d)); }
	w.compare_all("setup");
	let mut at = START;
	let mut said = Vec::new();
	let mut run = |w: &mut Walk, region: &str, who: &str, line: &str| {
		at += 7_000.0;
		w.at(at);
		w.region(region);
		let r = if let Some(job) = line.strip_prefix("tick ") { w.tick(job); "tick".to_owned() } else { w.cmd(who, line, None) };
		eprintln!("{region} {who}: {line} -> {r}");
		w.compare_all(&format!("{region} {who}: {line} -> {r}"));
		said.push(r);
	};
	for line in ["willkommen", "willkommen dings", "willkommen hilf", "willkommen ruhe", "willkommen nimm wanderer1", "willkommen ja", "willkommen"] { run(&mut w, "west", &a, line); }
	run(&mut w, "west", &g, "willkommen ja");
	for line in ["willkommen begleite", "willkommen", "tick market", "tick market", "willkommen nimm wanderer2", "willkommen nimm niemand", "willkommen nimm WANDERER1", "willkommen"] { run(&mut w, "nord", &b, line); }
	for (who, line) in [(&d, "begrüße"), (&d, "willkommen nimm wanderer1"), (&a, "tick market"), (&a, "tick market"), (&a, "willkommen"), (&a, "willkommen hilf   wie baue ich  ein Beet?"), (&a, "begrüße"), (&g, "begrüße"), (&d, "begrüße"), (&d, "begrüße"), (&d, "welcome help wo ist Salz?")] { run(&mut w, "west", who, line); }
	for line in ["tick market", "willkommen nimm wanderer1", "willkommen begleite", "willkommen ruhe", "willkommen", "tick market"] { run(&mut w, "nord", &b, line); }
	// the companion stopped: the wish stands anew; taken on again (no second reputation), ended by the newcomer, on again
	for (r, who, line) in [("west", &a, "tick market"), ("west", &a, "willkommen"), ("nord", &b, "willkommen begleite"), ("nord", &b, "tick market"), ("nord", &b, "willkommen nimm wanderer1"), ("west", &a, "tick market"), ("west", &a, "willkommen ja"),
		("west", &a, "willkommen nein"), ("west", &a, "tick market"), ("west", &a, "willkommen"), ("nord", &b, "willkommen nimm wanderer1"), ("nord", &b, "willkommen"), ("nord", &b, "tick market"), ("nord", &b, "tick market"), ("west", &a, "willkommen ja"), ("west", &a, "willkommen ja"),
		("nord", &b, "tick market"), ("nord", &b, "willkommen nimm wanderer1"), ("west", &a, "willkommen nein"), ("west", &a, "willkommen ja"), ("west", &a, "tick market"), ("west", &a, "willkommen"), ("nord", &b, "tick market"), ("nord", &b, "willkommen")] { run(&mut w, r, who, line); }
	for (r, t) in [("west", "Die Nachbarn haben dir Brot und Salz"), ("nord", "ist neu auf den Inseln"), ("west", "begleitet dich in deinen ersten Tagen"), ("west", "Beides liegt in der Truhe"), ("nord", "bittet um Hilfe"), ("west", "kann dich gerade nicht weiter begleiten"), ("nord", "schaut sich jetzt allein weiter um")] { w.region(r); assert!(w.entries_with(t) > 0, "{t}: {said:?}"); }
}

/// Presents by post (post.ts): sent in one region to someone in another, carried by the tick of the market's job, opened there; one
/// that nobody fetches goes back, and what spoils stands still on the way.
#[test]
fn presents_by_post() {
	let mut w = Walk::regions("presents_by_post", 91, START, &["west", "nord"]);
	for r in ["nord", "west"] { w.region(r); w.load(false); }
	let world = w.w.clone();
	let a = w.player_as(1, "klippenkopf", (12.0, 8.0), true, false);
	let c = w.player_as(3, "klippenkopf", (13.0, 8.0), true, true);
	for n in 0..30 { w.write(thing(&world, &format!("t-{n}"), "muschel", &a)); }
	for (n, p) in ["setzforelle", "ziegenfleisch", "karren"].iter().enumerate() { w.write(thing(&world, &format!("u-{n}"), p, &a)); }
	w.write(thing(&world, "v-1", "muschel", &c));
	let mut f = thing(&world, "v-2", "ziegenfleisch", &a).get("fields").cloned().unwrap();
	walk::j_set(&mut f, "turns", Json::Bool(true));
	walk::j_set(&mut f, "turnsAtMs", Json::from(9e12));
	w.write_raw(obj! { "type" => "Item", "fields" => f });
	w.region("nord");
	let b = w.player_as(2, "vogelklippen", (12.0, 8.0), true, false);
	w.region("west");
	w.compare_all("setup");
	let mut at = START;
	let mut said = Vec::new();
	let mut run = |w: &mut Walk, region: &str, who: &str, line: &str, later: f64| {
		at += 7_000.0 + later;
		w.at(at);
		w.region(region);
		let r = if let Some(job) = line.strip_prefix("tick ") { w.tick(job); "tick".to_owned() } else { w.cmd(who, line, None) };
		eprintln!("{region} {who}: {line} -> {r}");
		w.compare_all(&format!("{region} {who}: {line} -> {r}"));
		said.push(r);
	};
	for line in ["post", "schicke", "schicke muschel", "schicke dings an wanderer2", "schicke muschel an niemand", "schicke muschel an wanderer1", "schicke 30 muschel an wanderer2", "schicke 3 setzforelle an wanderer2", "auspacken",
		"schicke setzforelle an WANDERER2: Für deinen Teich: viel Freude", "schicke alle muschel an wanderer2", "schicke 2 ziegenfleisch an wanderer2: ", "post"] { run(&mut w, "west", &a, line, 0.0); }
	run(&mut w, "west", &c, "schicke muschel an wanderer2", 0.0);
	run(&mut w, "nord", &b, "post", 0.0);
	run(&mut w, "nord", &b, "auspacken", 0.0);
	run(&mut w, "west", "", "tick market", 0.0);
	run(&mut w, "nord", "", "tick market", 0.0);
	run(&mut w, "nord", "", "tick market", 0.0);
	for line in ["post", "auspacken von wanderer1", "auspacken wanderer3", "auspacken", "schicke setzforelle an wanderer1: zurück"] { run(&mut w, "nord", &b, line, 0.0); }
	run(&mut w, "nord", "", "tick market", 15.0 * 86_400_000.0);
	run(&mut w, "nord", "", "tick market", 0.0);
	run(&mut w, "west", "", "tick market", 0.0);
	for line in ["post", "auspacken", "auspacken", "auspacken", "schicke muschel an wanderer2", "schicke muschel an wanderer2", "schicke muschel an wanderer2", "schicke muschel an wanderer2", "schicke muschel an wanderer2", "schicke muschel an wanderer2", "drop karren"] { run(&mut w, "west", &a, line, 0.0); }
	for line in ["post", "auspacken"] { run(&mut w, "nord", &b, line, 0.0); }
	for t in ["Zettel", "wieder aus", "schon 5 Päckchen"] { assert!(w.entries_with(t) > 0 || said.iter().any(|r| r.contains(t)), "{t}: {said:?}"); }
}

/// The common goal (goal.ts): told and given in all forms, by two and a guest, the day's most, the way closed and open, the job that
/// frees a part, and the birds that live there.
#[test]
fn common_goal() {
	let mut w = Walk::new("goal", 73, START);
	w.load(false);
	let a = w.player_as(1, "moewennest", (2.0, 8.0), true, false);
	let b = w.player_as(2, "moewennest", (4.0, 8.0), true, false);
	let g = w.player(3, "moewennest", (5.0, 8.0), true);
	let world = w.w.clone();
	let mut n = 0;
	for (to, proto, k) in [(&a, "treibholz", 34), (&a, "bohle", 3), (&a, "ei", 1), (&b, "tangseil", 12), (&b, "treibholz", 5), (&g, "treibholz", 1)] { for _ in 0..k { n += 1; w.write(thing(&world, &format!("t-{n}"), proto, to)); } }
	w.compare("setup");
	let at = std::cell::Cell::new(START);
	let run = |w: &mut Walk, who: &str, line: &str, later: f64| {
		at.set(at.get() + 9_000.0 + later);
		w.at(at.get());
		let r = if let Some(job) = line.strip_prefix("tick ") { w.tick(job); "tick".to_owned() } else { w.cmd(who, line, None) };
		eprintln!("{who}: {line} -> {r}");
		w.compare(&format!("{line} -> {r}"));
	};
	for (who, line) in [(&a, "ziel"), (&g, "ziel"), (&g, "ziel gib treibholz"), (&a, "ziel tanze"), (&a, "ziel gib"), (&a, "ziel gib ei"), (&a, "ziel gib 0 treibholz"), (&a, "ziel gib 99 treibholz"), (&a, "ziel gib treibholz"), (&a, "ziel gib 3 bohlen"), (&b, "ziel gib alle tangseil"), (&a, "ziel"), (&a, "ziel gib alle treibholz"), (&a, "ziel gib treibholz"), (&a, "go vogelinsel"), (&a, "tick orders"), (&a, "ruf")] { run(&mut w, who, line, 0.0); }
	run(&mut w, &a, "ziel gib 2 treibholz", 86_400_000.0);
	w.write(obj! { "type" => "GoalGift", "fields" => obj! { "part" => "kiesstrand", "accountId" => "x", "name" => "Viele", "gave" => obj! { "tangseil" => 30.0, "bohle" => 40.0 }, "worth" => 1.0, "day" => 1.0, "today" => 0.0 } });
	for (who, line) in [(&b, "ziel gib tangseil"), (&b, "ziel gib 1 treibholz"), (&b, "ziel")] { run(&mut w, who, line, 0.0); }
	w.write(obj! { "type" => "GoalGift", "fields" => obj! { "part" => "kiesstrand", "accountId" => "y", "name" => "Rest", "gave" => obj! { "treibholz" => 116.0 }, "worth" => 1.0, "day" => 1.0, "today" => 0.0 } });
	for (who, line) in [(&b, "ziel gib alle treibholz"), (&a, "tick orders"), (&a, "tick orders"), (&a, "ziel"), (&b, "ziel gib treibholz"), (&a, "go vogelinsel")] { run(&mut w, who, line, 0.0); }
	for _ in 0..30 { run(&mut w, &a, "tick wild", 0.0); }
	for line in ["wiese", "beobachte", "beobachte kormoran", "naturbuch", "go west"] { run(&mut w, &a, line, 0.0); }
	// the second part, the reed lake: its birds come, the swimmers onto the water
	w.write(obj! { "type" => "GoalGift", "fields" => obj! { "part" => "schilfsee", "accountId" => "x", "name" => "Viele", "gave" => obj! { "stein" => 120.0, "tang" => 80.0, "weidensteckling" => 30.0 }, "worth" => 1.0, "day" => 1.0, "today" => 0.0 } });
	for line in ["ziel", "tick orders", "ziel", "go west"] { run(&mut w, &a, line, 0.0); }
	for _ in 0..40 { run(&mut w, &a, "tick wild", 0.0); }
	for line in ["wiese", "move 16 8", "beobachte", "beobachte schwan", "beobachte stockente", "look", "ost", "ost"] { run(&mut w, &a, line, 0.0); }
}

/// Clothes (clothes.ts): worn, swapped, taken off and dyed in all their forms, a crossing's figure aside.
#[test]
fn clothes() {
	let mut w = Walk::new("clothes", 71, START);
	w.load(false);
	let a = w.player_as(1, "graue-bucht", (5.0, 13.0), true, false);
	let g = w.player(3, "graue-bucht", (4.0, 12.0), true);
	let world = w.w.clone();
	let mut n = 0;
	for (to, proto, k) in [(&a, "leinenkleid", 2), (&a, "leinenhemd", 1), (&a, "leinenhose", 1), (&a, "farbe-blau", 3), (&a, "farbe-rot", 2), (&a, "farbe-gelb", 1), (&g, "leinenhemd", 1)] { for _ in 0..k { n += 1; w.write(thing(&world, &format!("t-{n}"), proto, to)); } }
	w.compare("setup");
	for (i, (who, line)) in [(&a, "trage"), (&a, "ausziehen"), (&a, "trage xyzzy"), (&a, "trage farbe-blau"), (&a, "trage kleid"), (&a, "trage"), (&a, "färbe"), (&a, "färbe kleid"), (&a, "färbe kleid bunt"), (&a, "färbe kleid blau"), (&a, "färbe kleid blau"), (&a, "trage blaues leinenkleid"), (&a, "färbe das leinenkleid in grün"),
		(&a, "färbe grünes leinenkleid mit violett"), (&a, "färbe hose orange"), (&a, "färbe hemd rot"), (&a, "färbe xyzzy rot"), (&a, "zieh die hose an"), (&a, "trage hemd an"), (&a, "trage"), (&a, "zieh das hemd aus"), (&a, "ausziehen kleid"), (&a, "ausziehen hose"), (&a, "trage kleid"), (&a, "drop hemd"), (&a, "ausziehen alles"), (&a, "inventory"), (&g, "trage hemd"), (&g, "trage"), (&g, "zieh aus")].into_iter().enumerate() {
		w.at(START + 9_000.0 * (i + 1) as f64);
		let r = w.cmd(who, line, None);
		eprintln!("{who}: {line} -> {r}");
		w.compare(&format!("{line} -> {r}"));
	}
}

/// The meadow's animals (meadow.ts): every kind's home laid, the job until they are there, `wiese` and `beobachte` in all their forms,
/// the harvest with pollinators, the garden job's weeds, a mouse that meets the little owl, homes gone and back, and the leaving.
#[test]
fn meadow_life() {
	let mut w = Walk::new("meadow", 67, START);
	w.load(false);
	let a = w.player_as(1, "graue-bucht", (5.0, 13.0), true, false);
	let g = w.player(3, "graue-bucht", (4.0, 12.0), true);
	let d = w.player_as(4, "anleger", (16.0, 4.0), true, false);
	let world = w.w.clone();
	let now = world_now(&mut w, START);
	let owned = |ty: &str, id_key: &str, id: &str, x: f64, y: f64, size: f64, more: Json| {
		let who = if x < 12.0 { ("c-walk1", "a-walk1") } else { ("npc-x", "npc-x") };
		let mut f = obj! { "room" => "graue-bucht", "x" => x, "y" => y, "w" => size, "h" => size, "owner" => who.0, "ownerName" => "O", "accountId" => who.1, "beaconId" => "feuer-bucht", "points" => 1.0, "at" => now, "untilWorldMs" => 9e15 };
		mmo_engine::j::set(&mut f, id_key, id);
		for (k, v) in more.as_object().unwrap().iter() { mmo_engine::j::set(&mut f, k, v.clone()); }
		obj! { "type" => ty, "fields" => f }
	};
	let tree = |id: &str, sort: &str, x: f64| owned("Tree", "treeId", id, x, 11.0, 1.0, obj! { "sort" => sort, "stage" => 2.0, "dueWorldMs" => 9e15 });
	for (i, sort) in ["birke", "kopfweide", "eiche", "sanddorn", "kornelkirsche"].iter().enumerate() { w.write(tree(&format!("t{i}"), sort, 11.0 + i as f64)); }
	let bed = |id: &str, x: f64, sorts: [&str; 4], stage: f64, due: f64| { let plants = sorts.iter().enumerate().map(|(i, s)| obj! { "x" => x + (i % 2) as f64, "y" => 14.0 + (i / 2) as f64, "sort" => *s, "stage" => stage, "dueWorldMs" => due }).collect(); owned("Bed", "bedId", id, x, 14.0, 2.0, obj! { "sponsors" => Json::Array(vec![]), "plants" => Json::Array(plants), "wateredWorldMs" => now, "weedy" => false, "dueWorldMs" => due }) };
	w.write(bed("bed1", 5.0, ["strandnelke", "strandnelke", "duenenrose", "strandnelke"], 2.0, 9e15));
	w.write(bed("bed2", 8.0, ["kamille", "minze", "tomate", "moehre"], 1.0, 9e15));
	w.write(bed("bed3", 17.0, ["moehre", "moehre", "moehre", "moehre"], 0.0, now + 1e6));
	let b = |id: &str, plan: &str, x: f64, size: f64| owned("Building", "buildId", id, x, 8.0, size, obj! { "plan" => plan, "name" => plan, "by" => obj! {}, "builtAt" => 0.0 });
	for (id, plan, x, size) in [("teich", "teich", 14.0, 2.0), ("kompost", "komposthaufen", 11.0, 1.0), ("hut", "huette", 17.0, 2.0)] { w.write(b(id, plan, x, size)); }
	w.write(owned("Field", "fieldId", "f1", 19.0, 11.0, 4.0, obj! { "stage" => "brach", "crop" => Json::Null, "seeds" => 0.0, "seedNeed" => 0.0, "work" => 0.0, "workNeed" => 0.0, "yields" => Json::Array(vec![]), "soil" => 1.0, "by" => obj! {}, "human" => 0.0, "other" => 0.0, "lastGroup" => Json::Null, "tired" => 0.0, "lastHarvestWorldMs" => 0.0, "dueWorldMs" => 9e15 }));
	let mut n = 0;
	for (to, proto, k) in [("hut", "weizen", 5), (a.as_str(), "spaten", 1), (&a, "samen-birke", 1), (&a, "stein", 4), (&a, "tang", 2)] { for _ in 0..k { n += 1; w.write(thing(&world, &format!("t-{n}"), proto, to)); } }
	w.compare("setup");
	let at = std::cell::Cell::new(START);
	let run = |w: &mut Walk, who: &str, line: &str, later: f64| {
		at.set(at.get() + 9_000.0 + later);
		w.at(at.get());
		let r = if let Some(job) = line.strip_prefix("tick ") { w.tick(job); "tick".to_owned() } else { w.cmd(who, line, None) };
		eprintln!("{who}: {line} -> {r}");
		w.compare(&format!("{line} -> {r}"));
	};
	for (who, line) in [(&a, "wiese"), (&d, "wiese"), (&a, "beobachte"), (&a, "beobachte igel"), (&a, "beobachte xyzzy")] { run(&mut w, who, line, 0.0); }
	for _ in 0..45 { run(&mut w, &a, "tick wild", 0.0); }
	for (who, line) in [(&a, "wiese"), (&g, "wiese"), (&g, "beobachte"), (&a, "beobachte")] { run(&mut w, who, line, 0.0); }
	for (i, k) in ["amsel", "rotkehlchen", "steinkauz", "schmetterling", "hummel", "marienkäfer", "den igel", "frosch", "libelle", "skylark"].iter().enumerate() {
		stand(&mut w, 1, "graue-bucht", 8.0 + i as f64, 12.0);
		run(&mut w, &a, &format!("beobachte {k}"), 0.0);
	}
	stand(&mut w, 1, "graue-bucht", 5.0, 13.0);
	for line in ["ernte", "pflanze birkensamen", "bau teich", "ruf", "tick garden", "naturbuch"] { run(&mut w, &a, line, 60_000.0); }
	w.write(obj! { "type" => "Animal", "fields" => obj! { "animalId" => "maus-1", "kind" => "maus", "name" => "Maus", "room" => "graue-bucht", "x" => 16.0, "y" => 9.0, "target" => "hut", "eatsAtWorldMs" => 1.0, "at" => 0.0 } });
	run(&mut w, &a, "tick wild", 0.0);
	// the homes gone, one back again, and after their time the others leave
	for (ty, k, id) in [("Building", "buildId", "teich"), ("Tree", "treeId", "t0"), ("Tree", "treeId", "t3"), ("Field", "fieldId", "f1")] { let mut f = obj! {}; mmo_engine::j::set(&mut f, k, id); w.take(obj! { "type" => ty, "fields" => f }); }
	run(&mut w, &a, "tick wild", 0.0);
	w.write(tree("t9", "eiche", 10.0));
	run(&mut w, &a, "tick wild", 0.0);
	for later in [86_400_000.0, 90_000_000.0, 0.0] { run(&mut w, &a, "tick wild", later); }
	run(&mut w, &a, "wiese", 0.0);
}

/// The nature book (nature.ts) and what stands past its term when an older world is loaded (loader.ts graceOverdue): pages by what
/// one carries and keeps, by harvest and gathering, by a wild one scared off; a chapter filled; shrubs, and a field after peas.
#[test]
fn nature_book() {
	let mut w = Walk::new("nature", 61, START);
	w.load(false);
	let a = w.player_as(1, "graue-bucht", (5.0, 13.0), true, false);
	let g = w.player(3, "graue-bucht", (4.0, 12.0), true);
	let world = w.w.clone();
	let now = world_now(&mut w, START);
	let own = |id: &str, plan: &str, x: f64, y: f64, owner: usize, until: f64| obj! { "buildId" => id, "plan" => plan, "name" => plan, "room" => "graue-bucht", "x" => x, "y" => y, "w" => 1.0, "h" => 1.0, "owner" => format!("c-walk{owner}"), "ownerName" => "O", "accountId" => format!("a-walk{owner}"), "beaconId" => "feuer-bucht", "points" => 1.0, "by" => obj! {}, "untilWorldMs" => until, "builtAt" => 0.0 };
	let with = |mut b: Json, k: &str, v: Json| { mmo_engine::j::set(&mut b, k, v); obj! { "type" => "Building", "fields" => b } };
	w.write(with(own("coop", "huehnerstall", 13.0, 8.0, 1, 9e15), "herd", obj! { "kind" => "huhn", "fedUntilWorldMs" => now, "atWorldMs" => now, "goods" => 5.0, "bred" => 0.0 }));
	w.write(with(own("dog", "vogelscheuche", 15.0, 10.0, 1, 9e15), "keeper", obj! { "kind" => "hund", "fedUntilWorldMs" => now }));
	w.write(with(own("late", "huette", 17.0, 5.0, 2, 1.0), "points", Json::from(1.0)));
	w.write(obj! { "type" => "Estate", "fields" => obj! { "estateId" => "est-x", "accountId" => "a-walk2", "ownerName" => "O", "room" => "graue-bucht", "name" => "Hütte", "untilWorldMs" => 1.0 } });
	w.take(obj! { "type" => "WorldLoaded" });
	w.write(obj! { "type" => "WorldLoaded", "fields" => obj! { "worldId" => "leuchtfeuer", "version" => 60.0, "at" => 1.0 } });
	w.load(false);
	w.compare("an older world loaded");
	let owned = |ty: &str, id_key: &str, id: &str, x: f64, y: f64, size: f64| { let mut f = obj! { "room" => "graue-bucht", "x" => x, "y" => y, "w" => size, "h" => size, "owner" => "c-walk1", "ownerName" => "O", "accountId" => "a-walk1", "beaconId" => "feuer-bucht", "points" => 1.0, "at" => now, "untilWorldMs" => 9e15 }; mmo_engine::j::set(&mut f, id_key, id); (ty.to_owned(), f) };
	let write = |w: &mut Walk, (ty, mut f): (String, Json), more: Json| { for (k, v) in more.as_object().unwrap().iter() { mmo_engine::j::set(&mut f, k, v.clone()); } w.write(obj! { "type" => ty, "fields" => f }); };
	let plants = ["tomate", "kamille", "minze", "schnittlauch"].iter().enumerate().map(|(i, s)| obj! { "x" => 5.0 + (i % 2) as f64, "y" => 14.0 + (i / 2) as f64, "sort" => *s, "stage" => 2.0, "dueWorldMs" => 9e15 }).collect();
	write(&mut w, owned("Bed", "bedId", "bed1", 5.0, 14.0, 2.0), obj! { "sponsors" => Json::Array(vec![]), "plants" => Json::Array(plants), "wateredWorldMs" => now, "weedy" => false, "dueWorldMs" => 9e15 });
	for (id, sort, stage, x) in [("t1", "sanddorn", 0.0, 4.0), ("t2", "kornelkirsche", 1.0, 6.0), ("t3", "sanddorn", 2.0, 5.0)] {
		write(&mut w, owned("Tree", "treeId", id, x, 11.0, 1.0), if stage == 2.0 { obj! { "sort" => sort, "stage" => stage, "dueWorldMs" => 9e15, "ripe" => true } } else { obj! { "sort" => sort, "stage" => stage, "dueWorldMs" => now + 9e8 } });
	}
	write(&mut w, owned("Field", "fieldId", "f1", 7.0, 13.0, 4.0), obj! { "stage" => "brach", "crop" => Json::Null, "seeds" => 0.0, "seedNeed" => 0.0, "work" => 0.0, "workNeed" => 0.0, "yields" => Json::Array(vec![]), "soil" => 1.0, "by" => obj! {}, "human" => 0.0, "other" => 0.0, "lastGroup" => "Hülsenfrüchte", "tired" => 0.0, "lastHarvestWorldMs" => now, "dueWorldMs" => 9e15 });
	let mut n = 0;
	for (to, proto, k) in [(&a, "gerste", 4), (&a, "axt", 1), (&g, "tomate", 1)] { for _ in 0..k { n += 1; w.write(thing(&world, &format!("t-{n}"), proto, to)); } }
	w.compare("setup");
	let at = std::cell::Cell::new(START);
	let run = |w: &mut Walk, who: &str, line: &str| {
		at.set(at.get() + 3_700_000.0);
		w.at(at.get());
		let r = w.cmd(who, line, None);
		eprintln!("{who}: {line} -> {r}");
		w.compare(&format!("{line} -> {r}"));
	};
	for (who, line) in [(&g, "naturbuch"), (&a, "scheuche hase"), (&a, "naturbuch aufschlagen"), (&a, "naturbuch"), (&a, "naturbuch huhn"), (&a, "naturbuch das reh"), (&a, "naturbuch xyzzy"), (&a, "ernte"), (&a, "baum"), (&a, "ernte baum"), (&a, "fälle"), (&a, "baum"), (&a, "flur"), (&a, "bestelle gerste"), (&a, "bestelle gerste"), (&a, "flur"), (&a, "sammle samen"), (&a, "sammle samen"), (&a, "naturbuch")] { run(&mut w, who, line); }
	// the last page of a chapter: its gift and reputation, once
	w.take(obj! { "type" => "NatureBook", "fields" => obj! { "charId" => a.as_str() } });
	w.write(obj! { "type" => "NatureBook", "fields" => obj! { "charId" => a.as_str(), "accountId" => "a-walk1", "pages" => Json::Array(["reh", "fuchs", "maus", "moewe"].map(Json::from).to_vec()) } });
	for i in 0..2 {
		w.write(obj! { "type" => "Animal", "fields" => obj! { "animalId" => format!("hase-{i}"), "kind" => "hase", "name" => "Hase", "room" => "graue-bucht", "x" => 5.0, "y" => 13.0, "target" => "none", "eatsAtWorldMs" => 9e15, "at" => 0.0 } });
		run(&mut w, &a, "scheuche hase");
	}
	for line in ["naturbuch", "ruf"] { run(&mut w, &a, line); }
}

/// Compost, care for hire, large orders and the village's stock (compost.ts, care.ts, village.ts): a heap filled by anyone and
/// emptied by its owner, mowing, compost on a bed and a field, strong feed; a contract offered in all its forms, taken, worked,
/// given back, taken over by the helper to its end, ended by the owner and by its time; orders posted, filled, lapsed; the
/// stock filled to a festival; what spoils.
#[test]
fn village_life() {
	let mut w = Walk::new("village", 53, START);
	w.load(false);
	let a = w.player_as(1, "graue-bucht", (5.0, 13.0), true, false);
	let b = w.player_as(2, "graue-bucht", (7.0, 13.0), true, false);
	let g = w.player(3, "graue-bucht", (4.0, 12.0), true);
	let d = w.player_as(4, "anleger", (16.0, 4.0), true, false);
	let world = w.w.clone();
	let mut n = 0;
	let mut give = |w: &mut Walk, to: &str, proto: &str, k: usize| { for _ in 0..k { n += 1; w.write(thing(&world, &format!("t-{n}"), proto, to)); } };
	const DAY: f64 = 86_400_000.0;
	let own = |id: &str, plan: &str, name: &str, x: f64, y: f64, wh: (f64, f64), owner: usize| obj! { "buildId" => id, "plan" => plan, "name" => name, "room" => "graue-bucht", "x" => x, "y" => y, "w" => wh.0, "h" => wh.1, "owner" => format!("c-walk{owner}"), "ownerName" => format!("Wanderer{owner}"), "accountId" => format!("a-walk{owner}"), "beaconId" => "feuer-bucht", "points" => 1.0, "by" => obj! {}, "untilWorldMs" => 9e15, "builtAt" => 0.0 };
	let with = |mut b: Json, k: &str, v: Json| { mmo_engine::j::set(&mut b, k, v); obj! { "type" => "Building", "fields" => b } };
	let now = world_now(&mut w, START);
	w.write(with(own("heap", "komposthaufen", "Komposthaufen", 6.0, 13.0, (1.0, 1.0), 1), "points", Json::from(1.0)));
	w.write(with(own("hut", "huette", "Hütte", 10.0, 8.0, (2.0, 2.0), 1), "points", Json::from(1.0)));
	w.write(with(own("coop", "huehnerstall", "Hühnerstall", 13.0, 8.0, (2.0, 1.0), 1), "herd", obj! { "kind" => "huhn", "fedUntilWorldMs" => now, "atWorldMs" => now, "goods" => 5.0, "bred" => 0.0 }));
	w.write(with(own("dog", "vogelscheuche", "Vogelscheuche", 15.0, 10.0, (1.0, 1.0), 1), "keeper", obj! { "kind" => "hund", "fedUntilWorldMs" => now }));
	let plant = |x: f64, y: f64, sort: &str, stage: f64| obj! { "x" => x, "y" => y, "sort" => sort, "stage" => stage, "dueWorldMs" => 9e15 };
	let bed = |id: &str, x: f64, y: f64, plants: Vec<Json>| obj! { "type" => "Bed", "fields" => obj! { "bedId" => id, "room" => "graue-bucht", "x" => x, "y" => y, "w" => 2.0, "h" => 2.0, "owner" => "c-walk1", "ownerName" => "Wanderer1", "accountId" => "a-walk1", "beaconId" => "feuer-bucht", "points" => 1.0, "sponsors" => Json::Array(vec![]), "plants" => Json::Array(plants), "wateredWorldMs" => now - 1.0, "weedy" => true, "dueWorldMs" => 9e15, "untilWorldMs" => 9e15, "at" => 0.0 } };
	w.write(bed("bed1", 5.0, 14.0, vec![plant(5.0, 14.0, "moehre", 2.0), plant(6.0, 14.0, "moehre", 1.0), plant(5.0, 15.0, "strandkohl", 3.0)]));
	w.write(bed("bed2", 17.0, 12.0, vec![plant(17.0, 12.0, "moehre", 2.0), plant(18.0, 12.0, "strandkohl", 2.0), plant(17.0, 13.0, "moehre", 3.0)]));
	for (to, proto, k) in [(a.as_str(), "tang", 9), (&a, "kohl", 3), (&a, "superduenger", 2), (&a, "muenze", 60), (&a, "kraftfutter", 6), (&a, "huehnchen", 1), (&b, "tang", 3), (&b, "ei", 30), (&b, "brot", 90), (&b, "muschel", 80), (&g, "tang", 1), ("coop", "huhn", 5), ("dog", "hund", 1), ("hut", "tang", 40), ("hut", "ei", 4), ("hut", "muschelmesser", 1)] { give(&mut w, to, proto, k); }
	w.compare("setup");
	let at = std::cell::Cell::new(START);
	let mut said: Vec<String> = Vec::new();
	let mut run = |w: &mut Walk, who: &str, line: &str, later: f64| {
		at.set(at.get() + 9_000.0 + later);
		w.at(at.get());
		let r = if let Some(job) = line.strip_prefix("tick ") { w.tick(job); "tick".to_owned() } else { w.cmd(who, line, None) };
		eprintln!("{who}: {line} -> {r}");
		w.compare(&format!("{line} -> {r}"));
		said.push(r);
	};
	for (who, line) in [
		(&a, "kompost"), (&a, "kompost nimm"), (&a, "kompost fülle"), (&a, "kompost fülle xyzzy"), (&a, "kompost fülle 5 tang"), (&a, "kompost fülle alle kohl"), (&b, "kompost fülle alle tang"), (&b, "kompost nimm"), (&g, "kompost"), (&a, "kompost tanze"), (&d, "kompost"),
		(&a, "mähe"), (&d, "mähe"), (&d, "mähe"), (&g, "mähe"),
		(&a, "dünge"), (&a, "dünge beet"), (&a, "beet"), (&a, "ernte"), (&a, "jäte"), (&a, "jäte"), (&b, "dünge beet"), (&b, "dünge"), (&d, "dünge"), (&a, "iss kraftfutter"),
	] { run(&mut w, who, line, 0.0); }
	run(&mut w, &a, "kompost nimm", DAY);
	stand(&mut w, 1, "graue-bucht", 12.0, 8.0);
	for line in ["füttere", "füttere kraftfutter", "füttere alle kraftfutter", "stall"] { run(&mut w, &a, line, 0.0); }
	for (who, line) in [
		(&g, "pflegeauftrag"), (&g, "pflegeauftrag biete 3 tage für 6"), (&b, "pflegeauftrag biete 3 tage für 6"), (&a, "pflegeauftrag biete"), (&a, "pflegeauftrag biete 0 tage für 6"), (&a, "pflegeauftrag biete 14 tage für 20"), (&a, "pflegeauftrag biete 3 tage für 6 nur quatsch"),
		(&a, "pflegeauftrag biete 3 tage für 6 schlachte 2 bienen"), (&a, "pflegeauftrag biete 14 tage für 14"), (&d, "pflegeauftrag"), (&d, "pflegeauftrag biete 3 tage für 6"),
		(&a, "pflegeauftrag biete 4 tage für je 6 münzen schlachte 2 hühner"), (&a, "pflegeauftrag biete 3 tage für 6"), (&a, "pflegeauftrag"), (&b, "pflegeauftrag"), (&a, "pflegeauftrag nimm 1"), (&b, "pflegeauftrag nimm 2"), (&g, "pflegeauftrag nimm 1"), (&b, "pflegeauftrag arbeite"),
		(&b, "pflegeauftrag nimm 1"), (&d, "pflegeauftrag nimm 1"), (&b, "pflegeauftrag"), (&b, "pflegeauftrag lohn"), (&b, "pflegeauftrag arbeite"), (&b, "pflegeauftrag lohn"), (&b, "pflegeauftrag arbeite"), (&b, "pflegeauftrag tanze"), (&b, "pflegeauftrag aufgeben"), (&b, "pflegeauftrag aufgeben"), (&b, "pflegeauftrag nimm 1"),
	] { run(&mut w, who, line, 0.0); }
	run(&mut w, &a, "tick garden", 0.8 * DAY);
	run(&mut w, &b, "pflegeauftrag arbeite", 0.0);
	run(&mut w, &b, "pflegeauftrag lohn", 0.0);
	run(&mut w, &a, "tick garden", 2.0 * DAY); // the worker stayed away
	for later in [0.0, 0.0, 1.1 * DAY, 1.1 * DAY] { run(&mut w, &a, "tick garden", later); }
	run(&mut w, &a, "inventory", 0.0);
	for (line, later) in [("pflegeauftrag biete 2 tage für 1 nur beete", 0.0), ("tick garden", DAY), ("tick garden", 9.0 * DAY), ("pflegeauftrag biete 2 tage für 6 nur hund sofort", 0.0), ("tick garden", 0.0), ("pflegeauftrag ab", 0.0), ("pflegeauftrag ab", 0.0)] { run(&mut w, &a, line, later); }
	run(&mut w, &a, "tick sweep", 0.0); // the raw meat of the first day is waste
	run(&mut w, &b, "bestellung", 0.0);
	run(&mut w, &a, "tick orders", 0.0);
	for (proto, count, pay) in [("ei", 40.0, 3.0), ("muschel", 80.0, 3.0)] {
		let e = obj! { "type" => "Feast", "fields" => obj! { "room" => "graue-bucht" } };
		w.take(e);
		w.write(obj! { "type" => "Feast", "fields" => obj! { "feastId" => format!("fest-{proto}"), "room" => "graue-bucht", "text" => "Ein Fest.", "done" => "Schön war es.", "proto" => proto, "name" => proto, "count" => count, "have" => 0.0, "pay" => pay, "by" => Json::Array(vec![]), "untilWorldMs" => 9e15 } });
		give(&mut w, &a, "ei", 12);
		for (who, line) in [(&b, "bestellung"), (&g, "bestellung liefere"), (&b, "bestellung tanze"), (&b, "bestellung liefere 999"), (&d, "bestellung"), (&b, "bestellung liefere alle"), (&a, "bestellung liefere alle"), (&b, "bestellung"), (&b, "bestellung liefere alle"), (&a, "tick orders")] { run(&mut w, who, line, 0.0); }
		run(&mut w, &a, "tick orders", 2.0 * DAY);
	}
	run(&mut w, &a, "tick orders", 6.0 * DAY);
	for (who, line) in [(&b, "vorrat"), (&b, "vorrat gib"), (&b, "vorrat gib xyzzy"), (&b, "vorrat gib 200 brot"), (&g, "vorrat gib tang"), (&d, "vorrat"), (&b, "vorrat tanze"), (&b, "vorrat gib 7 brot"), (&b, "vorrat gib brot"), (&b, "vorrat"), (&a, "vorrat gib kraftfutter"), (&b, "vorrat gib alle brot"), (&b, "vorrat")] { run(&mut w, who, line, 0.0); }
	give(&mut w, &a, "festessen", 40);
	run(&mut w, &a, "vorrat gib alle festessen", 0.0);
	// the seeds answer to "möhre" and "kohl" too, the carrot and the cabbage bear the name: given, hung up and sent is the thing itself
	for (p, n) in [("samen-moehre", 3), ("moehre", 4), ("samen-strandkohl", 2), ("kohl", 2), ("scheit", 2), ("treibholz", 2)] { give(&mut w, &a, p, n); }
	for (who, line) in [(&a, "vorrat gib 1 Möhre"), (&a, "vorrat gib 1 karotte"), (&a, "vorrat gib 1 Kohl"), (&a, "markt biete 2 Möhre für 2"), (&a, "markt biete 2 Treibholz für 2"), (&a, "markt suche 1 Möhre für 2"), (&a, "offer 3 Möhre an Wanderer2 für 1 münze"), (&a, "vorrat gib alle möhre"), (&a, "vorrat gib möhre")] { run(&mut w, who, line, 0.0); }
	give(&mut w, &a, "kaese", 10);
	for (who, line) in [(&a, "vorrat gib alle käse"), (&a, "vorrat"), (&d, "mähe"), (&a, "reputation"), (&b, "reputation"), (&a, "umgraben")] { run(&mut w, who, line, 0.0); }
	assert!(said.iter().filter(|r| r.as_str() == "ran").count() > 45 && said.iter().filter(|r| r.starts_with("refused")).count() > 25, "{said:?}");
}

/// Rooms that grow (growth.ts) in the epoch job with its ticks: a room not full yet, a full one growing east twice with
/// everyone and everything in it moved (a figure, its spot, a building, a motion's zone, a thing on the ground, the arrival
/// of an exit into it), then south when east is at its limit, and a room whose seams a building cuts everywhere.
#[test]
fn growing() {
	let mut w = Walk::new("growing", 47, START);
	w.load(false);
	let a = w.player_as(1, "duenen", (20.0, 6.0), true, false);
	let world = w.w.clone();
	w.write(obj! { "type" => "Building", "fields" => obj! { "buildId" => "h-1", "plan" => "huette", "name" => "Hütte", "room" => "duenen", "x" => 20.0, "y" => 12.0, "w" => 2.0, "h" => 2.0, "owner" => a.as_str(), "ownerName" => "Wanderer1", "accountId" => "a-walk1", "beaconId" => "feuer-anleger", "points" => 1.0, "by" => obj! {}, "untilWorldMs" => 9e15, "builtAt" => 0.0 } });
	w.write(obj! { "type" => "Motion", "fields" => obj! { "motionId" => "m-1", "room" => "duenen", "settlementId" => "s-x", "kind" => "zone", "zone" => obj! { "x" => 14.0, "y" => 1.0, "w" => 2.0, "h" => 2.0 }, "byName" => "Jemand", "endsWorldMs" => 9e15 } });
	w.write(obj! { "type" => "Settlement", "fields" => obj! { "settlementId" => "s-x", "room" => "duenen", "name" => "Dünenheim", "closed" => false, "members" => Json::Array(vec![]) } });
	w.write(thing(&world, "t-ground", "treibholz", "duenen"));
	assert!(w.take(obj! { "type" => "Item", "fields" => obj! { "itemId" => "t-ground" } }));
	let mut f = thing(&world, "t-ground", "treibholz", "duenen").get("fields").cloned().unwrap();
	walk::j_set(&mut f, "x", Json::from(22.0));
	walk::j_set(&mut f, "y", Json::from(3.0));
	w.write(obj! { "type" => "Item", "fields" => f });
	let ground = |w: &Walk, room: &str| -> Vec<String> {
		let e = w.run(w.space.peek(&obj! { "type" => "Room", "fields" => obj! { "roomId" => room } }, None)).unwrap().unwrap();
		e.get("fields").and_then(|f| f.get("ground")).and_then(Json::as_array).unwrap().iter().map(|r| r.as_str().unwrap().to_owned()).collect()
	};
	let exits = |w: &Walk, room: &str| -> Vec<(f64, f64)> {
		w.run(w.space.read_all(&obj! { "type" => "Exit", "fields" => obj! { "location" => room } }, None)).unwrap().iter().map(|e| { let f = e.get("fields").unwrap(); (f.get("x").and_then(Json::as_f64).unwrap_or(-9.0), f.get("y").and_then(Json::as_f64).unwrap_or(-9.0)) }).collect()
	};
	// the land of a room, west first: what a Plot may stand on
	let land = |w: &Walk, room: &str| -> Vec<(f64, f64)> {
		let g = ground(w, room);
		let ex = exits(w, room);
		let mut out = Vec::new();
		for x in 0..g[0].len() { for (y, row) in g.iter().enumerate() {
			let (xf, yf) = (x as f64, y as f64);
			if mmo_engine::world::walkable(&w.w, &g, xf, yf) && &row[x..x + 1] != ":" && !ex.iter().any(|(ex, ey)| (ex - xf).abs().max((ey - yf).abs()) <= 1.0) { out.push((xf, yf)); }
		} }
		out
	};
	let mut plots = 0;
	let mut used: std::collections::HashSet<String> = std::collections::HashSet::new();
	let mut fill = |w: &mut Walk, room: &str, share: f64, skip: &dyn Fn(f64, f64) -> bool| {
		let cells = land(w, room);
		let want = (cells.len() as f64 * share).ceil() as usize;
		let mut put = 0;
		for (x, y) in cells {
			if put >= want { break; }
			if skip(x, y) || !used.insert(format!("{room} {x} {y}")) { continue; } plots += 1; put += 1; w.write_raw(print(room, &format!("p-{plots}"), x, y, 1.0, 1.0)); }
	};
	w.compare("setup");
	w.tick("epoch");
	w.compare("not full");
	assert!(w.peek(obj! { "type" => "RoomGrowth" }).is_none());
	fill(&mut w, "duenen", 0.4, &|_, _| false);
	w.tick("epoch");
	w.compare("40 percent");
	assert!(w.peek(obj! { "type" => "RoomGrowth" }).is_none());
	fill(&mut w, "duenen", 0.15, &|x, _| x < 13.0);
	w.at(START + 60_000.0);
	w.tick("epoch");
	w.compare("grown once");
	assert!(w.peek(obj! { "type" => "RoomGrowth", "fields" => obj! { "roomId" => "duenen" } }).is_some(), "duenen did not grow");
	eprintln!("after one: {:?} {:?}", w.where_is(&a), ground(&w, "duenen")[0].len());
	let r = w.cmd(&a, "look", None);
	w.compare(&format!("look -> {r}"));
	fill(&mut w, "duenen", 0.2, &|x, _| x < 16.0);
	w.at(START + 120_000.0);
	w.tick("epoch");
	w.compare("grown twice");
	fill(&mut w, "duenen", 0.25, &|x, _| x < 20.0);
	w.at(START + 180_000.0);
	w.tick("epoch");
	w.compare("grown a third time");
	eprintln!("after three: {:?} {}x{}", w.where_is(&a), ground(&w, "duenen")[0].len(), ground(&w, "duenen").len());
	// a room whose seams a building cuts everywhere does not grow
	w.write(obj! { "type" => "Building", "fields" => obj! { "buildId" => "wide", "plan" => "huette", "name" => "Hütte", "room" => "salzwiesen", "x" => 0.0, "y" => 0.0, "w" => 24.0, "h" => 16.0, "owner" => "c-walk9", "ownerName" => "Jemand", "accountId" => "a-walk9", "beaconId" => "feuer-anleger", "points" => 1.0, "by" => obj! {}, "untilWorldMs" => 9e15, "builtAt" => 0.0 } });
	fill(&mut w, "salzwiesen", 0.8, &|_, _| false);
	w.at(START + 240_000.0);
	w.tick("epoch");
	w.compare("cut everywhere");
	assert!(w.peek(obj! { "type" => "RoomGrowth", "fields" => obj! { "roomId" => "salzwiesen" } }).is_none());
	let g = w.peek(obj! { "type" => "RoomGrowth", "fields" => obj! { "roomId" => "duenen" } }).unwrap();
	eprintln!("{}", g.to_json_text());
}

/// Every place grows to twice its size on its own when the operator lets it (land.min), and a road through the seams grows
/// with its rooms, being built and finished (its Route, its two parts, its cells).
#[test]
fn islands_grow() {
	let mut w = Walk::new("islands", 59, START);
	w.load(false);
	let a = w.player_as(1, "graue-bucht", (20.0, 12.0), true, false);
	w.write(obj! { "type" => "Setting", "fields" => obj! { "key" => "land.min", "value" => 1.0 } });
	let cells = |room: &str, list: &[(f64, f64)]| -> Vec<Json> { list.iter().map(|(x, y)| obj! { "room" => room, "x" => *x, "y" => *y }).collect() };
	let row = |y: f64, from: usize, to: usize| -> Vec<(f64, f64)> { (from..=to).map(|x| (x as f64, y)).collect() };
	let route = |id: &str, rooms: [&str; 2], cs: Vec<Json>, state: &str| obj! { "routeId" => id, "pair" => rooms.join(" "), "island" => "Graue Insel", "rooms" => Json::Array(rooms.iter().map(|r| Json::from(*r)).collect()), "names" => Json::Array(rooms.iter().map(|r| Json::from(*r)).collect()), "cells" => Json::Array(cs), "state" => state, "planner" => "c", "plannerName" => "C", "accountId" => "a", "voters" => Json::Array(vec![]), "yes" => Json::Array(vec![]), "no" => Json::Array(vec![]), "voteUntil" => 0.0, "needs" => Json::Array(vec![]), "work" => 3.0, "workNeed" => 7.0, "by" => obj! {}, "untilWorldMs" => 9e15, "at" => 0.0, "points" => 2.0 };
	let mut east = cells("graue-bucht", &row(9.0, 12, 20));
	east.extend(cells("graue-bucht", &row(8.0, 21, 23)));
	east.extend(cells("klippenpfad", &row(8.0, 0, 18)));
	// the other way round: from the door in the south up into the bay
	let mut south: Vec<Json> = cells("duenen", &(0..6).rev().map(|y| (12.0, y as f64)).collect::<Vec<_>>());
	south.extend(cells("graue-bucht", &(11..16).rev().map(|y| (12.0, y as f64)).collect::<Vec<_>>()));
	for r in [route("r1", ["graue-bucht", "klippenpfad"], east, "built"), route("r2", ["duenen", "graue-bucht"], south, "build")] {
		for e in mmo_engine::commands::road::road_cells_entries(&r) { w.write(e); }
		w.write(obj! { "type" => "Route", "fields" => r });
	}
	w.compare("setup");
	for i in 1..=10 {
		w.at(START + f64::from(i) * 60_000.0);
		w.tick("epoch");
		w.compare(&format!("run {i}"));
	}
	let entries = |w: &Walk, ty: &str| w.run(w.space.read_all(&obj! { "type" => ty }, None)).unwrap();
	let rooms = entries(&w, "Room");
	let size = |e: &Json| { let g = e.get("fields").and_then(|f| f.get("ground")).and_then(Json::as_array).unwrap(); (g[0].as_str().unwrap().len(), g.len()) };
	assert!(rooms.iter().filter(|e| size(e) == (40, 28)).count() >= 30, "{:?}", rooms.iter().map(size).collect::<Vec<_>>());
	let all: Vec<Json> = ["Route", "Road", "RoadCells"].iter().flat_map(|t| entries(&w, t)).collect();
	assert_eq!(mmo_engine::commands::road::road_report(&all), Vec::<String>::new());
	for r in entries(&w, "Route") {
		let cs = r.get("fields").and_then(|f| f.get("cells")).and_then(Json::as_array).unwrap().clone();
		for p in cs.windows(2) {
			if p[0].get("room") != p[1].get("room") { continue; }
			let d = |k: &str| (p[0].get(k).and_then(Json::as_f64).unwrap() - p[1].get(k).and_then(Json::as_f64).unwrap()).abs();
			assert!(d("x").max(d("y")) == 1.0, "a gap in the road: {} {}", p[0].to_json_text(), p[1].to_json_text());
		}
	}
	for line in ["look", "move 29 20", "move 2 10"] { let r = w.cmd(&a, line, None); w.compare(&format!("{line} -> {r}")); assert_eq!(r, "ran", "{line}"); }
}

/// Builder and admin commands (builder.ts): digging rooms with a way back, opening exits into rooms by name and id,
/// creating things by typeclass and prototype, setting names, descriptions, aliases and locks, tags on and off, examining,
/// destroying, and an admin giving and taking the builder's level; for a player the commands do not exist.
#[test]
fn shaping_the_world() {
	let mut w = Walk::new("shaping", 53, START);
	w.load(false);
	let a = w.player_as(1, "graue-bucht", (5.0, 13.0), true, false);
	let b = w.player_as(2, "graue-bucht", (7.0, 13.0), true, false);
	let g = w.player(3, "graue-bucht", (4.0, 12.0), true);
	w.player_as(4, "duenen", (5.0, 5.0), false, false);
	let account = |n: usize, perms: Json, admin: bool| obj! { "type" => "Account", "fields" => obj! { "accountId" => format!("a-walk{n}"), "name" => format!("Wanderer{n}"), "guest" => false, "admin" => admin, "perms" => perms, "createdAt" => START, "touchedAt" => START } };
	assert!(w.take(obj! { "type" => "Account", "fields" => obj! { "accountId" => "a-walk1" } }));
	w.write(account(1, Json::Array(vec![Json::from("Builder")]), false));
	assert!(w.take(obj! { "type" => "Account", "fields" => obj! { "accountId" => "a-walk2" } }));
	w.write(account(2, Json::Array(vec![]), true));
	let world = w.w.clone();
	w.write(thing(&world, "t-1", "treibholz", &a));
	w.compare("setup");
	let i = std::cell::Cell::new(0);
	let mut said = Vec::new();
	let mut run = |w: &mut Walk, who: &str, line: &str| {
		i.set(i.get() + 1);
		let i = i.get();
		w.at(START + i as f64 * 7_000.0);
		let r = w.cmd(who, line, None);
		eprintln!("{who}: {line} -> {r}");
		w.compare(&format!("{i}: {who} {line} -> {r}"));
		said.push(r);
	};
	for (who, line) in [
		(&g, "dig Keller = runter"), (&a, "dig"), (&a, "dig Höhle"), (&a, "dig @@ = hinab"), (&a, "dig Höhle = hinab, hinauf"), (&a, "dig Kammer = tür"), (&a, "move 9 13"), (&a, "dig Kammer = tür"),
		(&a, "open"), (&a, "open nord"), (&a, "open nord = nirgends"), (&a, "move 11 13"), (&a, "open nord = höhle"), (&a, "move 12 13"), (&a, "open ost = graue-bucht"), (&a, "open west = höhle"),
		(&a, "create"), (&a, "create Stein der Weisen"), (&a, "create Kiste:Gibtsnicht"), (&a, "create Kiste:Exit"), (&a, "create Kiste:"), (&a, "create Truhe : Item"),
		(&a, "spawn"), (&a, "spawn Muschel"), (&a, "spawn gibtsnicht"),
		(&a, "set"), (&a, "set hier = x"), (&a, "set /name = x"), (&a, "set hier/name = Graue Bucht am Meer"), (&a, "set hier/aliases = x"), (&a, "set hier/desc = Ein stiller Strand."),
		(&a, "set treibholz/aliases = Holz, Stück ,"), (&a, "set treibholz/locks = get:perm(Builder)"), (&a, "set treibholz/locks = get:("), (&a, "set treibholz/name = @@@"), (&a, "set holz/name = Altes Holz"),
		(&a, "set nichts/name = x"), (&a, "set muschel/desc = Glänzt."), (&a, "set tür/desc = Eine Tür."),
		(&a, "lock tür = traverse:perm(Builder)"), (&a, "lock hier = x"), (&a, "lock tür = bad("), (&a, "lock tür"),
		(&a, "tag muschel"), (&a, "tag muschel = schwer"), (&a, "tag muschel = schwer:gewicht"), (&a, "tag muschel = schwer"), (&a, "tag muschel"), (&a, "tag muschel = -schwer"), (&a, "tag muschel = -schwer"), (&a, "tag muschel = !!"), (&a, "tag hier = ruhig"),
		(&a, "examine"), (&a, "examine muschel"), (&a, "ex tür"), (&a, "examine hier"),
		(&a, "destroy hier"), (&a, "destroy muschel"), (&a, "destroy stein der weisen"), (&a, "destroy nichts"),
		(&a, "perm Wanderer1 = Player"), (&b, "perm"), (&b, "perm Wanderer3 = Builder"), (&b, "perm niemand = Builder"), (&b, "perm Wanderer1 = Admin"), (&b, "perm wanderer1 = player"), (&a, "dig Gang = gang"),
		(&b, "perm Wanderer1 = builder"), (&b, "perm Wanderer1 = Builder"), (&b, "perm Wanderer4 = Builder"), (&a, "move 5 13"), (&a, "hinab"), (&a, "look"), (&a, "hinauf"), (&b, "tür"), (&g, "create Ding"),
	] { run(&mut w, who, line); }
	run(&mut w, &a, &format!("set truhe/desc = {}", "x".repeat(1001)));
	assert!(said.iter().filter(|r| r.as_str() == "ran").count() > 30 && said.iter().filter(|r| r.starts_with("refused")).count() > 20, "{said:?}");
}

/// The admin moves what stands on cells of its own (builder.ts versetze): a hut with its cells, its inside's record and
/// its door, a bed with its plants, a tree; refused beside the fire, on another's cells, past the room's end, for an unknown
/// id and indoors; for a player the command does not exist.
#[test]
fn moving_things() {
	let mut w = Walk::new("moving", 61, START);
	w.load(false);
	let a = w.player_as(1, "graue-bucht", (5.0, 13.0), true, false);
	let b = w.player_as(2, "graue-bucht", (14.0, 12.0), true, false);
	assert!(w.take(obj! { "type" => "Account", "fields" => obj! { "accountId" => "a-walk2" } }));
	w.write(obj! { "type" => "Account", "fields" => obj! { "accountId" => "a-walk2", "name" => "Wanderer2", "guest" => false, "admin" => true, "perms" => Json::Array(vec![]), "createdAt" => START, "touchedAt" => START } });
	w.write(print("graue-bucht", "h-w", 15.0, 12.0, 2.0, 2.0));
	w.write(obj! { "type" => "Building", "fields" => obj! { "buildId" => "h-w", "plan" => "huette", "name" => "Hütte", "room" => "graue-bucht", "x" => 15.0, "y" => 12.0, "w" => 2.0, "h" => 2.0, "owner" => b.as_str(), "ownerName" => "Wanderer2", "accountId" => "a-walk2", "beaconId" => "feuer-bucht", "points" => 1.0, "by" => obj! {}, "untilWorldMs" => 9e15, "builtAt" => 0.0 } });
	w.write(print("graue-bucht", "bed-w", 20.0, 12.0, 2.0, 2.0));
	w.write(obj! { "type" => "Bed", "fields" => obj! { "bedId" => "bed-w", "room" => "graue-bucht", "x" => 20.0, "y" => 12.0, "w" => 2.0, "h" => 2.0, "owner" => b.as_str(), "ownerName" => "Wanderer2", "accountId" => "a-walk2", "beaconId" => "feuer-bucht", "points" => 1.0, "sponsors" => Json::Array(vec![]),
		"plants" => Json::Array(vec![obj! { "x" => 21.0, "y" => 12.0, "sort" => "strandnelke", "stage" => 1.0, "dueWorldMs" => 9e15 }]), "wateredWorldMs" => START, "weedy" => false, "dueWorldMs" => 9e15, "untilWorldMs" => 9e15, "at" => START } });
	w.write(print("graue-bucht", "tree-w", 3.0, 14.0, 1.0, 1.0));
	w.write(obj! { "type" => "Tree", "fields" => obj! { "treeId" => "tree-w", "sort" => "birke", "room" => "graue-bucht", "x" => 3.0, "y" => 14.0, "w" => 1.0, "h" => 1.0, "owner" => b.as_str(), "ownerName" => "Wanderer2", "accountId" => "a-walk2", "beaconId" => "feuer-bucht", "points" => 1.0, "stage" => 0.0, "dueWorldMs" => 9e15, "at" => START } });
	w.compare("setup");
	let i = std::cell::Cell::new(0);
	let mut said = Vec::new();
	let mut run = |w: &mut Walk, who: &str, line: &str| {
		i.set(i.get() + 1);
		let i = i.get();
		w.at(START + i as f64 * 7_000.0);
		let r = w.cmd(who, line, None);
		eprintln!("{who}: {line} -> {r}");
		w.compare(&format!("{i}: {who} {line} -> {r}"));
		said.push(r);
	};
	for (who, line) in [
		(&a, "versetze h-w 16 12"), (&b, "versetze"), (&b, "versetze h-w"), (&b, "versetze niemand 1 1"), (&b, "versetze h-w 15 12"),
		(&b, "versetze h-w 9 11"), (&b, "versetze h-w 15 15"), (&b, "versetze h-w 19 12"),
		(&b, "betrete"), (&b, "hinaus"), (&b, "versetze h-w 16 12"), (&b, "versetze h-w 17 13"), (&b, "look"),
		(&b, "versetze bed-w 18 12"), (&b, "verschiebe bed-w 21 13"), (&b, "versetze tree-w 4 14"), (&b, "rücke tree-w 3 13"),
		(&b, "move 17 12"), (&b, "betrete"), (&b, "versetze h-w 15 12"), (&b, "hinaus"), (&b, "versetze h-w 15 12"), (&b, "look"),
	] { run(&mut w, who, line); }
	assert!(said.iter().filter(|r| r.as_str() == "ran").count() > 6 && said.iter().filter(|r| r.starts_with("refused")).count() > 5, "{said:?}");
}

/// The world's time at real time `real` (the clock's anchor and rate).
fn world_now(w: &mut Walk, real: f64) -> f64 {
	let clock = w.peek(obj! { "type" => "WorldClock" }).unwrap();
	let c = clock.get("fields").unwrap();
	let n = |k: &str| c.get(k).and_then(Json::as_f64).unwrap();
	n("worldAnchorMs") + (real - n("realAnchorMs")) * n("rate")
}

/// Gardens (garden.ts): digging beds of the three kinds with their refusals, planting by count and by cell, a sponsor
/// watering, the garden tick moving the plants on (and wilting a dry one), the harvest of a flower bed with its crossings,
/// naming a crossing, the community bed's shares, weeding, seeds from the wild flora, the rain barrel and a storm filling it.
#[test]
fn gardening() {
	let mut w = Walk::new("gardening", 46, START);
	w.load(false);
	let a = w.player_as(1, "graue-bucht", (5.0, 13.0), true, false);
	let b = w.player_as(2, "graue-bucht", (7.0, 13.0), true, false);
	let g = w.player(3, "graue-bucht", (6.0, 12.0), true);
	let world = w.w.clone();
	let mut n = 0;
	let mut give = |w: &mut Walk, to: &str, proto: &str, k: usize| { for _ in 0..k { n += 1; w.write(thing(&world, &format!("t-{n}"), proto, to)); } };
	give(&mut w, &a, "spaten", 1);
	give(&mut w, &a, "samen-strandnelke", 4);
	give(&mut w, &a, "samen-duenenrose", 3);
	give(&mut w, &a, "samen-strandkohl", 2);
	give(&mut w, &a, "wasserkanne", 18);
	give(&mut w, &b, "wasserkanne", 17);
	give(&mut w, &b, "samen-moehre", 4);
	give(&mut w, &g, "samen-moehre", 1);
	w.write(obj! { "type" => "Flame", "fields" => obj! { "beaconId" => "feuer-bucht", "until" => 9e15, "litAt" => 0.0 } });
	w.compare("setup");
	let at = std::cell::Cell::new(START);
	let mut said = Vec::new();
	let mut step = 0;
	let mut run = |w: &mut Walk, who: &str, line: &str, later: f64| {
		step += 1;
		at.set(at.get() + 7_000.0 + later);
		w.at(at.get());
		let r = w.cmd(who, line, None);
		eprintln!("{who}: {line} -> {r}");
		w.compare(&format!("{step}: {who} {line} -> {r}"));
		said.push(r);
	};
	for (who, line) in [
		(&g, "umgraben"), (&a, "beet"), (&b, "umgraben"), (&a, "pflanze strandnelke"), (&a, "umgraben zier 30 30"), (&a, "umgraben zier 4 11"), (&a, "beet"), (&a, "beet ansehen 4 11"),
		(&a, "pflanze 2 strandnelken"), (&a, "pflanze samen-duenenrose 5 12"), (&a, "pflanze samen-strandkohl"), (&a, "pflanze 0 strandnelken"), (&a, "pflanze 5 samen-duenenrose"), (&a, "pflanze rose 9 9"), (&a, "pflanze"),
		(&a, "pflanze gibtsnicht"), (&a, "pflanze weizen"), (&a, "pflanze samen-duenenrose ins beet"),
		(&a, "umgraben 7 10"), (&a, "pflanze samen-strandkohl"), (&a, "umgraben gemeinschaft 12 12"), (&a, "beet anlegen gemeinschaft 1 13"), (&a, "umgraben gemeinschaft 10 13"), (&a, "umgraben 11 14"),
		(&g, "pflanze samen-moehre"), (&b, "pflanze 2 samen-moehre"), (&a, "beet"),
		(&a, "pate"), (&a, "pate Wanderer2"), (&a, "pate wanderer2"), (&a, "pate Niemand"), (&a, "pate Wanderer1"), (&a, "pate"), (&a, "pate weg Niemand"),
		(&b, "gieße"), (&g, "gieße"), (&g, "jäte"), (&a, "jäte"), (&a, "ernte"),
	] { run(&mut w, who, line, 0.0); }
	stand(&mut w, 1, "graue-bucht", 12.0, 13.0);
	stand(&mut w, 2, "graue-bucht", 2.0, 12.0);
	for (who, line) in [(&a, "umgraben"), (&a, "pflanze 2 samen-strandkohl"), (&a, "pflanze samen-strandkohl"), (&b, "pflanze 4 samen-moehre"), (&b, "pflanze samen-moehre"), (&b, "beet aufgeben")] { run(&mut w, who, line, 0.0); }
	stand(&mut w, 1, "graue-bucht", 5.0, 13.0);
	// the plants move on (fog slows them): every four hours both water and the tick looks, until the flowers are ripe
	assert_eq!(w.call("gardenTick", None), Json::from(0.0));
	for _ in 0..16 { for (who, line) in [(&a, "gieße"), (&b, "gieße")] { run(&mut w, who, line, 2.0 * 3_600_000.0); } w.call("gardenTick", None); }
	for (who, line) in [(&a, "beet"), (&a, "ernte"), (&b, "ernte"), (&g, "ernte"), (&a, "jäte"), (&a, "inventory")] { run(&mut w, who, line, 0.0); }
	// the digger's share of the community bed
	stand(&mut w, 1, "graue-bucht", 0.0, 12.0);
	for (who, line) in [(&a, "beet"), (&a, "ernte"), (&a, "ernte"), (&a, "gieße"), (&a, "jäte"), (&a, "beet aufgeben"), (&a, "beet aufgeben ja")] { run(&mut w, who, line, 0.0); }
	stand(&mut w, 1, "graue-bucht", 5.0, 13.0);
	// naming crossings (two seeds of one, one of another, in place of what the harvest crossed): one planted before it is
	// named, then one planted named
	while let Some(e) = w.peek(obj! { "type" => "Item", "fields" => obj! { "location" => a.as_str(), "name" => "Kreuzungssamen" } }) { assert!(w.take(obj! { "type" => "Item", "fields" => obj! { "itemId" => e.get("fields").unwrap().get("itemId").cloned().unwrap() } })); }
	for (k, id, color) in [(1, "v-1", "#c0507a"), (2, "v-1", "#c0507a"), (3, "v-2", "#d0a040")] {
		let mut f = thing(&world, &format!("x-{k}"), "samen-strandnelke", &a).get("fields").cloned().unwrap();
		for (key, v) in [("name", Json::from("Kreuzungssamen")), ("aliases", Json::Array(vec![Json::from("kreuzung"), Json::from("kreuzungssamen")])), ("variety", obj! { "id" => id, "name" => "", "color" => color, "breeder" => a.as_str(), "breederName" => "Wanderer1" })] { walk::j_set(&mut f, key, v); }
		w.write(obj! { "type" => "Item", "fields" => f });
	}
	give(&mut w, &a, "wasserkanne", 16);
	for (who, line) in [
		(&a, "benenne"), (&a, "benenne Abendrot"), (&a, "benenne 9 Abendrot"), (&a, "benenne 0 Abendrot"), (&a, "benenne 1 Kohl"), (&a, "benenne 1 x"), (&a, "benenne 1 look"), (&a, "benenne 1 Ab3nd"),
		(&a, "pflanze kreuzungssamen"), (&a, "benenne die kreuzung als 1 abendröte"), (&a, "benenne Abendröte"), (&a, "pflanze abendröte-samen"), (&b, "benenne Tau"), (&a, "benenne   morgen   rot"), (&a, "benenne Neu"), (&a, "benenne #x Neu"), (&a, "benenne #1 Neu"), (&a, "inventory"), (&a, "beet"),
	] { run(&mut w, who, line, 0.0); }
	for _ in 0..16 { run(&mut w, &a, "gieße", 4.0 * 3_600_000.0); w.call("gardenTick", None); }
	for (who, line) in [(&a, "beet"), (&a, "ernte"), (&a, "inventory"), (&a, "pate weg wanderer2"), (&a, "pate weg Wanderer2")] { run(&mut w, who, line, 0.0); }
	stand(&mut w, 1, "graue-bucht", 9.0, 14.0);
	for (who, line) in [(&a, "ernte"), (&a, "beet aufgeben"), (&b, "beet aufgeben ja 1 1"), (&a, "beet aufgeben ja"), (&a, "ernte flur")] { run(&mut w, who, line, 0.0); }
	stand(&mut w, 1, "graue-bucht", 5.0, 13.0);
	// planted again, left dry: the tick wilts it, weeding pulls it
	for (who, line) in [(&a, "pflanze 2 strandnelken"), (&a, "pflanze 3 samen-duenenrose 4 11")] { run(&mut w, who, line, 0.0); }
	run(&mut w, &a, "beet", 30.0 * 3_600_000.0);
	w.call("gardenTick", None);
	run(&mut w, &a, "beet", 30.0 * 3_600_000.0);
	w.call("gardenTick", None);
	for (who, line) in [(&a, "beet"), (&a, "jäte"), (&a, "jäte"), (&a, "beet aufgeben"), (&a, "beet aufgeben ja")] { run(&mut w, who, line, 0.0); }
	// winter: what grows outside stands still until the spring, beside a greenhouse it grows on
	give(&mut w, &a, "samen-strandnelke", 1);
	give(&mut w, &a, "samen-strandkohl", 1);
	run(&mut w, &a, "umgraben zier 4 11", 0.0);
	run(&mut w, &a, "pflanze strandnelke", 0.0);
	stand(&mut w, 1, "graue-bucht", 12.0, 13.0);
	run(&mut w, &a, "pflanze samen-strandkohl", 0.0);
	stand(&mut w, 1, "graue-bucht", 5.0, 13.0);
	w.write(obj! { "type" => "Building", "fields" => obj! { "buildId" => "gh-1", "plan" => "gewaechshaus", "name" => "Gewächshaus", "room" => "graue-bucht", "x" => 6.0, "y" => 10.0, "w" => 2.0, "h" => 2.0, "owner" => "c-walk9", "ownerName" => "Jemand", "accountId" => "a-walk9", "beaconId" => "feuer-bucht", "points" => 1.0, "by" => obj! {}, "untilWorldMs" => 9e15, "builtAt" => 0.0 } });
	run(&mut w, &a, "beet", 24.0 * 3_600_000.0);
	let day = world_now(&mut w, at.get()) / 86_400_000.0;
	w.write(obj! { "type" => "Setting", "fields" => obj! { "key" => "year.days", "value" => day * 1.1 } });
	w.call("gardenTick", None);
	run(&mut w, &a, "beet", 0.0);
	assert!(w.take(obj! { "type" => "Setting", "fields" => obj! { "key" => "year.days" } }));
	// seeds from the wild flora, then again too soon
	for (who, line) in [(&a, "sammle stein"), (&a, "sammle"), (&a, "sammle samen"), (&b, "sammle die samen"), (&b, "sammle saatgut"), (&a, "sammle samen")] { run(&mut w, who, line, 0.0); }
	for (who, line) in [(&a, "sammle samen"), (&b, "sammle samen"), (&a, "sammle"), (&b, "sammle")] { run(&mut w, who, line, 700_000.0); }
	stand(&mut w, 2, "duenen", 3.0, 3.0);
	run(&mut w, &b, "sammle samen", 0.0);
	stand(&mut w, 2, "graue-bucht", 7.0, 13.0);
	// the rain barrel
	let barrel = |water: Option<(f64, f64)>| { let mut f = obj! { "buildId" => "rt-1", "plan" => "regentonne", "name" => "Regentonne", "room" => "graue-bucht", "x" => 8.0, "y" => 14.0, "w" => 1.0, "h" => 1.0, "owner" => "c-walk9", "ownerName" => "Jemand", "accountId" => "a-walk9", "beaconId" => "feuer-bucht", "points" => 1.0, "by" => obj! {}, "untilWorldMs" => 9e15, "builtAt" => 0.0 }; if let Some((x, at)) = water { walk::j_set(&mut f, "water", Json::from(x)); walk::j_set(&mut f, "waterAtWorldMs", Json::from(at)); } obj! { "type" => "Building", "fields" => f } };
	for (who, line) in [(&b, "schöpfe"), (&a, "schöpfe")] { run(&mut w, who, line, 0.0); }
	w.write(barrel(None));
	for (who, line) in [(&b, "schöpfe"), (&b, "schöpfe"), (&b, "schöpfe"), (&b, "inventory")] { run(&mut w, who, line, 0.0); }
	assert!(w.take(obj! { "type" => "Building", "fields" => obj! { "buildId" => "rt-1" } }));
	let now = world_now(&mut w, at.get());
	w.write(barrel(Some((0.0, now - 3_600_000.0))));
	w.call("stormFillsBarrels", Some("vogelklippen"));
	w.call("stormFillsBarrels", None);
	run(&mut w, &b, "schöpfe", 0.0);
	w.call("stormFillsBarrels", Some("graue-bucht"));
	for (who, line) in [(&b, "schöpfe"), (&b, "schöpfe")] { run(&mut w, who, line, 0.0); }
	w.write(obj! { "type" => "Building", "fields" => obj! { "buildId" => "h-1", "plan" => "huette", "name" => "Hütte", "room" => "graue-bucht", "x" => 6.0, "y" => 14.0, "w" => 2.0, "h" => 2.0, "owner" => "c-walk9", "ownerName" => "Jemand", "accountId" => "a-walk9", "beaconId" => "feuer-bucht", "points" => 1.0, "by" => obj! {}, "untilWorldMs" => 9e15, "builtAt" => 0.0 } });
	run(&mut w, &b, "schöpfe", 0.0);
	// a bed nobody tends goes back to grass, and the seed rests go
	run(&mut w, &a, "beet", 15.0 * 86_400_000.0);
	w.call("gardenTick", None);
	run(&mut w, &a, "beet", 0.0);
	assert!(w.take(obj! { "type" => "Flame", "fields" => obj! { "beaconId" => "feuer-bucht" } }));
	run(&mut w, &a, "umgraben 11 10", 0.0);
	assert!(said.iter().filter(|r| r.as_str() == "ran").count() > 25 && said.iter().filter(|r| r.starts_with("refused")).count() > 20, "{said:?}");
	assert!(w.entries_with(r#""Variety""#) + w.entries_with("Kreuzung") >= 1, "nothing crossed");
}

/// Trees (trees.ts): planting the five sorts with their refusals (no spade, no light, a garden seed's name), `baum` and
/// `baum ansehen`, the tree tick moving them on through the days, felling with an axe for logs that are driftwood (a
/// birch sprouting again, an oak freeing its cell), a stranger refused, picking a fruit tree and cutting the willow's
/// rods, and the fruit eaten, pressed and cooked at a hut.
#[test]
fn trees() {
	let mut w = Walk::new("trees", 48, START);
	w.load(false);
	let a = w.player_as(1, "graue-bucht", (5.0, 13.0), true, false);
	let b = w.player_as(2, "graue-bucht", (7.0, 13.0), true, false);
	let world = w.w.clone();
	let mut n = 0;
	let mut give = |w: &mut Walk, to: &str, proto: &str, k: usize| { for _ in 0..k { n += 1; w.write(thing(&world, &format!("t-{n}"), proto, to)); } };
	give(&mut w, &a, "samen-birke", 2);
	give(&mut w, &a, "apfelkern", 1);
	give(&mut w, &a, "birnenkern", 1);
	give(&mut w, &a, "eichel", 1);
	give(&mut w, &a, "weidensteckling", 1);
	give(&mut w, &a, "samen-strandnelke", 1);
	give(&mut w, &b, "axt", 1);
	w.compare("setup");
	let at = std::cell::Cell::new(START);
	let mut said = Vec::new();
	let mut step = 0;
	let mut run = |w: &mut Walk, who: &str, line: &str, later: f64| {
		step += 1;
		at.set(at.get() + 7_000.0 + later);
		w.at(at.get());
		let r = w.cmd(who, line, None);
		eprintln!("{who}: {line} -> {r}");
		w.compare(&format!("{step}: {who} {line} -> {r}"));
		said.push(r);
	};
	// no spade, then no light
	for (who, line) in [(&a, "baum"), (&a, "pflanze birkensamen 4 12"), (&a, "fälle")] { run(&mut w, who, line, 0.0); }
	give(&mut w, &a, "spaten", 1);
	run(&mut w, &a, "pflanze birkensamen 4 12", 0.0);
	w.write(obj! { "type" => "Flame", "fields" => obj! { "beaconId" => "feuer-bucht", "until" => 9e15, "litAt" => 0.0 } });
	for (who, line) in [
		(&a, "pflanze birkensamen 4 12"), (&a, "pflanze birkensamen 4 12"), (&a, "pflanze birkensamen 30 30"), (&a, "pflanze apfelkerne 6 12"), (&a, "pflanze birnenkerne 4 14"),
		(&a, "pflanze eichel 6 14"), (&a, "pflanze weidensteckling 5 11"), (&a, "pflanze strandnelke 3 13"), (&a, "baum"), (&a, "baum ansehen 4 12"), (&b, "baum ansehen 6 12"),
		(&a, "fälle"), (&a, "ernte baum"), (&b, "fälle 4 12"),
	] { run(&mut w, who, line, 0.0); }
	// the days go by; the tree tick moves them on
	for later in [3.0, 30.0, 30.0, 60.0, 60.0] {
		run(&mut w, &a, "baum", later * 86_400_000.0);
		w.call("treeTick", None);
	}
	for (who, line) in [(&a, "baum"), (&b, "fälle 4 12"), (&b, "ernte baum"), (&a, "ernte baum"), (&a, "ernte"), (&a, "ernte weide"), (&a, "inventory")] { run(&mut w, who, line, 0.0); }
	stand(&mut w, 2, "graue-bucht", 5.0, 12.0);
	give(&mut w, &a, "stein", 1);
	give(&mut w, &a, "tangseil", 1);
	for (who, line) in [(&b, "fälle 4 12"), (&a, "craft axt")] { run(&mut w, who, line, 0.0); }
	give(&mut w, &a, "axt", 1);
	for (who, line, later) in [(&a, "fälle 4 12", 0.0), (&a, "fälle eiche", 0.0), (&a, "fälle eiche", 1_200_000.0), (&a, "fälle 6 14", 1_200_000.0), (&a, "craft axt", 0.0), (&a, "baum", 0.0), (&a, "inventory", 0.0)] { run(&mut w, who, line, later); }
	// fruit eaten, pressed and cooked at a hut
	w.write(obj! { "type" => "Building", "fields" => obj! { "buildId" => "h-1", "plan" => "huette", "name" => "Hütte", "room" => "graue-bucht", "x" => 8.0, "y" => 12.0, "w" => 2.0, "h" => 2.0, "owner" => "c-walk9", "ownerName" => "Jemand", "accountId" => "a-walk9", "beaconId" => "feuer-bucht", "points" => 1.0, "by" => obj! {}, "untilWorldMs" => 9e15, "builtAt" => 0.0 } });
	give(&mut w, &a, "apfel", 7);
	give(&mut w, &a, "birne", 3);
	give(&mut w, &a, "wasserkanne", 3);
	stand(&mut w, 1, "graue-bucht", 7.0, 12.0);
	for (who, line) in [(&a, "iss apfel"), (&a, "craft apfelsaft"), (&a, "craft apfelkompott"), (&a, "craft birnensaft"), (&a, "inventory")] { run(&mut w, who, line, 0.0); }
	// later again: fruit ripe once more, sprouts grown
	run(&mut w, &a, "baum", 90.0 * 86_400_000.0);
	w.call("treeTick", None);
	w.call("treeTick", None);
	for (who, line) in [(&a, "baum"), (&a, "ernte birnbaum")] { run(&mut w, who, line, 0.0); }
	// the trees count towards the island's stock, and eight of an account are the limit in a place: eight in another place
	// of the island do not stand in the way, eight here do
	run(&mut w, &a, "epoche", 0.0);
	w.call("epochTick", None);
	for i in 0..8 { w.write(obj! { "type" => "Tree", "fields" => obj! { "treeId" => format!("far-{i}"), "sort" => "birke", "room" => "klippenpfad", "x" => i as f64, "y" => 1.0, "w" => 1.0, "h" => 1.0, "owner" => a.as_str(), "ownerName" => "Wanderer1", "accountId" => "a-walk1", "beaconId" => "feuer-bucht", "points" => 1.0, "stage" => 0.0, "dueWorldMs" => 9e15, "at" => 0.0 } }); }
	for i in 0..8 { w.write(obj! { "type" => "Tree", "fields" => obj! { "treeId" => format!("near-{i}"), "sort" => "birke", "room" => "graue-bucht", "x" => i as f64, "y" => 1.0, "w" => 1.0, "h" => 1.0, "owner" => a.as_str(), "ownerName" => "Wanderer1", "accountId" => "a-walk1", "beaconId" => "feuer-bucht", "points" => 1.0, "stage" => 0.0, "dueWorldMs" => 9e15, "at" => 0.0 } }); }
	w.write(thing(&world, "t-limit", "samen-birke", &a));
	for line in ["pflanze birkensamen", "epoche"] { run(&mut w, &a, line, 0.0); }
	assert!(said[said.len() - 2].contains("Bäume pflanzt niemand an einem Ort"), "{:?}", said[said.len() - 2]);
	assert!(said.iter().filter(|r| r.as_str() == "ran").count() > 15, "{said:?}");
	assert!(w.entries_with(r#""Tree""#) >= 2, "no trees");
}

/// Planks (trees.ts, trade.ts craft, sweep.ts, food.ts, build.ts, wild.ts): a log makes a whole plank while a driftwood
/// recipe takes real driftwood first; the barrel, the crate, the table and the shutters made at a workshop; a plank fence;
/// a barrel and a crate keeping things fresh in a chest once, shutters holding a lapsed building, a meal at the table inside.
#[test]
fn planks() {
	let mut w = Walk::new("planks", 49, START);
	w.load(false);
	let a = w.player_as(1, "graue-bucht", (5.0, 13.0), true, false);
	let world = w.w.clone();
	let mut n = 0;
	let mut give = |w: &mut Walk, to: &str, proto: &str, k: usize| { for _ in 0..k { n += 1; w.write(thing(&world, &format!("t-{n}"), proto, to)); } };
	// logs as spawn writes them: driftwood, of a log
	for i in 0..3 {
		let mut f = thing(&w.w, &format!("log-{i}"), "scheit", &a).get("fields").cloned().unwrap();
		walk::j_set(&mut f, "proto", Json::from("treibholz"));
		walk::j_set(&mut f, "icon", Json::from("items/scheit.png"));
		walk::j_set(&mut f, "of", Json::from("scheit"));
		w.write(obj! { "type" => "Item", "fields" => f });
	}
	give(&mut w, &a, "treibholz", 2);
	give(&mut w, &a, "muschelmesser", 6);
	let building = |id: &str, plan: &str, name: &str, x: f64, y: f64, ww: f64, hh: f64, owner: u32, until: f64| obj! { "type" => "Building", "fields" => obj! { "buildId" => id, "plan" => plan, "name" => name, "room" => "graue-bucht", "x" => x, "y" => y, "w" => ww, "h" => hh, "owner" => format!("c-walk{owner}"), "ownerName" => format!("Wanderer{owner}"), "accountId" => format!("a-walk{owner}"), "beaconId" => "feuer-bucht", "points" => 1.0, "by" => obj! {}, "untilWorldMs" => until, "builtAt" => 0.0 } };
	w.write(building("w-1", "werkstatt", "Werkstatt", 4.0, 10.0, 3.0, 2.0, 9, 9e15));
	w.write(building("h-1", "huette", "Hütte", 8.0, 14.0, 2.0, 2.0, 1, 9e15));
	w.write(obj! { "type" => "Flame", "fields" => obj! { "beaconId" => "feuer-bucht", "until" => 9e15, "litAt" => 0.0 } });
	w.compare("setup");
	let at = std::cell::Cell::new(START);
	let mut said = Vec::new();
	let mut step = 0;
	let mut run = |w: &mut Walk, who: &str, line: &str, later: f64| {
		step += 1;
		at.set(at.get() + 7_000.0 + later);
		w.at(at.get());
		let r = w.cmd(who, line, None);
		eprintln!("{who}: {line} -> {r}");
		w.compare(&format!("{step}: {who} {line} -> {r}"));
		said.push(r);
	};
	for (who, line) in [(&a, "craft scheitbohle"), (&a, "craft hier")] { run(&mut w, who, line, 0.0); }
	stand(&mut w, 1, "graue-bucht", 5.0, 12.0);
	for (who, line) in [(&a, "craft hier"), (&a, "craft bohle"), (&a, "inventory"), (&a, "craft 2 scheitbohle"), (&a, "craft scheitbohle"), (&a, "craft bohle"), (&a, "inventory")] { run(&mut w, who, line, 0.0); }
	give(&mut w, &a, "bohle", 13);
	give(&mut w, &a, "tauwerk", 1);
	give(&mut w, &a, "tangseil", 2);
	for (who, line) in [(&a, "craft fass"), (&a, "craft obstkiste"), (&a, "craft tisch"), (&a, "craft fensterlaeden"), (&a, "craft fass"), (&a, "inventory")] { run(&mut w, who, line, 0.0); }
	// a plank fence round a bed: without driftwood and rope, two planks
	give(&mut w, &a, "spaten", 1);
	give(&mut w, &a, "bohle", 2);
	for (who, line) in [(&a, "umgraben 6 13"), (&a, "zäune"), (&a, "zäune"), (&a, "beet")] { run(&mut w, who, line, 0.0); }
	// in the chests: a barrel and a crate keep things once, shutters hold a lapsed building, a table sates longer inside
	let due = |w: &Walk, id: &str, proto: &str, at: &str| { let mut f = thing(&w.w, id, proto, at).get("fields").cloned().unwrap(); walk::j_set(&mut f, "turns", Json::Bool(true)); walk::j_set(&mut f, "turnsAtMs", Json::from(1.0)); obj! { "type" => "Item", "fields" => f } };
	for (id, proto, chest) in [("k-fass", "fass", "h-1"), ("k-tisch", "tisch", "h-1"), ("k-kiste", "obstkiste", "w-1")] { w.write(thing(&w.w.clone(), id, proto, chest)); }
	for (id, proto, chest) in [("d-1", "apfelsaft", "h-1"), ("d-2", "schweinefleisch", "h-1"), ("d-3", "apfel", "h-1"), ("d-4", "apfel", "w-1"), ("d-5", "apfelsaft", "w-1"), ("d-6", "apfelsaft", a.as_str())] { let t = due(&w, id, proto, chest); w.write(t); }
	w.write(building("h-2", "huette", "Hütte", 11.0, 14.0, 2.0, 2.0, 9, 1.0));
	w.write(thing(&w.w.clone(), "k-laden", "fensterlaeden", "h-2"));
	w.write(building("h-3", "huette", "Hütte", 13.0, 10.0, 2.0, 2.0, 9, 1.0));
	w.compare("before the sweep");
	w.tick("sweep");
	w.compare("after the sweep");
	assert!(w.entries_with(r#""kept":true"#) >= 2, "nothing kept");
	w.tick("sweep");
	w.compare("after the second sweep");
	give(&mut w, &a, "apfel", 2);
	stand(&mut w, 1, "graue-bucht", 7.0, 14.0);
	for (who, line) in [(&a, "iss apfel"), (&a, "betrete"), (&a, "iss apfel"), (&a, "look")] { run(&mut w, who, line, 0.0); }
	assert!(said.iter().filter(|r| r.as_str() == "ran").count() > 12, "{said:?}");
}

/// Fields (field.ts): staking one out with its refusals, choosing the crop, seed and work points with their rests, an open
/// field with a helper, the field tick ripening it, fertiliser, the harvest's shares over many hands, tired soil after the
/// same crop again, a crop left too late and lost, sowing from `pflanze`, and giving a field up.
#[test]
fn farming() {
	let mut w = Walk::new("farming", 47, START);
	w.load(false);
	let a = w.player_as(1, "graue-bucht", (5.0, 13.0), true, false);
	let b = w.player_as(2, "graue-bucht", (4.0, 12.0), true, false);
	let g = w.player(3, "graue-bucht", (6.0, 12.0), true);
	let world = w.w.clone();
	let mut n = 0;
	let mut give = |w: &mut Walk, to: &str, proto: &str, k: usize| { for _ in 0..k { n += 1; w.write(thing(&world, &format!("t-{n}"), proto, to)); } };
	give(&mut w, &a, "weizen", 6);
	give(&mut w, &b, "weizen", 2);
	give(&mut w, &a, "knochenmehl", 3);
	w.write(obj! { "type" => "Flame", "fields" => obj! { "beaconId" => "feuer-bucht", "until" => 9e15, "litAt" => 0.0 } });
	w.compare("setup");
	let at = std::cell::Cell::new(START);
	let mut said = Vec::new();
	let mut step = 0;
	let mut run = |w: &mut Walk, who: &str, line: &str, later: f64| {
		step += 1;
		at.set(at.get() + 7_000.0 + later);
		w.at(at.get());
		let r = w.cmd(who, line, None);
		eprintln!("{who}: {line} -> {r}");
		w.compare(&format!("{step}: {who} {line} -> {r}"));
		said.push(r);
	};
	for (who, line) in [(&a, "flur"), (&g, "flur anlegen"), (&a, "flur anlegen"), (&a, "bestelle"), (&a, "pflanze weizen"), (&a, "pflanze gerste")] { run(&mut w, who, line, 0.0); }
	w.write(obj! { "type" => "Epoch", "fields" => obj! { "island" => "Graue Insel", "epoch" => 2.0, "points" => 100.0, "at" => START } });
	run(&mut w, &a, "flur anlegen", 0.0);
	give(&mut w, &a, "spaten", 1);
	for (who, line) in [
		(&a, "flur anlegen 30 30"), (&a, "flur anlegen 3 12"), (&a, "flur anlegen"), (&a, "flur"), (&a, "flur ansehen 4 13"), (&a, "flur ansehen 20 2"), (&b, "bestelle weizen"), (&b, "flur offen"),
		(&a, "bestelle"), (&a, "bestelle gibtsnicht"), (&a, "bestelle mit weizen"), (&a, "bestelle gerste"), (&a, "bestelle weizen"), (&a, "flur"), (&a, "flur offen"), (&b, "bestelle weizen"), (&b, "bestelle"),
		(&a, "dünge"), (&a, "ernte"), (&a, "ernte flur"),
	] { run(&mut w, who, line, 0.0); }
	for (who, line) in [(&a, "bestelle"), (&a, "bestelle"), (&a, "flur"), (&a, "dünge"), (&a, "ernte"), (&a, "bestelle")] { run(&mut w, who, line, 3_600_000.0); }
	// ripening, fertiliser, then the harvest in many hands
	assert_eq!(w.call("fieldTick", None), Json::from(0.0));
	run(&mut w, &a, "dünge", 0.0);
	run(&mut w, &a, "dünge", 0.0);
	run(&mut w, &a, "flur", 150.0 * 3_600_000.0);
	w.call("fieldTick", None);
	for (who, line) in [(&a, "flur"), (&a, "dünge"), (&a, "bestelle"), (&a, "ernte"), (&b, "ernte"), (&g, "ernte"), (&a, "ernte"), (&a, "flur zu"), (&b, "ernte"), (&a, "flur offen")] { run(&mut w, who, line, 0.0); }
	for _ in 0..4 { for (who, line) in [(&a, "ernte flur"), (&b, "ernte")] { run(&mut w, who, line, 2_000_000.0); } }
	for (who, line) in [(&a, "flur"), (&a, "inventory"), (&b, "inventory")] { run(&mut w, who, line, 2_000_000.0); }
	// the same group again (barley after wheat): the soil is tired; then it is left too late and lost
	give(&mut w, &a, "gerste", 1);
	for (who, line) in [(&b, "bestelle gerste"), (&a, "dünge"), (&a, "pflanze gerste"), (&a, "ernte"), (&a, "dünge")] { run(&mut w, who, line, 0.0); }
	for (who, line) in [(&a, "bestelle"), (&a, "bestelle")] { run(&mut w, who, line, 3_600_000.0); }
	give(&mut w, &a, "gerste", 3);
	for (who, line) in [(&a, "bestelle"), (&a, "flur"), (&a, "dünge")] { run(&mut w, who, line, 0.0); }
	run(&mut w, &a, "flur", 150.0 * 3_600_000.0);
	w.call("fieldTick", None);
	run(&mut w, &a, "flur", 0.0);
	run(&mut w, &a, "ernte", 0.0);
	run(&mut w, &a, "flur", 50.0 * 3_600_000.0);
	w.call("fieldTick", None);
	for (who, line) in [(&a, "flur"), (&a, "ernte"), (&b, "ernte")] { run(&mut w, who, line, 2_000_000.0); }
	run(&mut w, &a, "flur", 50.0 * 3_600_000.0);
	w.call("fieldTick", None);
	for (who, line) in [(&a, "flur"), (&b, "flur aufgeben"), (&a, "flur zu"), (&a, "flur aufgeben"), (&a, "flur aufgeben ja"), (&a, "flur"), (&a, "pflanze weizen")] { run(&mut w, who, line, 0.0); }
	// one nobody works goes back to grass
	run(&mut w, &a, "flur anlegen", 0.0);
	run(&mut w, &a, "flur", 15.0 * 86_400_000.0);
	w.call("fieldTick", None);
	run(&mut w, &a, "flur", 0.0);
	assert!(said.iter().filter(|r| r.as_str() == "ran").count() > 25 && said.iter().filter(|r| r.starts_with("refused")).count() > 15, "{said:?}");
	assert!(w.entries_with("ist eingebracht") >= 1, "nothing was brought in");
	// an empty point on the tired, overripe field says why: the yield was smaller than the work
	assert!(w.entries_with("der ausgelaugte Boden gab nur") >= 1, "no empty point said why");
}

/// Animals (animals.ts): a coop with its refusals (the kind, its house, the epoch, full), feeding by anyone, yields
/// counted on lazily and collected (also through `sammle eier`), a young one born, taking them out, slaughtering in
/// the coop and at the butcher's shop with the knife wearing, and a dog and a cat keeping watch at a building.
#[test]
fn keeping_animals() {
	let mut w = Walk::new("keeping_animals", 53, START);
	w.load(false);
	let a = w.player_as(1, "graue-bucht", (5.0, 13.0), true, false);
	let b = w.player_as(2, "graue-bucht", (7.0, 13.0), true, false);
	let g = w.player(3, "graue-bucht", (6.0, 13.0), true);
	let world = w.w.clone();
	let mut n = 0;
	let mut give = |w: &mut Walk, to: &str, proto: &str, k: usize| { for _ in 0..k { n += 1; w.write(thing(&world, &format!("t-{n}"), proto, to)); } };
	for (p, k) in [("huhn", 4), ("kueken", 1), ("schaf", 1), ("rind", 1), ("hund", 1), ("katze", 1), ("weizen", 12), ("kohl", 4), ("ei", 2), ("stein", 1)] { give(&mut w, &a, p, k); }
	give(&mut w, &b, "kohl", 3);
	for p in ["huhn", "schaf", "ziege"] { give(&mut w, &b, p, 1); }
	give(&mut w, &b, "milch", 2);
	for (id, to, wear) in [("k-1", &a, 4.0), ("k-2", &b, 2.0)] { let mut f = thing(&world, id, "muschelmesser", to).get("fields").cloned().unwrap(); walk::j_set(&mut f, "wear", Json::from(wear)); w.write(obj! { "type" => "Item", "fields" => f }); }
	let building = |id: &str, plan: &str, name: &str, x: f64, y: f64, owner: usize| obj! { "type" => "Building", "fields" => obj! { "buildId" => id, "plan" => plan, "name" => name, "room" => "graue-bucht", "x" => x, "y" => y, "w" => 2.0, "h" => 2.0, "owner" => format!("c-walk{owner}"), "ownerName" => format!("Wanderer{owner}"), "accountId" => format!("a-walk{owner}"), "beaconId" => "feuer-bucht", "points" => 1.0, "by" => obj! {}, "untilWorldMs" => 9e15, "builtAt" => 0.0 } };
	w.compare("setup");
	let at = std::cell::Cell::new(START);
	let mut said = Vec::new();
	let mut step = 0;
	let mut run = |w: &mut Walk, who: &str, line: &str, later: f64| {
		step += 1;
		at.set(at.get() + 7_000.0 + later);
		w.at(at.get());
		let r = w.cmd(who, line, None);
		eprintln!("{who}: {line} -> {r}");
		w.compare(&format!("{step}: {who} {line} -> {r}"));
		said.push(r);
	};
	for (who, line) in [(&a, "stall"), (&a, "füttere"), (&a, "einsammeln"), (&a, "wache"), (&a, "schlachte")] { run(&mut w, who, line, 0.0); }
	w.write(building("s-1", "huehnerstall", "Hühnerstall", 5.0, 11.0, 1));
	w.write(building("h-1", "huette", "Hütte", 2.0, 13.0, 1));
	w.write(building("p-2", "gehege", "Gehege", 9.0, 12.0, 2));
	let day = 86_400_000.0;
	for (who, line) in [
		(&a, "stall"), (&b, "stall"), (&g, "einstallen"), (&a, "einstallen gibtsnicht"), (&a, "einstallen rind"), (&a, "einstallen schaf"), (&a, "einstallen kueken"), (&a, "stall"), (&a, "einstallen"), (&a, "einstallen ein huhn"), (&a, "einstallen huhn"), (&a, "stall"),
		(&b, "einstallen huhn"), (&b, "ausstallen"), (&a, "einsammeln"), (&a, "sammle eier"), (&b, "einsammeln"), (&a, "ausstallen"), (&a, "füttere ei"), (&a, "füttere stein"), (&a, "füttere 2 weizen"), (&a, "füttere"), (&a, "füttere kohl"), (&a, "stall"), (&g, "stall"),
	] { run(&mut w, who, line, 0.0); }
	for (who, line) in [(&a, "stall"), (&a, "sammle die eier"), (&a, "einsammeln"), (&b, "füttere die hühner mit kohl"), (&a, "stall")] { run(&mut w, who, line, day); }
	for (who, line) in [(&a, "stall"), (&a, "einsammeln"), (&a, "füttere alle weizen"), (&b, "füttere"), (&a, "stall")] { run(&mut w, who, line, 3.0 * day); }
	for (who, line) in [(&a, "stall"), (&a, "einsammeln"), (&a, "füttere"), (&a, "stall")] { run(&mut w, who, line, 2.5 * day); }
	for (who, line) in [(&a, "stall"), (&a, "einsammeln"), (&a, "schlachte hund"), (&a, "schlachte schaf"), (&a, "schlachte das huhn"), (&a, "schlachte"), (&a, "schlachte"), (&a, "schlachte"), (&b, "schlachte"), (&a, "inventory")] { run(&mut w, who, line, 2.0 * day); }
	for (who, line) in [(&a, "ausstallen kueken"), (&a, "ausstallen"), (&a, "stall"), (&a, "ausstallen"), (&a, "ausstallen"), (&a, "ausstallen"), (&a, "stall"), (&a, "füttere")] { run(&mut w, who, line, 0.0); }
	give(&mut w, &a, "huhn", 3);
	for _ in 0..7 { run(&mut w, &a, "einstallen huhn", 0.0); }
	run(&mut w, &a, "stall", 0.0);
	// the pen of another and the guards
	stand(&mut w, 2, "graue-bucht", 8.0, 13.0);
	for (who, line) in [(&b, "stall"), (&b, "einstallen huhn"), (&b, "einstallen schaf"), (&b, "einstallen ziege"), (&b, "füttere"), (&b, "füttere 1 kohl"), (&b, "stall"), (&b, "wache"), (&a, "wache")] { run(&mut w, who, line, 0.0); }
	// a day at a time: with several kinds and none named it asks which, before it takes anything; a count or "alle"
	// feeds ahead
	give(&mut w, &b, "tang", 6);
	give(&mut w, &b, "hafer", 2);
	for (who, line) in [(&b, "füttere"), (&b, "füttere 2"), (&b, "füttere tang"), (&b, "inventory"), (&b, "füttere 1 hafer"), (&b, "füttere alle tang"), (&b, "füttere alle"), (&b, "stall")] { run(&mut w, who, line, day); }
	w.write(building("h-2", "huette", "Hütte", 4.0, 15.0, 1));
	stand(&mut w, 1, "graue-bucht", 3.0, 15.0);
	stand(&mut w, 2, "graue-bucht", 4.0, 14.0);
	give(&mut w, &a, "brot", 1);
	for (who, line) in [(&a, "ausstallen hund"), (&a, "füttere katze"), (&a, "einstallen hund"), (&a, "einstallen katze"), (&a, "wache"), (&a, "füttere katze stein"), (&b, "füttere katze"), (&a, "füttere hund stein"), (&a, "füttere hund 1 ei"), (&a, "füttere den hund mit 1 ei"), (&a, "füttere hund"), (&a, "füttere hund brot"), (&a, "füttere hund alle"), (&a, "füttere hund"), (&a, "füttere"), (&b, "füttere hund"), (&a, "wache"), (&a, "schlachte hund"), (&a, "ausstallen katze"), (&a, "ausstallen hund"), (&a, "ausstallen hund")] { run(&mut w, who, line, 0.0); }
	// at the butcher's shop with an animal carried
	w.write(building("m-1", "metzgerei", "Metzgerei", 12.0, 13.0, 9));
	stand(&mut w, 1, "graue-bucht", 12.0, 12.0);
	for (who, line) in [(&a, "schlachte hund"), (&a, "schlachte ziege"), (&a, "schlachte"), (&a, "schlachte huhn"), (&a, "schlachte"), (&a, "schlachte"), (&a, "schlachte"), (&a, "inventory")] { run(&mut w, who, line, 0.0); }
	// beside two hives and a coop: a line with a building's cell (a menu entry, " @x,y") is for that one, no neighbour
	// stands in; a cell with none of them is refused; talk keeps its words
	w.write(building("b-1", "bienenstock", "Bienenstock", 14.0, 16.0, 1));
	w.write(building("b-2", "bienenstock", "Bienenstock", 17.0, 16.0, 1));
	w.write(building("s-2", "huehnerstall", "Hühnerstall", 15.0, 18.0, 1));
	stand(&mut w, 1, "graue-bucht", 16.0, 17.0);
	for (p, k) in [("bienenvolk", 3), ("strandnelke", 2), ("huhn", 1), ("weizen", 2), ("treibholz", 4), ("tangseil", 2)] { give(&mut w, &a, p, k); }
	for (who, line) in [
		(&a, "einstallen bienenvolk @17,16"), (&a, "einstallen bienenvolk @14,16"), (&a, "einstallen bienenvolk @18,17"), (&a, "füttere @15,18"), (&a, "einstallen huhn @14,16"), (&a, "einstallen huhn @16,19"),
		(&a, "füttere @17,16"), (&a, "füttere @15,18"), (&a, "stall @14,16"), (&a, "stall @15,18"), (&a, "stall"), (&a, "ausstallen @14,16"), (&a, "repariere @15,18"), (&a, "repariere @17,16"),
		(&a, "füttere @3,3"), (&a, "stall @3,3"), (&a, "zäune @15,18"), (&a, "einsammeln 17 16"), (&a, "sag hallo @1,2"), (&a, "füttere"),
	] { run(&mut w, who, line, 0.0); }
	// what lies ready stays when animals leave, goes along with the last one and with the house torn down
	let with_herd = |b: Json, herd: Json| { let mut f = b.get("fields").cloned().unwrap(); walk::j_set(&mut f, "herd", herd); obj! { "type" => "Building", "fields" => f } };
	w.write(with_herd(building("t-1", "fischteich", "Fischteich", 22.0, 10.0, 1), obj! { "kind" => "forelle", "fedUntilWorldMs" => 0, "atWorldMs" => 0, "goods" => 9.4, "bred" => 0.0 }));
	give(&mut w, "t-1", "setzforelle", 3);
	stand(&mut w, 1, "graue-bucht", 21.0, 11.0);
	for line in ["stall", "ausstallen", "stall", "ausstallen", "einsammeln", "ausstallen", "stall", "inventory"] { run(&mut w, &a, line, 0.0); }
	w.write(with_herd(building("b-9", "bienenstock", "Bienenstock", 20.0, 11.0, 1), obj! { "kind" => "biene", "fedUntilWorldMs" => 0, "atWorldMs" => 0, "goods" => 4.0, "bred" => 0.0 }));
	give(&mut w, "b-9", "bienenvolk", 1);
	for line in ["stall @20,11", "abriss bienenstock", "inventory"] { run(&mut w, &a, line, 0.0); }
	// a pen with only a young one in it is a pen of its kind: no other kind goes in
	w.write(building("p-9", "gehege", "Gehege", 20.0, 14.0, 1));
	stand(&mut w, 1, "graue-bucht", 19.0, 14.0);
	give(&mut w, &a, "ferkel", 1);
	give(&mut w, &a, "ziege", 1);
	for line in ["einstallen ferkel", "einstallen ziege", "stall"] { run(&mut w, &a, line, 0.0); }
	assert!(w.peek(obj! { "type" => "Item", "fields" => obj! { "proto" => "ziege", "location" => "p-9" } }).is_none(), "a goat among the piglets");
	assert!(w.peek(obj! { "type" => "Item", "fields" => obj! { "proto" => "ferkel", "location" => "p-9" } }).is_some(), "the piglet is not in the pen");
	// the rates of big (life 24, decay 1): a food is a real day for a herd and a dog alike
	let real = at.get();
	let mut clock = w.peek(obj! { "type" => "WorldClock" }).unwrap().get("fields").cloned().unwrap();
	let n = |k: &str| clock.get(k).and_then(Json::as_f64);
	let life = n("worldAnchorMs").unwrap() + (real - n("realAnchorMs").unwrap()) * n("rate").unwrap();
	let decay = n("decayAnchorMs").map_or(life, |d| d + (real - n("realAnchorMs").unwrap()) * n("decayRate").unwrap());
	assert!(w.take(obj! { "type" => "WorldClock" }));
	for (k, v) in [("worldAnchorMs", life), ("decayAnchorMs", decay), ("realAnchorMs", real), ("rate", 24.0), ("decayRate", 1.0)] { walk::j_set(&mut clock, k, Json::from(v)); }
	w.write(obj! { "type" => "WorldClock", "fields" => clock });
	w.write(building("s-3", "huehnerstall", "Hühnerstall", 19.0, 12.0, 1));
	give(&mut w, &a, "huhn", 2);
	give(&mut w, &a, "weizen", 8);
	give(&mut w, &a, "hund", 1);
	give(&mut w, &a, "ei", 2);
	for line in ["einstallen huhn @19,12", "einstallen huhn @19,12", "füttere @19,12", "stall @19,12", "füttere alle weizen @19,12", "füttere weizen @19,12", "stall @19,12", "einstallen hund @19,12", "füttere hund ei", "füttere hund ei", "wache"] { run(&mut w, &a, line, 0.0); }
	// a herd's food keeps it a real day, as a dog's does: no second time is told
	assert_eq!(w.entries_with("(echt "), 0, "the times told are real ones");
	assert!(said.iter().filter(|r| r.as_str() == "ran").count() > 25 && said.iter().filter(|r| r.starts_with("refused")).count() > 20, "{said:?}");
}

/// The wild from the fog (wild.ts): hares at a bed, a deer at a field, a fox at a coop, mice at a chest and gulls at a
/// smokehouse coming in a room in fog and eating, scared off (`scheuche` with its refusals), fences round the bed, the
/// field and the coop (`zäune`), a mousetrap and a net, a scarecrow and fed guards keeping them off.
#[test]
fn the_wild() {
	let mut w = Walk::new("the_wild", 54, START);
	w.load(false);
	let a = w.player_as(1, "graue-bucht", (5.0, 13.0), true, false);
	let b = w.player_as(2, "graue-bucht", (7.0, 13.0), true, false);
	let g = w.player(3, "graue-bucht", (6.0, 12.0), true);
	let world = w.w.clone();
	let mut n = 0;
	let mut give = |w: &mut Walk, to: &str, proto: &str, k: usize| { for _ in 0..k { n += 1; w.write(thing(&world, &format!("t-{n}"), proto, to)); } };
	for (p, k) in [("spaten", 1), ("samen-strandnelke", 4), ("samen-duenenrose", 3), ("wasserkanne", 22), ("weizen", 6), ("huhn", 4), ("treibholz", 1), ("tangseil", 1)] { give(&mut w, &a, p, k); }
	give(&mut w, &b, "samen-strandkohl", 3);
	give(&mut w, &b, "spaten", 1);
	give(&mut w, &b, "wasserkanne", 22);
	let building = |id: &str, plan: &str, name: &str, x: f64, y: f64, sz: (f64, f64), owner: usize| obj! { "type" => "Building", "fields" => obj! { "buildId" => id, "plan" => plan, "name" => name, "room" => "graue-bucht", "x" => x, "y" => y, "w" => sz.0, "h" => sz.1, "owner" => format!("c-walk{owner}"), "ownerName" => format!("Wanderer{owner}"), "accountId" => format!("a-walk{owner}"), "beaconId" => "feuer-bucht", "points" => 1.0, "by" => obj! {}, "untilWorldMs" => 9e15, "builtAt" => 0.0 } };
	w.write(obj! { "type" => "Flame", "fields" => obj! { "beaconId" => "feuer-bucht", "until" => 9e15, "litAt" => 0.0 } });
	w.write(obj! { "type" => "Epoch", "fields" => obj! { "island" => "Graue Insel", "epoch" => 2.0, "points" => 100.0, "at" => START } });
	w.write(building("s-1", "huehnerstall", "Hühnerstall", 5.0, 11.0, (2.0, 1.0), 1));
	w.write(building("h-1", "huette", "Hütte", 9.0, 12.0, (2.0, 2.0), 2));
	w.write(building("r-1", "raeucherei", "Räucherei", 12.0, 13.0, (2.0, 2.0), 1));
	for (p, k) in [("weizen", 4), ("brot", 1)] { give(&mut w, "h-1", p, k); }
	give(&mut w, "r-1", "fisch", 4);
	w.compare("setup");
	let at = std::cell::Cell::new(START);
	let mut said = Vec::new();
	let mut step = 0;
	let mut run = |w: &mut Walk, who: &str, line: &str, later: f64| {
		step += 1;
		at.set(at.get() + 7_000.0 + later);
		w.at(at.get());
		let r = w.cmd(who, line, None);
		eprintln!("{who}: {line} -> {r}");
		w.compare(&format!("{step}: {who} {line} -> {r}"));
		said.push(r);
	};
	// nothing to scare, nothing to fence; then two beds (the second by a scarecrow), a field and the coop's hens
	for (who, line) in [(&a, "scheuche"), (&a, "scheuche hase"), (&a, "scheuche gibtsnicht"), (&a, "zäune"), (&a, "umgraben 4 13"), (&a, "pflanze 3 strandnelken"), (&b, "umgraben 7 14"), (&b, "pflanze 3 samen-strandkohl")] { run(&mut w, who, line, 0.0); }
	w.write(building("v-1", "vogelscheuche", "Vogelscheuche", 9.0, 15.0, (1.0, 1.0), 2));
	stand(&mut w, 1, "graue-bucht", 5.0, 12.0);
	for _ in 0..3 { run(&mut w, &a, "einstallen huhn", 0.0); }
	stand(&mut w, 1, "graue-bucht", 2.0, 9.0);
	for (who, line) in [(&a, "flur anlegen"), (&a, "flur"), (&a, "bestelle weizen")] { run(&mut w, who, line, 0.0); }
	for _ in 0..3 { run(&mut w, &a, "bestelle", 3_600_000.0); }
	run(&mut w, &a, "flur", 0.0);
	// dunged: what a deer leaves is still the richer harvest
	give(&mut w, &a, "knochenmehl", 2);
	for line in ["dünge", "flur"] { run(&mut w, &a, line, 0.0); }
	stand(&mut w, 1, "graue-bucht", 5.0, 13.0);
	stand(&mut w, 3, "graue-bucht", 22.0, 8.0);
	// the fog comes; the wild with it, every twenty minutes through a night, with someone scaring off what comes now
	// and then (and one too far away to)
	w.write(obj! { "type" => "Fog", "fields" => obj! { "room" => "graue-bucht", "level" => 3.0 } });
	let mut got = (0.0, 0.0);
	let tick = |w: &mut Walk, got: &mut (f64, f64)| { let r = w.call("wildTick", None); eprintln!("wildTick -> {}", r.to_json_text()); got.0 += r.get("came").and_then(Json::as_f64).unwrap(); got.1 += r.get("ate").and_then(Json::as_f64).unwrap(); };
	for i in 0..60 {
		run(&mut w, &g, "look", 20.0 * 60_000.0);
		tick(&mut w, &mut got);
		if i % 6 == 2 { for line in ["scheuche den hasen weg", "scheuche reh", "scheuche die maus fort", "scheuche möwe", "scheuche fuchs", "scheuche"] { run(&mut w, &a, line, 0.0); } }
		if i % 7 == 4 { run(&mut w, &g, "scheuche alle", 0.0); }
		if i % 3 == 0 { run(&mut w, &a, "gieße", 0.0); run(&mut w, &b, "gieße", 0.0); w.call("gardenTick", None); }
	}
	// a scarecrow by the field, then fences, traps and the guards
	w.write(building("v-2", "vogelscheuche", "Vogelscheuche", 1.0, 8.0, (1.0, 1.0), 1));
	stand(&mut w, 1, "graue-bucht", 5.0, 13.0);
	run(&mut w, &a, "zäune", 0.0);
	give(&mut w, &a, "treibholz", 13);
	give(&mut w, &a, "tangseil", 4);
	run(&mut w, &a, "zäune", 0.0);
	run(&mut w, &a, "zäune", 0.0);
	stand(&mut w, 2, "graue-bucht", 12.0, 9.0);
	run(&mut w, &b, "zäune", 0.0);
	give(&mut w, "h-1", "mausefalle", 1);
	give(&mut w, "r-1", "netz", 1);
	for _ in 0..24 { run(&mut w, &g, "look", 20.0 * 60_000.0); tick(&mut w, &mut got); }
	stand(&mut w, 1, "graue-bucht", 7.0, 11.0);
	run(&mut w, &a, "zäune", 0.0);
	run(&mut w, &a, "zäune", 0.0);
	stand(&mut w, 1, "graue-bucht", 2.0, 9.0);
	run(&mut w, &a, "zäune", 0.0);
	run(&mut w, &a, "zäune", 0.0);
	for _ in 0..12 { run(&mut w, &g, "look", 20.0 * 60_000.0); tick(&mut w, &mut got); }
	let mut f = w.peek(obj! { "type" => "Building", "fields" => obj! { "buildId" => "h-1" } }).unwrap().get("fields").cloned().unwrap();
	assert!(w.take(obj! { "type" => "Building", "fields" => obj! { "buildId" => "h-1" } }));
	walk::j_set(&mut f, "keeper", obj! { "kind" => "katze", "fedUntilWorldMs" => 9e15 });
	w.write_raw(obj! { "type" => "Building", "fields" => f });
	w.write(obj! { "type" => "Building", "fields" => { let mut x = building("h-2", "huette", "Hütte", 18.0, 13.0, (2.0, 2.0), 2).get("fields").cloned().unwrap(); walk::j_set(&mut x, "keeper", obj! { "kind" => "hund", "fedUntilWorldMs" => 9e15 }); x } });
	assert!(w.take(obj! { "type" => "Item", "fields" => obj! { "location" => "h-1", "proto" => "mausefalle" } }));
	// the job as the worker runs it
	for _ in 0..12 { run(&mut w, &g, "look", 20.0 * 60_000.0); w.tick("wild"); }
	eprintln!("came {} ate {}", got.0, got.1);
	assert!(got.0 >= 8.0 && got.1 >= 3.0, "{got:?}");
	assert!(said.iter().filter(|r| r.as_str() == "ran").count() > 15 && said.iter().filter(|r| r.starts_with("refused")).count() > 8, "{said:?}");
}

/// Roads and carts, the railway (cart.ts) and the garden job whole: a cart set down, loaded and unloaded with its
/// refusals, driven along two roads a room an hour, put on a route between two chests it loads and unloads by itself,
/// stopped and taken along; the island railway between stations with its timetable, freight sent and fetched, a ride.
#[test]
fn carts_and_trains() {
	let mut w = Walk::new("carts_and_trains", 55, START);
	w.load(false);
	let a = w.player_as(1, "graue-bucht", (19.0, 8.0), true, false);
	let b = w.player_as(2, "graue-bucht", (18.0, 9.0), true, false);
	let g = w.player(3, "graue-bucht", (17.0, 8.0), true);
	let world = w.w.clone();
	let mut n = 0;
	let mut give = |w: &mut Walk, to: &str, proto: &str, k: usize| { for _ in 0..k { n += 1; w.write(thing(&world, &format!("t-{n}"), proto, to)); } };
	for (p, k) in [("karren", 2), ("treibholz", 5), ("muschel", 3), ("tangseil", 2), ("muenze", 4)] { give(&mut w, &a, p, k); }
	give(&mut w, &b, "muenze", 1);
	give(&mut w, &b, "treibholz", 1);
	let building = |id: &str, plan: &str, room: &str, x: f64, y: f64, sz: (f64, f64), owner: usize| obj! { "type" => "Building", "fields" => obj! { "buildId" => id, "plan" => plan, "name" => plan, "room" => room, "x" => x, "y" => y, "w" => sz.0, "h" => sz.1, "owner" => format!("c-walk{owner}"), "ownerName" => format!("Wanderer{owner}"), "accountId" => format!("a-walk{owner}"), "beaconId" => "feuer-bucht", "points" => 1.0, "by" => obj! {}, "untilWorldMs" => 9e15, "builtAt" => 0.0 } };
	// two finished roads (road.rs): Graue Bucht to Klippenpfad, Klippenpfad to Klippenkopf
	let island = |room: &str| mmo_engine::j::s(mmo_engine::j::by(mmo_engine::j::a(&world, "rooms"), "roomId", room).unwrap_or(&Json::Null), "island").to_owned();
	for (id, from, to) in [("road-1", "graue-bucht", "klippenpfad"), ("road-2", "klippenkopf", "klippenpfad")] {
		let route = obj! { "routeId" => id, "pair" => format!("{from}|{to}"), "island" => island(from), "rooms" => Json::Array(vec![Json::from(from), Json::from(to)]), "names" => Json::Array(vec![Json::from(from), Json::from(to)]), "cells" => Json::Array(vec![]), "state" => "built", "untilWorldMs" => 9e15, "points" => 2.0 };
		w.write(obj! { "type" => "Route", "fields" => route.clone() });
		for e in mmo_engine::commands::road::road_cells_entries(&route) { w.write(e); }
	}
	w.compare("setup");
	let at = std::cell::Cell::new(START);
	let mut said = Vec::new();
	let mut step = 0;
	let mut run = |w: &mut Walk, who: &str, line: &str, later: f64| {
		step += 1;
		at.set(at.get() + 7_000.0 + later);
		w.at(at.get());
		let r = w.cmd(who, line, None);
		eprintln!("{who}: {line} -> {r}");
		w.compare(&format!("{step}: {who} {line} -> {r}"));
		said.push(r);
	};
	let hour = 3_600_000.0;
	for (who, line) in [
		(&g, "karren"), (&a, "karren"), (&a, "karren lade treibholz"), (&a, "karren halt"), (&a, "karren stelle"), (&b, "karren stelle"), (&a, "karren"), (&a, "karren lade"), (&a, "karren lade gibtsnicht"), (&a, "karren lade karren"),
		(&a, "karren lade treibholz"), (&a, "karren lade den treibholz"), (&a, "karren entlade"), (&a, "karren entlade"), (&a, "karren lade muschel"), (&a, "karren nimm"), (&a, "karren hüpfe"),
		(&a, "karren fahre nirgendwo"), (&a, "karren fahre Fischerdorf"), (&a, "karren fahre klippenkopf"), (&a, "karren lade treibholz"), (&a, "karren"),
	] { run(&mut w, who, line, 0.0); }
	// a room an hour, then the notice
	assert_eq!(w.call("cartTick", None), Json::from(0.0));
	for _ in 0..3 { run(&mut w, &a, "karren", hour); w.call("cartTick", None); }
	// the other cart on a route between two chests
	for (who, line) in [(&a, "karren stelle"), (&a, "karren pendel Graue Bucht"), (&a, "karren pendel Fischerdorf"), (&a, "karren pendel nirgendwo"), (&a, "karren pendel Klippenpfad mit gibtsnicht"), (&a, "karren pendel Klippenpfad")] { run(&mut w, who, line, 0.0); }
	w.write(building("h-1", "huette", "graue-bucht", 15.0, 10.0, (2.0, 2.0), 1));
	w.write(building("h-2", "huette", "klippenpfad", 14.0, 10.0, (2.0, 2.0), 1));
	w.write(building("h-3", "huette", "klippenpfad", 4.0, 10.0, (2.0, 2.0), 2));
	give(&mut w, "h-1", "treibholz", 3);
	give(&mut w, "h-1", "muschel", 2);
	give(&mut w, "h-1", "muenze", 2);
	for (who, line) in [(&a, "karren pendel Klippenpfad mit dem Treibholz"), (&a, "karren")] { run(&mut w, who, line, 0.0); }
	// the garden job as the worker runs it: load, go, unload, come back, wait with nothing to carry
	// and a figure aboard whose ship has come (an intent to land), one still on the way
	w.write(obj! { "type" => "Passage", "fields" => obj! { "charId" => "c-walk8", "to" => "klippenpfad", "arriveWorldMs" => 0.0 } });
	w.write(obj! { "type" => "Passage", "fields" => obj! { "charId" => "c-walk9", "to" => "klippenpfad", "arriveWorldMs" => 9e15 } });
	for _ in 0..6 { run(&mut w, &g, "look", hour); w.tick("garden"); }
	for (who, line) in [(&a, "karren"), (&a, "karren halt"), (&a, "karren halt")] { run(&mut w, who, line, 0.0); }
	for _ in 0..2 { run(&mut w, &g, "look", hour); w.tick("garden"); }
	stand(&mut w, 1, "graue-bucht", 10.0, 9.0);
	for (who, line) in [(&a, "karren"), (&a, "karren entlade"), (&a, "karren nimm"), (&a, "karren nimm")] { run(&mut w, who, line, 0.0); }
	// the railway: three stations on this island, one on another
	w.write(building("bf-1", "bahnhof", "graue-bucht", 14.0, 4.0, (3.0, 2.0), 1));
	w.write(building("bf-2", "bahnhof", "klippenpfad", 9.0, 5.0, (3.0, 2.0), 1));
	w.write(building("bf-3", "bahnhof", "klippenpfad", 2.0, 12.0, (3.0, 2.0), 2));
	w.write(building("bf-4", "bahnhof", "fischerdorf", 9.0, 9.0, (3.0, 2.0), 2));
	w.write(building("bf-5", "bahnhof", "moewenfels-strand", 9.0, 9.0, (3.0, 2.0), 2));
	run(&mut w, &a, "zug", 0.0);
	stand(&mut w, 1, "graue-bucht", 13.0, 5.0);
	stand(&mut w, 2, "graue-bucht", 15.0, 6.0);
	stand(&mut w, 3, "graue-bucht", 17.0, 5.0);
	for round in 0..3 {
		for (who, line) in [
			(&a, "zug"), (&a, "zug gibtsnicht"), (&a, "zug sende treibholz nach Nirgendwo"), (&a, "zug sende gibtsnicht nach Klippenpfad"), (&g, "zug sende muschel nach klippenpfad"),
			(&a, "zug sende 2 treibholz nach Klippenpfad"), (&a, "zug sende alle nach fischerdorf"), (&b, "zug sende treibholz nach klippenpfad"), (&b, "zug Fischerdorf"),
		] { run(&mut w, who, line, 0.0); }
		run(&mut w, &a, "zug", 11.0 * 60_000.0 * (round + 1) as f64);
	}
	give(&mut w, &a, "muenze", 2);
	give(&mut w, &a, "muschel", 30);
	for _ in 0..3 { for (who, line) in [(&a, "zug sende 25 muschel nach klippenpfad"), (&a, "zug klippenpfad")] { run(&mut w, who, line, 0.0); } run(&mut w, &a, "zug", 10.0 * 60_000.0); }
	for (who, line) in [(&a, "zug"), (&a, "zug abholen"), (&a, "zug abholen"), (&a, "inventory")] { run(&mut w, who, line, 0.0); }
	assert!(said.iter().filter(|r| r.as_str() == "ran").count() > 25 && said.iter().filter(|r| r.starts_with("refused")).count() > 20, "{said:?}");
	assert!(w.entries_with("angekommen") >= 1, "the cart never arrived");
}

/// The water (fishing.ts, passage.ts, liner.rs): the net beside a jetty, sand from the beach, a boat's hatch loaded and
/// unloaded to the full, rowing between the jetties of an island and sailing to another, then the large ship: the
/// timetable, waiting for it, boarding with the fare, refused aboard, and landing by the intent the garden job sends.
#[test]
fn on_the_water() {
	let mut w = Walk::new("on_the_water", 56, START);
	w.load(false);
	let a = w.player_as(1, "graue-bucht", (12.0, 9.0), true, false);
	let b = w.player_as(2, "graue-bucht", (6.0, 8.0), true, false);
	let world = w.w.clone();
	let mut n = 0;
	let mut give = |w: &mut Walk, to: &str, proto: &str, k: usize| { for _ in 0..k { n += 1; w.write(thing(&world, &format!("t-{n}"), proto, to)); } };
	for (p, k) in [("netz", 1), ("ruderboot", 1), ("segelboot", 1), ("spaten", 1), ("muenze", 5), ("muschel", 25)] { give(&mut w, &a, p, k); }
	give(&mut w, &b, "muschel", 1);
	let building = |id: &str, room: &str, x: f64, y: f64| obj! { "type" => "Building", "fields" => obj! { "buildId" => id, "plan" => "steg", "name" => "Steg", "room" => room, "x" => x, "y" => y, "w" => 2.0, "h" => 1.0, "owner" => "c-walk9", "ownerName" => "Wanderer9", "accountId" => "a-walk9", "beaconId" => "feuer-bucht", "points" => 1.0, "by" => obj! {}, "untilWorldMs" => 9e15, "builtAt" => 0.0 } };
	w.write(building("st-1", "graue-bucht", 5.0, 7.0));
	w.write(building("st-2", "klippenpfad", 10.0, 6.0));
	w.write(building("st-4", "klippenpfad", 3.0, 6.0));
	w.write(building("st-3", "moewenfels-strand", 11.0, 7.0));
	w.compare("setup");
	let at = std::cell::Cell::new(START);
	let mut said = Vec::new();
	let mut step = 0;
	let mut run = |w: &mut Walk, who: &str, line: &str, later: f64| -> String {
		step += 1;
		at.set(at.get() + 7_000.0 + later);
		w.at(at.get());
		let r = w.cmd(who, line, None);
		eprintln!("{who}: {line} -> {r}");
		w.compare(&format!("{step}: {who} {line} -> {r}"));
		said.push(r.clone());
		r
	};
	let rest = 15.0 * 60_000.0;
	for (who, line) in [(&a, "wirf netz"), (&a, "wirf ball"), (&a, "luke"), (&b, "luke"), (&a, "luke lade muschel"), (&b, "rudere"), (&a, "rudere"), (&a, "segle"), (&a, "schaufle"), (&b, "wirf netz"), (&b, "schaufle")] { run(&mut w, who, line, 0.0); }
	stand(&mut w, 1, "graue-bucht", 5.0, 8.0);
	run(&mut w, &a, "wirf das netz", 0.0);
	run(&mut w, &a, "wirf netz", 0.0);
	for _ in 0..4 { run(&mut w, &a, "wirf netz", rest); }
	run(&mut w, &a, "schaufle", rest);
	run(&mut w, &a, "schaufle", 0.0);
	for (who, line) in [
		(&a, "luke"), (&a, "luke lade"), (&a, "luke hüpfe"), (&a, "luke lade 3 muschel"), (&a, "luke lade gibtsnicht"), (&a, "luke lade segelboot"), (&a, "luke"), (&a, "luke entlade 2 muschel"), (&a, "luke entlade gibtsnicht"),
		(&a, "luke lade alle"), (&a, "luke lade muschel"), (&a, "luke"), (&a, "luke entlade"), (&a, "luke entlade alle"), (&a, "luke lade 4 muschel"),
		(&a, "rudere"), (&a, "rudere nirgendwo"), (&a, "rudere hier"), (&a, "rudere klippenpfad"), (&a, "schaufle"), (&a, "rudere"), (&a, "rudere hier"), (&a, "rudere hier"), (&a, "rudere hier"), (&a, "rudere graue bucht"),
		(&a, "segle"), (&a, "segle atlantis"), (&a, "segle möwenfels"),
	] { run(&mut w, who, line, 0.0); }
	run(&mut w, &a, "segle möwenfels", rest);
	run(&mut w, &a, "luke", 0.0);
	run(&mut w, &a, "segle graue insel", rest);
	// the large ship; aboard (docs/schiff-plan-2026-12-07.en.md steps 1 to 3): a meal, rope and a fish for the galley, coins
	for (p, k) in [("bratwurst", 1), ("tangseil", 1), ("fisch", 1), ("muenze", 4)] { give(&mut w, &a, p, k); }
	// what the harbour masters want (step 3b): enough for any order of the board
	for (p, k) in [("treibholz", 4), ("tangseil", 2), ("raeucherfisch", 2), ("ziegel", 4), ("wolle", 3), ("brot", 3), ("kerze", 2), ("bohle", 2), ("glas", 2)] { give(&mut w, &a, p, k); }
	for (who, line) in [(&a, "fahrplan"), (&a, "einschiffen möwenfels"), (&a, "anheuern möwenfels"), (&a, "schrubbe"), (&a, "kombüse"), (&a, "tafel"), (&a, "tafel ab")] { run(&mut w, who, line, 0.0); }
	stand(&mut w, 1, "graue-bucht", 10.0, 8.0);
	let mut boarded = false;
	for _ in 0..60 {
		run(&mut w, &a, "fahrplan", 0.0);
		if run(&mut w, &a, "einschiffen gibtsnicht", 0.0) == "ran" { break; }
		// signed on as crew: its tasks aboard below pay the passage (step 3)
		if run(&mut w, &a, "anheuern tangriff", 0.0) == "ran" { boarded = true; break; }
		run(&mut w, &a, "look", 25.0 * 60_000.0);
	}
	assert!(boarded, "the ship never lay in the bay");
	// the board (step 3b): the list, a number not on it, one taken, a second refused, given back
	for line in ["tafel", "tafel 9", "tafel eins", "tafel 1", "tafel 2", "tafel", "tafel ab", "tafel ab"] { run(&mut w, &a, line, 0.0); }
	for line in ["look", "schaufle", "west", "say ahoi an deck", "emote winkt", "iss bratwurst", "kombüse", "kombüse zwieback", "kombüse koche", "kombüse rum", "schrubbe", "spleiße"] { run(&mut w, &a, line, 0.0); }
	for line in ["spleiße", "ausguck", "wirf netz", "ausguck", "spleiße"] { run(&mut w, &a, line, rest); }
	for line in ["schlafe", "schlafe", "look", "schlafe"] { run(&mut w, &a, line, 0.0); }
	for line in ["fahrplan", "ausschiffen", "ausschiffen nächster"] { run(&mut w, &a, line, 0.0); }
	// the order for the island it now lands on, if the board has one, kept for the landing (delivered with it); the others
	// taken and given back
	let me = |w: &mut Walk| w.peek(obj! { "type" => "Character", "fields" => obj! { "charId" => a.as_str() } }).and_then(|e| e.get("fields").cloned()).unwrap_or(Json::Null);
	let lands = me(&mut w).get("aboard").and_then(|x| x.get("island")).and_then(Json::as_str).map(str::to_owned);
	let mut kept = false;
	for i in 1..=3 {
		run(&mut w, &a, &format!("tafel {i}"), 0.0);
		let island = me(&mut w).get("shipOrder").and_then(|o| o.get("island")).and_then(Json::as_str).map(str::to_owned);
		if island.is_some() && island == lands { kept = true; break; }
		run(&mut w, &a, "tafel ab", 0.0);
	}
	eprintln!("lands on {lands:?}, an order kept for it: {kept}");
	let mut landed = false;
	for _ in 0..60 {
		run(&mut w, &b, "look", 25.0 * 60_000.0);
		w.tick("garden");
		run(&mut w, &a, "look", 0.0);
		if w.where_is(&a).0 != "graue-bucht" { landed = true; break; }
	}
	assert!(landed, "never landed");
	// the order kept for this island went to its harbour master with the landing
	if kept { assert!(me(&mut w).get("shipOrder").is_none(), "the order was not delivered"); }
	for line in ["ausschiffen", "fahrplan", "inventory", "tafel", "tafel ab"] { run(&mut w, &a, line, 0.0); }
	assert!(said.iter().filter(|r| r.as_str() == "ran").count() > 20 && said.iter().filter(|r| r.starts_with("refused")).count() > 20, "{said:?}");
}

/// Beaming (beam.ts): refused before the epoch, the list of fires with their costs (one dark), names matched exactly,
/// by a part and ambiguously, too few coins, a beam with the pause after it, and another once the pause is over.
#[test]
fn beaming() {
	let mut w = Walk::new("beaming", 57, START);
	w.load(false);
	let a = w.player_as(1, "graue-bucht", (12.0, 9.0), true, false);
	let g = w.player(3, "graue-bucht", (13.0, 9.0), true);
	let world = w.w.clone();
	let mut n = 0;
	let mut give = |w: &mut Walk, to: &str, proto: &str, k: usize| { for _ in 0..k { n += 1; w.write(thing(&world, &format!("t-{n}"), proto, to)); } };
	give(&mut w, &a, "muenze", 2);
	for b in ["feuer-anleger", "feuer-kai", "feuer-bucht"] { w.write(obj! { "type" => "Flame", "fields" => obj! { "beaconId" => b, "until" => 9e15, "litAt" => 0.0 } }); }
	w.compare("setup");
	let at = std::cell::Cell::new(START);
	let mut said = Vec::new();
	let mut step = 0;
	let mut run = |w: &mut Walk, who: &str, line: &str, later: f64| {
		step += 1;
		at.set(at.get() + 7_000.0 + later);
		w.at(at.get());
		let r = w.cmd(who, line, None);
		eprintln!("{who}: {line} -> {r}");
		w.compare(&format!("{step}: {who} {line} -> {r}"));
		said.push(r);
	};
	run(&mut w, &a, "beam", 0.0);
	w.write(obj! { "type" => "Epoch", "fields" => obj! { "island" => "Graue Insel", "epoch" => 4.0, "points" => 900.0, "at" => START } });
	w.write(obj! { "type" => "Epoch", "fields" => obj! { "island" => "Kupferhafen", "epoch" => 4.0, "points" => 900.0, "at" => START } });
	for (who, line) in [
		(&a, "beam"), (&g, "beam"), (&a, "beam nirgendwo"), (&a, "beam feuer"), (&a, "beam Alte Warte"), (&a, "beam hafenfeuer"), (&a, "beam Feuerkorb am Anleger"), (&a, "beam"), (&a, "beam bucht"),
	] { run(&mut w, who, line, 0.0); }
	give(&mut w, &a, "muenze", 12);
	for (who, line) in [(&a, "beam markt von kupferhafen"), (&a, "beam"), (&a, "beam graue bucht")] { run(&mut w, who, line, 0.0); }
	run(&mut w, &a, "beam graue-bucht", 11.0 * 60_000.0);
	for (who, line) in [(&a, "look"), (&a, "beam riffdorf"), (&a, "inventory")] { run(&mut w, who, line, 0.0); }
	assert!(said.iter().filter(|r| r.as_str() == "ran").count() >= 5 && said.iter().filter(|r| r.starts_with("refused")).count() >= 6, "{said:?}");
}

/// The sweep job whole (sweep.ts with build.ts `buildSweep`) and the storm job: flotsam, awake roles, orders, listings and
/// wanted notices whose time is up; things that spoil or grow up in a pack and in a chest (one on the market stays); a
/// site, a building with things inside and a mill load, freight, a ruin and an estate that lapsed; rests and loads; and
/// what has time left stays. Then storms over many world hours.
#[test]
fn sweeping() {
	let mut w = Walk::new("sweeping", 58, START);
	w.load(false);
	let a = w.player_as(1, "graue-bucht", (12.0, 9.0), true, false);
	let world = w.w.clone();
	let item = |id: &str, proto: &str, loc: &str, extra: &[(&str, Json)]| { let mut f = thing(&world, id, proto, loc).get("fields").cloned().unwrap(); for (k, v) in extra { walk::j_set(&mut f, k, v.clone()); } obj! { "type" => "Item", "fields" => f } };
	let past = Json::from(0.0);
	let later = Json::from(9e15);
	for (id, proto, loc, extra) in [
		("k-1", "kueken", a.as_str(), vec![("turns", Json::Bool(true)), ("turnsAtMs", past.clone())]),
		("k-2", "huehnchen", a.as_str(), vec![("turns", Json::Bool(true)), ("turnsAtMs", past.clone())]),
		("k-3", "ferkel", "b-2", vec![("turns", Json::Bool(true)), ("turnsAtMs", past.clone())]),
		("k-4", "kueken", a.as_str(), vec![("turns", Json::Bool(true)), ("turnsAtMs", later.clone())]),
		("k-5", "kueken", "escrow", vec![("turns", Json::Bool(true)), ("turnsAtMs", past.clone()), ("listing", Json::from("l-9"))]),
		("f-1", "treibholz", "graue-bucht", vec![("flotsam", Json::Bool(true)), ("expiresWorldMs", past.clone())]),
		("f-2", "tang", "graue-bucht", vec![("flotsam", Json::Bool(true)), ("expiresWorldMs", later.clone())]),
		("f-3", "muschel", "graue-bucht", vec![("flotsam", Json::Bool(true))]),
		("i-1", "muschel", "b-1", vec![]), ("i-2", "tang", "b-1", vec![]), ("i-3", "muschel", "fr-1", vec![]), ("i-4", "muschel", "est-old", vec![]), ("i-5", "tang", "fr-2", vec![]),
	] { w.write(item(id, proto, loc, &extra)); }
	let building = |id: &str, x: f64, until: Json| obj! { "type" => "Building", "fields" => obj! { "buildId" => id, "plan" => "huette", "name" => "Hütte", "room" => "graue-bucht", "x" => x, "y" => 13.0, "w" => 2.0, "h" => 2.0, "owner" => "c-walk1", "ownerName" => "Wanderer1", "accountId" => "a-walk1", "beaconId" => "feuer-bucht", "points" => 1.0, "by" => obj! {}, "untilWorldMs" => until, "builtAt" => 0.0 } };
	w.write(building("b-1", 2.0, past.clone()));
	// a settlement's warehouse that falls leaves its goods in the open; a store's orders go with the store
	w.write(obj! { "type" => "Settlement", "fields" => obj! { "settlementId" => "s-1", "name" => "Graubucht", "nameKey" => "graubucht", "room" => "graue-bucht", "founder" => "a-walk9", "founderName" => "Wanderer9", "members" => Json::Array(vec![]), "closed" => false, "at" => 0.0 } });
	{ let mut l = building("b-4", 14.0, past.clone()); let f = l.get("fields").cloned().map(|mut f| { walk::j_set(&mut f, "plan", Json::from("lagerhaus")); walk::j_set(&mut f, "name", Json::from("Lagerhaus")); walk::j_set(&mut f, "y", Json::from(16.0)); f }).unwrap(); walk::j_set(&mut l, "fields", f); w.write(l); }
	w.write(item("i-8", "muschel", "b-4", &[]));
	{ let mut k = building("b-5", 18.0, later.clone()); let f = k.get("fields").cloned().map(|mut f| { walk::j_set(&mut f, "plan", Json::from("kaufhaus")); walk::j_set(&mut f, "name", Json::from("Kaufhaus")); walk::j_set(&mut f, "y", Json::from(16.0)); f }).unwrap(); walk::j_set(&mut k, "fields", f); w.write(k); }
	for (id, at) in [("so-1", "b-5"), ("so-2", "b-gone")] { w.write(obj! { "type" => "ShopOrder", "fields" => obj! { "orderId" => id, "buildId" => at, "room" => "graue-bucht", "storeName" => "Kaufhaus", "ownerName" => "Wanderer1", "proto" => "muschel", "protoName" => "Muschel", "count" => 1.0, "reward" => 1.0 } }); }
	w.write(building("b-2", 6.0, later.clone()));
	w.write(building("b-3", 10.0, later.clone()));
	// the 2×2 they stand on, as the game writes it (the walk's occupancy check, common/walk.rs)
	for (at, of) in [((2.0, 13.0), "b-1"), ((14.0, 13.0), "site-1"), ((18.0, 13.0), "r-1")] { w.write(print("graue-bucht", of, at.0, at.1, 2.0, 2.0)); }
	for e in [
		obj! { "type" => "Site", "fields" => obj! { "buildId" => "site-1", "plan" => "huette", "name" => "Hütte", "room" => "graue-bucht", "x" => 14.0, "y" => 13.0, "w" => 2.0, "h" => 2.0, "owner" => "c-walk1", "ownerName" => "Wanderer1", "accountId" => "a-walk1", "beaconId" => "feuer-bucht", "points" => 1.0, "needs" => Json::Array(vec![]), "by" => obj! {}, "workNeed" => 0.0, "work" => 0.0, "human" => 0.0, "other" => 0.0, "untilWorldMs" => 0.0 } },
		obj! { "type" => "Ruin", "fields" => obj! { "buildId" => "r-1", "plan" => "huette", "name" => "Hütte", "room" => "graue-bucht", "x" => 18.0, "y" => 13.0, "w" => 2.0, "h" => 2.0, "owner" => "c-walk1", "ownerName" => "Wanderer1", "accountId" => "a-walk1", "untilWorldMs" => 0.0 } },
		obj! { "type" => "Estate", "fields" => obj! { "estateId" => "est-old", "accountId" => "a-walk1", "ownerName" => "Wanderer1", "room" => "graue-bucht", "name" => "Hütte", "untilWorldMs" => 0.0 } },
		obj! { "type" => "Freight", "fields" => obj! { "freightId" => "fr-1", "accountId" => "a-walk1", "charId" => a.as_str(), "ownerName" => "Wanderer1", "room" => "graue-bucht", "buildId" => "b-3", "untilWorldMs" => 0.0 } },
		obj! { "type" => "Freight", "fields" => obj! { "freightId" => "fr-2", "accountId" => "a-walk1", "charId" => a.as_str(), "ownerName" => "Wanderer1", "room" => "graue-bucht", "buildId" => "b-gone", "untilWorldMs" => 9e15 } },
		obj! { "type" => "Freight", "fields" => obj! { "freightId" => "fr-3", "accountId" => "a-walk1", "charId" => a.as_str(), "ownerName" => "Wanderer1", "room" => "graue-bucht", "buildId" => "b-3", "untilWorldMs" => 9e15 } },
		obj! { "type" => "MillLoad", "fields" => obj! { "loadId" => "ml-1", "buildId" => "b-1", "from" => "c-walk1", "to" => "c-walk1", "proto" => "mehl", "count" => 2.0, "readyWorldMs" => 9e15, "untilWorldMs" => 9e15 } },
		obj! { "type" => "MillLoad", "fields" => obj! { "loadId" => "ml-2", "buildId" => "b-2", "from" => "c-walk1", "to" => "c-walk1", "proto" => "mehl", "count" => 1.0, "readyWorldMs" => 0.0, "untilWorldMs" => 0.0 } },
		obj! { "type" => "NpcAwake", "fields" => obj! { "npcId" => "n-1", "untilWorldMs" => 0.0 } },
		obj! { "type" => "NpcAwake", "fields" => obj! { "npcId" => "n-2" } },
		obj! { "type" => "NpcAwake", "fields" => obj! { "npcId" => "n-3", "untilWorldMs" => 9e15 } },
		obj! { "type" => "Order", "fields" => obj! { "orderId" => "o-1", "expiresWorldMs" => 0.0 } },
		obj! { "type" => "Order", "fields" => obj! { "orderId" => "o-2" } },
		obj! { "type" => "Listing", "fields" => obj! { "listingId" => "l-1", "expiresWorldMs" => 0.0 } },
		obj! { "type" => "Wanted", "fields" => obj! { "wantedId" => "w-1", "buyer" => a.as_str(), "room" => "graue-bucht", "proto" => "fisch", "protoName" => "Fisch", "count" => 2.0, "price" => 3.0, "expiresWorldMs" => 0.0 } },
		obj! { "type" => "Wanted", "fields" => obj! { "wantedId" => "w-2", "buyer" => a.as_str(), "room" => "graue-bucht", "proto" => "tang", "protoName" => "Tang", "price" => 1.0, "expiresWorldMs" => 0.0 } },
		obj! { "type" => "WorkRest", "fields" => obj! { "charId" => a.as_str(), "untilWorldMs" => 0.0 } },
		obj! { "type" => "Blessing", "fields" => obj! { "charId" => a.as_str(), "untilWorldMs" => 9e15 } },
		obj! { "type" => "BeamRest", "fields" => obj! { "charId" => "c-walk7", "untilWorldMs" => 0.0 } },
	] { w.write(e); }
	w.compare("setup");
	w.at(START + 60_000.0);
	w.tick("sweep");
	w.compare("swept");
	assert!(w.peek(obj! { "type" => "Ruin", "fields" => obj! { "buildId" => "b-1" } }).is_some(), "no ruin");
	assert!(w.peek(obj! { "type" => "Estate", "fields" => obj! { "estateId" => "est-b-1" } }).is_some(), "no estate");
	assert!(w.peek(obj! { "type" => "Estate", "fields" => obj! { "estateId" => "est-b-4" } }).is_none(), "the settlement's goods went to the owner");
	assert!(w.peek(obj! { "type" => "Item", "fields" => obj! { "itemId" => "i-8", "location" => "graue-bucht" } }).is_some(), "the settlement's goods do not lie in the open");
	assert!(w.peek(obj! { "type" => "ShopOrder", "fields" => obj! { "orderId" => "so-1" } }).is_some() && w.peek(obj! { "type" => "ShopOrder", "fields" => obj! { "orderId" => "so-2" } }).is_none(), "the orders of the store that is gone");
	assert!(w.peek(obj! { "type" => "Item", "fields" => obj! { "proto" => "huhn", "location" => a.as_str() } }).is_some(), "the chick did not grow up");
	for line in ["look", "inventory"] { let r = w.cmd(&a, line, None); w.compare(&format!("{line} -> {r}")); }
	// storms over many world hours, each with the sweep after it
	for i in 0..30 {
		w.at(START + 120_000.0 + i as f64 * 20.0 * 60_000.0);
		w.tick("storm");
		w.tick("sweep");
		w.compare(&format!("storm {i}"));
	}
	assert!(w.entries_with("Treibholz") + w.entries_with("Tang") + w.entries_with("Muschel") > 3, "no storm brought anything");
	// the two clocks apart, the life clock 100 days ahead (a world that lives faster than it decays): a rest, a blessing, a
	// beam's pause and a meal end on the life clock, the estate of an inside on the decay clock
	let real = START + 120_000.0 + 30.0 * 20.0 * 60_000.0;
	w.at(real);
	let mut clock = w.peek(obj! { "type" => "WorldClock" }).unwrap().get("fields").cloned().unwrap();
	let n = |k: &str| clock.get(k).and_then(Json::as_f64).unwrap();
	let (decay, day) = (n("worldAnchorMs") + (real - n("realAnchorMs")) * n("rate"), 86_400_000.0);
	let (life, rate) = (decay + 100.0 * day, n("rate"));
	assert!(w.take(obj! { "type" => "WorldClock" }));
	for (k, v) in [("worldAnchorMs", life), ("decayAnchorMs", decay), ("decayRate", rate), ("realAnchorMs", real)] { walk::j_set(&mut clock, k, Json::from(v)); }
	w.write(obj! { "type" => "WorldClock", "fields" => clock });
	for ty in ["WorkRest", "Blessing", "BeamRest", "Sated"] {
		while w.take(obj! { "type" => ty }) {}
		w.write(obj! { "type" => ty, "fields" => obj! { "charId" => "over", "untilWorldMs" => life - day } });
		w.write(obj! { "type" => ty, "fields" => obj! { "charId" => "held", "untilWorldMs" => life + day } });
	}
	assert!(w.peek(obj! { "type" => "Room", "fields" => obj! { "roomId" => "in-b-3" } }).is_some(), "the hut has no inside");
	w.write(item("i-9", "muschel", "in-b-3", &[]));
	assert!(w.take(obj! { "type" => "Building", "fields" => obj! { "buildId" => "b-3" } }));
	w.compare("clocks apart");
	w.tick("sweep");
	w.compare("swept by two clocks");
	for ty in ["WorkRest", "Blessing", "BeamRest", "Sated"] {
		assert!(w.peek(obj! { "type" => ty, "fields" => obj! { "charId" => "over" } }).is_none(), "{ty}: over by the life clock and still there");
		assert!(w.peek(obj! { "type" => ty, "fields" => obj! { "charId" => "held" } }).is_some(), "{ty}: taken before its time");
	}
	let until = w.peek(obj! { "type" => "Estate", "fields" => obj! { "estateId" => "est-in-b-3" } }).expect("no estate of the inside").get("fields").and_then(|f| f.get("untilWorldMs")).and_then(Json::as_f64).unwrap();
	assert!(until < decay + 60.0 * day, "the estate of the inside ends on the life clock");
}

/// Regions (regions.ts, handover.ts, transfer.ts, courier.ts): the world as three regions, each a pair of spaces of
/// its own. Things put into one's chests in other regions by courier (one into a chest that is gone meanwhile, into an
/// estate), and a character crossing by ferry there and back (a registered one with its pack, a guest), by sailing, by
/// beaming and aboard the large ship: handed off in the command, then delivered by the world worker of the region it
/// left. A placed thing carried into another region is not placed again by a reload.
#[test]
fn crossing_regions() {
	let mut w = Walk::regions("crossing_regions", 59, START, &["west", "nord", "ost"]);
	for r in ["nord", "ost", "west"] { w.region(r); w.load(false); }
	let a = w.player_as(1, "klippenkopf", (12.0, 2.0), true, false);
	let b = w.player(2, "anleger", (12.0, 13.0), true);
	let world = w.w.clone();
	let mut n = 0;
	let mut give = |w: &mut Walk, to: &str, proto: &str, k: usize| { for _ in 0..k { n += 1; w.write(thing(&world, &format!("t-{n}"), proto, to)); } };
	for (p, k) in [("muenze", 14), ("muschel", 6), ("netz", 1), ("segelboot", 1)] { give(&mut w, &a, p, k); }
	give(&mut w, &b, "muschel", 2);
	// a placed thing in the pack: once it is in another region, a reload does not place it again
	assert!(w.take(obj! { "type" => "Item", "fields" => obj! { "itemId" => "muschel-1" } }));
	w.write(thing(&world, "muschel-1", "muschel", &a));
	let hut = |id: &str, room: &str, beacon: &str| obj! { "type" => "Building", "fields" => obj! { "buildId" => id, "plan" => "huette", "name" => "Hütte", "room" => room, "x" => 3.0, "y" => 3.0, "w" => 2.0, "h" => 2.0, "owner" => "c-walk1", "ownerName" => "Wanderer1", "accountId" => "a-walk1", "beaconId" => beacon, "points" => 1.0, "by" => obj! {}, "untilWorldMs" => 9e15, "builtAt" => 0.0 } };
	w.write(hut("h-w", "fischerdorf", "feuer-bucht"));
	let steg = |id: &str, room: &str, x: f64, y: f64| obj! { "type" => "Building", "fields" => obj! { "buildId" => id, "plan" => "steg", "name" => "Steg", "room" => room, "x" => x, "y" => y, "w" => 2.0, "h" => 1.0, "owner" => "c-walk9", "ownerName" => "Wanderer9", "accountId" => "a-walk9", "beaconId" => "feuer-bucht", "points" => 1.0, "by" => obj! {}, "untilWorldMs" => 9e15, "builtAt" => 0.0 } };
	w.write(steg("st-1", "graue-bucht", 5.0, 7.0));
	w.region("nord");
	w.write(hut("h-n", "vogelklippen", "feuer-warte"));
	w.write(steg("st-3", "moewenfels-strand", 11.0, 7.0));
	w.region("ost");
	w.write(hut("h-o", "kupferhafen-markt", "feuer-kai"));
	w.region("west");
	w.compare_all("setup");
	let at = std::cell::Cell::new(START);
	let mut said = Vec::new();
	let mut step = 0;
	let mut run = |w: &mut Walk, who: &str, line: &str, later: f64| -> String {
		step += 1;
		at.set(at.get() + 7_000.0 + later);
		w.at(at.get());
		let r = w.cmd(who, line, None);
		eprintln!("{} {who}: {line} -> {r}", w.current());
		w.compare_all(&format!("{step}: {who} {line} -> {r}"));
		said.push(r.clone());
		r
	};
	let deliver = |w: &mut Walk, label: &str| -> f64 { let k = w.deliver(); w.compare_all(&format!("deliver {label}: {k}")); k };
	let here = |w: &mut Walk, who: &str| w.peek(obj! { "type" => "Character", "fields" => obj! { "charId" => who } }).is_some();
	// couriers: to the chest in the north and in the east; the north one is gone before the courier comes
	for line in ["verstaue muschel", "verstaue 2 muschel in 1", "verstaue 1 muschel in 2", "verstaue 1 muschel in 3", "verstaue 1 muschel in vogelklippen", "verstaue muschel in atlantis"] { run(&mut w, &a, line, 0.0); }
	assert!(w.entries_with("\"Courier\"") >= 2, "no courier");
	w.region("nord");
	assert!(w.take(obj! { "type" => "Building", "fields" => obj! { "buildId" => "h-n" } }));
	w.region("west");
	let cou = w.peek(obj! { "type" => "Courier", "fields" => obj! { "buildId" => "h-o" } }).expect("the courier east");
	assert!(deliver(&mut w, "couriers") >= 2.0);
	assert_eq!(deliver(&mut w, "nothing"), 0.0);
	// a try that died after the things were written in the east: the courier back, one thing again with it
	w.region("ost");
	let moved = w.peek(obj! { "type" => "Item", "fields" => obj! { "location" => "h-o" } }).expect("a thing in the chest");
	w.region("west");
	let mut f = moved.get("fields").cloned().unwrap();
	walk::j_set(&mut f, "location", cou.get("fields").and_then(|c| c.get("courierId")).cloned().unwrap());
	w.write_raw(obj! { "type" => "Item", "fields" => f });
	w.write(obj! { "type" => "Courier", "fields" => cou.get("fields").cloned().unwrap() });
	assert_eq!(deliver(&mut w, "a courier again"), 1.0);
	// by ferry to the north and back, with the pack
	run(&mut w, &a, "möwenfels", 0.0);
	assert!(!here(&mut w, &a), "still in the west");
	let h = w.peek(obj! { "type" => "Handover" }).expect("the handover");
	deliver(&mut w, "the ferry north");
	// a try that died after the character arrived: the order back, a thing of the pack still here
	w.write_raw(obj! { "type" => "Handover", "fields" => h.get("fields").cloned().unwrap() });
	w.write(thing(&world, "t-1", "muenze", &a));
	assert_eq!(deliver(&mut w, "the ferry again"), 1.0);
	w.region("nord");
	assert!(here(&mut w, &a), "not in the north");
	for line in ["look", "inventory", "verstaue 1 muschel in 1", "graue-insel"] { run(&mut w, &a, line, 0.0); }
	deliver(&mut w, "back and a courier");
	w.region("west");
	assert!(here(&mut w, &a), "not back in the west");
	// a guest by ferry to the east
	run(&mut w, &b, "tangriff", 0.0);
	deliver(&mut w, "the guest");
	// sailing to the north and back
	stand(&mut w, 1, "graue-bucht", 5.0, 8.0);
	run(&mut w, &a, "segle möwenfels", 0.0);
	deliver(&mut w, "sailing north");
	w.region("nord");
	if here(&mut w, &a) { run(&mut w, &a, "segle graue insel", 15.0 * 60_000.0); deliver(&mut w, "sailing back"); }
	w.region("west");
	assert!(here(&mut w, &a), "not back from sailing");
	// beaming to the market of the east
	w.write(obj! { "type" => "Flame", "fields" => obj! { "beaconId" => "feuer-kai", "until" => 9e15, "litAt" => 0.0 } });
	w.write(obj! { "type" => "Epoch", "fields" => obj! { "island" => "Graue Insel", "epoch" => 4.0, "points" => 900.0, "at" => START } });
	w.write(obj! { "type" => "Epoch", "fields" => obj! { "island" => "Kupferhafen", "epoch" => 4.0, "points" => 900.0, "at" => START } });
	run(&mut w, &a, "beam markt von kupferhafen", 0.0);
	assert!(!here(&mut w, &a), "the beam stayed in the west");
	deliver(&mut w, "the beam");
	w.region("ost");
	for line in ["look", "inventory"] { run(&mut w, &a, line, 0.0); }
	// a Handover from before the pack went on its own: it arrives with its things
	w.region("west");
	let old = thing(&world, "old-1", "muschel", "c-walk4");
	w.write(obj! { "type" => "Handover", "fields" => obj! {
		"handoverId" => "h-old", "charId" => "c-walk4", "from" => "west", "to" => "ost", "at" => START,
		"character" => obj! { "charId" => "c-walk4", "accountId" => "a-walk4", "name" => "Wanderer4", "room" => "kupferhafen-kai", "x" => 1.0, "y" => 8.0, "skin" => 0.0, "guest" => false },
		"account" => obj! { "accountId" => "a-walk4", "name" => "Wanderer4", "guest" => false, "admin" => false, "createdAt" => START, "touchedAt" => START },
		"items" => Json::Array(vec![obj! { "type" => "Item", "types" => Json::Array(vec![Json::from("Item")]), "fields" => old.get("fields").cloned().unwrap() }])
	} });
	assert_eq!(deliver(&mut w, "an old handover"), 1.0);
	// the large ship from the west to another region
	w.region("west");
	let s = w.player_as(3, "graue-bucht", (10.0, 8.0), true, false);
	for i in 0..5 { w.write(thing(&world, &format!("s-{i}"), "muenze", &s)); }
	let mut boarded = false;
	for _ in 0..60 {
		if run(&mut w, &s, "einschiffen tangriff", 0.0) == "ran" { boarded = true; break; }
		run(&mut w, &s, "look", 25.0 * 60_000.0);
	}
	assert!(boarded, "the ship never lay in the bay");
	let mut landed = false;
	for _ in 0..80 {
		w.tick("garden");
		run(&mut w, &s, "look", 25.0 * 60_000.0);
		if !here(&mut w, &s) { landed = true; break; }
	}
	assert!(landed, "never left the ship");
	deliver(&mut w, "the ship");
	// a reload places no thing that is in another region now
	for r in ["west", "nord", "ost"] { w.region(r); w.load(true); }
	w.compare_all("reloaded");
	assert!(said.iter().filter(|r| r.as_str() == "ran").count() > 10, "{said:?}");
}

/// The look of one's figure (`avatar`, shared/appearance.ts): how it looks before any choice, a whole line and a part of
/// one on top of it, every kind of wrong line, a step that keeps it, and back to the start.
#[test]
fn dressing() {
	let mut w = Walk::new("dressing", 60, START);
	w.load(false);
	let a = w.player_as(1, "graue-bucht", (12.0, 9.0), true, false);
	let mut at = START;
	let mut said = Vec::new();
	for line in [
		"avatar", "avatar figur 2 farbe 3 hut 4 brille ja", "avatar", "aussehen haar 8 haut 5 handschuhe yes", "appearance figure 4 colour 8 hair 1 skin 1 hat 1 glasses off gloves 0",
		"avatar hut 9", "avatar hut", "avatar mantel 2", "avatar brille vielleicht", "avatar figur 1.5", "avatar figur 0", "avatar Figur 3 HUT 2",
		"step 1 0", "avatar", "avatar zurück", "avatar", "avatar reset",
	] {
		at += 7_000.0;
		w.at(at);
		let step = line.starts_with("step").then(|| obj! { "seq" => 1.0 });
		let r = w.cmd(&a, line, step);
		eprintln!("{line} -> {r}");
		w.compare(&format!("{line} -> {r}"));
		said.push(r);
	}
	assert!(said.iter().filter(|r| r.as_str() == "ran").count() >= 8 && said.iter().filter(|r| r.starts_with("refused")).count() >= 5, "{said:?}");
}


/// Roads and the inside of a hut (road.rs, interior.rs): a road planned between two places, voted on, supplied with
/// stone and worked until it stands, shown and mended, the votes and decay of the road tick; a hut's inside given by
/// the sweep, entered by its owner and an invited guest, the hearth, the chest and the bed inside, a guest put out,
/// the hut taken with people inside, and an old jetty on the beach moved onto the water.
#[test]
fn roads_and_insides() {
	let mut w = Walk::new("roads_and_insides", 61, START);
	w.load(false);
	let a = w.player_as(1, "graue-bucht", (15.0, 12.0), true, false);
	let b = w.player_as(2, "klippenpfad", (14.0, 12.0), true, false);
	let g = w.player(3, "graue-bucht", (14.0, 12.0), true);
	let e = w.player_as(4, "graue-bucht", (16.0, 12.0), true, false);
	let world = w.w.clone();
	let mut n = 0;
	let mut give = |w: &mut Walk, to: &str, proto: &str, k: usize| { for _ in 0..k { n += 1; w.write(thing(&world, &format!("t-{n}"), proto, to)); } };
	for (p, k) in [("stein", 30), ("treibholz", 4), ("muschel", 2)] { give(&mut w, &a, p, k); }
	give(&mut w, &b, "stein", 4);
	give(&mut w, &e, "treibholz", 2);
	let building = |id: &str, plan: &str, name: &str, room: &str, x: f64, y: f64, sz: (f64, f64), owner: usize| obj! { "type" => "Building", "fields" => obj! { "buildId" => id, "plan" => plan, "name" => name, "room" => room, "x" => x, "y" => y, "w" => sz.0, "h" => sz.1, "owner" => format!("c-walk{owner}"), "ownerName" => format!("Wanderer{owner}"), "accountId" => format!("a-walk{owner}"), "beaconId" => "feuer-bucht", "points" => 1.0, "by" => obj! {}, "untilWorldMs" => 9e15, "builtAt" => 0.0 } };
	w.write(building("h-1", "huette", "Hütte", "graue-bucht", 15.0, 10.0, (2.0, 2.0), 1));
	w.write(building("h-2", "huette", "Hütte", "klippenpfad", 14.0, 10.0, (2.0, 2.0), 2));
	w.write(building("s-1", "steg", "Steg", "graue-bucht", 12.0, 14.0, (2.0, 1.0), 1));
	w.write(obj! { "type" => "Setting", "fields" => obj! { "key" => "work.rest", "value" => 0.0 } });
	w.compare("setup");
	let at = std::cell::Cell::new(START);
	let mut said = Vec::new();
	let mut step = 0;
	let mut run = |w: &mut Walk, who: &str, line: &str| {
		step += 1;
		at.set(at.get() + 11_000.0);
		w.at(at.get());
		let r = w.cmd(who, line, None);
		eprintln!("{who}: {line} -> {r}");
		w.compare(&format!("{step}: {who} {line} -> {r}"));
		said.push(r);
	};
	// roads: too early, then in the second epoch
	for (who, line) in [(&a, "straße"), (&a, "straße plane klippenpfad")] { run(&mut w, who, line); }
	w.write(obj! { "type" => "Setting", "fields" => obj! { "key" => "epoch.force", "value" => 2.0 } });
	for (who, line) in [
		(&a, "straße"), (&g, "straße plane klippenpfad"), (&a, "straße plane"), (&a, "straße plane nirgendwo"), (&a, "straße plane fischerdorf"), (&a, "straße x"),
		(&a, "straße plane klippenpfad"), (&a, "straße"), (&a, "straße plane klippenpfad"), (&e, "straße ja"), (&g, "straße nein"), (&a, "straße ja"), (&b, "straße"), (&b, "straße ja"), (&a, "straße"), (&b, "straße"),
		(&a, "liefere stein an straße"), (&a, "arbeite an der straße"),
	] { run(&mut w, who, line); }
	let road = w.peek(obj! { "type" => "Route", "fields" => obj! { "pair" => "graue-bucht|klippenpfad" } }).map(|r| r.get("fields").cloned().unwrap());
	let cells: Vec<(f64, f64)> = road.as_ref().and_then(|r| r.get("cells")).and_then(Json::as_array).map(|c| c.iter().map(|c| (c.get("x").and_then(Json::as_f64).unwrap(), c.get("y").and_then(Json::as_f64).unwrap())).collect()).unwrap_or_default();
	assert!(!cells.is_empty(), "the road has no trace: {road:?}");
	let first = cells[0];
	let s = w.scale();
	stand(&mut w, 1, "graue-bucht", first.0 / s, first.1 / s);
	for (who, line) in [(&a, "liefere stein an straße"), (&a, "liefere 3 stein an straße"), (&a, "liefere treibholz an straße"), (&a, "liefere muschel an straße"), (&a, "straße"), (&a, "arbeite an der straße"), (&g, "arbeite an der straße")] { run(&mut w, who, line); }
	for (who, line) in [(&a, "liefere 11 stein an straße"), (&a, "liefere 2 treibholz an straße"), (&a, "liefere stein an straße")] { run(&mut w, who, line); }
	for _ in 0..40 { run(&mut w, &a, "arbeite an der straße"); if w.entries_with(r#""state":"built""#) > 0 { break; } }
	for (who, line) in [(&a, "straße"), (&a, "straße repariere"), (&b, "straße repariere"), (&b, "straße")] { run(&mut w, who, line); }
	// the road tick: a vote whose time is up, a road that decayed, a site not built in time
	let route = |id: &str, from: &str, to: &str, state: &str, extra: &[(&str, Json)]| {
		let mut f = obj! { "routeId" => id, "pair" => format!("{from}|{to}"), "island" => "Graue Insel", "rooms" => Json::Array(vec![Json::from(from), Json::from(to)]), "names" => Json::Array(vec![Json::from(from), Json::from(to)]), "cells" => Json::Array(vec![]), "state" => state, "untilWorldMs" => 1.0, "points" => 2.0 };
		for (k, v) in extra { walk::j_set(&mut f, k, v.clone()); }
		obj! { "type" => "Route", "fields" => f }
	};
	{ let r = route("r-v", "klippenkopf", "klippenpfad", "vote", &[("voteUntil", Json::from(1.0)), ("voters", Json::Array(vec![Json::from("a-walk2")])), ("yes", Json::Array(vec![])), ("no", Json::Array(vec![])), ("planner", Json::from("a-walk2")), ("plannerName", Json::from("Wanderer2"))]); for e in mmo_engine::commands::road::road_cells_entries(r.get("fields").unwrap()) { w.write(e); } w.write(r); }
	{ let r = route("r-b", "klippenkopf", "moewenfels-strand", "built", &[]); for e in mmo_engine::commands::road::road_cells_entries(r.get("fields").unwrap()) { w.write(e); } w.write(r); }
	w.compare("routes to tick");
	w.tick("epoch");
	run(&mut w, &b, "straße");
	// insides: the sweep gives the huts theirs and moves the jetty
	stand(&mut w, 1, "graue-bucht", 15.0, 12.0);
	w.tick("sweep");
	w.compare("after the sweep");
	for (who, line) in [
		(&g, "betrete"), (&e, "betrete"), (&a, "betrete gibtsnicht"), (&a, "einladen"), (&a, "einladen Niemand"), (&a, "einladen Wanderer4"), (&a, "einladen Wanderer4"), (&e, "betrete hütte"),
		(&a, "betrete"), (&a, "look"), (&a, "craft ruehrei"), (&a, "truhe"), (&a, "schlafe"), (&a, "einladen Wanderer3"),
	] { run(&mut w, who, line); }
	stand(&mut w, 1, "in-h-1", 1.0, 2.0);
	for (who, line) in [(&a, "craft ruehrei"), (&a, "craft pfannkuchen")] { run(&mut w, who, line); }
	stand(&mut w, 1, "in-h-1", 5.0, 4.0);
	for (who, line) in [(&a, "truhe"), (&a, "verstaue muschel"), (&a, "truhe"), (&a, "entnimm muschel aus der truhe")] { run(&mut w, who, line); }
	// the food cupboard (arrange): laid into the chest it stands inside, opens the chest, and goes with the last one taken
	give(&mut w, &a, "speiseschrank", 2);
	run(&mut w, &a, "verstaue alle speiseschrank");
	assert!(w.entries_with(r#""sceneryId":"f-h-1-speiseschrank""#) == 1, "no cupboard inside");
	stand(&mut w, 1, "in-h-1", 3.0, 2.0);
	for (who, line) in [(&a, "truhe"), (&a, "look speiseschrank"), (&a, "entnimm 1 speiseschrank")] { run(&mut w, who, line); }
	assert!(w.entries_with(r#""sceneryId":"f-h-1-speiseschrank""#) == 1, "the cupboard went with one left");
	run(&mut w, &a, "entnimm speiseschrank");
	assert!(w.entries_with(r#""sceneryId":"f-h-1-speiseschrank""#) == 0, "the cupboard stays without one");
	// sleep (sleep.rs): too short, then long enough for rested works; the bed holds one; a guest put out wakes outside
	stand(&mut w, 1, "in-h-1", 5.0, 2.0);
	for (who, line) in [(&a, "schlafe"), (&a, "schlafe"), (&a, "look"), (&a, "schlafe")] { run(&mut w, who, line); }
	at.set(at.get() + 2.0 * 3_600_000.0);
	for (who, line) in [(&a, "look"), (&e, "look")] { run(&mut w, who, line); }
	stand(&mut w, 4, "in-h-1", 4.0, 2.0);
	for (who, line) in [(&e, "schlafe"), (&a, "schlafe"), (&a, "ausladen"), (&a, "ausladen Niemand")] { run(&mut w, who, line); }
	at.set(at.get() + 3_600_000.0);
	for (who, line) in [(&a, "ausladen Wanderer4"), (&e, "look"), (&a, "hinaus"), (&a, "betrete"), (&a, "bau hütte")] { run(&mut w, who, line); }
	// the hut goes with its owner asleep inside and a thing on its floor
	stand(&mut w, 1, "in-h-1", 5.0, 2.0);
	run(&mut w, &a, "schlafe");
	at.set(at.get() + 3_600_000.0);
	give(&mut w, "in-h-1", "muschel", 1);
	assert!(w.take(obj! { "type" => "Building", "fields" => obj! { "buildId" => "h-1" } }));
	w.tick("sweep");
	w.compare("the hut gone");
	// rested works at a site, demolished from inside
	w.write(obj! { "type" => "Setting", "fields" => obj! { "key" => "work.rest", "value" => 15.0 } });
	w.write(obj! { "type" => "Flame", "fields" => obj! { "beaconId" => "feuer-bucht", "until" => 9e15, "litAt" => 0.0 } });
	stand(&mut w, 1, "graue-bucht", 5.0, 13.0);
	for (who, line) in [(&a, "look"), (&a, "nachlass"), (&a, "bau regentonne"), (&a, "arbeite"), (&a, "arbeite"), (&a, "arbeite"), (&b, "betrete"), (&b, "abriss"), (&b, "look")] { run(&mut w, who, line); }
	// a bakehouse and a butcher's shop from inside: the oven bakes, the block slaughters a carried animal
	w.write(building("bk-1", "backhaus", "Backhaus", "graue-bucht", 18.0, 10.0, (2.0, 2.0), 1));
	w.write(building("m-1", "metzgerei", "Metzgerei", "graue-bucht", 12.0, 10.0, (2.0, 2.0), 1));
	for (p, k) in [("mehl", 2), ("wasserkanne", 1), ("treibholz", 1), ("huhn", 2), ("schlachtmesser", 3)] { give(&mut w, &a, p, k); }
	w.tick("sweep");
	stand(&mut w, 1, "graue-bucht", 18.0, 12.0);
	for (who, line) in [(&a, "betrete"), (&a, "look"), (&a, "craft brot"), (&e, "betrete backhaus")] { run(&mut w, who, line); }
	stand(&mut w, 1, "in-bk-1", 2.0, 2.0);
	for (who, line) in [(&a, "craft brot"), (&a, "hinaus")] { run(&mut w, who, line); }
	stand(&mut w, 1, "graue-bucht", 12.0, 12.0);
	for (who, line) in [(&a, "schlachte huhn"), (&a, "einladen Wanderer4"), (&a, "einladen Wanderer1"), (&a, "betrete"), (&a, "schlachte huhn")] { run(&mut w, who, line); }
	stand(&mut w, 1, "in-m-1", 2.0, 3.0);
	for (who, line) in [(&a, "schlachte huhn"), (&a, "truhe")] { run(&mut w, who, line); }
	stand(&mut w, 1, "in-m-1", 4.0, 3.0);
	for (who, line) in [(&a, "truhe"), (&a, "verstaue mehl"), (&a, "inventory"), (&a, "hinaus")] { run(&mut w, who, line); }
	// a greenhouse's inside (interior.rs, garden.rs): its three beds laid by the sweep, nothing dug or given up inside, the
	// owner's carrots and cabbage, a guest's flower in the community bed, grown through the winter, gone with the building
	for (p, k) in [("samen-moehre", 1), ("samen-strandkohl", 1), ("wasserkanne", 1)] { give(&mut w, &a, p, k); }
	give(&mut w, &e, "samen-strandnelke", 2);
	w.write(building("gh-1", "gewaechshaus", "Gewächshaus", "graue-bucht", 15.0, 10.0, (3.0, 2.0), 1));
	w.tick("sweep");
	w.compare("the greenhouse's inside");
	stand(&mut w, 1, "graue-bucht", 16.0, 12.0);
	for (who, line) in [(&a, "drehe gewächshaus"), (&a, "drehe"), (&a, "turn greenhouse"), (&e, "drehe gewächshaus")] { run(&mut w, who, line); }
	assert!(w.entries_with(r#""turn":"#) >= 1, "the greenhouse did not turn: {said:?}");
	run(&mut w, &a, "drehe gewächshaus");
	stand(&mut w, 1, "graue-bucht", 16.0, 12.0);
	for (who, line) in [(&a, "betrete"), (&a, "look"), (&a, "beet"), (&a, "umgraben"), (&a, "umgraben gemeinschaft")] { run(&mut w, who, line); }
	stand(&mut w, 1, "in-gh-1", 3.0, 2.0);
	for (who, line) in [(&a, "pflanze möhrensamen"), (&a, "pflanze strandkohlsamen"), (&a, "beet aufgeben ja"), (&a, "gieße"), (&a, "schöpfe"), (&a, "pate Wanderer4"), (&a, "einladen Wanderer4")] { run(&mut w, who, line); }
	// the water butt beside the beds: a can, then empty, then one again after eight world hours
	stand(&mut w, 1, "in-gh-1", 2.0, 3.0);
	for (who, line) in [(&a, "schöpfe"), (&a, "schöpfe"), (&a, "gieße")] { run(&mut w, who, line); }
	at.set(at.get() + 9.0 * 3_600_000.0);
	for (who, line) in [(&a, "schöpfe"), (&a, "inventory")] { run(&mut w, who, line); }
	stand(&mut w, 1, "in-gh-1", 3.0, 2.0);
	stand(&mut w, 4, "graue-bucht", 16.0, 12.0);
	run(&mut w, &e, "betrete gewächshaus");
	stand(&mut w, 4, "in-gh-1", 5.0, 2.0);
	for (who, line) in [(&e, "pflanze strandnelkensamen"), (&e, "ernte"), (&e, "beet aufgeben ja")] { run(&mut w, who, line); }
	// winter: under glass the plants move on, the year set so that now is winter
	at.set(at.get() + 30.0 * 3_600_000.0);
	let day = world_now(&mut w, at.get()) / 86_400_000.0;
	w.write(obj! { "type" => "Setting", "fields" => obj! { "key" => "year.days", "value" => day * 1.1 } });
	w.call("gardenTick", None);
	for (who, line) in [(&a, "beet"), (&e, "ernte")] { run(&mut w, who, line); }
	assert!(w.take(obj! { "type" => "Setting", "fields" => obj! { "key" => "year.days" } }));
	assert!(w.entries_with("Drinnen im Gewächshaus") >= 1, "no greenhouse inside");
	assert!(w.entries_with(r#""of":"gh-1""#) >= 3, "the greenhouse's beds are missing");
	assert!(w.take(obj! { "type" => "Building", "fields" => obj! { "buildId" => "gh-1" } }));
	w.tick("sweep");
	w.compare("the greenhouse gone");
	assert!(said.iter().filter(|r| r.as_str() == "ran").count() > 25 && said.iter().filter(|r| r.starts_with("refused")).count() > 10, "{said:?}");
	assert!(w.entries_with("Drinnen im Backhaus") >= 1, "no bakehouse inside");
	assert!(w.entries_with("steht nicht mehr; du stehst draußen") >= 1, "nobody was put out");
	assert!(w.entries_with("Ausgeruht: noch") >= 1, "no rested work");
}
