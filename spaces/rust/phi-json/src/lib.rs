//! JSON as phi-spaces' TypeScript code sees it (docs/wire-protokoll.en.md, section 6; test/vectors/canonical.json).
//!
//! - A value is what `JSON.parse` makes: numbers are IEEE-754 doubles, objects keep JavaScript's property order (array
//!   index keys first, ascending, then the others in insertion order; a repeated key keeps its first place and its last
//!   value).
//! - [`Json::to_json_text`] is `JSON.stringify`: that order, the ECMAScript number form, non-finite numbers as `null`.
//! - [`Json::canonical`] is `canonicalJson` (src/canonical.ts, RFC 8785): keys sorted by UTF-16 code units, non-finite
//!   numbers refused. [`digest_json`] is the hex SHA-256 of it.
//!
//! A string with an unpaired surrogate cannot be a Rust `String`. `parse` refuses it (a stored value); the text of a call
//! goes through `parse_repairing`, which writes U+FFFD for it as the service does (R-D10, docs/wire-protokoll.en.md).
use sha2::{Digest, Sha256};
use std::fmt::Write as _;
use std::collections::HashMap;

pub const FOREVER: f64 = 9_007_199_254_740_991.0; // Number.MAX_SAFE_INTEGER

#[derive(Clone, Debug, PartialEq)]
pub enum Json {
	Null,
	Bool(bool),
	Number(f64),
	String(String),
	Array(Vec<Json>),
	Object(Object),
}

/// An object's properties in JavaScript's order.
#[derive(Clone, Debug, Default)]
pub struct Object(Vec<(String, Json)>, Option<HashMap<String, usize>>);

impl PartialEq for Object {
	fn eq(&self, other: &Self) -> bool { self.0 == other.0 }
}

/// An array index as a property key: "0" or digits without a leading zero, at most 2^32 - 2.
fn index_of(key: &str) -> Option<u32> {
	if key.is_empty() || key.len() > 10 || !key.bytes().all(|b| b.is_ascii_digit()) || (key.len() > 1 && key.starts_with('0')) {
		return None;
	}
	let n: u64 = key.parse().ok()?;
	if n <= 4_294_967_294 { Some(n as u32) } else { None }
}

const OBJECT_INDEX_THRESHOLD: usize = 12;

