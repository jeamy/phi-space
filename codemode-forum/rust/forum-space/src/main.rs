// The space process of codemode-forum in Rust: what codemode-forum/server/space-host.ts is, from the same environment and
// with the same ready line. One store with the capacities of `persistentSpaceLimits` and the Process entry, on
// phi-space-host.
use phi_json::{obj, Json, FOREVER};
use phi_space_host::{env, fail, local, make_parent, Instance, MIB};
use std::path::PathBuf;

/// `persistentSpaceLimits`.
fn forum_capacity() -> Result<(f64, f64, f64), String> {
	let bytes = |name: &str, fallback: f64| -> Result<f64, String> {
		let value = match std::env::var(name).ok().map(|v| v.trim().to_owned()).filter(|v| !v.is_empty()) {
			Some(raw) => raw.parse::<f64>().unwrap_or(f64::NAN),
			None => fallback,
		};
		if !(value >= 1.0 && value.trunc() == value && value * MIB <= FOREVER) {
			return Err(format!("{name} must be a positive safe integer in MiB"));
		}
		Ok(value * MIB)
	};
	let (claim, space) = (bytes("FORUM_MAX_CLAIM_MIB", 1024.0)?, space_bytes()?);
	// the whole document holds the claims, the entries and the rest (outbox, transactions, waiters): room for all three
	let doc = bytes("FORUM_MAX_DOC_MIB", (claim + space) / MIB + DOC_RESERVE_MIB)?;
	if doc < claim + space + DOC_MARGIN_MIB * MIB {
		return Err(format!("FORUM_MAX_DOC_MIB must be at least FORUM_MAX_CLAIM_MIB + FORUM_MAX_SPACE_MIB + {DOC_MARGIN_MIB}"));
	}
	Ok((claim, space, doc))
}

/// What the document keeps beyond claims and entries by default, and at least.
const DOC_RESERVE_MIB: f64 = 256.0;
const DOC_MARGIN_MIB: f64 = 64.0;
const CORE_CLAIM_MIB: f64 = 32.0;
const CORE_DOC_MIB: f64 = 128.0;

/// `spaceBytes`: how many MiB the entries hold together (FORUM_MAX_SPACE_MIB, default 256).
fn space_bytes() -> Result<f64, String> {
	let value = match std::env::var("FORUM_MAX_SPACE_MIB").ok().map(|v| v.trim().to_owned()).filter(|v| !v.is_empty()) {
		Some(raw) => raw.parse::<f64>().unwrap_or(f64::NAN),
		None => 256.0,
	};
	if !(value >= 1.0 && value.trunc() == value && value * MIB <= FOREVER) {
		return Err("FORUM_MAX_SPACE_MIB must be a positive safe integer in MiB".to_owned());
	}
	Ok(value * MIB)
}

/// The one store and the ready line the starter waits for.
fn instances() -> (Vec<Instance>, String) {
	let mem = env("FORUM_MEM").as_deref() == Some("1");
	let file = (!mem).then(|| env("FORUM_SQLITE").map_or_else(|| local().join("forum-space.sqlite"), PathBuf::from));
	let mut limits = obj! { "maxTxnsPerOwner" => 1000.0, "maxWaitersPerOwner" => 1000.0, "maxRegsPerOwner" => 1000.0 };
	if let Some(f) = &file {
		let (claim, space, doc) = forum_capacity().unwrap_or_else(|e| fail(e));
		if let Json::Object(o) = &mut limits {
			o.insert("maxClaimBytes", Json::Number(claim));
			o.insert("maxSpaceBytes", Json::Number(space));
			o.insert("maxDocBytes", Json::Number(doc));
		}
		make_parent(f);
	} else if env("FORUM_MAX_SPACE_MIB").map(|v| !v.trim().is_empty()).unwrap_or(false) {
		// in memory (tests) the entries' limit still applies, so a test can set it low; a larger one raises the document too
		let space = space_bytes().unwrap_or_else(|e| fail(e));
		let need = (CORE_CLAIM_MIB + DOC_MARGIN_MIB) * MIB + space;
		if let Json::Object(o) = &mut limits {
			o.insert("maxSpaceBytes", Json::Number(space));
			if need > CORE_DOC_MIB * MIB {
				o.insert("maxDocBytes", Json::Number(need));
			}
		}
	}
	// `retentionLimits`: tests only, unset in production
	if let Json::Object(o) = &mut limits {
		for (name, key, unit) in [("FORUM_MAX_LOG_KIB", "maxLogBytes", 1024.0), ("FORUM_CLAIM_RESULT_S", "claimResultMs", 1000.0)] {
			if let Some(raw) = env(name).map(|v| v.trim().to_owned()).filter(|v| !v.is_empty()) {
				let v = raw.parse::<f64>().unwrap_or(f64::NAN);
				if !(v >= 1.0 && v.trunc() == v && v * unit <= FOREVER) {
					fail(format!("{name} must be a positive integer"));
				}
				o.insert(key, Json::Number(v * unit));
			}
		}
	}
	let listen = env("FORUM_LISTEN").unwrap_or_else(|| "unix:/tmp/codemode-forum-space.sock".to_owned());
	let line = format!("[space] ready on {listen} (db {})", file.as_ref().map_or_else(|| "memory".to_owned(), |f| f.display().to_string()));
	(vec![Instance { listen, file, peer: "peer-forum", wake_on_commit: false, max_inflight: 32, limits, locks: vec![], presence: Some("FORUM_HOST_NAME"), compact_ms: 0, task: None }], line)
}

fn main() {
	phi_space_host::abort_on_panic();
	let (instances, line) = instances();
	phi_space_host::run(instances, line)
}
