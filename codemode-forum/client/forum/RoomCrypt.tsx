"use client";
// Encrypted rooms on the page (docs/forum-verschluesselung-plan-2026-11-29.en.md, phase B): the room password and the
// person's key (made here, client/lib/roomcrypto.ts), the prompt in a closed room, "Raum verschlüsseln" for the owner
// of a room not encrypted yet (its contents are rewritten sealed, phase D), closing a room, and changing the password. The password never leaves this page; the page
// sends the server the room's key it opened from the person's box.
import { useEffect, useState } from "react";
import { api } from "../lib/api.ts";
import { MIN_PASSWORD, newKey, openRoomKey, rewrap, toB64, unlock, type Box, type KeyBackup } from "../lib/roomcrypto.ts";
import type { Lang } from "../lib/theme.ts";
import { Act, Field } from "./controls.tsx";
import type { PageText } from "./texts.ts";

/** Kept in this page's memory only, never in storage: the person's unlocked private key and the keys of the rooms it
 *  opened, so a room the server closed meanwhile (a restart) opens again without asking. */
let mine: CryptoKey | null = null;
const opened = new Map<string, string>();
/** Rooms the person closed on this page: opened again only when they ask. */
const shut = new Set<string>();

/** Sends a room key this page opened before once more; true when the room is open again. */
export async function reopen(room: string): Promise<boolean> {
	const k = opened.get(room);
	if (!k || shut.has(room)) return false;
	try { await api(`/rooms/${encodeURIComponent(room)}/unlock`, { key: k }); return true; } catch { opened.delete(room); return false; }
}

const myKey = () => api<{ key: KeyBackup | null }>("/me/key").then((r) => r.key);

/** The form that sets the room password: the key pair is made here, its private half sealed with the password. */
function SetPassword({ lang, p, onDone }: { lang: Lang; p: PageText; onDone: (k: KeyBackup) => void }) {
	const [a, setA] = useState(""), [b, setB] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
	const submit = async () => {
		if (a.length < MIN_PASSWORD) return setErr(p.crypt.short);
		if (a !== b) return setErr(p.crypt.mismatch);
		setBusy(true); setErr("");
		try {
			const made = await newKey(a);
			const saved = await api<{ key: KeyBackup }>("/me/key", made.backup);
			mine = made.priv; setA(""); setB(""); onDone(saved.key);
		} catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
	};
	return (
		<form className="fp-form" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
			<h3>{p.crypt.setTitle}</h3>
			<p className="fp-meta">{p.crypt.lost}</p>
			<Field label={p.crypt.newPassword} tip="roompassword" lang={lang} type="password" autoComplete="new-password" value={a} onChange={(e) => setA(e.target.value)} />
			<Field label={p.crypt.again} tip="roompassword" lang={lang} type="password" autoComplete="new-password" value={b} onChange={(e) => setB(e.target.value)} />
			<Act type="submit" kind="primary" label={p.crypt.setIt} tip="roompassword" lang={lang} disabled={busy || !a || !b} />
			{err ? <p className="fp-error" role="alert">{err}</p> : null}
		</form>
	);
}

/** A closed encrypted room: the person opens their box with the room password and sends the room's key. */
export function RoomUnlock({ lang, p, room, userId }: { lang: Lang; p: PageText; room: string; userId: string }) {
	const rid = encodeURIComponent(room);
	const [key, setKey] = useState<KeyBackup | null | undefined>(undefined);
	const [box, setBox] = useState<Box | null | undefined>(undefined);
	const [pw, setPw] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
	const load = () => {
		myKey().then(setKey, (e) => setErr((e as Error).message));
		api<{ box: Box | null }>(`/rooms/${rid}/crypt`).then((r) => setBox(r.box), (e) => setErr((e as Error).message));
	};
	useEffect(load, [rid]); // eslint-disable-line react-hooks/exhaustive-deps
	const open = async (priv: CryptoKey) => {
		const k = toB64(await openRoomKey(priv, box!, room, userId));
		await api(`/rooms/${rid}/unlock`, { key: k });
		mine = priv; opened.set(room, k); shut.delete(room);
	};
	// the private key is open in this page already (another room): no password needed, unless the person closed this
	// room here
	useEffect(() => { if (mine && box && !shut.has(room)) void open(mine).catch(() => {}); }, [box]); // eslint-disable-line react-hooks/exhaustive-deps
	const submit = async () => {
		setBusy(true); setErr("");
		try {
			let priv: CryptoKey;
			if (mine) priv = mine;
			else try { priv = await unlock(key!, pw); } catch { throw new Error(p.crypt.wrong); }
			await open(priv);
			setPw("");
		} catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
	};
	return (
		<section className="fp-pane fp-crypt" aria-label={p.crypt.locked}>
			<h2>🔒 {p.crypt.locked}</h2>
			<p>{p.crypt.lockedText}</p>
			{key === null ? <><p>{p.crypt.noKey}</p><SetPassword lang={lang} p={p} onDone={() => load()} /></>
				: key && box === null ? <p className="fp-meta">{p.crypt.noBox}</p>
				: key && box ? (
					<form className="fp-form" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
						{mine ? null : <Field label={p.crypt.password} tip="roompassword" lang={lang} type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} />}
						<Act type="submit" kind="primary" label={busy ? p.crypt.unlocking : p.crypt.unlock} tip="unlock" lang={lang} disabled={busy || (!mine && !pw)} />
					</form>
				) : null}
			{err ? <p className="fp-error" role="alert">{err}</p> : null}
		</section>
	);
}