impl Object {
	pub fn new() -> Self { Self::default() }
	pub fn len(&self) -> usize { self.0.len() }
	pub fn is_empty(&self) -> bool { self.0.is_empty() }
	pub fn get(&self, key: &str) -> Option<&Json> { self.position(key).map(|i| &self.0[i].1) }
	pub fn get_mut(&mut self, key: &str) -> Option<&mut Json> { self.position(key).map(|i| &mut self.0[i].1) }
	pub fn contains_key(&self, key: &str) -> bool { self.get(key).is_some() }
	pub fn iter(&self) -> impl Iterator<Item = (&str, &Json)> { self.0.iter().map(|(k, v)| (k.as_str(), v)) }
	pub fn keys(&self) -> impl Iterator<Item = &str> { self.0.iter().map(|(k, _)| k.as_str()) }
	/// Sets a property as JavaScript assignment does: an existing key keeps its place, a new index key goes among the
	/// index keys by value, any other new key goes last.
	pub fn insert(&mut self, key: impl Into<String>, value: Json) {
		let key = key.into();
		if let Some(slot) = self.get_mut(&key) {
			*slot = value;
			return;
		}
		let at = index_of(&key).map_or(self.0.len(), |n| self.0.partition_point(|(k, _)| index_of(k).is_some_and(|m| m < n)));
		if at == self.0.len() {
			if let Some(index) = &mut self.1 { index.insert(key.clone(), at); }
			self.0.push((key, value));
			if self.1.is_none() && self.0.len() >= OBJECT_INDEX_THRESHOLD { self.reindex(); }
		} else {
			// the keys after `at` move one place on; the index is shifted, not built again with copies of every key
			if let Some(index) = &mut self.1 {
				index.values_mut().filter(|i| **i >= at).for_each(|i| *i += 1);
				index.insert(key.clone(), at);
			}
			self.0.insert(at, (key, value));
			if self.1.is_none() && self.0.len() >= OBJECT_INDEX_THRESHOLD { self.reindex(); }
		}
	}
	/// An object from its properties in the order they were written, as `JSON.parse` builds it: a repeated key keeps its
	/// first place and its last value, index keys come first by value, the others in order. In O(n log n): inserting one
	/// by one moves every later property for each index key that comes before them, so an object of many index keys in
	/// falling order took quadratic time (code audit 2026-11-30, finding 2: about a minute for 256 KiB).
	pub fn from_pairs(pairs: Vec<(String, Json)>) -> Self {
		let mut slots: Vec<(String, Json)> = Vec::with_capacity(pairs.len());
		if pairs.len() < OBJECT_INDEX_THRESHOLD {
			for (k, v) in pairs {
				match slots.iter().position(|(s, _)| *s == k) { Some(i) => slots[i].1 = v, None => slots.push((k, v)) }
			}
		} else {
			let mut first: HashMap<String, usize> = HashMap::with_capacity(pairs.len());
			for (k, v) in pairs {
				match first.get(&k) {
					Some(&i) => slots[i].1 = v,
					None => { first.insert(k.clone(), slots.len()); slots.push((k, v)); }
				}
			}
		}
		let (mut out, other): (Vec<_>, Vec<_>) = slots.into_iter().partition(|(k, _)| index_of(k).is_some());
		out.sort_by_key(|(k, _)| index_of(k));
		out.extend(other);
		let mut o = Object(out, None);
		o.reindex();
		o
	}
	/// The position of a key. Small objects avoid a second allocation; larger ones use a key index.
	pub fn position(&self, key: &str) -> Option<usize> {
		match &self.1 {
			Some(index) => index.get(key).copied(),
			None => self.0.iter().position(|(k, _)| k == key),
		}
	}
	fn reindex(&mut self) {
		self.1 = (self.0.len() >= OBJECT_INDEX_THRESHOLD).then(|| self.0.iter().enumerate().map(|(i, (k, _))| (k.clone(), i)).collect());
	}
	pub fn remove(&mut self, key: &str) -> Option<Json> {
		let at = self.position(key)?;
		let value = self.0.remove(at).1;
		if self.0.len() < OBJECT_INDEX_THRESHOLD {
			self.1 = None;
		} else if let Some(index) = &mut self.1 {
			index.remove(key);
			index.values_mut().filter(|i| **i > at).for_each(|i| *i -= 1); // no key is copied
		}
		Some(value)
	}
}

impl<K: Into<String>> FromIterator<(K, Json)> for Object {
	fn from_iter<I: IntoIterator<Item = (K, Json)>>(iter: I) -> Self {
		let mut o = Object::new();
		for (k, v) in iter { o.insert(k, v); }
		o
	}
}

impl From<&str> for Json { fn from(s: &str) -> Self { Json::String(s.to_owned()) } }
impl From<String> for Json { fn from(s: String) -> Self { Json::String(s) } }
impl From<f64> for Json { fn from(n: f64) -> Self { Json::Number(n) } }
impl From<i64> for Json { fn from(n: i64) -> Self { Json::Number(n as f64) } }
impl From<bool> for Json { fn from(b: bool) -> Self { Json::Bool(b) } }
impl From<Object> for Json { fn from(o: Object) -> Self { Json::Object(o) } }
impl From<Vec<Json>> for Json { fn from(a: Vec<Json>) -> Self { Json::Array(a) } }

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum ParseError {
	/// Not JSON at this byte offset.
	Syntax(usize),
	/// A `\uD800`–`\uDFFF` escape without its partner: valid for `JSON.parse`, not representable here.
	UnpairedSurrogate(usize),
	/// Nested deeper than [`MAX_DEPTH`].
	TooDeep,
}
impl std::fmt::Display for ParseError {
	fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
		match self {
			ParseError::Syntax(at) => write!(f, "not JSON at byte {at}"),
			ParseError::UnpairedSurrogate(at) => write!(f, "unpaired surrogate at byte {at}"),
			ParseError::TooDeep => write!(f, "JSON nested deeper than {MAX_DEPTH} levels"),
		}
	}
}
impl std::error::Error for ParseError {}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct NonFinite;
impl std::fmt::Display for NonFinite {
	fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result { f.write_str("canonical JSON: non-finite number") }
}
impl std::error::Error for NonFinite {}

