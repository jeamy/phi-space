//! The operations of src/core.ts on one space (docs/rust-portierung.en.md, R1; member admission, run gates and restore
//! in modules of their own):
//! entries, templates, leases, `settle` and expiry, transactions, subscriptions (notify) and waits with their events in
//! the outbox or a consumer's mailbox (and fanout jobs when they are full), parked requests, the change stream records,
//! the commit budget, reads, counts, pages and `changes`. Claims and generations are in `claims`, mailboxes in
//! `mailbox`.
//!
//! The statement order is the TypeScript one, also where it is not the obvious one: an operation that fails after
//! `settle` keeps what `settle` did (a store rolls the commit back; the core does not), so a check moved before or after
//! a mutation would be a different semantics.
//!
//! What a space keeps beside its document, as core.ts does in WeakMaps, is kept here beside `state`: the batch of the
//! running commit, its byte budget and the expiry watermark. The watermark is not only a speed-up: `nextExpiry` answers
//! from it, and it can be stale low.
//!
//! Document fields this core does not know are refused with `NotPorted` before operations change them (`assert_ported`,
//! an allowlist). Member admission, completion profiles, RunGates, negative claims, a principal deletion's fence and what
//! a restore leaves (`restore.rs`) are supported.
use phi_json::num_of;
use crate::state::{EntryRec, RegRec, ScalarKey, SpaceState, TxnRec, WaiterRec};
use std::rc::Rc;
use crate::stream::{self, Collected, Open};
use phi_json::{number_text, obj, Json, Object, FOREVER};

/// Lease.ANY: the space picks the duration.
pub const ANY: f64 = -1.0;
pub(crate) const DEFAULT_LEASE_MS: f64 = 3_600_000.0;
/// Kind, ids, sequence, target, count of an event.
const EVENT_OVERHEAD: f64 = 256.0;
/// The envelope of a change page: stream id, revisions, flags.
const CHANGES_OVERHEAD: f64 = 160.0;
/// Claim and result, batch envelope, bookkeeping of one commit.
const COMMIT_FIXED: f64 = 1024.0;
/// What expiring one entry may write.
const EXPIRE_COST: f64 = 128.0;

/// An error as core.ts throws it: the class name and the message.
#[derive(Clone, Debug, PartialEq)]
pub struct CoreError {
	pub class: &'static str,
	pub message: String,
	/// `ResponseBudgetTooSmall`: the bytes the next element needs.
	pub required: Option<f64>,
}
impl std::fmt::Display for CoreError {
	fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result { write!(f, "{}: {}", self.class, self.message) }
}
impl std::error::Error for CoreError {}

pub fn error(class: &'static str, message: impl Into<String>) -> CoreError { CoreError { class, message: message.into(), required: None } }
fn limit(m: impl Into<String>) -> CoreError { error("LimitError", m) }
pub fn exhausted(m: impl Into<String>) -> CoreError { error("ResourceExhausted", m) }
pub fn illegal(m: impl Into<String>) -> CoreError { error("IllegalArgumentError", m) }
pub fn permission(m: impl Into<String>) -> CoreError { error("PermissionError", m) }
pub fn routing(m: impl Into<String>) -> CoreError { error("RoutingConflict", m) }
pub fn conflict(m: impl Into<String>) -> CoreError { error("RunGateConflict", m) }
fn violation(m: impl Into<String>) -> CoreError { error("CompletionViolation", m) }
pub fn too_small(required: f64) -> CoreError {
	CoreError { required: Some(required), ..error("ResponseBudgetTooSmall", format!("the next element needs {} bytes of budget", n(required))) }
}
/// The space or an argument is outside what the Rust core does so far.
pub fn not_ported(m: impl Into<String>) -> CoreError { error("NotPorted", m) }

pub type Result<T> = std::result::Result<T, CoreError>;

/// A number as a JavaScript template literal writes it.
fn n(x: f64) -> String { number_text(x) }
/// A value as `${v}` writes it (ids and transaction ids in messages).
pub fn js_string(v: &Json) -> String {
	match v {
		Json::String(s) => s.clone(),
		Json::Number(x) => n(*x),
		Json::Bool(b) => b.to_string(),
		Json::Null => "null".into(),
		Json::Object(_) => "[object Object]".into(),
		Json::Array(a) => a.iter().map(|x| if matches!(x, Json::Null) { String::new() } else { js_string(x) }).collect::<Vec<_>>().join(","),
	}
}
pub fn bytes(v: &Json) -> f64 { v.json_bytes() as f64 }
/// JavaScript's default string order (`Array.prototype.sort`): by UTF-16 code units.
pub(crate) use phi_json::utf16_cmp as js_cmp;
/// `Number.isInteger`.
fn is_integer(v: Option<&Json>) -> Option<f64> {
	match v {
		Some(Json::Number(x)) if x.is_finite() && x.trunc() == *x => Some(*x),
		_ => None,
	}
}
/// JavaScript's `.length` of a string: UTF-16 code units.
fn js_len(s: &str) -> f64 { s.encode_utf16().count() as f64 }
pub use phi_json::truthy;

macro_rules! limits {
	($($field:ident $key:literal = $default:expr),* $(,)?) => {
		/// Quotas of a space (`Limits` in core.ts): the defaults, overridden by the space's own `limits`.
		#[derive(Clone, Debug, PartialEq)]
		pub struct Limits { $(pub $field: f64),* }
		pub const DEFAULT_LIMITS: Limits = Limits { $($field: $default),* };
		const LIMIT_KEYS: &[&str] = &[$($key),*];
		impl Limits {
			/// `limitsOf`: the defaults in their order, then what the space sets.
			pub fn to_json(&self) -> Json {
				let mut o = Object::new();
				$(o.insert($key, Json::Number(self.$field));)*
				Json::Object(o)
			}
			pub fn of(own: Option<&Object>) -> Limits {
				let mut l = DEFAULT_LIMITS;
				if let Some(o) = own { $(if let Some(Json::Number(x)) = o.get($key) { l.$field = *x; })* }
				l
			}
		}
	};
}
const KIB: f64 = 1024.0;
const MIB: f64 = 1024.0 * 1024.0;
const HOUR: f64 = 3_600_000.0;
limits! {
	max_entry_bytes "maxEntryBytes" = 64.0 * KIB,
	max_type_chars "maxTypeChars" = 128.0,
	max_types "maxTypes" = 16.0,
	max_entries "maxEntries" = FOREVER,
	max_entries_per_owner "maxEntriesPerOwner" = FOREVER,
	max_regs_per_owner "maxRegsPerOwner" = 20.0,
	max_waiters_per_owner "maxWaitersPerOwner" = 20.0,
	max_txns_per_owner "maxTxnsPerOwner" = 20.0,
	max_space_bytes "maxSpaceBytes" = 64.0 * MIB,
	notify_interval_ms "notifyIntervalMs" = 1000.0,
	claim_result_ms "claimResultMs" = 24.0 * HOUR,
	generation_admit_ms "generationAdmitMs" = HOUR,
	max_claim_bytes "maxClaimBytes" = 32.0 * MIB,
	max_outbox_bytes "maxOutboxBytes" = 8.0 * MIB,
	max_doc_bytes "maxDocBytes" = 128.0 * MIB,
	max_commit_bytes "maxCommitBytes" = 192.0 * KIB,
	max_frame_bytes "maxFrameBytes" = 256.0 * KIB,
	max_event_bytes "maxEventBytes" = 160.0 * KIB,
	max_log_bytes "maxLogBytes" = 4.0 * MIB,
	max_snapshot_bytes "maxSnapshotBytes" = 64.0 * MIB,
	max_snapshots "maxSnapshots" = 16.0,
	snapshot_ttl_ms "snapshotTtlMs" = 60_000.0,
	max_mailbox_bytes "maxMailboxBytes" = 8.0 * MIB,
	mailbox_ttl_ms "mailboxTtlMs" = 7.0 * 24.0 * HOUR,
	max_job_bytes "maxJobBytes" = 16.0 * MIB,
}

/// Absolute time `ms` after `now`; FOREVER (or anything reaching it) stays FOREVER instead of overflowing.
pub fn until(now: f64, ms: f64) -> f64 { if ms >= FOREVER - now { FOREVER } else { now + ms } }

/// A timeout (duration) into an absolute deadline; FOREVER never passes.
pub fn deadline_of(now: f64, timeout: Option<&Json>) -> Result<f64> {
	let Some(Json::Number(t)) = timeout else { return Err(illegal("bad timeout")) };
	if *t < 0.0 {
		return Err(illegal("negative timeout"));
	}
	Ok(until(now, *t))
}
/// A stored wait's template (`assert_ported` checked that it parses).
fn waiter_template(w: &WaiterRec) -> Template { Template::from_json(Some(&w.template)).unwrap_or(Template::Any) }
fn reg_template(r: &RegRec) -> Template { Template::from_json(Some(&r.template)).unwrap_or(Template::Any) }

/// Leases are granted as requested: FOREVER never expires, ANY gets the default.
fn grant(requested: Option<&Json>, now: f64) -> Result<f64> {
	let Some(Json::Number(r)) = requested else { return Err(illegal("bad lease")) };
	if *r < 0.0 && *r != ANY {
		return Err(illegal("negative lease"));
	}
	Ok(until(now, if *r == ANY { DEFAULT_LEASE_MS } else { *r }))
}

/// `===` on JSON values: objects and arrays are never the same value here (each comes from its own parse).
pub(crate) fn strict_eq(a: &Json, b: &Json) -> bool {
	match (a, b) {
		(Json::Null, Json::Null) => true,
		(Json::Bool(x), Json::Bool(y)) => x == y,
		(Json::Number(x), Json::Number(y)) => x == y,
		(Json::String(x), Json::String(y)) => x == y,
		_ => false,
	}
}

/// core.ts `deepEqual`: structural, objects by their keys in any order.
pub fn deep_equal(a: &Json, b: &Json) -> bool {
	match (a, b) {
		(Json::Array(x), Json::Array(y)) => x.len() == y.len() && x.iter().zip(y).all(|(p, q)| deep_equal(p, q)),
		(Json::Object(x), Json::Object(y)) => x.len() == y.len() && x.iter().all(|(k, v)| y.get(k).is_some_and(|w| deep_equal(v, w))),
		_ => strict_eq(a, b),
	}
}

/// A template: absent or null type, id and fields are wildcards, and so is a null field; `Any` (a null template) matches
/// every entry.
#[derive(Clone, Debug, PartialEq)]
pub enum Template {
	Any,
	Of { id: Option<Json>, type_: Option<Json>, fields: Vec<(String, Json)> },
}

impl Template {
	/// The template of a request; shapes core.ts would read through JavaScript's coercions are refused.
	pub fn from_json(v: Option<&Json>) -> Result<Template> {
		match v {
			None | Some(Json::Null) => Ok(Template::Any),
			Some(Json::Object(o)) => {
				let set = |k: &str| o.get(k).filter(|v| !v.is_null()).cloned();
				let fields = match o.get("fields") {
					None | Some(Json::Null) => vec![],
					Some(Json::Object(f)) => f.iter().map(|(k, v)| (k.to_owned(), v.clone())).collect(),
					Some(_) => return Err(not_ported("template fields that are not an object")),
				};
				Ok(Template::Of { id: set("id"), type_: set("type"), fields })
			}
			Some(_) => Err(not_ported("a template that is not an object")),
		}
	}
	pub fn matches(&self, e: &EntryRec) -> bool {
		let Template::Of { id, type_, fields } = self else { return true };
		if id.as_ref().is_some_and(|id| id.as_str() != Some(e.id.as_str())) {
			return false; // exact entry id
		}
		if type_.as_ref().is_some_and(|t| !t.as_str().is_some_and(|t| e.types.iter().any(|x| x == t))) {
			return false; // subtype matching
		}
		// a null field is a wildcard: you cannot search for a null field (as in Jini)
		fields.iter().filter(|(_, v)| !v.is_null()).all(|(k, v)| e.fields.get(k).is_some_and(|w| deep_equal(v, w)))
	}
}

/// `directoryEntry`: Capability and MemberStatus entries are published by trusted host code only.
fn directory_draft(entry: &Json) -> bool {
	let is = |t: &Json| matches!(t.as_str(), Some("Capability" | "MemberStatus"));
	entry.get("type").is_some_and(is) || entry.get("types").and_then(Json::as_array).is_some_and(|a| a.iter().any(is))
}
fn directory_rec(e: &EntryRec) -> bool { [&e.type_].into_iter().chain(&e.types).any(|t| t == "Capability" || t == "MemberStatus") }

/// The supertypes of an entry draft (`entry.types ?? []`); other shapes are read by JavaScript's coercions and refused.
fn draft_types(entry: &Json) -> Result<Vec<String>> {
	match entry.get("types") {
		None | Some(Json::Null) => Ok(vec![]),
		Some(Json::Array(a)) => a.iter().map(|t| t.as_str().map(str::to_owned).ok_or_else(|| not_ported("a supertype that is not a string"))).collect(),
		Some(_) => Err(not_ported("entry types that are not an array")),
	}
}
/// What a caller's draft may name.
fn check_types(type_: &str, supertypes: &[String], lim: &Limits) -> Result<()> {
	if js_len(type_) > lim.max_type_chars {
		return Err(limit(format!("type name longer than {} characters", n(lim.max_type_chars))));
	}
	if supertypes.len() as f64 + 1.0 > lim.max_types {
		return Err(limit(format!("more than {} types", n(lim.max_types))));
	}
	if supertypes.iter().any(|t| js_len(t) > lim.max_type_chars) {
		return Err(limit("bad or too long supertype name"));
	}
	Ok(())
}
/// The type first, no duplicates.
fn type_list(type_: &str, supertypes: Vec<String>) -> Vec<String> {
	let mut types = vec![type_.to_owned()];
	for t in supertypes {
		if !types.contains(&t) {
			types.push(t);
		}
	}
	types
}
fn draft_parts(entry: &Json) -> Result<(String, Object)> {
	let type_ = match entry.get("type") {
		Some(Json::String(t)) if !t.is_empty() => t.clone(),
		_ => return Err(illegal("entry needs a type")),
	};
	match entry.get("fields") {
		Some(Json::Object(f)) => Ok((type_, f.iter().map(|(k, v)| (k, v.json_copy())).collect())),
		_ => Err(illegal("entry fields must be an object")),
	}
}

/// Host code (`as` absent) may touch anything; a conversation only what it owns.
fn may_use(owner: &Json, as_: Option<&Json>) -> bool { as_.is_none_or(|a| !owner.is_null() && strict_eq(owner, a)) }

/// What callers see of an entry; with the space's id it also carries the global id.
pub fn view(e: &EntryRec, space_id: Option<&str>) -> Json {
	let mut o = Object::new();
	o.insert("id", e.id.as_str().into());
	if let Some(s) = space_id.filter(|s| !s.is_empty()) {
		o.insert("gid", format!("{s}/{}", e.id).into());
	}
	o.insert("type", e.type_.as_str().into());
	o.insert("types", Json::Array(e.types.iter().map(|t| t.as_str().into()).collect()));
	o.insert("fields", Json::Object(e.fields.clone()));
	o.insert("owner", e.owner.clone());
	if e.restored_unverified {
		o.insert("restoredUnverified", Json::Bool(true));
	}
	Json::Object(o)
}
pub(crate) fn put_op(e: &EntryRec) -> Json {
	let mut o = Object::new();
	o.insert("op", "put".into());
	o.insert("id", e.id.as_str().into());
	o.insert("type", e.type_.as_str().into());
	o.insert("types", Json::Array(e.types.iter().map(|t| t.as_str().into()).collect()));
	o.insert("fields", Json::Object(e.fields.clone()));
	o.insert("expires", Json::Number(e.expires));
	o.insert("owner", e.owner.clone());
	if e.restored_unverified {
		o.insert("restoredUnverified", Json::Bool(true));
	}
	Json::Object(o)
}
fn transient_op(e: &EntryRec) -> Json {
	let Json::Object(mut o) = put_op(e) else { unreachable!() };
	o.insert("transient", Json::Bool(true));
	Json::Object(o)
}
fn lease(id: &str, expires: f64) -> Json { obj! { "id" => id, "expires" => expires } }

/// `seqOf`: the trailing number of an id (the page cursor).
fn seq_of(id: &str) -> f64 {
	let digits = id.len() - id.bytes().rev().take_while(u8::is_ascii_digit).count();
	id[digits..].parse().unwrap_or(0.0)
}

/// `bytePage`: as many whole elements from `offset` on as fit `cap` encoded bytes with what `make` adds; at least one.
pub(crate) fn byte_page(source: &[Json], offset: usize, cap: f64, make: impl Fn(Vec<Json>, Option<usize>) -> Json) -> Result<Json> {
	let mut items = vec![];
	let mut contents = 0.0;
	for i in offset..source.len() {
		let next = (i + 1 < source.len()).then_some(i + 1);
		let size = bytes(&source[i]);
		let required = bytes(&make(vec![], next)) + contents + size + items.len() as f64;
		if required > cap {
			if items.is_empty() {
				return Err(too_small(required));
			}
			return Ok(make(items, Some(i)));
		}
		items.push(source[i].clone());
		contents += size;
	}
	let result = make(items, None);
	let total = bytes(&result);
	if total > cap { Err(too_small(total)) } else { Ok(result) }
}

/// How a count or a list sees an entry on a snapshot that may not be settled.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Standing {
	Expired,
	Locked,
	Uncommitted,
	Visible,
}

