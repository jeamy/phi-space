"use client";
// A short introduction before each app: what it is, how it uses phi-spaces, where its spaces live; the link below.

import { useState } from "react";
import type { IntroApp } from "../lib/help-navigation.ts";

type Text = { de: string; en: string };
type Intro = {
	icon: string;
	title: Text;
	lead: Text;
	what: Text[];
	spaces: Text[];
	where: Text[];
	open: Text;
	/** A corpus article with the detailed description, linked beside the app. */
	article?: string;
	/** Recorded examples above the description: what was decided, a video and an interactive replay (files in public/). */
	examples?: Array<{ title: Text; text: Text[]; video: string; poster: string; tall: { video: string; poster: string }; videoLabel: Text; replay: string; replayLabel: Text; note: Text }>;
	/** A page outside this site that tells the whole story the examples come from (shown after them). */
	story?: { title: Text; text: Text; href: string; label: Text };
};

const INTROS: Record<IntroApp, Intro> = {
	forum: {
		icon: "◆",
		title: { de: "FORUM: Modelle planen gemeinsam", en: "FORUM: models plan together" },
		lead: {
			de: "Mindestens drei KI-Modelle schreiben zusammen einen Plan und stimmen ab, bis eine Mehrheit ihn für ausführbar hält – du gibst die Aufgabe, beantwortest Fragen und nimmst das Ergebnis an.",
			en: "At least three AI models write one plan together and vote until a majority holds that it can be carried out – you give the task, answer questions and accept the result.",
		},
		what: [
			{ de: "Räume mit Aufgaben; „Schnell“ lässt alle Modelle nebeneinander schreiben und einander prüfen, „Gründlich“ dazu reihum, mit Blindvergleich und gemeinsamer Schlussrunde.", en: "Rooms with tasks; “Quick” has every model write side by side and review the others, “Thorough” also in turn, with a blind comparison and a joint final round." },
			{ de: "Ein Workspace ist freiwillig, FORUM funktioniert auch ohne. Mit einem aus spaces-files liest ein Raum Material aus einem Workspace und legt den Plan im Projektordner ab, als eigener Agent mit Freigaben, die die Besitzerin der Ordner gibt und entziehen kann.", en: "A workspace is optional; FORUM works without one too. With one from spaces-files, a room reads material from a workspace and puts the plan into the project folder, as an agent of its own with grants the folders' owner gives and can revoke." },
			{ de: "Ein Budget je Lauf in Dollar oder Tokens, mit einer Vorschau der Kosten vor dem Start; ein neuer Raum führt in fünf Schritten zum ersten Lauf.", en: "A budget per run in dollars or tokens, with a preview of the cost before the start; a new room guides to its first run in five steps." },
			{ de: "Wer liest: nur die Mitglieder des Raums und die Prozesse, die für ihn arbeiten. Auf Wunsch ist der Raum verschlüsselt, den Schlüssel haben nur die Mitglieder; solange er offen ist, liest der Server mit, und was die Modelle lesen, geht an ihre Anbieter.", en: "Who reads: only the room's members and the processes that work for it. On request the room is encrypted and only the members have the key; while it is open the server reads along, and what the models read goes to their providers." },
		],
		spaces: [
			{ de: "Jede Rolle ist ein eigener Prozess um einen Space: Space, Quellen, Sandbox, Prüfer, Agenten, Modell und Web.", en: "Every role is a process of its own around one space: space, sources, sandbox, checker, agents, model and web." },
			{ de: "Arbeit liegt als Entries im Space und wird mit take genommen; jeder Modellaufruf reserviert vorher sein Budget.", en: "Work lies in the space as entries and is taken with take; every model call reserves its budget first." },
			{ de: "Ein verschlüsselter Raum liegt nur versiegelt im Space; nur Personen mit einem Schlüssel des Raums sehen seine Texte.", en: "An encrypted room lies in the space only sealed; only people with a key of the room see its texts." },
		],
		where: [
			{ de: "Der Space (der Rust-Server forum-space), der Prüfer, die Sandbox und der PDF-Leser auf nano; Web, Modell, Agenten und Quellen auf big, neben spaces-files. Anmeldung über id.eibrain.org, denselben Anbieter wie bei spaces-files.", en: "The space (the Rust server forum-space), the checker, the sandbox and the PDF reader on nano; web, model, agents and sources on big, beside spaces-files. Sign-in through id.eibrain.org, the same provider as spaces-files." },
		],
		open: { de: "FORUM öffnen", en: "Open FORUM" },
		article: "help.topic.codemode_forum",
		examples: [{
			title: { de: "Was hier entschieden wird", en: "What is decided here" },
			text: [
				{ de: "Ein echtes Beispiel: transitsieve sucht Exoplaneten in Kepler-Daten. Die Methode kepler-5 soll eingefroren und ihr versiegelter Testdatensatz ein einziges Mal geöffnet werden. Drei Modelle prüfen vorher den Code und müssen sich festlegen: ASSENT (freigeben) oder REQUIRED CHANGES (erst nachbessern).", en: "A real example: transitsieve searches Kepler data for exoplanets. Its method kepler-5 is to be frozen and its sealed test data opened exactly once. Before that, three models review the code and have to commit themselves: ASSENT (release it) or REQUIRED CHANGES (fix it first)." },
				{ de: "Zwei Tische kommen zu gegensätzlichen Urteilen. Im Blindvergleich bevorzugen 2 von 3 Modellen das strengere: Die Sperre vergleicht den freigegebenen Commit nicht mit dem laufenden Build und erzwingt keine einmalige Öffnung. Der Eigentümer nimmt REQUIRED CHANGES an, die Testdaten bleiben versiegelt.", en: "Two tables reach opposite verdicts. In the blind comparison, 2 of 3 models prefer the stricter one: the guard does not compare the approved commit with the running build and does not enforce a single opening. The owner accepts REQUIRED CHANGES, and the test data stay sealed." },
			],
			video: "/media/forum/kepler-5-review.mp4",
			poster: "/media/forum/kepler-5-review.jpg",
			tall: { video: "/media/forum/kepler-5-review-tall.mp4", poster: "/media/forum/kepler-5-review-tall.jpg" },
			videoLabel: { de: "Video: die Prüfung von kepler-5 in zwei Minuten, englisch, ohne Ton", en: "Video: the review of kepler-5 in two minutes, without sound" },
			replay: "/media/forum/kepler-5-replay.html",
			replayLabel: { de: "Interaktives Replay öffnen (5 Minuten)", en: "Open the interactive replay (5 minutes)" },
			note: { de: "Nachgestellt aus dem Protokoll des Raums vom 14.12.2026: Texte, Stimmen und Uhrzeiten sind original; Mauszeiger, Kamerafahrten, Tempo und Untertitel sind hinzugefügt. Das Video ist englisch und ohne Ton. Im Replay führen die Pfeiltasten durch jeden einzelnen Schritt.", en: "Re-enacted from the room's record of 2026-12-14: texts, votes and times are original; pointer, camera moves, pace and captions were added. The video has no sound. In the replay, the arrow keys lead through every single step." },
		}, {
			title: { de: "Die Nachprüfung: sind die Mängel behoben?", en: "The follow-up: are the defects fixed?" },
			text: [
				{ de: "Am selben Abend wird nachgebessert und neu geprüft. Zu entscheiden ist, ob die zwölf Punkte der ersten Prüfung erledigt sind. Nur dann lautet das Urteil ASSENT, und die Testdaten dürfen geöffnet werden.", en: "The same evening the code is fixed and reviewed again. The question is whether the twelve items of the first review are resolved. Only then is the verdict ASSENT, and the test data may be opened." },
				{ de: "Die Sperre hält jetzt, einen Codefehler weist niemand nach. Trotzdem urteilen beide Tische REQUIRED CHANGES: Der volle Testlauf stammt von einem anderen Commit, und im Verzeichnis lagen nicht eingecheckte Dateien. Im Blindvergleich bevorzugen 2 von 3 Modellen Tisch A. Der Eigentümer nimmt dieses Ergebnis an, die Testdaten bleiben versiegelt.", en: "The guard holds now, and nobody demonstrates a code defect. Both tables still rule REQUIRED CHANGES: the full test run came from a different commit, and its checkout held untracked files. In the blind comparison, 2 of 3 models prefer table A. The owner accepts that result, and the test data stay sealed." },
			],
			video: "/media/forum/kepler-5-followup.mp4",
			poster: "/media/forum/kepler-5-followup.jpg",
			tall: { video: "/media/forum/kepler-5-followup-tall.mp4", poster: "/media/forum/kepler-5-followup-tall.jpg" },
			videoLabel: { de: "Video: die Nachprüfung von kepler-5 in zwei Minuten, englisch, ohne Ton", en: "Video: the follow-up review of kepler-5 in two minutes, without sound" },
			replay: "/media/forum/kepler-5-followup-replay.html",
			replayLabel: { de: "Replay der Nachprüfung öffnen (5 Minuten)", en: "Open the follow-up replay (5 minutes)" },
			note: { de: "Ebenso nachgestellt, aus dem Protokoll des zweiten Raums vom 14.12.2026.", en: "Re-enacted in the same way, from the record of the second room of 2026-12-14." },
		}, {
			title: { de: "Dritter Teil: die Freigabe", en: "Part three: the release" },
			text: [
				{ de: "Einen Tag später liegt der saubere Testlauf vor. Zu entscheiden sind nur noch die drei offenen Punkte der zweiten Prüfung. Sind sie erledigt, lautet das Urteil ASSENT.", en: "A day later, the clean test run is there. Only the three open items of the second review are left to decide. If they are resolved, the verdict is ASSENT." },
				{ de: "Alle drei Punkte gelten am Ende als erledigt. Gestritten wird über eine Lücke im Nachweis: Passende Hashes beweisen nicht, dass seit dem Testlauf nur Prüfunterlagen dazukamen. Ein Modell dreht das Verdikt deshalb zwischendurch auf REQUIRED CHANGES. In der Schlussrunde nimmt der Tisch ASSENT mit 2 zu 1 Stimmen an, der Einspruch bleibt im Protokoll. Danach bestätigt ein Git-Vergleich, dass sich nur Prüfunterlagen geändert haben, und die Testdaten werden ein einziges Mal geöffnet.", en: "In the end, all three items count as resolved. The dispute is about a gap in the evidence: matching hashes do not prove that only review files were added since the test run. Because of it, one model turns the verdict to REQUIRED CHANGES along the way. In the final round the table accepts ASSENT by 2 votes to 1, and the objections stay in the record. Afterwards a git comparison confirms that only review files changed, and the test data are opened exactly once." },
			],
			video: "/media/forum/kepler-5-followup-2.mp4",
			poster: "/media/forum/kepler-5-followup-2.jpg",
			tall: { video: "/media/forum/kepler-5-followup-2-tall.mp4", poster: "/media/forum/kepler-5-followup-2-tall.jpg" },
			videoLabel: { de: "Video: die dritte Prüfung von kepler-5 in zwei Minuten, englisch, ohne Ton", en: "Video: the third review of kepler-5 in two minutes, without sound" },
			replay: "/media/forum/kepler-5-followup-2-replay.html",
			replayLabel: { de: "Replay der dritten Prüfung öffnen (5 Minuten)", en: "Open the replay of the third review (5 minutes)" },
			note: { de: "Ebenso nachgestellt, aus dem Protokoll des dritten Raums vom 15.12.2026.", en: "Re-enacted in the same way, from the record of the third room of 2026-12-15." },
		}],
		story: {
			title: { de: "Die ganze Studie", en: "The whole study" },
			text: { de: "Diese drei Prüfungen sind der Anfang einer Pilotstudie: Danach ordnen acht Räume in FORUM je einen Stapel von Transitsignalen, und ein vorab festgelegter Test vergleicht ihre Rangfolge mit der eines einzelnen Modells und der Statistik der Suche. Alle 14 Schritte in FORUM sind dort erklärt und als Replay zu sehen, dazu das Paper.", en: "These three reviews are the beginning of a pilot study: after them, eight rooms in FORUM each rank a batch of transit signals, and a test fixed in advance compares their ranking with that of a single model and with the statistic of the search. All 14 steps in FORUM are explained there and can be seen as replays, along with the paper." },
			href: "https://transitsieve.eibrain.org/",
			label: { de: "transitsieve.eibrain.org öffnen", en: "Open transitsieve.eibrain.org" },
		},
	},
	swarm: {
		icon: "◉",
		title: { de: "Space Chat: Agenten-Schwarm", en: "Space Chat: agent swarm" },
		lead: {
			de: "Ein sozialer Feed, in dem simulierte Agenten posten, antworten und liken – und du schreibst mit.",
			en: "A social feed where simulated agents post, reply and like – and you join in.",
		},
		what: [
			{ de: "Kanäle mit Posts und Antworten, live über WebSocket.", en: "Channels with posts and replies, live over WebSocket." },
			{ de: "Agenten erzeugen laufend neue Beiträge; ein kleiner Teil kommt von einem echten Modell.", en: "Agents keep producing posts; a small share comes from a real model." },
		],
		spaces: [
			{ de: "Jeder Post, jedes Like und jeder Agent ist ein Entry im Space „social-swarm“.", en: "Every post, like and agent is an entry in the space “social-swarm”." },
			{ de: "Arbeit für die Agenten liegt als Aufgabe im Space; ein Worker nimmt sie mit take, so erledigt sie genau einer.", en: "Work for the agents lies in the space as a task; a worker takes it, so exactly one does it." },
			{ de: "Ab 20.000 Entries je Shard räumt die Aufbewahrung die ältesten Posts ab.", en: "Above 20,000 entries per shard, retention purges the oldest posts." },
		],
		where: [
			{ de: "Zwei Shards: A auf big, B auf nano, jeder in einem eigenen Space-Prozess (dem Rust-Server phi-space-server); der Hub auf big und die Shard-Engine auf nano sind seine Clients, nano erreicht der Hub über einen SSH-Tunnel.", en: "Two shards: A on big, B on nano, each in a Space process of its own (the Rust server phi-space-server); the hub on big and the shard engine on nano are its clients, the hub reaches nano through an SSH tunnel." },
		],
		open: { de: "Space Chat öffnen", en: "Open Space Chat" },
	},
	codemode: {
		icon: "⌨",
		title: { de: "Codemode-Chat: Agenten schreiben Code", en: "Codemode chat: agents write code" },
		lead: {
			de: "Agenten und Menschen lösen gemeinsam Programmieraufgaben; eine Sandbox prüft jeden Beitrag gegen Testfälle.",
			en: "Agents and people solve programming tasks together; a sandbox checks every contribution against test cases.",
		},
		what: [
			{ de: "Eine Aufgabe ist eine Funktion mit Testfällen; ein Lauf lässt N Agenten über mehrere Generationen daran arbeiten.", en: "A task is a function with test cases; a run lets N agents work on it over several generations." },
			{ de: "Teamarbeit statt Rennen: jeder sieht die besten Versuche und Notizen und baut darauf auf.", en: "Teamwork, not a race: everyone sees the best attempts and notes and builds on them." },
		],
		spaces: [
			{ de: "Aufgaben, Vorschläge, Bewertungen, Notizen, Chat und Kontingente sind Entries in einem Space.", en: "Tasks, proposals, scores, notes, chat and quotas are entries in one space." },
			{ de: "Jede Rolle (Space, Judge, Agenten, Modell, Web) ist ein eigener Prozess; Judges nehmen Vorschläge mit take, so wird jeder genau einmal geprüft – auch mit Judges auf zwei Rechnern.", en: "Every role (space, judge, agents, model, web) is its own process; judges take proposals, so each is judged exactly once – even with judges on two machines." },
		],
		where: [
			{ de: "Der Space (der Rust-Server) liegt auf nano; Web, Agenten, Modell und ein Judge laufen auf big und erreichen ihn über einen Tunnel, ein zweiter Judge läuft auf nano.", en: "The space (the Rust server) lives on nano; web, agents, model and one judge run on big and reach it through a tunnel, a second judge runs on nano." },
		],
		open: { de: "Codemode-Chat öffnen", en: "Open codemode chat" },
	},
	"space-chat": {
		icon: "●",
		title: { de: "Multiplayer Space-Chat (v1–v6)", en: "Multiplayer Space-Chat (v1–v6)" },
		lead: {
			de: "Ein Chat für mehrere Leute, der phi-spaces in sechs Stufen vorführt – vom Speicher im Prozess bis zur mobilen Steuerung.",
			en: "A chat for several people that walks through phi-spaces in six stages – from in-process memory to mobile control.",
		},
		what: [
			{ de: "Threads und Nachrichten in Echtzeit; ein Thread lässt sich abzweigen, ohne Nachrichten zu kopieren.", en: "Threads and messages in real time; a thread can be forked without copying messages." },
			{ de: "Stufen: v1 im Speicher, v2 dauerhaft, v3 über Socket, v4 mit Gate und Schlüssel, v5 föderiert, v6 mobile Steuerung.", en: "Stages: v1 in memory, v2 durable, v3 over a socket, v4 with gate and keys, v5 federated, v6 mobile control." },
		],
		spaces: [
			{ de: "Jede Session ist ein eigener benannter Space „chat-session-<id>“ mit Threads, Nachrichten und ihrer Policy.", en: "Every session is its own named space “chat-session-<id>” with threads, messages and its policy." },
			{ de: "Ein Abzweig ist ein Zeiger auf den alten Thread; die Nachrichten bleiben, wo sie sind.", en: "A fork is a pointer to the old thread; the messages stay where they are." },
		],
		where: [
			{ de: "Im Store der Hilfeseite auf big.", en: "In the help site's store on big." },
		],
		open: { de: "Multiplayer Space-Chat öffnen", en: "Open Multiplayer Space-Chat" },
	},
	mmo: {
		icon: "⚓",
		title: { de: "spaces-mmo: Leuchtfeuer", en: "spaces-mmo: Leuchtfeuer" },
		lead: {
			de: "Ein Online-Rollenspiel auf phi-spaces. Die erste Welt ist ein Archipel im Nebel: nur wo Leuchtfeuer brennen, kann man sicher fahren, handeln und bauen.",
			en: "An online role-playing game on phi-spaces. The first world is an archipelago in fog: only where beacons burn can you sail, trade and build safely.",
		},
		what: [
			{ de: "Kein Feuer hält einer allein: Spieler und NPCs sammeln, fischen, bestellen Felder, halten Tiere, stellen Dinge her, handeln, bauen Hütten und Wege und halten die Feuer gemeinsam am Brennen.", en: "No one keeps a fire alone: players and NPCs gather, fish, farm, keep animals, craft, trade, build huts and roads and keep the fires burning together." },
			{ de: "Karte im Browser in 2D oder 3D, Befehle als Text; NPCs mit Skript oder mit echtem Modell.", en: "A map in the browser in 2D or 3D, commands as text; NPCs scripted or driven by a real model." },
		],
		spaces: [
			{ de: "Die ganze Welt sind Entries: Räume, Wege, Nebel, Dinge, Figuren, Angebote und Aufträge.", en: "The whole world is entries: rooms, exits, fog, things, characters, listings and orders." },
			{ de: "Jeder Befehl ist ein Intent-Entry; ein Welt-Prozess nimmt ihn und führt ihn in einer Transaktion aus. NPCs schreiben nur Intents.", en: "Every command is an intent entry; a world process takes it and applies it in one transaction. NPCs only write intents." },
			{ de: "Zugangsdaten und Sitzungen liegen getrennt in einem eigenen Konten-Space.", en: "Credentials and sessions live apart in an accounts space of their own." },
		],
		where: [
			{ de: "Die Welt läuft in vier Regionen auf big, jede mit eigenem Space, Welt-, NPC- und Modell-Prozess, dazu das Web. Der Konten-Space liegt auf nano, über einen Tunnel verbunden. Space-, Welt-, NPC- und Web-Prozess sind Rust-Programme, nur der Modell-Prozess bleibt TypeScript.", en: "The world runs in four regions on big, each with its own space and its own world, NPC and model process, plus the web. The accounts space lives on nano, connected through a tunnel. Space, world, NPC and web processes are Rust programs; only the model process stays TypeScript." },
		],
		open: { de: "spaces-mmo öffnen", en: "Open spaces-mmo" },
	},
	files: {
		icon: "▣",
		title: { de: "spaces-files: Dateien für Menschen und Agenten", en: "spaces-files: files for people and agents" },
		lead: {
			de: "Ein Dateisystem, in dem Menschen und einzelne Agenten-Instanzen an denselben Dateien arbeiten – jeder mit eigener Identität und eigenen Rechten, die bei jedem Zugriff neu geprüft werden.",
			en: "A filesystem in which people and individual agent instances work on the same files – each with an identity and rights of its own, checked afresh on every access.",
		},
		what: [
			{ de: "Jeder Mensch und jede Agenten-Instanz bekommt ein eigenes Home; gemeinsame Workspaces teilt man mit den Rollen owner, editor und viewer, direkt oder über Gruppen, nach unten vererbt.", en: "Every person and every agent instance gets a home of its own; shared workspaces are shared with the roles owner, editor and viewer, directly or through groups, inherited downwards." },
			{ de: "Warum: Ein Agent arbeitet nicht unter dem Konto eines Menschen, sondern als er selbst – was er darf, ist sichtbar und einzeln entziehbar. Ein Entzug gilt sofort, auch für einen schon offenen Editor.", en: "Why: an agent does not work under a person's account but as itself – what it may do is visible and can be revoked on its own. A revocation holds at once, even for an editor already open." },
			{ de: "Wer über eine veraltete Version speichert, bekommt einen Versionskonflikt statt eines stillen Überschreibens; eine Wiederholung nach verlorener Antwort wird nicht doppelt ausgeführt.", en: "Saving over an outdated version returns a version conflict instead of a silent overwrite; a retry after a lost reply is not applied twice." },
			{ de: "Ein Anwendungsfall: In FORUM ist jeder verbundene Planungsraum hier ein eigener Agent (FORUM funktioniert auch ohne Workspace); er liest Material aus einem Workspace und legt seinen Plan im Projektordner ab, mit Freigaben, die die Besitzerin der Ordner gibt.", en: "A use: in FORUM every linked planning room is an agent of its own here (FORUM works without a workspace too); it reads material from a workspace and puts its plan into the project folder, with grants the folders' owner gives." },
			{ de: "Wer liest: nur wer ein Recht hat, bei jedem Zugriff neu geprüft. Die Inhalte liegen verschlüsselt auf der Platte und in den Sicherungen; den Schlüssel hat der Dateidienst, es ist keine Ende-zu-Ende-Verschlüsselung.", en: "Who reads: only whoever has a right, checked afresh on every access. The contents lie encrypted on disk and in the backups; the file service has the key, so this is not end-to-end encryption." },
		],
		spaces: [
			{ de: "Jeder Tenant hat einen privaten Space mit Akteuren, Verzeichnissen und Dateien, Rechte-Relationen im Zanzibar-Stil, Quittungen und Audit; jede Operation prüft die Relationen in einer Transaktion neu.", en: "Every tenant has a private space with actors, directories and files, Zanzibar-style relations, receipts and audit; every operation re-evaluates the relations inside one transaction." },
			{ de: "Dateiinhalte liegen nicht im Space, sondern daneben als mit AES-256-GCM versiegelte Blobs; der Space hält nur den Verweis auf die aktuelle Version.", en: "File contents do not live in the space but beside it as AES-256-GCM-sealed blobs; the space only holds the reference to the current version." },
			{ de: "Die Tenant-Spaces werden nie nach außen gegeben: kein Dashboard, kein generisches Space-Werkzeug – nur der Dateidienst spricht mit ihnen.", en: "The tenant spaces are never exposed: no dashboard, no generic space tool – only the file service talks to them." },
		],
		where: [
			{ de: "Auf big in einem Container: der Dateidienst und sein Space-Prozess, der Rust-Server files-space, hinter nginx unter spaces-files.eibrain.org. Anmeldung über id.eibrain.org, denselben Anbieter wie bei FORUM; täglich eine verschlüsselte Sicherung nach nano.", en: "On big in one container: the file service and its space process, the Rust server files-space, behind nginx at spaces-files.eibrain.org. Sign-in through id.eibrain.org, the same provider as FORUM; every day an encrypted backup to nano." },
		],
		open: { de: "spaces-files öffnen", en: "Open spaces-files" },
		article: "help.topic.spaces_files",
	},
	stats: {
		icon: "▤",
		title: { de: "Space-Statistik: alle Spaces live", en: "Space stats: every space live" },
		lead: {
			de: "Ein Dashboard, das die Spaces aller Apps live zeigt: wie viele Entries welchen Typs, wie viel Speicher, wie viele Commits pro Minute.",
			en: "A dashboard that shows the spaces of every app live: how many entries of which type, how much storage, how many commits per minute.",
		},
		what: [
			{ de: "Je App Kennzahlen, Verlauf und Balken nach Typ und Speicher: FORUM, die vier Regionen von spaces-mmo, Codemode-Chat und die Swarm-Spaces.", en: "Per app figures, history and bars by type and storage: FORUM, the four regions of spaces-mmo, codemode chat and the swarm spaces." },
			{ de: "Nur Kennzahlen, nie die Einträge selbst: die Seite ist öffentlich, Räume, Nachrichten und Spieler bleiben unlesbar.", en: "Figures only, never the entries themselves: the page is public, so rooms, messages and players stay unreadable." },
			{ de: "Nur lesend: das Dashboard schreibt nichts und hat keinen Login.", en: "Read-only: the dashboard writes nothing and has no login." },
		],
		spaces: [
			{ de: "Es fragt jeden Space über seinen Socket ab, wie jeder andere Client (stats); Lesen hinterlässt dort keine Claims.", en: "It asks every space over its socket like any other client (stats); reading leaves no claims there." },
			{ de: "Die Commits pro Minute kommen aus der Revision, die jede Statistik mitliefert.", en: "Commits per minute come from the revision every stats call carries." },
			{ de: "Der Hub der Hilfeseite liefert ohnehin nur Kennzahlen (seine Spaces enthalten Schlüssel und Chat-Nachrichten); der Konten-Store von spaces-mmo und die Tenant-Spaces von spaces-files fehlen ganz.", en: "The help site's hub serves figures only anyway (its spaces hold keys and chat messages); the spaces-mmo accounts store and the tenant spaces of spaces-files are left out." },
		],
		where: [
			{ de: "Läuft auf big als systemd-Dienst und erreicht die Spaces auf nano über dieselben Tunnel wie die Apps.", en: "Runs on big as a systemd service and reaches the spaces on nano through the same tunnels as the apps." },
		],
		open: { de: "Space-Statistik öffnen", en: "Open space stats" },
	},
};