/// Deeper input is refused instead of overflowing the stack (V8's own limit lies far above what phi-spaces sends).
pub const MAX_DEPTH: usize = 512;

/// `JSON.parse`: whitespace is space, tab, LF and CR; numbers become the nearest double.
pub fn parse(text: &str) -> Result<Json, ParseError> {
	Parser { s: text.as_bytes(), at: 0, repair: false }.document()
}

/// `parse`, with an unpaired surrogate replaced by U+FFFD (`wellFormed` in src/service.ts).
pub fn parse_repairing(text: &str) -> Result<Json, ParseError> { Parser { s: text.as_bytes(), at: 0, repair: true }.document() }

struct Parser<'a> { s: &'a [u8], at: usize, repair: bool }

impl Parser<'_> {
	fn document(mut self) -> Result<Json, ParseError> {
		self.ws();
		let v = self.value(0)?;
		self.ws();
		if self.at != self.s.len() { return Err(ParseError::Syntax(self.at)); }
		Ok(v)
	}
	fn ws(&mut self) { while let Some(b' ' | b'\t' | b'\n' | b'\r') = self.s.get(self.at) { self.at += 1; } }
	fn peek(&self) -> Option<u8> { self.s.get(self.at).copied() }
	fn eat(&mut self, b: u8) -> Result<(), ParseError> {
		if self.peek() == Some(b) { self.at += 1; Ok(()) } else { Err(ParseError::Syntax(self.at)) }
	}
	fn word(&mut self, w: &str, v: Json) -> Result<Json, ParseError> {
		if self.s[self.at..].starts_with(w.as_bytes()) { self.at += w.len(); Ok(v) } else { Err(ParseError::Syntax(self.at)) }
	}
	fn value(&mut self, depth: usize) -> Result<Json, ParseError> {
		if depth > MAX_DEPTH { return Err(ParseError::TooDeep); }
		match self.peek() {
			Some(b'n') => self.word("null", Json::Null),
			Some(b't') => self.word("true", Json::Bool(true)),
			Some(b'f') => self.word("false", Json::Bool(false)),
			Some(b'"') => Ok(Json::String(self.string()?)),
			Some(b'[') => {
				self.at += 1;
				let mut items = Vec::new();
				self.ws();
				if self.peek() == Some(b']') { self.at += 1; return Ok(Json::Array(items)); }
				loop {
					self.ws();
					items.push(self.value(depth + 1)?);
					self.ws();
					match self.peek() {
						Some(b',') => self.at += 1,
						Some(b']') => { self.at += 1; return Ok(Json::Array(items)); }
						_ => return Err(ParseError::Syntax(self.at)),
					}
				}
			}
			Some(b'{') => {
				self.at += 1;
				let mut o: Vec<(String, Json)> = Vec::new();
				self.ws();
				if self.peek() == Some(b'}') { self.at += 1; return Ok(Json::Object(Object::new())); }
				loop {
					self.ws();
					if self.peek() != Some(b'"') { return Err(ParseError::Syntax(self.at)); }
					let k = self.string()?;
					self.ws();
					self.eat(b':')?;
					self.ws();
					let v = self.value(depth + 1)?;
					o.push((k, v));
					self.ws();
					match self.peek() {
						Some(b',') => self.at += 1,
						Some(b'}') => { self.at += 1; return Ok(Json::Object(Object::from_pairs(o))); }
						_ => return Err(ParseError::Syntax(self.at)),
					}
				}
			}
			Some(b'-' | b'0'..=b'9') => self.number(),
			_ => Err(ParseError::Syntax(self.at)),
		}
	}
	fn digits(&mut self) -> usize { let from = self.at; while matches!(self.peek(), Some(b'0'..=b'9')) { self.at += 1; } self.at - from }
	fn number(&mut self) -> Result<Json, ParseError> {
		let from = self.at;
		if self.peek() == Some(b'-') { self.at += 1; }
		match self.peek() {
			Some(b'0') => self.at += 1,
			Some(b'1'..=b'9') => { self.digits(); }
			_ => return Err(ParseError::Syntax(self.at)),
		}
		if self.peek() == Some(b'.') { self.at += 1; if self.digits() == 0 { return Err(ParseError::Syntax(self.at)); } }
		if let Some(b'e' | b'E') = self.peek() {
			self.at += 1;
			if let Some(b'+' | b'-') = self.peek() { self.at += 1; }
			if self.digits() == 0 { return Err(ParseError::Syntax(self.at)); }
		}
		// the grammar above is a subset of what f64's parser takes, and it rounds to nearest as JSON.parse does
		let text = std::str::from_utf8(&self.s[from..self.at]).map_err(|_| ParseError::Syntax(from))?;
		text.parse::<f64>().map(Json::Number).map_err(|_| ParseError::Syntax(from))
	}
	fn hex4(&mut self) -> Result<u32, ParseError> {
		let h = self.s.get(self.at..self.at + 4).ok_or(ParseError::Syntax(self.at))?;
		let h = std::str::from_utf8(h).map_err(|_| ParseError::Syntax(self.at))?;
		if !h.bytes().all(|b| b.is_ascii_hexdigit()) { return Err(ParseError::Syntax(self.at)); }
		self.at += 4;
		Ok(u32::from_str_radix(h, 16).unwrap())
	}
	fn string(&mut self) -> Result<String, ParseError> {
		self.eat(b'"')?;
		let mut out = String::new();
		loop {
			let start = self.at;
			while let Some(b) = self.peek() { if b == b'"' || b == b'\\' || b < 0x20 { break; } self.at += 1; }
			out.push_str(std::str::from_utf8(&self.s[start..self.at]).map_err(|_| ParseError::Syntax(start))?);
			match self.peek() {
				Some(b'"') => { self.at += 1; return Ok(out); }
				Some(b'\\') => {
					let esc = self.at;
					self.at += 1;
					let c = self.peek().ok_or(ParseError::Syntax(self.at))?;
					self.at += 1;
					match c {
						b'"' => out.push('"'), b'\\' => out.push('\\'), b'/' => out.push('/'),
						b'b' => out.push('\u{8}'), b'f' => out.push('\u{c}'), b'n' => out.push('\n'), b'r' => out.push('\r'), b't' => out.push('\t'),
						b'u' => {
							let u = self.hex4()?;
							let ch = match u {
								0xD800..=0xDBFF => {
									let after = self.at;
									let lo = if self.s.get(after..after + 2) == Some(b"\\u") {
										self.at += 2;
										self.hex4()?
									} else {
										0
									};
									if (0xDC00..=0xDFFF).contains(&lo) {
										0x10000 + ((u - 0xD800) << 10) + (lo - 0xDC00)
									} else if self.repair {
										self.at = after; // what follows is looked at on its own
										0xFFFD
									} else {
										return Err(ParseError::UnpairedSurrogate(esc));
									}
								}
								0xDC00..=0xDFFF if self.repair => 0xFFFD,
								0xDC00..=0xDFFF => return Err(ParseError::UnpairedSurrogate(esc)),
								_ => u,
							};
							out.push(char::from_u32(ch).ok_or(ParseError::Syntax(esc))?);
						}
						_ => return Err(ParseError::Syntax(esc)),
					}
				}
				_ => return Err(ParseError::Syntax(self.at)), // an unescaped control character, or the end
			}
		}
	}
}