/// A subscription or wait about to be added, counted as if it were there.
#[derive(Clone, Copy)]
pub(crate) enum Extra<'a> {
	None,
	Waiter(&'a WaiterRec),
	Reg(&'a RegRec),
}

#[derive(Clone, Copy)]
enum Leased {
	Reg(usize),
	Waiter(usize),
	Entry(usize),
	Txn(usize),
}

enum Found {
	At(usize),
	None,
	Locked,
}

/// A source of random bytes (generation nonces and the signing key).
pub type Random = Box<dyn FnMut(usize) -> Vec<u8> + Send>;

/// One space: its document and what core.ts keeps beside it.
pub struct Space {
	pub state: SpaceState,
	/// The wall clock, where core.ts reads `Date.now()` itself (a new mailbox, an ack); the driver sets it to the line's
	/// `now`.
	pub clock: f64,
	random: Random,
	/// The batch of the running commit (stream.ts `open`).
	open: Option<Open>,
	/// Bytes the running commit has charged (core.ts `commitBudgets`); none outside a commit.
	budget: Option<f64>,
	/// The smallest `expires` of the entries that stayed at the last full sweep (core.ts `expiryWatermarks`); can only
	/// be stale low. `None`: not swept yet. Infinity is a value of its own (nothing stayed).
	watermark: Option<f64>,
	/// A proven Router placed the write at hand (`permitRoutedWrite`); never stored.
	pub router_permit: bool,
	/// Documents to write in the running commit beside this space: kind, key, version, value.
	pub doc_writes: Vec<(String, String, i64, String)>,
	/// The registry is to name this incarnation for the Space in the same commit (a restore: `Registry.spaces[id].incarnation`).
	pub registry_incarnation: Option<String>,
	/// The document came with claims that are not records (looked for once: a space holds a day of claims).
	unported_claims: bool,
	/// The historical claims are on the disk (a store's map part): their bytes are the tally kept beside them.
	/// The historical claims (`restoredClaims`) as a map part on the disk, read through it like `rpc.claims` (TypeScript keeps a
	/// `DiskMap` for every on-disk part); `None`: the map in `state.rest` is all there is.
	pub restored_disk: Option<crate::state::DiskClaims>,
	/// The watermark a store's next commit starts from: core.ts keeps it on the published entries array
	/// (`committedWatermarks`), so a commit that leaves the entries as they were passes on what it set.
	committed_watermark: Option<f64>,
	/// What a tracked commit set as the watermark of the entries it began with (`setWatermark`).
	marked: Option<f64>,
	/// What the running commit changed, while a host tracks it.
	pub(crate) tracking: Option<Tracking>,
}

/// What a tracked commit changed in the parts of a space, and what undoes it.
/// The parts of `rest` that can be large and that few commits change.
const UNDONE_REST: [&str; 2] = ["outbox", "jobs"];

#[derive(Debug)]
pub(crate) struct Tracking {
	/// The state as the commit found it, without its parts (entries, the stream log and the claims are undone from
	/// their logs instead of copied).
	head: SpaceState,
	/// The watermark of the state as the commit found it: a commit that fails leaves that state, not its draft.
	watermark: Option<f64>,
	stream_rev: f64,
	dropped: Vec<crate::state::Batch>,
	/// Claims and generations the commit changed, each with how it was before (none: it was not there), in order of first
	/// touch. Map parts change in place and are undone by assignment, as draft.ts does: a key the commit deleted comes
	/// back at the end of its map, not where it was (later sweeps go by that order).
	claims: Vec<(String, Option<Json>)>,
	claims_seen: std::collections::HashSet<String>,
	pub(crate) generations: Vec<(String, Option<Json>)>,
	/// How many mailboxes there were (`None`: no map yet), and each one as it was before the commit changed it.
	boxes_at_begin: Option<usize>,
	boxes: Vec<(usize, crate::state::Mailbox)>,
	/// The mailboxes as they were when the commit replaced them as a whole (a restore, an authority transition).
	boxes_replaced: Option<Option<Vec<(String, crate::state::Mailbox)>>>,
	/// Each of `UNDONE_REST` as it was before the commit changed it.
	rest: Vec<(&'static str, Option<Json>)>,
	/// Parts the commit replaced as a whole (a restore), and the claims and stream as they were before it.
	pub(crate) cleared: Vec<&'static str>,
	pub(crate) replaced: Option<(Option<crate::state::RpcState>, Option<crate::state::StreamState>)>,
	/// The stream's log was replaced as a whole: every batch it held goes, the new ones follow in order.
	pub(crate) log_replaced: bool,
	/// The historical claims it changed, each with how it was before (none: it was not there).
	pub(crate) restored: Vec<(String, Option<Json>)>,
}

/// What a tracked commit changed, for the rows a store writes (`Space::end_commit`).
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Changes {
	/// The entries' changes, oldest first.
	pub entries: Vec<crate::state::EntryUndo>,
	/// Stream batches that left the log (their revisions), and the revision the log had before the commit.
	pub dropped_revs: Vec<f64>,
	pub stream_rev: f64,
	/// Keys of the claims and generations it changed (each present now, or deleted).
	pub claims: Vec<String>,
	pub generations: Vec<String>,
	/// Map parts on the disk replaced as a whole (`partClear`, then every record they hold now), and the historical
	/// claims changed.
	pub cleared: Vec<&'static str>,
	pub restored: Vec<String>,
	/// The stream's log replaced as a whole (its old batches go row by row, as an array part does).
	pub log_replaced: bool,
}

impl Space {
	pub fn new(state: SpaceState, random: Random) -> Space {
		let unported_claims = state.rpc.as_ref().and_then(|r| r.claims.memory()).is_some_and(|m| m.iter().any(|(_, c)| c.as_object().is_none()));
		Space { unported_claims, restored_disk: None, committed_watermark: None, marked: None, state, clock: 0.0, random, open: None, budget: None, watermark: None, router_permit: false, doc_writes: vec![], registry_incarnation: None, tracking: None }
	}

	/// A commit as the TypeScript host runs one: on a fresh draft (the watermark, the budget and the open batch start
	/// anew), and with what it changes in the parts recorded (`end_commit`) so that
	/// it can be written as rows or undone (`rollback`).
	pub fn begin_tracked_commit(&mut self) {
		self.begin_commit();
		// a permit for a routed write belongs to the draft of one commit (member-admission.ts keeps it by the draft)
		self.router_permit = false;
		let watermark = self.watermark.take();
		self.watermark = self.committed_watermark;
		self.marked = None;
		let entries = std::mem::take(&mut self.state.entries);
		let log = self.state.stream.as_mut().map(|s| std::mem::take(&mut s.log));
		let claims = self.state.rpc.as_mut().map(|r| std::mem::take(&mut r.claims));
		let generations = self.state.rpc.as_mut().map(|r| std::mem::take(&mut r.generations));
		// these keep their place in the head; `rollback` gets them from what a commit saved on its first change of them
		let mailboxes = self.state.mailboxes.take();
		let rest = UNDONE_REST.map(|k| self.state.rest.get_mut(k).map(|v| std::mem::replace(v, Json::Null)));
		let head = self.state.clone();
		for (k, v) in UNDONE_REST.iter().zip(rest) {
			if let (Some(slot), Some(v)) = (self.state.rest.get_mut(k), v) {
				*slot = v;
			}
		}
		let boxes_at_begin = mailboxes.as_ref().map(Vec::len);
		self.state.mailboxes = mailboxes;
		if let (Some(r), Some(g)) = (self.state.rpc.as_mut(), generations) {
			r.generations = g;
		}
		self.state.entries = entries;
		if let (Some(s), Some(l)) = (self.state.stream.as_mut(), log) {
			s.log = l;
		}
		if let (Some(r), Some(c)) = (self.state.rpc.as_mut(), claims) {
			r.claims = c;
		}
		self.state.entries.track();
		let stream_rev = stream::revision_of(&self.state.stream);
		self.tracking = Some(Tracking { head, watermark, stream_rev, dropped: vec![], claims: vec![], claims_seen: Default::default(), generations: vec![], boxes_at_begin, boxes: vec![], boxes_replaced: None, rest: vec![], cleared: vec![], replaced: None, restored: vec![], log_replaced: false });
	}
	/// What the tracked commit changed so far; tracking goes on (a store may still refuse the commit and roll it back).
	pub fn pending_changes(&self) -> Changes {
		let t = self.tracking.as_ref().expect("a tracked commit");
		Changes { entries: self.state.entries.tracked().to_vec(), dropped_revs: t.dropped.iter().map(|b| b.rev).collect(), stream_rev: t.stream_rev, claims: t.claims.iter().map(|(k, _)| k.clone()).collect(), generations: t.generations.iter().map(|(k, _)| k.clone()).collect(), cleared: t.cleared.clone(), restored: t.restored.iter().map(|(k, _)| k.clone()).collect(), log_replaced: t.log_replaced }
	}
	/// What the tracked commit changed; tracking ends.
	pub fn end_commit(&mut self) -> Changes {
		let t = self.tracking.take().expect("a tracked commit");
		let entries = self.state.entries.untrack();
		// entries changed: the published array is a new one, which has no watermark yet
		self.committed_watermark = if entries.is_empty() { self.marked.or(self.committed_watermark) } else { None };
		Changes { entries, dropped_revs: t.dropped.iter().map(|b| b.rev).collect(), stream_rev: t.stream_rev, claims: t.claims.into_iter().map(|(k, _)| k).collect(), generations: t.generations.into_iter().map(|(k, _)| k).collect(), cleared: t.cleared, restored: t.restored.into_iter().map(|(k, _)| k).collect(), log_replaced: t.log_replaced }
	}
	/// Undoes the tracked commit: the state is what it was when the commit began.
	pub fn rollback(&mut self) {
		let t = self.tracking.take().expect("a tracked commit");
		self.watermark = t.watermark;
		// the mark was set on the entries the commit began with, which stay published
		if self.marked.is_some() { self.committed_watermark = self.marked; }
		let mut entries = std::mem::take(&mut self.state.entries);
		let log = entries.untrack();
		entries.undo(log);
		let mut head = t.head;
		head.entries = entries;
		let replaced = t.boxes_replaced;
		head.mailboxes = t.boxes_at_begin.and_then(|n| {
			let mut boxes = match replaced { Some(saved) => saved, None => self.state.mailboxes.take() }?;
			boxes.truncate(n);
			for (i, b) in t.boxes.into_iter().rev().filter(|(i, _)| *i < n) {
				boxes[i].1 = b;
			}
			Some(boxes)
		});
		for k in UNDONE_REST {
			if let Some(slot) = head.rest.get_mut(k) {
				let saved = t.rest.iter().find(|(s, _)| *s == k).and_then(|(_, v)| v.clone());
				*slot = saved.or_else(|| self.state.rest.get(k).cloned()).unwrap_or(Json::Null);
			}
		}
		if let Some(s) = head.stream.as_mut() {
			// the batches the commit added go, the ones it dropped come back in front
			let mut log = self.state.stream.take().map(|s| s.log).unwrap_or_default();
			log.retain(|b| b.rev <= t.stream_rev);
			let mut restored = t.dropped.into_iter().filter(|b| b.rev <= t.stream_rev).collect::<Vec<_>>();
			restored.append(&mut log);
			s.log = restored;
		}
		// the historical claims on the disk: what the commit wrote there comes back as it was (the map in `head.rest` is a copy)
		if let Some(d) = self.restored_disk.as_mut() {
			for (k, before) in t.restored.iter().rev() {
				d.write(k, before.clone());
			}
		}
		if let Some(r) = head.rpc.as_mut() {
			let now = self.state.rpc.take().expect("rpc stays once made");
			let mut claims = now.claims;
			for (k, before) in t.claims.into_iter().rev() {
				claims.put(&k, before); // assignment: a key that was deleted goes last
			}
			let mut generations = now.generations;
			for (k, before) in t.generations.into_iter().rev() {
				match before {
					Some(v) => generations.insert(k, v),
					None => {
						generations.remove(&k);
					}
				}
			}
			r.claims = claims;
			r.generations = generations;
		}
		self.state = head;
		// a restore replaced the claims and the stream as a whole: they come back as they were
		if let Some((rpc, stream)) = t.replaced {
			self.state.rpc = rpc;
			self.state.stream = stream;
		}
		self.open = None;
		self.budget = None;
	}

	/// `key` of `UNDONE_REST` is about to change: a tracked commit saves it, once.
	pub fn save_rest(&mut self, key: &'static str) {
		let value = self.state.rest.get(key);
		if let Some(t) = self.tracking.as_mut().filter(|t| t.rest.iter().all(|(k, _)| *k != key)) {
			t.rest.push((key, value.cloned()));
		}
	}
	/// The outbox, the jobs and the mailboxes are about to be replaced as a whole: a tracked commit saves them, once.
	pub(crate) fn save_cleared_work(&mut self) {
		self.save_rest("outbox");
		self.save_rest("jobs");
		let boxes = self.state.mailboxes.clone();
		if let Some(t) = self.tracking.as_mut().filter(|t| t.boxes_replaced.is_none()) {
			t.boxes_replaced = Some(boxes);
		}
	}
	/// Mailbox `i` is about to change: a tracked commit saves it, once.
	pub(crate) fn save_box(&mut self, i: usize) {
		let Some(b) = self.state.mailboxes.as_ref().and_then(|m| m.get(i)) else { return };
		// once replaced as a whole, the boxes come back as they were then
		if let Some(t) = self.tracking.as_mut().filter(|t| t.boxes_replaced.is_none() && t.boxes.iter().all(|(n, _)| *n != i)) {
			t.boxes.push((i, b.1.clone()));
		}
	}

	/// Sets or deletes a claim; a tracked commit records how it was.
	pub(crate) fn claim_put(&mut self, key: &str, value: Option<Json>) {
		let st = self.state.rpc.as_mut().expect("rpc made");
		if let Some(t) = &mut self.tracking {
			if t.claims_seen.insert(key.to_owned()) {
				t.claims.push((key.to_owned(), st.claims.get(key)));
			}
		}
		st.claims.put(key, value);
	}
	/// Sets or deletes a generation; a tracked commit records how it was.
	pub(crate) fn generation_put(&mut self, key: &str, value: Option<Json>) {
		let st = self.state.rpc.as_mut().expect("rpc made");
		if let Some(t) = &mut self.tracking {
			if !t.generations.iter().any(|(k, _)| k == key) {
				t.generations.push((key.to_owned(), st.generations.get(key).cloned()));
			}
		}
		match value {
			Some(v) => st.generations.insert(key.to_owned(), v),
			None => {
				st.generations.remove(key);
			}
		}
	}
	pub(crate) fn random_bytes(&mut self, n: usize) -> Vec<u8> { (self.random)(n) }

	pub fn limits(&self) -> Limits { Limits::of(self.state.limits.as_ref()) }

	/// Called once per storage transaction: what follows shares its byte budget and revision.
	pub fn begin_commit(&mut self) {
		self.open = None;
		self.budget = Some(0.0);
	}
	/// Ends the running commit's batch and budget.
	pub fn seal(&mut self) {
		self.open = None;
		self.budget = None;
	}
	/// stream.ts `seal`: ends the current batch alone; the next change gets a new revision, the commit's budget goes on.
	pub(crate) fn seal_stream(&mut self) { self.open = None; }

	/// `assertNotArchived`: an archived Space keeps its data readable but takes no new work (phi-host::space_lifecycle).
	fn assert_not_archived(&self) -> Result<()> {
		if self.state.rest.get("archived").is_some() { Err(permission("the Space is archived; reactivate it first")) } else { Ok(()) }
	}

	/// The first failed read of the claims on the disk since the last look (SQLITE_BUSY, I/O, a row that does not parse):
	/// `rpc.claims` and the historical claims of a restore (`restoredClaims`) alike; both are drained. A commit that
	/// read them fails with it (phi-store `start_commit`), and so does a read without a commit (`pollOperation`).
	pub fn claim_failure(&self) -> Option<String> {
		let rpc = match self.state.rpc.as_ref().map(|r| &r.claims) {
			Some(crate::state::Claims::Disk(d)) => d.take_failure(),
			_ => None,
		};
		let restored = self.restored_disk.as_ref().and_then(|d| d.take_failure());
		rpc.or(restored)
	}

	/// Refuses a space with parts the Rust core does not port yet. An allowlist: what is not named here is refused.
	pub fn assert_ported(&self) -> Result<()> {
		for (k, v) in self.state.rest.iter() {
			let fine = match k {
				"outbox" => v.as_array().is_some(),
				"jobs" => v.as_array().is_some_and(|jobs| jobs.iter().all(|j| j.get("events").and_then(Json::as_array).is_some())),
				"releaseQueue" => v.as_array().is_some_and(|q| q.iter().all(|x| x.as_str().is_some())),
				"maintenance" => v.get("at").and_then(Json::as_f64).is_some(),
				"completionProfiles" => v.as_array().is_some(),
				"runGates" => v.as_object().is_some(),
				"membership" => v.as_object().is_some(),
				"acceptedAuthorityId" => v.as_str().is_some(),
				"archived" => v.as_object().is_some(),
				"authorityCounters" => v.as_object().is_some(),
				"erasureEpoch" | "primaryEpoch" | "snapshotEpoch" => v.as_f64().is_some(),
				// the fence of a principal deletion (src/data-admin.ts): every operation but the deletion's own refuses under it
				"adminMaintenance" => v.as_object().is_some(),
				// a restore and what it leaves (src/restore.ts), an authority transition's mark (its stages run on the host)
				"restore" | "authorityTransition" => v.as_object().is_some(),
				"restoredClaims" => v.as_object().is_some_and(|m| m.iter().all(|(_, c)| c.as_object().is_some())),
				"invalidGenerations" => v.as_object().is_some(),
				"restoredBytes" => v.as_f64().is_some(),
				_ => false,
			};
			if !fine {
				return Err(not_ported(format!("the space's {k} (not supported by this core)")));
			}
		}
		for r in &self.state.regs {
			if !r.rest.is_empty() || Template::from_json(Some(&r.template)).is_err() || !(r.txn.is_null() || r.txn.as_str().is_some()) {
				return Err(not_ported(format!("registration {}", r.id)));
			}
		}
		if let Some(t) = self.state.txns.iter().find(|t| t.rest.keys().any(|k| !["originRequestKey", "completionDeadline", "takenTasks", "runs", "completion"].contains(&k))) {
			let keys: Vec<&str> = t.rest.keys().collect();
			return Err(not_ported(format!("transaction {} carries {}", t.id, keys.join(", "))));
		}
		for w in &self.state.waiters {
			if !w.rest.is_empty() || Template::from_json(Some(&w.template)).is_err() || w.request_txn.as_ref().is_some_and(|t| !t.is_null() && t.as_str().is_none()) {
				return Err(not_ported(format!("waiter {}", w.id)));
			}
		}
		if let Some(r) = &self.state.rpc {
			if r.rest.keys().any(|k| k != "sweepCursor") || self.unported_claims {
				return Err(not_ported("claims that are not records"));
			}
		}
		if self.state.limits.as_ref().is_some_and(|l| l.iter().any(|(_, v)| v.as_f64().is_none())) {
			return Err(not_ported("a limit that is not a number"));
		}
		Ok(())
	}

	pub fn touch(&mut self, now: f64) {
		let max = self.limits().max_log_bytes;
		let dropped = stream::touch(&mut self.state.stream, &mut self.open, now, max);
		self.dropped(dropped);
	}
	fn record(&mut self, now: f64, id: &str, op: Json) {
		let max = self.limits().max_log_bytes;
		let dropped = stream::record(&mut self.state.stream, &mut self.open, now, id, op, max);
		self.dropped(dropped);
	}
	pub(crate) fn dropped(&mut self, batches: Vec<crate::state::Batch>) {
		if let Some(t) = &mut self.tracking {
			t.dropped.extend(batches);
		}
	}
	fn log_put(&mut self, now: f64, i: usize) {
		let e = self.state.entries[i].clone();
		self.log_put_rec(now, &e);
	}
	pub(crate) fn log_put_rec(&mut self, now: f64, e: &EntryRec) { self.record(now, &e.id, put_op(e)); }
	pub(crate) fn log_del(&mut self, now: f64, id: &str) { self.record(now, id, obj! { "op" => "del", "id" => id }); }

	pub(crate) fn charge(&mut self, cost: f64) -> Result<()> {
		let max = self.limits().max_commit_bytes;
		let Some(used) = self.budget.as_mut() else { return Ok(()) };
		if *used + cost + COMMIT_FIXED > max {
			return Err(exhausted("the atomic commit exceeds maxCommitBytes"));
		}
		*used += cost;
		Ok(())
	}
	pub(crate) fn can_charge(&self, cost: f64) -> bool { self.budget.is_none_or(|used| used + cost + COMMIT_FIXED <= self.limits().max_commit_bytes) }
	pub(crate) fn defer_maintenance(&mut self, at: f64, cursor: &str) { self.state.rest.insert("maintenance", obj! { "at" => at, "cursor" => cursor }); }
	/// Reserve one bounded maintenance mutation; persist where to go on when the commit is full.
	pub fn maintenance_step(&mut self, cost: f64, now: f64, cursor: &str) -> bool {
		if !self.can_charge(cost) {
			self.defer_maintenance(now, cursor);
			return false;
		}
		self.charge(cost).expect("checked");
		true
	}
	fn new_id(&mut self, p: &str) -> String {
		let id = self.peek_id(p);
		self.state.next_id += 1.0;
		id
	}

	/// Ids of an incarnation never repeat; ids from before the space had an incarnation keep the form `e<n>`.
	fn peek_id(&self, p: &str) -> String {
		match self.state.incarnation.as_deref().filter(|s| !s.is_empty()) {
			Some(inc) => format!("{p}{inc}-{}", n(self.state.next_id)),
			None => format!("{p}{}", n(self.state.next_id)),
		}
	}
	/// `setWatermark`: on the draft, and in a tracked commit on the entries it began with.
	fn set_watermark(&mut self, min: f64) {
		self.watermark = Some(min);
		if self.tracking.is_some() { self.marked = Some(min); }
	}
	pub(crate) fn note_expiry(&mut self, expires: f64) {
		if let Some(known) = self.watermark {
			if expires < known {
				self.set_watermark(expires);
			}
		}
	}

	/// Bytes of all entries' fields.
	pub(crate) fn entry_bytes(&self) -> f64 { self.state.entries.total_bytes() }
	/// Positions of candidate entries for `tmpl` in order, or `None` when all entries must be scanned.
	fn candidate_positions(&self, tmpl: &Template) -> Option<Rc<[usize]>> {
		let entries = &self.state.entries;
		let Template::Of { id, type_, fields } = tmpl else { return None };
		if let Some(id) = id {
			return Some(match id.as_str().and_then(|s| entries.of_id(s)) {
				Some(i) => Rc::from([i]),
				None => Rc::from([]),
			});
		}
		let t = type_.as_ref()?;
		let Some(t) = t.as_str() else { return Some(Rc::from([])) };
		let mut best: Option<Rc<[usize]>> = None;
		for (k, v) in fields {
			if v.is_null() { continue; }
			if let Some(sk) = ScalarKey::from_json(v) {
				let bucket = entries.of_type_field(t, k, &sk);
				if bucket.is_empty() { return Some(bucket); }
				if best.as_ref().is_none_or(|b| bucket.len() < b.len()) { best = Some(bucket); }
			}
		}
		Some(best.unwrap_or_else(|| entries.of_type(t)))
	}
	/// The entries a walk of all matches of `tmpl` has to look at, in order.
	fn candidates<'a>(&'a self, tmpl: &Template) -> Box<dyn Iterator<Item = &'a EntryRec> + 'a> {
		let entries = &self.state.entries;
		match self.candidate_positions(tmpl) {
			Some(at) => Box::new((0..at.len()).map(move |i| &entries[at[i]])),
			None => Box::new(entries.iter()),
		}
	}
	fn rest_bytes(&self, key: &str, absent: f64) -> f64 { self.state.rest.get(key).map_or(absent, bytes) }
	fn outbox_bytes(&self) -> f64 { self.state.outbox_bytes.unwrap_or_else(|| self.rest_bytes("outbox", 2.0)) }
	fn outbox_len(&self) -> usize { self.state.rest.get("outbox").and_then(Json::as_array).map_or(0, Vec::len) }
	/// An event joins the outbox: it and its JSON separator are counted at once.
	fn push_outbox(&mut self, event: Json) {
		self.state.outbox_bytes = Some(self.outbox_bytes() + bytes(&event) + 1.0);
		self.save_rest("outbox");
		if let Some(Json::Array(a)) = self.state.rest.get_mut("outbox") {
			a.push(event);
		}
	}
	/// `docBytes`: the JSON bytes of the whole space as stored; claims on the disk by their running tally.
	pub fn doc_bytes(&self) -> f64 {
		let n = match &self.state.rpc {
			Some(r) if r.claims.on_disk() => bytes(&self.state.to_json_without_claims()) + (r.bytes.unwrap_or(0.0) - bytes(&Json::Object(r.generations.clone()))).max(0.0),
			_ => bytes(&self.state.to_json()),
		};
		n + self.restored_on_disk_bytes()
	}
	/// What `docBytes` counts of the historical claims on the disk beyond the copy in memory: TypeScript serializes the whole
	/// map. Its JSON is the tally less one (each record counts its comma, the last has none), `{}` when it is empty.
	fn restored_on_disk_bytes(&self) -> f64 {
		let (Some(d), Some(held)) = (self.restored_disk.as_ref(), self.state.rest.get("restoredClaims")) else { return 0.0 };
		let whole = if d.any() { self.restored_bytes() - 1.0 } else { 2.0 };
		whole - bytes(held)
	}
	/// The whole state as a snapshot reads it (`plain` of the committed document): the historical claims on the disk read in.
	/// Reads every one of them; for tests and tools, never on a request's path.
	pub fn to_json_read(&self) -> Json {
		let mut v = self.state.to_json();
		if let (Some(d), Some(o)) = (self.restored_disk.as_ref(), v.as_object_mut()) {
			if o.contains_key("restoredClaims") {
				o.insert("restoredClaims", Json::Object(d.entries()));
			}
		}
		v
	}
	fn regs_bytes(&self) -> f64 { bytes(&Json::Array(self.state.regs.iter().map(RegRec::to_json).collect())) }
	fn reg_at(&self, id: &str) -> Option<usize> { self.state.regs.iter().position(|r| r.id == id) }
	fn waiters_bytes(&self) -> f64 { bytes(&Json::Array(self.state.waiters.iter().map(WaiterRec::to_json).collect())) }
	fn jobs(&self) -> &[Json] { self.state.rest.get("jobs").and_then(Json::as_array).map_or(&[], Vec::as_slice) }
	fn jobs_bytes(&self) -> f64 { self.rest_bytes("jobs", 2.0) }
	fn waiter_at(&self, id: &str) -> Option<usize> { self.state.waiters.iter().position(|w| w.id == id) }
	fn drop_waiter(&mut self, id: &str) {
		if let Some(i) = self.waiter_at(id) {
			self.state.waiters.remove(i);
		}
	}
	/// `overheadBytes`: the parts of the document that are not entries. Term by term as core.ts adds them; the parts
	/// `assert_ported` refuses are their empty values (`{}` or `[]`, 2 bytes), claims and restore none.
	pub(crate) fn overhead_bytes(&self) -> f64 {
		let admin_maintenance = self.rest_bytes("adminMaintenance", 2.0);
		let membership = self.rest_bytes("membership", 2.0);
		let completion = self.completion_bytes();
		let authority_transition = self.state.rest.get("authorityTransition").filter(|t| !t.is_null()).map_or(2.0, bytes);
		let authority_counters = self.rest_bytes("authorityCounters", 2.0);
		let restore = self.state.rest.get("restore").filter(|r| !r.is_null()).map_or(0.0, bytes);
		let claims = self.claim_bytes();
		let stream = self.state.stream.as_ref().map_or(0.0, |s| s.bytes);
		let jobs = self.jobs_bytes();
		let mailboxes = self.mailboxes_bytes();
		let run_gates = self.rest_bytes("runGates", 2.0);
		admin_maintenance + membership + completion + authority_transition + authority_counters + restore + claims + stream + self.outbox_bytes() + self.waiters_bytes() + self.regs_bytes() + self.txns_bytes() + jobs + mailboxes + run_gates
	}

	fn txns_bytes(&self) -> f64 { bytes(&Json::Object(self.state.txns.iter().map(|t| (t.id.clone(), t.to_json())).collect())) }
	fn txn_at(&self, id: &str) -> Option<usize> { self.state.txns.iter().position(|t| t.id == id) }
	/// `requireTxn`: the transaction exists and `as` may use it; its index.
	fn require_txn(&self, id: &Json, as_: Option<&Json>) -> Result<usize> {
		let Some(i) = id.as_str().and_then(|id| self.txn_at(id)) else { return Err(error("TransactionError", format!("transaction {} is not active", js_string(id)))) };
		if !may_use(&self.state.txns[i].owner, as_) {
			return Err(permission(format!("transaction {} belongs to another conversation", js_string(id))));
		}
		Ok(i)
	}
	/// A transaction past its lease is as good as aborted (the next operation aborts it).
	fn active(&self, id: Option<&str>, now: f64) -> bool { id.and_then(|id| self.txn_at(id)).is_some_and(|i| self.state.txns[i].expires > now) }

	/// Reserve room for the commit that makes an entry visible (`txn` none: this very commit) or for completing `txn`
	/// either way, before the mutation; over the budget nothing has changed.
	pub(crate) fn reserve(&mut self, txn: Option<usize>, cost: f64, lim: &Limits) -> Result<()> {
		let have = txn.and_then(|i| self.state.txns[i].reserved).unwrap_or(0.0);
		if have + cost + COMMIT_FIXED > lim.max_commit_bytes {
			let what = match txn { None => "this commit".to_owned(), Some(i) => format!("completing transaction {}", self.state.txns[i].id) };
			return Err(exhausted(format!("{what} could write {} bytes; the limit is {}", n(have + cost + COMMIT_FIXED), n(lim.max_commit_bytes))));
		}
		let jobs = self.jobs_bytes();
		let obligations: f64 = self.state.txns.iter().map(|t| t.reserved.unwrap_or(0.0)).sum();
		if jobs + obligations + cost > lim.max_job_bytes {
			return Err(exhausted("the durable completion backlog is full"));
		}
		match txn {
			Some(i) => {
				self.state.txns[i].reserved = Some(have + cost);
				Ok(())
			}
			None => self.charge(cost),
		}
	}

	/// `publishCost`: a bound of what making `e` visible writes, its put and an event for every subscription and wait
	/// that matches it now. `extra`: one about to be added.
	pub(crate) fn publish_cost(&self, e: &EntryRec, extra: Extra) -> f64 {
		let v = bytes(&view(e, self.state.space_id.as_deref()));
		let mut cost = bytes(&put_op(e)) + 1.0;
		let reg = if let Extra::Reg(r) = extra { Some(r) } else { None };
		let wait = if let Extra::Waiter(w) = extra { Some(w) } else { None };
		for r in self.state.regs.iter().chain(reg) {
			if reg_template(r).matches(e) {
				cost += v + bytes(&r.handback) + EVENT_OVERHEAD;
			}
		}
		for w in self.state.waiters.iter().chain(wait) {
			if waiter_template(w).matches(e) {
				cost += v + bytes(&w.handback) + EVENT_OVERHEAD;
			}
		}
		cost
	}

	// ---- events

	/// Whether a fanout job still holds an undelivered event for this consumer (or, without one, for this outbox target).
	fn pending_fanout(&self, consumer: Option<&Json>, target: &Json) -> bool {
		let key = consumer.map(Json::key_text); // once, not per compared event
		self.jobs().iter().any(|j| {
			let cursor = num_of(j, "cursor").unwrap_or(0.0) as usize;
			j.get("events").and_then(Json::as_array).is_some_and(|ev| {
				ev.iter().skip(cursor).any(|x| match &key {
					Some(k) => x.get("consumer").is_some_and(|c| c.canonical().ok().as_ref() == Some(k)),
					None => x.get("consumer").is_none() && x.get("event").and_then(|e| e.get("target")).is_some_and(|t| strict_eq(t, target)),
				})
			})
		})
	}
	/// `queueEvent`: into the consumer's mailbox, or else the local outbox. `completing`: the event of something that
	/// must not fail (a commit, a timeout, a closed subscription); what does not fit at once waits in a fanout job.
	pub(crate) fn queue_event(&mut self, now: f64, event: Json, consumer: Option<&Json>, completing: bool) -> Result<()> {
		let lim = self.limits();
		let size = bytes(&event);
		if size > lim.max_event_bytes {
			return Err(exhausted("the event exceeds maxEventBytes"));
		}
		let target = event.get("target").cloned().unwrap_or(Json::Null);
		if !completing {
			if self.pending_fanout(consumer, &target) {
				return Err(exhausted("the consumer has a pending durable fanout backlog"));
			}
			if let Some(c) = consumer {
				return self.append_mail(c, &event, now);
			}
			if self.outbox_bytes() + size + 1.0 > lim.max_outbox_bytes {
				return Err(exhausted("the local outbox is full"));
			}
			self.push_outbox(event);
			self.touch(now);
			return Ok(());
		}
		// completion must not fail when a consumer is slow: admission reserved durable storage for this event
		if consumer.is_none() && self.outbox_bytes() + size + 1.0 <= lim.max_outbox_bytes && !self.pending_fanout(None, &target) {
			self.push_outbox(event);
			self.touch(now);
			return Ok(());
		}
		let id = self.new_id("j");
		let mut item = obj! { "event" => event };
		if let (Some(c), Json::Object(o)) = (consumer, &mut item) {
			o.insert("consumer", c.clone());
		}
		let job = obj! { "id" => id, "at" => now, "cursor" => 0.0, "events" => Json::Array(vec![item]) };
		self.save_rest("jobs");
		match self.state.rest.get_mut("jobs") {
			Some(Json::Array(a)) => a.push(job),
			_ => self.state.rest.insert("jobs", Json::Array(vec![job])),
		}
		self.touch(now);
		Ok(())
	}
	/// Resume fanout from the jobs' cursors into the outbox as it has room.
	fn run_jobs(&mut self, now: f64) -> Result<()> {
		if self.jobs().is_empty() {
			return Ok(());
		}
		self.save_rest("jobs");
		let Some(Json::Array(mut jobs)) = self.state.rest.get("jobs").cloned() else { return Ok(()) };
		let lim = self.limits();
		let (mut stopped, mut failed) = (false, None);
		'jobs: for job in jobs.iter_mut() {
			if num_of(job, "retryAt").unwrap_or(0.0) > now {
				continue;
			}
			let Json::Object(o) = job else { continue };
			let events = o.get("events").and_then(Json::as_array).cloned().unwrap_or_default();
			let mut cursor = o.get("cursor").and_then(Json::as_f64).unwrap_or(0.0) as usize;
			while cursor < events.len() {
				let event = events[cursor].get("event").cloned().unwrap_or(Json::Null);
				let consumer = events[cursor].get("consumer").cloned();
				let size = bytes(&event);
				let room = match &consumer {
					Some(c) => match self.assert_mailbox_capacity(c, &event, now) {
						Ok(()) => true,
						Err(e) if e.class == "ResourceExhausted" => false,
						Err(e) => {
							failed = Some(e);
							break 'jobs;
						}
					},
					None => self.outbox_bytes() + size + 1.0 <= lim.max_outbox_bytes,
				};
				if !room {
					o.insert("retryAt", Json::Number(until(now, 1000.0)));
					break;
				}
				if !self.can_charge(size + EVENT_OVERHEAD) {
					let id = o.get("id").and_then(Json::as_str).unwrap_or("").to_owned();
					o.insert("cursor", Json::Number(cursor as f64));
					self.defer_maintenance(now, &id);
					stopped = true;
					break 'jobs;
				}
				self.charge(size + EVENT_OVERHEAD).expect("checked");
				match &consumer {
					Some(c) => match self.append_mail(c, &event, now) {
						Ok(()) => {}
						Err(e) if e.class == "ResourceExhausted" => {
							o.insert("retryAt", Json::Number(until(now, 1000.0)));
							break;
						}
						Err(e) => {
							failed = Some(e);
							break 'jobs;
						}
					},
					None => self.push_outbox(event),
				}
				self.touch(now);
				o.remove("retryAt");
				cursor += 1;
				o.insert("cursor", Json::Number(cursor as f64));
			}
		}
		if let Some(e) = failed {
			self.state.rest.insert("jobs", Json::Array(jobs)); // the cursors stay where they got to
			return Err(e);
		}
		if !stopped {
			jobs.retain(|j| num_of(j, "cursor").unwrap_or(0.0) as usize != j.get("events").and_then(Json::as_array).map_or(0, Vec::len));
		}
		self.state.rest.insert("jobs", Json::Array(jobs));
		Ok(())
	}

	// ---- subscriptions

	/// The rate limit of a subscription, read from the limits when needed (a change applies to existing ones too).
	fn interval_of(&self, r: &RegRec) -> f64 { if r.min_interval_ms.is_some_and(|m| m != 0.0 && !m.is_nan()) { self.limits().notify_interval_ms } else { 0.0 } }

	fn emit(&mut self, ri: usize, entry: Json, count: f64, now: f64, completing: bool) -> Result<()> {
		let r = &mut self.state.regs[ri];
		r.seq += 1.0;
		r.last_event_at = Some(now);
		r.pending = Some(0.0);
		r.pending_entry = None;
		let mut event = obj! { "kind" => "entry", "eventId" => r.id.as_str(), "seq" => r.seq, "handback" => r.handback.clone(), "target" => r.target.clone(), "entry" => entry };
		if let (true, Json::Object(o)) = (count > 1.0, &mut event) {
			o.insert("count", Json::Number(count));
		}
		let consumer = r.consumer.clone();
		self.queue_event(now, event, consumer.as_ref(), completing)
	}

	/// Registrations fire for committed writes (txn none) and, for one made under transaction T, also for writes under
	/// T. Too soon after the last event, a write is counted and sent bundled later.
	pub(crate) fn notify_write(&mut self, e: &EntryRec, txn: Option<&str>, now: f64, completing: bool) -> Result<()> {
		let entry = view(e, self.state.space_id.as_deref());
		for ri in 0..self.state.regs.len() {
			let r = &self.state.regs[ri];
			let applies = txn.is_none() || r.txn.as_str() == txn;
			if !applies || !reg_template(r).matches(e) {
				continue;
			}
			let interval = self.interval_of(r);
			if interval != 0.0 && r.last_event_at.is_some_and(|last| now < last + interval) {
				let r = &mut self.state.regs[ri];
				r.pending = Some(r.pending.unwrap_or(0.0) + 1.0);
				r.pending_entry = Some(entry.clone());
				continue;
			}
			let count = 1.0 + r.pending.unwrap_or(0.0); // pending writes ride along with this one
			self.emit(ri, entry.clone(), count, now, completing)?;
		}
		Ok(())
	}

	/// Sends the bundled event of subscriptions whose interval is over.
	fn flush_regs(&mut self, now: f64) -> Result<()> {
		for ri in 0..self.state.regs.len() {
			let r = &self.state.regs[ri];
			let (Some(pending), Some(entry), Some(last)) = (r.pending.filter(|p| *p != 0.0 && !p.is_nan()), r.pending_entry.clone(), r.last_event_at) else { continue };
			if now >= last + self.interval_of(r) {
				self.emit(ri, entry, pending, now, false)?;
			}
		}
		Ok(())
	}

	/// The closing event of a subscription with a consumer.
	pub(crate) fn close_reg(&mut self, ri: usize, now: f64, reason: &str) -> Result<()> {
		let r = &mut self.state.regs[ri];
		let Some(consumer) = r.consumer.clone() else { return Ok(()) };
		r.seq += 1.0;
		let event = obj! { "kind" => "registrationClosed", "eventId" => r.id.as_str(), "seq" => r.seq, "handback" => r.handback.clone(), "target" => r.target.clone(), "reason" => reason };
		self.queue_event(now, event, Some(&consumer), true)
	}

	/// Subscribes `target` (or `consumer`'s mailbox) to writes matching `tmpl`.
	#[allow(clippy::too_many_arguments)]
	pub fn notify(&mut self, now: f64, tmpl: &Json, txn: Option<&Json>, lease_ms: &Json, handback: &Json, target: &Json, as_: Option<&Json>, consumer: Option<&Json>) -> Result<Json> {
		self.assert_ported()?;
		self.assert_not_archived()?;
		self.assert_member_admission("notify")?;
		let template = Template::from_json(Some(tmpl))?;
		self.settle(now)?;
		let txn = txn.map(|t| self.require_txn(t, as_)).transpose()?.map(|t| self.state.txns[t].id.clone());
		let lim = self.limits();
		if let Some(as_) = as_ {
			if self.state.regs.iter().filter(|r| strict_eq(&r.target, as_)).count() as f64 >= lim.max_regs_per_owner {
				return Err(limit(format!("you already have {} subscriptions", n(lim.max_regs_per_owner))));
			}
			check_json_size("handback", handback, &lim)?;
			// "everything" is a firehose: every write anywhere would wake this conversation
			let firehose = match &template {
				Template::Any => true,
				Template::Of { type_, fields, .. } => type_.is_none() && fields.iter().all(|(_, v)| v.is_null()),
			};
			if firehose {
				return Err(illegal("a subscription needs a type or at least one field"));
			}
		}
		if self.outbox_len() > 0 && self.outbox_bytes() > lim.max_outbox_bytes {
			return Err(limit(format!("{} bytes of events wait for delivery; try again later", n(lim.max_outbox_bytes))));
		}
		if bytes(handback) + EVENT_OVERHEAD > lim.max_event_bytes {
			return Err(exhausted("the subscription's metadata exceeds maxEventBytes"));
		}
		let id = self.new_id("n");
		let expires = grant(Some(lease_ms), now)?;
		let mut r = RegRec {
			id: id.clone(),
			template: tmpl.clone(),
			expires,
			txn: txn.map_or(Json::Null, Json::from),
			handback: handback.clone(),
			target: target.clone(),
			seq: 0.0,
			consumer: consumer.filter(|c| truthy(Some(c))).cloned(),
			min_interval_ms: None,
			last_event_at: None,
			pending: None,
			pending_entry: None,
			rest: Object::new(),
		};
		let updated = self.refresh_reservations(Extra::Reg(&r))?;
		for e in &self.state.entries {
			if template.matches(e) && bytes(&view(e, self.state.space_id.as_deref())) + bytes(handback) + EVENT_OVERHEAD > lim.max_event_bytes {
				return Err(exhausted("the subscription would create an oversized event"));
			}
		}
		if as_.is_some() && lim.notify_interval_ms > 0.0 {
			r.min_interval_ms = Some(lim.notify_interval_ms);
		}
		self.state.regs.push(r);
		self.touch(now);
		for (i, cost) in updated {
			self.state.txns[i].reserved = Some(cost);
		}
		Ok(obj! { "eventId" => id.as_str(), "lease" => lease(&id, expires) })
	}

	// ---- waiters

	/// A served or lapsed parked request: its claim is decided.
	fn decide_done(&mut self, now: f64, key: &str, result: Json, locked: bool, err: Option<Json>) -> Result<()> { self.decide(now, key, &"done".into(), Some(result), locked, err) }
	fn claim_pending(&self, key: &str) -> bool { self.state.rpc.as_ref().and_then(|r| r.claims.get(key)).is_some_and(|c| c.get("state").and_then(Json::as_str) == Some("pending")) }

	/// Serve waiters whose match appeared. A take-waiter takes its entry under a fresh transaction, so a lost delivery
	/// is not a lost job: the entry returns when that transaction lapses unless the receiver commits it.
	pub(crate) fn serve(&mut self, now: f64) -> Result<()> {
		if truthy(self.state.rest.get("adminMaintenance")) {
			return Ok(());
		}
		if self.member_state().is_some_and(|m| crate::member::NOT_SERVING.contains(&m)) {
			return Ok(());
		}
		let ids: Vec<String> = self.state.waiters.iter().map(|w| w.id.clone()).collect();
		for id in ids {
			let Some(wi) = self.waiter_at(&id) else { continue };
			let w = self.state.waiters[wi].clone();
			let tmpl = waiter_template(&w);
			if let Some(key) = &w.claim_key {
				if !self.claim_pending(key) {
					self.drop_waiter(&id);
					continue;
				}
				if w.authorized_until.is_some_and(|u| now >= u) {
					if w.deadline <= now {
						self.decide_done(now, key, Json::Null, false, None)?;
						self.drop_waiter(&id);
					}
					continue;
				}
				let txn = w.request_txn.as_ref().and_then(Json::as_str).map(str::to_owned);
				if txn.is_some() && !self.active(txn.as_deref(), now) {
					let message = format!("transaction {} is not active", txn.as_deref().unwrap_or(""));
					self.decide_done(now, key, Json::Null, false, Some(obj! { "code" => "TransactionError", "message" => message }))?;
					self.drop_waiter(&id);
					continue;
				}
				let found = self.find(&tmpl, txn.as_deref(), w.take);
				let miss = !matches!(found, Found::At(_)) && (w.deadline <= now || (w.if_exists == Some(true) && matches!(found, Found::None)));
				match found {
					Found::At(i) => {
						let e = &self.state.entries[i];
						if directory_rec(e) && !w.target.is_null() && (w.take || txn.is_some()) {
							let err = obj! { "code" => "PermissionDenied", "message" => "directory entries cannot be consumed or locked" };
							self.decide_done(now, key, Json::Null, false, Some(err))?;
							self.drop_waiter(&id);
							continue;
						}
						if w.take {
							let types = e.types.clone();
							match self.assert_member_take(&types, txn.as_deref(), now) {
								Err(_) if self.draining() => continue,
								other => other?,
							}
						}
						let e = &self.state.entries[i];
						if w.take && txn.is_none() && !self.profiles_of(&e.types).is_empty() {
							let err = obj! { "code" => "CompletionViolation", "message" => "profiled tasks require a transaction" };
							self.decide_done(now, key, Json::Null, false, Some(err))?;
							self.drop_waiter(&id);
							continue;
						}
						let e = &self.state.entries[i];
						let cost = bytes(&view(e, self.state.space_id.as_deref())) + 256.0;
						if !self.can_charge(cost) {
							self.defer_maintenance(now, &id);
							continue;
						}
						// the request's transaction may not be able to reserve the publication of an abort: the waiter
						// stays and is looked at again (the caller's unrelated operation must not fail)
						if w.take && txn.is_some() && e.written_under != txn {
							let c = self.publish_cost(e, Extra::None);
							let lim = self.limits();
							let t = self.txn_at(txn.as_deref().expect("some"));
							match self.reserve(t, c, &lim) {
								Err(e) if e.class == "ResourceExhausted" => continue,
								other => other?,
							}
						}
						self.charge(cost)?;
						let copy = self.apply(now, i, txn.as_deref(), w.take)?;
						let result = view(&copy, self.state.space_id.as_deref());
						self.decide_done(now, key, result, false, None)?;
					}
					_ if miss => self.decide_done(now, key, Json::Null, matches!(found, Found::Locked), None)?,
					_ => continue,
				}
				self.drop_waiter(&id);
				continue;
			}
			if w.authorized_until.is_some_and(|u| now >= u) {
				continue;
			}
			let Found::At(i) = self.find(&tmpl, None, w.take) else { continue };
			if directory_rec(&self.state.entries[i]) && !w.target.is_null() && w.take {
				continue;
			}
			if self.draining() && w.take && !self.has_completion_profile(&self.state.entries[i].types) {
				continue;
			}
			let entry = view(&self.state.entries[i], self.state.space_id.as_deref());
			let event = obj! { "kind" => "waiter", "eventId" => w.id.as_str(), "seq" => 1.0, "handback" => w.handback.clone(), "target" => w.target.clone(), "entry" => entry };
			let cost = bytes(&event) + 256.0;
			if !self.can_charge(cost) {
				self.defer_maintenance(now, &id);
				continue;
			}
			match &w.consumer {
				Some(c) => match self.assert_mailbox_capacity(c, &event, now) {
					Ok(()) => {}
					Err(e) if e.class == "ResourceExhausted" => continue,
					Err(e) => return Err(e),
				},
				None => {
					if self.outbox_bytes() + bytes(&event) + 1.0 > self.limits().max_outbox_bytes {
						continue;
					}
				}
			}
			if !w.take {
				self.charge(cost)?;
				self.drop_waiter(&id);
				self.queue_event(now, event, w.consumer.as_ref(), false)?;
				continue;
			}
			let txn = self.new_id("t"); // the receiver commits it
			let mut t = TxnRec { id: txn.clone(), expires: until(now, w.txn_lease_ms), owner: w.target.clone(), reserved: None, announced: None, rest: Object::new() };
			self.initialize_member_txn(&mut t, now)?;
			// waiters of requests carry their key; the search is for states from before that (claims on the disk are newer)
			let origin = w.origin_request_key.clone().or_else(|| {
				let claims = self.state.rpc.as_ref()?.claims.memory()?; // none on the disk
				claims.iter().find(|(_, c)| c.get("method").and_then(Json::as_str) == Some("wait") && c.get("result").and_then(Json::as_str) == Some(w.id.as_str())).map(|(k, _)| k.to_owned())
			});
			if let Some(k) = origin {
				t.rest.insert("originRequestKey", k.into());
			}
			self.state.txns.push(t);
			// admission or the reservation of the abort's publication may be refused: the fresh transaction goes, the waiter stays
			let types = self.state.entries[i].types.clone();
			let admitted = self.assert_member_take(&types, Some(&txn), now);
			let c = self.publish_cost(&self.state.entries[i], Extra::None);
			let lim = self.limits();
			if let Err(e) = admitted.and_then(|()| self.reserve(Some(self.state.txns.len() - 1), c, &lim)) {
				self.state.txns.pop();
				if e.class == "ResourceExhausted" {
					continue;
				}
				return Err(e);
			}
			self.charge(cost)?;
			self.drop_waiter(&id);
			let copy = self.apply(now, i, Some(&txn), true)?;
			let Json::Object(mut o) = event else { unreachable!() };
			o.insert("entry", view(&copy, self.state.space_id.as_deref()));
			o.insert("txn", txn.as_str().into());
			self.queue_event(now, Json::Object(o), w.consumer.as_ref(), false)?;
		}
		Ok(())
	}

	/// Re-counts what completing each transaction may write once the wait `extra` exists (`refreshReservations`):
	/// transactions without a reservation, and those whose entries the new wait matches.
	fn refresh_reservations(&self, extra: Extra) -> Result<Vec<(usize, f64)>> {
		let lim = self.limits();
		let (tmpl, reg_txn) = match extra {
			Extra::Waiter(w) => (waiter_template(w), None),
			Extra::Reg(r) => (reg_template(r), r.txn.as_str()),
			Extra::None => unreachable!("refreshed for a new subscription or wait"),
		};
		let mut recount: std::collections::HashSet<String> = self.state.txns.iter().filter(|t| t.reserved.is_none() || reg_txn == Some(t.id.as_str())).map(|t| t.id.clone()).collect();
		for e in &self.state.entries {
			if e.written_under != e.taken_by && tmpl.matches(e) {
				recount.extend(e.written_under.iter().chain(&e.taken_by).cloned());
			}
		}
		let mut published: std::collections::HashMap<String, f64> = Default::default();
		if !recount.is_empty() {
			for e in &self.state.entries {
				if e.written_under == e.taken_by {
					continue; // written and taken in one transaction (or neither): nothing to publish
				}
				if !e.written_under.as_ref().is_some_and(|t| recount.contains(t)) && !e.taken_by.as_ref().is_some_and(|t| recount.contains(t)) {
					continue;
				}
				let cost = self.publish_cost(e, extra);
				for id in e.written_under.iter().chain(&e.taken_by) {
					*published.entry(id.clone()).or_default() += cost;
				}
			}
		}
		let mut updated = vec![];
		for (i, t) in self.state.txns.iter().enumerate() {
			let mut cost = t.reserved.unwrap_or(0.0);
			if recount.contains(&t.id) {
				let mut full = published.get(&t.id).copied().unwrap_or(0.0);
				let new_reg = if let Extra::Reg(r) = extra { Some(r) } else { None };
				for r in self.state.regs.iter().chain(new_reg) {
					if r.txn.as_str() == Some(t.id.as_str()) {
						full += bytes(&r.handback) + 512.0;
					}
				}
				cost = full.max(cost);
			}
			if cost + COMMIT_FIXED > lim.max_commit_bytes {
				return Err(exhausted("the new subscription would invalidate a transaction's completion reservation"));
			}
			updated.push((i, cost));
		}
		if self.jobs_bytes() + updated.iter().map(|(_, c)| c).sum::<f64>() > lim.max_job_bytes {
			return Err(exhausted("the new subscription exceeds reserved completion storage"));
		}
		Ok(updated)
	}

	/// Park a read or take for `target`; the space serves it later (or reports a timeout) through the outbox.
	pub fn add_waiter(&mut self, now: f64, w: &Json) -> Result<Json> {
		self.assert_ported()?;
		if w.get("take") == Some(&Json::Bool(true)) {
			self.assert_not_archived()?;
		}
		self.assert_member_admission("wait")?;
		let Some(template) = w.get("template") else { return Err(not_ported("a wait without a template")) };
		let tmpl = Template::from_json(Some(template))?;
		let (Some(Json::Bool(take)), Some(target)) = (w.get("take"), w.get("target")) else { return Err(not_ported("a wait without a boolean take and a target")) };
		let authorized_until = match w.get("authorizedUntil") {
			None => None,
			Some(Json::Number(x)) => Some(*x),
			Some(_) => return Err(not_ported("authorizedUntil that is not a number")),
		};
		let origin = match w.get("originRequestKey") {
			None | Some(Json::Null) => None,
			Some(Json::String(k)) if !k.is_empty() => Some(k.clone()),
			Some(Json::String(_)) => None,
			Some(_) => return Err(not_ported("originRequestKey that is not a string")),
		};
		let deadline = match w.get("deadline") {
			None | Some(Json::Null) => deadline_of(now, w.get("timeout"))?,
			Some(Json::Number(d)) => *d,
			Some(_) => f64::NAN,
		};
		if (!deadline.is_finite() && deadline != FOREVER) || deadline < 0.0 || deadline.is_nan() {
			return Err(illegal("invalid waiter deadline")); // FOREVER: waits until served or cancelled
		}
		self.settle(now)?;
		let lim = self.limits();
		let handback = w.get("handback").filter(|h| !h.is_null()).cloned().unwrap_or(Json::Null);
		if let Some(as_) = w.get("as") {
			if self.state.waiters.iter().filter(|x| strict_eq(&x.target, as_)).count() as f64 >= lim.max_waiters_per_owner {
				return Err(limit(format!("you already have {} waits", n(lim.max_waiters_per_owner))));
			}
			check_json_size("handback", &handback, &lim)?;
		}
		if self.outbox_len() > 0 && self.outbox_bytes() > lim.max_outbox_bytes {
			return Err(limit(format!("{} bytes of events wait for delivery; try again later", n(lim.max_outbox_bytes))));
		}
		if bytes(&handback) + EVENT_OVERHEAD > lim.max_event_bytes {
			return Err(exhausted("the wait's metadata exceeds maxEventBytes"));
		}
		let lease = w.get("txnLeaseMs").filter(|l| !l.is_null()).cloned().unwrap_or(Json::Number(ANY));
		let txn_lease_ms = grant(Some(&lease), now)? - now; // the same rules as every other lease
		let rec = WaiterRec {
			origin_request_key: origin,
			id: self.new_id("w"),
			template: template.clone(),
			take: *take,
			target: target.clone(),
			deadline,
			txn_lease_ms,
			handback: handback.clone(),
			claim_key: None,
			request_txn: None,
			if_exists: None,
			authorized_until,
			consumer: w.get("consumer").filter(|c| truthy(Some(c))).cloned(),
			rest: Object::new(),
		};
		let updated = self.refresh_reservations(Extra::Waiter(&rec))?;
		for e in &self.state.entries {
			if tmpl.matches(e) && bytes(&view(e, self.state.space_id.as_deref())) + bytes(&handback) + EVENT_OVERHEAD > lim.max_event_bytes {
				return Err(exhausted("the wait would create an oversized event"));
			}
		}
		let id = rec.id.clone();
		self.state.waiters.push(rec);
		self.touch(now);
		for (i, cost) in updated {
			self.state.txns[i].reserved = Some(cost);
		}
		self.serve(now)?;
		Ok(id.into())
	}

	/// Cancels a wait (no timeout event); a parked request's claim is cancelled with it.
	pub fn cancel_waiter(&mut self, now: f64, id: Option<&Json>) -> Result<Json> {
		self.assert_ported()?;
		let id = id.and_then(Json::as_str).unwrap_or("");
		let Some(i) = self.waiter_at(id) else { return Ok(Json::Bool(false)) };
		if let Some(key) = self.state.waiters[i].claim_key.clone() {
			if self.claim_pending(&key) {
				self.decide(now, &key, &"cancelled".into(), None, false, None)?;
			}
		}
		self.touch(now);
		self.drop_waiter(id);
		Ok(Json::Bool(true))
	}

	/// The durable execution state of a blocking request (`parkOperation`): an ordinary waiter carrying its claim.
	#[allow(clippy::too_many_arguments)]
	pub fn park(&mut self, now: f64, key: &str, tmpl: &Json, take: bool, txn: &Json, deadline: f64, if_exists: bool, owner: Option<&Json>) -> Result<Json> {
		self.assert_ported()?;
		Template::from_json(Some(tmpl))?;
		if !txn.is_null() && txn.as_str().is_none() {
			return Err(not_ported("a parked request's transaction that is not a string"));
		}
		if self.state.waiters.iter().any(|w| w.claim_key.as_deref() == Some(key)) {
			return Ok(Json::Null);
		}
		let rec = WaiterRec {
			origin_request_key: None,
			id: self.new_id("w"),
			template: tmpl.clone(),
			take,
			target: owner.cloned().filter(|o| !o.is_null()).unwrap_or(Json::Null),
			deadline,
			txn_lease_ms: 0.0,
			handback: Json::Null,
			claim_key: Some(key.to_owned()),
			request_txn: Some(txn.clone()),
			if_exists: Some(if_exists),
			authorized_until: None,
			consumer: None,
			rest: Object::new(),
		};
		self.state.waiters.push(rec);
		self.touch(now);
		Ok(Json::Null)
	}

	// ---- settle and expiry

	/// Drop expired entries (in time order). Every operation starts with this.
	pub fn settle(&mut self, now: f64) -> Result<()> {
		if truthy(self.state.rest.get("adminMaintenance")) {
			return Ok(()); // under the fence of a principal deletion nothing is due until it lifts
		}
		let own = self.budget.is_none();
		if own {
			self.budget = Some(0.0);
		}
		let r = self.settle_batch(now);
		if own {
			self.budget = None;
		}
		r
	}
	fn settle_batch(&mut self, now: f64) -> Result<()> {
		self.state.rest.remove("maintenance");
		self.sweep(now);
		self.sweep_mailboxes(now);
		// take transactions whose event expired in a mailbox, or whose holder can no longer be reached
		let queue: Vec<String> = self.state.rest.get("releaseQueue").and_then(Json::as_array).map(|q| q.iter().filter_map(|x| x.as_str().map(str::to_owned)).collect()).unwrap_or_default();
		for id in queue {
			if let Some(t) = self.txn_at(&id) {
				let reserved = self.state.txns[t].reserved.unwrap_or(0.0);
				if !self.can_charge(reserved) {
					self.defer_maintenance(now, &id);
					return Ok(());
				}
				self.charge(reserved).expect("checked");
				self.finish(&id, false, now)?;
			}
			if let Some(Json::Array(q)) = self.state.rest.get_mut("releaseQueue") {
				q.retain(|x| x.as_str() != Some(&id));
			}
		}
		loop {
			// the transaction that lapsed first (the first of equals, in the order they were opened)
			let mut t: Option<usize> = None;
			for (i, x) in self.state.txns.iter().enumerate() {
				if x.expires <= now && t.is_none_or(|t| x.expires < self.state.txns[t].expires) {
					t = Some(i);
				}
			}
			let Some(t) = t else { break };
			let (at, reserved, id) = (self.state.txns[t].expires, self.state.txns[t].reserved.unwrap_or(0.0), self.state.txns[t].id.clone());
			if !self.expire(at)? {
				return Ok(());
			}
			if !self.can_charge(reserved) {
				self.defer_maintenance(now, &id);
				return Ok(());
			}
			self.charge(reserved).expect("checked");
			self.finish(&id, false, at)?;
			self.serve(at)?; // the abort may have returned entries that a waiter is waiting for
		}
		if !self.expire(now)? {
			return Ok(());
		}
		self.serve(now)?;
		self.flush_regs(now)?;
		self.run_jobs(now)
	}

	/// Ends transaction `id`: a commit makes its writes visible and its takes final, an abort the other way round.
	fn finish(&mut self, id: &str, commit: bool, now: f64) -> Result<()> {
		self.touch(now);
		let Some(at) = self.txn_at(id) else { return Ok(()) };
		let t = self.state.txns.remove(at);
		for (run, _) in t.rest.get("runs").and_then(Json::as_object).map_or(vec![], |r| r.iter().map(|(k, v)| (k.to_owned(), v.clone())).collect()) {
			self.complete_fence(&run, now)?;
		}
		// registrations under the transaction end with it
		for ri in 0..self.state.regs.len() {
			if self.state.regs[ri].txn.as_str() == Some(id) {
				self.close_reg(ri, now, "transactionEnded")?;
			}
		}
		self.state.regs.retain(|r| r.txn.as_str() != Some(id));
		let mut published: Vec<EntryRec> = vec![];
		for i in (0..self.state.entries.len()).rev() {
			// backwards: removals do not shift what is still to visit; a record is changed only where it changes
			if self.state.entries[i].read_by.iter().any(|r| r == id) {
				self.state.entries.get_mut(i).read_by.retain(|r| r != id);
			}
			let e = &self.state.entries[i];
			if commit {
				if e.taken_by.as_deref() == Some(id) {
					self.state.entries.remove(i); // removal commits (also covers written-and-taken)
					continue;
				}
				if e.written_under.as_deref() == Some(id) {
					let e = self.state.entries.get_mut(i);
					e.written_under = None;
					published.push(e.clone());
				}
			} else {
				if e.written_under.as_deref() == Some(id) {
					self.state.entries.remove(i); // aborted writes are discarded
					continue;
				}
				if e.taken_by.as_deref() == Some(id) {
					let e = self.state.entries.get_mut(i);
					e.taken_by = None; // takes are undone: the entry is back
					let back = e.clone();
					self.state.returned += 1.0;
					if back.written_under.is_none() {
						self.log_put_rec(now, &back);
					}
				}
			}
		}
		published.reverse(); // announced in write order
		for e in &published {
			self.log_put_rec(now, e);
			self.notify_write(e, None, now, true)?;
		}
		if commit {
			for e in t.announced.unwrap_or_default() {
				self.record(now, &e.id, transient_op(&e));
			}
		}
		Ok(())
	}
	/// Expires what lapsed at `at`; false when the commit budget ran out and the rest was deferred.
	fn expire(&mut self, at: f64) -> Result<bool> {
		// A reopened document has no watermark: its entries must be scanned once.
		if self.watermark.unwrap_or(f64::NEG_INFINITY) <= at {
			let mut min = f64::INFINITY;
			let mut dead: Vec<usize> = vec![];
			for (i, e) in self.state.entries.iter().enumerate() {
				if e.expires <= at {
					dead.push(i);
				} else if e.expires < min {
					min = e.expires;
				}
			}
			// with dead entries it holds for this draft only (core.ts sets it on the draft, not the published array)
			if dead.is_empty() { self.set_watermark(min) } else { self.watermark = Some(min) }
			// core.ts orders ids with localeCompare; for ids of one incarnation (hex, a dash, digits) that is byte order
			let entries = &self.state.entries;
			dead.sort_by(|&a, &b| entries[a].expires.total_cmp(&entries[b].expires).then_with(|| entries[a].id.cmp(&entries[b].id)));
			let mut removed = vec![false; self.state.entries.len()];
			let mut deferred = false;
			for i in dead {
				if !self.can_charge(EXPIRE_COST) {
					// the rest stays: the watermark is their earliest expiry, so the next sweep cannot skip them
					let e = &self.state.entries[i];
					self.watermark = Some(min.min(e.expires));
					let id = e.id.clone();
					self.defer_maintenance(at, &id);
					deferred = true;
					break;
				}
				self.charge(EXPIRE_COST).expect("checked");
				let e = &self.state.entries[i];
				if e.written_under.is_none() && e.taken_by.is_none() {
					let id = e.id.clone();
					self.log_del(at, &id);
				}
				removed[i] = true;
			}
			if removed.contains(&true) {
				let mut i = 0;
				self.state.entries.retain(|_| {
					i += 1;
					!removed[i - 1]
				});
				self.touch(at);
			}
			if deferred {
				return Ok(false);
			}
		}
		let mut lapsed: Vec<(f64, String)> = self.state.regs.iter().filter(|r| r.expires <= at).map(|r| (r.expires, r.id.clone())).collect();
		lapsed.sort_by(|a, b| a.0.total_cmp(&b.0).then_with(|| a.1.cmp(&b.1)));
		for (_, id) in lapsed {
			let Some(ri) = self.reg_at(&id) else { continue };
			let r = self.state.regs[ri].clone();
			let cost = bytes(&r.handback) + r.pending_entry.as_ref().map_or(0.0, bytes) + 512.0;
			if !self.can_charge(cost) {
				self.defer_maintenance(at, &id);
				return Ok(false);
			}
			self.charge(cost).expect("checked");
			if let (Some(p), Some(entry)) = (r.pending.filter(|p| *p != 0.0 && !p.is_nan()), r.pending_entry.clone()) {
				self.emit(ri, entry, p, at, true)?;
			}
			self.close_reg(ri, at, "expired")?;
			self.state.regs.remove(ri);
			self.touch(at);
		}
		let mut lapsed: Vec<(f64, String)> = self.state.waiters.iter().filter(|w| w.deadline <= at).map(|w| (w.deadline, w.id.clone())).collect();
		lapsed.sort_by(|a, b| a.0.total_cmp(&b.0).then_with(|| a.1.cmp(&b.1)));
		for (_, id) in lapsed {
			let Some(i) = self.waiter_at(&id) else { continue };
			let w = self.state.waiters[i].clone();
			let cost = bytes(&w.handback) + 256.0;
			if !self.can_charge(cost) {
				self.defer_maintenance(at, &id);
				return Ok(false);
			}
			self.charge(cost).expect("checked");
			match &w.claim_key {
				Some(key) => {
					if self.claim_pending(key) {
						let txn = w.request_txn.as_ref().and_then(Json::as_str).map(str::to_owned);
						let locked = matches!(self.find(&waiter_template(&w), txn.as_deref(), w.take), Found::Locked);
						self.decide_done(at, key, Json::Null, locked, None)?;
					}
				}
				None => {
					let event = obj! { "kind" => "timeout", "eventId" => id.as_str(), "seq" => 1.0, "handback" => w.handback.clone(), "target" => w.target.clone() };
					self.queue_event(at, event, w.consumer.as_ref(), true)?;
				}
			}
			self.drop_waiter(&id);
			self.touch(at);
		}
		Ok(true)
	}

	/// Earliest time something can change without a commit. Initialises the watermark when there is none.
	pub fn needs_maintenance(&mut self, now: f64) -> Result<bool> { Ok(self.next_expiry()? <= now) }
	/// `maintenanceSignature`: changes when a maintenance commit got anywhere.
	pub fn maintenance_signature(&self) -> String {
		let jobs = self.state.rest.get("jobs").and_then(Json::as_array).map(|js| js.iter().map(|j| [j.get("id"), j.get("cursor"), j.get("retryAt")].map(|v| v.map_or(0.0.into(), Clone::clone)).to_vec().into()).collect::<Vec<Json>>());
		let boxes: Vec<Json> = self.state.mailboxes.iter().flatten().map(|(_, b)| Json::Array(vec![b.epoch.as_str().into(), b.next.into(), b.acked.into()])).collect();
		let of = |n: usize| Json::Number(n as f64);
		let parts = vec![
			self.state.rpc.as_ref().and_then(|r| r.bytes).unwrap_or(0.0).into(),
			of(self.state.entries.len()),
			of(self.state.txns.len()),
			of(self.state.regs.len()),
			of(self.state.waiters.len()),
			stream::revision_of(&self.state.stream).into(),
			jobs.map_or(Json::Null, Json::Array),
			self.state.rest.get("releaseQueue").cloned().unwrap_or(Json::Null),
			Json::Array(boxes),
		];
		Json::Array(parts).to_json_text()
	}
	pub fn next_expiry(&mut self) -> Result<f64> {
		self.assert_ported()?;
		if truthy(self.state.rest.get("adminMaintenance")) {
			return Ok(FOREVER); // settle() stands still under the fence: nothing is due until it lifts
		}
		let mut min = match self.watermark {
			Some(known) => known,
			None => {
				let mut min = FOREVER;
				for e in &self.state.entries {
					if e.expires < min {
						min = e.expires;
					}
				}
				self.set_watermark(min);
				min
			}
		};
		for r in &self.state.regs {
			if r.expires < min {
				min = r.expires;
			}
			if let (Some(_), Some(last)) = (r.pending.filter(|p| *p != 0.0 && !p.is_nan()), r.last_event_at) {
				min = min.min(last + self.interval_of(r)); // a bundled event is due
			}
		}
		for t in &self.state.txns {
			if t.expires < min {
				min = t.expires;
			}
		}
		for w in &self.state.waiters {
			if w.deadline < min {
				min = w.deadline;
			}
		}
		for j in self.jobs() {
			min = min.min(num_of(j, "retryAt").unwrap_or(0.0));
		}
		min = min.min(self.mailboxes_due());
		if let Some(at) = self.claims_due() {
			min = min.min(at);
		}
		if self.state.rest.get("releaseQueue").and_then(Json::as_array).is_some_and(|q| !q.is_empty()) {
			min = 0.0;
		}
		if let Some(at) = self.state.rest.get("maintenance").and_then(|m| m.get("at")).and_then(Json::as_f64) {
			min = min.min(at);
		}
		Ok(min)
	}

	// ---- entries

	/// Writes an entry under a lease: visible at once, or under `txn` when it commits.
	pub fn write(&mut self, now: f64, entry: &Json, txn: Option<&Json>, lease_ms: Option<&Json>, as_: Option<&Json>) -> Result<Json> {
		self.assert_ported()?;
		self.assert_not_archived()?;
		let supertypes = draft_types(entry)?;
		if directory_draft(entry) && (as_.is_some() || txn.is_some()) {
			return Err(permission("directory entries require trusted publication"));
		}
		if directory_draft(entry) {
			self.assert_member_admission("write")?;
			if self.member_state().is_some_and(|m| m != "active") {
				return Err(permission("directory publication requires active Member"));
			}
		} else {
			self.assert_member_write_draft(entry, &supertypes, txn.and_then(Json::as_str), now)?;
		}
		self.settle(now)?;
		let (type_, fields) = draft_parts(entry)?;
		let txn = txn.map(|t| self.require_txn(t, as_)).transpose()?;
		let txn_id = txn.map(|t| self.state.txns[t].id.clone());
		self.assert_run_write(&type_, &supertypes, &fields, txn_id.as_deref())?;
		let expires = grant(lease_ms, now)?;
		let lim = self.limits();
		if let Some(as_) = as_ {
			check_types(&type_, &supertypes, &lim)?;
			check_size("entry", &fields, &lim)?;
			if self.state.entries.len() as f64 >= lim.max_entries {
				return Err(limit(format!("the space holds {} entries already", n(lim.max_entries))));
			}
			if lim.max_entries_per_owner != FOREVER && self.state.entries.iter().filter(|e| strict_eq(&e.owner, as_)).count() as f64 >= lim.max_entries_per_owner {
				return Err(limit(format!("you already have {} entries in the space", n(lim.max_entries_per_owner))));
			}
		}
		let types = type_list(&type_, supertypes);
		let size = bytes(&Json::Object(fields.clone()));
		let rec = EntryRec {
			id: self.peek_id("e"),
			type_,
			types,
			fields,
			expires,
			written_under: txn.map(|t| self.state.txns[t].id.clone()),
			taken_by: None,
			read_by: vec![],
			owner: as_.cloned().unwrap_or(Json::Null),
			size: Some(size),
			restored_unverified: false,
			rest: Object::new(),
		};
		let used = size + self.entry_bytes();
		if used > lim.max_space_bytes {
			return Err(limit(format!("the space would exceed {} bytes", n(lim.max_space_bytes))));
		}
		if used + self.overhead_bytes() > lim.max_doc_bytes {
			return Err(limit(format!("the space document would exceed {} bytes", n(lim.max_doc_bytes))));
		}
		if expires <= now {
			self.state.next_id += 1.0;
			self.touch(now);
			return Ok(lease(&rec.id, expires));
		}
		let view_bytes = bytes(&view(&rec, self.state.space_id.as_deref()));
		self.check_event_size(view_bytes, &lim)?;
		let txn_id = txn.map(|t| self.state.txns[t].id.clone());
		self.preflight_fanout(&rec, txn_id.as_deref(), now, &lim)?;
		let cost = self.publish_cost(&rec, Extra::None);
		let rec_bytes = bytes(&rec.to_json());
		if !self.can_charge(rec_bytes + if txn.is_none() { cost } else { 0.0 }) {
			return Err(exhausted("the write exceeds the remaining commit budget"));
		}
		self.reserve(txn, cost, &lim)?; // before any change: a refusal leaves everything as it was
		self.charge(rec_bytes)?;
		self.state.next_id += 1.0;
		let id = rec.id.clone();
		self.state.entries.push(rec);
		self.note_expiry(expires);
		self.charge_member_write(entry, txn_id.as_deref());
		self.touch(now);
		if txn.is_none() {
			self.log_put(now, self.state.entries.len() - 1); // visible at once; under a transaction it appears at commit
		}
		let written = self.state.entries.last().cloned().expect("pushed");
		self.notify_write(&written, txn_id.as_deref(), now, false)?;
		if txn.is_none() {
			self.serve(now)?;
		}
		Ok(lease(&id, expires))
	}

	/// An event carries the entry, a handback and metadata: a bound with the largest handback of any wait is checked
	/// before a write is accepted, so no event can exceed `maxEventBytes`.
	pub(crate) fn check_event_size(&self, view_bytes: f64, lim: &Limits) -> Result<()> {
		if self.state.regs.is_empty() && self.state.waiters.is_empty() {
			return Ok(());
		}
		let handback = self.state.regs.iter().map(|r| bytes(&r.handback)).chain(self.state.waiters.iter().map(|w| bytes(&w.handback))).fold(0.0, f64::max);
		let bound = view_bytes + handback + EVENT_OVERHEAD;
		if bound > lim.max_event_bytes {
			return Err(exhausted(format!("an event for this entry could take {} bytes; the limit is {}", n(bound), n(lim.max_event_bytes))));
		}
		Ok(())
	}
	/// The events a write would send now must fit the event limit, each consumer's mailbox and the outbox.
	fn preflight_fanout(&mut self, rec: &EntryRec, txn: Option<&str>, now: f64, lim: &Limits) -> Result<()> {
		let entry = view(rec, self.state.space_id.as_deref());
		let mut groups: Vec<(String, Json, Vec<Json>)> = vec![];
		let mut local = 0.0;
		let mut add = |event: Json, consumer: Option<&Json>| -> Result<()> {
			if bytes(&event) > lim.max_event_bytes {
				return Err(exhausted("the event exceeds maxEventBytes"));
			}
			match consumer {
				Some(c) => {
					let key = c.key_text();
					match groups.iter_mut().find(|g| g.0 == key) {
						Some(g) => g.2.push(event),
						None => groups.push((key, c.clone(), vec![event])),
					}
				}
				None => local += bytes(&event) + 1.0,
			}
			Ok(())
		};
		for r in &self.state.regs {
			if (txn.is_none() || r.txn.as_str() == txn) && reg_template(r).matches(rec) {
				add(obj! { "kind" => "entry", "eventId" => r.id.as_str(), "seq" => r.seq + 1.0, "handback" => r.handback.clone(), "target" => r.target.clone(), "entry" => entry.clone() }, r.consumer.as_ref())?;
			}
		}
		if txn.is_none() {
			for w in &self.state.waiters {
				if w.claim_key.is_none() && waiter_template(w).matches(rec) {
					add(obj! { "kind" => "waiter", "eventId" => w.id.as_str(), "seq" => 1.0, "handback" => w.handback.clone(), "target" => w.target.clone(), "entry" => entry.clone() }, w.consumer.as_ref())?;
				}
			}
		}
		for (_, principal, events) in &groups {
			self.assert_mailbox_batch(principal, events, now)?;
		}
		if self.outbox_bytes() + local > lim.max_outbox_bytes {
			return Err(exhausted("the local outbox cannot hold this fanout"));
		}
		Ok(())
	}

	/// A write that is announced, not kept: the change stream carries it as a transient put.
	pub fn announce(&mut self, now: f64, entry: &Json, txn: Option<&Json>, as_: Option<&Json>) -> Result<Json> {
		self.assert_ported()?;
		self.assert_not_archived()?;
		self.assert_member_admission("write")?;
		let supertypes = draft_types(entry)?;
		self.settle(now)?;
		let (type_, fields) = draft_parts(entry)?;
		if directory_draft(entry) {
			return Err(permission("directory entries require trusted publication"));
		}
		let txn = txn.map(|t| self.require_txn(t, as_)).transpose()?;
		let lim = self.limits();
		if as_.is_some() {
			check_types(&type_, &supertypes, &lim)?;
		}
		check_size("entry", &fields, &lim)?;
		let types = type_list(&type_, supertypes);
		let rec = EntryRec { id: self.peek_id("e"), type_, types, fields, expires: now, written_under: None, taken_by: None, read_by: vec![], owner: as_.cloned().unwrap_or(Json::Null), size: None, restored_unverified: false, rest: Object::new() };
		// the batch that carries it counts as for a write: this commit's budget, or the completion reserved for `txn`
		self.reserve(txn, bytes(&transient_op(&rec)), &lim)?;
		self.state.next_id += 1.0;
		self.touch(now);
		let id = rec.id.clone();
		match txn {
			None => self.record(now, &rec.id, transient_op(&rec)),
			Some(t) => self.state.txns[t].announced.get_or_insert_with(Vec::new).push(rec),
		}
		Ok(lease(&id, now))
	}

	/// One non-waiting read or take.
	pub fn probe(&mut self, now: f64, tmpl: &Template, txn: Option<&Json>, take: bool, as_: Option<&Json>) -> Result<Json> {
		self.assert_ported()?;
		self.assert_member_admission(if take { "take" } else { "read" })?;
		if take {
			self.assert_not_archived()?;
		}
		self.settle(now)?;
		let at = txn.map(|t| self.require_txn(t, as_)).transpose()?;
		let id = at.map(|t| self.state.txns[t].id.clone());
		let txn = id.as_deref();
		match self.find(tmpl, txn, take) {
			Found::At(i) => {
				if as_.is_some() && directory_rec(&self.state.entries[i]) && (take || txn.is_some()) {
					return Err(permission("directory entries cannot be consumed or locked"));
				}
				if take {
					let types = self.state.entries[i].types.clone();
					self.assert_member_take(&types, txn, now)?;
				}
				if take && txn.is_none() && !self.profiles_of(&self.state.entries[i].types).is_empty() {
					return Err(violation("profiled tasks must be taken under a transaction"));
				}
				if take && txn.is_some() && self.state.entries[i].written_under.as_deref() != txn {
					let cost = self.publish_cost(&self.state.entries[i], Extra::None); // an abort puts it back
					let lim = self.limits();
					self.reserve(at, cost, &lim)?;
				}
				let copy = self.apply(now, i, txn, take)?;
				let space_id = self.state.space_id.clone();
				Ok(obj! { "status" => "found", "entry" => view(&copy, space_id.as_deref()) })
			}
			Found::None => Ok(obj! { "status" => "none" }),
			Found::Locked => Ok(obj! { "status" => "locked" }),
		}
	}

	fn find(&self, tmpl: &Template, txn: Option<&str>, take: bool) -> Found {
		let mut locked = false;
		let entries = &self.state.entries;
		let indexed = self.candidate_positions(tmpl);
		let positions: Box<dyn Iterator<Item = usize>> = match &indexed { Some(at) => Box::new(at.iter().copied()), None => Box::new(0..entries.len()) };
		for i in positions {
			let e = &entries[i];
			if !tmpl.matches(e) || (e.restored_unverified && (take || txn.is_some())) {
				continue;
			}
			if take {
				if let Some(run) = self.run_of(&e.types, &e.fields) {
					if !self.takeable_run(run.as_deref()) {
						continue; // gated: invisible to takes, not a conflict
					}
				}
			}
			let mine = txn.is_some() && e.written_under.as_deref() == txn;
			if e.written_under.is_some() && !mine {
				continue; // not yet committed elsewhere: invisible, not a conflict
			}
			if let Some(by) = &e.taken_by {
				if Some(by.as_str()) != txn {
					locked = true; // taken by another txn: may come back on abort
				}
				continue;
			}
			if take && e.read_by.iter().any(|t| Some(t.as_str()) != txn) {
				locked = true;
				continue;
			}
			return Found::At(i);
		}
		if locked { Found::Locked } else { Found::None }
	}

	fn apply(&mut self, now: f64, i: usize, txn: Option<&str>, take: bool) -> Result<EntryRec> {
		let copy = self.state.entries[i].clone();
		if take {
			let profiles = self.profiles_of(&copy.types);
			if !profiles.is_empty() {
				let Some(txn) = txn else { return Err(violation("profiled tasks must be taken under a transaction")) };
				let mut fields = Object::new();
				for p in &profiles {
					for name in p.get("equalFields").and_then(Json::as_array).into_iter().flatten().filter_map(Json::as_str) {
						if let Some(v) = copy.fields.get(name) {
							fields.insert(name, v.clone());
						}
					}
				}
				let types: Vec<Json> = copy.types.iter().map(|t| t.as_str().into()).collect();
				let capture = obj! { "id" => copy.id.as_str(), "types" => types, "fields" => fields };
				let deadline = profiles.iter().map(|p| p.get("maxLeaseMs").and_then(Json::as_f64).map_or(FOREVER, |ms| now + ms)).fold(f64::INFINITY, f64::min);
				let at = self.txn_at(txn).expect("taken under an open transaction");
				let t = &mut self.state.txns[at];
				let boundary = t.rest.get("completionDeadline").and_then(Json::as_f64).unwrap_or(FOREVER).min(deadline);
				t.rest.insert("completionDeadline", Json::Number(boundary));
				t.expires = t.expires.min(boundary);
				let lim = self.limits();
				self.reserve(Some(at), bytes(&capture) + 64.0, &lim)?;
				let t = &mut self.state.txns[at];
				match t.rest.get_mut("takenTasks") {
					Some(Json::Array(tasks)) => tasks.push(capture),
					_ => t.rest.insert("takenTasks", Json::Array(vec![capture])),
				}
				if let Some(Some(run)) = self.run_of(&copy.types, &copy.fields).filter(|r| r.as_deref() != Some("")) {
					// find admitted it: the gate is running
					let revision = self.state.rest.get("runGates").and_then(|g| g.get(&run)).and_then(|g| g.get("revision")).cloned().unwrap_or(Json::Null);
					let t = &mut self.state.txns[at];
					match t.rest.get_mut("runs") {
						Some(Json::Object(runs)) => runs.insert(run, revision),
						_ => t.rest.insert("runs", obj! { run.as_str() => revision }),
					}
				}
			}
			if copy.written_under.is_none() {
				self.log_del(now, &copy.id); // it stops being visible (taken, or locked by a transaction)
			}
			self.touch(now);
			if txn.is_none() || copy.written_under.as_deref() == txn {
				self.state.entries.remove(i); // gone, or never visible outside
			} else {
				self.state.entries.get_mut(i).taken_by = txn.map(str::to_owned);
			}
		} else if let Some(t) = txn {
			if !copy.read_by.iter().any(|r| r == t) {
				self.state.entries.get_mut(i).read_by.push(t.to_owned());
				self.touch(now);
			}
		}
		Ok(copy)
	}

	/// The completion profiles of an entry of these types.
	fn profiles_of(&self, types: &[String]) -> Vec<Json> {
		let Some(ps) = self.state.rest.get("completionProfiles").and_then(Json::as_array) else { return vec![] };
		ps.iter().filter(|p| p.get("taskType").and_then(Json::as_str).is_some_and(|t| types.iter().any(|x| x == t))).cloned().collect()
	}

	/// Host code: the completion rules of task types. Before any transaction opens; a gated profile needs the run gates.
	pub fn set_completion_profiles(&mut self, now: f64, profiles: Option<&Json>) -> Result<Json> {
		self.assert_ported()?;
		let Some(profiles) = profiles.and_then(Json::as_array) else { return Err(not_ported("completion profiles that are not an array")) };
		if !self.state.txns.is_empty() {
			return Err(error("TransactionError", "configure completion profiles before opening transactions"));
		}
		let invalid = || illegal("invalid completion profile");
		let strings = |v: Option<&Json>, some: bool| v.and_then(Json::as_array).is_some_and(|a| (!some || !a.is_empty()) && a.iter().all(|x| x.as_str().is_some_and(|t| !t.is_empty())));
		let positive = |v: &Json| is_integer(Some(v)).is_some_and(|x| x.abs() <= FOREVER && x >= 1.0);
		let mut seen: Vec<&str> = vec![];
		for p in profiles {
			let task = p.get("taskType").and_then(Json::as_str).filter(|t| !t.is_empty() && !seen.contains(t)).ok_or_else(invalid)?;
			if !strings(p.get("resultTypes"), true) || !strings(p.get("equalFields"), false) || !p.get("maxResultCount").is_some_and(positive) {
				return Err(invalid());
			}
			if let Some(g) = p.get("gateField") {
				let equal = p.get("equalFields").and_then(Json::as_array).is_some_and(|a| a.contains(g));
				if !g.as_str().is_some_and(|f| !f.is_empty()) || !equal || p.get("maxLeaseMs").is_none() {
					return Err(illegal("a gate field must be one of the equal fields, with a finite maxLeaseMs"));
				}
			}
			if p.get("maxResultBytes").is_some_and(|v| !positive(v)) || p.get("maxLeaseMs").is_some_and(|v| !positive(v)) {
				return Err(illegal("invalid completion budget"));
			}
			seen.push(task);
		}
		self.assert_gated_profiles_kept(profiles)?;
		self.state.rest.insert("completionProfiles", Json::Array(profiles.clone()));
		self.touch(now);
		Ok(Json::Null)
	}

	fn check_completion(&self, id: &str) -> Result<()> {
		let Some(profiles) = self.state.rest.get("completionProfiles").and_then(Json::as_array) else { return Ok(()) };
		let at = self.txn_at(id).expect("required");
		let names = |v: Option<&Json>| v.and_then(Json::as_array).map_or(vec![], |a| a.iter().filter_map(Json::as_str).map(str::to_owned).collect::<Vec<_>>());
		for p in profiles {
			let task_type = p.get("taskType").and_then(Json::as_str).unwrap_or("");
			let (result_types, equal) = (names(p.get("resultTypes")), names(p.get("equalFields")));
			let max_count = p.get("maxResultCount").and_then(Json::as_f64).unwrap_or(0.0);
			let is_result = |e: &EntryRec| e.written_under.as_deref() == Some(id) && e.taken_by.is_none() && e.types.iter().any(|t| result_types.contains(t));
			// what the transaction took: captured when it was taken, or, in a state from before that, the entries themselves
			let tasks: Vec<(String, Object)> = match self.state.txns[at].rest.get("takenTasks").and_then(Json::as_array) {
				Some(taken) => taken
					.iter()
					.filter(|t| t.get("types").and_then(Json::as_array).is_some_and(|ts| ts.iter().any(|x| x.as_str() == Some(task_type))))
					.map(|t| (t.get("id").and_then(Json::as_str).unwrap_or("").to_owned(), t.get("fields").and_then(Json::as_object).cloned().unwrap_or_default()))
					.collect(),
				None => self.state.entries.iter().filter(|e| e.taken_by.as_deref() == Some(id) && e.types.iter().any(|t| t == task_type)).map(|e| (e.id.clone(), e.fields.clone())).collect(),
			};
			let mut assigned: Vec<&str> = vec![];
			for (task, fields) in &tasks {
				let same = |e: &EntryRec, f: &String| match (fields.get(f), e.fields.get(f)) {
					(Some(a), Some(b)) => a.canonical().ok() == b.canonical().ok(),
					_ => false,
				};
				let results: Vec<&EntryRec> = self.state.entries.iter().filter(|e| is_result(e) && !assigned.contains(&e.id.as_str()) && equal.iter().all(|f| same(e, f))).collect();
				if results.is_empty() || results.len() as f64 > max_count {
					return Err(violation(format!("task {task} needs 1..{} matching results in transaction {id}", n(max_count))));
				}
				if let Some(max) = p.get("maxResultBytes").and_then(Json::as_f64) {
					let total: f64 = results.iter().map(|r| bytes(&obj! { "type" => r.type_.as_str(), "types" => r.types.iter().map(|t| Json::from(t.as_str())).collect::<Vec<_>>(), "fields" => r.fields.clone() })).sum();
					if total > max {
						return Err(violation("completion results exceed maxResultBytes"));
					}
				}
				assigned.extend(results.iter().map(|r| r.id.as_str()));
			}
			if !tasks.is_empty() && self.state.entries.iter().any(|e| is_result(e) && !assigned.contains(&e.id.as_str())) {
				return Err(violation("unmatched completion result"));
			}
		}
		Ok(())
	}

	/// Host code: quotas of this space. Values are positive integers; what is not named keeps its value.
	pub fn set_limits(&mut self, now: f64, l: &Json) -> Result<Json> {
		self.assert_ported()?;
		let Some(l) = l.as_object() else { return Err(not_ported("limits that are not an object")) };
		for (k, v) in l.iter() {
			let least = if k == "notifyIntervalMs" { 0.0 } else { 1.0 };
			if !LIMIT_KEYS.contains(&k) || !is_integer(Some(v)).is_some_and(|x| x >= least) {
				return Err(illegal(format!("bad limit {k}")));
			}
		}
		let before = self.limits();
		let mut own = self.state.limits.clone().unwrap_or_default();
		for (k, v) in l.iter() {
			own.insert(k, v.clone());
		}
		let merged = Limits::of(Some(&own));
		if merged.mailbox_ttl_ms > 7.0 * 24.0 * HOUR {
			return Err(illegal("mailbox TTL cannot exceed seven days"));
		}
		if merged.max_commit_bytes + CHANGES_OVERHEAD > merged.max_frame_bytes {
			return Err(illegal(format!("maxCommitBytes {} plus the envelope must fit maxFrameBytes {}", n(merged.max_commit_bytes), n(merged.max_frame_bytes))));
		}
		if self.state.txns.iter().any(|t| t.reserved.unwrap_or(0.0) + COMMIT_FIXED > merged.max_commit_bytes) {
			return Err(exhausted("the new limit would invalidate an existing transaction's completion reservation"));
		}
		if merged.max_commit_bytes < COMMIT_FIXED + 128.0 {
			return Err(illegal("maxCommitBytes must allow the commit envelope and one maintenance item"));
		}
		let jobs = self.state.rest.get("jobs").map_or(2.0, bytes);
		if jobs + self.state.txns.iter().map(|t| t.reserved.unwrap_or(0.0)).sum::<f64>() > merged.max_job_bytes {
			return Err(exhausted("the new job budget would invalidate completion storage reservations"));
		}
		// completion events must not fail later: a lower limit has to fit every event existing subscriptions can still produce
		if merged.max_event_bytes < before.max_event_bytes {
			let watched = self.state.regs.iter().map(|r| (&r.template, &r.handback)).chain(self.state.waiters.iter().map(|w| (&w.template, &w.handback)));
			for (template, handback) in watched {
				let meta = bytes(handback) + EVENT_OVERHEAD;
				let t = Template::from_json(Some(template))?;
				if meta > merged.max_event_bytes || self.state.entries.iter().any(|e| t.matches(e) && bytes(&view(e, self.state.space_id.as_deref())) + meta > merged.max_event_bytes) {
					return Err(exhausted("the new event limit would make an existing subscription's or wait's events fail"));
				}
			}
		}
		self.state.limits = Some(own);
		// another retention moves every claim's due time: the next sweep scans them all
		if l.get("claimResultMs").is_some() {
			if let Some(r) = self.state.rpc.as_mut() {
				r.sweep_at = None;
			}
		}
		self.touch(now);
		Ok(self.limits().to_json())
	}

	/// Aborts `id` if it is still active (host side: the holder of a served take can no longer be reached).
	pub fn release_txn(&mut self, now: f64, id: Option<&Json>) -> Result<bool> {
		self.assert_ported()?;
		self.settle(now)?;
		let Some(id) = id.and_then(Json::as_str) else { return Ok(false) };
		let Some(t) = self.txn_at(id) else { return Ok(false) };
		let reserved = self.state.txns[t].reserved.unwrap_or(0.0);
		if !self.can_charge(reserved) {
			match self.state.rest.get_mut("releaseQueue") {
				Some(Json::Array(q)) => {
					if !q.iter().any(|x| x.as_str() == Some(id)) {
						q.push(id.into());
					}
				}
				_ => self.state.rest.insert("releaseQueue", Json::Array(vec![id.into()])),
			}
			self.defer_maintenance(now, id);
			self.touch(now);
			return Ok(true);
		}
		self.charge(reserved)?;
		self.finish(id, false, now)?;
		self.serve(now)?;
		Ok(true)
	}

	fn standing(&self, e: &EntryRec, now: f64) -> Standing {
		if e.expires <= now {
			return Standing::Expired;
		}
		if let Some(t) = &e.written_under {
			return if self.active(Some(t), now) { Standing::Uncommitted } else { Standing::Expired }; // an aborted write lapses with it
		}
		if e.taken_by.as_deref().is_some_and(|t| self.active(Some(t), now)) {
			return Standing::Locked;
		}
		Standing::Visible
	}
	/// Whether a read under `txn` would see `e`.
	fn readable(&self, e: &EntryRec, now: f64, txn: Option<&str>, mine: bool) -> bool {
		let st = self.standing(e, now); // what `txn` itself took is "locked": a transaction does not see its own takes
		st == Standing::Visible || (st == Standing::Uncommitted && mine && e.written_under.as_deref() == txn)
	}

	/// How many entries match, as a read would see them. Changes nothing.
	pub fn count(&self, now: f64, tmpl: &Template, txn: Option<&Json>, as_: Option<&Json>) -> Result<Json> {
		self.assert_ported()?;
		self.assert_admin_idle()?;
		let id = txn.map(|t| self.require_txn(t, as_)).transpose()?.map(|t| self.state.txns[t].id.clone());
		let txn = id.as_deref();
		let mine = self.active(txn, now);
		let mut count = 0.0;
		for e in self.candidates(tmpl) {
			if e.restored_unverified && txn.is_some() {
				continue;
			}
			if self.readable(e, now, txn, mine) && tmpl.matches(e) {
				count += 1.0;
			}
		}
		Ok(Json::Number(count))
	}

	/// All entries a read could see, oldest first, up to `limit`.
	pub fn list(&self, now: f64, tmpl: &Template, txn: Option<&Json>, limit: Option<&Json>, as_: Option<&Json>) -> Result<Json> {
		self.assert_ported()?;
		self.assert_admin_idle()?;
		let limit = match limit {
			None => FOREVER,
			l => is_integer(l).filter(|&l| l >= 1.0).ok_or_else(|| illegal("limit must be a positive integer"))?,
		};
		let id = txn.map(|t| self.require_txn(t, as_)).transpose()?.map(|t| self.state.txns[t].id.clone());
		let txn = id.as_deref();
		let mine = self.active(txn, now);
		let mut out = vec![];
		for e in self.candidates(tmpl) {
			if e.restored_unverified && txn.is_some() {
				continue;
			}
			if out.len() as f64 >= limit {
				break;
			}
			if self.readable(e, now, txn, mine) && tmpl.matches(e) {
				out.push(view(e, self.state.space_id.as_deref()));
			}
		}
		Ok(Json::Array(out))
	}

	/// `readChain` (src/read-chain.ts): a bounded walk along entries that name the next one, from one snapshot. `o`: head,
	/// cursor, nextField, limit, maxBytes.
	pub fn read_chain(&self, now: f64, tmpl: &Json, o: &Json, owner: Option<&Json>) -> Result<Json> {
		self.assert_ported()?;
		self.assert_admin_idle()?;
		let safe = |v: Option<&Json>| v.and_then(Json::as_f64).filter(|x| phi_json::safe_integer(*x));
		let frame = self.limits().max_frame_bytes;
		let limit = match o.get("limit").filter(|v| !v.is_null()) {
			None => Some(100.0),
			l => safe(l),
		};
		let limit = limit.filter(|l| (1.0..=512.0).contains(l)).ok_or_else(|| illegal("chain limit must be between 1 and 512"))?;
		let cap = match o.get("maxBytes").filter(|v| !v.is_null()) {
			None => Some(frame),
			c => c.and_then(Json::as_f64).map(|c| c.min(frame)), // clamped first: a budget above the frame is the frame
		};
		let field = o.get("nextField").filter(|v| !v.is_null()).map_or(Some("next"), Json::as_str).filter(|f| !f.is_empty() && js_len(f) <= 128.0);
		let (Some(cap), Some(field)) = (cap.filter(|c| *c >= 1.0 && c.trunc() == *c), field) else { return Err(illegal("invalid chain budget or pointer field")) };
		let cursor = match o.get("cursor") {
			None => None,
			Some(Json::String(c)) => Some(c.clone()),
			Some(_) => return Err(illegal("invalid chain cursor")),
		};
		let head = o.get("head").filter(|h| !h.is_null());
		if cursor.is_none() && head.is_none() {
			return Err(illegal("a chain needs a head or cursor"));
		}
		let pointer = |e: &Json| match e.get("fields").and_then(|f| f.get(field)) {
			Some(Json::String(s)) => Ok(s.clone()),
			_ => Err(illegal("chain pointer must be a string")),
		};
		let mut next = cursor.clone().unwrap_or_default();
		let mut ready = true;
		if cursor.is_none() {
			let first = self.list(now, &Template::from_json(head)?, None, Some(&Json::Number(1.0)), owner)?;
			let Some(first) = first.as_array().and_then(|a| a.first()) else { return Err(illegal("chain head unavailable")) };
			ready = first.get("fields").and_then(|f| f.get("ready")) != Some(&Json::Bool(false));
			next = pointer(first)?;
		}
		let (rev, stream_id) = (self.revision()?, self.stream_id());
		let page = |items: &[Json], next: &str| obj! { "items" => Json::Array(items.to_vec()), "next" => next, "ready" => ready, "rev" => rev.clone(), "streamId" => stream_id.as_str() };
		let (type_, fields) = match Template::from_json(Some(tmpl))? {
			Template::Any => (None, vec![]),
			Template::Of { type_, fields, .. } => (type_, fields),
		};
		let mut seen = std::collections::HashSet::new();
		let mut items: Vec<Json> = vec![];
		while !next.is_empty() && (items.len() as f64) < limit && ready {
			let id = next.clone();
			if !seen.insert(id.clone()) {
				return Err(illegal("cyclic entry chain"));
			}
			let node = Template::Of { id: Some(Json::String(id.clone())), type_: type_.clone(), fields: fields.clone() };
			// the normal read visibility, expiry, lock and template rules
			let raw = self.state.entries.of_id(&id).map(|i| &self.state.entries[i]).filter(|e| self.readable(e, now, None, false) && node.matches(e));
			let Some(raw) = raw else { return Err(illegal("chain node unavailable")) };
			let entry = view(raw, self.state.space_id.as_deref());
			let after = pointer(&entry)?;
			items.push(entry);
			let used = bytes(&page(&items, &after));
			if used > cap {
				items.pop();
				if items.is_empty() {
					return Err(too_small(used));
				}
				break; // the cursor still points at the node not taken
			}
			next = after;
		}
		let out = page(&items, &next);
		if bytes(&out) > cap {
			return Err(too_small(bytes(&out)));
		}
		Ok(out)
	}

	/// One page of what `list` returns, limited by encoded bytes; `after` is the `next` of the page before.
	pub fn list_page(&self, now: f64, tmpl: &Template, txn: Option<&Json>, o: &Json, as_: Option<&Json>) -> Result<Json> {
		self.assert_ported()?;
		let frame = self.limits().max_frame_bytes;
		let budget = match o.get("maxBytes") {
			None => frame,
			b => is_integer(b).filter(|&b| b > 0.0).ok_or_else(|| illegal("maxBytes must be a positive integer"))?,
		};
		let cap = budget.min(frame);
		let after = match o.get("after") {
			None | Some(Json::Null) => 0.0,
			Some(a) => {
				let text = match a {
					Json::String(s) => s.clone(),
					Json::Number(x) => n(*x),
					_ => return Err(illegal("bad cursor")),
				};
				if text.is_empty() || !text.bytes().all(|c| c.is_ascii_digit()) {
					return Err(illegal("bad cursor"));
				}
				text.parse::<f64>().expect("digits")
			}
		};
		let id = txn.map(|t| self.require_txn(t, as_)).transpose()?.map(|t| self.state.txns[t].id.clone());
		let txn = id.as_deref();
		let mine = self.active(txn, now);
		let mut eligible = vec![];
		let mut seqs = vec![];
		for e in self.candidates(tmpl) {
			if seq_of(&e.id) <= after || (e.restored_unverified && txn.is_some()) {
				continue;
			}
			if self.readable(e, now, txn, mine) && tmpl.matches(e) {
				eligible.push(view(e, self.state.space_id.as_deref()));
				seqs.push(seq_of(&e.id));
			}
		}
		let (rev, stream_id) = (stream::revision_of(&self.state.stream), self.stream_id());
		byte_page(&eligible, 0, cap, |items, next| {
			obj! { "items" => items, "next" => next.map_or(Json::Null, |k| Json::String(n(seqs[k - 1]))), "rev" => rev, "streamId" => stream_id.as_str() }
		})
	}

	/// The leased thing behind `id`, checked against `as` (`leased` in core.ts; waiters and registrations, the other
	/// leased things, are none yet).
	fn leased(&self, id: Option<&Json>, as_: Option<&Json>) -> Result<Leased> {
		let id = match id {
			Some(Json::String(s)) => s.as_str(),
			_ => return Err(not_ported("a lease id that is not a string")),
		};
		let e = self.state.entries.of_id(id);
		if e.is_some_and(|i| directory_rec(&self.state.entries[i])) && as_.is_some() {
			return Err(permission("directory leases require trusted publication"));
		}
		let (l, owner) = match (self.waiter_at(id), e, self.txn_at(id), self.reg_at(id)) {
			(Some(w), _, _, _) => (Leased::Waiter(w), &self.state.waiters[w].target), // a wait's deadline behaves like a lease
			(None, Some(i), _, _) => (Leased::Entry(i), &self.state.entries[i].owner),
			(None, None, Some(t), _) => (Leased::Txn(t), &self.state.txns[t].owner),
			(None, None, None, Some(r)) => (Leased::Reg(r), &self.state.regs[r].target),
			(None, None, None, None) => return Err(error("UnknownLeaseError", id)),
		};
		if !may_use(owner, as_) {
			return Err(permission(format!("lease {id} belongs to another conversation")));
		}
		Ok(l)
	}
	fn set_lease(&mut self, l: Leased, v: f64) {
		match l {
			Leased::Entry(i) => {
				self.state.entries.get_mut(i).expires = v;
				self.note_expiry(v);
			}
			Leased::Txn(t) => self.state.txns[t].expires = v,
			Leased::Waiter(w) => self.state.waiters[w].deadline = v,
			Leased::Reg(r) => self.state.regs[r].expires = v,
		}
	}

	pub fn renew(&mut self, now: f64, id: Option<&Json>, ms: Option<&Json>, as_: Option<&Json>) -> Result<Json> {
		self.assert_ported()?;
		self.assert_admin_idle()?;
		self.settle(now)?;
		let l = self.leased(id, as_)?;
		let v = grant(ms, now)?;
		self.assert_member_renew(id.and_then(Json::as_str).unwrap_or(""), v)?;
		let boundary = id.and_then(Json::as_str).and_then(|id| self.txn_at(id)).and_then(|t| self.state.txns[t].rest.get("completionDeadline")).and_then(Json::as_f64);
		if boundary.is_some_and(|b| v > b) {
			return Err(violation("lease exceeds task completion boundary"));
		}
		if let Some(id) = id.and_then(Json::as_str) {
			self.check_run_renewal(id)?;
		}
		self.set_lease(l, v);
		self.touch(now);
		if let Leased::Entry(i) = l {
			let e = &self.state.entries[i];
			if e.written_under.is_none() && e.taken_by.is_none() {
				self.log_put(now, i); // the lease is part of the visible state
			}
		}
		Ok(Json::Number(v))
	}

	pub fn cancel(&mut self, now: f64, id: Option<&Json>, as_: Option<&Json>) -> Result<Json> {
		self.assert_ported()?;
		self.settle(now)?;
		let l = self.leased(id, as_)?;
		if let Leased::Waiter(_) = l {
			return self.cancel_waiter(now, id).map(|_| Json::Null); // cancelled waits send no timeout event
		}
		if let Leased::Reg(ri) = l {
			let r = &mut self.state.regs[ri];
			r.pending = Some(0.0);
			r.pending_entry = None;
			self.close_reg(ri, now, "cancelled")?;
			self.state.regs.remove(ri);
			return Ok(Json::Null);
		}
		self.set_lease(l, now); // settle removes it; a cancelled txn lease aborts the transaction
		self.settle(now)?;
		Ok(Json::Null)
	}

	// ---- transactions

	pub fn create_txn(&mut self, now: f64, lease_ms: Option<&Json>, as_: Option<&Json>) -> Result<Json> {
		self.assert_ported()?;
		self.assert_admin_idle()?;
		self.assert_not_archived()?;
		self.settle(now)?;
		let lim = self.limits();
		if let Some(as_) = as_ {
			if self.state.txns.iter().filter(|t| strict_eq(&t.owner, as_)).count() as f64 >= lim.max_txns_per_owner {
				return Err(limit(format!("you already have {} open transactions", n(lim.max_txns_per_owner))));
			}
		}
		// the id is drawn before the lease is granted: a bad lease still uses it up
		let id = self.peek_id("t");
		self.state.next_id += 1.0;
		let expires = grant(lease_ms, now)?;
		let mut t = TxnRec { id: id.clone(), expires, owner: as_.cloned().unwrap_or(Json::Null), reserved: None, announced: None, rest: Object::new() };
		self.initialize_member_txn(&mut t, now)?;
		if let Some(held) = t.rest.get("completion").and_then(|c| c.get("remainingBytes")).and_then(Json::as_f64) {
			if self.entry_bytes() + self.overhead_bytes() + held + bytes(&t.to_json()) > lim.max_doc_bytes {
				return Err(error("ResourceExhausted", "completion reservation exceeds Member document budget"));
			}
		}
		let expires = t.expires;
		self.state.txns.push(t);
		self.touch(now);
		Ok(lease(&id, expires))
	}

	pub fn commit_txn(&mut self, now: f64, id: Option<&Json>, as_: Option<&Json>) -> Result<Json> {
		self.assert_member_admission("txn.commit")?;
		self.complete_txn(now, id, as_, true)
	}
	pub fn abort_txn(&mut self, now: f64, id: Option<&Json>, as_: Option<&Json>) -> Result<Json> { self.complete_txn(now, id, as_, false) }
	fn complete_txn(&mut self, now: f64, id: Option<&Json>, as_: Option<&Json>, commit: bool) -> Result<Json> {
		self.assert_ported()?;
		self.settle(now)?;
		let t = self.require_txn(id.unwrap_or(&Json::Null), as_)?;
		let (reserved, id) = (self.state.txns[t].reserved.unwrap_or(0.0), self.state.txns[t].id.clone());
		if commit {
			self.check_completion(&id)?;
			self.check_run_bindings(&id)?;
		}
		self.charge(reserved)?;
		self.finish(&id, commit, now)?;
		self.serve(now)?;
		Ok(Json::Null)
	}

	// ---- the change stream

	/// The stream this revision belongs to.
	pub fn stream_id(&self) -> String { format!("{}:{}", self.state.space_id.as_deref().unwrap_or("local"), self.state.incarnation.as_deref().unwrap_or("0")) }
	pub fn revision(&self) -> Result<Json> {
		self.assert_ported()?;
		Ok(Json::Number(stream::revision_of(&self.state.stream)))
	}

	/// The commit batches after `after_rev`, limited by encoded bytes like every page.
	pub fn changes(&self, after_rev: Option<&Json>, o: &Json) -> Result<Json> {
		self.assert_ported()?;
		self.assert_admin_idle()?;
		let frame = self.limits().max_frame_bytes;
		let budget = match o.get("maxBytes") {
			None => frame,
			b => is_integer(b).filter(|&b| b > 0.0).ok_or_else(|| illegal("maxBytes must be a positive integer"))?,
		};
		let after_rev = is_integer(after_rev).filter(|&r| r >= 0.0).ok_or_else(|| illegal("afterRev must be a non-negative integer"))?;
		let batches = match stream::collect(&self.state.stream, after_rev, FOREVER, 0.0) {
			Collected::Ahead { rev } => return Err(error("RevisionAhead", format!("revision {} is ahead of this stream (at {})", n(after_rev), n(rev)))),
			Collected::Expired { floor } => return Err(error("SnapshotExpired", format!("batches up to revision {} are no longer kept", n(floor)))),
			Collected::TooSmall(required) => return Err(too_small(required)),
			Collected::Batches { batches, .. } => batches,
		};
		let rev = stream::revision_of(&self.state.stream);
		let stream_id = self.stream_id();
		let batches: Vec<Json> = batches.iter().map(|b| b.to_json()).collect();
		byte_page(&batches, 0, budget.min(frame), |items, next| {
			let last = items.last().and_then(|b| b.get("rev")).and_then(Json::as_f64).unwrap_or(after_rev);
			obj! { "streamId" => stream_id.as_str(), "batches" => items, "next" => last, "rev" => rev, "more" => next.is_some() }
		})
	}

	/// A point-in-time summary of the space, as an operation would see it after settling. Changes nothing.
	pub fn stats(&self, now: f64) -> Result<Json> {
		self.assert_ported()?;
		let (mut entries, mut locked, mut uncommitted, mut expired) = (0.0, 0.0, 0.0, 0.0);
		let mut returned = self.state.returned;
		let mut by_type = Object::new();
		let mut entry_bytes = 0.0;
		for e in &self.state.entries {
			entry_bytes += e.size.unwrap_or_else(|| bytes(&Json::Object(e.fields.clone())));
			match self.standing(e, now) {
				Standing::Visible => {
					entries += 1.0;
					let k = by_type.get(&e.type_).and_then(Json::as_f64).unwrap_or(0.0);
					by_type.insert(e.type_.clone(), Json::Number(k + 1.0));
					if e.taken_by.is_some() {
						returned += 1.0; // taken by a lapsed transaction: back once settled
					}
				}
				Standing::Locked => locked += 1.0,
				Standing::Uncommitted => uncommitted += 1.0,
				Standing::Expired => expired += 1.0,
			}
		}
		let txns = self.state.txns.iter().filter(|t| t.expires > now).count() as f64;
		let waiters = self.state.waiters.iter().filter(|w| w.deadline > now).count() as f64;
		let registrations = self.state.regs.iter().filter(|r| r.expires > now).count() as f64;
		let outbox = self.outbox_len() as f64;
		let parts = obj! {
			"entries" => entry_bytes,
			"outbox" => self.outbox_bytes(),
			"claims" => self.claim_bytes(),
			"waiters" => self.waiters_bytes(),
			"registrations" => self.regs_bytes(),
			"txns" => self.txns_bytes(),
			"total" => self.doc_bytes(),
		};
		Ok(obj! {
			"entries" => entries, "byType" => by_type, "locked" => locked, "uncommitted" => uncommitted, "expired" => expired,
			"txns" => txns, "waiters" => waiters, "registrations" => registrations, "outbox" => outbox, "returned" => returned, "bytes" => parts,
		})
	}
}

