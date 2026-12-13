// The binary as a process: its capacities from the environment, and the values it refuses.
use phi_space_host::testing::{dir as tmp, start, stored_limits, Running};
use std::path::PathBuf;
use std::process::Command;

const BIN: &str = env!("CARGO_BIN_EXE_forum-space");

fn dir(name: &str) -> PathBuf { tmp(env!("CARGO_TARGET_TMPDIR"), name) }
fn serve(env: &[(&str, &str)]) -> (Running, String) { start(BIN, &[], env) }

#[test]
fn it_takes_its_capacities_from_the_environment() {
	let d = dir("forum");
	let (path, file) = (d.join("c.sock"), d.join("data/c.sqlite"));
	let listen = format!("unix:{}", path.display());
	let env = [("FORUM_LISTEN", listen.as_str()), ("FORUM_SQLITE", file.to_str().unwrap()), ("FORUM_MEM", "")];
	let (server, line) = serve(&env);
	assert_eq!(line.trim(), format!("[space] ready on {listen} (db {})", file.display()));
	drop(server);
	let limits = stored_limits(&file);
	// claims 1024 MiB, entries 256 MiB, the document both and 256 MiB besides
	assert!(limits.contains(r#""maxClaimBytes":1073741824"#) && limits.contains(r#""maxSpaceBytes":268435456"#) && limits.contains(r#""maxDocBytes":1610612736"#) && limits.contains(r#""maxRegsPerOwner":1000"#), "{limits}");
	for (name, value, reason) in [
		("FORUM_MAX_CLAIM_MIB", "0", "must be a positive safe integer"), ("FORUM_MAX_CLAIM_MIB", "1.5", "must be a positive safe integer"), ("FORUM_MAX_CLAIM_MIB", "x", "must be a positive safe integer"),
		("FORUM_MAX_SPACE_MIB", "0", "FORUM_MAX_SPACE_MIB must be a positive safe integer"), ("FORUM_MAX_SPACE_MIB", "x", "FORUM_MAX_SPACE_MIB must be a positive safe integer"),
		// a document too small for claims, entries and the margin
		("FORUM_MAX_DOC_MIB", "1280", "must be at least FORUM_MAX_CLAIM_MIB + FORUM_MAX_SPACE_MIB + 64"),
	] {
		let out = Command::new(BIN).envs(env).env(name, value).output().unwrap();
		assert_eq!(out.status.code(), Some(1), "{name}={value}");
		assert!(String::from_utf8_lossy(&out.stderr).contains(reason), "{name}={value}: {}", String::from_utf8_lossy(&out.stderr));
	}
	// FORUM_MAX_SPACE_MIB derives the document unless it is named
	let d2 = dir("forum-space");
	let (path2, file2) = (d2.join("c.sock"), d2.join("data/c.sqlite"));
	let listen2 = format!("unix:{}", path2.display());
	let (server2, _) = serve(&[("FORUM_LISTEN", listen2.as_str()), ("FORUM_SQLITE", file2.to_str().unwrap()), ("FORUM_MEM", ""), ("FORUM_MAX_SPACE_MIB", "512")]);
	drop(server2);
	let limits2 = stored_limits(&file2);
	assert!(limits2.contains(r#""maxSpaceBytes":536870912"#) && limits2.contains(r#""maxDocBytes":1879048192"#), "{limits2}");
}