/// `String(n)` for a finite double: the ECMAScript Number::toString form (`-0` is `"0"`).
pub fn number_text(n: f64) -> String { number_str(n, &mut ryu_js::Buffer::new()).to_owned() }
/// `number_text` into a buffer on the stack.
fn number_str(n: f64, b: &mut ryu_js::Buffer) -> &str { if n == 0.0 { "0" } else { b.format_finite(n) } }

/// The UTF-8 bytes `quote` writes for `s`.
fn quoted_len(s: &str) -> usize {
	2 + s.bytes().map(|b| match b {
		b'"' | b'\\' | 0x08 | 0x0c | b'\n' | b'\r' | b'\t' => 2,
		b if b < 0x20 => 6,
		_ => 1, // every byte of a character above U+007F is one byte of its UTF-8 form, which is written as it is
	}).sum::<usize>()
}

/// A string as `JSON.stringify` writes it.
fn quote(s: &str, out: &mut String) {
	out.push('"');
	for c in s.chars() {
		match c {
			'"' => out.push_str("\\\""),
			'\\' => out.push_str("\\\\"),
			'\u{8}' => out.push_str("\\b"),
			'\u{c}' => out.push_str("\\f"),
			'\n' => out.push_str("\\n"),
			'\r' => out.push_str("\\r"),
			'\t' => out.push_str("\\t"),
			c if (c as u32) < 0x20 => { let _ = write!(out, "\\u{:04x}", c as u32); }
			c => out.push(c),
		}
	}
	out.push('"');
}