fn check_size(what: &str, fields: &Object, lim: &Limits) -> Result<()> { check_json_size(what, &Json::Object(fields.clone()), lim) }
fn check_json_size(what: &str, v: &Json, lim: &Limits) -> Result<()> {
	let size = bytes(v);
	if size > lim.max_entry_bytes {
		return Err(limit(format!("{what} is {} bytes; the limit is {}", n(size), n(lim.max_entry_bytes))));
	}
	Ok(())
}

#[cfg(test)]
mod tests {
	use super::*;
	use crate::driver::seeded;
	use phi_json::obj;

	#[test]
	fn a_rollback_gives_back_what_the_head_leaves_out() {
		let mut s = Space::new(SpaceState::initial(), seeded("undo"));
		let (a, b) = (obj! { "peerId" => "a" }, obj! { "peerId" => "b" });
		let first = s.mailbox_of(&a).unwrap();
		s.mailbox(first).acked = 1.0;
		s.push_outbox(1.0.into());
		s.save_rest("jobs");
		s.state.rest.insert("jobs", Json::Array(vec![obj! { "id" => "j", "cursor" => 0.0, "events" => Json::Array(vec![]) }]));
		let before = s.state.to_json();
		for change in 0..4 {
			s.begin_tracked_commit();
			match change {
				0 => s.push_outbox(2.0.into()),
				1 => s.mailbox(first).acked = 2.0,
				2 => { s.mailbox_of(&b).unwrap(); }
				_ => {
					s.save_rest("jobs");
					if let Some(Json::Array(jobs)) = s.state.rest.get_mut("jobs") { jobs.clear(); }
				}
			}
			assert_ne!(s.state.to_json(), before, "change {change}");
			s.rollback();
			assert_eq!(s.state.to_json(), before, "change {change}");
		}
		s.begin_tracked_commit();
		s.rollback();
		assert_eq!(s.state.to_json(), before, "nothing changed");
		let mut empty = Space::new(SpaceState::initial(), seeded("undo"));
		let none = empty.state.to_json();
		empty.begin_tracked_commit();
		empty.mailbox_of(&a).unwrap();
		empty.push_outbox(1.0.into());
		empty.rollback();
		assert_eq!(empty.state.to_json(), none, "a map the commit made goes with it");
	}
}