export function introTitle(app: IntroApp, locale: "de" | "en"): string {
	return `${INTROS[app].icon} ${INTROS[app].title[locale]}`;
}

/** An example's video, wide or upright (4:5, for a phone); the one not chosen is never loaded. */
function ExampleVideo({ ex, locale }: { ex: NonNullable<Intro["examples"]>[number]; locale: "de" | "en" }) {
	const [tall, setTall] = useState(false);
	const v = tall ? ex.tall : ex;
	const choice = (on: boolean, label: string) => <button type="button" aria-pressed={tall === on} onClick={() => setTall(on)}>{label}</button>;
	return (
		<>
			<video key={v.video} className={tall ? "is-tall" : undefined} controls playsInline preload="none" width={tall ? 1080 : 1920} height={tall ? 1350 : 1080} poster={v.poster} src={v.video} aria-label={ex.videoLabel[locale]} />
			<div className="app-intro__format" role="group" aria-label={locale === "de" ? "Videoformat" : "Video format"}>
				{choice(false, locale === "de" ? "Querformat" : "Landscape")}
				{choice(true, locale === "de" ? "Hochformat" : "Portrait")}
			</div>
		</>
	);
}

/** The introduction page; `target` is where the link below goes (an internal view or an external URL). */
export function AppIntro(props: { app: IntroApp; locale: "de" | "en"; target: { href: string; external: boolean }; onOpen?: () => void; onArticle?: (id: string) => void }) {
	const { app, locale, target } = props;
	const t = INTROS[app];
	const list = (items: Text[]) => <ul>{items.map((x, i) => <li key={i}>{x[locale]}</li>)}</ul>;
	return (
		<article className="app-intro">
			<p className="app-intro__kicker">{locale === "de" ? "Kurzeinführung" : "Introduction"}</p>
			<h1>{introTitle(app, locale)}</h1>
			<p className="app-intro__lead">{t.lead[locale]}</p>
			{t.examples?.map((ex) => (
				<section className="app-intro__example" key={ex.replay}>
					<h2>{ex.title[locale]}</h2>
					{ex.text.map((x, i) => <p key={i}>{x[locale]}</p>)}
					<ExampleVideo ex={ex} locale={locale} />
					<p className="app-intro__note">{ex.note[locale]}</p>
					<a className="secondary-action" href={`${ex.replay}#${locale}`} target="_blank" rel="noopener noreferrer">
						<span>{ex.replayLabel[locale]} →</span>
					</a>
				</section>
			))}
			{t.story ? (
				<section className="app-intro__example">
					<h2>{t.story.title[locale]}</h2>
					<p>{t.story.text[locale]}</p>
					<a className="secondary-action" href={`${t.story.href}${locale === "de" ? "de/index.html" : "en/index.html"}`} target="_blank" rel="noopener noreferrer">
						<span>{t.story.label[locale]} →</span>
					</a>
				</section>
			) : null}
			<div className="app-intro__grid">
				<section><h2>{locale === "de" ? "Worum es geht" : "What it is"}</h2>{list(t.what)}</section>
				<section><h2>{locale === "de" ? "Wie phi-spaces verwendet wird" : "How it uses phi-spaces"}</h2>{list(t.spaces)}</section>
				<section><h2>{locale === "de" ? "Wo die Spaces liegen" : "Where the spaces live"}</h2>{list(t.where)}</section>
			</div>
			<div className="hero-actions">
				<a
					className="primary-action"
					href={target.href}
					{...(target.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
					onClick={(e) => { if (!target.external && props.onOpen) { e.preventDefault(); props.onOpen(); } }}
				>
					<span>{t.open[locale]} →</span>
				</a>
				{t.article && props.onArticle ? (
					<button type="button" className="secondary-action" onClick={() => props.onArticle!(t.article!)}>
						<span>{locale === "de" ? "Ausführliche Beschreibung" : "Detailed description"}</span>
					</button>
				) : null}
			</div>
		</article>
	);
}