/// JavaScript's string order: by UTF-16 code units. Byte order is the same unless a string has a character above the
/// basic plane (a surrogate pair sorts below U+E000..U+FFFF in UTF-16, above them in UTF-8), so the common case is a
/// byte comparison.
pub fn utf16_cmp(a: &str, b: &str) -> std::cmp::Ordering {
	if a.bytes().all(|x| x < 0xF0) && b.bytes().all(|x| x < 0xF0) { a.as_bytes().cmp(b.as_bytes()) } else { a.encode_utf16().cmp(b.encode_utf16()) }
}
/// `Number.isSafeInteger`.
pub fn safe_integer(n: f64) -> bool { n.trunc() == n && n.abs() <= FOREVER }
/// The number of `v` when it is one and `Number.isSafeInteger` holds.
pub fn safe_integer_of(v: Option<&Json>) -> Option<f64> { v.and_then(Json::as_f64).filter(|n| safe_integer(*n)) }
/// `Number.isSafeInteger(n) && n >= 0`.
pub fn non_negative_safe(n: f64) -> bool { safe_integer(n) && n >= 0.0 }
/// The hex SHA-256 form: 64 lowercase hex digits.
pub fn is_sha256_hex(h: &str) -> bool { h.len() == 64 && h.bytes().all(|b| matches!(b, b'a'..=b'f' | b'0'..=b'9')) }

/// A string field.
pub fn text<'a>(v: &'a Json, k: &str) -> Option<&'a str> { v.get(k).and_then(Json::as_str) }
/// A number field.
pub fn num_of(v: &Json, k: &str) -> Option<f64> { v.get(k).and_then(Json::as_f64) }
/// A value that is a safe integer.
pub fn safe_of(v: Option<&Json>) -> Option<f64> { v.and_then(Json::as_f64).filter(|n| safe_integer(*n)) }
/// A list of strings as JSON.
pub fn strings(list: &[String]) -> Json { Json::Array(list.iter().map(|s| Json::String(s.clone())).collect()) }
/// A number field, NaN when it is missing or no number (`Number(v[k])` of a field the shape check let through).
pub fn num_or_nan(v: &Json, k: &str) -> f64 { v.get(k).and_then(Json::as_f64).unwrap_or(f64::NAN) }
/// A string field, `""` when it is missing or no string.
pub fn text_or_empty<'a>(v: &'a Json, k: &str) -> &'a str { v.get(k).and_then(Json::as_str).unwrap_or("") }
/// The strings of an array, the others left out; none when it is no array.
pub fn names(v: Option<&Json>) -> Vec<String> { v.and_then(Json::as_array).map_or(vec![], |a| a.iter().filter_map(Json::as_str).map(str::to_owned).collect()) }
/// `v[k] = x` on an object; anything else stays as it is.
pub fn set(v: &mut Json, k: &str, x: impl Into<Json>) {
	if let Json::Object(o) = v {
		o.insert(k, x.into());
	}
}
/// `{ ...rec, ...changes }`: a copy of an object with fields replaced (no object: just the changes).
pub fn with(rec: &Json, changes: &[(&str, Json)]) -> Json {
	let mut o = rec.as_object().cloned().unwrap_or_default();
	for (k, v) in changes {
		o.insert(*k, v.clone());
	}
	Json::Object(o)
}
/// `t.slice(0, n)` of a JavaScript string: the first `n` UTF-16 units (a pair cut in half becomes U+FFFD).
pub fn js_slice(t: &str, n: usize) -> String { String::from_utf16_lossy(&t.encode_utf16().take(n).collect::<Vec<_>>()) }
/// An id as a TypeScript module's regex takes it: `^[A-Za-z0-9][A-Za-z0-9._-]{0,max-1}$`, with `:` among the later
/// characters when `colon`, and when `reserved` not one of the names of `Object.prototype` that a record keyed by it
/// would trip over. The modules differ in these on purpose, so each names its rule (`ID_128` and the others).
#[derive(Clone, Copy, Debug)]
pub struct IdRule {
	pub max: usize,
	pub colon: bool,
	pub reserved: bool,
}
impl IdRule {
	pub fn accepts(&self, id: &str) -> bool {
		let b = id.as_bytes();
		!b.is_empty() && b.len() <= self.max && b[0].is_ascii_alphanumeric() && b[1..].iter().all(|&c| c.is_ascii_alphanumeric() || matches!(c, b'.' | b'_' | b'-') || (self.colon && c == b':')) && !(self.reserved && ["constructor", "prototype", "__proto__"].contains(&id))
	}
}
/// RunGates, principal deletion, agent ids of grants, the reasons of the sync journal.
pub const ID_128: IdRule = IdRule { max: 128, colon: true, reserved: false };
/// The keys of the federated journals (federated_space, membership_control).
pub const ID_128_KEY: IdRule = IdRule { max: 128, colon: true, reserved: true };
/// Workers, Space lifecycle commands, run controller.
pub const ID_96: IdRule = IdRule { max: 96, colon: true, reserved: false };
/// Profile transitions.
pub const SLUG_64_KEY: IdRule = IdRule { max: 64, colon: false, reserved: true };
/// Entry replication: replica and change ids.
pub const SLUG_128: IdRule = IdRule { max: 128, colon: false, reserved: false };
/// JavaScript truthiness of a value; a missing one is `undefined`.
pub fn truthy(v: Option<&Json>) -> bool {
	match v {
		None | Some(Json::Null) | Some(Json::Bool(false)) => false,
		Some(Json::Number(x)) => *x != 0.0 && !x.is_nan(),
		Some(Json::String(s)) => !s.is_empty(),
		Some(_) => true,
	}
}
/// `Date.now()`: the wall clock in whole milliseconds.
pub fn wall_ms() -> f64 { std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0.0, |d| d.as_millis() as f64) }

