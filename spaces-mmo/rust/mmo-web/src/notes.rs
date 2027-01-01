//! A player's own notes in the nature book (`server/notes.ts`): one entry a page written on, in the accounts space.
use mmo_engine::j;
use mmo_engine::js;
use mmo_engine::source::time_now;
use mmo_engine::space::{fields, tmpl, Error, Space, FOREVER};
use phi_json::{obj, Json, Object};

use crate::WebResult;

/// Free pages and characters a note holds (`shared/notes.ts`).
const OWN_PAGES: u32 = 4;
const NOTE_CHARS: usize = 600;

/// `notesOf`: every note of an account, by its page.
pub async fn notes_of(store: &Space, account_id: &str) -> WebResult<Json> {
	let mut out = Object::new();
	for e in store.read_all(&tmpl("NatureNote", obj! { "accountId" => account_id }), None).await? { let f = fields(&e); out.insert(j::s(f, "page"), j::at(f, "text").clone()); }
	Ok(Json::Object(out))
}

/// `writeNote`: `text` on `page` in place of what stood there, an empty one takes it away; why not, or None.
pub async fn write_note(store: &Space, w: &Json, account_id: &str, page: &Json, text: &Json) -> WebResult<Option<String>> {
	let (Json::String(page), Json::String(text)) = (page, text) else { return Ok(Some("page und text erwartet".into())) };
	let known = match page.strip_prefix("eigene-") {
		Some(n) => n.bytes().all(|b| b.is_ascii_digit()) && n.parse::<u32>().is_ok_and(|n| (1..=OWN_PAGES).contains(&n)),
		None => j::a(j::at(w, "nature"), "pages").iter().any(|p| matches!(j::at(p, "key"), Json::String(k) if k == page)),
	};
	if !known { return Ok(Some("Diese Seite gibt es im Naturbuch nicht".into())); }
	// JavaScript's length, as the page counts
	if text.encode_utf16().count() > NOTE_CHARS { return Ok(Some(format!("Eine Notiz hat höchstens {NOTE_CHARS} Zeichen"))); }
	let key = || obj! { "accountId" => account_id, "page" => page.to_string() };
	for tries in 1u64.. {
		let txn = store.create_transaction(10_000.0).await?;
		let r: Result<(), Error> = async {
			let old = store.take(&tmpl("NatureNote", key()), 0.0, Some(&txn)).await?;
			if !js::trim(text).is_empty() {
				let mut f = key();
				j::set(&mut f, "text", text.to_string());
				j::set(&mut f, "at", time_now());
				let note = tmpl("NatureNote", f);
				// one entry a page: what another window writes at this moment is not to be taken, then the check refuses and it goes again
				if old.is_some() { store.write(&note, Some(&txn), FOREVER).await?; } else { store.write_unique(&note, Some(&txn), FOREVER, &["accountId", "page"]).await?; }
			}
			store.commit(&txn).await?;
			Ok(())
		}.await;
		let Err(e) = r else { break };
		let _ = store.abort(&txn).await;
		if tries >= 5 || !e.to_string().contains("unique entry already exists") { return Err(e.into()); }
		tokio::time::sleep(std::time::Duration::from_millis(40 * tries)).await;
	}
	Ok(None)
}