/** The owner encrypts a room (its contents rewritten sealed), after setting a room password if they have none. */
export function EncryptRoom({ lang, p, room, onDone }: { lang: Lang; p: PageText; room: string; onDone: () => void }) {
	const [key, setKey] = useState<KeyBackup | null | undefined>(undefined);
	const [err, setErr] = useState(""), [busy, setBusy] = useState(false);
	useEffect(() => { myKey().then(setKey, () => setKey(undefined)); }, []);
	const go = async () => {
		setBusy(true); setErr("");
		try { await api(`/rooms/${encodeURIComponent(room)}/encrypt`, {}); onDone(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
	};
	return (
		<details className="fp-fold">
			<summary>{p.crypt.encryptTitle}</summary>
			<p>{p.crypt.encryptText}</p>
			{key === null ? <SetPassword lang={lang} p={p} onDone={setKey} /> : key ? (
				<>
					<p className="fp-meta">{p.crypt.lost}</p>
					<Act kind="danger" label={p.crypt.encrypt} tip="encrypt" lang={lang} disabled={busy} onClick={() => void go()} />
				</>
			) : null}
			{err ? <p className="fp-error" role="alert">{err}</p> : null}
		</details>
	);
}

/** Closes an encrypted room now (the server forgets its key; this page forgets it too). */
export function CloseRoom({ lang, p, room }: { lang: Lang; p: PageText; room: string }) {
	const [err, setErr] = useState("");
	return (
		<>
			<Act label={p.crypt.close} tip="closeroom" lang={lang} onClick={() => { opened.delete(room); shut.add(room); api(`/rooms/${encodeURIComponent(room)}/lock`, {}).catch((e) => setErr((e as Error).message)); }} />
			{err ? <span className="fp-error" role="alert">{err}</span> : null}
		</>
	);
}

/** In the settings: the same key under a new room password (the boxes of the rooms stay valid). */
export function ChangeRoomPassword({ lang, p }: { lang: Lang; p: PageText }) {
	const [key, setKey] = useState<KeyBackup | null | undefined>(undefined);
	const [old, setOld] = useState(""), [a, setA] = useState(""), [b, setB] = useState("");
	const [msg, setMsg] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
	useEffect(() => { myKey().then(setKey, () => setKey(undefined)); }, []);
	if (key === undefined) return null;
	if (key === null) return <SetPassword lang={lang} p={p} onDone={(k) => { setKey(k); setMsg(p.crypt.made); }} />;
	const submit = async () => {
		setErr(""); setMsg("");
		if (a.length < MIN_PASSWORD) return setErr(p.crypt.short);
		if (a !== b) return setErr(p.crypt.mismatch);
		setBusy(true);
		try {
			let next: KeyBackup;
			try { next = await rewrap(key, old, a); } catch { throw new Error(p.crypt.wrong); }
			setKey((await api<{ key: KeyBackup }>("/me/key", next)).key);
			setOld(""); setA(""); setB(""); setMsg(p.crypt.changed);
		} catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
	};
	return (
		<form className="fp-form" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
			<h3>{p.crypt.change}</h3>
			<Field label={p.crypt.oldPassword} tip="roompassword" lang={lang} type="password" autoComplete="current-password" value={old} onChange={(e) => setOld(e.target.value)} />
			<Field label={p.crypt.newPassword} tip="roompassword" lang={lang} type="password" autoComplete="new-password" value={a} onChange={(e) => setA(e.target.value)} />
			<Field label={p.crypt.again} tip="roompassword" lang={lang} type="password" autoComplete="new-password" value={b} onChange={(e) => setB(e.target.value)} />
			<Act type="submit" label={p.crypt.changeIt} tip="roompassword" lang={lang} disabled={busy || !old || !a || !b} />
			{msg ? <p className="fp-meta" role="status">{msg}</p> : null}
			{err ? <p className="fp-error" role="alert">{err}</p> : null}
		</form>
	);
}