impl Json {
	/// A copy with JSON.stringify's numeric semantics, without encoding and parsing the text.
	pub fn json_copy(&self) -> Json {
		match self {
			Json::Number(n) if !n.is_finite() => Json::Null,
			Json::Array(a) => Json::Array(a.iter().map(Json::json_copy).collect()),
			Json::Object(o) => Json::Object(o.iter().map(|(k, v)| (k, v.json_copy())).collect()),
			other => other.clone(),
		}
	}
	/// A key made of this value: `canonical`, and for a value without a canonical form (non-finite numbers, which validated
	/// input does not hold) its JSON text, so that no caller has to end the process for it.
	pub fn key_text(&self) -> String { self.canonical().unwrap_or_else(|_| self.to_json_text()) }
	/// `JSON.stringify(v)`.
	pub fn to_json_text(&self) -> String { let mut out = String::new(); self.write_text(&mut out); out }
	fn write_text(&self, out: &mut String) {
		match self {
			Json::Null => out.push_str("null"),
			Json::Bool(b) => out.push_str(if *b { "true" } else { "false" }),
			Json::Number(n) => if n.is_finite() { out.push_str(number_str(*n, &mut ryu_js::Buffer::new())) } else { out.push_str("null") },
			Json::String(s) => quote(s, out),
			Json::Array(a) => {
				out.push('[');
				for (i, v) in a.iter().enumerate() { if i > 0 { out.push(','); } v.write_text(out); }
				out.push(']');
			}
			Json::Object(o) => {
				out.push('{');
				for (i, (k, v)) in o.0.iter().enumerate() { if i > 0 { out.push(','); } quote(k, out); out.push(':'); v.write_text(out); }
				out.push('}');
			}
		}
	}
	/// `canonicalJson(v)` (RFC 8785).
	pub fn canonical(&self) -> Result<String, NonFinite> { let mut out = String::new(); self.write_canonical(&mut out)?; Ok(out) }
	fn write_canonical(&self, out: &mut String) -> Result<(), NonFinite> {
		match self {
			Json::Number(n) if !n.is_finite() => return Err(NonFinite),
			Json::Array(a) => {
				out.push('[');
				for (i, v) in a.iter().enumerate() { if i > 0 { out.push(','); } v.write_canonical(out)?; }
				out.push(']');
			}
			Json::Object(o) => {
				let mut props: Vec<&(String, Json)> = o.0.iter().collect();
				props.sort_by(|a, b| utf16_cmp(&a.0, &b.0));
				out.push('{');
				for (i, (k, v)) in props.into_iter().enumerate() { if i > 0 { out.push(','); } quote(k, out); out.push(':'); v.write_canonical(out)?; }
				out.push('}');
			}
			other => other.write_text(out),
		}
		Ok(())
	}
	/// `jsonBytes(v)` (src/json.ts): the UTF-8 bytes of `JSON.stringify(v)`, counted without writing the text.
	pub fn json_bytes(&self) -> usize {
		let n = self.text_len();
		debug_assert_eq!(n, self.to_json_text().len(), "json_bytes of {}", self.to_json_text());
		n
	}
	fn text_len(&self) -> usize {
		match self {
			Json::Null => 4,
			Json::Bool(b) => if *b { 4 } else { 5 },
			Json::Number(n) => if n.is_finite() { number_str(*n, &mut ryu_js::Buffer::new()).len() } else { 4 },
			Json::String(s) => quoted_len(s),
			Json::Array(a) => 2 + a.len().saturating_sub(1) + a.iter().map(Json::text_len).sum::<usize>(),
			Json::Object(o) => 2 + o.0.len().saturating_sub(1) + o.0.iter().map(|(k, v)| quoted_len(k) + 1 + v.text_len()).sum::<usize>(),
		}
	}

