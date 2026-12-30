//! What the comparisons with the frozen TypeScript engine share: the oracle (the commit the port follows, unpacked into
//! the target folder once with `git archive`, its node_modules linked to the checkout's, `phi-spaces` pointing at the
//! archive's own root, so the oracle is the frozen library too) and the engine's environment, the same for this process
//! and the node processes it starts. `MMO_ORACLE` names another tree. A frozen commit before the directory split has the
//! old layout (the package at the repository root), one after it the package in spaces/ (docs/umstellung-verzeichnisse.en.md);
//! either way the oracle's package borrows the checkout's spaces/ node_modules, and its spaces-mmo links `phi-spaces` to it.
//! `MMO_ORACLE_COMMIT` unpacks another recorded commit the same way (a new state of the grid switch, plan section 6 case 3),
//! and `SPACES_MMO_GRID_SCALE` is kept, so both engines load the oracle's world at that scale (one set in the shell changes a
//! plain `cargo test` as well; scale 2 needs an oracle with `world-scale2.json`, a commit of phase 2).
#![allow(dead_code)]
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Once;

/// The commit the port follows (docs/rust-portierung.en.md, R8.2). On new-world the grid switch moves it with each step
/// that changes entries (af44c17: the large ship step 3b, docs/schiff-plan-2026-12-07.en.md; before 65901f9, a road's cells in RoadCells entries); a merge of master that moves it too keeps
/// the later of the two by hand.
pub const FROZEN: &str = "af44c17";

/// The top of the checkout (this crate is spaces-mmo/rust/mmo-engine): `git archive` has to run there, as from a
/// subdirectory it packs only that one.
pub fn repo() -> PathBuf { Path::new(env!("CARGO_MANIFEST_DIR")).join("../../..").canonicalize().expect("the checkout") }

/// The engine's environment: messages kept as entries, no model calls, the clock's default rate, the tick floors off, the settings read anew each time (their cache runs on the real clock),
/// the wind on. Set in this process (the Rust engine reads it) before any node process starts (they inherit it).
pub fn pin_env() {
	static ONCE: Once = Once::new();
	ONCE.call_once(|| {
		for (k, v) in std::env::vars() { if k.starts_with("SPACES_MMO_") && k != "SPACES_MMO_GRID_SCALE" { std::env::remove_var(&k); let _ = v; } }
		for (k, v) in [("SPACES_MMO_MSG_TRANSIENT", "0"), ("SPACES_MMO_LLM", ""), ("SPACES_MMO_TICK_FLOORS", "0"), ("SPACES_MMO_WORLD", "leuchtfeuer"), ("SPACES_MMO_SETTINGS_MS", "1"), ("SPACES_MMO_LAND_MIN", "0")] { std::env::set_var(k, v); }
	});
}

fn link(from: &Path, to: &Path) { if !to.exists() && to.symlink_metadata().is_err() { std::os::unix::fs::symlink(from, to).unwrap_or_else(|e| panic!("link {}: {e}", to.display())); } }

/// The oracle's root.
pub fn oracle() -> PathBuf {
	pin_env();
	if let Ok(o) = std::env::var("MMO_ORACLE") { return PathBuf::from(o); }
	static ONCE: Once = Once::new();
	let commit = std::env::var("MMO_ORACLE_COMMIT").unwrap_or_else(|_| FROZEN.to_string());
	let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join(format!("mmo-oracle-{commit}"));
	ONCE.call_once(|| {
		let done = root.join(".unpacked");
		if !done.exists() {
			let _ = std::fs::remove_dir_all(&root);
			std::fs::create_dir_all(&root).unwrap();
			let st = Command::new("sh").arg("-c").arg(format!("git -C '{}' archive {commit} | tar -x -C '{}'", repo().display(), root.display())).status().expect("git and tar");
			assert!(st.success(), "git archive {commit} failed");
			let repo = repo();
			// the oracle's package: spaces/ after the split, the root before it
			let split = root.join("spaces/package.json").exists();
			let pkg = if split { root.join("spaces") } else { root.clone() };
			link(&repo.join("spaces/node_modules"), &pkg.join("node_modules"));
			link(&repo.join("spaces/agent/node_modules"), &pkg.join("agent/node_modules"));
			let nm = root.join("spaces-mmo/node_modules");
			std::fs::create_dir_all(&nm).unwrap();
			for e in std::fs::read_dir(repo.join("spaces-mmo/node_modules")).unwrap() {
				let e = e.unwrap();
				if e.file_name() == "phi-spaces" { continue; }
				link(&e.path(), &nm.join(e.file_name()));
			}
			link(Path::new(if split { "../../spaces" } else { "../.." }), &nm.join("phi-spaces"));
			std::fs::write(&done, &commit).unwrap();
		}
	});
	root
}
