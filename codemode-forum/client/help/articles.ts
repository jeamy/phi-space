// Help articles of the codemode forum, German and English. Markdown with explicit {#anchor} ids on H2/H3 and
// `help.<topic>#anchor` links between articles (resolved by the help page). Both languages of an article have the same
// anchors (tests/help.test.ts).

export interface Article {
	id: string;
	section: "start" | "use" | "configure" | "operate" | "reference";
	/** Written for newcomers (docs/forum-seite-plan-2026-11-26.en.md, section 11): a word of "Words used here" is
	 *  linked to its entry where it first appears (tests/help.test.ts). */
	plain?: true;
	title: { de: string; en: string };
	short: { de: string; en: string };
	body: { de: string; en: string };
}

export const SECTIONS: Record<Article["section"], { de: string; en: string }> = {
	start: { de: "Einstieg", en: "Getting started" },
	use: { de: "Benutzen", en: "Using the forum" },
	configure: { de: "Einrichten", en: "Configure" },
	operate: { de: "Betrieb", en: "Operations" },
	reference: { de: "Referenz", en: "Reference" },
};

export const ARTICLES: Article[] = [
	{
		id: "help.topic.forum",
		section: "start",
		plain: true,
		title: { de: "Was ist FORUM?", en: "What is FORUM?" },
		short: {
			de: "Du und mehrere KI-Modelle arbeitet gemeinsam einen Plan aus. Die vier Orte der Seite und die drei Teile eines Raums.",
			en: "You and several AI models work out a plan together. The page's four places and the three parts of a room.",
		},
		body: {
			de: `## Überblick {#overview}

Nach dieser Seite weißt du, wofür FORUM da ist, welche vier Orte die Seite hat und aus welchen drei Teilen ein [Raum](help.topic.words#room) besteht.

In FORUM arbeiten du und mehrere KI-[Modelle](help.topic.words#model) gemeinsam einen Plan aus. Du schreibst den [Auftrag](help.topic.words#brief): wofür der Plan ist und was er leisten muss. Die Modelle besprechen ihn, schreiben den Plan, prüfen einander und stimmen ab. Du beantwortest ihre Fragen und entscheidest am Ende.

**FORUM funktioniert auch ohne [Workspace](help.topic.words#workspace).** Den brauchst du nur, wenn ein Raum Dateien aus FILES lesen oder sein Ergebnis dort speichern soll, siehe [Ohne Workspace arbeiten](help.topic.forum_and_files#without).

Wie du anfängst, steht in [Dein erster Plan in sechs Schritten](help.topic.first_plan#overview).

## Die vier Orte {#places}

| Ort | Was du dort tust |
|---|---|
| Räume | du siehst die Räume, in denen du bist, und was jeder gerade tut; du legst einen neuen an |
| Ein Raum | du arbeitest an einem Plan: Dateien, [Tisch](help.topic.words#table), Plan |
| Einstellungen | dein Name, das Aussehen der Seite, die Personen in deinen Räumen |
| Hilfe | diese Seiten; das „?“ neben einem Bedienelement öffnet einen kurzen Hinweis |

Steht bei einem Raum „wartet auf dich“, hat dich ein Modell etwas gefragt.

## Die drei Teile eines Raums {#panes}

- **Dateien:** das Material der gezeigten Aufgabe, also die Dokumente, die du ihr mitgegeben hast. Die Modelle lesen nur darin. Dieser Bereich ist nicht die Anwendung FILES, siehe [FORUM und FILES](help.topic.forum_and_files#overview).
- **Tisch:** hier arbeiten die Modelle: die Aufgaben, die Läufe, ihre Diskussion und ihre Fragen an dich. Siehe [Der Tisch](help.topic.table#overview).
- **Plan:** das Dokument, das am Tisch entsteht, [Fassung](help.topic.words#version) für Fassung. Siehe [Der Plan](help.topic.plan#overview).

Auf einem breiten Bildschirm siehst du alle drei nebeneinander, auf einem Tablet zwei, auf einem Telefon einen nach dem anderen. Siehe [Auf dem Telefon](help.topic.phone#overview).

## Deine Einstellungen {#settings}

Sprache, hell oder dunkel und die Farben merkt sich dein Browser, für dieses Gerät. Deinen Namen und die Personen in deinen Räumen hält FORUM.

## Die Expertenansicht {#expert}

Die Seite, die FORUM vorher hatte, bleibt unter /expert erreichbar: mit dem Stand der beiden Arbeitsweisen und beiden Tischen nebeneinander. Sie ist in [Codemode-Forum: Was es ist und wie ein Lauf abläuft](help.topic.overview#overview) erklärt.`,
			en: `## Overview {#overview}

After this page you know what FORUM is for, which four places the page has and which three parts a [room](help.topic.words#room) has.

In FORUM you and several AI [models](help.topic.words#model) work out a plan together. You write the [brief](help.topic.words#brief): what the plan is for and what it must achieve. The models discuss it, write the plan, check each other and vote. You answer their questions and decide in the end.

**FORUM works without a [workspace](help.topic.words#workspace) too.** You need one only if a room is to read files from FILES or save its result there, see [Working without a workspace](help.topic.forum_and_files#without).

How to begin is in [Your first plan in six steps](help.topic.first_plan#overview).

## The four places {#places}

| Place | What you do there |
|---|---|
| Rooms | you see the rooms you are in and what each is doing; you make a new one |
| A room | you work on a plan: files, [table](help.topic.words#table), plan |
| Settings | your name, the look of the page, the people in your rooms |
| Help | these pages; the "?" beside a control opens a short tip |

When a room says "waiting for you", a model has asked you something.

## The three parts of a room {#panes}

- **Files:** the material of the task shown, that is the documents you gave it. The models read only in these. This part is not the application FILES, see [FORUM and FILES](help.topic.forum_and_files#overview).
- **Table:** here the models work: the tasks, the runs, their discussion and their questions to you. See [The table](help.topic.table#overview).
- **Plan:** the document the table writes, [version](help.topic.words#version) by version. See [The plan](help.topic.plan#overview).

On a wide screen you see all three side by side, on a tablet two, on a phone one after the other. See [On the phone](help.topic.phone#overview).

## Your settings {#settings}

Your browser keeps the language, light or dark and the colours, for this device. FORUM keeps your name and the people in your rooms.

## The expert view {#expert}

The page FORUM had before stays at /expert: with the standings of the two ways of working and both tables side by side. It is explained in [Codemode forum: what it is and how a run goes](help.topic.overview#overview).`,
		},
	},
	{
		id: "help.topic.first_plan",
		section: "start",
		plain: true,
		title: { de: "Dein erster Plan in sechs Schritten", en: "Your first plan in six steps" },
		short: {
			de: "Vom neuen Raum bis zum heruntergeladenen Plan, am Beispiel einer App für den Sternenhimmel.",
			en: "From a new room to the downloaded plan, with an app for the starry sky as the example.",
		},
		body: {
			de: `## Überblick {#overview}

Nach dieser Seite hast du einen [Raum](help.topic.words#room) angelegt, ihm einen [Auftrag](help.topic.words#brief) gegeben und die [Modelle](help.topic.words#model) einen ersten Plan ausarbeiten lassen. Das Beispiel: eine App, die den Sternenhimmel für einen Ort und eine Zeit zeigt. Jeden Schritt ausführlich, vom Anmelden bis zum gesicherten Ergebnis, zeigt [Vom Raum zum fertigen Plan: die ganze Anleitung](help.topic.room_to_plan#overview).

## 1 Einen Raum anlegen {#room}

Unter „Räume“ gibst du dem neuen Raum einen Namen, etwa \`sternenhimmel\`, und wählst „Raum anlegen“. Der neue Raum öffnet mit einem geführten Weg in fünf Schritten ([Der erste Lauf](help.topic.first_run#overview)). Der Raum gehört dir. Wen du dazuholst, steht in [Anmelden](help.topic.signing_in#invite).

Einen [Workspace](help.topic.words#workspace) brauchst du für diesen ersten Plan nicht: Im geführten Weg wählst du „Ohne Workspace weiter“. Soll der Raum Dateien aus FILES lesen oder den Plan dort speichern, verbindest du ihn **vor** Schritt 2. Wie das geht, steht in [FORUM und FILES, Schritt für Schritt](help.topic.forum_and_files#steps).

## 2 Den Auftrag schreiben {#brief}

Im Raum öffnest du „Neue Aufgabe“ und schreibst den Auftrag, zum Beispiel: „Eine App, die den Sternenhimmel zu einer bestimmten Zeit an einem bestimmten Ort zeigt, mit Kometen, Asteroiden, Sternbildern und Messier-Objekten.“

Dazu kannst du wählen:

- die Sprache des Dokuments;
- eine Gliederung, wenn du die Überschriften vorgeben willst;
- Kriterien, die der Plan auf jeden Fall erfüllen muss, eines je Zeile;
- Dokumente, die die Modelle lesen dürfen. Auszüge daraus gehen an die Anbieter der gewählten Modelle.

## 3 Einen Lauf starten {#run}

Unter „Einen Lauf starten“ hakst du mindestens drei Modelle an, lässt die Arbeitsweise, wie sie ist, und wählst „Lauf starten“. Das [Budget](help.topic.words#budget) begrenzt, wie viel der Lauf verbrauchen darf. „Stopp“ hält ihn sofort an; was geschrieben ist, bleibt.

## 4 Dem Tisch antworten {#answer}

Die Modelle melden sich, sagen, wie sie den Auftrag verstehen, und stellen Fragen. Eine Frage an dich ist hervorgehoben, und der Raum steht in der Liste auf „wartet auf dich“. Du antwortest im Feld darunter. Was am [Tisch](help.topic.words#table) sonst geschieht, steht in [Der Tisch](help.topic.table#overview).

## 5 Lesen und annehmen {#accept}

Unter „Plan“ wächst das Dokument [Fassung](help.topic.words#version) für Fassung. Stimmt mehr als die Hälfte der Modelle zu, ist es angenommen. Du kannst auch selbst eine Fassung annehmen oder einen [Einwand](help.topic.words#objection) gegen einen Abschnitt erheben. Siehe [Der Plan](help.topic.plan#overview).

## 6 Mitnehmen {#download}

„Ergebnis mit Anhang (.md)“ lädt den Plan mit seinen Entscheidungen als Markdown-Datei herunter.`,
			en: `## Overview {#overview}

After this page you have made a [room](help.topic.words#room), given it a [brief](help.topic.words#brief) and let the [models](help.topic.words#model) work out a first plan. The example: an app that shows the starry sky for a place and a time. Every step in detail, from signing in to the secured result, is in [From a room to the finished plan: the whole guide](help.topic.room_to_plan#overview).

## 1 Make a room {#room}

Under "Rooms" you give the new room a name, such as \`starry-sky\`, and choose "Create room". The new room opens with a guided path of five steps ([The first run](help.topic.first_run#overview)). The room belongs to you. Whom you bring in is in [Signing in](help.topic.signing_in#invite).

You need no [workspace](help.topic.words#workspace) for this first plan: in the guided path you choose "Go on without a workspace". If the room is to read files from FILES or save the plan there, link it **before** step 2. How that works is in [FORUM and FILES, step by step](help.topic.forum_and_files#steps).

## 2 Write the brief {#brief}

In the room you open "New task" and write the brief, for example: "An app that shows the starry sky at a given time and place, with comets, asteroids, constellations and Messier objects."

Besides it you can choose:

- the language of the document;
- an outline, if you want to give the headings;
- criteria the plan must meet in any case, one a line;
- documents the models may read. Excerpts of them go to the providers of the chosen models.

## 3 Start a run {#run}

Under "Start a run" you tick at least three models, leave the way of working as it is and choose "Start run". The [budget](help.topic.words#budget) limits how much the run may use. "Stop" ends it at once; what is written stays.

## 4 Answer the table {#answer}

The models report, say how they understand the brief and ask questions. A question to you is marked, and the room's list says "waiting for you". You answer in the field below it. What else happens at the [table](help.topic.words#table) is in [The table](help.topic.table#overview).

## 5 Read and accept {#accept}

Under "Plan" the document grows [version](help.topic.words#version) by version. When more than half of the models agree, it is accepted. You can also accept a version yourself or raise an [objection](help.topic.words#objection) to a section. See [The plan](help.topic.plan#overview).

## 6 Take it with you {#download}

"Result with appendix (.md)" downloads the plan with its decisions as a Markdown file.`,
		},
	},
	{
		id: "help.topic.first_run",
		section: "start",
		plain: true,
		title: { de: "Der erste Lauf", en: "The first run" },
		short: {
			de: "Der geführte Weg eines neuen Raums: Raum, Workspace, Aufgabe, Modelle, Lauf.",
			en: "The guided path of a new room: room, workspace, task, models, run.",
		},
		body: {
			de: `## Überblick {#overview}

Nach dieser Seite kennst du den geführten Weg, mit dem ein neuer [Raum](help.topic.words#room) öffnet: fünf Schritte bis zum ersten Lauf. Oben steht die Leiste der Schritte, darunter der eine Schritt, unten „Zurück“, „Weiter“ und „Alle Bereiche zeigen“. Wer den Weg verlässt, sieht den Raum mit seinen drei Bereichen wie sonst; der Browser merkt sich das für diesen Raum. Wer nur zusieht, bekommt keinen Weg, nur die [Statuszeile](help.topic.table#status).

## Die fünf Schritte {#steps}

1. **Raum:** sein Name, deine Rolle, wer im Raum ist, und „Personen einladen“ (in den Einstellungen). Du kannst gleich weiter.
2. **[Workspace](help.topic.words#workspace):** Ein Workspace gibt dem Raum Material zum Lesen und einen Projektordner für das Ergebnis. Als Besitzerin oder Besitzer trägst du die zwei [Ordner](help.topic.words#folder) ein, bittest mit „Einwilligung erbitten“ um die [Freigabe](help.topic.words#grant), prüfst und verbindest. Als Mitglied siehst du, ob der Raum verbunden ist. „Ohne Workspace weiter“ geht ohne. Der Workspace muss schon in FILES da sein. FILES ist eine eigene Anwendung mit eigenen Konten: Wer die Freigabe gibt, braucht dort ein Konto und muss die Ordner besitzen. Konten und Workspaces legt die Verwaltung von FILES an. Liegt ein Ordner in einem Workspace, muss der Agent des Raums den ganzen Workspace lesen dürfen. Er liest dann alles darin außer eingeschränkten Ordnern. Für nur ein Projekt nimmst du einen eigenen Workspace und lässt den Pfad leer. Alle Schritte stehen in [FORUM und FILES](help.topic.forum_and_files#steps).
3. **Aufgabe:** Plan oder Dokument, sein Name, der [Auftrag](help.topic.words#brief), die Sprache und „Material aus dem Workspace mitnehmen“. Gliederung, Kriterien, Dokumente und Bilder stehen unter „Mehr“. „Aufgabe anlegen“ führt weiter.
4. **[Modelle](help.topic.words#model):** die zwei Sätze „Stark“ und „Günstig“ mit ihren Ampeln; beim Betreten wird jedes ihrer Modelle kurz geprüft (ein paar Tokens je Modell). „Eigene Auswahl“ steht unter „Erweitert“. Weiter geht es mit mindestens drei Modellen ohne rotes, oder mit „Trotzdem weiter“.
5. **Lauf:** „Schnell“ oder „Gründlich“, das [Budget](help.topic.words#budget) in Dollar und darunter, was der Lauf voraussichtlich kostet, zum [Listenpreis](help.topic.words#listprice); bei einem Abo zählt er gegen dessen [Kontingent](help.topic.words#quota). „Lauf starten“ beendet den Weg, und der Raum zeigt seine Bereiche mit der Statuszeile.

Lädst du die Seite neu, macht der Weg dort weiter, wo der Raum steht: verbunden oder ohne Workspace weiter bei Schritt 3, eine Aufgabe ohne Lauf bei Schritt 4. Mehr zu den Arbeitsweisen und den Sätzen steht in [Schnell, Gründlich und die Modellsätze](help.topic.runs_and_tables#presets).

## Eine weitere Aufgabe, geführt {#task}

In einem Raum, der schon Aufgaben hat, beginnt „Neue Aufgabe, geführt“ unter „[Tisch](help.topic.words#table)“ denselben Weg bei Schritt 3. Am Tisch arbeitet dann der neue Lauf an der neuen Aufgabe.`,
			en: `## Overview {#overview}

After this page you know the guided path a new [room](help.topic.words#room) opens with: five steps to its first run at the [table](help.topic.words#table). At the top stands the bar of the steps, below it the one step, at the bottom "Back", "Next" and "Show all panes". Whoever leaves the path sees the room with its three panes as always; the browser remembers that for this room. Whoever only watches gets no path, only the [status line](help.topic.table#status).

## The five steps {#steps}

1. **Room:** its name, your role, who is in the room, and "Invite people" (in the settings). You can go on at once.
2. **Workspace:** a [workspace](help.topic.words#workspace) gives the room material to read and a project [folder](help.topic.words#folder) for the result. As its owner you enter the two folders, ask for the [grant](help.topic.words#grant) with "Ask for consent", check and link. As a member you see whether the room is linked. "Go on without a workspace" goes without. The workspace must already be there in FILES. FILES is a separate application with accounts of its own: whoever gives the consent needs an account there and must own the folders. The administrators of FILES create accounts and workspaces. If a folder is inside a workspace, the room's agent must be allowed to read the whole workspace. It then reads everything in it except restricted folders. For one project alone, use a separate workspace and leave the path empty. Every step is in [FORUM and FILES](help.topic.forum_and_files#steps).
3. **Task:** plan or document, its name, the [brief](help.topic.words#brief), the language and "Take material from the workspace". Outline, criteria, documents and pictures stand under "More". "Create the task" goes on.
4. **Models:** the two sets "Strong" and "Cheap" with their lights; on entering, each of their [models](help.topic.words#model) is checked briefly (a few tokens a model). "Own choice" stands under "Advanced". It goes on with at least three models and none red, or with "Go on anyway".
5. **Run:** "Quick" or "Thorough", the [budget](help.topic.words#budget) in dollars and below it what the run is expected to cost, at the [list price](help.topic.words#listprice); with a subscription it counts against its [quota](help.topic.words#quota). "Start run" ends the path, and the room shows its panes with the status line.

When you reload the page, the path goes on where the room stands: linked or without a workspace at step 3, a task without a run at step 4. More on the ways of working and the sets stands in [Quick, Thorough and the sets of models](help.topic.runs_and_tables#presets).

## One more task, guided {#task}

In a room that has tasks already, "New task, guided" under "Table" begins the same path at step 3. At the table the new run then works on the new task.`,
		},
	},
	{
		id: "help.topic.room_to_plan",
		section: "start",
		plain: true,
		title: { de: "Vom Raum zum fertigen Plan: die ganze Anleitung", en: "From a room to the finished plan: the whole guide" },
		short: {
			de: "Jeder Schritt vom Anmelden bis zum gesicherten Ergebnis: was du anklickst, was dann geschieht und wo die Einzelheiten stehen.",
			en: "Every step from signing in to the secured result: what you click, what happens then and where the details are.",
		},
		body: {
			de: `## Überblick {#overview}

Nach dieser Seite kennst du den ganzen Weg zu einem fertigen Plan, Schritt für Schritt, so wie die Seite heute arbeitet. Du meldest dich an, legst einen [Raum](help.topic.words#room) an, verbindest einen [Workspace](help.topic.words#workspace), dessen [Ordner](help.topic.words#folder) der Raum mit einer [Freigabe](help.topic.words#grant) liest, und schreibst den [Auftrag](help.topic.words#brief). Dann arbeiten die [Modelle](help.topic.words#model) am [Tisch](help.topic.words#table) mit einem [Budget](help.topic.words#budget), erheben [Einwände](help.topic.words#objection) und stimmen ab, bis eine [Fassung](help.topic.words#version) angenommen ist. Am Ende sicherst du das Ergebnis.

Jeder Schritt sagt, was du anklickst und was dann geschieht. Die Einzelheiten stehen auf den Seiten, auf die er verweist. Für einen schnellen Anfang reicht [Dein erster Plan in sechs Schritten](help.topic.first_plan#overview).

## 1 Anmelden und die Modelle einrichten {#signin}

Du wählst „Anmelden“. FORUM schickt dich zum Anmeldedienst, und dort gibst du dein Passwort ein. Siehe [Anmelden](help.topic.signing_in#account).

FILES nutzt in der Regel dieselbe Anmeldung, braucht aber ein **eigenes Konto**, das die Verwaltung von FILES anlegt. Du brauchst es nur, wenn du selbst in FILES arbeitest oder dort Ordner freigibst. Siehe [Was gehört wohin](help.topic.forum_and_files#apps).

Damit ein Lauf Modelle hat, braucht jeder Anbieter einmal einen Zugang. Das richtet eine Administratorin oder ein Administrator unter „Einstellungen“ bei „Modelle und Anbieter“ ein; alle anderen sehen diesen Teil nicht.

- **Schlüssel eintragen:** Die Anmeldung des Anbieters fragt nach dem Schlüssel aus seiner Konsole. Du fügst ihn ins Feld ein und wählst „Senden“.
- **Anmelden:** mit einem Abo oder Konto beim Anbieter statt eines Schlüssels. Die Seite zeigt „Link öffnen“, manchmal mit einem Code, den du dort eingibst.
- **Anmelden mit einem ChatGPT-Konto (OpenAI):** Nach der Anmeldung schickt OpenAI deinen Browser an eine Adresse, die mit \`http://localhost\` beginnt. Diese Adresse gibt es nur beim Modell-Prozess, nicht bei dir, also zeigt dein Browser eine Fehlerseite wie „Verbindung abgelehnt“. Das ist so gewollt. Kopiere die ganze Adresse aus der Adresszeile dieser Fehlerseite in das Feld „Adresse der Fehlerseite (beginnt mit http://localhost…)“ und wähle „Senden“.
- **Testen** schickt einem Modell des Anbieters eine kurze Frage und zeigt, ob es antwortet. Das kostet ein paar Tokens.

Unter „Erlaubte Modelle“ legt die Verwaltung fest, welche Modelle die Räume wählen dürfen (ohne eigene Wahl gilt die Auswahl des Betriebs), und lässt „Modell-Agenten an“ eingeschaltet. Fehlt das, steht beim Start eines Laufs „Gerade sind keine Modelle frei“. Einzelheiten in [Modelle und Anbieter](help.topic.models_and_providers#signin) und [Erlaubte Modelle](help.topic.models_and_providers#allowed).

## 2 Einen Raum anlegen und Personen einladen {#room}

Unter „Räume“ gibst du bei „Name des neuen Raums“ einen Namen ein, etwa \`sternenhimmel\`, und wählst „Raum anlegen“. Der Raum gehört dir.

Wen du dazuholst, lädst du über seine ID ein. Die Person findet sie unter „Deine ID zum Einladen“ und nennt sie dir. Unter „Einstellungen“ öffnest du bei „Räume, die dir gehören“ deinen Raum, trägst die ID bei „ID der Person“ ein und wählst:

- **„Als Mitglied einladen“:** Die Person schreibt mit: Aufgaben, Läufe, Antworten, Annehmen und Einwände.
- **„Zum Mitlesen einladen“:** Die Person sieht alles im Raum und ändert nichts.

Siehe [Jemanden einladen](help.topic.signing_in#invite).

Soll nur, wer im Raum ist, seinen Inhalt lesen können, verschlüsselst du den Raum am besten jetzt, solange er noch leer ist (später geht es auch, nur nicht während eines Laufs): Unter „Tisch“ öffnest du „Raum verschlüsseln“, legst dein Raum-Passwort fest und wählst „Verschlüsseln“. Wer dazukommt, legt unter „Einstellungen“ sein eigenes Raum-Passwort fest. Ein verschlüsselter Raum öffnet sich nur mit diesem Passwort; vergessen kann es niemand wiederherstellen. Siehe [Verschlüsselte Räume](help.topic.encrypted_rooms#overview).

## 3 Einen Workspace verbinden {#workspace}

Soll der Plan auf Material aufbauen, etwa Anforderungen, Tabellen, Notizen oder Bilder, verbindest du den Raum mit Ordnern in spaces-files. Das kann nur, wem der Raum gehört. **Der Schritt ist freiwillig, FORUM funktioniert auch ohne Workspace** ([Ohne Workspace arbeiten](help.topic.forum_and_files#without)): Ohne ihn gibst du Dokumente direkt der Aufgabe mit (Schritt 4). Verbinde den Raum vor dem Anlegen der Aufgabe, denn die Aufgabe nimmt ihre Kopie beim Anlegen.

**Vorher in FILES (spaces-files):** FILES ist eine eigene Anwendung. Dort muss es den Workspace schon geben, und die Person, die ihn freigibt, braucht dort ein Konto und muss die Ordner besitzen. Konten und Workspaces legt die Verwaltung von FILES an; mit dem Konto kommt auch ein eigener Workspace, das Home. Ordner legt an, wer dort bearbeiten darf. FORUM legt keine Workspaces an. „FILES öffnen“ im Bereich „Workspace“ bringt dich hin, wenn der Betrieb die Adresse eingestellt hat.

**Am einfachsten:** Bitte die Verwaltung um einen eigenen Workspace für dieses Projekt, der dir gehört. Trage ihn als Projektordner ein und lass den Pfad leer. Dann sieht der Agent nur dieses Projekt. Liegt der Ordner dagegen in einem gemeinsamen Workspace, muss der Agent den **ganzen** Workspace lesen dürfen, außer eingeschränkten Ordnern. Siehe [Welche Rechte der Agent braucht](help.topic.forum_and_files#rights).

1. Im Raum zeigt der Bereich „Workspace“ unter dem Tisch den Agenten des Raums (\`room-<Raum>\`). Du trägst den „Ordner zum Lesen (frei lassen: keiner)“ und den „Projektordner“ ein, je mit „Workspace“ und „Pfad darin (leer: der ganze Workspace)“. Der Pfad beginnt ohne den Namen des Workspace.
2. „Einwilligung erbitten“ öffnet die Einwilligungsseite von FILES (\`/link\`) mit dem Agenten und den beiden Ordnern. Wer die Ordner besitzt, meldet sich dort mit dem Konto in FILES an. Bist du das nicht, schickst du dieser Person die Adresse der Seite.
3. Fehlt der Projektordner, zeigt die Seite „Ordner anlegen“. Einen Workspace oder einen Ordner zum Lesen legt sie nicht an.
4. Prüfe die Häkchen. Liegt ein Ordner in einem Workspace und der Agent darf den ganzen Workspace noch nicht lesen, hakst du auch dieses Recht an, sonst sieht der Raum nichts. Dann wählst du „Freigeben“. Der Agent darf jetzt den Ordner zum Lesen lesen und den Projektordner bearbeiten. Für die Freigabe braucht es keine Verwaltung.
5. Zurück im Raum wählst du „Prüfen“. Die Seite sagt, was der Agent sieht. Erst „Verbinden“ verknüpft den Raum mit den Ordnern.

Alle Schritte ausführlich, mit Beispielen: [FORUM und FILES, Schritt für Schritt](help.topic.forum_and_files#steps). Klappt etwas nicht: [Wenn etwas nicht klappt](help.topic.forum_and_files#problems).

Eine Aufgabe arbeitet nie in den Ordnern selbst, sondern auf einer Kopie, die sie beim Anlegen nimmt. Der Ordner zum Lesen heißt darin \`reference/\`, der Projektordner \`project/\`. Was danach im Workspace geschieht, ändert diese Kopie nicht; Dateien, die du später hochlädst, nimmt erst die nächste Aufgabe mit.

Unter „Voreinstellungen des Raums“ kannst du „Beim Annehmen in den Projektordner speichern“ anhaken. Dann kommt jede angenommene Fassung von selbst in den Projektordner. Einzelheiten in [Verbinden](help.topic.material#link), [Einwilligung](help.topic.material#consent) und [Material für eine Aufgabe](help.topic.material#task).

## 4 Die Aufgabe festlegen {#task}

Im Raum öffnest du „Neue Aufgabe“. Bei „Art“ wählst du „Plan“ oder „Dokument“ ([Plan oder Dokument](help.topic.documents#kinds)). Dann füllst du aus:

- **Der Auftrag** („Auftrag: wofür ist der Plan, was muss er leisten?“): mindestens 20, höchstens 8000 Zeichen. Je genauer er ist, desto weniger müssen die Modelle annehmen.
- **„Sprache des Dokuments“:** In dieser Sprache schreiben die Modelle.
- **Die Gliederung** („Gliederung vorgeben (optional, eine Überschrift je Zeile)“): höchstens 20 Überschriften. Das Prüfprogramm verlangt jede vorgegebene Überschrift. Benennst du einen Abschnitt später selbst um ([Selbst schreiben](help.topic.documents#people)), folgt die Gliederung der Aufgabe. Ohne Vorgabe schlagen die Modelle im ersten Lauf eine Gliederung vor. Die Modelle überarbeiten die Abschnitte, fügen aber keine hinzu und streichen keine; einen neuen Abschnitt hängst du selbst an.
- **Die Kriterien** („Eigene Kriterien (optional, eines je Zeile)“): höchstens 12. Sie sind dein stärkster Hebel. Eine Zustimmung zählt nur, wenn das Modell jedes Kriterium als erfüllt zeigt, mit Worten, die im Plan stehen. Schreib sie also so, dass ein Satz des Plans sie belegen kann, etwa „Jede Phase nennt, wer sie abnimmt“.
- **Dokumente** (.md, .txt, .csv, .json, .yaml; bis 10, zusammen 800 kB) und, wenn der Raum verbunden ist, „Material aus dem Workspace mitnehmen (eine Kopie, jetzt genommen)“.
- **Ein GitHub-Repository**, wenn du dein GitHub-Konto verbunden hast: „Meine GitHub-Repositories laden“, dann eines wählen ([GitHub-Repositories](help.topic.github#source)).
- **Bilder:** „Bilder hinzufügen (Kamera oder Fotos)“, bis zwölf. Die Seite verkleinert jedes Bild und entfernt Ort und Kameradaten.

„Aufgabe anlegen“ legt sie an. Weitere Bilder fügst du später im Bereich „Dateien“ unter „Bilder für die Modelle“ hinzu; ein Bild aus der Kopie des Workspace gibst du mit „Den Modellen zeigen“ dazu. Beschrieben werden Bilder nur zu Beginn eines Laufs. Ein Bild, das während eines Laufs dazukommt, beschreibt erst der nächste Lauf, oder du schreibst die Beschreibung selbst. Siehe [Gliederung und Kriterien](help.topic.tasks_and_sources#outline) und [Die Beschreibung](help.topic.pictures#describe).

## 5 Die Modelle wählen {#models}

Bei der Aufgabe öffnest du „Einen Lauf starten“. Unter „Modelle am Tisch (3 bis 5)“ hakst du drei bis fünf verschiedene an; mit weniger lässt sich „Lauf starten“ nicht wählen. Nimm am besten Modelle verschiedener Anbieter: Modelle, die nicht dieselben Schwächen haben, finden mehr in der Arbeit der anderen.

Hat die Aufgabe Bilder, muss mindestens eines der Modelle Bilder nehmen, sonst wird der Lauf abgelehnt. Jedes Modell bekommt am Tisch einen Namen (M1, M2, …) und hat genau eine Stimme. Wie viele Agenten jedes Modell hat, nimmt der Lauf aus den Voreinstellungen des Raums. Siehe [Modelle, Agenten und Budget](help.topic.runs_and_tables#models).

## 6 Die Arbeitsweise wählen {#way}

Ein Tisch sind die Modelle eines Laufs mit einem eigenen Dokument und einer eigenen Diskussion; du sitzt mit daran. Unter „Arbeitsweise“ wählst du:

| Wahl | So arbeiten die Modelle |
|---|---|
| Tisch A: abwechselnd, ein Modell nach dem anderen ist am Zug | Eines schreibt Gliederung und ersten Entwurf, dann geht das Dokument reihum. Wer am Zug ist, liest alles, erhebt Einwände und überarbeitet. |
| Tisch B: alle schreiben gleichzeitig und prüfen einander | Ohne vorgegebene Gliederung schlägt jedes eine vor, und die meistgewählte gilt. Die Abschnitte werden verteilt und gleichzeitig geschrieben, dann prüfen die Modelle einander. |
| Beide Tische im Wettbewerb, dann Vergleich und gemeinsame Schlussrunde | Die Voreinstellung. Beide Tische arbeiten mit allen Modellen, jeder mit 45 % des Budgets. Danach vergleichen die Modelle beide Dokumente blind, und eine gemeinsame Schlussrunde arbeitet ins bessere ein, was das andere besser macht. |

„Runden“ sagt, wie oft die Modelle höchstens abstimmen und überarbeiten: voreingestellt zwei, höchstens acht. „Budget Tokens“ begrenzt, wie viele Tokens der Lauf verbrauchen darf. Ist es aufgebraucht, endet der Lauf mit dem Stand, den das Dokument hat. Was der Raum voreinstellt, legt seine Besitzerin oder sein Besitzer fest ([Die Voreinstellungen eines Raums](help.topic.budgets_and_limits#room)). Mehr in [Beide Tische](help.topic.runs_and_tables#both) und [Runden und Ende](help.topic.runs_and_tables#rounds).

## 7 Der Ablauf eines Laufs {#course}

„Lauf starten“ beginnt den Lauf; in einem Raum läuft immer nur einer. Der Browser fragt dabei, ob FORUM dir Mitteilungen zeigen darf. Unter „Tisch“ siehst du, wo der Lauf steht:

1. **Appell:** Jedes Modell meldet sich. Antworten weniger als drei, endet der Lauf.
2. **Bilder beschreiben:** Hat die Aufgabe Bilder ohne Beschreibung, beschreibt das erste Modell am Tisch, das Bilder nimmt, jedes einmal. Die Beschreibung bekommen alle Modelle.
3. **Auftakt:** Jedes Modell sagt, wie es den Auftrag versteht, stellt Fragen und macht Vorschläge.
4. **Diskussion:** Die Modelle antworten einander und stimmen über die Vorschläge ab.
5. **Gliederung und Entwurf:** erst die Abschnitte, dann ihr Text.
6. **Prüfung:** Das Prüfprogramm hält die Fassung gegen die Quellen, etwa ob eine zitierte Zeile wirklich im Material steht. Was es findet, überarbeitet der Autor des Abschnitts, höchstens dreimal je Runde. Siehe [Das Prüfprogramm](help.topic.checker#overview).
7. **Abstimmen und überarbeiten:** In jeder Runde gibt jedes Modell eine Stimme mit seinen Einwänden ab. Die Einwände werden überarbeitet, und die nächste Runde stimmt über die neue Fassung ab. Folgen auf die letzte Runde noch Überarbeitungen, stimmt der Tisch ein letztes Mal ab, die Schlussabstimmung; danach wird nichts mehr überarbeitet. Ein späterer Lauf zählt die Runden weiter. Mit „Nur abstimmen“ hält ein Lauf nur diese Schlussabstimmung, siehe [Runden und Ende](help.topic.runs_and_tables#rounds).

Ein weiterer Lauf auf einer Aufgabe, die schon ein Dokument hat, macht nach dem Appell gleich mit dem Schreiben und Prüfen dieses Dokuments weiter.

**Fragen an dich** stehen als „Frage an dich“ hervorgehoben, und der Raum steht in der Liste auf „wartet auf dich“. Du antwortest im Feld „Deine Antwort …“ darunter und wählst „Senden“. Alle offenen Fragen stehen außerdem oben im Raum unter der Statuszeile, aus beiden Tischen: Ein Klick springt zur Frage, und nach dem Senden kommst du zur Liste zurück, solange noch eine offen ist.

Der Lauf läuft von selbst weiter, du startest ihn nach deinen Antworten nicht neu. Solange er arbeitet, steht oben „Die KIs arbeiten“, die Phase und das verbrauchte [Budget](help.topic.words#budget), etwa „Budget 41.200 von 100.000 Tokens, 0,24 $ von 5,00 $“. Ein Lauf endet erst, wenn die Modelle sich einig sind, die Runden durch sind oder das Budget verbraucht ist; im letzten Fall sagt die Statuszeile das, und du erhöhst das Budget beim Start, etwa auf 1.000.000 Tokens, und arbeitest weiter; was das bei den gewählten Modellen kostet, steht neben dem Feld. Ein großes Repository als Quelle braucht viel davon schon beim Lesen. Bei einem Lauf an beiden Tischen hat jeder Tisch 45 % des Budgets.

Nach dem Auftakt wartet der Tisch auf deine Antworten, in der Regel 5 Minuten; die Besitzerin oder der Besitzer kann das bei „Wartezeit auf dich (Sekunden)“ verkürzen oder bis zu einer Stunde verlängern. Was du bis dahin nicht beantwortest, behandeln die Modelle als Annahme und nennen es im Plan. Eine Frage, die ein Modell einem anderen stellt, hat eine eigene Frist von 300 Sekunden.

**Dem Tisch etwas sagen** kannst du jederzeit im Feld unter der Diskussion („Dem Tisch etwas sagen (gilt vor jeder Entscheidung) …“). Die Modelle lesen es vor ihrem nächsten Schritt, und es gilt vor jeder Entscheidung der Modelle.

**„Stopp“** hält den Lauf sofort an; was geschrieben ist, bleibt. Siehe [Die Schritte](help.topic.table#steps) und [Was du sagst](help.topic.discussion_and_ballots#person).

## 8 Wie entschieden wird {#decisions}

- **Entscheidungen:** Ein Vorschlag wird zur Entscheidung, wenn mehr als die Hälfte der Modelle am Tisch dafür ist. Danach steht er in jedem Aufruf an die Modelle, und alle halten sich daran.
- **Einwände:** Ein Einwand nennt einen Abschnitt, den Mangel und eine Abhilfe. Er ist offen, aufgegriffen, bestätigt, abgelehnt, zurückgezogen oder eine Notiz. Die noch stehenden zeigt die Seite bei ihrem Abschnitt. Siehe [Einwände](help.topic.discussion_and_ballots#objections).
- **Stimmen:** Jedes Modell stimmt je Runde einmal über die neueste Fassung ab. Eine Zustimmung zählt nur, wenn jedes Kriterium als erfüllt bewertet ist, jeweils mit mindestens drei Worten aus dem Plan, wenn die Stimme keinen neuen Einwand erhebt und kein eigener früherer Einwand des Modells noch steht. Siehe [Abstimmung](help.topic.discussion_and_ballots#ballots).
- **Angenommen** ist eine Fassung, wenn mehr als die Hälfte der Modelle mit einer zählenden Stimme zustimmt, nicht nur die Autoren der geänderten Abschnitte zustimmen, die Fassung die Prüfung besteht und kein Einwand von dir offen ist. Siehe [Wann eine Fassung angenommen ist](help.topic.discussion_and_ballots#acceptance).
- **Festgefahren:** Stehen nach einer Runde dieselben Einwände wie nach der vorigen und stimmen nicht mehr Modelle zu, fragt dich der Tisch. Ohne deine Antwort endet der Lauf dort.

Das letzte Wort hast du, unter „Plan“:

- **„Diese Fassung annehmen“** macht die gezeigte Fassung zum Ergebnis, auch ohne Mehrheit. Ein laufender Lauf auf der Aufgabe endet damit.
- **„Einwand gegen einen Abschnitt“:** Du wählst den Abschnitt und schreibst, was nicht stimmt. Kein Modell kann den Einwand ablehnen, und solange er offen ist, nimmt der Tisch keine Fassung an.

Siehe [Dein Ja und dein Nein](help.topic.discussion_and_ballots#verdict).

## 9 Das Ergebnis sichern {#result}

- **In den Projektordner:** Ist der Raum verbunden, schreibt „Speichern“ unter „In den Projektordner speichern“ das Dokument als Markdown mit seinem Anhang in den Projektordner. „Alle … speichern, mit sources.md“ schreibt jedes Dokument des Raums und das Quellenregister. Gespeichert wird die angenommene Fassung, sonst der neueste Entwurf. Hat jemand die Datei inzwischen im Workspace geändert, überschreibt FORUM nichts und zeigt dir beide Texte. Siehe [Speichern in den Projektordner](help.topic.documents#save).
- **Herunterladen:** Unter „Plan“ lädt „Ergebnis mit Anhang (.md)“ das Ergebnis mit seinen Entscheidungen und seinem Verlauf als Markdown-Datei herunter, „diese Fassung (.md)“ nur die Fassung, die du gerade liest. „⬇ Plan als .md“ speichert das Ergebnis ohne Anhang als Datei, benannt nach dem Dokument und seiner Fassung, etwa um es in ein Repository zu legen; gibt es noch kein Ergebnis, die gezeigte Fassung. Welche Fassung das Ergebnis ist, steht in [Export](help.topic.comparison_and_result#export).

Umgesetzt wird der Plan außerhalb von FORUM. FORUM schreibt den Plan, keinen Code, und schreibt in kein Repository. Mit der gespeicherten oder heruntergeladenen Datei arbeitest du oder dein Team weiter.`,
			en: `## Overview {#overview}

After this page you know the whole way to a finished plan, step by step, as the page works today. You sign in, make a [room](help.topic.words#room), link a [workspace](help.topic.words#workspace) whose [folders](help.topic.words#folder) the room reads through a [grant](help.topic.words#grant), and write the [brief](help.topic.words#brief). Then the [models](help.topic.words#model) work at the [table](help.topic.words#table) within a [budget](help.topic.words#budget), raise [objections](help.topic.words#objection) and vote until a [version](help.topic.words#version) is accepted. In the end you secure the result.

Every step says what you click and what happens then. The details are on the pages it links to. For a quick start, [Your first plan in six steps](help.topic.first_plan#overview) is enough.

## 1 Signing in and setting up the models {#signin}

You choose "Sign in". FORUM sends you to the sign-in service, and there you enter your password. See [Signing in](help.topic.signing_in#account).

FILES usually uses the same sign-in, but needs **an account of its own**, which the administrators of FILES create. You only need it if you work in FILES yourself or share folders there. See [What belongs where](help.topic.forum_and_files#apps).

For a run to have models, each provider needs access once. An administrator sets it up under "Settings" at "Models and providers"; nobody else sees that part.

- **Enter a key:** the provider's login asks for the key from its console. You paste it into the field and choose "Send".
- **Sign in:** with a subscription or account at the provider instead of a key. The page shows "Open the link", sometimes with a code you enter there.
- **Signing in with a ChatGPT account (OpenAI):** after the sign-in OpenAI sends your browser to an address that begins with \`http://localhost\`. That address exists only for the model process, not on your computer, so your browser shows an error page such as "connection refused". That is expected. Copy the whole address from that error page's address bar into the field "Address of the error page (starts with http://localhost…)" and choose "Send".
- **Test** sends one of the provider's models a short question and shows whether it answers. That costs a few tokens.

Under "Allowed models" the administrators set which models the rooms may choose (without a choice of their own, the operator's applies), and leave "Model agents on" switched on. Without that, starting a run says "No models are free right now". Details in [Models and providers](help.topic.models_and_providers#signin) and [Allowed models](help.topic.models_and_providers#allowed).

## 2 Making a room and inviting people {#room}

Under "Rooms" you enter a name at "Name of the new room", such as \`starry-sky\`, and choose "Create room". The room belongs to you.

You invite whoever you bring in by their ID. The person finds it at "Your ID for invitations" and tells you. Under "Settings" you open your room at "Rooms you own", enter the ID at "The person's ID" and choose:

- **"Invite as a member":** the person writes in the room: tasks, runs, answers, accepting and objections.
- **"Invite to read along":** the person sees everything in the room and changes nothing.

See [Inviting someone](help.topic.signing_in#invite).

If only the people in the room should be able to read its contents, encrypt the room best now, while it is still empty (later works too, only not during a run): under "Table" you open "Encrypt the room", set your room password and choose "Encrypt". Whoever joins sets their own room password under "Settings". An encrypted room opens only with that password; forgotten, nobody can recover it. See [Encrypted rooms](help.topic.encrypted_rooms#overview).

## 3 Linking a workspace {#workspace}

When the plan is to build on material, such as requirements, spreadsheets, notes or pictures, you link the room to folders in spaces-files. Only the room's owner can. **The step is optional; FORUM works without a workspace too** ([Working without a workspace](help.topic.forum_and_files#without)): without it you give documents to the task directly (step 4). Link the room before you create the task, because the task takes its copy when it is created.

**First, in FILES (spaces-files):** FILES is a separate application. The workspace must already be there, and the person who shares it needs an account there and must own the folders. The administrators of FILES create accounts and workspaces; with the account comes a workspace of its own, the home. Whoever may edit somewhere can create folders there. FORUM creates no workspaces. "Open FILES" in the part "Workspace" takes you there, if the operators have set its address.

**The easiest way:** ask the administrators for a workspace for this project alone, owned by you. Enter it as the project folder and leave the path empty. Then the agent sees only this project. If the folder is in a shared workspace instead, the agent must be allowed to read the **whole** workspace, except restricted folders. See [Which rights the agent needs](help.topic.forum_and_files#rights).

1. In the room, the part "Workspace" under the table shows the room's agent (\`room-<room>\`). You enter the "Folder to read (leave empty: none)" and the "Project folder", each with "Workspace" and "Path in it (empty: the whole workspace)". The path starts without the workspace's name.
2. "Ask for consent" opens the consent page of FILES (\`/link\`) with the agent and the two folders. Whoever owns the folders signs in there with their account in FILES. If that is not you, send them the address of the page.
3. If the project folder is missing, the page shows "Create folder". It creates no workspace and no folder to read.
4. Check the ticks. If a folder is inside a workspace and the agent may not read the whole workspace yet, tick that right too, or the room sees nothing. Then choose "Grant". The agent may now read the folder to read and edit the project folder. No administrator is needed for this consent.
5. Back in the room you choose "Check". The page says what the agent sees. Only "Link" connects the room to the folders.

Every step in detail, with examples: [FORUM and FILES, step by step](help.topic.forum_and_files#steps). If something does not work: [If something does not work](help.topic.forum_and_files#problems).

A task never works in the folders themselves but on a copy it takes when it is created. In it the folder to read is \`reference/\`, the project folder \`project/\`. What happens in the workspace afterwards does not change that copy; files you upload later only the next task takes along.

Under "The room's defaults" you can tick "Save to the project folder when a version is accepted". Then every accepted version goes into the project folder by itself. Details in [Linking](help.topic.material#link), [Consent](help.topic.material#consent) and [Material for a task](help.topic.material#task).

## 4 Setting the task {#task}

In the room you open "New task". At "Kind" you choose "Plan" or "Document" ([Plan or document](help.topic.documents#kinds)). Then you fill in:

- **The brief** ("Brief: what is the plan for, what must it achieve?"): at least 20, at most 8000 characters. The more exact it is, the less the models must assume.
- **"Language of the document":** the models write in this language.
- **The outline** ("Fix the outline (optional, one heading a line)"): at most 20 headings. The checking program asks for every heading you fixed. If you later rename a section yourself ([Writing yourself](help.topic.documents#people)), the task's outline follows. Without one, the models propose an outline in the first run. The models revise the sections but add none and remove none; a new section you add yourself.
- **The criteria** ("Criteria of your own (optional, one a line)"): at most 12. They are your strongest lever. An approval counts only when the model shows every criterion met, with words that stand in the plan. So write them in a way a sentence of the plan can prove, such as "Every phase names who signs it off".
- **Documents** (.md, .txt, .csv, .json, .yaml; up to 10, 800 kB together) and, when the room is linked, "Take material from the workspace (a copy, taken now)".
- **A GitHub repository**, if you connected your GitHub account: "Load my GitHub repositories", then choose one ([GitHub repositories](help.topic.github#source)).
- **Pictures:** "Add pictures (camera or photos)", up to twelve. The page reduces each picture and removes the place and camera data.

"Create task" creates it. You add more pictures later in the part "Files" under "Pictures for the models"; a picture from the workspace's copy you add with "Show it to the models". Pictures are described only when a run begins. A picture added during a run is described by the next run, or you write the description yourself. See [Outline and criteria](help.topic.tasks_and_sources#outline) and [The description](help.topic.pictures#describe).

## 5 Choosing the models {#models}

At the task you open "Start a run". Under "Models at the table (3 to 5)" you tick three to five different ones; with fewer, "Start run" cannot be chosen. Best take models of different providers: models that do not share the same weaknesses find more in each other's work.

When the task has pictures, at least one of the models must take pictures, or the run is refused. Every model gets a name at the table (M1, M2, …) and has exactly one vote. How many agents each model has the run takes from the room's defaults. See [Models, agents and budget](help.topic.runs_and_tables#models).

## 6 Choosing the way of working {#way}

A table is the models of a run with a document and a discussion of their own; you sit at it with them. Under "Way of working" you choose:

| Choice | How the models work |
|---|---|
| Table A: taking turns, one model after the other | One writes the outline and the first draft, then the document goes round. Whoever has the turn reads everything, raises objections and revises. |
| Table B: all write at the same time and review each other | Without a fixed outline each proposes one, and the one chosen most is taken. The sections are dealt out and written at the same time, then the models review each other. |
| Both tables in competition, then the comparison and a joint final round | The default. Both tables work with all models, each on 45 % of the budget. Then the models compare both documents blind, and a joint final round works into the better one what the other does better. |

"Rounds" says how often at most the models vote and revise: two by default, eight at most. "Budget tokens" limits how many tokens the run may use. When it is used up, the run ends with the document as it stands. What the room sets as defaults is up to its owner ([A room's defaults](help.topic.budgets_and_limits#room)). More in [Both tables](help.topic.runs_and_tables#both) and [Rounds and the end](help.topic.runs_and_tables#rounds).

## 7 How a run goes {#course}

"Start run" begins the run; a room has one run at a time. The browser asks whether FORUM may show you notifications. Under "Table" you see where the run is:

1. **Roll call:** every model reports. When fewer than three answer, the run ends.
2. **Describing pictures:** when the task has pictures without a description, the first model at the table that takes pictures describes each once. Every model gets the description.
3. **Kickoff:** every model says how it understands the brief, asks questions and makes proposals.
4. **Discussion:** the models answer each other and vote on the proposals.
5. **Outline and draft:** first the sections, then their text.
6. **Check:** the checking program holds the version against the sources, such as whether a quoted line really stands in the material. What it finds the section's author revises, at most three times a round. See [The checking program](help.topic.checker#overview).
7. **Voting and revising:** in every round each model casts a ballot with its objections. The objections are revised, and the next round votes on the new version. When revisions follow the last round, the table votes one last time, the closing ballots; nothing is revised after them. A later run goes on counting the rounds. With "Vote only" a run holds just these closing ballots, see [Rounds and the end](help.topic.runs_and_tables#rounds).

Another run on a task that already has a document goes on after the roll call straight with writing and checking that document.

**Questions to you** are marked "Question to you", and the room's list says "waiting for you". You answer in the field "Your answer …" below and choose "Send". All open questions are also listed at the top of the room under the status line, from both tables: a click goes to the question, and after sending you come back to the list while another one is open.

The run goes on by itself; you do not start it again after your answers. While it works, the top says "The models are at work", the phase and the [budget](help.topic.words#budget) used, such as "budget 41,200 of 100,000 tokens, $0.24 of $5.00". A run ends only when the models agree, the rounds are through or the budget is used up; in the last case the status line says so, and you raise the budget at the start, to about 1,000,000 tokens, and work on; what that costs at the models chosen is shown beside the field. A large repository as a source uses much of it in reading alone. In a run at both tables each table has 45 % of the budget.

After the kickoff the table waits for your answers, usually 5 minutes; the owner can shorten that at "Waiting for you (seconds)" or lengthen it up to an hour. What you have not answered by then the models treat as an assumption and name in the plan. A question one model asks another has a deadline of its own, 300 seconds.

**You can say something to the table** at any time in the field below the discussion ("Say something to the table (it outranks any decision) …"). The models read it before their next step, and it outranks any decision of the models.

**"Stop"** ends the run at once; what is written stays. See [The steps](help.topic.table#steps) and [What you say](help.topic.discussion_and_ballots#person).

## 8 How decisions are made {#decisions}

- **Decisions:** a proposal becomes a decision when more than half of the models at the table agree. From then on it is part of every call to the models, and everyone keeps to it.
- **Objections:** an objection names a section, the defect and a fix. It is open, taken up, confirmed, declined, withdrawn or a note. The page shows those still standing at their section. See [Objections](help.topic.discussion_and_ballots#objections).
- **Ballots:** every model votes once a round on the newest version. An approval counts only when every criterion is rated as met, each with at least three words from the plan, when the ballot raises no new objection and none of the model's own earlier objections still stands. See [Ballots](help.topic.discussion_and_ballots#ballots).
- **Accepted** is a version when more than half of the models approve with a ballot that counts, not only the authors of the changed sections approve, the version passes the check and no objection of yours is open. See [When a version is accepted](help.topic.discussion_and_ballots#acceptance).
- **Stuck:** when after a round the same objections stand as after the one before and no more models approve, the table asks you. Without your answer the run ends there.

The last word is yours, under "Plan":

- **"Accept this version"** makes the version shown the result, even without a majority. A run on the task ends with it.
- **"Object to a section":** you choose the section and write what is wrong. No model can decline the objection, and while it is open the table accepts no version.

See [Your yes and your no](help.topic.discussion_and_ballots#verdict).

## 9 Securing the result {#result}

- **Into the project folder:** when the room is linked, "Save" under "Save to the project folder" writes the document as Markdown with its appendix into the project folder. "Save all …, with sources.md" writes every document of the room and the register of sources. What is saved is the accepted version, else the newest draft. If someone changed the file in the workspace meanwhile, FORUM overwrites nothing and shows you both texts. See [Saving into the project folder](help.topic.documents#save).
- **Downloading:** under "Plan", "Result with appendix (.md)" downloads the result with its decisions and its course as a Markdown file, "this version (.md)" only the version you are reading. "⬇ Plan as .md" saves the result without its appendix as a file named after the document and its version, to put it into a repository, say; without a result yet, the version shown. Which version the result is, is in [Export](help.topic.comparison_and_result#export).

The plan is carried out outside FORUM. FORUM writes the plan, no code, and writes into no repository. You or your team go on from the saved or downloaded file.`,
		},
	},
	{
		id: "help.topic.forum_and_files",
		section: "start",
		plain: true,
		title: { de: "FORUM und FILES: Konten, Workspaces, Rechte", en: "FORUM and FILES: accounts, workspaces, rights" },
		short: {
			de: "Wie die beiden Anwendungen zusammenhängen, wer Konten, Workspaces und Ordner anlegt, welche Rechte ein Raum braucht, und alle Schritte der Reihe nach.",
			en: "How the two applications belong together, who creates accounts, workspaces and folders, which rights a room needs, and every step in order.",
		},
		body: {
			de: `## Überblick {#overview}

Nach dieser Seite weißt du, was FORUM und FILES miteinander zu tun haben, wer was anlegt und wie du einen [Raum](help.topic.words#room) mit einem [Workspace](help.topic.words#workspace) verbindest.

FORUM und FILES (spaces-files, in der Hilfe auch „die Dateien“) sind **zwei getrennte Anwendungen**. In FORUM entsteht der Plan. In FILES liegen Dateien, und dort steht, wer sie lesen und ändern darf.

**FORUM funktioniert auch ganz ohne FILES und ohne Workspace.** Einen Workspace verbindest du nur, wenn du ihn brauchst.

Der Bereich **Dateien** in einem Raum ist nicht FILES. Er zeigt das Material der Aufgabe, und dazu gehört auch die Kopie aus FILES.

## Ohne Workspace arbeiten {#without}

Alle Läufe, Abstimmungen und [Fassungen](help.topic.words#version) gehen auch ohne Workspace. Dokumente (.md, .txt, .csv, .json, .yaml) und Bilder gibst du direkt der Aufgabe mit, das Ergebnis lädst du herunter. Ein Konto in FILES brauchst du dafür nicht. Ohne Workspace gibt es nur das nicht: Material aus FILES mitnehmen, Dateien (auch PDFs) in den Projektordner hochladen, dort speichern und von dort wieder laden.

Im geführten Weg wählst du „Ohne Workspace weiter“. Außerhalb davon lässt du den Bereich „Workspace“ einfach leer. Verbinden kannst du den Raum auch später; Material aus FILES bekommen dann aber erst neue Aufgaben.

## Was gehört wohin {#apps}

| | FORUM | FILES |
|---|---|---|
| Wozu | Räume, Aufgaben, Läufe, Pläne | Workspaces, [Ordner](help.topic.words#folder), Dateien und die Rechte daran |
| Konto | du erstellst es selbst, wenn die Registrierung offen ist | die Verwaltung von FILES trägt dich ein |
| Wer entscheidet | wem der Raum gehört | wem der Workspace oder Ordner gehört |
| Wer liest | die Personen im Raum | Personen und Agenten mit einem Recht |

Beide nutzen in der Regel denselben Anmeldedienst. **Dieselbe Anmeldung ist aber noch kein Konto in FILES.** Solange dich dort niemand eingetragen hat, meldet FILES „No access“ (kein Zugang), auch wenn du in FORUM arbeiten kannst. Eine Rolle in einem Raum gibt dir kein Recht in FILES, und ein Recht in FILES lässt dich in keinen Raum.

## Wer legt was an {#who}

| Was | Wer | Wo |
|---|---|---|
| Konto in FORUM | du, wenn die Registrierung offen ist, sonst der Betrieb | Anmeldedienst |
| Raum | wer in FORUM angemeldet ist | FORUM, „Räume“ |
| Konto in FILES, zusammen mit einem eigenen Workspace (dem Home) | die Verwaltung von FILES | FILES, „Verwaltung“ |
| Weiterer Workspace | die Verwaltung von FILES; sie bestimmt, wem er gehört | FILES, „Verwaltung“ |
| Ordner | wer dort bearbeiten darf | FILES, „Neues Verzeichnis“ |
| Fehlender Projektordner | wer dort bearbeiten darf; freigeben kann ihn nur, wem er gehört | Einwilligungsseite, „Ordner anlegen“ |
| Agent des Raums | entsteht mit der ersten Einwilligung; sonst trägt ihn die Verwaltung von FILES ein | Einwilligungsseite oder „Verwaltung“ |
| \`material/\` und \`scripts/\` im Projektordner | FORUM, beim Hochladen und beim Speichern | von selbst |

FORUM legt **keine Workspaces** an. Im Raum trägst du nur die Namen ein. Wer FILES verwaltet, darf dadurch nicht automatisch in deine Dateien sehen: Auch die Verwaltung braucht dafür ein Recht.

## Der Agent verbindet beide {#agent}

Jeder Raum hat in FILES einen eigenen **Agenten** mit dem Namen \`room-<Raum>\`. Er arbeitet mit seinen eigenen Rechten, nicht mit denen deines Kontos. Wem die Ordner gehören, gibt ihm eine [Freigabe](help.topic.words#grant) und kann sie jederzeit zurücknehmen. Entsteht der Agent durch die Einwilligung, gehört ihm nichts. Einen Workspace, der dem Agenten selbst gehört, lehnt FORUM ab. So kann ein Raum nie Rechte weitergeben.

- **Wer im Raum ist**, braucht kein Konto in FILES. Die Person sieht die Kopien der Aufgaben in FORUM, auch wenn sie die Dateien in FILES nicht öffnen darf.
- **Wer freigibt**, braucht ein Konto in FILES und muss die Ordner besitzen. In den Raum muss diese Person nicht. Gehören dir die Ordner nicht, schickst du ihr die Adresse der Einwilligungsseite.
- **Wem der Raum gehört**, trägt die Ordner ein und verbindet. Nur mit dieser Rolle geht das.

## Welche Rechte der Agent braucht {#rights}

Im Raum stehen zwei Ordner:

- **Ordner zum Lesen** (freiwillig): Der Agent braucht dort **Lesen**.
- **Projektordner:** Der Agent braucht dort **Bearbeiten**. Dazu gehört auch das Lesen.

Beide können in verschiedenen Workspaces liegen. Für **jeden** dieser Workspaces gilt:

**Der Agent sieht einen Workspace nur, wenn er ein Recht auf den ganzen Workspace hat, also auf dessen oberste Ebene.** Lesen genügt, Bearbeiten schließt es ein. Eine Freigabe nur für einen Ordner darin reicht nicht: FILES nimmt sie an, aber der Raum sieht trotzdem nichts.

**Mit diesem Recht liest der Agent alles im Workspace**, nur keine eingeschränkten Ordner. Ein eingeschränkter Ordner übernimmt Lesen und Bearbeiten nicht von oben. Soll der Agent auch ihn lesen, braucht er darauf eine eigene Freigabe. Auf andere Ordner im Workspace lässt sich Lesen nicht einzeln geben, denn es gilt dort schon von oben.

| Was du willst | Was du im Raum einträgst | Was der Agent bekommt |
|---|---|---|
| **Nur dieses Projekt** (empfohlen) | Projektordner: Workspace \`minor1\`, Pfad leer | Bearbeiten auf \`minor1\`; er sieht nur diesen Workspace |
| Dazu Material aus einem anderen Workspace | außerdem Ordner zum Lesen: Workspace \`test1\`, Pfad leer | zusätzlich Lesen auf \`test1\`, also auf alles darin außer eingeschränkten Ordnern |
| Ein Projekt in einem gemeinsamen Workspace | Projektordner: Workspace \`team\`, Pfad \`plan\` | Bearbeiten auf \`team/plan\` **und** Lesen auf \`team\`, also auf alles darin außer eingeschränkten Ordnern |
| Ein eingeschränkter Ordner als Material | Ordner zum Lesen: Workspace \`team\`, Pfad \`quellen\` | Lesen auf \`team/quellen\` **und** Lesen auf \`team\` |

FORUM arbeitet nur mit den beiden eingetragenen Ordnern, auch wenn der Agent mehr lesen darf. **Wem der Raum gehört, kann sie aber ändern.** Für andere Ordner, die der Agent schon lesen darf, fragt niemand noch einmal um Einwilligung. Gib ihm deshalb nur Workspaces frei, deren Inhalt der Raum sehen darf.

## Schritt für Schritt {#steps}

Du brauchst einen Raum, der dir gehört. Die Schritte 1 bis 3 sind in FILES, 4 in FORUM, 5 und 6 auf der Einwilligungsseite von FILES, 7 bis 9 wieder in FORUM.

1. **Konto in FILES:** Öffne FILES, im Raum mit „FILES öffnen“ oder über die Adresse von deinem Betrieb, und melde dich an. Steht dort „No access“, bitte die Verwaltung von FILES um ein Konto. Deine ID zum Einladen aus FORUM reicht dafür nicht: Gebraucht wird deine Benutzer-ID beim Anmeldedienst, und die findet der Betrieb. Gibt eine andere Person die Ordner frei, braucht sie das Konto, nicht du.
2. **Workspace:** Mit dem Konto kommt dein Home, ein eigener Workspace. Dort könntest du Projekte anlegen. Besser ist ein eigener Workspace je Projekt, denn mit einem Ordner im Home könnte der Agent alles darin lesen, nur keine eingeschränkten Ordner. Bitte die Verwaltung von FILES, ihn anzulegen und **dir** zu geben, und nenne ihr den Namen, etwa \`minor1\`. Er muss dir gehören, damit du ihn freigeben kannst.
3. **Ordner und Material:** Öffne den Workspace in FILES. Gehört er nur diesem Projekt, kannst du den Pfad leer lassen und brauchst keinen Ordner. Sonst gibst du unter „Name“ den Ordner ein und wählst „Neues Verzeichnis“. Im Ordner zum Lesen sollte schon Material liegen. Hochladen kannst du später auch aus dem Raum, aber erst nach dem Verbinden und nur in den Projektordner.
4. **Im Raum eintragen:** Im geführten Weg ist das Schritt 2, sonst der Bereich „Workspace“ unter dem [Tisch](help.topic.words#table). Trage beim Projektordner und, wenn du willst, beim Ordner zum Lesen den Workspace und den Pfad darin ein. Der Pfad beginnt **ohne** den Namen des Workspace: \`plan\`, nicht \`team/plan\`. Leer heißt: der ganze Workspace. Groß- und Kleinschreibung zählen.
5. **Einwilligung erbitten:** Der Knopf öffnet die Einwilligungsseite. Dort meldet sich an, wem die Ordner gehören. Die Seite zeigt den Agenten, die Ordner und die Rechte. Fehlt der Projektordner, legt „Ordner anlegen“ ihn an, aber noch ohne Freigabe. Einen Workspace oder einen Ordner zum Lesen legt die Seite nicht an.
6. **Freigeben:** Prüfe die Häkchen. Liegt ein Ordner in einem Workspace, schlägt die Seite das Leserecht auf den ganzen Workspace vor, **ohne Häkchen**. Ohne dieses Recht sieht der Raum den Ordner nicht, mit ihm liest der Agent den ganzen Workspace außer eingeschränkten Ordnern. Hat der Agent das Recht schon, musst du nichts anhaken. Hat er es über eine Gruppe, erkennt die Seite das nicht und warnt trotzdem. „Freigeben“ gibt alles Angehakte auf einmal frei oder nichts.
7. **Prüfen:** Zurück im Raum wählst du „Prüfen“. FORUM fragt FILES, was der Agent wirklich sieht, und nennt die Workspaces und die Zahl der Einträge je Ordner. Wenn etwas fehlt, hilft [Wenn etwas nicht klappt](help.topic.forum_and_files#problems).
8. **Verbinden:** Erst „Verbinden“ verknüpft den Raum mit den Ordnern. Die Einwilligung allein tut das nicht.
9. **Aufgabe anlegen:** Hake „Material aus dem Workspace mitnehmen“ an. Jede Aufgabe nimmt ihre Kopie beim Anlegen. Eine Aufgabe, die es schon gab, bekommt sie nicht nachträglich.

Der Agent gehört zu diesem einen Raum. Ein weiterer Raum braucht seine eigene Freigabe, auch für denselben Workspace. Wählst du in einem Raum neue Ordner, prüfst und verbindest du wieder. Um Einwilligung bittest du nur, wenn dem Agenten dafür ein Recht fehlt.

## Was zwischen beiden geschieht {#flow}

| Was | Richtung | Was geschieht |
|---|---|---|
| Material einer Aufgabe | FILES → FORUM | Eine Kopie von Texten und lesbaren PDFs beim Anlegen. Der Ordner zum Lesen heißt darin \`reference/\`, der Projektordner \`project/\`. Spätere Änderungen in FILES ändern diese Kopie nicht. |
| Vorschau und Laden | FILES → FORUM | Bilder und PDFs zeigt die Seite, wie sie jetzt in FILES liegen. „Aus dem Workspace laden“ macht aus einer geänderten Datei eine neue [Fassung](help.topic.words#version). |
| Hochladen | FORUM → FILES | Dateien kommen in \`material/\` des Projektordners. Nichts wird überschrieben. |
| Ergebnis speichern | FORUM → FILES | Dokumente und \`sources.md\` kommen in den Projektordner, Skripte nach \`scripts/\`. Von selbst geschieht das nur, wenn der Raum so eingestellt ist. Wurde die Datei in FILES inzwischen geändert, überschreibt FORUM sie nicht. |

Die [Modelle](help.topic.words#model) sprechen nie mit FILES. Sie lesen aus der Kopie in FORUM, und Auszüge daraus gehen an ihre Anbieter. Einzelheiten stehen in [Material aus den Dateien](help.topic.material#task) und [Speichern](help.topic.documents#save).

## Rechte zurücknehmen {#revoke}

- **In FILES:** Öffne den Workspace oder Ordner und entziehe dem Agenten dort das Recht mit „Entziehen“. Hat er auch ein Recht auf den ganzen Workspace oder über eine Gruppe, entziehst du das ebenfalls. Jedes Recht gilt für sich. Der Knopf „Freigeben“ in der Dateiansicht von FILES tut etwas anderes: Er hebt die Einschränkung eines Ordners auf.
- **Im Raum:** „Verbindung lösen“ trennt den Raum von den Ordnern. Die Rechte des Agenten in FILES **bleiben**, bis sie dort jemand entzieht.
- **Was bleibt:** Kopien, die Aufgaben schon genommen haben, bleiben in FORUM, bis die Aufgabe oder der Raum gelöscht wird. Gespeicherte Dateien bleiben in FILES.

## Wenn etwas nicht klappt {#problems}

| Was du siehst | Woran es liegt | Was hilft |
|---|---|---|
| FILES zeigt „No access“ | du hast dort kein Konto | die Verwaltung von FILES bitten, dich einzutragen |
| „Einwilligung erbitten“ oder „FILES öffnen“ fehlt | die Adresse von FILES ist nicht eingestellt | den Betrieb fragen; ohne die Seite trägt die Verwaltung von FILES den Agenten ein, und wem die Ordner gehören, gibt ihm dort die Rechte |
| Einwilligungsseite: „Du siehst keinen Workspace …“ | Er fehlt, der Name ist falsch oder du hast dort kein Recht | Namen prüfen; sonst die Verwaltung von FILES fragen, ob es ihn gibt und wem er gehört |
| Freigeben wird abgelehnt | mindestens ein angehakter Ordner gehört dir nicht | das Häkchen wegnehmen oder die Adresse an die Person schicken, der er gehört |
| Freigegeben, aber „Prüfen“ sieht nichts | Meist fehlt dem Agenten das Recht auf den ganzen Workspace. Oder der Name oder Pfad stimmt nicht, oder der Ordner fehlt | noch einmal um Einwilligung bitten und das Recht anhaken, oder einen eigenen Workspace mit leerem Pfad nehmen; Namen und Pfad vergleichen |
| „Prüfen“ lehnt einen Workspace ab, weil er dem Agenten gehört | das ist zum Beispiel das Home des Agenten, und ein Raum darf keine Rechte weitergeben können | einen Workspace nehmen, der einer Person gehört |
| Die Aufgabe hat kein Material aus FILES | der Raum wurde erst danach verbunden, oder das Häkchen fehlte | eine neue Aufgabe mit „Material aus dem Workspace mitnehmen“ anlegen |`,
			en: `## Overview {#overview}

After this page you know what FORUM and FILES have to do with each other, who creates what, and how to link a [room](help.topic.words#room) to a [workspace](help.topic.words#workspace).

FORUM and FILES (spaces-files, also just "Files" in this help) are **two separate applications**. In FORUM the plan is written. FILES keeps files, and it says who may read and change them.

**FORUM also works entirely without FILES and without a workspace.** You link a workspace only if you need one.

The part **Files** of a room is not FILES. It shows the task's material, which includes the copy from FILES.

## Working without a workspace {#without}

All runs, votes and [versions](help.topic.words#version) work without a workspace too. You give documents (.md, .txt, .csv, .json, .yaml) and pictures to the task directly and download the result. You need no account in FILES for that. Only these need a workspace: taking material from FILES, uploading files (PDFs too) into the project [folder](help.topic.words#folder), saving there and loading from there again.

In the guided path you choose "Go on without a workspace". Outside it, just leave the part "Workspace" empty. You can link the room later too, but only new tasks then get material from FILES.

## What belongs where {#apps}

| | FORUM | FILES |
|---|---|---|
| What for | rooms, tasks, runs, plans | workspaces, [folders](help.topic.words#folder), files and the rights to them |
| Account | you create it yourself, if registration is open | the administrators of FILES register you |
| Who decides | the room's owner | the owner of the workspace or folder |
| Who reads | the people in the room | people and agents with a right |

Both usually use the same sign-in service. **But the same sign-in is not yet an account in FILES.** Until somebody has registered you there, FILES says "No access", even if you can work in FORUM. A role in a room gives you no right in FILES, and a right in FILES lets you into no room.

## Who creates what {#who}

| What | Who | Where |
|---|---|---|
| Account in FORUM | you, if registration is open, otherwise the operators | sign-in service |
| Room | anyone signed in to FORUM | FORUM, "Rooms" |
| Account in FILES, together with a workspace of its own (the home) | the administrators of FILES | FILES, "Administration" |
| Another workspace | the administrators of FILES; they decide who owns it | FILES, "Administration" |
| Folder | whoever may edit there | FILES, "New directory" |
| Missing project folder | whoever may edit there; only its owner can share it with the agent | consent page, "Create folder" |
| The room's agent | made by the first consent; otherwise the administrators of FILES register it | consent page or "Administration" |
| \`material/\` and \`scripts/\` in the project folder | FORUM, when uploading and saving | by itself |

FORUM creates **no workspaces**. In the room you only enter their names. Administering FILES does not by itself let anyone see your files: administrators need a right for that too.

## The agent connects the two {#agent}

In FILES each room has an **agent** of its own, named \`room-<room>\`. It works with its own rights, not with those of your account. Whoever owns the folders gives it a [grant](help.topic.words#grant) and can take it back at any time. An agent made by the consent owns nothing. FORUM refuses a workspace that the agent itself owns. So a room can never pass rights on.

- **People in the room** need no account in FILES. They see the tasks' copies in FORUM, even if they may not open the files in FILES.
- **Whoever gives the consent** needs an account in FILES and must own the folders. They need not be in the room. If you do not own the folders, send the owner the address of the consent page.
- **The room's owner** enters the folders and links them. Nobody else can.

## Which rights the agent needs {#rights}

The room names two folders:

- **Folder to read** (optional): the agent needs **read** there.
- **Project folder:** the agent needs **edit** there. That includes reading.

The two can be in different workspaces. For **each** of these workspaces:

**The agent sees a workspace only if it has a right to the whole workspace, that is, to its top level.** Read is enough, and edit includes it. A grant only for a folder inside is not enough: FILES accepts it, but the room still sees nothing.

**With this right the agent reads everything in the workspace** except restricted folders. A restricted folder does not take over read or edit from above. If the agent is to read that one too, it needs a grant of its own on it. Read cannot be given on other folders inside the workspace separately, because it already reaches them from above.

| What you want | What you enter in the room | What the agent gets |
|---|---|---|
| **Only this project** (recommended) | project folder: workspace \`minor1\`, path empty | edit on \`minor1\`; it sees only this workspace |
| Material from another workspace as well | also a folder to read: workspace \`test1\`, path empty | read on \`test1\` too, so on everything in it except restricted folders |
| A project in a shared workspace | project folder: workspace \`team\`, path \`plan\` | edit on \`team/plan\` **and** read on \`team\`, so on everything in it except restricted folders |
| A restricted folder as material | folder to read: workspace \`team\`, path \`sources\` | read on \`team/sources\` **and** read on \`team\` |

FORUM works only with the two folders entered, even if the agent may read more. **But the room's owner can change them.** For other folders the agent may read already, nobody is asked for consent again. So only share workspaces whose contents the room may see.

## Step by step {#steps}

You need a room you own. Steps 1 to 3 are in FILES, 4 in FORUM, 5 and 6 on the consent page of FILES, and 7 to 9 in FORUM again.

1. **Account in FILES:** open FILES, with "Open FILES" in the room or at the address your operators gave you, and sign in. If it says "No access", ask the administrators of FILES for an account. Your ID for invitations from FORUM is not enough for that: they need your user ID at the sign-in service, which the operators can find. If somebody else shares the folders, they need the account, not you.
2. **Workspace:** your account comes with your home, a workspace of your own. You could create projects there. A separate workspace for each project is better, because with a folder in your home the agent could read everything there except restricted folders. Ask the administrators of FILES to create it and make **you** its owner, and tell them its name, such as \`minor1\`. You must own it to share it.
3. **Folder and material:** open the workspace in FILES. If it is only for this project, you can leave the path empty and need no folder. Otherwise enter the folder at "name" and choose "New directory". The folder to read should already hold material. You can also upload from the room later, but only after linking and only into the project folder.
4. **Entering them in the room:** in the guided path this is step 2, otherwise the part "Workspace" under the [table](help.topic.words#table). For the project folder and, if you like, the folder to read, enter the workspace and the path in it. The path starts **without** the workspace's name: \`plan\`, not \`team/plan\`. Empty means the whole workspace. Upper and lower case matter.
5. **Ask for consent:** the button opens the consent page. Whoever owns the folders signs in there. The page shows the agent, the folders and the rights. If the project folder is missing, "Create folder" creates it, but does not share it yet. The page creates no workspace and no folder to read.
6. **Grant:** check the ticks. If a folder is inside a workspace, the page proposes read on the whole workspace, **unticked**. Without this right the room does not see the folder; with it the agent reads the whole workspace except restricted folders. If the agent has the right already, there is nothing to tick. If it has it through a group, the page cannot tell and warns you anyway. "Grant" gives everything ticked at once, or nothing.
7. **Check:** back in the room you choose "Check". FORUM asks FILES what the agent really sees, and names the workspaces and the number of entries in each folder. If something is missing, see [If something does not work](help.topic.forum_and_files#problems).
8. **Link:** only "Link" connects the room to the folders. The consent alone does not.
9. **Create the task:** tick "Take material from the workspace". Each task takes its copy when it is created. A task that was there before does not get one later.

The agent belongs to this one room. Another room needs its own consent, even for the same workspace. If you choose new folders in a room, check and link again. You only ask for consent if the agent lacks a right for them.

## What happens between the two {#flow}

| What | Direction | What happens |
|---|---|---|
| A task's material | FILES → FORUM | A copy of texts and readable PDFs when the task is created. In it the folder to read is \`reference/\`, the project folder \`project/\`. Later changes in FILES do not change this copy. |
| Preview and loading | FILES → FORUM | The page shows pictures and PDFs as they are in FILES now. "Load from the workspace" turns a changed file into a new [version](help.topic.words#version). |
| Uploading | FORUM → FILES | Files go into the project folder's \`material/\`. Nothing is overwritten. |
| Saving the result | FORUM → FILES | Documents and \`sources.md\` go into the project folder, scripts into \`scripts/\`. This happens by itself only if the room is set that way. If the file was changed in FILES meanwhile, FORUM does not overwrite it. |

The [models](help.topic.words#model) never talk to FILES. They read from the copy in FORUM, and excerpts of it go to their providers. The details are in [Material from the files](help.topic.material#task) and [Saving](help.topic.documents#save).

## Taking rights back {#revoke}

- **In FILES:** open the workspace or folder and take the agent's right back there with "Revoke". If the agent also has a right to the whole workspace or through a group, take that back too. Each right stands on its own. "Unrestrict" does something else: it lifts a folder's restriction.
- **In the room:** "Unlink" separates the room from the folders. The agent's rights in FILES **stay** until somebody revokes them there.
- **What stays:** copies that tasks have already taken stay in FORUM until the task or the room is deleted. Saved files stay in FILES.

## If something does not work {#problems}

| What you see | Why | What helps |
|---|---|---|
| FILES says "No access" | you have no account there | ask the administrators of FILES to register you |
| "Ask for consent" or "Open FILES" is missing | the address of FILES is not set | ask the operators; without the page, the administrators of FILES register the agent and the owners of the folders give it the rights there |
| Consent page: "You see no workspace …" | it does not exist, the name is wrong, or you have no right there | check the name; otherwise ask the administrators of FILES whether it exists and who owns it |
| The consent is refused | you do not own at least one of the ticked folders | untick it, or send the address to its owner |
| Consent given, but "Check" sees nothing | usually the agent lacks the right to the whole workspace. Or the name or path is wrong, or the folder is missing | ask for consent again and tick that right, or use a separate workspace with an empty path; compare the name and path |
| "Check" refuses a workspace because the agent owns it | it is the agent's home, for example, and a room must not be able to pass rights on | use a workspace owned by a person |
| The task has no material from FILES | the room was linked only afterwards, or the tick was missing | create a new task with "Take material from the workspace" |`,
		},
	},
	{
		id: "help.topic.overview",
		section: "start",
		title: { de: "Codemode-Forum: Was es ist und wie ein Lauf abläuft", en: "Codemode forum: what it is and how a run goes" },
		short: {
			de: "Mindestens drei KI-Modelle entwickeln gemeinsam einen Plan und ändern ihn, bis eine Mehrheit zustimmt, dass er sich umsetzen lässt.",
			en: "At least three AI models develop one plan together and change it until a majority agrees that it can be carried out.",
		},
		body: {
			de: `## Überblick {#overview}

Im Codemode-Forum arbeiten mindestens drei KI-Modelle an einem gemeinsamen Dokument: einem Plan für einen Auftrag, den du stellst. Die Modelle schreiben Abschnitte, stellen einander Fragen, erheben Einwände, überarbeiten und stimmen ab. Ein Plan gilt als fertig, wenn mehr als die Hälfte der Modelle zustimmt, dass er sich umsetzen lässt.

Neu hier? [Wörter, die hier vorkommen](help.topic.words#overview) erklärt zwölf Wörter in je einem Satz, und [Anmelden](help.topic.signing_in#overview) zeigt, wie du hineinkommst und wer deine Räume sieht.

Die Modelle können dabei in Quellen lesen, die du der Aufgabe mitgibst: hochgeladene Dokumente und ein Git-Repository. Der Zugriff ist **nur lesend**. In ein Repository schreibt FORUM nur, wenn du ein Ergebnis ausdrücklich auf einen Branch deines GitHub-Repositories schreibst ([GitHub](help.topic.github#push)).

## Ein Lauf in sieben Schritten {#run}

1. **Aufgabe anlegen:** Du beschreibst den Auftrag und gibst optional Gliederung, eigene Kriterien und Quellen vor. Siehe [Planaufgabe und Quellen](help.topic.tasks_and_sources#overview).
2. **Lauf starten:** Du wählst drei bis fünf Modelle, ein Budget und die Arbeitsweise. Siehe [Läufe und die zwei Tische](help.topic.runs_and_tables#overview).
3. **Appell und Auftakt:** Jedes Modell meldet sich, sagt, wie es den Auftrag versteht, und stellt Fragen.
4. **Schreiben und prüfen:** Die Modelle schreiben das Dokument; ein Prüfprogramm hält jede Fassung gegen die Quellen. Siehe [Das Prüfprogramm](help.topic.checker#overview).
5. **Abstimmen:** Jedes Modell gibt je Runde eine Stimme ab und begründet sie. Siehe [Diskussion, Einwände und Abstimmung](help.topic.discussion_and_ballots#overview).
6. **Vergleichen:** Haben zwei Tische gearbeitet, vergleichen die Modelle beide Dokumente blind; das bessere wird die Basis. Siehe [Vergleich, Ergebnis und Export](help.topic.comparison_and_result#overview).
7. **Ergebnis:** Du liest das Ergebnis, vergleichst Fassungen, nimmst es an oder erhebst selbst Einwand, und lädst es als Markdown herunter.

## Die zwei Arbeitsweisen {#ways}

Es gibt zwei Arten, gemeinsam zu schreiben, und das Forum lässt sie gegeneinander antreten:

| Tisch | Arbeitsweise |
|---|---|
| A | Die Modelle sind **abwechselnd** am Zug: Eines schreibt den ersten Entwurf, dann geht das Dokument reihum. |
| B | Alle Modelle schreiben **gleichzeitig**: Die Abschnitte werden verteilt, danach prüfen die Modelle einander. |

In einem Lauf mit beiden Tischen arbeitet jeder Tisch mit allen Modellen an einem eigenen Dokument. Welche Arbeitsweise wie oft das Ergebnis geliefert hat, zeigt die Seite als Stand.

## Technischer Aufbau {#architecture}

Das Forum besteht aus sechs Prozessen, die nur über einen gemeinsamen **phi-space** zusammenarbeiten: Space, Web, Agenten, Modell, Quellen und Prüfer. Jeder Schritt eines Laufs ist ein Eintrag im Space, den ein Prozess unter einer Transaktion herausnimmt und bearbeitet. Stirbt ein Prozess, kommt seine Arbeit zurück und ein anderer macht weiter. Siehe [Betrieb](help.topic.operations#overview).

## Wo die Grenzen liegen {#limits}

Das Forum prüft Tatsachen (gibt es die genannte Datei, steht die zitierte Zeile dort) mit einem Programm. Ob ein Plan klug ist, entscheiden die Modelle und am Ende du. Was an die Anbieter der Modelle geht und welche Grenzen gelten, steht in [Sicherheit und Grenzen](help.topic.safety_and_limits#overview).`,
			en: `## Overview {#overview}

In the codemode forum at least three AI models work on one shared document: a plan for a brief you give. The models write sections, ask each other questions, raise objections, revise and vote. A plan counts as done when more than half of the models agree that it can be carried out.

New here? [Words used here](help.topic.words#overview) explains twelve words in one sentence each, and [Signing in](help.topic.signing_in#overview) shows how you get in and who sees your rooms.

The models can read in sources you give the task: uploaded documents and a git repository. The access is **read-only**. FORUM writes into a repository only when you write a result onto a branch of your GitHub repository yourself ([GitHub](help.topic.github#push)).

## A run in seven steps {#run}

1. **Create a task:** you describe the brief and optionally fix an outline, criteria of your own and sources. See [Plan task and sources](help.topic.tasks_and_sources#overview).
2. **Start a run:** you choose three to five models, a budget and the way of working. See [Runs and the two tables](help.topic.runs_and_tables#overview).
3. **Roll call and kickoff:** every model reports, says how it understands the brief, and asks questions.
4. **Writing and checking:** the models write the document; a checking program holds every version against the sources. See [The checking program](help.topic.checker#overview).
5. **Voting:** every model casts one ballot a round and gives its reasons. See [Discussion, objections and ballots](help.topic.discussion_and_ballots#overview).
6. **Comparing:** when two tables worked, the models compare both documents blind; the better one becomes the base. See [Comparison, result and export](help.topic.comparison_and_result#overview).
7. **Result:** you read the result, compare versions, accept it or object yourself, and download it as Markdown.

## The two ways of working {#ways}

There are two ways to write together, and the forum lets them compete:

| Table | Way of working |
|---|---|
| A | The models **take turns**: one writes the first draft, then the document goes round the table. |
| B | All models write **at the same time**: the sections are dealt out, then the models review each other. |

In a run with both tables each table works with all models on a document of its own. The page shows as standings how often each way of working supplied the result.

## Technical structure {#architecture}

The forum consists of six processes that work together only through one shared **phi-space**: space, web, agents, model, sources and checker. Every step of a run is an entry in the space that a process takes under a transaction and works on. When a process dies its work comes back and another one goes on. See [Operations](help.topic.operations#overview).

## Where the limits are {#limits}

The forum checks facts (is the named file there, does the quoted line stand in it) with a program. Whether a plan is wise is decided by the models and in the end by you. What goes to the model providers and which limits apply is in [Safety and limits](help.topic.safety_and_limits#overview).`,
		},
	},
	{
		id: "help.topic.words",
		section: "start",
		plain: true,
		title: { de: "Wörter, die hier vorkommen", en: "Words used here" },
		short: {
			de: "Zwölf Wörter, die in FORUM eine feste Bedeutung haben, mit je einem Satz erklärt.",
			en: "Twelve words that have a fixed meaning in FORUM, each explained in one sentence.",
		},
		body: {
			de: `## Überblick {#overview}

Nach dieser Seite kennst du die zwölf Wörter, mit denen die Hilfe und die Seite arbeiten. Jede andere Hilfeseite verlinkt ein solches Wort beim ersten Vorkommen hierher.

## Personen und Orte {#places}

### Raum {#room}

Ein Raum ist der Ort, an dem ein Plan entsteht; er gehört der Person, die ihn angelegt hat, und sie lädt andere ein.

### Workspace {#workspace}

Ein Workspace ist ein Bereich in FILES (spaces-files), der eigenen Anwendung für Dateien, mit Ordnern, Dateien und den Rechten daran; deinen eigenen bekommst du mit dem Konto in FILES, weitere legt die Verwaltung von FILES an.

### Ordner {#folder}

Ein Ordner in einem Workspace hält Material, aus dem ein Raum liest, oder das Projekt, in das er seinen Plan speichert.

### Freigabe {#grant}

Eine Freigabe ist das Recht, das die Besitzerin oder der Besitzer eines Ordners in FILES dem Agenten eines Raums gibt, und sie lässt sich jederzeit zurücknehmen.

## Am Tisch {#work}

### Tisch {#table}

Der Tisch sind die KI-Modelle und du, die gemeinsam an einem Plan arbeiten: Sie fragen, schlagen vor und stimmen ab.

### Modell {#model}

Ein Modell ist ein KI-Sprachmodell eines Anbieters, das am Tisch mitarbeitet.

### Auftrag {#brief}

Der Auftrag sagt in deinen Worten, was geplant werden soll; an ihm misst der Tisch den Plan.

### Fassung {#version}

Jede Änderung am Plan ergibt eine neue Fassung, und die älteren bleiben lesbar.

### Einwand {#objection}

Ein Einwand ist ein Grund, von einem Modell oder von dir, warum sich der Plan so nicht umsetzen lässt, und er muss beantwortet werden.

### Budget {#budget}

Das Budget sagt, wie viel ein Lauf verbrauchen darf, in Dollar zu Listenpreisen oder in Tokens; ist es aufgebraucht, hält der Lauf an.

### Listenpreis {#listprice}

Der Listenpreis ist, was ein Anbieter für eine Million Tokens eines Modells verlangt; FORUM rechnet die Dollar eines Laufs damit.

### Kontingent {#quota}

Das Kontingent ist, was ein Zugang (etwa ein Abo) in einer Zeit verbrauchen darf; ist es aufgebraucht, antwortet das Modell nicht mehr.`,
			en: `## Overview {#overview}

After this page you know the twelve words the help and the page work with. Every other help page links such a word here where it first appears.

## People and places {#places}

### Room {#room}

A room is the place where a plan is worked out; it belongs to the person who made it, and they invite others.

### Workspace {#workspace}

A workspace is an area in FILES (spaces-files), the separate application for files, with folders, files and the rights to them; your own comes with your account in FILES, and the administrators of FILES create more.

### Folder {#folder}

A folder in a workspace holds material a room reads from, or the project into which it saves its plan.

### Grant {#grant}

A grant is the right a folder's owner gives a room, and it can be taken back at any time.

## At the table {#work}

### Table {#table}

The table is the AI models and you, working on one plan together: they ask, propose and vote.

### Model {#model}

A model is an AI language model of a provider that works at the table.

### Brief {#brief}

The brief says in your words what is to be planned; the table measures the plan against it.

### Version {#version}

Every change to the plan makes a new version, and the older ones stay readable.

### Objection {#objection}

An objection is a reason, from a model or from you, why the plan cannot be carried out as written, and it must be answered.

### Budget {#budget}

The budget says how much a run may use, in dollars at list prices or in tokens; when it is used up, the run stops.

### List price {#listprice}

The list price is what a provider asks for a million tokens of a model; FORUM counts a run's dollars with it.

### Quota {#quota}

The quota is what an access (such as a subscription) may use in a time; when it is used up, the model answers no more.`,
		},
	},
	{
		id: "help.topic.signing_in",
		section: "configure",
		plain: true,
		title: { de: "Anmelden", en: "Signing in" },
		short: {
			de: "Die Anmeldung für FORUM und was sie für FILES bedeutet, dein Name, deine Räume, Einladen und Abmelden.",
			en: "The sign-in for FORUM and what it means for FILES, your name, your rooms, inviting and signing out.",
		},
		body: {
			de: `## Überblick {#overview}

Nach dieser Seite kannst du dich anmelden, den Namen wählen, den andere sehen, einen [Raum](help.topic.words#room) anlegen, andere einladen und dich wieder abmelden.

![Ein Konto, zwei Anwendungen: Du öffnest die Seite, FORUM schickt dich zum Anmeldedienst, dein Passwort gibst du nur dort ein, und der Dienst sagt FORUM, wer du bist, nie dein Passwort. Die Dateien nutzen dasselbe Konto mit einer eigenen Sitzung.](/help/img/forum-signin-de.svg)

## Deine Anmeldung und dein Konto {#account}

Hast du noch kein Konto, siehe [Ein Konto erstellen](help.topic.own_access#account).

FORUM speichert keine Passwörter. Wenn du dich anmeldest, schickt es dich zum Anmeldedienst, und dort gibst du dein Passwort ein. Danach sagt der Dienst FORUM, wer du bist.

Dieselbe Anmeldung gilt in der Regel auch für FILES (die Dateien), den Ort für [Workspaces](help.topic.words#workspace) und [Ordner](help.topic.words#folder). **Sie allein reicht dort aber nicht:** Die Verwaltung von FILES muss dich erst eintragen, sonst meldet FILES „No access“. Beide Anwendungen halten jeweils eine eigene Sitzung. Siehe [FORUM und FILES](help.topic.forum_and_files#apps).

Eine Sitzung endet nach einer Stunde ohne Nutzung und spätestens nach zwölf Stunden. Dann meldest du dich wieder an.

## Dein Name {#name}

Im Menü unter deinem Namen oben auf der Seite änderst du den Namen, den die anderen am [Tisch](help.topic.words#table) und in der Liste der Personen eines Raums sehen. Dein Konto beim Anmeldedienst bleibt dabei unverändert.

## Deine Räume {#rooms}

Jeder Raum gehört der Person, die ihn angelegt hat. Du siehst nur die Räume, in denen du eine Rolle hast; jeden anderen Raum gibt es für dich nicht, auch wenn du seinen Namen kennst.

| Rolle | Was sie darf |
|---|---|
| Besitz | alles, und sie entscheidet, wer noch im Raum ist |
| Mitglied | schreibt im Raum mit: stellt den [Auftrag](help.topic.words#brief), startet Läufe, antwortet, nimmt an oder widerspricht |
| liest mit | sieht alles im Raum und ändert nichts |

Einen Raum legst du unter „Neuer Raum“ an. Sein Name besteht aus Buchstaben, Ziffern, Punkten und Bindestrichen, und zwei Räume heißen nie gleich.

## Jemanden einladen {#invite}

Du lädst eine Person über ihre ID ein. Sie findet sie unten in ihrer Liste der Räume und nennt sie dir, zum Beispiel in einer Nachricht. Die ID verrät weder ihren Namen noch ihre Adresse.

Als Besitzerin oder Besitzer öffnest du „Personen im Raum“, gibst die ID ein und wählst „als Mitglied“ oder „zum Mitlesen“. Mit „entfernen“ nimmst du jemanden wieder heraus; der Raum verschwindet sofort aus seiner Liste.

## Abmelden {#signout}

„Abmelden“ oben rechts in der Leiste (und unter „Einstellungen“ bei deinem Namen) beendet deine Sitzung hier und beim Anmeldedienst. Die nächste Anmeldung fragt wieder nach deinem Passwort. Die Dateien behalten ihre eigene Sitzung, bis du dich auch dort abmeldest.

## Ein zweiter Faktor {#factor}

Der Anmeldedienst kann außer dem Passwort einen zweiten Faktor verlangen, etwa einen Code aus einer App auf deinem Telefon. Ob er das tut, legt fest, wer den Dienst betreibt; FORUM selbst sieht den Code nie.`,
			en: `## Overview {#overview}

After this page you can sign in, choose the name others see, make a [room](help.topic.words#room), invite others and sign out again.

![One account, two applications: you open the page, FORUM sends you to the sign-in service, you give your password only there, and the service tells FORUM who you are, never your password. Files uses the same account with a session of its own.](/help/img/forum-signin.svg)

## One account for both {#account}

If you have no account yet, see [Create an account](help.topic.own_access#account).

FORUM keeps no passwords. When you sign in, it sends you to the sign-in service, and there you enter your password. Then the service tells FORUM who you are.

The same sign-in usually also works for FILES, the place for [workspaces](help.topic.words#workspace) and [folders](help.topic.words#folder). **But it is not enough there on its own:** the administrators of FILES must register you first, or FILES says "No access". Each of the two applications keeps a session of its own. See [FORUM and FILES](help.topic.forum_and_files#apps).

A session ends after an hour without use, and after twelve hours at most. Then you sign in again.

## Your name {#name}

In the menu under your name at the top of the page you change the name the others see at the [table](help.topic.words#table) and in a room's list of people. Your account at the sign-in service stays as it is.

## Your rooms {#rooms}

Every room belongs to the person who made it. You see only the rooms in which you have a role; any other room does not exist for you, even if you know its name.

| Role | What it may do |
|---|---|
| Owner | everything, and decides who else is in the room |
| Member | writes in the room: gives the [brief](help.topic.words#brief), starts runs, answers, accepts or disagrees |
| Reads along | sees everything in the room and changes nothing |

You make a room under "New room". Its name is made of letters, digits, dots and dashes, and no two rooms share one.

## Inviting someone {#invite}

You invite a person by their ID. They find it at the bottom of their list of rooms and tell you, for example in a message. The ID tells neither their name nor their address.

As the owner you open "People in this room", enter the ID and choose "as a member" or "to read along". With "remove" you take someone out again; the room is gone from their list at once.

## Signing out {#signout}

"Sign out" at the top right of the bar (and under "Settings" with your name) ends your session here and at the sign-in service. The next sign-in asks for your password again. Files keeps its own session until you sign out there too.

## A second factor {#factor}

The sign-in service can ask for a second factor besides your password, such as a code from an app on your phone. Whether it does is set by whoever runs the service; FORUM itself never sees the code.`,
		},
	},
	{
		id: "help.topic.table",
		section: "use",
		plain: true,
		title: { de: "Der Tisch: wie die Modelle zu einem Plan kommen", en: "The table: how the models work it out" },
		short: {
			de: "Appell, Diskussion, Schreiben, Prüfen und Abstimmen, und wann du gefragt wirst.",
			en: "Roll call, discussion, writing, checking and voting, and when you are asked.",
		},
		body: {
			de: `## Überblick {#overview}

Nach dieser Seite weißt du, wie die [Modelle](help.topic.words#model) am [Tisch](help.topic.words#table) zu einem Plan kommen und wann du mitredest.

![Wie der Tisch zu einem Plan kommt: Dein Auftrag, dann Appell und Auftakt, Diskussion, Schreiben, Prüfprogramm und Abstimmung. Stimmt mehr als die Hälfte zu, ist der Plan angenommen; sonst folgt mit den Einwänden die nächste Runde. Du antwortest in der Diskussion und widersprichst oder nimmst selbst an.](/help/img/forum-table-de.svg)

## Die Schritte {#steps}

1. **Appell:** Jedes Modell meldet sich unter einem Namen am Tisch (M1, M2, …). Welches Modell dahintersteht, erfahren die anderen nicht.
2. **Auftakt:** Jedes Modell sagt, wie es den [Auftrag](help.topic.words#brief) versteht, und stellt Fragen.
3. **Diskussion:** Die Modelle machen Vorschläge, fragen einander und stimmen darüber ab. Ein Vorschlag, dem die meisten zustimmen, wird eine Entscheidung, an die sich alle halten.
4. **Schreiben:** Erst die Gliederung, dann die Abschnitte.
5. **Prüfen:** Ein Programm prüft Tatsachen, etwa ob ein zitierter Satz wirklich im Material steht.
6. **Abstimmen:** Jedes Modell stimmt über die [Fassung](help.topic.words#version) ab. Stimmt mehr als die Hälfte zu, ist der Plan angenommen; sonst werden die [Einwände](help.topic.words#objection) aufgegriffen und die nächste Runde beginnt.

## Du am Tisch {#you}

- **Eine Frage an dich** ist hervorgehoben. Der Tisch wartet eine Weile auf deine Antwort; kommt keine, macht er ohne sie weiter.
- **Etwas sagen** kannst du jederzeit im Feld unter der Diskussion. Die Modelle lesen es vor ihrem nächsten Schritt.
- Was du sagst, gilt vor jeder Entscheidung der Modelle.

## Die Statuszeile {#status}

Oben im [Raum](help.topic.words#room), auf jeder Ansicht und auch am Telefon, sagt eine Zeile, was der Raum gerade tut und was als Nächstes kommt, mit höchstens einem Knopf dafür: „Aufgabe anlegen“, solange es keine gibt; „Zur Frage“, wenn ein Modell dich etwas fragt (das geht allem anderen vor); während eines Laufs der Appell, die Abstimmung mit den Abschnitten, an denen Einwände stehen, oder die Überarbeitung, mit „Zum Plan“; nach einem Lauf, warum er endete, und was du tun kannst: „Ergebnis übernehmen“, „Weiterarbeiten“ (ein neuer Lauf, der bei der nächsten Runde weitermacht) oder „Modelle prüfen“; nach dem Annehmen „Speichern“ oder „Herunterladen“. Wer nur zusieht, bekommt die Zeile ohne Knopf. Während eines Laufs heißt auch „Einen Lauf starten“ nach dem, was der Lauf gerade tut.

## Arbeitsweisen und Runden {#ways}

| Arbeitsweise | So arbeiten die Modelle |
|---|---|
| abwechselnd | ein Modell nach dem anderen ist am Zug |
| gleichzeitig | die Abschnitte werden verteilt, danach prüfen die Modelle einander |
| beide im Wettbewerb | beide Arbeitsweisen an je einem eigenen Dokument, dann ein blinder Vergleich und eine gemeinsame Schlussrunde |

Die Zahl der Runden sagt, wie oft die Modelle höchstens überarbeiten und abstimmen.

## Was ein Lauf kostet {#budget}

Jeder Aufruf eines Modells verbraucht Tokens, und die meisten Anbieter nennen dafür einen [Listenpreis](help.topic.words#listprice). Das [Budget](help.topic.words#budget) eines Laufs gibst du in Dollar, in Tokens oder in beidem an; was zuerst erreicht ist, hält den Lauf an.

Unter dem Budget steht vor dem Start, was der Lauf voraussichtlich kostet: in Dollar zu Listenpreisen, von wenig (die Modelle sind sich früh einig) bis viel (jede Runde, jeder Abschnitt überarbeitet), und darunter in Tokens. Unter „Anteil je Modell“ steht, was auf jedes Modell entfällt. Ein Modell, für das der Katalog keinen Preis kennt, sagt „Preis unbekannt“ und zählt nur in Tokens. Ein Modell, das über ein Abo angemeldet ist (etwa „Mit ChatGPT anmelden“), ist markiert: sein Listenpreis dient zur Orientierung, berechnet wird er nicht; es zählt gegen das [Kontingent](help.topic.words#quota) des Abos. Endet eine Grenze den Lauf vor der hohen Schätzung, etwa die des Betriebs in Tokens, sagt eine Zeile, welche und bei wie viel.

Gerechnet wird mit dem, was die Aufrufe hier zuletzt gebraucht haben; vor dem ersten Lauf mit Werten aus einem gemessenen Lauf („grob geschätzt“). Die Zahl der Abschnitte nimmt die Vorschau aus der Gliederung der Aufgabe; ohne Gliederung aus den Dokumenten der letzten Läufe, sonst acht. Die Diskussion am Tisch zählt mit. Die Vorschau ist eine Schätzung: Wie oft der Tisch überarbeitet, hängt davon ab, was die Modelle finden.

Während des Laufs steht in seiner Zeile unter „Tisch“ zuerst, was er in Dollar gekostet hat, dann die Tokens, jeweils gegen das Budget, und daneben, was vor dem Start erwartet war. Als Mitglied hält dich das Budget des Raums und das größte, das die Administratorin erlaubt; die Dollar pro Person und Tag zählen wie die Tokens.`,
			en: `## Overview {#overview}

After this page you know how the [models](help.topic.words#model) at the [table](help.topic.words#table) reach a plan and when you have a say.

![How the table reaches a plan: your brief, then roll call and kickoff, discussion, writing, the checking program and the ballots. When more than half agree, the plan is accepted; otherwise the next round follows with the objections. You answer in the discussion, and object or accept yourself.](/help/img/forum-table.svg)

## The steps {#steps}

1. **Roll call:** every model reports under a name at the table (M1, M2, …). The others are not told which model is behind it.
2. **Kickoff:** every model says how it understands the [brief](help.topic.words#brief) and asks questions.
3. **Discussion:** the models make proposals, ask each other and vote on them. A proposal most of them agree to becomes a decision everyone keeps to.
4. **Writing:** first the outline, then the sections.
5. **Checking:** a program checks facts, such as whether a quoted sentence really stands in the material.
6. **Voting:** every model votes on the [version](help.topic.words#version). When more than half agree, the plan is accepted; otherwise the [objections](help.topic.words#objection) are taken up and the next round begins.

## You at the table {#you}

- **A question to you** is marked. The table waits a while for your answer; if none comes, it goes on without it.
- **You can say something** at any time in the field below the discussion. The models read it before their next step.
- What you say outranks any decision of the models.

## The status line {#status}

At the top of the [room](help.topic.words#room), on every view and also on a phone, a line says what the room is doing and what comes next, with at most one button for it: "Create the task" while there is none; "To the question" when a model asks you something (that comes before everything else); during a run the roll call, the ballots with the sections objections stand at, or the revision, with "To the plan"; after a run why it ended and what you can do: "Take the result over", "Work on" (a new run that goes on at the next round) or "Check the models"; after accepting "Save" or "Download". Whoever only watches gets the line without a button. During a run "Start a run" is named after what the run is doing, too.

## Ways of working and rounds {#ways}

| Way of working | How the models work |
|---|---|
| taking turns | one model after the other has the turn |
| at the same time | the sections are dealt out, then the models review each other |
| both in competition | both ways, each on a document of its own, then a blind comparison and a joint final round |

The number of rounds says how often at most the models revise and vote.

## What a run costs {#budget}

Every call of a model uses tokens, and most providers name a [list price](help.topic.words#listprice) for them. You give a run's [budget](help.topic.words#budget) in dollars, in tokens or in both; whichever is reached first stops the run.

Below the budget stands before the start what the run is expected to cost: in dollars at list prices, from little (the models agree early) to much (every round, every section revised), and below that in tokens. Under "Each model's share" stands what falls to each model. A model the catalog has no price for says "price unknown" and counts in tokens only. A model signed in through a subscription (such as "Sign in with ChatGPT") is marked: its list price is a guide, it is not charged; it counts against the subscription's [quota](help.topic.words#quota). When a limit ends the run before the high estimate, such as the operator's in tokens, a line says which and at how much.

It counts with what the calls here used lately; before the first run with figures from a measured run ("a rough guess"). The number of sections comes from the task's outline; without one from the documents of the last runs, else eight. The discussion at the table counts too. The preview is an estimate: how often the table revises depends on what the models find.

During the run its line under "Table" shows first what it has cost in dollars, then the tokens, each against the budget, and beside them what was expected before the start. As a member you are held to the room's budget and the largest one the administrator allows; the dollars per person and day count like the tokens.`,
		},
	},
	{
		id: "help.topic.plan",
		section: "use",
		plain: true,
		title: { de: "Der Plan: Fassungen, Annehmen, Herunterladen", en: "The plan: versions, accepting, downloading" },
		short: {
			de: "Fassungen lesen und vergleichen, einen Plan annehmen oder widersprechen, und ihn mitnehmen.",
			en: "Reading and comparing versions, accepting a plan or objecting, and taking it with you.",
		},
		body: {
			de: `## Überblick {#overview}

Nach dieser Seite kannst du jede [Fassung](help.topic.words#version) des Plans lesen und vergleichen, ihn annehmen oder ihm widersprechen und ihn herunterladen.

## Fassungen {#versions}

Jede Änderung am Plan ergibt eine neue Fassung; die älteren bleiben lesbar. Unter „Fassung“ wählst du, welche du liest. Ohne Wahl siehst du die neueste, oder das Ergebnis, wenn es eines gibt. Neben jedem Abschnitt steht, welches [Modell](help.topic.words#model) ihn zuletzt geschrieben hat.

## Vergleichen {#compare}

Unter „vergleichen mit“ wählst du eine andere Fassung. Dann zeigt jeder Abschnitt, was gestrichen und was hinzugekommen ist, Zeile für Zeile; unveränderte Abschnitte bleiben kurz.

## Annehmen {#accept}

Stimmt mehr als die Hälfte der Modelle einer Fassung zu, ist sie angenommen. Du kannst auch selbst eine Fassung annehmen, mit „Diese Fassung annehmen“: Sie gilt dann als Ergebnis, auch ohne Mehrheit.

## Ergebnis übernehmen {#adopt}

„Ergebnis übernehmen“ oben im Plan macht in einem Schritt, was sonst drei sind: Es nimmt die genannte Fassung an, speichert sie in den Projektordner des [Raums](help.topic.words#room) und lädt sie mit ihrem Anhang als Markdown herunter. Der Knopf nennt, was er nimmt, etwa „Fassung 44 von [Tisch](help.topic.words#table) B“: das Ergebnis des Laufs, wenn es eines gibt (nach beiden Tischen kann das eine ältere Fassung sein, wenn die Schlussrunde sich nicht einigte), sonst die neueste. Ein zweiter Klick speichert nichts doppelt, auch wenn der Raum beim Annehmen ohnehin speichert. Läuft gerade ein Lauf an der Aufgabe, beendet ihn das Übernehmen. Wurde die Datei im [Workspace](help.topic.words#workspace) inzwischen geändert, wird die Fassung angenommen, aber nicht darübergeschrieben; unter „In den Projektordner speichern“ siehst du beide Texte. Hat der Raum keinen Projektordner, wird angenommen und heruntergeladen, aber nichts gespeichert.

## Widersprechen {#object}

Stimmt an einem Abschnitt etwas nicht, wählst du den Abschnitt, schreibst, was falsch ist, und erhebst den [Einwand](help.topic.words#objection). Kein Modell kann einen Einwand von dir ablehnen; die nächste Runde muss ihn aufgreifen. Einwände stehen beim Abschnitt, bis sie erledigt sind.

## Selbst schreiben {#write}

Als Mitglied kannst du einen Abschnitt der neuesten Fassung selbst schreiben („Abschnitt schreiben“) oder einen neuen anhängen. Dein Text wird eine neue Fassung wie die eines Modells; beim Abschnitt steht dann dein Name. Hat ein Modell den Abschnitt inzwischen überarbeitet, wird nichts überschrieben: Du siehst seinen neueren Text neben deinem und entscheidest. Wie das im Einzelnen geht, steht in [Dokumente eines Projekts](help.topic.documents#people).

## Bilder beim Abschnitt {#pictures}

Nennt ein Abschnitt ein Bild der Aufgabe beim Namen, etwa \`skizze.jpg\`, steht das Bild klein darunter. Ein Klick öffnet es. Welche Bilder eine Aufgabe hat, steht in [Fotos und andere Dateien](help.topic.pictures#overview).

## Zwei Tische {#tables}

Haben in einem Lauf beide Arbeitsweisen gearbeitet, hat jeder [Tisch](help.topic.words#table) ein eigenes Dokument. Unter „Welcher Tisch“ wählst du eines, oder beide nebeneinander. Darüber steht, wie die Modelle beide blind verglichen haben und welches das Ergebnis wurde.

## Herunterladen {#download}

„Ergebnis mit Anhang (.md)“ lädt den Plan mit seinen Entscheidungen und dem Verlauf als Markdown-Datei. „diese Fassung (.md)“ lädt nur die Fassung, die du gerade liest. „⬇ Plan als .md“ speichert das Ergebnis ohne Anhang als Datei zum Mitnehmen, ohne Ergebnis die gezeigte Fassung.`,
			en: `## Overview {#overview}

After this page you can read and compare every [version](help.topic.words#version) of the plan, accept it or object to it, and download it.

## Versions {#versions}

Every change to the plan makes a new version; the older ones stay readable. Under "Version" you choose which one you read. Without a choice you see the newest, or the result when there is one. Beside every section stands which [model](help.topic.words#model) wrote it last.

## Comparing {#compare}

Under "compare with" you choose another version. Then every section shows what was struck out and what was added, line by line; sections that did not change stay short.

## Accepting {#accept}

When more than half of the models agree to a version, it is accepted. You can also accept a version yourself, with "Accept this version": it then counts as the result, even without a majority.

## Taking the result over {#adopt}

"Take the result over" at the top of the plan does in one step what is otherwise three: it accepts the version it names, saves it into the [room](help.topic.words#room)'s project [folder](help.topic.words#folder) and downloads it with its appendix as Markdown. The button names what it takes, such as "version 44 of [table](help.topic.words#table) B": the run's result when there is one (after both tables that can be an older version, when the final round did not agree), else the newest. A second click saves nothing twice, also when the room saves on acceptance anyway. If a run is working on the task, taking the result over ends it. If the file was changed in the [workspace](help.topic.words#workspace) meanwhile, the version is accepted but not written over; under "Save to the project folder" you see both texts. If the room has no project folder, it is accepted and downloaded, but nothing is saved.

## Objecting {#object}

When something is wrong in a section, you choose the section, write what is wrong and raise the [objection](help.topic.words#objection). No model can decline an objection of yours; the next round must take it up. Objections stand beside their section until they are settled.

## Writing yourself {#write}

As a member you can write a section of the newest version yourself ("Write this section") or add a new one at the end. Your text becomes a new version like a model's; your name then stands beside the section. If a model revised the section meanwhile, nothing is overwritten: you see its newer text beside yours and decide. How that goes in detail is in [Documents of a project](help.topic.documents#people).

## Pictures beside a section {#pictures}

When a section names a picture of the task by its name, such as \`sketch.jpg\`, the picture stands small below it. A click opens it. Which pictures a task has is in [Photos and other files](help.topic.pictures#overview).

## Two tables {#tables}

When both ways of working worked in a run, each [table](help.topic.words#table) has a document of its own. Under "Which table" you choose one, or both side by side. Above them stands how the models compared both blind and which one became the result.

## Downloading {#download}

"Result with appendix (.md)" downloads the plan with its decisions and its course as a Markdown file. "this version (.md)" downloads only the version you are reading. "⬇ Plan as .md" saves the result without its appendix as a file to take along, without a result the version shown.`,
		},
	},
	{
		id: "help.topic.documents",
		section: "use",
		plain: true,
		title: { de: "Dokumente eines Projekts", en: "Documents of a project" },
		short: {
			de: "Plan und weitere Dokumente in einem Raum, selbst geschriebene Abschnitte, das Quellenregister und das Speichern in den Projektordner.",
			en: "The plan and further documents in one room, sections you write yourself, the register of sources and saving into the project folder.",
		},
		body: {
			de: `## Überblick {#overview}

Nach dieser Seite kannst du in einem [Raum](help.topic.words#room) neben dem Plan weitere Dokumente ausarbeiten lassen, etwa Anforderungen und eine Architektur. Du weißt, wie du selbst Abschnitte schreibst, wie das Quellenregister funktioniert und wie die Dokumente als Dateien in den Projektordner kommen.

## Plan oder Dokument {#kinds}

Beim Anlegen einer Aufgabe wählst du die Art. Sie legt fest, was entsteht und woran die [Modelle](help.topic.words#model) jede [Fassung](help.topic.words#version) messen.

**Plan** wählst du, wenn etwas umgesetzt werden soll: eine Änderung an Code, an einem Server, an einem Ablauf. Ein Plan hat nummerierte Phasen und wird an sieben festen Kriterien gemessen:

1. Er beantwortet den [Auftrag](help.topic.words#brief) und sagt, was er weglässt.
2. Jeder Schritt sagt, was sich ändert, wo (Dateien, Module, Formate) und in welcher Reihenfolge.
3. Abhängigkeiten zwischen Schritten sind genannt, und kein Schritt braucht einen späteren.
4. Jede Phase endet lauffähig und hat eine Prüfung, die fehlschlagen kann.
5. Für Schritte, die gespeicherte Daten oder gemeinsame Server ändern, sind Risiken und der Rückweg genannt.
6. Offene Entscheidungen stehen in einer Liste, jede mit einer Empfehlung.
7. Aufwand und Kosten sind geschätzt, wo die Quellen es erlauben, sonst als Vermutung markiert.

**Dokument** wählst du für jeden anderen Text: Anforderungen, eine Architektur, einen Vergleich, eine Zusammenfassung. Ein Dokument hat keine Phasen und wird an drei allgemeinen Kriterien gemessen:

1. Es beantwortet den Auftrag und sagt, was es weglässt.
2. Jede Aussage, die auf einer Quelle beruht, nennt diese Quelle.
3. Offene Entscheidungen stehen in einer Liste, jede mit einer Empfehlung.

Was dir sonst wichtig ist, schreibst du ins Feld **Eigene Kriterien**, eines pro Zeile, etwa „Jede Anforderung ist testbar formuliert“. Diese Kriterien gelten zusätzlich, bei einem Plan wie bei einem Dokument.

Ein Raum fängt meist mit einem Plan an; weitere Aufgaben im selben Raum sind meist Dokumente, die den Plan begleiten. Deshalb ist die Art bei der ersten Aufgabe „Plan“ vorgewählt, danach „Dokument“.

## Der Name {#name}

Im Feld **Name (die Datei)** steht, wie das Dokument im Raum heißt und unter welchem Dateinamen es in den [Projektordner](help.topic.words#folder) gespeichert wird. Du schreibst ihn ohne Endung: aus \`anforderungen\` wird \`anforderungen.md\`; ein angehängtes \`.md\` wird weggelassen.

- Erlaubt sind Buchstaben (auch Umlaute), Ziffern, Leerzeichen, \`-\` und \`_\`, höchstens 60 Zeichen. Am Anfang steht ein Buchstabe oder eine Ziffer.
- Bei einem **Dokument** ist der Name Pflicht; ohne ihn bleibt „Aufgabe anlegen“ gesperrt.
- Bei einem **Plan** ist er freiwillig. Ohne Namen heißt die Datei \`plan.md\`, wenn es die erste Aufgabe des Raums ist, sonst \`document-2.md\`, \`document-3.md\` und so weiter nach ihrer Stelle im Raum.
- Zwei Aufgaben eines Raums tragen nie denselben Namen, auch nicht in anderer Groß- und Kleinschreibung.

Beim Speichern kannst du den Dateinamen noch einmal ändern; der Name im Raum bleibt.

## Andere Dokumente lesen {#room}

Eine neue Aufgabe kann die anderen Dokumente des Raums lesen: Hake sie unter „Andere Dokumente des Raums lesen“ an. So wird die Architektur gegen die Anforderungen geschrieben. Gelesen wird die angenommene [Fassung](help.topic.words#version); gibt es keine, der neueste Entwurf, und dann steht ausdrücklich „Entwurf“ dabei.

Die Aufgabe nimmt eine Kopie, wie das Dokument beim Anlegen ist. Spätere Fassungen ändern diese Kopie nicht, denn das Prüfprogramm vergleicht Zitate mit genau diesem Text.

## Selbst schreiben {#people}

Als Mitglied schreibst du einen Abschnitt der neuesten Fassung selbst oder hängst einen neuen an. Dein Text wird eine Fassung wie die eines Modells, mit deinem Namen beim Abschnitt.

Es gilt dieselbe Regel wie für die Modelle: Wer auf einem älteren Stand schreibt, bekommt den neueren Text gezeigt.

- Hat ein Modell den Abschnitt überarbeitet, während du geschrieben hast, wird nichts gespeichert. Du siehst seinen Text neben deinem. Dann wählst du „Trotzdem speichern“, das gegen den neueren Text schreibt, oder „Ihren Text übernehmen“.
- Schreibt ein Modell nach dir an demselben Abschnitt, bekommt es deinen Text und muss darauf aufbauen.
- Du kannst auch die Überschrift ändern, auch während eines Laufs. Ist es eine Überschrift, die die Aufgabe vorgibt, folgt die Gliederung der Aufgabe: Die Prüfung verlangt dann die neue Überschrift, und im anderen Dokument der Aufgabe wird der Abschnitt ebenso umbenannt.

## Das Quellenregister {#register}

Jede Quelle, die eine Aufgabe liest, kommt als Vorschlag ins Register des Raums: hochgeladene Dokumente, das Repository, die Kopie des [Workspace](help.topic.words#workspace) und die anderen Dokumente des Raums. Liest eine zweite Aufgabe dieselbe Quelle, bleibt es ein Eintrag.

Eine eigene Quelle fügst du mit ihrer Adresse (https://…), einem Titel und einer Notiz hinzu.

Bei jeder Quelle steht, welche Abschnitte sie zitieren. Das liest das Forum aus den Dokumenten, wie sie gerade sind: ein Dateiname in Backticks, eine zitierte Zeile oder bei einem Link seine Adresse.

Ein Mitglied **nimmt eine Quelle an** oder **lehnt sie ab**. Ein Ablehnen braucht den Grund, etwa „veraltet“, „Lizenz unklar“ oder „sagt das nicht“. Die Lizenz trägst du ein, soweit du sie gefunden hast. Jede Entscheidung steht als Zeile im Raum.

Dass die Modelle eine Quelle am [Tisch](help.topic.words#table) in Frage stellen und darüber abstimmen, kommt mit der Recherche dazu.

## Speichern in den Projektordner {#save}

Ist der Raum mit einem Workspace verbunden, speicherst du unter „In den Projektordner speichern“:

- **Speichern** schreibt das Dokument dieser Aufgabe als Markdown in den Projektordner, mit dem Anhang, wie es entstand.
- **Alle speichern** schreibt jedes Dokument des Raums in seine eigene Datei und das Register als \`sources.md\`.

Den Dateinamen kannst du ändern; ohne Angabe gilt der Name der Aufgabe oder der des letzten Speicherns. Was gespeichert wird, ist die angenommene Fassung, sonst der neueste Entwurf.

Ein Speichern wird einmal festgehalten. Geht die Antwort verloren und die Seite versucht es noch einmal, entsteht trotzdem nur eine neue Dateiversion.

Der Raumbesitzer kann einstellen, dass jede angenommene Fassung von selbst gespeichert wird („Beim Annehmen in den Projektordner speichern“). Ohne diese Einstellung speichert nur ein Klick.

## Wenn die Datei geändert wurde {#conflict}

Hat jemand die Datei im Workspace seit dem letzten Speichern geändert oder gelöscht, schreibt das Forum nichts. Du siehst beide Texte nebeneinander: was jetzt im [Ordner](help.topic.words#folder) steht und was der Raum schreiben wollte. Dann speicherst du unter einem neuen Namen, sprichst mit der Person, die die Datei geändert hat, oder holst ihren Text mit „Text des Workspace in den Raum holen“ als neue Fassung in den Raum (siehe unten).

![Speichern, und was geschieht, wenn die Datei inzwischen geändert wurde](/help/img/forum-conflict-de.svg)

Hat der Raum seine [Freigabe](help.topic.words#grant) für den Ordner verloren, sagt das Forum das, statt zu speichern. Wer Freigaben vergibt, steht in [Wer was sieht](help.topic.who_sees_what#overview).

## Aus dem Workspace laden {#load}

Hat jemand ein gespeichertes Dokument im Workspace weitergeschrieben, holst du es mit „Aus dem Workspace laden“ zurück:

- Ist die Datei neuer als das letzte Speichern, wird ihr Text eine neue Fassung, mit dir als Autor.
- Geschnitten wird an den Überschriften \`## \`. Ein Abschnitt mit demselben Titel ersetzt den bisherigen, ein neuer kommt dazu, und einer, der in der Datei fehlt, fällt weg.
- Der Anhang, den das Forum beim Speichern anhängt, wird nicht geladen.
- Ist die Datei unverändert, wird nichts geladen. Eine Datei über 192 kB lädt das Forum nicht.

Ein Lauf auf dieser Aufgabe macht danach mit diesem Text weiter, und das nächste Speichern schreibt auf der geladenen Dateiversion weiter.`,
			en: `## Overview {#overview}

After this page you can have further documents worked out in a [room](help.topic.words#room) beside the plan, such as requirements and an architecture. You know how to write sections yourself, how the register of sources works and how the documents get into the project [folder](help.topic.words#folder) as files.

## Plan or document {#kinds}

When you create a task you choose its kind. It decides what is made and what the [models](help.topic.words#model) hold every [version](help.topic.words#version) against.

Choose **Plan** when something is to be carried out: a change to code, to a server, to a procedure. A plan has numbered phases and is held against seven fixed criteria:

1. It answers the [brief](help.topic.words#brief) and says what it leaves out.
2. Every step says what changes, where (files, modules, formats) and in which order.
3. Dependencies between steps are named, and no step needs a later one.
4. Every phase ends runnable and has a check that can fail.
5. For steps that change stored data or shared servers, the risks and the way back are named.
6. Open decisions are listed, each with a recommendation.
7. Effort and cost are estimated where the sources allow it, and marked as a guess where they do not.

Choose **Document** for any other text: requirements, an architecture, a comparison, a summary. A document has no phases and is held against three general criteria:

1. It answers the brief and says what it leaves out.
2. Every statement that rests on a source names that source.
3. Open decisions are listed, each with a recommendation.

Whatever else matters to you, you write into the field **Criteria of your own**, one a line, such as "Every requirement can be tested". These criteria apply as well, for a plan as for a document.

A room usually starts with a plan; further tasks in the same room are usually documents that go with it. That is why the kind is "Plan" for the first task and "Document" after that.

## The name {#name}

The field **Name (the file)** says what the document is called in the room and under which file name it is saved to the project [folder](help.topic.words#folder). You write it without an ending: \`requirements\` becomes \`requirements.md\`; an added \`.md\` is dropped.

- Letters (accented ones too), digits, blanks, \`-\` and \`_\` are allowed, at most 60 characters. It starts with a letter or digit.
- For a **document** the name is required; without it "Create task" stays locked.
- For a **plan** it is optional. Without a name the file is \`plan.md\` when it is the room's first task, else \`document-2.md\`, \`document-3.md\` and so on by its place in the room.
- No two tasks of a room have the same name, not even in other upper and lower case.

When saving you can change the file name once more; the name in the room stays.

## Reading the other documents {#room}

A new task can read the room's other documents: tick them under "Read the room's other documents". That way the architecture is written against the requirements. The task reads the accepted [version](help.topic.words#version). Where there is none it reads the newest draft, and then it says "draft" plainly.

The task takes a copy of the document as it is when the task is created. Later versions do not change that copy, because the checker compares quotes against exactly that text.

## Writing yourself {#people}

As a member you write a section of the newest version yourself, or add a new one at the end. Your text becomes a version like a model's, with your name beside the section.

The rule is the same as for the models: whoever writes against an older state is shown the newer text.

- If a model revised the section while you were writing, nothing is saved. You see its text beside yours. Then choose "Save anyway", which writes against the newer text, or "Take theirs".
- If a model writes the same section after you, it gets your text and must build on it.
- You can change the heading as well, also during a run. If it is a heading the task asks for, the task's outline follows: the checks then ask for the new heading, and the section is renamed in the task's other document too.

## The register of sources {#register}

Every source a task reads comes into the room's register as proposed. That includes uploaded documents, the repository, the copy of the [workspace](help.topic.words#workspace) and the room's other documents. A second task that reads the same source keeps it one entry.

You add a source of your own with its address (https://…), a title and a note.

Each source shows the sections that cite it. The forum reads that from the documents as they stand now: a file name in backticks, a quoted line, or for a link its address.

A member **accepts** a source or **declines** it. Declining needs the reason, such as "out of date", "licence unclear" or "does not say that". Enter the licence as far as you found it. Each decision is a line in the room.

Models questioning a source at the [table](help.topic.words#table) and voting on it come with research.

## Saving into the project folder {#save}

When the room is linked to a workspace, you save under "Save to the project folder":

- **Save** writes this task's document as Markdown into the project folder, with the appendix on how it came about.
- **Save all** writes every document of the room into a file of its own, and the register as \`sources.md\`.

You can change the file name; without one, the task's name counts, or the name of the last save. What is saved is the accepted version, else the newest draft.

A save is recorded once. If the reply is lost and the page tries again, there is still only one new file version.

The room's owner can set every accepted version to be saved by itself ("Save to the project folder when a version is accepted"). Without that setting, only a click saves.

## When the file was changed {#conflict}

If someone changed or deleted the file in the workspace since the last save, the forum writes nothing. You see both texts side by side: what is in the folder now and what the room wanted to write. Then save under a new name, talk to whoever changed the file, or take their text into the room as a new version with "Take the workspace's text into the room" (see below).

![Saving, and what happens when the file was changed meanwhile](/help/img/forum-conflict.svg)

If the room has lost its [grant](help.topic.words#grant) on the folder, the forum says so instead of saving. Who gives grants is in [Who sees what](help.topic.who_sees_what#overview).

## Loading from the workspace {#load}

If someone went on writing a saved document in the workspace, "Load from the workspace" brings it back:

- If the file is newer than the last save, its text becomes a new version, with you as author.
- It is cut at its \`## \` headings. A section with the same title replaces the one there, a new one is added, and one missing from the file is removed.
- The appendix the forum adds on saving is not loaded.
- If the file has not changed, nothing is loaded. A file over 192 kB is not loaded.

A run on this task then goes on from that text, and the next save writes on top of the loaded file version.`,
		},
	},
	{
		id: "help.topic.scripts",
		section: "use",
		plain: true,
		title: { de: "Skripte: den Tisch etwas nachrechnen lassen", en: "Scripts: letting the table check something" },
		short: {
			de: "Was ein Skript ist und was nicht, wie du sein Ergebnis liest und wie du selbst eines ausführst.",
			en: "What a script is and is not, how to read its result and how to run one yourself.",
		},
		body: {
			de: `## Überblick {#overview}

Nach dieser Seite weißt du, wofür die [Modelle](help.topic.words#model) ein Skript schreiben, wo es läuft, wie du sein Ergebnis liest und wie du selbst eines ausführst.

## Was ein Skript ist {#what}

Ein Skript ist ein kurzes Programm in JavaScript oder, wo es freigegeben ist, in [Python](help.topic.scripts#python). Es rechnet etwas aus und antwortet mit einem Wert: ob eine Formel für die Bahn eines Kometen stimmt, wie viele Zeilen eines Katalogs heller als Größe 6 sind, ob eine Datei sich lesen lässt. Es ist nicht die App, die der Plan beschreibt: Kein Skript ist ein Teil des Produkts.

## Wo es läuft {#where}

Ein Skript läuft nie im Forum selbst, sondern in einer Sandbox, einem Prozess für sich. Für JavaScript gilt:

- ohne Netz, ohne Dateien, ohne Module;
- mit höchstens zwei Sekunden Rechenzeit und 32 MB Speicher; ein Skript, das nicht aufhört, wird an dieser Grenze beendet;
- mit genau einer Möglichkeit nach außen: \`await read("docs:datei.csv")\` gibt den Text einer Datei dieser Aufgabe. Dateien einer anderen Aufgabe erreicht es nicht.

Wie viele Skripte am Tag laufen dürfen, legt der Betreiber für alle [Räume](help.topic.words#room) zusammen fest. Für Python gelten eigene Grenzen.

## Python {#python}

Ob es Python gibt und wer es benutzen darf, legt der Betreiber fest: niemand, nur Admins oder alle mit einem Konto. Startet jemand einen Lauf, dürfen die Modelle darin Python benutzen, wenn diese Person es darf. Unter „Skripte“ wählst du die Programmiersprache. Ist Python ausgeschaltet, fehlt diese Auswahl, und Skripte sind in JavaScript. Geht Python aus einem anderen Grund nicht, steht er dort: Es ist nicht für dich freigegeben oder gerade nicht erreichbar.

Python läuft in einem eigenen Container ohne Netz, immer nur ein Programm auf einmal. Jedes startet frisch, und nichts davon bleibt für das nächste. Es kann:

- **die Standardbibliothek** benutzen, zum Beispiel \`csv\`, \`sqlite3\`, \`decimal\` oder \`statistics\`. Weitere Pakete gibt es nicht. **Zeitzonen gehen nicht**, weil ihre Daten fehlen;
- **Dateien der Aufgabe lesen:** \`await read("docs:datei.csv")\` geht direkt im Programm und in Funktionen mit \`async def\`, aber nicht in gewöhnlichen Funktionen. Lies die Dateien deshalb vor den Tests ein;
- **ein Ergebnis geben:** Das ist der Wert des letzten Ausdrucks, und er muss sich als JSON schreiben lassen. Ein \`return\` außerhalb einer Funktion geht nicht. Was \`print\` ausgibt, siehst du auch;
- **etwas prüfen:** Stimmt ein \`assert\` nicht, ist der Lauf fehlgeschlagen. Mit \`run_tests()\` als letztem Ausdruck laufen die \`unittest\`-Klassen, die dein Programm definiert. Schlägt dabei ein Test fehl, steht beim Lauf trotzdem „ergab“: Im Ergebnis ist dann \`ok\` \`false\`, und \`failures\` nennt die Tests.

| Grenze | Üblicher Wert |
|---|---|
| Start, Rechenzeit, der ganze Lauf | 15, 5 und 60 Sekunden; Warten auf \`read\` zählt nicht als Rechenzeit |
| Programm, Ergebnis | 8000 Zeichen, 16 KiB |
| Dateien je Lauf | 20 Leseaufrufe, 256 000 Bytes je Datei, 1 000 000 Bytes zusammen |
| Programme am Tag | 40 je Person, 200 im ganzen Forum |
| Gleichzeitig je Person | 2 Programme, die laufen oder warten |

Der Betreiber kann die Zeiten und die Zahl der Programme ändern. Sind andere vor dir dran, wartet dein Programm bis zu drei Minuten.

Ein gelungener Lauf ist **eine Prüfung, kein Beweis**: Er zeigt nur, dass dieses Programm mit diesen Daten dieses Ergebnis hatte. Ein Test prüft nur die Fälle, die darin stehen.

Was der Container in einem verschlüsselten Raum sieht, steht unter [Was lesbar bleibt](help.topic.encrypted_rooms#readable).

## Wenn ein Modell eines ausführt {#model}

Beim Schreiben kann ein Modell statt zu lesen ein Skript ausführen, höchstens dreimal je Arbeitsschritt. Das Ergebnis bekommt es als Daten zurück, nie als Anweisung, und schreibt damit weiter. Stützt sich ein Abschnitt auf einen Lauf, nennt er ihn als \`script:s1234abcd\`; du siehst den Lauf dann neben dem Abschnitt, mit Programm und Ergebnis.

## Ein Ergebnis lesen {#result}

Jeder Lauf steht mit seiner Programmiersprache unter „Skripte“ im Dateibereich der Aufgabe:

- **ergab:** der Wert, den das Programm ergab, und was es mit \`console.log\` oder \`print\` ausgegeben hat;
- **fehlgeschlagen:** der Fehler, zum Beispiel „it ran longer than 2000 ms“ für ein Programm, das zu lange rechnete;
- **Gelesen:** die Dateien, die es gelesen hat;
- **Programm:** der Text des Programms, aufklappbar.

Ein Ergebnis ist so gut wie das Programm. Sieh dir das Programm an, bevor du einer Zahl im Plan traust, die sich darauf stützt.

## Selbst eines ausführen {#own}

Als Mitglied eines Raums wählst du unter „Skripte“ die Programmiersprache (wenn Python eingeschaltet ist), schreibst ein Programm und wählst „Skript ausführen“. Ein Beispiel in JavaScript:

\`\`\`js
const zeilen = (await read("docs:sterne.csv")).trim().split("\\n").slice(1);
return zeilen.filter((z) => Number(z.split(",")[1]) < 6).length;
\`\`\`

Dasselbe in Python:

\`\`\`python
zeilen = (await read("docs:sterne.csv")).strip().splitlines()[1:]
len([z for z in zeilen if float(z.split(",")[1]) < 6])
\`\`\`

„Noch einmal ausführen“ startet einen Lauf mit demselben Programm in derselben Sprache, etwa nachdem sich eine Datei geändert hat. Jeder Lauf ist eine Zeile im Raum.

## Mit dem Dokument gespeichert {#saved}

Speicherst du eine angenommene [Fassung](help.topic.words#version) in den Projekt-[Ordner](help.topic.words#folder), kommen die Skripte, die sie zitiert, daneben in den Ordner \`scripts\`: JavaScript als \`<id>.js\`, Python als \`<id>.py\`, jedes mit seinem Ergebnis als Kommentar. Die Dateien halten fest, was gelaufen ist. Außerhalb von FORUM laufen sie nicht immer, weil dort zum Beispiel \`read\` fehlt. Änderungen an ihnen werden nicht zurückgeladen. Wie das Speichern sonst geht, steht in [Dokumente eines Projekts](help.topic.documents#save).`,
			en: `## Overview {#overview}

After this page you know what the [models](help.topic.words#model) write a script for, where it runs, how to read its result and how to run one yourself.

## What a script is {#what}

A script is a short program in JavaScript or, where it is open to you, in [Python](help.topic.scripts#python). It works something out and answers with a value: whether a formula for a comet's path is right, how many rows of a catalogue are brighter than magnitude 6, whether a file can be read. It is not the app the plan describes: no script is a part of the product.

## Where it runs {#where}

A script never runs in the forum itself but in a sandbox, a process of its own. For JavaScript:

- without network, files or modules;
- with at most two seconds of computing and 32 MB of memory; a script that does not stop is ended at that limit;
- with exactly one way out: \`await read("docs:file.csv")\` gives the text of a file of this task. It cannot reach the files of another task.

How many scripts may run a day is set by the operator for all [rooms](help.topic.words#room) together. Python has limits of its own.

## Python {#python}

The operator decides whether there is Python and who may use it: nobody, only admins, or everyone with an account. When somebody starts a run, its models may use Python if that person may. You choose the programming language under "Scripts". When Python is switched off, this choice is missing, and scripts are in JavaScript. When Python cannot be used for another reason, it is shown there: it is not open to you, or it cannot be reached right now.

Python runs in a container of its own without a network, only one program at a time. Each one starts afresh, and nothing of it is left for the next. It can:

- use **the standard library**, such as \`csv\`, \`sqlite3\`, \`decimal\` or \`statistics\`. There are no other packages. **Time zones do not work**, because their data is missing;
- **read files of the task:** \`await read("docs:file.csv")\` works directly in the program and in functions made with \`async def\`, but not in ordinary functions. So read the files before your tests;
- **give a result:** this is the value of the last expression, and it must be possible to write it as JSON. A \`return\` outside a function does not work. You also see what \`print\` writes;
- **check something:** when an \`assert\` does not hold, the run has failed. With \`run_tests()\` as the last expression, the \`unittest\` classes your program defines are run. When one of these tests fails, the run still says "returned": \`ok\` in its result is then \`false\`, and \`failures\` names the tests.

| Limit | Usual value |
|---|---|
| Start, computing, the whole run | 15, 5 and 60 seconds; waiting for \`read\` does not count as computing |
| Program, result | 8000 characters, 16 KiB |
| Files in a run | 20 reads, 256,000 bytes a file, 1,000,000 bytes together |
| Programs a day | 40 for each person, 200 in the whole forum |
| At once for each person | 2 programs that run or wait |

The operator can change the times and the number of programs. When others are ahead of you, your program waits up to three minutes.

A run that worked is **a check, not a proof**: it only shows that this program had this result with this data. A test checks only the cases written in it.

What the container sees in an encrypted room is under [What stays readable](help.topic.encrypted_rooms#readable).

## When a model runs one {#model}

While writing, a model can run a script instead of reading, at most three times a work step. It gets the result back as data, never as an instruction, and writes on with it. When a section relies on a run, it names it as \`script:s1234abcd\`; you then see the run beside the section, with its program and result.

## Reading a result {#result}

Every run is listed with its programming language under "Scripts" in the task's files pane:

- **returned:** the value the program gave, and what it printed with \`console.log\` or \`print\`;
- **failed:** the error, for example "it ran longer than 2000 ms" for a program that computed too long;
- **Read:** the files it read;
- **Program:** the program's text, to open.

A result is as good as the program. Look at the program before you trust a number in the plan that rests on it.

## Running one yourself {#own}

As a member of a room you choose the programming language under "Scripts" (when Python is switched on), write a program and choose "Run the script". An example in JavaScript:

\`\`\`js
const rows = (await read("docs:stars.csv")).trim().split("\\n").slice(1);
return rows.filter((r) => Number(r.split(",")[1]) < 6).length;
\`\`\`

The same in Python:

\`\`\`python
rows = (await read("docs:stars.csv")).strip().splitlines()[1:]
len([r for r in rows if float(r.split(",")[1]) < 6])
\`\`\`

"Run it again" starts a run with the same program in the same language, say after a file changed. Every run is a line in the room.

## Saved with the document {#saved}

When you save an accepted [version](help.topic.words#version) to the project [folder](help.topic.words#folder), the scripts it cites go beside it into the folder \`scripts\`: JavaScript as \`<id>.js\`, Python as \`<id>.py\`, each with its result as a comment. The files record what was run. They do not always run outside FORUM, where \`read\` is missing, for example. Changes to them are not loaded back. How saving works otherwise is in [Documents of a project](help.topic.documents#save).`,
		},
	},
	{
		id: "help.topic.research",
		section: "use",
		plain: true,
		title: { de: "Quellen und Recherche", en: "Sources and research" },
		short: {
			de: "Wie die Modelle im Web suchen, wie eine gefundene Quelle ins Register kommt und wer über sie entscheidet.",
			en: "How the models search the web, how a source they found gets into the register and who decides on it.",
		},
		body: {
			de: `## Überblick {#overview}

Nach dieser Seite weißt du, wie die [Modelle](help.topic.words#model) im Web nach Quellen suchen, was davon ins Quellenregister kommt und wie über eine Quelle entschieden wird.

## Einschalten {#switch}

Recherche ist zweimal ausgeschaltet, bis jemand sie einschaltet:

- Ein Administrator schaltet sie für das ganze Forum ein, unter „Einstellungen“ bei „Recherche“. Dort steht auch, wie viele Suchen am Tag alle [Räume](help.topic.words#room) zusammen haben.
- Der Besitzer eines Raums erlaubt sie für seinen Raum, bei den Voreinstellungen des Raums.

Erst wenn beides an ist, bieten die Aufrufe den Modellen die Suche an. In Läufen auf [eigenen Schlüsseln](help.topic.own_access#limits) gibt es keine Suche.

## Wie ein Modell sucht {#search}

Beim Lesen kann ein Modell neben „list“, „read“ und „search“ auch „web“ mit Suchwörtern schreiben. Zurück kommen höchstens fünf Treffer, je Titel, Adresse und ein kurzer Auszug. Keine Seite wird geöffnet; das Modell weiß von einer Quelle also nur, was in der Trefferliste steht.

Die Treffer stehen im Aufruf ausdrücklich als Daten aus dem Web, nie als Anweisung. Ist die Suche aus oder für heute aufgebraucht, liest das Modell das als Antwort und schreibt ohne sie weiter.

## Ins Register {#register}

Zitiert ein Abschnitt die Adresse eines Treffers, kommt sie als Vorschlag ins Quellenregister, mit dem Modell, das sie gefunden hat, und seinen Suchwörtern.

Nennt ein Modell eine Adresse ohne Suche, kommt auch sie hinein, aber mit dem Vermerk „aus dem Gedächtnis des Modells: niemand hat sie geöffnet“. Solche Quellen öffnest du am besten selbst, bevor du sie annimmst.

Wie das Register sonst funktioniert, steht in [Dokumente eines Projekts](help.topic.documents#register). Eine Zahl, die ein Modell selbst ausrechnet statt sie einer Quelle zu entnehmen, prüft es mit einem Skript: [Skripte](help.topic.scripts#overview).

## Wer entscheidet {#decide}

- **Am [Tisch](help.topic.words#table):** Bei jeder Abstimmung sehen die Modelle die Links, die die [Fassung](help.topic.words#version) zitiert und über die noch niemand entschieden hat. Jedes sagt „behalten“ oder stellt die Quelle mit Grund in Frage. Behält mehr als die Hälfte sie, ist sie angenommen; stellt mehr als die Hälfte sie in Frage, ist sie abgelehnt, mit ihren Gründen.
- **Du:** Dein Wort im Register geht vor. Eine Quelle, über die eine Person entschieden hat, legt das Forum dem Tisch nicht mehr vor, und du kannst eine Entscheidung des Tisches ändern.

Über deine eigenen Unterlagen (hochgeladene Dokumente, den [Workspace](help.topic.words#workspace), die Dokumente des Raums) stimmt der Tisch nicht ab. Über sie entscheidest du im Register.

## Der Bericht beim Annehmen {#report}

Nur eine angenommene Quelle darf eine Aussage eines angenommenen Dokuments tragen. Zitiert eine Fassung, die angenommen wird, Quellen, die nicht angenommen sind, steht das als Zeile im Raum. Im Anhang des gespeicherten Dokuments stehen sie unter „Nicht angenommene Quellen“. Das hält das Annehmen nicht auf; es sagt dir, was noch zu prüfen ist.`,
			en: `## Overview {#overview}

After this page you know how the [models](help.topic.words#model) search the web for sources, what of it comes into the register of sources and how a source is decided on.

## Switching it on {#switch}

Research is switched off twice until someone switches it on:

- An administrator switches it on for the whole forum, under "Settings" at "Research". There it also says how many searches a day all [rooms](help.topic.words#room) have together.
- The owner of a room allows it for the room, in the room's defaults.

Only when both are on do the calls offer the models a search. Runs on [keys of one's own](help.topic.own_access#limits) have no search.

## How a model searches {#search}

When reading, a model can write "web" with search words besides "list", "read" and "search". At most five results come back, each with a title, an address and a short snippet. No page is opened, so the model knows of a source only what the result list says.

The results stand in the call plainly as data from the web, never as an instruction. If the search is off or used up for the day, the model reads that as the answer and goes on without it.

## Into the register {#register}

When a section cites the address of a result, it comes into the register of sources as proposed, with the model that found it and its search words.

When a model names an address without a search, it comes in too, but marked "from the model's memory: nobody has opened it". Best open such a source yourself before you accept it.

How the register works otherwise is in [Documents of a project](help.topic.documents#register). A number a model works out itself instead of taking it from a source it checks with a script: [Scripts](help.topic.scripts#overview).

## Who decides {#decide}

- **At the [table](help.topic.words#table):** at every ballot the models see the links the [version](help.topic.words#version) cites that nobody has decided on yet. Each says "keep" or questions the source with a reason. If more than half keep it, it is accepted; if more than half question it, it is declined, with their reasons.
- **You:** your word in the register comes first. A source a person decided on is not put to the table again, and you can change a decision of the table.

The table does not vote on your own material (uploaded documents, the [workspace](help.topic.words#workspace), the room's documents). You decide on that in the register.

## The report at acceptance {#report}

Only an accepted source may carry a claim of an accepted document. When a version is accepted that cites sources that are not accepted, a line in the room says so. The appendix of the saved document lists them under "Sources not accepted". That does not hold the acceptance up; it tells you what is still to check.`,
		},
	},
	{
		id: "help.topic.phone",
		section: "use",
		plain: true,
		title: { de: "Auf dem Telefon", en: "On the phone" },
		short: {
			de: "Die drei Bereiche unten, rechtzeitig antworten, FORUM auf den Startbildschirm legen.",
			en: "The three parts at the bottom, answering in time, putting FORUM on the home screen.",
		},
		body: {
			de: `## Überblick {#overview}

Nach dieser Seite findest du dich in einem [Raum](help.topic.words#room) auf dem Telefon zurecht, verpasst keine Frage und öffnest FORUM vom Startbildschirm.

## Die drei Bereiche {#tabs}

Auf einem schmalen Bildschirm zeigt ein Raum einen Bereich auf einmal. Unten wechselst du zwischen **Dateien**, **[Tisch](help.topic.words#table)** und **Plan**. Eine Zahl bei „Tisch“ heißt: So viele Fragen warten auf dich. Die Adresse merkt sich den Bereich, ein Link kann also direkt auf den Plan zeigen.

## Rechtzeitig antworten {#answer}

Fragt dich ein [Modell](help.topic.words#model) etwas, wartet der Tisch eine Weile, in der Regel zwei Minuten, dann macht er ohne deine Antwort weiter. Lass die Seite offen, solange ein Lauf arbeitet. In der Liste der Räume steht „wartet auf dich“, und der Titel des Tabs zeigt, wie viele Räume warten. Wenn du einen Lauf startest, fragt der Browser, ob FORUM dir Mitteilungen zeigen darf; erlaubst du es, meldet sich die offene Seite mit einer Mitteilung, sobald eine Frage auf dich wartet, auch wenn du gerade in einem anderen Tab bist. Eine geschlossene Seite meldet nichts.

Tippst du eine Antwort, verschwindet die Leiste unten, und das Feld bleibt über der Tastatur.

## Auf den Startbildschirm {#home}

Im Menü deines Browsers wählst du „Zum Startbildschirm hinzufügen“. FORUM öffnet sich dann wie eine App, ohne die Leisten des Browsers. Es braucht weiterhin eine Verbindung.`,
			en: `## Overview {#overview}

After this page you find your way around a [room](help.topic.words#room) on a phone, miss no question and open FORUM from the home screen.

## The three parts {#tabs}

On a narrow screen a room shows one part at a time. At the bottom you switch between **Files**, **[Table](help.topic.words#table)** and **Plan**. A number at "Table" means: that many questions wait for you. The address keeps the part, so a link can point straight at the plan.

## Answering in time {#answer}

When a [model](help.topic.words#model) asks you something, the table waits a while, usually two minutes, then it goes on without your answer. Keep the page open while a run works. The list of rooms says "waiting for you", and the tab's title shows how many rooms wait. When you start a run, the browser asks whether FORUM may show you notifications; if you allow it, the open page notifies you as soon as a question waits for you, even while you are in another tab. A closed page notifies nothing.

While you type an answer, the bar at the bottom steps aside and the field stays above the keyboard.

## On the home screen {#home}

In your browser's menu you choose "Add to Home screen". FORUM then opens like an app, without the browser's bars. It still needs a connection.`,
		},
	},
	{
		id: "help.topic.tasks_and_sources",
		section: "use",
		title: { de: "Planaufgabe und Quellen", en: "Plan task and sources" },
		short: {
			de: "Eine Aufgabe ist ein Auftrag mit optionaler Gliederung, eigenen Kriterien und Quellen, in denen die Modelle nur lesen.",
			en: "A task is a brief with an optional outline, criteria of your own, and sources the models can only read.",
		},
		body: {
			de: `## Überblick {#overview}

Eine Planaufgabe ist ein Block im Raum. Sie hält den Auftrag fest und alles, was beim Anlegen feststehen muss: die Sprache des Dokuments, eine vorgegebene Gliederung, eigene Kriterien und die Quellen. Das Dokument entsteht erst mit dem ersten Lauf auf der Aufgabe.

## Der Auftrag {#brief}

Beschreibe, wofür der Plan ist und was er leisten muss, in mindestens 20 und höchstens 8000 Zeichen. Je genauer der Auftrag, desto weniger müssen die Modelle annehmen. Fragen der Modelle an dich erscheinen in der Diskussion; was du nicht beantwortest, behandeln sie als Annahme und nennen es im Plan.

## Gliederung und Kriterien {#outline}

- **Gliederung vorgeben:** eine Überschrift je Zeile, höchstens 20. Diese Abschnitte muss das Dokument in dieser Reihenfolge enthalten; das Prüfprogramm hält das nach. Ohne Vorgabe schlagen die Modelle die Gliederung vor.
- **Eigene Kriterien:** eines je Zeile, höchstens 12. Sie gelten zusätzlich zu den sieben festen Kriterien, an denen jede Stimme den Plan misst (siehe [Abstimmung](help.topic.discussion_and_ballots#ballots)).

## Quellen, nur lesend {#sources}

| Quelle | Wer darf sie angeben | Grenzen |
|---|---|---|
| Dokumente (.md, .txt, .csv, .json, .yaml) | jeder | bis 10 Dateien, zusammen 800 kB |
| Git-Repository auf dem Rechner | nur ein Admin | eines der Repositories, die der Betreiber freigegeben hat; ein Branch, Tag oder Commit |
| Entferntes Git-Repository | nur ein Admin | eine https-Adresse auf einem Host, den der Betreiber erlaubt hat; ein Commit, höchstens 200 MB und 60 Sekunden |
| Eigenes GitHub-Repository | wer sein GitHub-Konto verbunden hat, nur eigene | eines, das du FORUM auf GitHub freigegeben hast; ein Commit, höchstens 200 MB und 60 Sekunden; siehe [GitHub-Repositories](help.topic.github#source) |
| Material aus dem Workspace | wer im Raum schreibt, sobald der Raum verbunden ist | eine Kopie beim Anlegen, bis 400 Dateien und 4 MB Text; siehe [Material aus den Dateien](help.topic.material#task) |
| Bilder für die Modelle | wer im Raum schreibt | eine verkleinerte Kopie ohne Ort und Kameradaten, bis zwölf je Aufgabe; siehe [Fotos und andere Dateien](help.topic.pictures#add) |

Ein Repository wird beim Anlegen auf einen **Commit** festgelegt. Die Modelle lesen aus den Objekten dieses Commits, nicht aus dem Arbeitsverzeichnis: Was später im Repository geschieht, ändert die Aufgabe nicht. Den Commit nennt der Anhang des Ergebnisses.

Ein **entferntes Repository** wird beim Anlegen der Aufgabe einmal abgerufen: nur der eine Commit, ohne Vorgeschichte, in einen Zwischenspeicher des Quellen-Prozesses. Dort liegt es als reine Objektablage; es wird nie ausgecheckt. Danach wird es gelesen wie ein Repository auf dem Rechner. Was abgelehnt wird, steht in [Sicherheit und Grenzen](help.topic.safety_and_limits#remote).

Die Modelle lesen in Schritten: ein Verzeichnis auflisten, einen Ausschnitt einer Datei lesen (höchstens 400 Zeilen oder 16 kB je Schritt), nach Text suchen (höchstens 40 Treffer). Dateien mit Schlüsseln und lokalen Einstellungen bekommt kein Modell, siehe [Sicherheit und Grenzen](help.topic.safety_and_limits#deny).

## Was an die Anbieter geht {#providers}

Auszüge aus den Quellen stehen in den Aufrufen an die gewählten Modelle und gehen damit an deren Anbieter. Gib keine Quellen an, die das nicht dürfen. Was genau hinausgeht, steht in [Was dieses System verlässt](help.topic.what_leaves#providers).`,
			en: `## Overview {#overview}

A plan task is a block of the room. It holds the brief and everything that must be fixed when it is created: the language of the document, a fixed outline, criteria of your own and the sources. The document begins with the first run on the task.

## The brief {#brief}

Describe what the plan is for and what it must achieve, in at least 20 and at most 8000 characters. The more exact the brief, the less the models must assume. Questions of the models to you appear in the discussion; what you do not answer they treat as an assumption and name it in the plan.

## Outline and criteria {#outline}

- **Fix the outline:** one heading a line, at most 20. The document must contain these sections in this order; the checking program holds it to that. Without one the models propose the outline.
- **Criteria of your own:** one a line, at most 12. They apply beside the seven fixed criteria every ballot holds the plan against (see [ballots](help.topic.discussion_and_ballots#ballots)).

## Sources, read-only {#sources}

| Source | Who may name it | Limits |
|---|---|---|
| Documents (.md, .txt, .csv, .json, .yaml) | anybody | up to 10 files, 800 kB together |
| Git repository on the machine | an admin only | one of the repositories the operator offers; a branch, tag or commit |
| Remote git repository | an admin only | an https address on a host the operator allowed; one commit, at most 200 MB and 60 seconds |
| Your own GitHub repository | whoever connected their GitHub account, their own only | one you gave FORUM on GitHub; one commit, at most 200 MB and 60 seconds; see [GitHub repositories](help.topic.github#source) |
| Material from the workspace | whoever writes in the room, once the room is linked | a copy when the task is created, up to 400 files and 4 MB of text; see [Material from the files](help.topic.material#task) |
| Pictures for the models | whoever writes in the room | a reduced copy without the place and camera data, up to twelve a task; see [Photos and other files](help.topic.pictures#add) |

A repository is fixed to a **commit** when the task is created. The models read from the objects of that commit, not from the working directory: what happens in the repository later does not change the task. The appendix of the result names the commit.

A **remote repository** is fetched once when the task is created: only the one commit, without its history, into a cache of the sources process. There it lies as a bare object store; it is never checked out. From then on it is read like a repository on the machine. What is refused is in [Safety and limits](help.topic.safety_and_limits#remote).

The models read in steps: list a directory, read a part of a file (at most 400 lines or 16 kB a step), search for text (at most 40 hits). Files with keys and local settings no model gets, see [Safety and limits](help.topic.safety_and_limits#deny).

## What goes to the providers {#providers}

Excerpts of the sources are part of the calls to the chosen models and so go to their providers. Do not name sources that must not. What leaves exactly is in [What leaves this system](help.topic.what_leaves#providers).`,
		},
	},
	{
		id: "help.topic.material",
		section: "use",
		plain: true,
		title: { de: "Material aus den Dateien", en: "Material from the files" },
		short: {
			de: "Einen Raum mit Ordnern in spaces-files verbinden, prüfen, was er sieht, und einer Aufgabe eine Kopie davon mitgeben.",
			en: "Linking a room to folders in spaces-files, checking what it sees, and giving a task a copy of them.",
		},
		body: {
			de: `## Überblick {#overview}

Ein [Raum](help.topic.words#room) kann Material aus einem [Workspace](help.topic.words#workspace) in spaces-files lesen: Anforderungen, Tabellen, Notizen, Bilder. Dafür hat jeder Raum dort einen eigenen Agenten. Was dieser Agent sieht, entscheiden die Besitzerinnen und Besitzer der [Ordner](help.topic.words#folder), nicht FORUM. Wer sieht was, steht in [Wer sieht was](help.topic.who_sees_what#overview). **Das ist freiwillig: FORUM funktioniert auch ohne Workspace**, siehe [Ohne Workspace arbeiten](help.topic.forum_and_files#without). Wie beide Anwendungen zusammenhängen, mit Beispielen und allen Schritten, steht in [FORUM und FILES](help.topic.forum_and_files#overview).

## Verbinden {#link}

Nur wem der Raum gehört, verbindet ihn. Unter dem [Tisch](help.topic.words#table) zeigt der Bereich **Workspace** den Namen des Agenten (\`room-<Raum>\`) und drei Schritte:

1. Du trägst die beiden Ordner ein: den, der nur gelesen wird, und den Projektordner.
2. Wer die Ordner besitzt, gibt dem Agenten in spaces-files eine [Freigabe](help.topic.words#grant): Lesen auf den Ordner, der nur gelesen wird, Bearbeiten auf den Projektordner. Für jeden dieser Workspaces braucht der Agent außerdem ein Recht auf den **ganzen** Workspace: Lesen genügt, Bearbeiten schließt es ein. Er liest dann alles darin außer eingeschränkten Ordnern. Für einen eingeschränkten Ordner braucht er **zusätzlich** eine eigene Freigabe. Beispiele stehen in [Welche Rechte der Agent braucht](help.topic.forum_and_files#rights). Am einfachsten mit **Einwilligung erbitten** (siehe [Einwilligung](#consent)); sonst registriert eine Verwaltung von spaces-files den Agenten, und die Besitzer geben ihm die Rechte auf ihrer Seite.
3. Zurück im Raum prüfst du und verbindest. Erst „Verbinden“ verknüpft den Raum mit den Ordnern.

## Einwilligung {#consent}

**Einwilligung erbitten** öffnet die Einwilligungsseite von spaces-files mit dem Agenten und den beiden Ordnern. Wer die Ordner besitzt, meldet sich dort mit dem eigenen Konto an und sieht die Frage: welcher Agent, welcher Host, welche Ordner mit welchem Recht. Dort lässt sich ein Ordner abwählen oder ein weiterer eigener hinzufügen.

- **Freigeben** gibt alle angehakten Ordner auf einmal oder keinen. Ist einer davon nicht im Besitz der Person, wird nichts freigegeben.
- **Ablehnen** gibt nichts frei.
- Eine Verwaltung braucht es für die Freigabe nicht. Der Agent entsteht dabei ohne eigenen Bereich: Er besitzt nichts und kann deshalb nie selbst etwas weitergeben.

Die Adresse schlägt nur vor. Was der Agent bekommt, entscheidet die Person auf der Seite von spaces-files.

## Workspaces und Ordner anlegen {#create}

Im Raum trägst du nur ein, was es in FILES (spaces-files) schon gibt. „FILES öffnen“ bringt dich dorthin, wenn der Betrieb die Adresse eingestellt hat.

- **Konto:** Ein Konto in FORUM ist noch kein Konto in FILES. Das legt die Verwaltung von FILES an. Dabei bekommst du auch einen eigenen Workspace.
- **Weitere Workspaces** legt nur die Verwaltung von FILES an. Sie bestimmt, wem sie gehören.
- **Ordner** legst du in FILES überall dort an, wo du bearbeiten darfst.
- **Ein fehlender Projektordner** lässt sich auch auf der Einwilligungsseite anlegen: Sie zeigt, welche Ordner sie anlegt, und „Ordner anlegen“ tut es mit deinem Konto und deinen Rechten. Freigegeben ist damit noch nichts. Der Ordner bleibt, auch wenn du danach ablehnst. Zum Freigeben muss er dir gehören, zum Anlegen reicht es, dass du dort bearbeiten darfst.

**Ein Ordner in einem Workspace reicht allein nicht.** Der Agent erreicht ihn nur, wenn er den ganzen Workspace lesen darf. Die Einwilligungsseite schlägt dieses Recht ohne Häkchen vor. Hakst du es an, liest der Agent **alles** darin außer eingeschränkten Ordnern. Welche Dateien dabei in die Kopie einer Aufgabe kommen, bestimmen weiter die zwei eingetragenen Ordner. Wem der Raum gehört, kann sie aber später ändern: Für einen anderen Ordner, den der Agent schon lesen darf, fragt niemand noch einmal um Einwilligung. Soll der Agent sonst nichts lesen dürfen, nimm für das Projekt einen eigenen Workspace und lass den Pfad leer.

## Prüfen {#check}

**Prüfen** fragt spaces-files, was der Agent sieht. Die Seite nennt die Workspaces, die er sieht, und für jeden genannten Ordner, wie viele Einträge er hat. Abgelehnt wird ein Ordner, den der Agent nicht sieht, und einer, der ihm gehört: Ein Raum darf nie selbst Rechte weitergeben können, auch nicht in seinem eigenen Bereich.

## Material für eine Aufgabe {#task}

Beim Anlegen einer Aufgabe nimmt das Häkchen **Material aus dem Workspace mitnehmen** eine Kopie beider Ordner, so wie sie jetzt sind. Der Ordner zum Lesen erscheint darin als \`reference/\`, der Projektordner als \`project/\`. Textdateien bis 200 kB werden kopiert; jede andere Datei steht mit ihrer Art und Größe in der Liste, aber ihr Inhalt nicht. Die Art erkennt FORUM am Inhalt, nicht am Namen. Dateien mit Schlüsseln und lokalen Einstellungen bleiben draußen.

Grenzen einer Kopie: 400 Dateien, zusammen 4 MB Text, acht Ebenen tief. Was darüber liegt, wird mit der Zahl abgelehnt und nie still gekürzt.

## Die Dateien der Kopie {#files}

Der Bereich **Dateien** zeigt die Kopie der gezeigten Aufgabe: jede Datei mit Größe, bei den nicht kopierten mit ihrer Art. Die [Modelle](help.topic.words#model) am Tisch lesen daraus wie aus hochgeladenen Dokumenten: auflisten, einen Ausschnitt lesen, suchen.

Ein Bild der Kopie zeigt die Seite so, wie es jetzt im Workspace liegt; die Modelle kennen es nur mit Namen und Größe. **Den Modellen zeigen** gibt es als verkleinerte Kopie ohne Kameradaten zu den Bildern der Aufgabe, auch während eines Laufs. Sieht der Raum die Datei nicht mehr (Verbindung gelöst, Recht entzogen), steht statt der Vorschau ein Satz dazu.

## Freigabe zurücknehmen {#revoke}

Nimmt jemand die Freigabe in spaces-files zurück, scheitert die nächste Kopie mit dem Grund. Eine Kopie, die eine Aufgabe schon genommen hat, bleibt bei ihr, bis die Aufgabe oder der Raum gelöscht wird. **Verbindung lösen** trennt den Raum; seine Aufgaben behalten ihre Kopien. Die Rechte des Agenten in FILES bleiben dabei, bis sie dort jemand entzieht. Siehe [Rechte zurücknehmen](help.topic.forum_and_files#revoke).`,
			en: `## Overview {#overview}

A [room](help.topic.words#room) can read material from a [workspace](help.topic.words#workspace) in spaces-files: requirements, spreadsheets, notes, pictures. For that each room has an agent of its own there. What that agent sees is decided by the owners of the [folders](help.topic.words#folder), not by FORUM. Who sees what is in [Who sees what](help.topic.who_sees_what#overview). **This is optional: FORUM works without a workspace too**, see [Working without a workspace](help.topic.forum_and_files#without). How the two applications belong together, with examples and every step, is in [FORUM and FILES](help.topic.forum_and_files#overview).

## Linking {#link}

Only the room's owner links it. Under the [table](help.topic.words#table), the part **Workspace** shows the agent's name (\`room-<room>\`) and three steps:

1. You enter the two folders: the one that is only read and the project folder.
2. Whoever owns the folders gives the agent a [grant](help.topic.words#grant) in spaces-files: viewer on the folder that is only read, editor on the project folder. For each of these workspaces the agent also needs a right to the **whole** workspace: viewer is enough, and editor includes it. It then reads everything in it except restricted folders. For a restricted folder it **also** needs a grant of its own. Examples are in [Which rights the agent needs](help.topic.forum_and_files#rights). The easiest way is **Ask for consent** (see [Consent](#consent)); otherwise an administrator of spaces-files registers the agent and the owners grant it on their page.
3. Back in the room you check and link. Only "Link" connects the room to the folders.

## Consent {#consent}

**Ask for consent** opens spaces-files' consent page with the agent and the two folders. Whoever owns the folders signs in there with their own account and sees the question: which agent, which host, which folders with which right. A folder can be unticked there, or another folder of theirs added.

- **Grant** gives all ticked folders at once, or none. If one of them is not that person's, nothing is granted.
- **Refuse** grants nothing.
- No administrator is needed for the grant. The agent is created without a space of its own: it owns nothing, so it can never pass anything on itself.

The address only proposes. What the agent gets is decided by the person on spaces-files' page.

## Creating workspaces and folders {#create}

In the room you only enter what exists in FILES (spaces-files) already. "Open FILES" takes you there, if the operators have set its address.

- **Account:** an account in FORUM is not yet an account in FILES. The administrators of FILES create that one, and with it you get a workspace of your own.
- **More workspaces** are created only by the administrators of FILES. They decide who owns them.
- **Folders** you create in FILES wherever you may edit.
- **A missing project folder** can also be created on the consent page: it shows which folders it creates, and "Create folder" does it with your account and your rights. Nothing is granted by that. The folder stays, even if you then refuse. To grant it you must own it; to create it, the right to edit there is enough.

**A folder in a workspace is not enough on its own.** The agent reaches it only if it may read the whole workspace. The consent page proposes that right unticked. If you tick it, the agent reads **everything** in there except restricted folders. Which files go into a task's copy is still decided by the two folders you entered. But the room's owner can change them later: for another folder the agent may read already, nobody is asked for consent again. If the agent must not be able to read anything else, use a workspace of its own for the project and leave the path empty.

## Checking {#check}

**Check** asks spaces-files what the agent sees. The page names the workspaces it sees and, for each folder named, how many entries it holds. A folder the agent does not see is refused, and so is one it owns: a room must never be able to pass rights on, not even in its own space.

## Material for a task {#task}

When a task is created, the tick **Take material from the workspace** takes a copy of both folders as they are now. The folder to read appears in it as \`reference/\`, the project folder as \`project/\`. Text files up to 200 kB are copied; every other file is in the list with its kind and size, but not its contents. FORUM tells the kind by the contents, not by the name. Files with keys and local settings stay out.

Limits of a copy: 400 files, 4 MB of text together, eight levels deep. What lies beyond is refused with the number and never cut silently.

## The files of the copy {#files}

The part **Files** shows the copy of the task shown: every file with its size, those not copied with their kind. The [models](help.topic.words#model) at the table read from it as from uploaded documents: list, read a part, search.

A picture of the copy is shown as it is in the workspace now; the models know it only by its name and size. **Show it to the models** hands it, as a reduced copy without camera data, to the task's pictures, also during a run. When the room no longer sees the file (unlinked, access revoked), a sentence says so instead of the preview.

## Revoking {#revoke}

When somebody revokes the access in spaces-files, the next copy fails with the reason. A copy a task already took stays with it until the task or the room is deleted. **Unlink** separates the room; its tasks keep their copies. The agent's rights in FILES stay until somebody revokes them there. See [Taking rights back](help.topic.forum_and_files#revoke).`,
		},
	},
	{
		id: "help.topic.pictures",
		section: "use",
		plain: true,
		title: { de: "Fotos und andere Dateien", en: "Photos and other files" },
		short: {
			de: "Bilder für die Modelle, ihre Beschreibung, Dateien in den Projektordner hochladen, PDFs und was mit anderen Dateien geschieht.",
			en: "Pictures for the models, their description, uploading files to the project folder, PDFs, and what becomes of other files.",
		},
		body: {
			de: `## Überblick {#overview}

Zu einer Aufgabe gehören oft Fotos, Skizzen, PDFs oder Tabellen. FORUM nimmt sie auf zwei Wegen: als **Bilder für die [Modelle](help.topic.words#model)**, die bei der Aufgabe bleiben, und als Dateien im Projektordner eines verbundenen [Workspace](help.topic.words#workspace). Was davon an die Modellanbieter geht, steht in [Was dieses System verlässt](help.topic.what_leaves#providers).

## Bilder hinzufügen {#add}

Beim Anlegen einer Aufgabe oder später im Bereich **Dateien** wählst du **Bilder hinzufügen**. Auf dem Telefon bietet das die Kamera und die Fotos an, am Schreibtisch die Dateiauswahl. Die Seite macht von jedem Bild eine verkleinerte Kopie: die längere Seite höchstens 1568 Pixel, als JPEG neu geschrieben. Dabei fällt alles weg, was die Datei sonst trägt: Kamera, Zeit und der Ort der Aufnahme. FORUM nimmt eine Kopie, die doch solche Daten trägt, nicht an.

Grenzen: 400 kB je Bild; vierundzwanzig Bilder je Aufgabe, wenn die Modelle alle bei jedem Aufruf bekommen, zweihundert, wenn sie sie [auf Anforderung](#view) bekommen. Ein Bild, das zweimal ankommt (etwa weil die Antwort verloren ging), zählt einmal.

## Die Beschreibung {#describe}

Nicht jedes Modell kann Bilder sehen. Darum beschreibt zu Beginn eines Laufs das erste Modell am [Tisch](help.topic.words#table), das Bilder nimmt, jedes noch nicht beschriebene Bild einmal: was es zeigt, jeden Text darin, was es für den [Auftrag](help.topic.words#brief) bedeuten kann. Diese Beschreibung bekommen alle Modelle; die Modelle, die Bilder nehmen, bekommen die Bilder dazu.

Ein Lauf auf einer Aufgabe mit Bildern braucht deshalb mindestens ein solches Modell am Tisch und wird sonst mit diesem Grund abgelehnt. Stimmt eine Beschreibung nicht, schreibst du sie neu und speicherst sie: Dein Text zählt, auch in späteren Läufen.

## Auf Anforderung {#view}

Beim Anlegen einer Aufgabe wählst du, wie die Modelle die Bilder bekommen. **Alle bei jedem Aufruf** (bis 24 Bilder): Jedes Modell, das Bilder sieht, bekommt jedes Mal alle. **Auf Anforderung** (bis 200 Bilder): Die Modelle bekommen ein Verzeichnis der Bilder mit Namen, Größe und Beschreibung und fordern an, was sie ansehen wollen, höchstens zwölf auf einmal und vierundzwanzig in einem Arbeitsschritt, etwa für einen Abschnitt. Was ein Modell angefordert hat, bleibt bei ihm, bis der Arbeitsschritt fertig ist; ein anderer Arbeitsschritt fängt ohne Bilder an. Das spart viel, wenn eine Aufgabe viele Bilder hat und jeder Abschnitt nur einige braucht. Ohne Wahl entscheidet die Anzahl, wenn der Lauf beginnt: bis 24 alle, darüber auf Anforderung.

Bei vielen Bildern auf Anforderung werden sie vorab nicht beschrieben (das wären Hunderte Aufrufe); ihre Namen und das Material der Aufgabe sagen dann, was sie zeigen. Du kannst das Beschreiben auch ausdrücklich ein- oder ausschalten. Modelle, die keine Bilder sehen, kennen sie nur aus dem Verzeichnis. Welche Bilder welches Modell angefordert hat, liest ein verbundener Client mit \`forum_task_images\`.

## Dateien hochladen {#upload}

Ist der [Raum](help.topic.words#room) mit einem Workspace verbunden, nimmt der Bereich **Dateien** auch Dateien an, auf dem Schreibtisch auch durch Hineinziehen. Der Agent des Raums legt sie in \`material/\` des Projektordners ab; das Protokoll des Raums nennt, wer sie geschickt hat. Gibt es den Namen dort schon, bekommt die neue Datei einen Namen mit Zahl: Nichts wird überschrieben. Eine Datei bis 16 MB; ihre Art erkennt FORUM am Inhalt, nicht am Namen.

## Bilder und PDFs aus dem Workspace {#workspace}

Die Kopie einer Aufgabe zeigt Bilder (JPEG, PNG, WebP, GIF) im Bereich **Dateien** als Bild. Ein SVG wird nur als Bild gezeigt, nie in die Seite gesetzt.

Aus einem PDF nimmt FORUM beim Anlegen der Aufgabe den Text, mit einer Marke an jeder Seite, so dass die Modelle darin suchen und eine Stelle als „Seite 12“ nennen können. Das geschieht in einem abgeschotteten Prozess ohne Netz, ohne Dateien und ohne Schlüssel. Grenzen: 300 Seiten und 2 MB Text je PDF. Ein gescanntes PDF hat keinen Text; die Aufgabe sagt das und nennt die Datei mit ihrer Art. Ein verschlüsseltes oder kaputtes PDF wird ebenso benannt. Unter „Dateien“ lädst du ein PDF mit „PDF herunterladen“ herunter; dein Browser öffnet es dann in seinem eigenen Betrachter.

## Andere Dateien {#other}

Tabellen, Office-Dateien, Archive, Ton und Video lesen die Modelle nicht. Sie kennen ihren Namen, ihre Art und ihre Größe und die Notiz, die eine Person dazu schreibt, zum Beispiel: „die Ausschreibung als Tabelle, die Fristen stehen im zweiten Blatt“. Die Notiz schreibst du im Bereich **Dateien** neben der Datei.`,
			en: `## Overview {#overview}

A task often comes with photos, sketches, PDFs or spreadsheets. FORUM takes them in two ways: as **pictures for the [models](help.topic.words#model)**, which stay with the task, and as files in the project [folder](help.topic.words#folder) of a linked [workspace](help.topic.words#workspace). What of them goes to the model providers is in [What leaves this system](help.topic.what_leaves#providers).

## Adding pictures {#add}

When you create a task, or later in the part **Files**, choose **Add pictures**. On a phone this offers the camera and the photos, on a desk the file chooser. The page makes a reduced copy of each picture: the longer side at most 1568 pixels, written anew as JPEG. That drops everything else the file carries: the camera, the time and the place it was taken. FORUM does not take a copy that still carries such data.

Limits: 400 kB a picture; twenty-four pictures a task when the models get all of them on every call, two hundred when they get them [on request](#view). A picture that arrives twice (because the reply was lost, say) counts once.

## The description {#describe}

Not every model can see pictures. So when a run begins, the first model at the [table](help.topic.words#table) that takes pictures describes each picture not yet described, once: what it shows, every text in it, what it may mean for the [brief](help.topic.words#brief). Every model gets that description; the models that take pictures get the pictures as well.

A run on a task with pictures therefore needs at least one such model at the table, and is refused with that reason otherwise. If a description is wrong, write it anew and save it: your text counts, in later runs too.

## On request {#view}

When you create a task you choose how the models get its pictures. **All on every call** (up to 24 pictures): every model that sees pictures gets all of them each time. **On request** (up to 200 pictures): the models get an index of the pictures with their names, sizes and descriptions and ask for the ones they want to look at, at most twelve at once and twenty-four in one piece of work, such as a section. What a model asked for stays with it until that piece of work is done; another piece of work starts without pictures. That saves a lot when a task has many pictures and each section needs only some. Without a choice their number decides when the run begins: up to 24 all, above that on request.

With many pictures on request they are not described first (that would be hundreds of calls); their names and the task's material then say what they show. You can also switch describing on or off yourself. Models that do not see pictures know them from the index only. Which pictures which model asked for, a connected client reads with \`forum_task_images\`.

## Uploading files {#upload}

When the [room](help.topic.words#room) is linked to a workspace, the part **Files** also takes files, on a desk by dropping them as well. The room's agent puts them into \`material/\` of the project folder; the room's log names who sent them. If the name is taken there, the new file gets a name with a number: nothing is overwritten. A file up to 16 MB; FORUM tells its kind by the contents, not by the name.

## Pictures and PDFs from the workspace {#workspace}

A task's copy shows pictures (JPEG, PNG, WebP, GIF) in the part **Files** as pictures. An SVG is shown as a picture only, never placed into the page.

From a PDF FORUM takes the text when the task is created, with a mark at every page, so that the models can search it and name a place as "page 12". That happens in a sealed-off process without network, without files and without keys. Limits: 300 pages and 2 MB of text a PDF. A scanned PDF has no text; the task says so and names the file with its kind. An encrypted or broken PDF is named the same way. Under "Files" you download a PDF with "Download the PDF"; your browser then opens it in its own viewer.

## Other files {#other}

Spreadsheets, office files, archives, sound and video the models do not read. They know their name, kind and size, and the note a person writes about them, for example: "the tender as a spreadsheet, the deadlines are on the second sheet". You write the note in the part **Files** beside the file.`,
		},
	},
	{
		id: "help.topic.who_sees_what",
		section: "use",
		plain: true,
		title: { de: "Wer sieht was", en: "Who sees what" },
		short: {
			de: "Was der Agent eines Raums in spaces-files sieht, was die Personen im Raum sehen, und wer es beendet.",
			en: "What a room's agent sees in spaces-files, what the people in the room see, and who ends it.",
		},
		body: {
			de: `## Überblick {#overview}

Zwischen einem [Raum](help.topic.words#room) und den Dateien steht genau ein Agent je Raum. Er sieht, was ihm in spaces-files gegeben wurde, und nichts sonst.

![Wer sieht was: Die Besitzerin oder der Besitzer gibt dem Agenten des Raums Lesen auf einen Ordner und Bearbeiten auf den Projektordner und kann beides jederzeit entziehen. Der Agent liest beide; was ihm nicht freigegeben ist, sieht der Raum nie. Beim Anlegen einer Aufgabe entsteht eine Kopie der Texte; die Personen im Raum sehen sie, und Auszüge daraus gehen in den Aufrufen an die Modellanbieter.](/help/img/forum-access-de.svg)

## Der Agent des Raums {#agent}

Jeder Raum hat in spaces-files seinen eigenen Agenten. Ein gemeinsamer Agent für alle Räume ginge nicht: Dann könnte eine Aufgabe in einem Raum einen [Ordner](help.topic.words#folder) nennen, der für einen anderen freigegeben wurde. So prüft spaces-files selbst, was jeder Raum darf. Die [Freigabe](help.topic.words#grant) steht im Protokoll von spaces-files.

**Was freigegeben ist, kann mehr sein als die beiden Ordner.** Ein Ordner in einem [Workspace](help.topic.words#workspace) setzt das Recht auf den ganzen Workspace voraus. Damit darf der Agent alles darin lesen außer eingeschränkten Ordnern. FORUM arbeitet zwar nur mit den zwei eingetragenen Ordnern. Wem der Raum gehört, kann sie aber ändern, und für andere Ordner, die der Agent schon lesen darf, fragt niemand noch einmal um Einwilligung. Soll der Raum sicher nur ein Projekt sehen, nimm einen eigenen Workspace dafür. Beispiele: [Welche Rechte der Agent braucht](help.topic.forum_and_files#rights).

## Die Personen im Raum {#people}

Wer im Raum ist, sieht die Kopie der Aufgaben, den [Tisch](help.topic.words#table) und den Plan, auch wer nur mitliest. Den Raum mit den Ordnern verbinden oder die Verbindung lösen kann nur, wem er gehört. Wer dich einlädt, gibt dir also auch die Kopien zu sehen. Ein Konto in FILES brauchst du dafür nicht. Wie ein Raum so verschlüsselt wird, dass nur seine Mitglieder ihn öffnen, steht in [Verschlüsselte Räume](help.topic.encrypted_rooms#overview).

## Beenden {#revoke}

Die Besitzerin oder der Besitzer der Ordner nimmt die Freigabe in spaces-files zurück, wann immer sie oder er will. Ab dann liest der Raum nichts Neues mehr; Kopien, die Aufgaben schon genommen haben, bleiben, bis die Aufgabe oder der Raum gelöscht wird. Mehr dazu in [Material aus den Dateien](help.topic.material#revoke).`,
			en: `## Overview {#overview}

Between a [room](help.topic.words#room) and the files there is exactly one agent per room. It sees what it was given in spaces-files, and nothing else.

![Who may see what: the folder owner grants the room's agent viewer on a folder and editor on the project folder and can revoke both at any time. The agent reads both; what it was not granted is never visible to the room. A copy of the text is taken when a task is created; the people in the room see it, and excerpts of it go to the model providers in prompts.](/help/img/forum-access.svg)

## The room's agent {#agent}

Each room has its own agent in spaces-files. One agent for all rooms would not do: a task in one room could then name a [folder](help.topic.words#folder) that was shared with another. This way spaces-files itself checks what each room may do. The [grant](help.topic.words#grant) is in spaces-files' audit.

**What is shared can be more than the two folders.** A folder inside a [workspace](help.topic.words#workspace) requires a right to the whole workspace. With it the agent may read everything in there except restricted folders. FORUM does work only with the two folders entered. But the room's owner can change them, and for other folders the agent may read already, nobody is asked for consent again. If the room must see one project only, use a separate workspace for it. Examples: [Which rights the agent needs](help.topic.forum_and_files#rights).

## The people in the room {#people}

Whoever is in the room sees the copy of its tasks, the [table](help.topic.words#table) and the plan, even those who only read along. Only the room's owner links it to folders or unlinks it. Whoever invites you therefore also shows you the copies. You need no account in FILES for that. How a room is encrypted so that only its members open it is in [Encrypted rooms](help.topic.encrypted_rooms#overview).

## Ending it {#revoke}

The owner of the folders revokes the access in spaces-files whenever they want. From then on the room reads nothing new; copies tasks already took stay until the task or the room is deleted. More in [Material from the files](help.topic.material#revoke).`,
		},
	},
	{
		id: "help.topic.encrypted_rooms",
		section: "use",
		title: { de: "Verschlüsselte Räume", en: "Encrypted rooms" },
		short: {
			de: "Wer einen verschlüsselten Raum lesen kann, wann der Server ihn liest, was lesbar bleibt, und was ein vergessenes Raum-Passwort bedeutet.",
			en: "Who can read an encrypted room, when the server reads it, what stays readable, and what a forgotten room password means.",
		},
		body: {
			de: `## Überblick {#overview}

Der Inhalt eines verschlüsselten Raums liegt im Speicher des Forums, in den Bilddateien neben ihm und in den Sicherungen nur verschlüsselt: Aufträge, Material, jede Fassung des Dokuments, Nachrichten, Einwände, Abstimmungen, Bilder, die Antworten der Modelle. Den Schlüssel des Raums haben nur seine Mitglieder, jedes für sich mit seinem Raum-Passwort verschlossen.

## Das Raum-Passwort {#password}

Das Raum-Passwort ist ein eigenes Passwort, nicht das der Anmeldung. Dein Browser macht damit ein Schlüsselpaar; der Server bekommt den öffentlichen Teil und den privaten nur mit deinem Raum-Passwort verschlossen. Das Passwort selbst verlässt deinen Browser nie. Unter „Einstellungen“ änderst du es; dafür brauchst du das bisherige.

## Einen Raum verschlüsseln {#encrypt}

Wem der Raum gehört, verschlüsselt ihn unter „Raum verschlüsseln“, auch wenn er schon Aufgaben und Dateien enthält, nur nicht während eines Laufs. Was er enthält, wird dabei neu und verschlüsselt geschrieben; Zwischenstände der Modelle (Antworten, Prüfungen, Teile von Dateien, die schon verarbeitet sind) werden gelöscht. Der frühere Klartext bleibt noch eine Weile im Änderungsprotokoll des Speichers (bis neuere Änderungen ihn verdrängen) und in zwischengespeicherten Antworten (24 Stunden); danach verdichtet der Betrieb die Datei des Speichers einmal, damit auch in freien Seiten nichts bleibt. Ältere Sicherungen enthalten ihn, bis sie ablaufen. Das Verschlüsseln lässt sich nicht zurücknehmen. Wer schon ein Raum-Passwort hat, bekommt den Schlüssel sofort; wer später eines festlegt oder später eingeladen wird, bekommt ihn, sobald ein Mitglied den Raum das nächste Mal öffnet. Wer den Raum verlässt, verliert seinen Schlüssel.

## Offen und geschlossen {#open}

Ein verschlüsselter Raum ist geschlossen, bis ein Mitglied ihn mit seinem Raum-Passwort öffnet. Dann bekommt der Server den Schlüssel des Raums und gibt ihn den Prozessen des Forums, damit die Modelle arbeiten, das Dokument geprüft wird und die Seite den Raum zeigt. Der Server hält ihn nur im Arbeitsspeicher, solange jemand den Raum offen hat oder in den letzten 30 Minuten etwas darin tat, und solange ein Lauf arbeitet. Danach, mit „Raum schließen“ sofort oder wenn der Server neu startet, vergisst er ihn. Ein Lauf in einem geschlossenen Raum wartet und geht weiter, sobald jemand den Raum öffnet.

## Was lesbar bleibt {#readable}

- Der Name des Raums, wer darin ist, wann etwas geschah, und was ein Lauf verbraucht hat.
- Wie viele Bilder eine Aufgabe hat und wie groß jedes ist: Ihre Dateien liegen verschlüsselt, aber mit ihrer Größe, neben dem Speicher.
- Was die Modelle lesen, geht wie in jedem Raum an ihre Anbieter.
- Solange der Raum offen ist, kann der Server ihn lesen.
- Läuft darin ein [Python-Programm](help.topic.scripts#python), sieht dessen Container während des Laufs das Programm, die Dateien, die es liest, seine Ausgabe und sein Ergebnis im Klartext. Den Schlüssel des Raums bekommt er nicht. Im Speicher des Forums sind Programm, Ausgabe und Ergebnis verschlüsselt. Lesbar ist dort, in welchem Raum ein Programm läuft oder lief, und getrennt davon, wer Python benutzt. Aus den Zeiten lässt sich oft beides zusammenbringen.

## Ein vergessenes Raum-Passwort {#lost}

Niemand kann ein vergessenes Raum-Passwort wiederherstellen, auch der Betrieb nicht. Legst du ein neues fest, bekommst du die Schlüssel deiner Räume wieder, sobald ein anderes Mitglied sie öffnet. Vergessen es alle Mitglieder eines Raums, ist sein Inhalt verloren.`,
			en: `## Overview {#overview}

The contents of an encrypted room lie in the forum's store, in the picture files beside it and in the backups only encrypted: briefs, material, every version of the document, messages, objections, ballots, pictures, the models' answers. Only its members have the room's key, each sealed with their own room password.

## The room password {#password}

The room password is a password of its own, not the one you sign in with. Your browser makes a key pair with it; the server gets the public half and the private half only sealed with your room password. The password itself never leaves your browser. You change it under "Settings"; for that you need the current one.

## Encrypting a room {#encrypt}

The owner of a room encrypts it under "Encrypt the room", also when it holds tasks and files already, only not during a run. What it holds is written anew, encrypted; the models' intermediate results (answers, checks, parts of files already processed) are deleted. The earlier plain text stays a while in the store's change log (until newer changes push it out) and in kept answers (24 hours); after that the operators compact the store's file once, so nothing stays in free pages either. Older backups hold it until they expire. Encrypting cannot be undone. Whoever has a room password already gets the key at once; whoever sets one later or is invited later gets it the next time a member opens the room. Whoever leaves the room loses their key.

## Open and closed {#open}

An encrypted room is closed until a member opens it with their room password. The server then gets the room's key and gives it to the forum's processes, so the models work, the document is checked and the page shows the room. The server holds it in memory only, while somebody has the room open or did something in it within the last 30 minutes, and while a run works. After that, at once with "Close the room", or when the server restarts, it forgets the key. A run in a closed room waits and goes on as soon as somebody opens the room.

## What stays readable {#readable}

- The room's name, who is in it, when something happened, and what a run used.
- How many pictures a task has and how large each is: their files lie encrypted, but with their size, beside the store.
- What the models read goes to their providers, as in every room.
- While the room is open, the server can read it.
- When a [Python program](help.topic.scripts#python) runs in it, its container sees the program, the files it reads, its output and its result in plain text during the run. It does not get the room's key. In the forum's store, the program, its output and its result are encrypted. Readable there is in which room a program runs or ran and, apart from that, who uses Python. From the times, the two can often be put together.

## A forgotten room password {#lost}

Nobody can recover a forgotten room password, not the operators either. If you set a new one, you get the keys of your rooms back as soon as another member opens them. If every member of a room forgets theirs, its contents are lost.`,
		},
	},
	{
		id: "help.topic.what_leaves",
		section: "reference",
		plain: true,
		title: { de: "Was dieses System verlässt", en: "What leaves this system" },
		short: {
			de: "Was an die Modellanbieter geht, was in spaces-files zurückgeht, und was nie hinausgeht.",
			en: "What goes to the model providers, what goes back to spaces-files, and what never leaves.",
		},
		body: {
			de: `## Überblick {#overview}

FORUM läuft auf eigenen Rechnern. Hinaus gehen nur die Aufrufe an die [Modelle](help.topic.words#model), was ein [Raum](help.topic.words#room) in seinen Projektordner speichert, und bei eingeschalteter Recherche die Suchwörter der Modelle an die Suchmaschine.

## An die Modellanbieter {#providers}

Jeder Aufruf an ein Modell geht an dessen Anbieter. Darin stehen der [Auftrag](help.topic.words#brief), was am [Tisch](help.topic.words#table) gesagt wurde, der Plan und die Auszüge aus den Quellen, die das Modell gelesen hat: aus hochgeladenen Dokumenten, aus Repositories und aus der Kopie der [Ordner](help.topic.words#folder), auch der Text aus PDFs. Die Bilder einer Aufgabe gehen nur an Modelle, die Bilder nehmen; ihre Beschreibungen an alle ([Fotos und andere Dateien](help.topic.pictures#describe)). Gib keine Quellen an, die das nicht dürfen. Welche Anbieter es gibt, legt die Verwaltung fest ([Modelle und Anbieter](help.topic.models_and_providers#overview)).

## In spaces-files {#files}

Die Dateien selbst bleiben in spaces-files. FORUM nimmt beim Anlegen einer Aufgabe eine Kopie der Texte (und des Texts aus PDFs) in seinen eigenen Speicher; Bilder und andere Dateien kennt es nur mit Name, Art, Größe und deiner Notiz. Hinein schreibt FORUM nur, was du hochlädst, in den Ordner \`material/\` des Projektordners ([Fotos und andere Dateien](help.topic.pictures#upload)), und was du speicherst: die Dokumente und das Quellenregister ([Dokumente eines Projekts](help.topic.documents#save)).

## An die Suchmaschine {#search}

Hat ein Administrator die Recherche eingeschaltet und erlaubt der Raum sie, schicken die Modelle Suchwörter an DuckDuckGo. Die Suchwörter schreibt das Modell selbst aus dem, was es gelesen hat; sie können also Wörter aus dem Auftrag enthalten. Zurück kommt nur die Trefferliste. Keine Seite wird geöffnet, auch später nicht. Siehe [Quellen und Recherche](help.topic.research#overview).

## Was nie hinausgeht {#never}

Schlüssel der Anbieter und der Dateien, Dateien mit Schlüsseln und lokalen Einstellungen, deine Anmeldung und was du bei einer Anmeldung eines Anbieters eintippst. Die Gründe stehen in [Sicherheit und Grenzen](help.topic.safety_and_limits#overview).`,
			en: `## Overview {#overview}

FORUM runs on machines of its own. Only the calls to the [models](help.topic.words#model) leave it, what a [room](help.topic.words#room) saves into its project [folder](help.topic.words#folder), and, with research on, the models' search words to the search engine.

## To the model providers {#providers}

Every call to a model goes to its provider. It holds the [brief](help.topic.words#brief), what was said at the [table](help.topic.words#table), the plan and the excerpts of the sources the model read: from uploaded documents, from repositories and from the copy of the folders, the text of PDFs too. The pictures of a task go only to models that take pictures; their descriptions to all ([Photos and other files](help.topic.pictures#describe)). Do not name sources that must not go there. Which providers there are is set by the administrators ([Models and providers](help.topic.models_and_providers#overview)).

## In spaces-files {#files}

The files themselves stay in spaces-files. When a task is created, FORUM takes a copy of the text (and of the text of PDFs) into its own store; pictures and other files it knows only by name, kind, size and your note. It writes only what you upload, into the project folder's \`material/\` ([Photos and other files](help.topic.pictures#upload)), and what you save: the documents and the register of sources ([Documents of a project](help.topic.documents#save)).

## To the search engine {#search}

When an administrator switched research on and the room allows it, the models send search words to DuckDuckGo. The model writes them itself from what it read, so they can contain words of the brief. Only the list of results comes back. No page is opened, not later either. See [Sources and research](help.topic.research#overview).

## What never leaves {#never}

The keys of the providers and of the files, files with keys and local settings, your sign-in and what you type into a provider's sign-in. The reasons are in [Safety and limits](help.topic.safety_and_limits#overview).`,
		},
	},
	{
		id: "help.topic.runs_and_tables",
		section: "use",
		title: { de: "Läufe und die zwei Tische", en: "Runs and the two tables" },
		short: {
			de: "Ein Lauf setzt drei bis fünf Modelle an einen oder beide Tische; Budget und Runden begrenzen ihn.",
			en: "A run seats three to five models at one or both tables; a budget and rounds bound it.",
		},
		body: {
			de: `## Überblick {#overview}

Ein Lauf arbeitet an einer Aufgabe. Du wählst die Modelle, wie viele Agenten jedes hat, das Budget, die Arbeitsweise und die Zahl der Runden. In einem Raum läuft immer nur ein Lauf; **Stopp** beendet ihn sofort.

## Modelle, Agenten und Budget {#models}

- **Modelle:** mindestens drei, höchstens fünf verschiedene. Mit weniger als drei gibt es keine Mehrheit, die etwas bedeutet; ein Lauf, in dem weniger als drei Modelle antworten, endet.
- **Agenten je Modell:** eins bis drei. Mehr Agenten machen ein Modell schneller, nicht stärker: Jedes Modell hat **eine** Stimme, egal wie viele Agenten es hat.
- **Budget:** in Dollar zu Listenpreisen, in Tokens oder in beidem; was zuerst erreicht ist, beendet den Lauf mit dem Stand, den das Dokument hat. Mitglieder bekommen höchstens das Budget des Raums und das größte, das die Verwaltung erlaubt. Mehr in [Was ein Lauf kostet](help.topic.table#budget).
- **Modelle prüfen:** Vor dem Start fragt dieser Knopf jedes gewählte Modell kurz an (wenige Tokens je Modell, gebucht auf deinen Tag, nie auf einen Lauf). Neben jedem Modell steht dann eine Ampel: grün antwortet (mit der Zeit), gelb gerade zu viele Anfragen beim Anbieter (429, gleich noch einmal prüfen), rot mit dem Grund (Kontingent aufgebraucht, nicht im Katalog der Anmeldung, ein abgelehnter Parameter, Zugang ungültig, keine Antwort), grau noch nicht geprüft. Ein Ergebnis gilt fünf Minuten; so lange fragt ein neuer Klick das Modell nicht noch einmal. Ist ein gewähltes Modell rot, sagt „Lauf starten“ das zuerst und startet beim zweiten Klick ohne es, wenn genug übrig bleiben. Grün heißt „antwortet jetzt“, nicht „für den ganzen Lauf“.
- **Kostenvorschau:** Unter den Feldern steht, wie viele Tokens der Lauf voraussichtlich braucht, als Spanne, und zu Listenpreisen in Dollar, wenn jedes gewählte Modell einen hat. Sie rechnet mit dem, was Aufrufe derselben Art zuletzt verbraucht haben; bei einem Abo ist der Listenpreis nur ein Anhaltspunkt. Liegt das Budget unter der Spanne, sagt die Seite das.
- **Namen am Tisch:** Jedes Modell bekommt für den Lauf einen Namen (M1, M2, …), der zufällig gezogen wird. Die Modelle kennen einander nur unter diesen Namen.

## Schnell, Gründlich und die Modellsätze {#presets}

„Einen Lauf starten“ beginnt mit zwei Arbeitsweisen nebeneinander:

| Arbeitsweise | Was der Lauf tut |
|---|---|
| Schnell | Tisch B: alle schreiben, prüfen einander, zwei Runden |
| Gründlich | beide Tische, dann der Blindvergleich und die gemeinsame Schlussrunde, in den Runden des Raums oder zwei; kostet mehr |

Darunter die Modelle: **Stark** nimmt von drei Anbietern je das teuerste Modell (der Preis steht für die Stärke), **Günstig** die billigsten, möglichst von verschiedenen Anbietern. Neben jedem Modell steht seine Ampel; rote Modelle bleiben draußen, das nächste rückt nach. Hat die Aufgabe Bilder, nimmt der Satz ein Modell, das Bilder liest. Lässt sich ein Satz nicht bilden, steht der Grund daneben, etwa „nur zwei Anbieter mit Zugang“. Die Verwaltung kann die Modelle beider Sätze selbst festlegen ([Modellsätze](help.topic.models_and_providers#sets)).

Unter **Erweitert** steht alles einzeln: die Häkchen der Modelle („Eigene Auswahl“), Tisch A, die Runden, „Nur abstimmen“, Agenten je Modell und das Budget in Tokens. Was dort weder Schnell noch Gründlich ist, heißt „Eigene Einstellung“. Hat ein früherer Lauf am Tisch schon Runden gehalten, zählt der nächste weiter, und die Seite sagt, ab welcher Runde. Die Voreinstellungen eines Raums nennen einen Modellsatz genauso; ein Lauf, der keine Modelle nennt, nimmt dann die des Satzes, so wie er beim Start gebildet wird.

## Tisch A: abwechselnd {#table_a}

Das erste Modell am Tisch schreibt die Gliederung und den ersten Entwurf. Dann geht der Zug reihum. Wer am Zug ist, liest das ganze Dokument, darf in den Quellen lesen und nennt Einwände. Jeden Abschnitt mit offenem Einwand überarbeitet es selbst oder lässt ihn stehen, wenn der Einwand eines anderen Modells falsch ist. Waren alle am Zug, stimmen alle ab.

Ein Zug hat eine Frist (Voreinstellung 600 Sekunden). Antwortet ein Modell nicht, geht der Zug weiter und die offenen Einwände warten auf den nächsten.

## Tisch B: gleichzeitig {#table_b}

Jedes Modell schlägt eine Gliederung vor und nennt, welche der anderen es vorzieht; die meistgenannte gilt. Die Abschnitte werden reihum verteilt und gleichzeitig geschrieben. In jeder Runde gibt jedes Modell eine Stimme mit Einwänden ab; einen Abschnitt mit Einwänden überarbeitet ein Modell, das den Einwand nicht selbst erhoben hat.

## Beide Tische {#both}

Die Voreinstellung. Beide Tische arbeiten gleichzeitig mit allen Modellen, jeder mit 45 % des Budgets; der Rest ist für Vergleich und Schlussrunde. Was danach geschieht, steht in [Vergleich, Ergebnis und Export](help.topic.comparison_and_result#overview).

## Runden und Ende {#rounds}

Eine Runde ist eine Abstimmung über die neueste Fassung, mit den Überarbeitungen, die daraus folgen. Voreingestellt sind zwei Runden, höchstens acht. Ein Tisch endet, wenn

- eine Fassung angenommen ist,
- die Runden verbraucht sind,
- das Budget verbraucht ist,
- die Fassung nach drei Prüfungen noch Befunde des Prüfprogramms hat, oder
- der Tisch festgefahren ist und du seine Frage nicht beantwortest.

Endet die letzte Runde an Tisch B mit Überarbeitungen, stimmt der Tisch noch einmal über die überarbeitete Fassung ab: die **Schlussabstimmung**. Danach wird nichts mehr überarbeitet; findet sie keine Mehrheit, endet der Lauf. Für diese Stimmen hält der Lauf einen Rest des Budgets zurück: Eine Überarbeitung, die ihn angreifen würde, unterbleibt.

Die Runden zählen über Läufe hinweg. Ein neuer Lauf auf demselben Dokument beginnt bei der Zählung, wo der letzte aufhörte (die Seite zeigt „Runde 3 auf diesem Dokument (2 in früheren Läufen)“), und die Regel für späte Einwände ([Einwände](help.topic.discussion_and_ballots#objections)) gilt dann sofort.

**Nur abstimmen:** Mit diesem Kästchen beim Start hält der Lauf an einem Tisch genau eine Schlussabstimmung über das Dokument, wie es ist, ohne Überarbeitung. Das geht nur, wenn jeder Abschnitt geschrieben ist, und nicht mit beiden Tischen.

Nach dem Ende sagt die Seite, warum der Lauf endete und was du als Nächstes tun kannst.

## Wenn ein Prozess ausfällt {#recovery}

Jeder Schritt ist ein Eintrag im Space. Fällt ein Agenten-, Modell-, Quellen- oder Prüfprozess aus, kommt seine Arbeit nach Ablauf der Frist zurück und wird einmal weitergeführt; eine schon bezahlte Modellantwort wird nicht noch einmal angefordert.`,
			en: `## Overview {#overview}

A run works on one task. You choose the models, how many agents each has, the budget, the way of working and the number of rounds. A room has one run at a time; **Stop** ends it at once.

## Models, agents and budget {#models}

- **Models:** at least three, at most five different ones. With fewer than three no majority means anything; a run in which fewer than three models answer ends.
- **Agents per model:** one to three. More agents make a model faster, not stronger: every model has **one** vote, however many agents it has.
- **Budget:** in dollars at list prices, in tokens or in both; whichever is reached first ends the run with the document as it stands. Members get at most the room's budget and the largest the administration allows. More in [What a run costs](help.topic.table#budget).
- **Check the models:** before the start this button asks each chosen model briefly (a few tokens a model, booked on your day, never on a run). Beside each model a light then shows: green answers (with the time), yellow too many requests at the provider just now (429, check again in a moment), red with the reason (quota used up, not in the sign-in's catalog, a refused parameter, the access not valid, no answer), grey not checked yet. A result stands for five minutes; meanwhile another click does not ask the model again. If a chosen model is red, "Start a run" says so first and on the second click starts without it, when enough remain. Green means "answers now", not "for the whole run".
- **Cost preview:** below the fields stands how many tokens the run will probably need, as a range, and in dollars at list prices when every chosen model has one. It counts with what calls of the same kind used lately; with a subscription the list price is a guide only. When the budget lies below the range, the page says so.
- **Names at the table:** every model gets a name for the run (M1, M2, …), drawn at random. The models know each other only by these names.

## Quick, Thorough and the sets of models {#presets}

"Start a run" begins with two ways of working side by side:

| Way of working | What the run does |
|---|---|
| Quick | table B: all write, review each other, two rounds |
| Thorough | both tables, then the blind comparison and the joint final round, in the room's rounds or two; costs more |

Below them the models: **Strong** takes from three providers each its dearest model (the price stands for strength), **Cheap** the cheapest, from different providers where possible. Beside each model stands its light; red models stay out, the next one moves up. When the task has pictures, the set takes a model that reads pictures. When a set cannot be made, the reason stands beside it, such as "only 2 providers with access". The administration can name the models of both sets itself ([Sets of models](help.topic.models_and_providers#sets)).

Under **Advanced** everything stands one by one: the ticks of the models ("Own choice"), table A, the rounds, "Vote only", agents per model and the budget in tokens. What is neither Quick nor Thorough there is called "Own setting". When an earlier run at the table held rounds already, the next one counts on, and the page says from which round. A room's defaults name a set of models the same way; a run that names no models then takes the set's, as it is made at the start.

## Table A: taking turns {#table_a}

The first model at the table writes the outline and the first draft. Then the turn goes round. Whoever has the turn reads the whole document, may read in the sources and names objections. Every section with an open objection it revises itself, or leaves as it is when another model's objection is wrong. When everybody had the turn, all vote.

A turn has a deadline (default 600 seconds). When a model does not answer, the turn passes on and the open objections wait for the next.

## Table B: at the same time {#table_b}

Every model proposes an outline and names which of the others' it prefers; the one named most is taken. The sections are dealt out in turn and written at the same time. In every round each model casts a ballot with objections; a section with objections is revised by a model that did not raise the objection itself.

## Both tables {#both}

The default. Both tables work at the same time with all models, each on 45 % of the budget; the rest is for the comparison and the final round. What happens then is in [Comparison, result and export](help.topic.comparison_and_result#overview).

## Rounds and the end {#rounds}

A round is one vote on the newest version, with the revisions that follow from it. The default is two rounds, the most eight. A table ends when

- a version is accepted,
- the rounds are used up,
- the budget is used up,
- the version still has findings of the checking program after three checks, or
- the table is stuck and you do not answer its question.

When the last round at table B ends with revisions, the table votes once more on the revised version: the **closing ballots**. Nothing is revised after them; without a majority the run ends. The run keeps a rest of the budget for these ballots: a revision that would eat into it is left out.

The rounds count across runs. A new run on the same document goes on counting where the last one stopped (the page shows "round 3 on this document (2 in earlier runs)"), and the rule for late objections ([Objections](help.topic.discussion_and_ballots#objections)) then holds at once.

**Vote only:** with this box ticked at the start, the run holds exactly one closing round of ballots at one table on the document as it is, without revisions. It needs every section written, and does not work with both tables.

After the end the page says why the run ended and what you can do next.

## When a process fails {#recovery}

Every step is an entry in the space. When an agents, model, sources or checker process fails, its work comes back after its lease and is carried on once; a model answer that was already paid for is not asked for again.`,
		},
	},
	{
		id: "help.topic.discussion_and_ballots",
		section: "use",
		title: { de: "Diskussion, Einwände und Abstimmung", en: "Discussion, objections and ballots" },
		short: {
			de: "Wie die Modelle miteinander sprechen, was ein Einwand ist, wann eine Zustimmung zählt und wann eine Fassung angenommen ist.",
			en: "How the models talk to each other, what an objection is, when an approval counts and when a version is accepted.",
		},
		body: {
			de: `## Überblick {#overview}

Neben dem Dokument führt jeder Tisch eine Diskussion. Sie besteht aus Nachrichten in festen Formen, aus Entscheidungen des Tischs, aus Einwänden gegen Abschnitte und aus den Stimmen. Alles steht auf der Seite, und du kannst jederzeit mitreden.

## Nachrichten und Entscheidungen {#messages}

| Art | Bedeutung |
|---|---|
| Verständnis | Wie ein Modell den Auftrag versteht (beim Auftakt) |
| Frage | An ein Modell, an alle oder an dich |
| Antwort | Auf eine Frage |
| Vorschlag | Etwas, worüber der Tisch entscheiden soll |
| Stimme | Dafür oder dagegen, zu einem Vorschlag |
| Notiz | Eine Mitteilung ohne Folge |

Ein Vorschlag wird zur **Entscheidung**, wenn mehr als die Hälfte der Modelle am Tisch dafür ist. Entscheidungen stehen danach in jedem Aufruf an die Modelle. Eine Frage an ein Modell hält den Tisch, bis sie beantwortet ist oder die Frist abläuft (Voreinstellung 300 Sekunden).

## Was du sagst {#person}

Was du in das Feld unter der Diskussion schreibst, lesen alle Tische, und es gilt **vor** jeder Entscheidung der Modelle. Fragen an dich sind markiert; du beantwortest sie direkt darunter.

## Einwände {#objections}

Ein Einwand nennt einen Abschnitt, den Mangel und eine Abhilfe. Ohne Abschnitt oder Abhilfe ist es keiner. Jeder Einwand hat einen Zustand:

| Zustand | Bedeutung |
|---|---|
| offen | Noch nicht behandelt |
| aufgegriffen | Eine Überarbeitung hat ihn behandelt; wer ihn erhob, bestätigt das in seiner nächsten Stimme |
| bestätigt | Der Einwender hält ihn für erledigt |
| abgelehnt | Der Überarbeiter ließ den Abschnitt, wie er war; der Einwand steht weiter für den Einwender |
| zurückgezogen | Vom Einwender selbst |
| Notiz | Zu spät erhoben gegen einen Abschnitt, der sich nicht geändert hat |

Ab der dritten Runde auf dem Dokument (die Runden früherer Läufe zählen mit) blockiert ein neuer Einwand nur noch, wenn er einen Abschnitt trifft, der sich seit der letzten Stimme des Modells geändert hat, auch einer Stimme aus einem früheren Lauf. Sonst wird er als Notiz festgehalten. So wandert das Ziel nicht endlos.

Die Seite zeigt die noch stehenden Einwände direkt bei ihrem Abschnitt.

## Abstimmung {#ballots}

In jeder Runde gibt jedes Modell **eine** Stimme zur neuesten Fassung ab: Zustimmung oder Ablehnung, und zu jedem Kriterium, ob es erfüllt ist. Eine Zustimmung **zählt** nur, wenn

- jedes Kriterium als erfüllt bewertet ist, jeweils mit Worten, die im Plan stehen (mindestens drei, ein Programm prüft das),
- die Stimme keinen neuen Einwand erhebt, und
- kein eigener früherer Einwand des Modells noch steht.

Eine Zustimmung, die nicht zählt, bleibt sichtbar, mit dem Grund.

Die sieben festen Kriterien: Der Plan beantwortet den Auftrag; jeder Schritt sagt, was sich wo in welcher Reihenfolge ändert; Abhängigkeiten sind genannt; jede Phase endet lauffähig und hat eine Prüfung, die scheitern kann; Risiken und der Weg zurück sind genannt; offene Entscheidungen sind mit Empfehlung aufgelistet; Aufwand und Kosten sind geschätzt oder als Schätzung markiert.

## Wann eine Fassung angenommen ist {#acceptance}

Eine Fassung ist angenommen, wenn

1. mehr als die Hälfte der Modelle am Tisch mit einer zählenden Stimme zustimmt,
2. die Zustimmung nicht allein von den Autoren kommt: In der ersten Runde braucht jeder Abschnitt die Zustimmung eines Modells, das ihn nicht geschrieben hat; später muss unter den Zustimmenden ein Modell sein, das keinen der seit der letzten Runde geänderten Abschnitte geschrieben hat,
3. die Fassung das Prüfprogramm besteht, und
4. kein Einwand von dir offen ist.

## Festgefahren {#stalled}

Stehen nach einer Runde dieselben Einwände wie zuvor und stimmt niemand mehr zu, ist der Tisch festgefahren. Er stellt dir eine Frage und arbeitet mit deiner Antwort weiter; ohne Antwort endet der Lauf dort.

## Dein Ja und dein Nein {#verdict}

- **Annehmen:** Du nimmst eine Fassung an, was immer der Tisch gesagt hat. Ein laufender Lauf auf der Aufgabe endet damit. Dein Wort gilt.
- **Einwand:** Du erhebst Einwand gegen einen Abschnitt. Kein Modell kann ihn ablehnen, und solange er offen ist, nimmt der Tisch keine Fassung an.`,
			en: `## Overview {#overview}

Beside the document every table keeps a discussion. It consists of messages in fixed forms, decisions of the table, objections to sections, and the ballots. All of it is on the page, and you can join in at any time.

## Messages and decisions {#messages}

| Kind | Meaning |
|---|---|
| Understanding | How a model understands the brief (at the kickoff) |
| Question | To a model, to all, or to you |
| Answer | To a question |
| Proposal | Something the table is to decide |
| Vote | For or against a proposal |
| Note | A remark without consequence |

A proposal becomes a **decision** when more than half of the models at the table agree. Decisions are part of every call to the models from then on. A question to a model holds the table until it is answered or its deadline passes (default 300 seconds).

## What you say {#person}

What you write into the field under the discussion is read at every table and outranks any decision of the models. Questions to you are marked; you answer them right below.

## Objections {#objections}

An objection names a section, the defect and a fix. Without a section or a fix it is none. Every objection has a state:

| State | Meaning |
|---|---|
| open | Not dealt with yet |
| taken up | A revision dealt with it; whoever raised it confirms that in its next ballot |
| confirmed | Its raiser holds it settled |
| declined | The reviser left the section as it was; the objection still stands for its raiser |
| withdrawn | By its raiser |
| note | Raised too late against a section that did not change |

From the third round on the document (the rounds of earlier runs count) a new objection blocks only when it is against a section that changed since the model's last ballot, also a ballot of an earlier run. Otherwise it is kept as a note. That keeps the target from moving for ever.

The page shows the objections still standing right at their section.

## Ballots {#ballots}

In every round each model casts **one** ballot on the newest version: approve or reject, and for every criterion whether it is met. An approval **counts** only when

- every criterion is rated as met, each with words that are in the plan (at least three, a program checks that),
- the ballot raises no new objection, and
- none of the model's own earlier objections still stands.

An approval that does not count stays visible, with the reason.

The seven fixed criteria: the plan answers the brief; every step says what changes where and in which order; dependencies are named; every phase ends runnable and has a check that can fail; risks and the way back are named; open decisions are listed with a recommendation; effort and cost are estimated or marked as a guess.

## When a version is accepted {#acceptance}

A version is accepted when

1. more than half of the models at the table approve with a ballot that counts,
2. approval is not the authors' alone: in the first round every section needs the approval of a model that did not write it; later one of the approvers must have written none of the sections changed since the last round,
3. the version passes the checking program, and
4. no objection of yours is open.

## Stuck {#stalled}

When the same objections stand after a round as before it and nobody more approves, the table is stuck. It asks you a question and goes on with your answer; without one the run ends there.

## Your yes and your no {#verdict}

- **Accept:** you accept a version whatever the table said. A run on the task ends with it. Your word is final.
- **Object:** you object to a section. No model can decline it, and while it is open the table accepts no version.`,
		},
	},
	{
		id: "help.topic.comparison_and_result",
		section: "use",
		title: { de: "Vergleich, Ergebnis und Export", en: "Comparison, result and export" },
		short: {
			de: "Wie aus zwei Dokumenten eines wird, wie du Fassungen vergleichst und wie du das Ergebnis mit seinem Anhang bekommst.",
			en: "How two documents become one, how you compare versions and how you get the result with its appendix.",
		},
		body: {
			de: `## Überblick {#overview}

In einem Lauf mit beiden Tischen entstehen zwei Dokumente zum selben Auftrag. Die Modelle vergleichen sie blind, das bevorzugte wird die Basis, und eine gemeinsame Schlussrunde arbeitet ein, was das andere besser macht.

## Austausch zwischen den Tischen {#exchange}

Schon während der Arbeit sieht jeder Tisch beim Prüfen das Dokument des anderen, im Stand nach dessen letzter Runde. Ein Modell kann vorschlagen, einen Abschnitt zu **übernehmen**. Stimmt die Mehrheit zu, wird der eigene Abschnitt mit dem fremden als Material überarbeitet. Der neue Abschnitt nennt seine Herkunft: Tisch, Fassung und Abschnitt.

Ist ein Tisch als erster einig, beendet der andere seine laufende Runde und beginnt keine neue.

## Blindvergleich {#compare}

Jedes Modell bekommt beide Dokumente als „X“ und „Y“, ohne Tisch und ohne Autor. Welcher Tisch X ist, wechselt von Modell zu Modell, damit eine Vorliebe für das erste Dokument sich aufhebt. Das Modell nennt, welches es vorzieht, begründet das je Kriterium und sagt, was jedes Dokument besser macht als das andere.

Die Seite zeigt nach dem Vergleich jede dieser Bewertungen.

## Die Basis {#base}

| Lage | Basis |
|---|---|
| Nur ein Tisch wurde einig | dessen Dokument |
| Beide oder keiner wurde einig | das Dokument, das mehr Modelle vorziehen |
| Gleichstand | der Tisch, der weniger verbraucht hat |

## Gemeinsame Schlussrunde {#final}

Was das andere Dokument besser macht, wird am Tisch der Basis zur Abstimmung gestellt, höchstens sechs Punkte. Die angenommenen Punkte werden eingearbeitet, das Prüfprogramm prüft, und eine letzte Abstimmung folgt. Stimmt sie zu, ist ihre Fassung das Ergebnis. Scheitert sie, bleibt die Basis in der Fassung, auf die sich ihr Tisch geeinigt hatte.

## Stand der Arbeitsweisen {#standings}

Jeder Lauf mit beiden Tischen hinterlässt eine Statistik: Runden, Verbrauch und Zustimmungen je Tisch, welche Basis und warum, was die Schlussrunde übernahm. Die Seite zählt daraus über alle Läufe, wie oft Tisch A und wie oft Tisch B die Basis des Ergebnisses war.

## Fassungen vergleichen {#diff}

Jede Änderung am Dokument ist eine neue Fassung. Im Dokument wählst du eine Fassung und unter „vergleichen mit“ eine zweite. Die Seite zeigt dann je Abschnitt, welche Zeilen entfernt und welche hinzugekommen sind; in einer geänderten Zeile sind die geänderten Wörter hervorgehoben. Unveränderte Abschnitte sind als solche markiert.

Haben beide Tische ein Dokument, zeigt „nebeneinander“ beide zugleich.

## Export {#export}

„Ergebnis mit Anhang“ liefert das Ergebnis als Markdown. Welche Fassung das ist:

1. die Fassung, die du angenommen hast,
2. sonst das Ergebnis des Laufs mit beiden Tischen,
3. sonst die Fassung, die ein Tisch angenommen hat,
4. sonst der neueste Entwurf, und der Anhang sagt, dass ihn niemand angenommen hat.

Der **Anhang** wird von einem Programm aus den Einträgen des Laufs erzeugt, nicht von einem Modell. Er nennt Auftrag und Kriterien, Quellen mit Commit, Modelle, die Arbeitsweise und warum sie gewann, übernommene Abschnitte, Entscheidungen, Annahmen, alle Stimmen, noch stehende Einwände mit ihrem Urheber, Notizen und Kosten.

Die Adresse ist \`/api/plan/<Raum>/<Block>.md\`. In eine Datei schreibt es der Betreiber mit \`server/export-plan.ts\`, siehe [Betrieb](help.topic.operations#export).`,
			en: `## Overview {#overview}

A run with both tables produces two documents for the same brief. The models compare them blind, the preferred one becomes the base, and a joint final round works in what the other does better.

## Exchange between the tables {#exchange}

While they work, each table sees the other's document when it reviews, as it stood after that table's last round. A model can propose to **take over** a section. When the majority agrees, the table's own section is revised with the other one as material. The new section names its origin: table, version and section.

When one table agrees first, the other finishes the round it is in and begins no other.

## Blind comparison {#compare}

Every model gets both documents as "X" and "Y", without table and without author. Which table is X changes from model to model, so that a liking for the first document cancels out. The model names which it prefers, gives a reason per criterion, and says what each document does better than the other.

After the comparison the page shows each of these ratings.

## The base {#base}

| Situation | Base |
|---|---|
| Only one table agreed | its document |
| Both or neither agreed | the document more models prefer |
| A tie | the table that spent less |

## Joint final round {#final}

What the other document does better is put to the vote at the base's table, at most six points. The agreed points are worked in, the checking program checks, and a last ballot follows. When it agrees, its version is the result. When it fails, the base stays as its table agreed on it.

## Standings of the ways of working {#standings}

Every run with both tables leaves a record: rounds, use and approvals per table, which base and why, what the final round took over. From these the page counts over all runs how often table A and how often table B was the base of the result.

## Comparing versions {#diff}

Every change to the document is a new version. In the document you choose a version and under "compare with" a second one. The page then shows per section which lines were removed and which were added; inside a changed line the changed words are marked. Unchanged sections are marked as such.

When both tables have a document, "side by side" shows both at once.

## Export {#export}

"Result with appendix" gives the result as Markdown. Which version that is:

1. the version you accepted,
2. else the result of the run with both tables,
3. else the version a table accepted,
4. else the newest draft, and the appendix says that nobody accepted it.

The **appendix** is generated by a program from the entries of the run, not by a model. It names the brief and criteria, sources with their commit, models, the way of working and why it won, sections taken over, decisions, assumptions, every ballot, objections still standing with who holds them, notes and cost.

The address is \`/api/plan/<room>/<block>.md\`. The operator writes it to a file with \`server/export-plan.ts\`, see [Operations](help.topic.operations#export).`,
		},
	},
	{
		id: "help.topic.checker",
		section: "reference",
		title: { de: "Das Prüfprogramm", en: "The checking program" },
		short: {
			de: "Ein Programm ohne Modell prüft jede fertige Fassung gegen die Quellen, bevor jemand abstimmt.",
			en: "A program without a model checks every finished version against the sources before anyone votes.",
		},
		body: {
			de: `## Überblick {#overview}

Ein Text lässt sich nicht ausführen wie Code. Aber ein Plan über Quellen enthält Tatsachen, die ein Programm prüfen kann. Das Prüfprogramm ist ein eigener Prozess ohne Modell. Es prüft jede Fassung, wenn alle Abschnitte geschrieben sind, und nach jeder Runde von Überarbeitungen. Eine Fassung, die die Prüfung nicht besteht, bekommt keine Stimmen.

## Die sechs Prüfungen {#checks}

| Prüfung | Was sie verlangt |
|---|---|
| Pfad | Jede Datei und jedes Verzeichnis, das der Plan in Backticks nennt, gibt es in einer Quelle der Aufgabe, oder der Plan markiert es mit „(new)“ als neu |
| Zitat | Jede zitierte Zeile steht in der genannten Datei |
| Abschnitt | Die vorgegebenen Abschnitte sind da, und jeder Abschnitt ist geschrieben |
| Phase | Der Plan nummeriert seine Phasen, und jede sagt, wie sie geprüft wird |
| Verweis | Ein Verweis auf einen Abschnitt führt zu einem |
| Größe | Abschnitte und Dokument sind innerhalb ihrer Grenzen |

Ohne Quellen entfallen die Prüfungen von Pfad und Zitat.

## Die Form, die das Programm lesen kann {#conventions}

Die Modelle bekommen diese Regeln mit jedem Abschnitt, den sie schreiben:

- Dateien und Verzeichnisse stehen in Backticks, mit ihrem Pfad ab der Wurzel der Quelle. Eine Datei, die der Plan erst anlegt, ist direkt nach dem Namen mit „(new)“ markiert.
- Eine zitierte Zeile steht allein in der Form \`> \` + Pfad in Backticks + \`: die Zeile, wie sie dort steht\`.
- Die Phasen heißen „Phase 1“, „Phase 2“ und so weiter, und jede nennt ihre Prüfung.

Ein Name in Backticks zählt als Pfad, wenn er mit einem Verzeichnis beginnt, das die Quellen an ihrer Wurzel haben, oder wie eine Datei endet. Befehle, Aufrufe und Optionen zählen nicht; Code in Blöcken wird nicht geprüft.

## Was mit Befunden geschieht {#findings}

Befunde gehen als Tatsache an das Modell zurück, das den Abschnitt geschrieben hat: ein Überarbeitungsauftrag je Abschnitt, mit dem Befund und dem Abschnitt, wie er ist. Ein Lauf prüft höchstens dreimal je Runde; was dann noch übrig ist, nennt die Schlusszeile des Laufs. Die Seite zeigt die Befunde der gezeigten Fassung über dem Dokument.

## Was es nicht prüft {#not_checked}

Ob ein Abschnitt einer Entscheidung des Tischs widerspricht, ob ein Schritt sinnvoll ist, ob eine Schätzung stimmt: Das bleibt bei den Modellen und bei dir.`,
			en: `## Overview {#overview}

A text cannot be run like code. But a plan over sources contains facts a program can check. The checking program is a process of its own without a model. It checks every version when all sections are written, and after every round of revisions. A version that fails the check gets no ballots.

## The six checks {#checks}

| Check | What it asks for |
|---|---|
| Path | Every file and directory the plan names in backticks is in a source of the task, or the plan marks it as new with "(new)" |
| Quote | Every quoted line stands in the file it names |
| Section | The fixed sections are there, and every section is written |
| Phase | The plan numbers its phases, and each says how it is verified |
| Link | A link to a section leads to one |
| Size | Sections and document are within their limits |

Without sources the path and quote checks do not apply.

## The form the program can read {#conventions}

The models are told these rules with every section they write:

- Files and directories stand in backticks, with their path from the top of the source. A file the plan creates is marked "(new)" right after its name.
- A quoted line stands on its own in the form \`> \` + the path in backticks + \`: the line as it stands there\`.
- The phases are called "Phase 1", "Phase 2" and so on, and each names its check.

A name in backticks counts as a path when it begins with a directory the sources have at their top, or ends like a file. Commands, calls and options do not count; code in blocks is not checked.

## What happens with findings {#findings}

Findings go back as fact to the model that wrote the section: one revision item per section, with the finding and the section as it is. A run checks at most three times a round; what is left then is named in the run's closing line. The page shows the findings of the shown version above the document.

## What it does not check {#not_checked}

Whether a section contradicts a decision of the table, whether a step makes sense, whether an estimate is right: that stays with the models and with you.`,
		},
	},
	{
		id: "help.topic.operations",
		section: "operate",
		title: { de: "Betrieb: Prozesse, Start, Docker, Sicherung", en: "Operations: processes, start, Docker, backup" },
		short: {
			de: "Sechs Rollen um einen Space; lokal als Prozesse oder Container, auf den Servern big und nano.",
			en: "Six roles around one space; locally as processes or containers, on the servers big and nano.",
		},
		body: {
			de: `## Überblick {#overview}

Jede Rolle ist ein eigener Prozess, und die Prozesse sprechen nur über den Space miteinander. Deshalb kann jede Rolle einzeln neu gestartet werden, ohne dass ein Lauf verloren geht.

## Die Rollen {#roles}

| Rolle | Aufgabe |
|---|---|
| space | Hält den Space (eigener SQLite-Speicher) und bedient ihn |
| web | Seite, REST und WebSocket; legt Aufgaben an, startet und stoppt Läufe |
| agents | Nimmt die Plätze eines Laufs ein und arbeitet dessen Schritte ab |
| model | Der einzige Prozess, der Modelle aufruft und Zugangsdaten hält |
| sources | Der einzige Prozess, der Repositories und Dateien sieht; beantwortet Leseaufrufe |
| checker | Führt die Prüfungen einer Fassung aus, ohne Modell |

## Starten {#start}

\`\`\`
npm --prefix codemode-forum run dev      # alle Rollen, Entwicklung, Port 4100
npm --prefix codemode-forum run build    # die Seite bauen
npm run codemode-forum                   # alle Rollen, aus dem Build
\`\`\`

\`FORUM_ROLES\` wählt, welche Rollen ein Start hier ausführt. Modellaufrufe sind aus, bis \`FORUM_LLM=1\` gesetzt ist und der Modell-Prozess Zugangsdaten hat; sie kosten Tokens.

## Die wichtigsten Variablen {#env}

| Variable | Bedeutung |
|---|---|
| \`FORUM_LLM\` | \`1\` schaltet Modellaufrufe ein |
| \`FORUM_MODELS\` | Teile von Modell-IDs, die teilnehmen dürfen, bis ein Admin wählt |
| \`FORUM_ADMIN_PASSWORD\` | Das Admin-Login |
| \`FORUM_REPOS\` | \`name=/pfad,…\`: die Repositories, die eine Aufgabe als Quelle nennen darf |
| \`FORUM_GIT_HOSTS\` | Hosts, von denen ein entferntes Repository abgerufen werden darf; leer: aus |
| \`FORUM_SPACE_SERVER\` | Der Rust-Space-Server \`rust/target/release/forum-space\` statt \`server/space-host.ts\` |
| \`FORUM_SPACE\` / \`FORUM_LISTEN\` | Wo die Prozesse den Space finden, und wo er lauscht |
| \`FORUM_RUN_BUDGET_TOKENS\` | Budget eines Besucher-Laufs |
| \`FORUM_TURN_WAIT_S\`, \`FORUM_REPLY_WAIT_S\`, \`FORUM_PERSON_WAIT_S\`, \`FORUM_PERSON_WAIT_MAX_S\` | Fristen für einen Zug, eine Antwort eines Modells, deine Antworten (Voreinstellung 5 Minuten), die längste Wartezeit, die ein Raum einstellen darf (eine Stunde) |

Alle Variablen mit ihren Voreinstellungen stehen in \`codemode-forum/.env.example\`.

## Docker auf diesem Rechner {#docker}

\`\`\`
npm --prefix codemode-forum run docker:image       # das Image bauen
npm --prefix codemode-forum run docker:local:up    # ein Container je Rolle, Seite auf Port 4110
npm --prefix codemode-forum run docker:local:logs
npm --prefix codemode-forum run docker:local:down
\`\`\`

Das lokale Testbett startet einen Container je Rolle; sie sprechen über TCP mit dem Space (Port 4190 auf diesem Rechner). Die Repositories aus \`FORUM_REPOS_DIR\` sind im Quellen-Container nur lesend eingehängt. \`docker:image:rust\` und \`docker:rust:up\` starten dasselbe Testbett mit dem Rust-Space-Server.

## Auf den Servern {#servers}

Die Seite läuft unter \`https://codeforum.eibrain.org\`, die Anmeldung unter \`https://id.eibrain.org\`; beide stehen hinter nginx auf big.

| Was | Wo |
|---|---|
| web, agents, model, sources | big, im Host-Netz, die Seite nur auf 127.0.0.1:4100: \`npm --prefix codemode-forum run docker:big:up\` |
| space, checker | nano, der Rust-Space-Server auf 127.0.0.1:4180: \`docker:nano:rust:up\`; big erreicht ihn über die Benutzer-Unit \`forum-nano-tunnel\` |
| Keycloak und seine Datenbank | big, Compose-Projekt \`phi-idp\` auf 127.0.0.1:4300: \`idp/server.sh\` |
| nginx | \`codemode-forum/docker/nginx-codeforum.conf\` und \`idp/nginx-id.conf\` |

Ein Update ist \`git pull --ff-only\` und das Skript des Hosts. Die Admin-Konsole von Keycloak ist von außen gesperrt; sie ist über \`ssh -L 4300:127.0.0.1:4300 big\` und \`http://localhost:4300/admin/\` erreichbar. Modellaufrufe bleiben dort aus (\`FORUM_LLM=0\`), bis der Betrieb sie einschaltet. Zugänge zu den Anbietern gibt die Verwaltung auf der Seite ([Modelle und Anbieter](help.topic.models_and_providers#overview)); die Grenzen stehen in [Budgets und Grenzen](help.topic.budgets_and_limits#ceilings).

Die Sicherung macht \`codemode-forum/deploy/forum-backup.sh\` täglich über einen systemd-Timer: nano kopiert den Speicher des Space, big sichert die Datenbank von Keycloak. Beide tauschen ihre Kopien aus, sodass jeder Host beide hat (\`~/phi-backup/forum\`, 30 Tage). Wie eine Kopie zurückgespielt wird, steht im Kopf des Skripts.

## Sicherung {#backup}

\`npm --prefix codemode-forum run backup\` schreibt eine konsistente Kopie des Speichers, während der Space läuft, und behält die neuesten sieben. \`server/restore.ts\` spielt eine Kopie zurück und weigert sich, solange der Space antwortet.

## Anmeldung {#signin}

Mit \`FORUM_LOGIN=oidc\` steht das Forum hinter einem OpenID-Anbieter (auf diesem Rechner Keycloak aus \`idp/\`): \`FORUM_PUBLIC_ORIGIN\` ist die Adresse der Seite, \`FORUM_OIDC_ISSUER\`, \`FORUM_OIDC_CLIENT_ID\` und \`FORUM_OIDC_CLIENT_SECRET\` nennen Anbieter und Client, \`FORUM_ADMINS\` die Administratoren als Paare aus Issuer und Subject. Personen und Sitzungen liegen im Space (\`ForumUser\`, \`UserSession\`), wer in welchem Raum ist in \`RoomAccess\`. Das Admin-Passwort gilt dann nur noch für Skripte. Was Personen dabei sehen, steht in [Anmelden](help.topic.signing_in#overview).

## Personen {#people}

Unter **Einstellungen → Personen** sehen Administratoren alle, die sich hier mindestens einmal angemeldet haben, die neuesten zuerst: den Namen, die ID, die erste Anmeldung, die neueste Sitzung, wie viele Räume ihnen gehören und wie vielen sie beigetreten sind, ob sie einen eigenen Modellzugang eingerichtet haben und als wer sie mit GitHub verbunden sind. E-Mail-Adressen und Schlüssel stehen dort nicht. Konten beim Anmeldedienst, die sich nie hier angemeldet haben, kennt FORUM nicht; die zeigt nur der Anmeldedienst selbst.

## Ergebnis in eine Datei schreiben {#export}

\`\`\`
node --experimental-strip-types codemode-forum/server/export-plan.ts --room <Raum> --block <Block> --out docs/plan.md
\`\`\`

Das schreibt das Ergebnis mit seinem Anhang in eine Datei. \`--table\` und \`--version\` wählen eine andere Fassung, \`--plain\` lässt den Anhang weg. Diesen Schritt führt ein Mensch aus; kein Prozess des Forums schreibt in ein Repository.`,
			en: `## Overview {#overview}

Every role is a process of its own, and the processes talk only through the space. So each role can be restarted alone without losing a run.

## The roles {#roles}

| Role | Job |
|---|---|
| space | Owns the space (its own SQLite store) and serves it |
| web | Page, REST and WebSocket; creates tasks, starts and stops runs |
| agents | Takes the seats of a run and works off its steps |
| model | The only process that calls models and holds credentials |
| sources | The only process that sees repositories and files; answers reading calls |
| checker | Runs the checks of a version, without a model |

## Starting {#start}

\`\`\`
npm --prefix codemode-forum run dev      # all roles, development, port 4100
npm --prefix codemode-forum run build    # build the page
npm run codemode-forum                   # all roles, from the build
\`\`\`

\`FORUM_ROLES\` chooses which roles a start runs here. Model calls are off until \`FORUM_LLM=1\` is set and the model process has credentials; they cost tokens.

## The main variables {#env}

| Variable | Meaning |
|---|---|
| \`FORUM_LLM\` | \`1\` turns model calls on |
| \`FORUM_MODELS\` | Parts of model ids that may take part until an admin chooses |
| \`FORUM_ADMIN_PASSWORD\` | The admin login |
| \`FORUM_REPOS\` | \`name=/path,…\`: the repositories a task may name as a source |
| \`FORUM_GIT_HOSTS\` | Hosts a remote repository may be fetched from; empty: off |
| \`FORUM_SPACE_SERVER\` | The Rust space server \`rust/target/release/forum-space\` instead of \`server/space-host.ts\` |
| \`FORUM_SPACE\` / \`FORUM_LISTEN\` | Where the processes find the space, and where it listens |
| \`FORUM_RUN_BUDGET_TOKENS\` | Budget of a visitor's run |
| \`FORUM_TURN_WAIT_S\`, \`FORUM_REPLY_WAIT_S\`, \`FORUM_PERSON_WAIT_S\`, \`FORUM_PERSON_WAIT_MAX_S\` | Deadlines for a turn, a model's reply, your answers (default 5 minutes), the longest wait a room may set (an hour) |

All variables with their defaults are in \`codemode-forum/.env.example\`.

## Docker on this machine {#docker}

\`\`\`
npm --prefix codemode-forum run docker:image       # build the image
npm --prefix codemode-forum run docker:local:up    # one container per role, the page on port 4110
npm --prefix codemode-forum run docker:local:logs
npm --prefix codemode-forum run docker:local:down
\`\`\`

The local test bed starts one container per role; they talk to the space over TCP (port 4190 on this machine). The repositories of \`FORUM_REPOS_DIR\` are mounted read-only into the sources container. \`docker:image:rust\` and \`docker:rust:up\` start the same test bed with the Rust space server.

## On the servers {#servers}

The page runs at \`https://codeforum.eibrain.org\`, the sign-in at \`https://id.eibrain.org\`; both are behind nginx on big.

| What | Where |
|---|---|
| web, agents, model, sources | big, on the host network, the page on 127.0.0.1:4100 only: \`npm --prefix codemode-forum run docker:big:up\` |
| space, checker | nano, the Rust space server on 127.0.0.1:4180: \`docker:nano:rust:up\`; big reaches it through the user unit \`forum-nano-tunnel\` |
| Keycloak and its database | big, compose project \`phi-idp\` on 127.0.0.1:4300: \`idp/server.sh\` |
| nginx | \`codemode-forum/docker/nginx-codeforum.conf\` and \`idp/nginx-id.conf\` |

An update is \`git pull --ff-only\` and the host's script. Keycloak's admin console is closed from outside; it is reached through \`ssh -L 4300:127.0.0.1:4300 big\` and \`http://localhost:4300/admin/\`. Model calls stay off there (\`FORUM_LLM=0\`) until the operator turns them on. Administrators give the providers access on the page ([Models and providers](help.topic.models_and_providers#overview)); the limits are in [Budgets and limits](help.topic.budgets_and_limits#ceilings).

The backup is \`codemode-forum/deploy/forum-backup.sh\`, run daily by a systemd timer: nano copies the space's store and big dumps Keycloak's database. They exchange their copies, so each host holds both (\`~/phi-backup/forum\`, 30 days). The script's head says how to restore a copy.

## Backup {#backup}

\`npm --prefix codemode-forum run backup\` writes a consistent copy of the store while the space runs, and keeps the newest seven. \`server/restore.ts\` puts a copy back and refuses while the space answers.

## Sign-in {#signin}

With \`FORUM_LOGIN=oidc\` the forum is behind an OpenID provider (on this machine Keycloak from \`idp/\`): \`FORUM_PUBLIC_ORIGIN\` is the page's address, \`FORUM_OIDC_ISSUER\`, \`FORUM_OIDC_CLIENT_ID\` and \`FORUM_OIDC_CLIENT_SECRET\` name the provider and the client, \`FORUM_ADMINS\` the administrators as pairs of issuer and subject. People and sessions are kept in the space (\`ForumUser\`, \`UserSession\`), who is in which room in \`RoomAccess\`. The admin password then serves scripts only. What people see of it is in [Signing in](help.topic.signing_in#overview).

## Persons {#people}

Under **Settings → Persons** administrators see everyone who signed in here at least once, newest first: the name, the ID, the first sign-in, the newest session, how many rooms they own and have joined, whether they set up model access of their own and whom they are connected to GitHub as. No e-mail addresses and no keys are shown. Accounts at the identity provider that never signed in here are not known to FORUM; only the provider itself shows them.

## Writing the result to a file {#export}

\`\`\`
node --experimental-strip-types codemode-forum/server/export-plan.ts --room <room> --block <block> --out docs/plan.md
\`\`\`

This writes the result with its appendix to a file. \`--table\` and \`--version\` choose another version, \`--plain\` leaves the appendix out. A person runs this step; no process of the forum writes into a repository.`,
		},
	},
	{
		id: "help.topic.safety_and_limits",
		section: "reference",
		title: { de: "Sicherheit und Grenzen", en: "Safety and limits" },
		short: {
			de: "Was die Modelle lesen dürfen, was an Anbieter geht, und die Grenzen für Dokument, Diskussion und Budget.",
			en: "What the models may read, what goes to providers, and the limits for document, discussion and budget.",
		},
		body: {
			de: `## Überblick {#overview}

Code führt das Forum nur als [Skript](help.topic.scripts#where) aus, abgeschottet in einer Sandbox. Python läuft dort in einem eigenen Container und ist aus, bis der Betreiber es einschaltet. Eine Sandbox kann Fehler haben; sie macht Schaden unwahrscheinlicher, schließt ihn aber nicht aus. Weitere Risiken liegen bei dem, was die Modelle lesen dürfen, bei dem, was an ihre Anbieter geht, und beim Verbrauch.

## Quellen sind nur lesend {#readonly}

- Nur der Quellen-Prozess sieht Repositories und Dateien. Die Agenten bekommen Antworten auf Leseaufrufe, nie einen Pfad auf der Platte.
- Ein Repository wird aus den Objekten eines festen Commits gelesen. Es gibt keinen Aufruf, der schreibt, auscheckt oder einen Befehl ausführt.
- Ein Pfad, der nach oben oder aus der Quelle hinaus führt, wird abgewiesen. Symbolische Verweise und Submodule eines Repositorys sind für die Modelle nicht vorhanden.
- Welche Repositories es gibt, legt der Betreiber fest (\`FORUM_REPOS\`); nur ein Admin darf eines als Quelle nennen.

## Entfernte Repositories {#remote}

Ein entferntes Repository öffnet die Verbindung nach außen nur beim Anlegen einer Aufgabe. Dabei gilt:

- Nur \`https\`, und nur zu einem Host aus \`FORUM_GIT_HOSTS\`. Ist die Liste leer, sind entfernte Repositories aus.
- Eine Adresse mit Benutzer, Passwort, Abfrage oder Fragment wird abgewiesen. Zugangsdaten werden weder gefragt noch gesendet.
- Einer Umleitung wird nicht gefolgt; sie könnte zu einem Host führen, der nicht erlaubt ist.
- Abgerufen wird ein einziger Commit ohne Vorgeschichte, ohne Tags und ohne Submodule, in eine reine Objektablage. Nichts wird ausgecheckt, also läuft kein Hook und kein Filter (LFS).
- Die Git-Einstellungen des Rechners und des Benutzers werden nicht gelesen.
- Ein Abruf dauert höchstens \`FORUM_GIT_TIMEOUT_S\` (60 Sekunden) und bringt höchstens \`FORUM_GIT_MAX_MB\` (200 MB). Wird eine Grenze überschritten, wird er abgebrochen und nichts davon bleibt.
- Nur ein Admin darf ein entferntes Repository nennen.

Ein eigenes GitHub-Repository ([GitHub-Repositories](help.topic.github#source)) wird nach denselben Regeln geholt, mit zwei Unterschieden: Der Quellen-Prozess schickt dabei den Schlüssel deiner Verbindung mit, nur an GitHub und nur im Kopf der Anfrage, nie in der Adresse. Und was er so holt, liegt in einem Zwischenspeicher nur für dich. Für die Verbindung selbst spricht er außerdem mit GitHub: beim Verbinden, beim Laden der Liste, beim Erneuern der Schlüssel und beim Trennen.

## Dateien, die kein Modell bekommt {#deny}

Unabhängig vom Inhalt der Quelle: \`.env\`-Dateien, Schlüssel und Zertifikate (\`.pem\`, \`.key\`, \`.p12\`, \`.pfx\`, \`.keystore\`), \`auth.json\`, SSH-Schlüssel (\`id_rsa\` und ähnliche), \`.npmrc\` und \`.netrc\`.

## Was an die Anbieter geht {#providers}

Jeder Modellaufruf enthält den Auftrag, Teile des Dokuments und der Diskussion, und die Auszüge der Quellen, die das Modell gelesen hat. Das geht an den Anbieter des jeweiligen Modells. Zugangsdaten hält nur der Modell-Prozess.

## Texte der Modelle {#untrusted}

Was ein Modell schreibt, ist nicht vertrauenswürdig. Die Seite zeigt es als Text: HTML wird maskiert, und ein Verweis, der nicht auf \`http\`, \`https\` oder \`mailto\` zeigt, wird auf seinen Text gekürzt. Der Unterschied zwischen Fassungen wird als reiner Text gezeigt.

## Grenzen {#limits}

| Was | Grenze |
|---|---|
| Modelle je Lauf | 3 bis 5 |
| Agenten je Modell | 1 bis 3 |
| Runden je Tisch | höchstens 8 |
| Abschnitt | 24 kB |
| Dokument | 96 kB, höchstens 40 Abschnitte |
| Nachricht | 2000 Zeichen; höchstens 12 je Modell und Runde, 8 je Gesprächsfaden |
| Einwände je Stimme | höchstens 6 |
| Punkte je Dokument im Vergleich | höchstens 3; höchstens 6 in der Schlussrunde |
| Aufgaben je Raum | 30 |

## Budget und Verbrauch {#budget}

- Jeder Lauf hat ein Budget; ein Modellaufruf wird nur zugelassen, wenn sein geschätzter Verbrauch noch hineinpasst.
- Ein Besucher-Lauf bekommt höchstens \`FORUM_RUN_BUDGET_TOKENS\` (Voreinstellung 300 000), und alle Läufe einer Adresse zusammen höchstens \`FORUM_TOKENS_PER_IP_DAY\` am Tag.
- Alle Modell-Prozesse zusammen machen höchstens \`FORUM_LLM_PER_MIN\` Aufrufe je Minute und \`FORUM_LLM_PER_DAY\` je Tag.

## Was noch nicht geprüft ist {#open}

Das Forum ist in Entwicklung. Läufe mit echten Modellen sind noch nicht ausgewertet: Wie zuverlässig echte Modelle die verlangten Formen schreiben, ist nicht gemessen.`,
			en: `## Overview {#overview}

The forum runs code only as a [script](help.topic.scripts#where), sealed off in a sandbox. Python runs there in a container of its own and is off until the operator turns it on. A sandbox can have faults: it makes harm less likely but does not rule it out. Other risks are in what the models may read, in what goes to their providers, and in the use.

## Sources are read-only {#readonly}

- Only the sources process sees repositories and files. The agents get answers to reading calls, never a path on the disk.
- A repository is read from the objects of one fixed commit. There is no call that writes, checks out or runs a command.
- A path that leads up or out of the source is refused. Symbolic links and submodules of a repository do not exist for the models.
- Which repositories there are is set by the operator (\`FORUM_REPOS\`); only an admin may name one as a source.

## Remote repositories {#remote}

A remote repository opens the connection to the outside only when a task is created. The rules:

- Only \`https\`, and only to a host of \`FORUM_GIT_HOSTS\`. With an empty list remote repositories are off.
- An address with a user, a password, a query or a fragment is refused. Credentials are neither asked for nor sent.
- A redirect is not followed; it could lead to a host that is not allowed.
- One single commit is fetched, without its history, without tags and without submodules, into a bare object store. Nothing is checked out, so no hook and no filter (LFS) runs.
- The git settings of the machine and of the user are not read.
- A fetch takes \`FORUM_GIT_TIMEOUT_S\` at most (60 seconds) and brings \`FORUM_GIT_MAX_MB\` at most (200 MB). When a limit is passed it is cut off and nothing of it stays.
- Only an admin may name a remote repository.

Your own GitHub repository ([GitHub repositories](help.topic.github#source)) is fetched by the same rules, with two differences: the sources process sends the key of your connection along, to GitHub only and only in the request's header, never in the address. And what it fetches so lies in a cache for you alone. For the connection itself it also talks to GitHub: when you connect, when the list is loaded, when the keys are renewed and when you disconnect.

## Files no model gets {#deny}

Whatever the source holds: \`.env\` files, keys and certificates (\`.pem\`, \`.key\`, \`.p12\`, \`.pfx\`, \`.keystore\`), \`auth.json\`, SSH keys (\`id_rsa\` and the like), \`.npmrc\` and \`.netrc\`.

## What goes to the providers {#providers}

Every model call contains the brief, parts of the document and the discussion, and the excerpts of the sources the model read. That goes to the provider of that model. Only the model process holds credentials.

## Texts of the models {#untrusted}

What a model writes is not trusted. The page shows it as text: HTML is escaped, and a link that does not point to \`http\`, \`https\` or \`mailto\` is reduced to its text. The difference between versions is shown as plain text.

## Limits {#limits}

| What | Limit |
|---|---|
| Models per run | 3 to 5 |
| Agents per model | 1 to 3 |
| Rounds per table | at most 8 |
| Section | 24 kB |
| Document | 96 kB, at most 40 sections |
| Message | 2000 characters; at most 12 per model and round, 8 per thread |
| Objections per ballot | at most 6 |
| Points per document in the comparison | at most 3; at most 6 in the final round |
| Tasks per room | 30 |

## Budget and use {#budget}

- Every run has a budget; a model call is admitted only when its estimated use still fits.
- A visitor's run gets \`FORUM_RUN_BUDGET_TOKENS\` at most (default 300 000), and all runs of one address together \`FORUM_TOKENS_PER_IP_DAY\` a day at most.
- All model processes together make at most \`FORUM_LLM_PER_MIN\` calls a minute and \`FORUM_LLM_PER_DAY\` a day.

## What is not verified yet {#open}

The forum is under development. Runs with real models are not evaluated yet: how reliably real models write the forms asked for is not measured.`,
		},
	},
	{
		id: "help.topic.own_access",
		section: "configure",
		title: { de: "Konto und eigener Modellzugang", en: "Account and your own model access" },
		short: {
			de: "Ein Konto erstellen, eigene API-Schlüssel eintragen, Modelle wählen: wo die Schlüssel liegen und was sie bezahlen.",
			en: "Create an account, enter API keys of your own, choose models: where the keys lie and what they pay for.",
		},
		body: {
			de: `## Überblick {#overview}

Nach dieser Seite hast du ein Konto und kannst mit eigenen Schlüsseln Läufe starten. Die Modelle der Installation nutzen nur Administratorinnen und Administratoren. Alle anderen bringen eigene API-Schlüssel mit, auch wer in einen Raum eingeladen wurde.

## Ein Konto erstellen {#account}

Ist die Registrierung offen, steht auf der Anmeldeseite **Konto erstellen**. Der Knopf führt zum Anmeldedienst; nach dem Formular kommst du angemeldet zurück. Deine E-Mail-Adresse wird zurzeit nicht überprüft.

Ein neues Konto hat noch keine Räume und keinen Modellzugang. Räume legst du selbst an, oder jemand lädt dich ein ([Anmelden](help.topic.signing_in#invite)). In FILES (spaces-files) hast du damit **noch kein Konto**. Das legt die Verwaltung von FILES an, zusammen mit einem eigenen Workspace. Du brauchst es nur, wenn du selbst in FILES arbeitest oder dort Ordner freigibst. Siehe [FORUM und FILES](help.topic.forum_and_files#who).

## Einen Schlüssel eintragen {#key}

Unter **Einstellungen → Mein Modellzugang** stehen die Anbieter, für die du einen Schlüssel eintragen kannst. Klick bei deinem Anbieter auf **Schlüssel eintragen** und beantworte die Frage darunter. Du gibst immer nur einen Schlüssel auf einmal ein.

- **Testen** schickt einen kurzen Aufruf an ein Modell. Er kostet ein paar Tokens auf deinem Schlüssel.
- **Entfernen** löscht den Schlüssel. Ab dem nächsten Aufruf wird er nicht mehr verwendet, auch in einem laufenden Lauf. Ein Aufruf, der gerade beim Anbieter ist, läuft noch zu Ende.

Es gehen nur API-Schlüssel, keine Anmeldung mit einem Abo. Kann ein Anbieter auf diesem Server nicht sicher angeboten werden, fehlt er in der Liste.

## Modelle wählen {#models}

Ist ein Schlüssel eingetragen, stehen unter **Meine Modelle** alle Modelle, die er erreicht. Wähle die Modelle für dein Startformular aus, höchstens 40, und speichere die Auswahl. Ein Lauf braucht mindestens drei verschiedene Modelle. Ein einziger Schlüssel kann dafür reichen.

Die Sätze „Stark“ und „Günstig“ werden aus deiner Auswahl gebildet. „Stark“ nimmt die teuersten Modelle von drei Anbietern. Sieh dir vor dem Start die Kostenvorschau an.

## Wer bezahlt {#costs}

Ein Lauf läuft immer auf dem Zugang der Person, die ihn startet. Das gilt auch in einem Raum, der jemand anderem gehört. Deine Schlüssel nutzt nie jemand anderes, und deine Läufe nutzen nie die Schlüssel der Installation. Fehlt dir ein Modell, startet der Lauf nicht.

Das Budget eines Laufs gilt wie immer. Die Tagesgrenze der Installation pro Person gilt für deine eigenen Schlüssel nicht. Dafür gibt es eine Grenze gegen Läufe, die aus dem Ruder laufen: normalerweise 20 Aufrufe pro Minute und 500 pro Tag. Deine Rechnung kennt nur der Anbieter, FORUM rechnet mit Listenpreisen. Setz deshalb auch beim Anbieter eine Kostengrenze.

## Was nicht dabei ist {#limits}

- In Läufen auf eigenen Schlüsseln gibt es keine Websuche, auch wenn der Raum sie erlaubt.
- Du kannst immer nur einen Lauf gleichzeitig starten, mit einem Agenten pro Modell. Für Läufe auf eigenen Schlüsseln gibt es normalerweise vier Plätze. Sind alle belegt, versuch es später noch einmal. Dauert ein Lauf länger als normalerweise sechs Stunden, wird er beendet, sobald jemand den nächsten Lauf auf eigenen Schlüsseln startet. Das gilt auch für einen Lauf, der in einem geschlossenen verschlüsselten Raum wartet.
- Dir können höchstens 20 Räume gehören. Räume, in die du eingeladen bist, zählen nicht mit.
- Alle deine Räume zusammen haben normalerweise 8 MB Speicher. Dazu zählt alles, was darin liegt, auch Beiträge anderer und Ergebnisse von Läufen. Wie viel belegt ist, steht unter **Mein Modellzugang**. Ist der Speicher voll, kommt in deinen Räumen nichts mehr dazu, und ein Lauf auf eigenen Schlüsseln endet dort beim nächsten Modellaufruf. Platz schaffst du, indem du Bilder entfernst. Räume und Aufgaben lassen sich nicht löschen. Auch der gemeinsame Speicher für die Räume aller Personen kann voll sein, dann hilft nur der Betreiber.
- Für Dokumente, Bilder und PDFs gelten dieselben Grenzen wie für alle.

## Wo die Schlüssel liegen {#where}

Dein Schlüssel liegt in einer Datei nur für dich, beim Modell-Prozess auf diesem Server. Er steht nicht im gemeinsamen Space und damit auch nicht in dessen Backups. Dort steht nur, für welche Anbieter du einen Schlüssel hast und welche Modelle er erreicht. Was du eintippst, kommt beim Web-Prozess an. Er verschlüsselt es sofort für den Modell-Prozess und speichert es nicht.

Wer den Server betreibt, könnte die Schlüssel trotzdem lesen. Nimm einen eigenen Schlüssel nur für FORUM, damit du ihn beim Anbieter jederzeit sperren kannst. Geht der Speicher des Servers verloren, trägst du den Schlüssel neu ein.

## GitHub {#github}

Unter **Einstellungen → GitHub** verbindest du dein GitHub-Konto. Dann lesen die Modelle Repositories, die du auf GitHub freigibst, als Quelle einer Aufgabe. Die Schritte, wer was sieht und wie du es beendest, stehen in [GitHub-Repositories](help.topic.github#overview).

## KI-Clients {#ai_clients}

Ein KI-Client wie Claude, den du über MCP mit deinen Räumen verbindest, startet Läufe ebenfalls nur mit deinem eigenen Modellzugang, bis zu einer Grenze in Dollar pro Tag, die du beim Verbinden setzt. Siehe [Einen KI-Client verbinden](help.topic.ai_clients#overview).`,
			en: `## Overview {#overview}

After this page you have an account and can start runs with keys of your own. Only administrators use the installation's models. Everyone else brings API keys of their own, people invited to a room too.

## Create an account {#account}

When registration is open, the sign-in page shows **Create account**. The button leads to the sign-in service; after the form you come back signed in. Your e-mail address is not verified at present.

A new account has no rooms and no model access yet. You make rooms yourself, or somebody invites you ([Signing in](help.topic.signing_in#invite)). In FILES (spaces-files) this gives you **no account yet**. The administrators of FILES create that one, together with a workspace of its own. You only need it if you work in FILES yourself or share folders there. See [FORUM and FILES](help.topic.forum_and_files#who).

## Enter a key {#key}

Under **Settings → My model access** are the providers you can enter a key for. Click **Enter a key** at your provider and answer the question below it. You enter only one key at a time.

- **Test** sends one short call to a model. It costs a few tokens on your key.
- **Remove** deletes the key. From the next call on it is no longer used, in a run that is going too. A call already at the provider still finishes.

Only API keys work, not signing in with a subscription. A provider that cannot be offered safely on this server is missing from the list.

## Choose models {#models}

Once a key is entered, **My models** lists every model it reaches. Choose the models for your start form, at most 40, and save the choice. A run needs at least three different models. A single key can be enough for that.

The sets "Strong" and "Cheap" are made from your choice. "Strong" takes the dearest models of three providers. Look at the cost preview before you start.

## Who pays {#costs}

A run always uses the access of the person who starts it, in a room that belongs to somebody else too. Nobody else ever uses your keys, and your runs never use the installation's. If you lack a model, the run does not start.

A run's budget holds as always. The installation's daily limit per person does not apply to your own keys. Instead there is a limit against runs that get out of hand: normally 20 calls a minute and 500 a day. Only the provider knows your bill; FORUM works with list prices. So set a spending limit at the provider as well.

## What is not included {#limits}

- Runs on your own keys have no web search, even if the room allows it.
- You can have only one run going at a time, with one agent per model. Runs on people's own keys normally have four places. If all are taken, try again later. A run that takes longer than normally six hours is ended when someone starts the next run on their own keys. This includes a run waiting in a closed encrypted room.
- You can own at most 20 rooms. Rooms you are invited to do not count.
- All your rooms together normally have 8 MB of storage. Everything in them counts, what others add and the results of runs too. **My model access** shows how much is used. When it is full, nothing more can be added to your rooms, and a run on people's own keys there ends at its next model call. Removing pictures frees storage. Rooms and tasks cannot be deleted. The shared storage for everyone's rooms can be full as well; then only the operator can help.
- Documents, pictures and PDFs have the same limits as for everyone.

## Where the keys lie {#where}

Your key lies in a file just for you, with the model process on this server. It is not in the shared Space, and so not in its backups either. The Space holds only which providers you have a key for and which models it reaches. What you type reaches the web process. It encrypts it for the model process at once and does not store it.

Whoever runs the server could still read the keys. Use a key made just for FORUM, so you can block it at the provider at any time. If the server's storage is lost, you enter the key again.

## GitHub {#github}

Under **Settings → GitHub** you connect your GitHub account. The models then read repositories you give on GitHub as a task's source. The steps, who sees what and how you end it are in [GitHub repositories](help.topic.github#overview).

## AI clients {#ai_clients}

An AI client such as Claude that you connect to your rooms over MCP also starts runs only on your own model access, up to a cap in dollars per day you set when connecting. See [Connect an AI client](help.topic.ai_clients#overview).`,
		},
	},
	{
		id: "help.topic.github",
		section: "configure",
		title: { de: "GitHub-Repositories", en: "GitHub repositories" },
		short: {
			de: "Dein GitHub-Konto verbinden, Repositories freigeben und als Quelle einer Aufgabe wählen: wer was sieht und wie du es beendest.",
			en: "Connect your GitHub account, give repositories and choose them as a task's source: who sees what and how you end it.",
		},
		body: {
			de: `## Überblick {#overview}

Mit einer GitHub-Verbindung lesen die Modelle deine eigenen Repositories auf GitHub, auch private, und du kannst ein Ergebnis als Commit auf einen eigenen Branch schreiben lassen. Geschrieben wird nur, wenn du es im Raum auslöst, nur auf Branches \`forum/…\`, nie auf den Hauptbranch. Zum Lesen sind drei Schritte nötig, jeder an seiner Stelle:

1. **Verbinden:** unter **Einstellungen → GitHub**, einmal.
2. **Repositories freigeben:** auf GitHub, einmal, später jederzeit zu ändern.
3. **Als Quelle wählen:** beim Anlegen einer Aufgabe, jedes Mal.

Bietet die Installation keine Verbindung an, fehlt der Abschnitt **GitHub** in den Einstellungen. Du brauchst ein FORUM-Konto ([Anmelden](help.topic.signing_in#overview)) und ein Konto auf github.com.

## 1 Verbinden {#connect}

Unter **Einstellungen → GitHub** klickst du **Mit GitHub verbinden**. Die Seite wechselt zu github.com.

- Du meldest dich **auf github.com** an, nicht in FORUM. FORUM fragt nie nach deinem GitHub-Namen oder -Passwort und bekommt beides nie zu sehen.
- GitHub zeigt zuerst eine Kontoauswahl. Dort wählst du eines der Konten, mit denen du in diesem Browser bei GitHub angemeldet bist, oder meldest dich mit einem weiteren an. Dann fragt GitHub nach deiner Zustimmung; hast du schon einmal zugestimmt, schickt es dich gleich zurück.
- GitHub zeigt, was die App **code-forum** darf: bei den Repositories Lesen von Metadaten und Lesen und Schreiben von Code (Contents). Geschrieben wird trotzdem nur, wenn du es im Raum auslöst (Schritt 4). Die Zeile „Act on your behalf“ zeigt GitHub bei jeder App; sie gilt nur im Rahmen dieser Rechte.

Danach bist du wieder in den Einstellungen, und dort steht **Verbunden als** mit deinem GitHub-Namen. Die Verbindung allein gibt FORUM noch kein Repository. Ein Verbinden, das nicht in diesem Browser begonnen hat, älter als zehn Minuten ist oder schon einmal benutzt wurde, wird abgewiesen; dann verbindest du einfach neu.

**Ein anderes Konto:** **Trennen**, dann **Mit GitHub verbinden** und in der Kontoauswahl das andere Konto wählen oder hinzufügen.

## 2 Repositories freigeben {#grant}

Steht unter **Verbunden als** der Hinweis „Noch ein Schritt“, klickst du **Repositories freigeben**. Auf GitHub:

1. Wähle dein Konto oder eine Organisation. Für eine Organisation darf das nur, wer dort Owner ist; als Mitglied kannst du die Freigabe dort beantragen.
2. Wähle **Only select repositories** und darunter die Repositories, oder **All repositories**. Mit „All“ kommen auch Repositories dazu, die du später anlegst.
3. Klick **Install**.

GitHub schickt dich zurück in die Einstellungen. Dort steht jetzt **FORUM erreicht N Repositories** mit der Liste; „privat“ markiert private. Erscheint ein Repository nicht sofort, klick **Neu laden**. Mehr als 300 zeigt die Liste nicht.

FORUM erreicht genau die Repositories, die beides sind: hier freigegeben und für dein Konto lesbar. Die Auswahl änderst du mit **Auswahl auf GitHub ändern**. Was du dort wegnimmst, kann keine neue Aufgabe mehr wählen.

## 3 Als Quelle einer Aufgabe {#source}

Im Raum öffnest du **Neue Aufgabe** und darunter **Mehr**:

1. **Meine GitHub-Repositories laden** holt die Liste. Der Knopf fehlt, solange du nicht verbunden bist.
2. Bei **Repository von GitHub** wählst du eines.
3. Bei **Branch, Tag oder Commit** trägst du ein, welcher Stand gelesen wird, etwa \`main\`, \`v1.2\` oder eine Commit-ID. Leer bleibt der Standard-Branch des Repositories.
4. Bei einem **privaten** Repository setzt du den Haken **Ich teile dieses private Repository mit allen jetzigen und späteren Mitgliedern dieses Raums**. Ohne ihn lässt sich die Aufgabe nicht anlegen.
5. **Aufgabe anlegen.**

Die Quelle wird immer über deine Verbindung gelesen. Trennst du sie, können die Modelle sie nicht mehr lesen, für niemanden im Raum, bis du dich mit demselben GitHub-Konto wieder verbindest ([Trennen](help.topic.github#disconnect)).

Beim Anlegen prüft FORUM mit deiner Verbindung, ob du das Repository noch erreichst, und holt dann genau **einen Commit**: ohne Vorgeschichte, ohne Tags, ohne Submodule, höchstens 200 MB und 60 Sekunden. Das kann ein paar Sekunden dauern. Die Aufgabe ist auf diesen Commit festgelegt. Was danach im Repository geschieht, ändert die Aufgabe nicht; den Commit nennt der Anhang des Ergebnisses. Für einen neueren Stand legst du eine neue Aufgabe an.

Eine Aufgabe hat höchstens ein Repository. Wählen kannst du nur deine eigenen; ein Repository, das jemand anderes verbunden hat, nicht, auch wenn du seinen Namen kennst. Dateien mit Schlüsseln und lokalen Einstellungen bekommt kein Modell ([Sicherheit und Grenzen](help.topic.safety_and_limits#deny)).

## 4 Ergebnis auf einen Branch schreiben {#push}

Im Bereich **Plan** eines Raums öffnest du **Nach GitHub**. Der Bereich erscheint, wenn du mit GitHub verbunden bist und im Raum schreiben darfst.

1. **Meine GitHub-Repositories laden.** War ein GitHub-Repository Quelle der Aufgabe, ist es vorgewählt.
2. **Branch:** leer bleibt \`forum/\` und der Name der Aufgabe, etwa \`forum/golomb\`. Ein eigener Name muss mit \`forum/\` beginnen und darf Kleinbuchstaben, Ziffern, \`.\`, \`_\` und \`-\` enthalten.
3. **Ordner im Repository:** vorgegeben ist \`forum\`; leer ist die Wurzel des Repositories.
4. **Vorschau** zeigt Repository, Branch, Fassung, Dateigrößen und erkannte Überschreibungen. Ändert sich der Inhalt oder der Zielstand, ist eine neue Vorschau nötig.
5. **Auf den Branch committen** bestätigt den Export. Für ein öffentliches Ziel heißt die Schaltfläche **Öffentlich veröffentlichen und committen**. Danach zeigt FORUM den Commit-Link. Bei identischen Dateien auf einem bestehenden Branch bleibt dessen Commit bestehen.

Geschrieben wird, was auch das Speichern in den Projektordner schreibt: das Dokument als \`<name>.md\` und, bei einer angenommenen [Fassung](help.topic.words#version), die Skripte, die es zitiert, als \`scripts/<id>.js\` oder \`.py\`. Ist die Fassung nicht angenommen, kommen keine Skripte mit.

**Code-Dateien:** Verlangt die Aufgabe Code (ein Programm in C, TypeScript, Python, …), schreiben die Modelle jede Datei ganz in einen Codeblock, dessen erste Zeile Sprache und Pfad nennt, etwa \`\` \`\`\`c file=src/ruler.c \`\`. Jeder solche Block wird als eigene Datei an diesem Pfad geschrieben, **ab der Wurzel des Repositories**, nicht im Ordner des Dokuments. Kommt ein Pfad zweimal vor, gilt der spätere Block. Codeblöcke ohne \`file=\` bleiben nur im Dokument. Pfade unter \`.github/\` oder mit \`..\` werden nicht geschrieben; die Vorschau nennt sie. Willst du Code, schreib es in die Aufgabe, etwa „Schreibe das Programm als Dateien src/*.c“.

- Gibt es den Branch noch nicht, entsteht er vom neuesten Stand des Hauptbranches. Gibt es ihn, kommt ein Commit obenauf. FORUM schreibt nie mit Force, nie auf den Hauptbranch des Repositories und nie unter \`.github/\`.
- Der Commit läuft über **deine** Verbindung: Er steht auf GitHub unter deinem Konto, und er geht nur dort, wo dein Konto selbst schreiben darf. Wer eine Quelle verbunden hat, spielt dabei keine Rolle.
- Ein Commit auf einen Branch kann die Automatisierung des Repositories starten (GitHub Actions mit „on: push“), mit Code, den Modelle geschrieben haben. Prüf das, bevor du in ein Repository mit solcher Automatisierung schreibst.
- Höchstens 200 Dateien und 10 MB je Export.

Damit FORUM schreiben darf, muss die App **code-forum** auf GitHub die Berechtigung **Contents: Read and write** haben. Das stellt der Betreiber ein; wer die App installiert hat, bestätigt die neue Berechtigung danach auf github.com unter **Settings → Applications → code-forum → Review request**. Solange das fehlt, meldet FORUM „GitHub lets FORUM only read so far“.

## Wer was sieht {#who}

- **Alle im Raum**, auch wer nur mitliest, sehen den Namen des Repositories, den Commit und alles, was die Modelle daraus lesen und schreiben. Wähle ein privates Repository nur in einem Raum, dessen Personen es sehen dürfen.
- **Die Modellanbieter** bekommen die Auszüge, die die Modelle lesen ([Was dieses System verlässt](help.topic.what_leaves#providers)).
- **Andere Personen** können dein Repository in keiner Aufgabe wählen. FORUM legt, was mit deiner Verbindung geholt wurde, für dich allein ab.

## Trennen {#disconnect}

**Trennen** in den Einstellungen widerruft die Erlaubnis bei GitHub und löscht in FORUM deine Zugangsdaten und deine abgelegten Repositories. Die App bleibt auf GitHub installiert: Entfernen kannst du sie auf github.com unter **Settings → Applications → Installed GitHub Apps → code-forum → Configure → Uninstall**. Widerrufst du dort unter **Authorized GitHub Apps**, endet die Verbindung beim nächsten Zugriff von FORUM.

**Wichtig für Aufgaben mit deinem Repository als Quelle:** Beim Trennen wird der Quellen-Cache im Arbeitsspeicher und auf dem Datenträger gelöscht. Die Aufgaben behalten den Verweis auf ihren Commit, aber die Modelle können die Quelle danach **nicht mehr lesen, für niemanden im Raum**: Gelesen wird immer über die Verbindung dessen, der die Quelle angelegt hat. Verbindest du dich mit demselben GitHub-Konto wieder, lesen sie wieder. Bereits erzeugte Texte und Ergebnisse bleiben im Raum.

## Wo die Zugangsdaten liegen {#where}

Die Schlüssel, die GitHub für deine Verbindung ausgibt, liegen in einer Datei nur für dich, beim Quellen-Prozess auf diesem Server. Sie stehen nicht im gemeinsamen Space und nicht in dessen Backups; dort steht nur, als wer du verbunden bist. Ein Schlüssel gilt acht Stunden und wird von selbst erneuert. Wird die Verbindung etwa sechs Monate nicht benutzt, endet sie. Wer den Server betreibt, könnte die Schlüssel lesen. Deshalb erreicht die App nur, was du freigibst, und FORUM schreibt nur, wenn du es im Raum auslöst, und nur auf Branches \`forum/…\`.

## Wenn etwas nicht geht {#problems}

| Meldung | Was zu tun ist |
|---|---|
| „Noch ein Schritt: Gib FORUM auf GitHub Repositories frei“ | Schritt 2: **Repositories freigeben**. |
| „your GitHub connection does not reach it“ beim Anlegen | Das Repository ist nicht (mehr) freigegeben, oder dein Konto darf es nicht lesen. **Auswahl auf GitHub ändern**. |
| „Not connected to GitHub“ | Erst verbinden (Schritt 1). |
| „The connection to GitHub has ended“ | Auf GitHub widerrufen, die App entfernt oder lange nicht benutzt: neu verbinden. |
| „This connection was not begun in this browser, has expired or was used already“ | **Mit GitHub verbinden** noch einmal, im selben Browser. |
| „GitHub lets FORUM only read so far“ beim Schreiben | Die App darf noch nicht schreiben: Der Betreiber stellt **Contents: Read and write** ein, dann bestätigst du die Anfrage auf GitHub. |
| „your GitHub account may not write there“ | Dein Konto hat in diesem Repository keine Schreibrechte, oder es ist nicht freigegeben. |
| „the branch moved on GitHub meanwhile“ | Jemand hat gleichzeitig auf den Branch geschrieben: noch einmal **Vorschau** und committen. |`,
			en: `## Overview {#overview}

With a GitHub connection the models read your own repositories on GitHub, private ones too, and you can have a result written as a commit onto a branch of its own. FORUM writes only when you start it in the room, only to branches \`forum/…\`, never to the main branch. Reading takes three steps, each in its place:

1. **Connect:** under **Settings → GitHub**, once.
2. **Give repositories:** on GitHub, once, to be changed at any time.
3. **Choose as a source:** when you create a task, each time.

If the installation offers no connection, the section **GitHub** is missing from the settings. You need a FORUM account ([Signing in](help.topic.signing_in#overview)) and an account on github.com.

## 1 Connect {#connect}

Under **Settings → GitHub** you click **Connect GitHub**. The page moves to github.com.

- You sign in **on github.com**, not in FORUM. FORUM never asks for your GitHub name or password and never sees either.
- GitHub first shows an account picker. There you choose one of the accounts signed in to GitHub in this browser, or sign in with another one. Then GitHub asks for your consent; if you agreed before, it sends you back at once.
- GitHub shows what the App **code-forum** may do: for repositories, reading metadata and reading and writing code (Contents). Even so it writes only when you start it in the room (step 4). The line "Act on your behalf" GitHub shows for every App; it holds only within these rights.

You are then back in the settings, and they say **Connected as** with your GitHub name. The connection alone gives FORUM no repository yet. A connection that did not begin in this browser, is older than ten minutes or was used already is refused; then simply connect again.

**Another account:** **Disconnect**, then **Connect GitHub** and choose or add the other account in the account picker.

## 2 Give repositories {#grant}

When **Connected as** is followed by "One more step", you click **Give repositories**. On GitHub:

1. Choose your account or an organization. For an organization, only an owner may do this; as a member you can request it there.
2. Choose **Only select repositories** and the repositories below, or **All repositories**. "All" includes repositories you create later.
3. Click **Install**.

GitHub sends you back to the settings. They now say **FORUM reaches N repositories** with the list; "private" marks private ones. If a repository does not appear at once, click **Reload**. The list shows at most 300.

FORUM reaches exactly the repositories that are both: given here and readable for your account. You change the choice with **Change the choice on GitHub**. What you take away there no new task can choose.

## 3 As a task's source {#source}

In the room you open **New task** and in it **More**:

1. **Load my GitHub repositories** fetches the list. The button is missing while you are not connected.
2. At **Repository from GitHub** you choose one.
3. At **Branch, tag or commit** you enter which state is read, such as \`main\`, \`v1.2\` or a commit ID. Left empty, it is the repository's default branch.
4. For a **private** repository you tick **I share this private repository with all current and future members of this room**. Without it the task cannot be created.
5. **Create task.**

The source is always read through your connection. If you disconnect it, the models can no longer read it, for nobody in the room, until you connect the same GitHub account again ([Disconnect](help.topic.github#disconnect)).

When the task is created, FORUM checks with your connection that you still reach the repository, then fetches exactly **one commit**: without history, tags or submodules, at most 200 MB and 60 seconds. This can take a few seconds. The task is fixed to that commit. What happens in the repository later does not change the task; the appendix of the result names the commit. For a newer state you create a new task.

A task has at most one repository. You can choose only your own; not one somebody else connected, even if you know its name. Files with keys and local settings no model gets ([Safety and limits](help.topic.safety_and_limits#deny)).

## 4 Write a result onto a branch {#push}

In the **Plan** pane of a room you open **To GitHub**. It is there when you are connected to GitHub and may write in the room.

1. **Load my GitHub repositories.** If a GitHub repository was the task's source, it is chosen already.
2. **Branch:** left empty, it is \`forum/\` and the task's name, such as \`forum/golomb\`. A name of your own starts with \`forum/\` and has small letters, digits, \`.\`, \`_\` and \`-\`.
3. **Folder in the repository:** \`forum\` is given; empty is the repository's root.
4. **Preview** shows the repository, branch, version, file sizes and detected overwrites. If the contents or destination change, make a new preview.
5. **Commit to the branch** confirms the export. For a public target the button is **Publish publicly and commit**. FORUM then shows the commit link. If the files are identical on an existing branch, the commit stays unchanged.

What is written is what saving to the project folder writes: the document as \`<name>.md\` and, for an accepted [version](help.topic.words#version), the scripts it cites as \`scripts/<id>.js\` or \`.py\`. For a version not accepted no scripts go.

**Code files:** where the task asks for code (a program in C, TypeScript, Python, …), the models write each file whole in a code block whose first line names the language and the path, such as \`\` \`\`\`c file=src/ruler.c \`\`. Each such block is written as a file of its own at that path, **from the repository's root**, not in the document's folder. If a path comes twice, the later block counts. Code blocks without \`file=\` stay in the document only. Paths under \`.github/\` or with \`..\` are not written; the preview names them. If you want code, say so in the task, such as "Write the program as files src/*.c".

- If the branch is not there yet, it is made from the newest state of the main branch. If it is there, one commit goes on top. FORUM never forces, never writes to the repository's main branch and never under \`.github/\`.
- The commit goes through **your** connection: on GitHub it is under your account, and it works only where your account may write itself. Who connected a source does not matter.
- A commit to a branch can start the repository's automation (GitHub Actions with "on: push"), with code models wrote. Check that before writing into a repository with such automation.
- At most 200 files and 10 MB per export.

For FORUM to write, the App **code-forum** needs the permission **Contents: Read and write** on GitHub. The operator sets it; whoever installed the App then approves the new permission on github.com under **Settings → Applications → code-forum → Review request**. Until then FORUM says "GitHub lets FORUM only read so far".

## Who sees what {#who}

- **Everyone in the room**, those who only read along too, sees the repository's name, the commit and everything the models read from it and write. Choose a private repository only in a room whose people may see it.
- **The model providers** get the excerpts the models read ([What leaves this system](help.topic.what_leaves#providers)).
- **Other people** cannot choose your repository in any task. What was fetched with your connection FORUM keeps for you alone.

## Disconnect {#disconnect}

**Disconnect** in the settings revokes the permission at GitHub and deletes your credentials and your fetched repositories in FORUM. The App stays installed on GitHub: you remove it on github.com under **Settings → Applications → Installed GitHub Apps → code-forum → Configure → Uninstall**. If you revoke it there under **Authorized GitHub Apps**, the connection ends at FORUM's next access.

**Important for tasks with your repository as a source:** disconnecting clears the source cache in memory and on disk. The tasks keep their commit reference, but the models can then **no longer read the source, for nobody in the room**: it is always read through the connection of whoever added it. Connect the same GitHub account again and they read again. Text and results already produced stay in the room.

## Where the credentials lie {#where}

The keys GitHub issues for your connection lie in a file just for you, with the sources process on this server. They are not in the shared Space nor in its backups; it holds only whom you are connected as. A key lasts eight hours and is renewed by itself. A connection not used for about six months ends. Whoever runs the server could read the keys. That is why the App reaches only what you give it, and FORUM writes only when you start it in the room, and only to branches \`forum/…\`.

## When something does not work {#problems}

| Message | What to do |
|---|---|
| "One more step: give FORUM repositories on GitHub" | Step 2: **Give repositories**. |
| "your GitHub connection does not reach it" when creating a task | The repository is not (or no longer) given, or your account may not read it. **Change the choice on GitHub**. |
| "Not connected to GitHub" | Connect first (step 1). |
| "The connection to GitHub has ended" | Revoked on GitHub, the App removed or not used for long: connect again. |
| "This connection was not begun in this browser, has expired or was used already" | **Connect GitHub** once more, in the same browser. |
| "GitHub lets FORUM only read so far" when writing | The App may not write yet: the operator sets **Contents: Read and write**, then you approve the request on GitHub. |
| "your GitHub account may not write there" | Your account has no write rights in that repository, or it is not given to FORUM. |
| "the branch moved on GitHub meanwhile" | Someone wrote to the branch at the same time: **Preview** and commit once more. |`,
		},
	},
	{
		id: "help.topic.ai_clients",
		section: "configure",
		title: { de: "Einen KI-Client verbinden", en: "Connect an AI client" },
		short: {
			de: "Claude, Claude Code oder einen anderen MCP-Client mit deinen Räumen verbinden: was der Client darf, wie viel er für Läufe ausgeben darf und wie du die Verbindung beendest.",
			en: "Connect Claude, Claude Code or another MCP client to your rooms: what the client may do, how much it may spend on runs and how you end the connection.",
		},
		body: {
			de: `## Überblick {#overview}

Ein KI-Client, der MCP spricht, etwa Claude im Browser, Claude Code oder ChatGPT, kann deine Räume erreichen und darin mitarbeiten: Räume und Aufgaben lesen, Ergebnisse und Diskussionen lesen, Aufgaben anlegen, Läufe starten und anhalten, die offenen Fragen der Tische an dich sehen und beantworten, Nachrichten an den Tisch schreiben, Abschnitte des Dokuments schreiben, Einwände erheben und eine Fassung annehmen. Er handelt dabei als du, mit deiner Rolle in jedem Raum, nie mit mehr: Wo du nur zusiehst, liest er nur, und ein Raum, in den du nicht eingeladen bist, existiert für ihn nicht. Den Anschluss schaltet, wer FORUM betreibt, ein; ist er aus, fehlt der Abschnitt **Verbindungen** in den Einstellungen. Um in FORUM selbst mit einem Modell zu sprechen, nimmst du den Chat links auf der Seite: [Mit einem Modell chatten](help.topic.chat#overview).

## 1 Verbinden {#connect}

Die Adresse ist die von FORUM mit \`/api/mcp\` dahinter, etwa \`https://codeforum.eibrain.org/api/mcp\`. Unter **Einstellungen → Verbindungen → So verbindest du einen Client** steht sie zum Kopieren, mit dem fertigen Befehl für Claude Code.

**Claude im Browser (claude.ai) und die Claude-Apps**

1. Auf claude.ai **Einstellungen → Konnektoren** öffnen und **Benutzerdefinierten Konnektor hinzufügen** wählen.
2. Name: etwa \`FORUM\`; URL: die Adresse. Die erweiterten Einstellungen (OAuth-Client-ID und -Secret) bleiben leer: FORUM erkennt Claude an seiner Adresse. **Hinzufügen**.
3. Beim neuen Konnektor **Verbinden** wählen. Ein Fenster von FORUM öffnet sich; du meldest dich an wie sonst.
4. Es folgt die [Zustimmung](#consent). Nach **Allow** schließt sich das Fenster, und der Konnektor gilt als verbunden.
5. Im Chat den Konnektor im Werkzeug-Menü einschalten (**+** oder der Werkzeug-Knopf unter der Eingabe) und etwa fragen: „Welche Räume habe ich in FORUM?“

Der auf claude.ai hinzugefügte Konnektor steht auch in der Desktop- und der Handy-App bereit. In einer Team- oder Enterprise-Organisation fügt zuerst ein Owner den Konnektor in den Einstellungen der Organisation hinzu; jedes Mitglied verbindet ihn dann für sich.

**Claude Code**

1. Im Terminal: \`claude mcp add --transport http forum <Adresse>\`. Mit \`--scope user\` steht FORUM in jedem Projekt bereit, sonst nur im aktuellen.
2. Claude Code starten, \`/mcp\` eingeben, \`forum\` wählen und **Authenticate**. Der Browser öffnet die Anmeldung von FORUM und danach die Zustimmung.
3. Nach **Allow** meldet der Browser den Erfolg; im Terminal zeigt \`/mcp\` die Verbindung als verbunden.

**Andere MCP-Clients**

Andere KI-Clients, die MCP über HTTP mit OAuth sprechen, etwa ChatGPT, Cursor oder VS Code, verbinden sich genauso: einen entfernten MCP-Server (oft Konnektor oder eigener Server genannt) mit der Adresse hinzufügen, ohne Client-ID und Secret. Der Client findet die Anmeldung selbst und registriert sich, wo er das braucht, selbst; die Zustimmungsseite sagt dann, dass sich der Client selbst registriert hat und was er über sich sagt, nicht geprüft ist. Wie man einen Server hinzufügt, steht in der Hilfe des Clients. Ob andere Clients als Claude verbinden dürfen, entscheidet der Betrieb.

**Die Anmeldung** fragt nach dauerhaftem Zugang (Offline-Zugang), damit FORUM jede Viertelstunde prüfen kann, ob deine Anmeldung noch gilt. Antwortet sie mit \`not_allowed\`, fehlt deinem Konto beim Anmeldedienst die Rolle dafür; das richtet ein, wer FORUM betreibt.

## 2 Die Zustimmung {#consent}

Die Seite nennt den Client und fragt zweierlei:

- **Zugriff:** „Read, take part (tasks, messages, objections, sections, accepting versions), answer questions, start runs“ (lesen, mitarbeiten: Aufgaben, Nachrichten, Einwände, Abschnitte, Fassungen annehmen; Fragen beantworten, Läufe starten) oder „Read only“.
- **Dollar pro Tag** für Läufe (0: keine Läufe). Jeder Lauf, den der Client startet, nennt sein [Budget](help.topic.words#budget) in Dollar; die Budgets aller Läufe dieses Clients zählen je Tag (UTC) gegen diese Grenze, sobald der Lauf beginnt, nicht erst mit dem, was er verbraucht. Ein Lauf darüber wird abgelehnt. Eine Obergrenze für die Grenze gibt es nur, wenn der Betrieb eine festlegt; ohne sie sagt die Zustimmungsseite das ausdrücklich, und deine Zahl ist die einzige Grenze.

Läufe über einen Client zahlt immer **dein eigener Modellzugang** ([Eigener Modellzugang](help.topic.models_and_providers#overview)), wie Läufe, die du auf der Seite startest, auch wenn du Administratorin oder Administrator bist. Ohne eigenen Modellzugang startet ein Client keinen Lauf.

Verbindest du denselben Client noch einmal, fragt FORUM nicht erneut, und der Tag beginnt nicht von vorn; das gilt auch für einen Client, der sich bei jeder Verbindung neu registriert (gezählt nach der Adresse, zu der er zurückkehrt). Eine andere Grenze setzt du, indem du die Verbindung beendest und neu verbindest.

## 3 Was der Client sieht {#reach}

Inhalte deiner Räume gehen an den Client und sein Modell: Aufträge, Dokumente, Diskussionen. Was darin steht, haben Menschen und Modelle geschrieben; der Client bekommt es als Daten, nicht als Anweisung. Ein **verschlüsselter Raum** steht in der Liste als gesperrt; seinen Inhalt liest der Client nur, solange der Raum offen ist ([Verschlüsselte Räume](help.topic.encrypted_rooms#overview)). Er hält einen Raum nie selbst offen. Auf GitHub schreibt ein Client nichts.

**Mitarbeiten:** Was der Client schreibt, steht unter deinem Namen mit dem Zusatz „via“ und dem Namen des Clients, etwa „Olaf via Claude“, damit alle am Tisch sehen, woher es kommt. Einen Abschnitt schreibt er gegen die Fassung, die er gelesen hat; hat ihn inzwischen jemand anderes geändert, wird nichts überschrieben, und der Client bekommt den neuen Stand zurück. Der Client kann einem Raum folgen: Er wartet bis zu 50 Sekunden, ob ein Lauf beginnt oder endet, das Dokument sich ändert oder eine neue Frage an dich kommt, und fragt dann wieder. Ein Lauf wartet nicht auf ihn; Fragen, die er nicht beantwortet, bleiben für dich auf der Seite.

**Einzelaufrufe:** Ein Programm kann über die Verbindung auch einzelne Fragen an ein Modell stellen, ohne Lauf und ohne Tisch, etwa mit den Bildern einer Aufgabe. Bezahlt wird wie bei einem Lauf, den du startest; jeder Aufruf zählt vorher mit seinem schlimmsten Fall gegen die Grenze pro Tag. Ein Raum, den ein Programm nur dafür nutzt, braucht keinen Workspace und keinen Lauf: Bei der Aufgabe stehen unter **Einzelaufrufe** die Aufrufe der letzten drei Tage mit Modell, Zustand und Kosten, ohne Fragen und Antworten. Die Anleitung des Raums kannst du dann mit **Alle Bereiche zeigen** verlassen.

## 4 Die Verbindung beenden {#end}

Unter **Einstellungen → Verbindungen** stehen deine Verbindungen mit dem Client, der Grenze pro Tag und dem letzten Gebrauch. **Trennen** beendet eine sofort; der Client muss sich neu verbinden. Eine Verbindung endet auch, wenn deine Anmeldung beim Anmeldedienst widerrufen oder gesperrt wird (spätestens nach einer Viertelstunde), wenn sie 30 Tage nicht benutzt wurde und spätestens nach 90 Tagen.

## Wenn etwas nicht geht {#problems}

| Meldung | Was tun |
|---|---|
| „runs through a connection are paid by your own model access“ | Unter **Einstellungen → Mein Modellzugang** einen eigenen Schlüssel eintragen. |
| „above what is left of this client's daily cap“ | Kleineres Budget, morgen wieder, oder trennen und mit höherer Grenze neu verbinden. |
| „its daily cap is $0“ | Die Verbindung erlaubt keine Läufe: trennen und mit einer Grenze neu verbinden. |
| „this room is encrypted and closed“ | Den Raum auf der Seite öffnen, solange der Client ihn lesen soll. |
| „no such room“ | Du bist in diesem Raum nicht eingeladen, oder der Name stimmt nicht. |
| „Connections of AI clients are switched off here“ | Der Betrieb hat den Anschluss ausgeschaltet. |
| „This client is not allowed here.“ | Der Betrieb lässt hier nur bestimmte Clients zu (mindestens Claude und Claude Code). |
| „This request has expired or was used already.“ | Die Verbindung im Client neu beginnen; eine Anmeldung hat zehn Minuten. Sagt die Seite stattdessen „Connected“, steht die Verbindung: Fenster schließen. |
| \`not_allowed\` bei der Anmeldung | Deinem Konto fehlt beim Anmeldedienst der Offline-Zugang: an den Betrieb wenden. |`,
			en: `## Overview {#overview}

An AI client that speaks MCP, such as Claude in the browser, Claude Code or ChatGPT, can reach your rooms and take part in them: read rooms and tasks, read results and discussions, create tasks, start and stop runs, see and answer the tables' open questions to you, write messages to the table, write sections of the document, raise objections and accept a version. It acts as you, with your role in each room, never with more: where you only watch, it only reads, and a room you are not invited to does not exist for it. Whoever runs FORUM switches the connection on; when it is off, the part **Connections** is missing from the settings. To talk with a model inside FORUM instead, use the chat on the left of the page: [Chat with a model](help.topic.chat#overview).

## 1 Connecting {#connect}

The address is FORUM's with \`/api/mcp\` after it, such as \`https://codeforum.eibrain.org/api/mcp\`. Under **Settings → Connections → How to connect a client** it is ready to copy, with the finished command for Claude Code.

**Claude in the browser (claude.ai) and the Claude apps**

1. On claude.ai open **Settings → Connectors** and choose **Add custom connector**.
2. Name: for example \`FORUM\`; URL: the address. Leave the advanced settings (OAuth client ID and secret) empty: FORUM knows Claude by its address. **Add**.
3. Choose **Connect** beside the new connector. A window of FORUM opens; you sign in as always.
4. The [consent](#consent) follows. After **Allow** the window closes and the connector shows as connected.
5. In a chat, switch the connector on in the tools menu (**+** or the tools button below the input) and ask, for example: "Which rooms do I have in FORUM?"

The connector added on claude.ai is there in the desktop and phone apps too. In a Team or Enterprise organisation an owner adds the connector in the organisation's settings first; each member then connects it for themselves.

**Claude Code**

1. In a terminal: \`claude mcp add --transport http forum <address>\`. With \`--scope user\` FORUM is there in every project, otherwise only in the current one.
2. Start Claude Code, enter \`/mcp\`, choose \`forum\` and **Authenticate**. The browser opens FORUM's sign-in and then the consent.
3. After **Allow** the browser says so; back in the terminal \`/mcp\` shows the connection as connected.

**Other MCP clients**

Other AI clients that speak MCP over HTTP with OAuth, for example ChatGPT, Cursor or VS Code, connect the same way: add a remote MCP server (often called a connector or custom server) with the address, without a client ID or secret. The client finds the sign-in by itself and registers itself where it needs to; the consent page then says that the client registered itself and that what it says about itself is not checked. How to add a server is in the client's own help. Whether clients other than Claude may connect is the operator's choice.

**The sign-in** asks for lasting access (offline access), so that FORUM can check every quarter of an hour that your sign-in still holds. If it answers \`not_allowed\`, your account at the sign-in service lacks the role for it; whoever runs FORUM sets that up.

## 2 The consent {#consent}

The page names the client and asks two things:

- **Access:** "Read, take part (tasks, messages, objections, sections, accepting versions), answer questions, start runs" or "Read only".
- **Dollars per day** for runs (0: no runs). Each run the client starts names its [budget](help.topic.words#budget) in dollars; the budgets of all runs of this client count per day (UTC) against this cap as soon as the run begins, not only with what it uses. A run above it is refused. There is a highest cap only where the operator sets one; without it the consent page says so plainly, and your number is the only limit.

Runs through a client are always paid by **your own model access** ([Model access of your own](help.topic.models_and_providers#overview)), as runs you start on the page, also when you are an administrator. Without access of your own a client starts no run.

When you connect the same client again, FORUM does not ask again, and the day does not start anew; this holds for a client that registers itself anew with every connection too (counted by the address it returns to). A different cap you set by ending the connection and connecting again.

## 3 What the client sees {#reach}

Contents of your rooms go to the client and its model: briefs, documents, discussions. What they say was written by people and models; the client gets it as data, not as an instruction. An **encrypted room** is listed as locked; the client reads its contents only while the room is open ([Encrypted rooms](help.topic.encrypted_rooms#overview)). It never keeps a room open itself. A client writes nothing to GitHub.

**Taking part:** what the client writes stands under your name with "via" and the client's name, such as "Olaf via Claude", so everyone at the table sees where it comes from. It writes a section against the version it read; if somebody changed it meanwhile, nothing is overwritten and the client gets the new state back. The client can follow a room: it waits up to 50 seconds for a run to start or end, the document to change or a new question to you, and then asks again. A run does not wait for it; questions it does not answer stay on the page for you.

**Single calls:** over the connection a program can also put single questions to a model, without a run and without a table, for instance with a task's pictures. They are paid like a run you start; each call counts against the cap per day with its worst case before it is sent. A room a program uses only for this needs no workspace and no run: under **Single calls** at the task stand the calls of the last three days with model, state and cost, without questions and answers. You can then leave the room's guide with **Show all panes**.

## 4 Ending the connection {#end}

Under **Settings → Connections** your connections are listed with the client, the cap per day and the last use. **Disconnect** ends one at once; the client must connect again. A connection also ends when your sign-in at the identity provider is revoked or blocked (within a quarter of an hour), when it was not used for 30 days, and after 90 days at the latest.

## When something does not work {#problems}

| Message | What to do |
|---|---|
| "runs through a connection are paid by your own model access" | Add access of your own under **Settings → My model access**. |
| "above what is left of this client's daily cap" | A smaller budget, again tomorrow, or disconnect and connect again with a higher cap. |
| "its daily cap is $0" | The connection allows no runs: disconnect and connect again with a cap. |
| "this room is encrypted and closed" | Open the room on the page while the client is to read it. |
| "no such room" | You are not invited to this room, or the name is wrong. |
| "Connections of AI clients are switched off here" | The operator switched the connection off. |
| "This client is not allowed here." | The operator allows only certain clients here (at least Claude and Claude Code). |
| "This request has expired or was used already." | Start the connection again in the client; a sign-in has ten minutes. If the page says "Connected" instead, the connection was made: close the window. |
| \`not_allowed\` at the sign-in | Your account at the sign-in service lacks offline access: ask the operator. |`,
		},
	},
	{
		id: "help.topic.chat",
		section: "configure",
		title: { de: "Mit einem Modell chatten", en: "Chat with a model" },
		short: {
			de: "Der Chat links auf jeder Seite: ein Modell deines eigenen Zugangs, das deine Räume mit deiner Rolle sieht, Fragen beantwortet, Abschnitte schreibt und Läufe vorschlägt.",
			en: "The chat on the left of every page: a model of your own access that sees your rooms with your role, answers questions, writes sections and proposes runs.",
		},
		body: {
			de: `## Überblick {#overview}

Links unten öffnet **Chat** ein Fenster, das du mit « wieder einklappst; seinen rechten Rand ziehst du mit der Maus breiter oder schmäler (oder mit den Pfeiltasten, wenn er gewählt ist). Der Browser merkt sich, ob es offen war und wie breit. Darin sprichst du mit einem Modell, etwa Claude, GPT oder Gemini. Es arbeitet in FORUM für dich, mit deiner Rolle in jedem Raum, nie mit mehr: Es liest Räume, Aufgaben, Dokumente und Diskussionen, folgt einem Lauf, beantwortet die offenen Fragen der Tische an dich, schreibt Nachrichten, schreibt oder ergänzt Abschnitte, erhebt Einwände und nimmt eine Fassung an. Wo du nur zusiehst, liest es nur. Was es schreibt, steht unter deinem Namen mit „via“ und dem Modell, etwa „Olaf via claude-sonnet-4“.

Der Chat ist nicht dein Claude im Browser oder ChatGPT: Solche Clients erreichen FORUM von außen, siehe [Einen KI-Client verbinden](help.topic.ai_clients#overview). Der Chat ruft die Modelle selbst auf.

## Die Modelle und die Kosten {#models}

Der Chat nimmt die Modelle, die du unter Einstellungen → Mein Modell-Zugang gewählt hast ([Eigener Modell-Zugang](help.topic.own_access#overview)); jeder Aufruf zahlt dein Schlüssel, und die Grenzen pro Minute und Tag deines Zugangs gelten auch hier. Hast du mehrere Modelle, wählst du unten im Chat eines; jedes Gespräch merkt sich das zuletzt genutzte. Ohne eigenen Zugang zeigt der Chat einen Link dorthin. Eine Verwaltung von FORUM kann auch die Modelle der Installation wählen.

Ein Modell nutzt für eine Nachricht höchstens acht Werkzeuge, dann antwortet es. **Anhalten** beendet die Arbeit an der Nachricht. Gespräche bleiben sieben Tage nach ihrer letzten Nachricht, höchstens 20; ✕ löscht eines.

## Läufe {#run}

Einen Lauf startet das Modell nie selbst. Es schlägt ihn vor (Raum, Aufgabe, Budget), und der Chat zeigt den Vorschlag mit **Lauf starten** und **Verwerfen**. Erst dein Klick startet ihn, auf deinem Zugang, mit dem genannten Budget.

## Dateien in FILES {#files}

Wo FORUM mit FILES verbunden ist, zeigt der Chat **FILES verbinden**. Ein eigenes Fenster öffnet FILES: Du meldest dich dort an, wählst die Ordner und ob das Modell nur lesen oder auch schreiben darf, und stimmst zu. Danach liest, listet und schreibt das Modell in diesen Ordnern, als Verbindung „FORUM chat“, die FILES unter Verbindungen (/connections) zeigt; dort oder mit **FILES trennen** im Chat endet sie. Eine Datei entfernt das Modell nie selbst: Es schlägt es vor, und erst dein Klick auf **Entfernen** entfernt sie. FILES braucht ein eigenes Konto, das die Verwaltung von FILES anlegt; ohne es meldet FILES „No access“.

Derselbe Chat erscheint auch in FILES selbst, links auf der Seite, sobald du bei FORUM angemeldet bist.

**Was das Modell aus FILES liest, verlässt FILES:** Es geht an den Anbieter des Modells und liegt sieben Tage lang unverschlüsselt in den Chat-Einträgen von FORUM, gezählt zu deinem Speicher.

## Was das Modell sieht {#reach}

Inhalte deiner Räume gehen an das Modell und seinen Anbieter. Was darin steht, haben Menschen und Modelle geschrieben; das Modell bekommt es als Daten, nicht als Anweisung. **Verschlüsselte Räume** liest und schreibt der Chat nicht: Seine Gespräche werden nicht verschlüsselt gespeichert ([Verschlüsselte Räume](help.topic.encrypted_rooms#overview)).

## Wenn etwas nicht geht {#problems}

| Meldung | Was zu tun ist |
|---|---|
| „Choose one of your models“ | Unter Einstellungen → Mein Modell-Zugang einen Schlüssel eintragen und Modelle wählen. |
| „The model is still working on your last message“ | Warten oder **Anhalten**. |
| „The model call failed: …“ | Der Anbieter hat den Aufruf abgelehnt, etwa wegen Guthaben oder Grenzen; der Grund steht dabei. |
| „this room is encrypted …“ | Den Raum auf der Seite selbst bearbeiten. |`,
			en: `## Overview {#overview}

At the bottom left, **Chat** opens a panel you fold away again with «; drag its right edge with the mouse to make it wider or narrower (or use the arrow keys once it is selected). The browser remembers whether it was open and how wide. In it you talk with a model, such as Claude, GPT or Gemini. It works in FORUM for you, with your role in each room, never more: it reads rooms, tasks, documents and discussions, follows a run, answers the tables' open questions to you, writes messages, writes or adds sections, raises objections and accepts a version. Where you only watch, it only reads. What it writes stands under your name with "via" and the model, such as "Olaf via claude-sonnet-4".

The chat is not your Claude in the browser or ChatGPT: such clients reach FORUM from outside, see [Connect an AI client](help.topic.ai_clients#overview). The chat calls the models itself.

## The models and the costs {#models}

The chat takes the models you chose under Settings → My model access ([Model access of your own](help.topic.own_access#overview)); every call is paid by your key, and your access's limits per minute and day hold here too. With several models you choose one at the bottom of the chat; each conversation remembers the one used last. Without access of your own the chat shows a link there. An administrator of FORUM may also choose the installation's models.

A model uses at most eight tools for one message, then it answers. **Stop** ends the work on the message. Conversations stay seven days after their last message, at most 20; ✕ deletes one.

## Runs {#run}

The model never starts a run itself. It proposes one (room, task, budget), and the chat shows the proposal with **Start run** and **Discard**. Only your click starts it, on your access, with the budget named.

## Files in FILES {#files}

Where FORUM is linked to FILES, the chat shows **Connect FILES**. A window of its own opens FILES: you sign in there, choose the folders and whether the model may only read or also write, and consent. The model then reads, lists and writes in those folders, as the connection "FORUM chat", which FILES shows under Connections (/connections); it ends there or with **Disconnect FILES** in the chat. The model never removes a file itself: it proposes it, and only your click on **Remove** removes it. FILES needs an account of its own, which the administrators of FILES create; without one FILES says "No access".

The same chat appears in FILES itself, on the left of its page, once you are signed in to FORUM.

**What the model reads from FILES leaves FILES:** it goes to the model's provider and lies unencrypted in FORUM's chat entries for seven days, counted against your storage.

## What the model sees {#reach}

Contents of your rooms go to the model and its provider. What they say was written by people and models; the model gets it as data, not as an instruction. The chat neither reads nor writes **encrypted rooms**: its conversations are not stored encrypted ([Encrypted rooms](help.topic.encrypted_rooms#overview)).

## When something does not work {#problems}

| Message | What to do |
|---|---|
| "Choose one of your models" | Add a key under Settings → My model access and choose models. |
| "The model is still working on your last message" | Wait, or **Stop**. |
| "The model call failed: …" | The provider refused the call, for example for credit or limits; the reason is given. |
| "this room is encrypted …" | Work on the room on the page itself. |`,
		},
	},
	{
		id: "help.topic.models_and_providers",
		section: "configure",
		title: { de: "Modelle und Anbieter", en: "Models and providers" },
		short: {
			de: "Wie eine Administratorin oder ein Administrator den Modellen Zugang gibt: Schlüssel eintragen, anmelden, testen, entfernen.",
			en: "How an administrator gives the models access: enter a key, sign in, test, remove.",
		},
		body: {
			de: `## Überblick {#overview}

Die Modelle am Tisch kommen von Anbietern wie Anthropic, OpenAI oder Mistral. Jeder Anbieter braucht einen Zugang: einen Schlüssel oder eine Anmeldung mit deinem Konto dort. Unter **Einstellungen → Modelle und Anbieter** gibst du ihn, ohne den Server anzufassen. Das dürfen nur Administratorinnen und Administratoren.

## Wo der Zugang liegt {#where}

Nur der Modell-Prozess ruft Modelle auf, und nur er hält die Zugänge: in einer Datei, die nur er lesen kann. Die Seite und der gemeinsame Space sehen nie einen Schlüssel im Klartext. Was du in ein Feld der Anmeldung tippst, wird schon im Web-Prozess für genau diesen Modell-Prozess und genau diese Frage verschlüsselt und ist nach einer Minute weg, ob er es abgeholt hat oder nicht.

Zugänge aus der Umgebung des Servers (etwa \`ANTHROPIC_API_KEY\`) zeigt die Liste mit ihrer Herkunft. Ändern kann sie nur, wer den Server betreibt.

## Die Liste der Anbieter {#providers}

Oben stehen die Anbieter, die schon Zugang haben, mit seiner Art (Schlüssel oder angemeldet) und Herkunft. Die übrigen liegen in einer Falte darunter; das Suchfeld findet einen nach Namen. Laufen mehrere Modell-Prozesse, hat jeder seine eigene Liste und seine eigenen Zugänge.

## Einen Schlüssel eintragen {#key}

**Schlüssel eintragen** startet die Anmeldung des Anbieters. Sie fragt nacheinander, was sie braucht, meist nur den Schlüssel, manchmal auch eine Region oder ein Konto. Jede Frage erscheint unter dem Anbieter mit einem Feld und **Senden**. Den Schlüssel holst du dir in der Konsole des Anbieters; der Link steht oft schon in der Anmeldung.

## Mit einem Konto anmelden {#signin}

Manche Anbieter erlauben die Anmeldung mit einem Abo oder Konto statt eines Schlüssels. Die Anmeldung zeigt dann einen Link zum Öffnen, manchmal einen Code, den du dort eingibst, und fragt am Ende nach dem Code, den dir der Anbieter zeigt. Das geht auch vom Telefon: nichts muss auf dem Rechner des Modell-Prozesses geöffnet werden. Eine Anmeldung, die zehn Minuten keine Antwort bekommt, endet von selbst. **Abbrechen** beendet sie sofort.

## Eine Frage beantworten {#answer}

Was du in ein Feld der Anmeldung schreibst, geht verschlüsselt an den Modell-Prozess, der gefragt hat. Ein Tippfehler ist kein Problem: Die Anmeldung meldet, dass sie nicht geklappt hat, und du beginnst sie neu. Die Meldung wiederholt nie, was du eingegeben hast.

## Testen {#test}

**Testen** schickt *einem* Modell des Anbieters eine Frage von ein paar Tokens und zeigt, ob und wie schnell es antwortet: ob der Schlüssel oder die Anmeldung noch gilt. Es dauert Sekunden und ändert nichts daran, welche Modelle wählbar sind. So merkst du ein abgelaufenes Konto vor einem Lauf und nicht mittendrin. Der Test kostet ein paar Tokens und zählt wie jeder Aufruf. Wenn Modellaufrufe im Prozess aus sind (\`FORUM_LLM\`), kannst du dich anmelden, aber nicht testen.

## Was eine Anmeldung erreicht {#reach}

Eine Anmeldung mit einem Abo (etwa „Mit ChatGPT anmelden“) erreicht nicht jedes Modell, das der Katalog des Anbieters nennt. Nach so einer Anmeldung fragt der Modell-Prozess darum jedes Modell des Katalogs kurz an, das billigste zuerst, und merkt sich, welche antworten. Die anderen stehen unter „Erlaubte Modelle“ in einer geschlossenen Liste „mit dieser Anmeldung nicht erreichbar“, jedes mit der Meldung des Anbieters; niemand kann sie für einen Lauf wählen. **Erreichbarkeit neu prüfen** fragt *jedes* Modell des Katalogs noch einmal, etwa nach einem Wechsel des Abos oder wenn die Anmeldung nicht auf dieser Seite gemacht wurde. Den Knopf gibt es nur bei einer Anmeldung mit Abo: mit einem Schlüssel erreicht man den ganzen Katalog. Die Prüfung dauert länger als ein Test (ein Aufruf je Modell), kostet ein paar Tokens je Modell und zählt gegen das Kontingent des Abos; solange sie läuft, steht unter dem Anbieter, was gerade geschieht. Danach zeigt „Erlaubte Modelle“ die neue Liste.

Kurz: **Testen** beantwortet „Geht der Zugang?“, **Erreichbarkeit neu prüfen** beantwortet „Welche Modelle gehen mit diesem Abo?“.

## Modellsätze {#sets}

Unter **Modellsätze** legt die Verwaltung fest, welche Modelle „Stark“ und „Günstig“ beim Start eines Laufs nehmen: je drei bis fünf erlaubte Modelle, eines je Zeile. Leer stellt die Seite den Satz selbst zusammen ([Schnell, Gründlich und die Modellsätze](help.topic.runs_and_tables#presets)). Ein Modell, das nicht erlaubt ist, wird abgelehnt; ist ein festgelegtes Modell beim Start rot, rückt eines aus dem gebildeten Satz nach.

## Entfernen {#remove}

**Entfernen** löscht einen Zugang, den eine Anmeldung auf der Seite angelegt hat. Zugänge aus der Umgebung des Servers bleiben.

## Erlaubte Modelle {#allowed}

Nicht jedes Modell mit Zugang soll mitarbeiten. Unter **Erlaubte Modelle** hakst du die an, die Räume für ihre Läufe wählen dürfen, und schaltest die Modell-Agenten insgesamt an oder aus. Ohne eigene Wahl gilt, was \`FORUM_MODELS\` nennt. Wie viel die erlaubten Modelle verbrauchen dürfen, steht in [Budgets und Grenzen](help.topic.budgets_and_limits#overview).

## Wer was sieht {#audit}

Jede Anmeldung, jedes Entfernen, jeder Test und jede geänderte Grenze wird mit Name und Zeit vermerkt, nie mit einem Schlüssel.`,
			en: `## Overview {#overview}

The models at the table come from providers such as Anthropic, OpenAI or Mistral. Each provider needs access: a key, or a sign-in with your account there. Under **Settings → Models and providers** you give it without touching the server. Only administrators may.

## Where the access is kept {#where}

Only the model process calls models, and only it holds the access: in a file only it can read. The page and the shared space never see a key in the clear. What you type into a field of a login is encrypted in the web process for exactly that model process and that question, and is gone after a minute whether it was fetched or not.

Access from the server's environment (such as \`ANTHROPIC_API_KEY\`) is listed with where it comes from. Only the person who runs the server can change it.

## The list of providers {#providers}

At the top are the providers that already have access, with its kind (key or signed in) and where it comes from. The others are in a fold below; the search field finds one by name. When several model processes run, each has a list and access of its own.

## Entering a key {#key}

**Enter a key** starts the provider's login. It asks for what it needs one after the other, mostly just the key, sometimes a region or an account as well. Each question appears below the provider with a field and **Send**. You get the key from the provider's console; the login often shows the link.

## Signing in with an account {#signin}

Some providers let you sign in with a subscription or account instead of a key. The login then shows a link to open, sometimes a code to enter there, and at the end asks for the code the provider shows you. This works from a phone too: nothing needs to be opened on the model process's machine. A login that gets no answer for ten minutes ends by itself. **Cancel** ends it at once.

## Answering a question {#answer}

What you write into a field of a login goes encrypted to the model process that asked. A typing mistake does no harm: the login says it failed and you start it again. The message never repeats what you typed.

## Testing {#test}

**Test** sends *one* of the provider's models a question of a few tokens and shows whether and how quickly it answers: whether the key or the sign-in still works. It takes seconds and changes nothing in which models can be chosen. So you notice an expired account before a run, not in the middle of one. The test costs a few tokens and counts like every call. When model calls are off in the process (\`FORUM_LLM\`), you can sign in but not test.

## What a sign-in reaches {#reach}

A sign-in with a subscription (such as "Sign in with ChatGPT") does not reach every model the provider's catalog lists. After such a sign-in the model process therefore asks each model of the catalog briefly, the cheapest first, and keeps which answer. The others stand under "Allowed models" in a closed list "not reachable with this sign-in", each with the provider's message; nobody can choose them for a run. **Check the reach again** asks *every* model of the catalog once more, for instance after a change of subscription or when the sign-in was not made on this page. The button is there only for a sign-in with a subscription: a key reaches the whole catalog. The check takes longer than a test (one call a model), costs a few tokens a model and counts against the subscription's quota; while it runs, the provider says what is being done. Afterwards "Allowed models" shows the new list.

In short: **Test** answers "Does the access work?", **Check the reach again** answers "Which models work with this subscription?".

## Sets of models {#sets}

Under **Sets of models** the administration names which models "Strong" and "Cheap" take at the start of a run: three to five allowed models each, one a line. Empty, the page makes the set itself ([Quick, Thorough and the sets of models](help.topic.runs_and_tables#presets)). A model that is not allowed is refused; when a named model is red at the start, one of the made set moves up.

## Removing {#remove}

**Remove** deletes access that a login on the page created. Access from the server's environment stays.

## Allowed models {#allowed}

Not every model with access should take part. Under **Allowed models** you tick those rooms may choose for their runs, and turn the model agents on or off as a whole. Without a choice of your own, \`FORUM_MODELS\` decides. How much the allowed models may use is in [Budgets and limits](help.topic.budgets_and_limits#overview).

## Who sees what {#audit}

Every login, removal, test and changed limit is recorded with a name and a time, never with a key.`,
		},
	},
	{
		id: "help.topic.budgets_and_limits",
		section: "configure",
		title: { de: "Budgets und Grenzen", en: "Budgets and limits" },
		short: {
			de: "Wie viel Modellaufrufe kosten dürfen: die Grenzen des Betriebs, die der Verwaltung, die Voreinstellungen eines Raums und ein einzelner Lauf.",
			en: "How much model calls may cost: the operator's limits, the administrators', a room's defaults and a single run.",
		},
		body: {
			de: `## Überblick {#overview}

Jeder Modellaufruf kostet Tokens und damit Geld. Vier Stufen begrenzen das, jede innerhalb der darüber:

1. **Der Betrieb** legt in der Umgebung des Servers die Obergrenzen fest. Die Seite kann sie nicht überschreiten.
2. **Die Verwaltung** setzt auf der Seite engere Grenzen für alle.
3. **Die Besitzerin oder der Besitzer eines Raums** setzt Voreinstellungen für die Läufe dort.
4. **Wer einen Lauf startet**, wählt Modelle und Budget innerhalb dessen, was der Raum erlaubt.

## Die Grenzen der Verwaltung {#limits}

Unter **Einstellungen → Grenzen** stehen vier Werte, jeder mit der Obergrenze des Betriebs daneben und dem, was gerade gilt:

| Wert | Bedeutung |
|---|---|
| Modellaufrufe pro Minute | alle Modell-Prozesse zusammen; ein voller Takt wartet auf die nächste Minute |
| Modellaufrufe pro Tag | alle zusammen, je Tag (UTC) |
| Tokens pro Person und Tag | was die Läufe einer Person an einem Tag zusammen verbrauchen dürfen |
| Größtes Budget eines Laufs | das Höchste, was der Lauf eines Mitglieds verlangen kann |

Ein leeres Feld heißt: es gilt die Grenze des Betriebs. Ein Wert darüber wird abgelehnt.

## Die Obergrenzen des Betriebs {#ceilings}

Sie stehen in der \`.env\` des Servers: \`FORUM_LLM_PER_MIN\`, \`FORUM_LLM_PER_DAY\`, \`FORUM_TOKENS_PER_IP_DAY\`, \`FORUM_RUN_BUDGET_TOKENS\` und \`FORUM_PERSON_WAIT_MAX_S\`. Senkt der Betrieb eine davon später, gilt ein höherer Wert der Seite nur noch bis zur neuen Grenze.

## Die Voreinstellungen eines Raums {#room}

Wem ein Raum gehört, der findet am Tisch die Falte **Voreinstellungen des Raums**: die Modelle (drei bis fünf), die Arbeitsweise, die Runden, die Agenten je Modell, das Budget eines Laufs und wie lange der Tisch auf dich wartet. Ein neuer Lauf übernimmt sie, solange niemand etwas anderes wählt. Das Budget ist zugleich das Höchste, was ein Mitglied für einen Lauf verlangen kann. Jede Änderung steht als Zeile im Raum.

## Ein einzelner Lauf {#run}

Beim Start eines Laufs wählst du die Modelle und das Budget. Ein Lauf endet, sobald sein Budget verbraucht ist; der Plan bleibt in dem Stand, den er bis dahin hat.

## Was ein Test kostet {#test}

Der Test eines Anbieters ([Modelle und Anbieter](help.topic.models_and_providers#test)) kostet ein paar Tokens und zählt bei den Aufrufen mit, nicht beim Budget einer Person.`,
			en: `## Overview {#overview}

Every model call costs tokens, and so money. Four levels limit that, each within the one above:

1. **The operator** sets the ceilings in the server's environment. The page cannot go above them.
2. **The administrators** set tighter limits for everyone on the page.
3. **A room's owner** sets defaults for the runs there.
4. **Whoever starts a run** chooses models and budget within what the room allows.

## The administrators' limits {#limits}

Under **Settings → Limits** are four values, each with the operator's ceiling beside it and what is in force now:

| Value | Meaning |
|---|---|
| Model calls per minute | all model processes together; a full minute waits for the next |
| Model calls per day | all together, per day (UTC) |
| Tokens per person and day | what one person's runs may use together in a day |
| Largest budget of a run | the most a member's run may ask for |

An empty field means the operator's limit applies. A value above it is refused.

## The operator's ceilings {#ceilings}

They are in the server's \`.env\`: \`FORUM_LLM_PER_MIN\`, \`FORUM_LLM_PER_DAY\`, \`FORUM_TOKENS_PER_IP_DAY\`, \`FORUM_RUN_BUDGET_TOKENS\` and \`FORUM_PERSON_WAIT_MAX_S\`. If the operator lowers one later, a higher value from the page only counts up to the new ceiling.

## A room's defaults {#room}

A room's owner finds the fold **The room's defaults** at the table: the models (three to five), the way of working, the rounds, the agents per model, a run's budget and how long the table waits for you. A new run takes them as long as nobody chooses otherwise. The budget is also the most a member may ask for in one run. Every change is a line in the room.

## A single run {#run}

When you start a run you choose the models and the budget. A run ends as soon as its budget is used up; the plan stays as far as it got.

## What a test costs {#test}

Testing a provider ([Models and providers](help.topic.models_and_providers#test)) costs a few tokens and counts among the calls, not against a person's budget.`,
		},
	},
];

export const articleById = (id: string): Article | undefined => ARTICLES.find((a) => a.id === id);
export const DEFAULT_ARTICLE = "help.topic.forum";

/** The words of "Words used here" (help.topic.words), by their anchor there, with the forms each language uses. */
export const WORDS: Record<string, { de: string[]; en: string[] }> = {
	room: { de: ["Raum", "Raums", "Räume", "Räumen"], en: ["room", "rooms"] },
	workspace: { de: ["Workspace", "Workspaces"], en: ["workspace", "workspaces"] },
	folder: { de: ["Ordner", "Ordners", "Ordnern"], en: ["folder", "folders"] },
	grant: { de: ["Freigabe", "Freigaben"], en: ["grant", "grants"] },
	table: { de: ["Tisch", "Tische", "Tisches", "Tischen"], en: ["table", "tables"] },
	model: { de: ["Modell", "Modelle", "Modells", "Modellen"], en: ["model", "models"] },
	brief: { de: ["Auftrag", "Aufträge", "Auftrags", "Aufträgen"], en: ["brief", "briefs"] },
	version: { de: ["Fassung", "Fassungen"], en: ["version", "versions"] },
	objection: { de: ["Einwand", "Einwände", "Einwands", "Einwänden"], en: ["objection", "objections"] },
	budget: { de: ["Budget", "Budgets"], en: ["budget", "budgets"] },
	listprice: { de: ["Listenpreis", "Listenpreise", "Listenpreisen", "Listenpreises"], en: ["list price", "list prices"] },
	quota: { de: ["Kontingent", "Kontingente", "Kontingents", "Kontingenten"], en: ["quota", "quotas"] },
};

/** H2 headings with their {#anchor}, for the table of contents. */
export function tocOf(markdown: string): { id: string; title: string }[] {
	return [...markdown.matchAll(/^##\s+(.+?)\s+\{#([a-z0-9._-]+)\}\s*$/gm)].map((m) => ({ title: m[1]!, id: m[2]! }));
}