	pub fn as_str(&self) -> Option<&str> { if let Json::String(s) = self { Some(s) } else { None } }
	pub fn as_f64(&self) -> Option<f64> { if let Json::Number(n) = self { Some(*n) } else { None } }
	pub fn as_bool(&self) -> Option<bool> { if let Json::Bool(b) = self { Some(*b) } else { None } }
	pub fn as_array(&self) -> Option<&Vec<Json>> { if let Json::Array(a) = self { Some(a) } else { None } }
	pub fn as_object(&self) -> Option<&Object> { if let Json::Object(o) = self { Some(o) } else { None } }
	pub fn as_object_mut(&mut self) -> Option<&mut Object> { if let Json::Object(o) = self { Some(o) } else { None } }
	pub fn as_array_mut(&mut self) -> Option<&mut Vec<Json>> { if let Json::Array(a) = self { Some(a) } else { None } }
	pub fn is_null(&self) -> bool { matches!(self, Json::Null) }
	/// `v[key]` of an object (None for anything else or a missing key).
	pub fn get(&self, key: &str) -> Option<&Json> { self.as_object()?.get(key) }
}

/// The canonical text of a value as a comparison key; a non-finite number has none and equals nothing.
pub fn canonical_key(v: &Json) -> Option<String> { v.canonical().ok() }
/// Lowercase hex of bytes.
pub fn hex(bytes: &[u8]) -> String { let mut s = String::with_capacity(bytes.len() * 2); for b in bytes { let _ = write!(s, "{b:02x}"); } s }

/// `digestJson(v)` (src/canonical.ts): the hex SHA-256 of the canonical form.
pub fn digest_json(v: &Json) -> Result<String, NonFinite> { Ok(hex(&Sha256::digest(v.canonical()?.as_bytes()))) }

/// Builds a [`Json::Object`] from `key => value` pairs in the order given (JavaScript's ordering rule applies).
#[macro_export]
macro_rules! obj {
	($($k:expr => $v:expr),* $(,)?) => {{ let mut o = $crate::Object::new(); $(o.insert($k, $crate::Json::from($v));)* $crate::Json::Object(o) }};
}

#[cfg(test)]
mod tests {
	#[test]
	fn json_bytes_counts_what_the_text_holds() {
		let tricky = "\"\\\u{8}\u{c}\n\r\t\u{1}\u{1f}\u{7f}é€\u{2028}\u{2029}😀";
		let values = [
			Json::Null, Json::Bool(true), Json::Bool(false), Json::Number(0.0), Json::Number(-0.0), Json::Number(1e21), Json::Number(-1.5e-7), Json::Number(f64::NAN), Json::Number(f64::INFINITY), Json::Number(123_456_789.0),
			Json::String(String::new()), Json::String(tricky.into()), Json::Array(vec![]), Json::Array(vec![Json::Null, Json::String(tricky.into()), Json::Array(vec![])]),
			parse(r#"{"a":1,"":{},"0":[true,null],"k\u0000":"\ud83d\ude00","x":{"y":-0.000001}}"#).unwrap(), Json::Object(Object::new()),
		];
		for v in values {
			assert_eq!(v.text_len(), v.to_json_text().len(), "{}", v.to_json_text());
		}
	}

	use super::*;
	#[test]
	fn index_keys_go_first_and_repeated_keys_keep_their_place() {
		let v = parse(r#"{"b":1,"2":2,"1":3,"a":4,"01":5,"4294967295":6,"4294967294":7,"-1":8,"0":9}"#).unwrap();
		assert_eq!(v.to_json_text(), r#"{"0":9,"1":3,"2":2,"4294967294":7,"b":1,"a":4,"01":5,"4294967295":6,"-1":8}"#);
		assert_eq!(parse(r#"{"a":1,"b":2,"a":3}"#).unwrap().to_json_text(), r#"{"a":3,"b":2}"#);
	}
	#[test]
	fn refuses_what_json_parse_refuses() {
		for bad in ["", "01", "1.", ".5", "+1", "[1,]", "{\"a\":1,}", "'a'", "\"\t\"", "nul", "1 2", "{1:2}", "\"\\x\""] {
			assert!(parse(bad).is_err(), "{bad:?} was accepted");
		}
		assert_eq!(parse("\"\\udc00\""), Err(ParseError::UnpairedSurrogate(1)));
	}
	#[test]
	fn forever_round_trips() {
		assert_eq!(number_text(FOREVER), "9007199254740991");
		assert_eq!(parse("9007199254740991").unwrap(), Json::Number(FOREVER));
	}
}

#[cfg(test)]
mod object_order {
	use super::*;

	/// The order and values `JSON.parse` gives, by inserting one by one (the reference) and by `from_pairs`.
	fn both(pairs: &[(&str, f64)]) -> (Object, Object) {
		let mut one = Object::new();
		for (k, v) in pairs { one.insert(*k, Json::Number(*v)); }
		(one, Object::from_pairs(pairs.iter().map(|(k, v)| (k.to_string(), Json::Number(*v))).collect()))
	}

	#[test]
	fn from_pairs_is_insertion_in_order() {
		let mut seed = 7u64;
		let keys = ["0", "1", "2", "10", "9", "a", "b", "01", "4294967294", "4294967295", "-1", "", "x"];
		for len in 0..40 {
			for _ in 0..50 {
				let pairs: Vec<(&str, f64)> = (0..len).map(|i| { seed = seed.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407); (keys[(seed >> 33) as usize % keys.len()], i as f64) }).collect();
				let (one, all) = both(&pairs);
				assert_eq!(one.iter().collect::<Vec<_>>(), all.iter().collect::<Vec<_>>(), "{pairs:?}");
				for (k, _) in &pairs { assert_eq!(one.get(k), all.get(k)); }
			}
		}
	}

	#[test]
	fn many_index_keys_in_falling_order_parse_quickly() {
		let n = 40_000;
		let text = format!("{{{}}}", (0..n).rev().map(|i| format!("\"{i}\":0")).collect::<Vec<_>>().join(","));
		let t0 = std::time::Instant::now();
		let v = parse(&text).unwrap();
		assert!(t0.elapsed().as_millis() < 2_000, "{:?}", t0.elapsed());
		let Json::Object(o) = v else { panic!() };
		assert_eq!(o.keys().take(3).collect::<Vec<_>>(), ["0", "1", "2"]);
		assert_eq!(o.len(), n);
		// and inserting them one by one is no longer quadratic in the index either
		let mut one = Object::new();
		let t0 = std::time::Instant::now();
		for i in (0..5_000).rev() { one.insert(i.to_string(), Json::Null); }
		assert!(t0.elapsed().as_millis() < 2_000, "{:?}", t0.elapsed());
		assert_eq!(one.position("0"), Some(0));
		assert_eq!(one.position("4999"), Some(4999));
	}
}
