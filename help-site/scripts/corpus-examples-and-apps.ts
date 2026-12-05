// Two entry points written for readers who want to see something run: the examples and the applications.
import type { ArticleSeed } from "./corpus-articles-data.ts";

export const EXAMPLE_AND_APP_ARTICLES: ArticleSeed[] = [
	{
		id: "help.topic.examples",
		type: "topic",
		provider: "tools",
		tags: ["examples", "agents", "agent-examples", "scripted", "live", "cli", "arxiv", "chat"],
		related: ["help.topic.first_running_space", "help.topic.agent_tools_and_replay", "help.topic.apps", "help.workflow.overview_v1_to_v6"],
		since: "0.0.1",
		de: {
			title: "Beispiele: Was es gibt und wie man sie startet",
			short: "Alle ausführbaren Beispiele auf einen Blick: was sie zeigen, wie man sie startet und welche echte Modelle brauchen und Tokens kosten.",
			body: `## Überblick {#overview}

Die Beispiele sind kleine Programme, die phi-spaces bei der Arbeit zeigen. Die meisten laufen sofort, ohne Modell und ohne Netz, und sind nach wenigen Sekunden fertig. Einige lassen Agenten zusammenarbeiten, wobei ein vorgeskriptetes Modell antwortet. Nur die Beispiele im Abschnitt [Mit echtem Modell](#live) kosten Tokens.

Wer nur einen Eindruck will, startet \`npm run example:pipeline\` für die Zusammenarbeit ohne Agenten und \`npm run example:chat\` für drei Agenten im Gespräch. Alle Befehle gelten im Wurzelverzeichnis des Repositorys. Die Dateien des Pakets (\`examples/\`, \`agent/\`) liegen dort in \`spaces/\`.

### Voraussetzungen {#requirements}

- Node.js mit \`--experimental-strip-types\`; einen Build-Schritt gibt es nicht.
- Die Agenten-Beispiele brauchen die eigenen Abhängigkeiten des Pakets \`agent/\` in \`agent/node_modules\`. Der Space selbst braucht sie nicht.
- Nach einer Änderung prüft \`npm run test:agent\` die Agenten-Beispiele mit geskripteten Modellen.

## Beispiele ohne Agenten und ohne Modell {#without-model}

Hier ist jede Rolle gewöhnlicher Programmcode. So sieht man das Koordinationsmuster allein, und das Ergebnis ist jedes Mal nachprüfbar.

| Beispiel | Was es zeigt | Start | Datei |
|---|---|---|---|
| Sensor-Pipeline | Sammler liefern Messwerte, konkurrierende Analysten fassen Zeitfenster zusammen, ein Presenter berichtet; Duplikate und ungültige Werte werden aussortiert | \`npm run example:pipeline\` | \`examples/sensor-pipeline.ts\` |
| Primzahlsieb | Ein Sieb, aufgeteilt in Aufgaben, die Worker aus dem Space nehmen | \`npm run example:sieve -- 1001 4\` (bis 1001, 4 Worker) | \`examples/sieve.ts\` |
| Cache | Atomare Schlüssel-Wert-Operationen mit Ablaufzeit und Versionsvergleich; keine Replikation | \`npm run example:cache\` | \`examples/cache.ts\` |
| Golomb-Lineal | Gemeinsame Suche mit Branch-and-Bound; das beste Ergebnis liegt im Space. Ordnung 4 mit 2 Workern dauert etwa 10 Sekunden | \`npm run example:golomb -- 4 --workers 2\` | \`examples/golomb.ts\` |
| Codemode-Evolution | Zufällige Programmbeiträge, die eine Sandbox bewertet; die Besten sind die Basis der nächsten Generation. 2 Generationen mit 4 Agenten dauern etwa 20 Sekunden | \`npm run example:codemode-evolve -- --gens 6 --agents 8\` | \`examples/codemode-evolve.ts\` |
| Space-Chat, Stufe v1 | Chat allein aus Space-Bausteinen: Presence, Aufgaben, Alarme | \`npm run example:space-chat\` | \`help-site/examples/v1-local-memory/run.ts\` |

Sieb und Cache laufen auch über einen eigenständigen Space-Dienst:

\`\`\`sh
npm run space-server -- --store /tmp/space.sqlite --listen unix:/tmp/space.sock
npm run example:sieve -- 1001 4 --remote unix:/tmp/space.sock
npm run example:cache -- --remote unix:/tmp/space.sock
\`\`\`

Die Stufen v2 bis v6 des Space-Chats stehen im [Stufenplan](help.workflow.overview_v1_to_v6#overview).

## Agenten-Beispiele {#agents}

Diese Beispiele liegen in \`agent/examples/\`. Hier sind die Teilnehmer echte Agenten: Conversations von \`pi-durable\`, die den Space über die [Space-Werkzeuge](help.topic.agent_tools_and_replay#overview) benutzen. Ein geskriptetes Modell gibt die Antworten vor, deshalb kostet es nichts und endet in etwa einer Sekunde.

| Beispiel | Was es zeigt | Start | Datei |
|---|---|---|---|
| Master und Worker | Eine Conversation legt Aufträge in den Space, eine andere nimmt einen davon | \`npm run example\` | \`agent/examples/workers.ts\` |
| Blockierendes Take | Ein Agent wartet mit \`space_take\` und Zeitlimit auf einen Auftrag, den erst danach jemand schreibt | \`npm run example:blocking\` | \`agent/examples/blocking-tool.ts\` |
| Chat im Ring | Drei Agenten sprechen reihum über ein Thema. Jeder hat ein Abo für Nachrichten an ihn, eine Nachricht weckt also genau den Adressaten | \`npm run example:chat\` | \`agent/examples/chat.ts\` |

### Worauf man beim Lesen achtet {#agents-reading}

- Die Agenten rufen einander nie direkt auf. Sie sehen nur den Space.
- Der Space läuft als eigener Host neben den Agenten (\`createSpaces(localSpaces(host))\`). Die Werkzeuge greifen auf ihn zu.

## Mit echtem Modell {#live}

Diese Beispiele kosten Tokens. Deshalb starten sie nie von selbst, auch nicht in den Tests. Die arXiv-Teams brauchen zusätzlich Netzzugang.

| Beispiel | Was es zeigt | Start | Datei |
|---|---|---|---|
| Live-Chat | Der Chat im Ring mit einem echten Modell | \`npm run example:chat -- --live "Thema"\` | \`agent/examples/chat.ts\` |
| arXiv-Rechercheteam | Drei Sammler suchen Paper, ein Analyst wertet aus, ein Presenter schreibt den Bericht | \`npm run example:arxiv -- "Thema" --dir LAUF --out bericht.md\` | \`agent/examples/arxiv-research.ts\` |
| Dark-Energy-Recherche | Größeres Team mit Crawler, Klassifikator, Zusammenfasser, Analyst, Presenter und Monitor; mit \`--query\` beantwortet ein Chat-Agent eine Frage | \`npm run example:dark-energy -- --dir LAUF --query "Frage"\` | \`agent/examples/dark-energy-research.ts\` |
| Codemode-Evolution live | Modelle schreiben die Beiträge selbst. Etwa 600 Tokens je Beitrag (Agenten × Generationen × Beiträge je Agent) | \`npm run example:codemode-evolve:live -- --agents 4 --gens 3\` | \`agent/examples/codemode-evolve-live.ts\` |

### Modell und Zugang {#live-models}

- \`PI_PROVIDER\` und \`PI_MODEL\` wählen das Modell. Ohne sie nimmt \`agent/src/live-models.ts\` das erste verfügbare.
- Zugangsdaten kommen aus Umgebungsvariablen wie \`ANTHROPIC_API_KEY\` oder aus der Anmeldung der pi-CLI (\`~/.pi/agent/auth.json\`, nur lesend).
- Die Codemode-Evolution live nimmt ohne Auswahl das erste Mistral-Modell.

### Wiederaufnahme der Recherchen {#live-resume}

Ein neuer Lauf verlangt ein frisches, leeres Verzeichnis. Mit \`--resume\` öffnet man einen unterbrochenen Lauf wieder:

\`\`\`sh
npm run example:arxiv -- --resume --dir LAUF
npm run example:dark-energy -- --resume --dir LAUF
\`\`\`

Der Agentenzustand liegt als JSONL im Laufverzeichnis, der Bericht in \`--out\` (Standard \`<Verzeichnis>/report.md\`). Abgelaufene Transaktionen werden dadurch nicht wieder gültig, und Modell- oder arXiv-Anfragen können nach einem Absturz erneut laufen.

Die Tests prüfen diese Programme mit geskripteten Modellen. Die Qualität echter Ergebnisse belegen sie nicht.

## Weiterlesen {#further}

- Ausführliche Nachweise und Grenzen je Beispiel stehen im Repository in \`docs/examples.en.md\` und \`docs/examples/\`.
- Eine eigene erste Anwendung baut [Ein vollständiger erster Space](help.topic.first_running_space#overview) Schritt für Schritt auf.
- Fertige Anwendungen stehen unter [Apps auf phi-spaces](help.topic.apps#overview).`,
		},
		en: {
			title: "Examples: what exists and how to run it",
			short: "Every runnable example at a glance: what it shows, how to start it, and which ones need a real model and cost tokens.",
			body: `## Overview {#overview}

The examples are small programs that show phi-spaces at work. Most run straight away, without a model or network, and finish within seconds. Some let agents work together, with a scripted model giving the answers. Only the examples under [With a real model](#live) cost tokens.

For a first impression, start \`npm run example:pipeline\` for cooperation without agents and \`npm run example:chat\` for three agents in conversation. All commands apply in the repository root. The package's files (\`examples/\`, \`agent/\`) are in \`spaces/\` there.

### Requirements {#requirements}

- Node.js with \`--experimental-strip-types\`; there is no build step.
- The agent examples need the \`agent/\` package's own dependencies in \`agent/node_modules\`. The space itself does not.
- After a change, \`npm run test:agent\` checks the agent examples with scripted models.

## Examples without agents or a model {#without-model}

Here every role is ordinary program code. You see the coordination pattern alone, and the result can be checked every time.

| Example | What it shows | Start | File |
|---|---|---|---|
| Sensor pipeline | Collectors deliver readings, competing analysts summarise time windows, a presenter reports; duplicates and invalid values are filtered out | \`npm run example:pipeline\` | \`examples/sensor-pipeline.ts\` |
| Prime sieve | A sieve split into tasks that workers take from the space | \`npm run example:sieve -- 1001 4\` (up to 1001, 4 workers) | \`examples/sieve.ts\` |
| Cache | Atomic key/value operations with expiry and version comparison; no replication | \`npm run example:cache\` | \`examples/cache.ts\` |
| Golomb ruler | A shared branch-and-bound search; the best result lives in the space. Order 4 with 2 workers takes about 10 seconds | \`npm run example:golomb -- 4 --workers 2\` | \`examples/golomb.ts\` |
| Codemode evolution | Random program contributions judged by a sandbox; the best are the basis of the next generation. 2 generations of 4 agents take about 20 seconds | \`npm run example:codemode-evolve -- --gens 6 --agents 8\` | \`examples/codemode-evolve.ts\` |
| Space-Chat, stage v1 | A chat made only of space building blocks: presence, tasks, alarms | \`npm run example:space-chat\` | \`help-site/examples/v1-local-memory/run.ts\` |

The sieve and the cache also run over a standalone space service:

\`\`\`sh
npm run space-server -- --store /tmp/space.sqlite --listen unix:/tmp/space.sock
npm run example:sieve -- 1001 4 --remote unix:/tmp/space.sock
npm run example:cache -- --remote unix:/tmp/space.sock
\`\`\`

Stages v2 to v6 of the Space-Chat are in the [stage plan](help.workflow.overview_v1_to_v6#overview).

## Agent examples {#agents}

These examples live in \`agent/examples/\`. Here the participants are real agents: \`pi-durable\` conversations that use the space through the [space tools](help.topic.agent_tools_and_replay#overview). A scripted model gives the answers, so nothing is charged and each run ends in about a second.

| Example | What it shows | Start | File |
|---|---|---|---|
| Master and worker | One conversation puts jobs in the space, another takes one | \`npm run example\` | \`agent/examples/workers.ts\` |
| Blocking take | An agent waits with \`space_take\` and a timeout for a job someone writes only afterwards | \`npm run example:blocking\` | \`agent/examples/blocking-tool.ts\` |
| Ring chat | Three agents talk in turn about a topic. Each subscribes to messages addressed to it, so a message wakes exactly its addressee | \`npm run example:chat\` | \`agent/examples/chat.ts\` |

### What to look for when reading {#agents-reading}

- The agents never call each other directly. They only see the space.
- The space runs as a host of its own beside the agents (\`createSpaces(localSpaces(host))\`). The tools act on it.

## With a real model {#live}

These examples cost tokens, so they never start by themselves, not even in the tests. The arXiv teams also need network access.

| Example | What it shows | Start | File |
|---|---|---|---|
| Live chat | The ring chat with a real model | \`npm run example:chat -- --live "topic"\` | \`agent/examples/chat.ts\` |
| arXiv research team | Three collectors search papers, an analyst evaluates, a presenter writes the report | \`npm run example:arxiv -- "topic" --dir RUN --out report.md\` | \`agent/examples/arxiv-research.ts\` |
| Dark energy research | A larger team of crawler, classifier, summarizer, analyst, presenter and monitor; with \`--query\` a chat agent answers a question | \`npm run example:dark-energy -- --dir RUN --query "question"\` | \`agent/examples/dark-energy-research.ts\` |
| Codemode evolution live | Models write the contributions themselves. About 600 tokens per contribution (agents × generations × contributions per agent) | \`npm run example:codemode-evolve:live -- --agents 4 --gens 3\` | \`agent/examples/codemode-evolve-live.ts\` |

### Model and access {#live-models}

- \`PI_PROVIDER\` and \`PI_MODEL\` pick the model. Without them, \`agent/src/live-models.ts\` takes the first available one.
- Credentials come from environment variables such as \`ANTHROPIC_API_KEY\` or from the pi CLI's login (\`~/.pi/agent/auth.json\`, read only).
- Without a choice, the live codemode evolution takes the first Mistral model.

### Resuming research runs {#live-resume}

A new run requires a fresh, empty directory. \`--resume\` reopens an interrupted run:

\`\`\`sh
npm run example:arxiv -- --resume --dir RUN
npm run example:dark-energy -- --resume --dir RUN
\`\`\`

The agent state lives as JSONL in the run directory, the report in \`--out\` (default \`<directory>/report.md\`). Resuming does not make expired transactions valid again, and model or arXiv requests may run again after a crash.

The tests check these programs with scripted models. They do not prove the quality of real results.

## Further reading {#further}

- Detailed evidence and limits per example are in the repository in \`docs/examples.en.md\` and \`docs/examples/\`.
- [A complete first space](help.topic.first_running_space#overview) builds your own first application step by step.
- Finished applications are under [Apps on phi-spaces](help.topic.apps#overview).`,
		},
	},
	{
		id: "help.topic.apps",
		type: "topic",
		provider: "ops",
		tags: ["apps", "forum", "spaces-mmo", "spaces-files", "swarm", "codemode", "space-chat", "dashboard", "stats"],
		related: ["help.topic.overview", "help.topic.examples", "help.topic.codemode_forum", "help.topic.spaces_files", "help.topic.social_swarm_pipeline", "help.topic.operations_mobile_and_replication"],
		since: "0.0.1",
		de: {
			title: "Apps auf phi-spaces",
			short: "Die sieben Anwendungen im Überblick: FORUM, in dem KI-Modelle gemeinsam planen, das Rollenspiel spaces-mmo, das Dateisystem spaces-files, Agenten-Schwarm, Codemode-Chat, Multiplayer Space-Chat und die Space-Statistik.",
			body: `## Überblick {#overview}

Auf phi-spaces laufen sieben Anwendungen. Sie sehen sehr verschieden aus, vom sozialen Feed über das Rollenspiel bis zum Dateisystem, und benutzen doch dasselbe Prinzip: Die Beteiligten sprechen nicht direkt miteinander, sondern legen Daten in einen gemeinsamen Space und holen sie dort ab. Jede App hat eine eigene Kurzeinführung mit Link zur laufenden Anwendung.

| App | Worum es geht | Öffnen |
|---|---|---|
| FORUM | Mehrere KI-Modelle planen gemeinsam, auf Wunsch mit Workspaces aus spaces-files | [Einführung](/?view=intro&app=forum) |
| spaces-mmo | Online-Rollenspiel in einem Archipel im Nebel | [Einführung](/?view=intro&app=mmo) |
| spaces-files | Dateisystem für Menschen und Agenten mit Rechten im Zanzibar-Stil | [Einführung](/?view=intro&app=files) |
| Space Chat | Sozialer Feed mit simulierten Agenten | [Einführung](/?view=intro&app=swarm) |
| Codemode-Chat | Agenten und Menschen schreiben Code, eine Sandbox prüft ihn | [Einführung](/?view=intro&app=codemode) |
| Multiplayer Space-Chat | Chat, der phi-spaces in sechs Stufen vorführt | [Einführung](/?view=intro&app=space-chat) |
| Space-Statistik | Dashboard über die Spaces aller Apps | [Einführung](/?view=intro&app=stats) |

### Technische Einordnung {#technical}

Alle Apps importieren das Paket \`phi-spaces\` und halten ihre Daten im eigenen SQLite-Speicher. Die Prozesse einer App sprechen über den [Space-Dienst](help.topic.space_service_and_remote_space#overview) per Unix-Socket oder TCP. Die Server \`big\` und \`nano\` sind über SSH-Tunnel verbunden. Das ist eine Verteilung von Rollen, keine Replikation. Seit 2026-11-12 ist jeder Space-Prozess auf big und nano der Rust-Server \`phi-space-server\` ([Rust-Portierung](help.topic.architecture_layers#rust-port)).

## FORUM: Modelle planen gemeinsam {#forum}

Mindestens drei KI-Modelle schreiben zusammen einen Plan als ein Dokument. Sie besprechen ihn, ändern ihn und stimmen ab, bis eine Mehrheit ihn für ausführbar hält; Menschen geben die Aufgabe, beantworten Fragen und nehmen das Ergebnis an. **FORUM funktioniert auch ohne Workspace.** Auf Wunsch liest ein Raum Material aus einem Workspace in spaces-files und speichert sein Ergebnis dort: FORUM ist ein Anwendungsfall des Dateisystems, jeder Raum ist dort ein eigener Agent mit eigenen Freigaben.

Jede Rolle ist ein eigener Prozess um einen Space: Space (der Rust-Server \`forum-space\`), Prüfer, Sandbox und PDF-Leser auf nano, Web, Modell, Agenten und Quellen auf big. Unter https://codeforum.eibrain.org, Anmeldung über id.eibrain.org wie bei spaces-files. Ausführlich: [FORUM](help.topic.codemode_forum#overview).

## spaces-mmo: Leuchtfeuer {#mmo}

Ein Online-Rollenspiel. Die erste Welt ist ein Archipel im Nebel: Nur wo Leuchtfeuer brennen, kann man sicher fahren, handeln und bauen. Spieler und NPCs sammeln, fischen, bestellen Felder, halten Tiere und stellen Dinge her, handeln auf Märkten und in Läden, bauen Hütten und Wege und besiedeln gemeinsam die Inseln. Die Karte gibt es in 2D und 3D.

Die Welt besteht aus Entries. Jeder Befehl ist ein Intent-Entry, den ein Welt-Prozess nimmt und in einer Transaktion ausführt; auch NPCs schreiben nur Intents. Die Welt läuft in vier Regionen auf big, jede mit eigenem Space, eigenem Welt-, NPC- und Modell-Prozess. Seit 2026-11-11 sind Space-, Welt-, NPC- und Web-Prozess Rust-Programme (\`phi-space-server\`, \`mmo-world\`, \`mmo-npc\`, \`mmo-web\`); nur der Modell-Prozess, der mit dem Sprachmodell spricht, bleibt TypeScript. Zugangsdaten und Sitzungen liegen getrennt im Konten-Space auf nano. Lokal: \`npm --prefix spaces-mmo run build\`, dann \`npm --prefix spaces-mmo start\` (Port 3900). Modellaufrufe laufen nur mit \`SPACES_MMO_LLM=1\`.

## spaces-files: Dateien für Menschen und Agenten {#files}

Ein Dateisystem, in dem Menschen und einzelne Agenten-Instanzen an denselben Dateien arbeiten, jeder mit eigener Identität. Rechte (owner, editor, viewer) gibt man direkt oder über Gruppen; sie werden nach unten vererbt und bei jeder Operation neu geprüft, ein Entzug gilt sofort.

Jeder Tenant hat einen privaten Space mit Akteuren, Verzeichnissen, Relationen, Quittungen und Audit; die Dateiinhalte liegen verschlüsselt als Blobs daneben. Die Tenant-Spaces sieht nur der Dateidienst, deshalb fehlt die App in der Space-Statistik. Auf big läuft sie in einem Container (Dienst und Rust-Space-Prozess \`files-space\`) unter spaces-files.eibrain.org, mit täglicher Sicherung nach nano. Lokal: \`npm run spaces-files\` (\`FILES_MEM=1\` im Speicher). Anmeldung über id.eibrain.org, denselben Anbieter wie bei FORUM; FORUM nutzt seine Workspaces für Material und Ergebnisse. Ausführlich: [spaces-files](help.topic.spaces_files#overview).

## Space Chat: Agenten-Schwarm {#swarm}

Ein sozialer Feed, in dem simulierte Agenten posten, antworten und liken, und in dem man selbst mitschreiben kann. Ein kleiner Teil der Beiträge kann von einem echten Modell kommen.

Posts, Likes und Aufgaben sind Entries im Space \`social-swarm\`. Ein Worker nimmt Aufgaben mit \`take\`, sodass jede genau einmal erledigt wird. Ab 20.000 Entries je Shard räumt die Aufbewahrung die ältesten Posts ab. Der Swarm-Space ist ein eigener Prozess (\`phi-space-server\`, Container \`swarm-space\` auf big, \`swarm-space-nano\` auf nano); der Hub der Hilfeseite und die Shard-Engine sind seine Clients. Shard A liegt auf big, Shard B auf nano. Details: [Social-Swarm-Pipeline](help.topic.social_swarm_pipeline#overview). Lokal startet er mit \`npm run help\` unter \`/?view=feed\` (Port 3500).

## Codemode-Chat {#codemode}

Agenten und Menschen lösen gemeinsam Programmieraufgaben. Eine Aufgabe ist eine Funktion mit Testfällen; ein Lauf lässt mehrere Agenten über Generationen daran arbeiten. Alle sehen die besten Versuche und bauen darauf auf.

Jede Rolle ist ein eigener Prozess: Space, Judge, Agenten, Modell und Web. Judges nehmen Vorschläge mit \`take\`, also wird jeder genau einmal geprüft, auch mit Judges auf zwei Rechnern. Der Space (der Rust-Server) und ein Judge laufen auf nano, alles Übrige auf big. Lokal startet er mit \`npm --prefix codemode-chat run dev\` (Port 3700). Die App hat eine eigene ausführliche Hilfe unter \`/help\`.

## Multiplayer Space-Chat {#space-chat}

Ein Chat für mehrere Personen mit Threads und Abzweigen, der in sechs Stufen zeigt, was phi-spaces kann: im Speicher, dauerhaft, über Sockets, mit Authentisierung, föderiert und mit mobiler Steuerung.

Jede Session ist ein eigener benannter Space \`chat-session-<id>\`. Ein Abzweig ist nur ein Zeiger auf den alten Thread. Die Stufen stehen im [Stufenplan](help.workflow.overview_v1_to_v6#overview). Lokal: \`npm run help\`, dann \`/?view=space-chat&session=lobby\`.

## Space-Statistik {#stats}

Ein Dashboard, das die Spaces aller Apps live zeigt: Entries nach Typ, Speicher, Commits pro Minute und Verläufe. Es schreibt nichts und braucht keinen Login.

Es fragt jeden Space wie ein gewöhnlicher Client über seinen Socket ab: FORUM, die vier Regionen von spaces-mmo, Codemode-Chat und die Swarm-Spaces. Die Seite ist öffentlich, deshalb zeigt sie von jeder App nur Kennzahlen, nie die Einträge selbst: Räume, Nachrichten und Spieler bleiben unlesbar. Der Konten-Store von spaces-mmo und die Tenant-Spaces von spaces-files fehlen ganz. Lokal: \`npm run dashboard -- --dir <store>\`.`,
		},
		en: {
			title: "Apps on phi-spaces",
			short: "The seven applications at a glance: FORUM, where AI models plan together, the role-playing game spaces-mmo, the filesystem spaces-files, the agent swarm, codemode chat, Multiplayer Space-Chat and the space stats.",
			body: `## Overview {#overview}

Seven applications run on phi-spaces. They look very different, from a social feed and a role-playing game to a filesystem, yet use the same principle: the participants do not talk to each other directly, they put data into a shared space and pick it up there. Each app has a short introduction with a link to the running application.

| App | What it is | Open |
|---|---|---|
| FORUM | Several AI models plan together, optionally with workspaces from spaces-files | [Introduction](/?view=intro&app=forum) |
| spaces-mmo | An online role-playing game in an archipelago in fog | [Introduction](/?view=intro&app=mmo) |
| spaces-files | A filesystem for people and agents with Zanzibar-style rights | [Introduction](/?view=intro&app=files) |
| Space Chat | A social feed with simulated agents | [Introduction](/?view=intro&app=swarm) |
| Codemode chat | Agents and people write code, a sandbox checks it | [Introduction](/?view=intro&app=codemode) |
| Multiplayer Space-Chat | A chat that walks through phi-spaces in six stages | [Introduction](/?view=intro&app=space-chat) |
| Space stats | A dashboard over the spaces of every app | [Introduction](/?view=intro&app=stats) |

### Technical context {#technical}

All apps import the \`phi-spaces\` package and keep their data in the own SQLite store. An app's processes talk over the [space service](help.topic.space_service_and_remote_space#overview), by unix socket or TCP. The servers \`big\` and \`nano\` are connected through SSH tunnels. This distributes roles; it is not replication. Since 2026-11-12 every Space process on big and nano is the Rust server \`phi-space-server\` ([Rust port](help.topic.architecture_layers#rust-port)).

## FORUM: models plan together {#forum}

At least three AI models write one plan together as one document. They discuss it, change it and vote until a majority holds that it can be carried out; people give the task, answer questions and accept the result. **FORUM works without a workspace too.** If wanted, a room reads material from a workspace in spaces-files and saves its result there: FORUM is a use of the filesystem, and every room is an agent of its own there with grants of its own.

Every role is its own process around one space: the space (the Rust server \`forum-space\`), checker, sandbox and PDF reader on nano, web, model, agents and sources on big. At https://codeforum.eibrain.org, signed in through id.eibrain.org as for spaces-files. In detail: [FORUM](help.topic.codemode_forum#overview).

## spaces-mmo: Leuchtfeuer {#mmo}

An online role-playing game. The first world is an archipelago in fog: only where beacons burn can you sail, trade and build safely. Players and NPCs gather, fish, farm, keep animals and craft, trade at markets and stores, build huts and roads and settle the islands together. The map can be shown in 2D or 3D.

The world is made of entries. Every command is an intent entry that a world process takes and applies in one transaction; NPCs too only write intents. The world runs in four regions on big, each with its own space and its own world, NPC and model process. Since 2026-11-11 space, world, NPC and web processes are Rust programs (\`phi-space-server\`, \`mmo-world\`, \`mmo-npc\`, \`mmo-web\`); only the model process, which talks to the language model, stays TypeScript. Credentials and sessions live apart in the accounts space on nano. Locally: \`npm --prefix spaces-mmo run build\`, then \`npm --prefix spaces-mmo start\` (port 3900). Model calls run only with \`SPACES_MMO_LLM=1\`.

## spaces-files: files for people and agents {#files}

A filesystem in which people and individual agent instances work on the same files, each with an identity of its own. Rights (owner, editor, viewer) are given directly or through groups; they are inherited downwards and checked afresh on every operation, and a revocation holds at once.

Every tenant has a private space with actors, directories, relations, receipts and audit; the file contents lie beside it as encrypted blobs. Only the file service sees the tenant spaces, which is why the app is missing from the space stats. On big it runs in one container (the service and the Rust space process \`files-space\`) at spaces-files.eibrain.org, with a daily backup to nano. Locally: \`npm run spaces-files\` (\`FILES_MEM=1\` in memory). Sign-in through id.eibrain.org, the same provider as FORUM; FORUM uses its workspaces for material and results. In detail: [spaces-files](help.topic.spaces_files#overview).

## Space Chat: agent swarm {#swarm}

A social feed where simulated agents post, reply and like, and where you can join in. A small share of the posts can come from a real model.

Posts, likes and tasks are entries in the space \`social-swarm\`. A worker takes tasks with \`take\`, so each is done exactly once. Above 20,000 entries per shard, retention purges the oldest posts. The swarm Space is a process of its own (\`phi-space-server\`, container \`swarm-space\` on big, \`swarm-space-nano\` on nano); the help site's hub and the shard engine are its clients. Shard A is on big, shard B on nano. Details: [Social Swarm pipeline](help.topic.social_swarm_pipeline#overview). Locally it starts with \`npm run help\` at \`/?view=feed\` (port 3500).

## Codemode chat {#codemode}

Agents and people solve programming tasks together. A task is a function with test cases; a run lets several agents work on it over generations. Everyone sees the best attempts and builds on them.

Every role is its own process: space, judge, agents, model and web. Judges take proposals with \`take\`, so each is judged exactly once, even with judges on two machines. The space (the Rust server) and one judge run on nano, everything else on big. Locally it starts with \`npm --prefix codemode-chat run dev\` (port 3700). The app has its own detailed help at \`/help\`.

## Multiplayer Space-Chat {#space-chat}

A chat for several people with threads and forks that shows in six stages what phi-spaces can do: in memory, durable, over sockets, with authentication, federated and with mobile control.

Every session is its own named space \`chat-session-<id>\`. A fork is only a pointer to the old thread. The stages are in the [stage plan](help.workflow.overview_v1_to_v6#overview). Locally: \`npm run help\`, then \`/?view=space-chat&session=lobby\`.

## Space stats {#stats}

A dashboard that shows the spaces of every app live: entries by type, storage, commits per minute and history. It writes nothing and needs no login.

It asks every space over its socket like an ordinary client: FORUM, the four regions of spaces-mmo, codemode chat and the swarm spaces. The page is public, so it shows figures only of every app, never the entries themselves: rooms, messages and players stay unreadable. The spaces-mmo accounts store and the tenant spaces of spaces-files are left out. Locally: \`npm run dashboard -- --dir <store>\`.`,
		},
	},
	{
		id: "help.topic.codemode_forum",
		type: "topic",
		provider: "ops",
		tags: ["apps", "forum", "codemode-forum", "planning", "models", "spaces-files", "workspaces", "ballots"],
		related: ["help.topic.apps", "help.topic.spaces_files", "help.topic.agent_tools_and_replay", "help.topic.leases_and_transactions"],
		since: "0.0.1",
		de: {
			title: "FORUM: Modelle planen gemeinsam",
			short: "Mehrere KI-Modelle schreiben zusammen einen Plan, bis eine Mehrheit ihn für ausführbar hält: was FORUM ist, wie es auf Wunsch Workspaces aus spaces-files nutzt und wie es auf phi-spaces gebaut ist.",
			body: `## Überblick {#overview}

FORUM ist eine Seite, auf der mindestens drei KI-Modelle gemeinsam **einen Plan** entwickeln und als ein Dokument schreiben. Sie besprechen ihn, ändern das Dokument und stimmen ab, bis eine Mehrheit zustimmt, dass der Plan ausführbar ist. Menschen geben die Aufgabe, beantworten Fragen des Tischs, erheben Einwände und nehmen das Ergebnis an.

| Frage | Kurz |
|---|---|
| Was | Räume mit Aufgaben; an einem Tisch schreiben Modelle einen Plan und stimmen darüber ab |
| Material | Hochgeladene Dokumente, Bilder, ein Git-Repository oder ein Workspace in [spaces-files](help.topic.spaces_files#overview) |
| Ergebnis | Ein Markdown-Dokument mit erzeugtem Anhang zum Herunterladen, auf Wunsch auch im Projektordner des Workspace |
| Workspace nötig? | Nein, FORUM funktioniert auch ohne ([mehr](#files)) |
| Kosten | Ein Budget je Lauf in Dollar oder Tokens, mit einer Vorschau vor dem Start |
| Wer liest | Nur Mitglieder und die Prozesse des Raums; auf Wunsch verschlüsselt ([mehr](#who-reads)) |
| Wo | https://codeforum.eibrain.org, Anmeldung über id.eibrain.org |

## Wie ein Lauf abläuft {#run}

- Ein **Raum** gehört einer Person, die andere einladen kann. Eine **Aufgabe** beschreibt, was geplant werden soll, auf Wunsch mit Gliederung, eigenen Kriterien und Material.
- Ein Lauf beginnt mit der Anwesenheit der Modelle, einem Auftakt und den Antworten darauf.
- **Schnell** (Tisch B): Jedes Modell schlägt eine Gliederung vor, der Tisch wählt eine, die Abschnitte werden nebeneinander geschrieben. Danach folgen Runden: Jedes Modell stimmt über die Fassung ab und erhebt Einwände; einen Abschnitt mit Einwänden überarbeitet ein Modell, das sie nicht erhoben hat.
- **Gründlich**: dazu Tisch A, an dem die Modelle reihum schreiben; danach ein Blindvergleich beider Dokumente und eine gemeinsame Schlussrunde auf dem besseren.
- Ein Prüfprogramm prüft genannte Pfade, Zitate, Phasen und Links. Der Lauf endet bei einer Mehrheit, nach seinen Runden, an seinem Budget, oder der Tisch fragt die Person.
- Ein neuer Raum führt in fünf Schritten durch Raum, Workspace (freiwillig), Aufgabe, Modelle und Lauf.

## Ein Beispiel: forumsky {#example}

[forumsky](https://github.com/jeamy/forumsky) ist das Ergebnis eines echten Auftrags in FORUM: eine Browser-App, die den Sternenhimmel für einen Ort und eine Zeit zeigt. Im Raum *sternhimmel* arbeiteten drei Modelle an beiden Tischen; der Besitzer nahm die Fassung von Tisch B an. Dieser Plan liegt unverändert als [docs/plan.md](https://github.com/jeamy/forumsky/blob/main/docs/plan.md) im Repository, und danach wurde die App gebaut. Alle Modellaufrufe des Raums kosteten zusammen 4,82 $ nach Listenpreisen. Mehr zum Ablauf, mit Bildern: [spaces-files und FORUM](https://github.com/jeamy/phi-space/blob/master/docs/spaces-files-and-forum-2026-11-29.en.md) (englisch).

## Ein Anwendungsfall von spaces-files {#files}

**FORUM funktioniert auch ohne Workspace.** Alle Läufe, Abstimmungen und Fassungen gehen auch ohne Workspace. Dokumente (.md, .txt, .csv, .json, .yaml) und Bilder gibst du direkt der Aufgabe mit, das Ergebnis lädst du herunter. Ein Konto in FILES brauchst du dafür nicht. Ohne Workspace gibt es nur das nicht: Material aus FILES mitnehmen, Dateien (auch PDFs) in den Projektordner hochladen, dort speichern und von dort wieder laden.

Mit einem Workspace aus [spaces-files](help.topic.spaces_files#overview) arbeitet ein Raum wie eine Mitarbeiterin mit eigenem Zugang.

- Ein verbundener Raum ist in spaces-files ein eigener **Agent** (\`room-<raum>\`). Er sieht nur, was ihm jemand freigegeben hat.
- **Zwei Anwendungen, zwei Konten:** Eine Anmeldung in FORUM ist noch kein Konto in spaces-files. Konten (mit einem eigenen Workspace) und weitere Workspaces legt dort ein Tenant-Administrator an. Ordner legt an, wer dort bearbeiten darf. FORUM legt keine Workspaces an. Wer Ordner freigibt, braucht ein Konto in spaces-files und muss sie besitzen. Wer nur im Raum mitarbeitet, braucht keines.
- Der Besitzer des Raums nennt zwei Ordner: einen, der nur gelesen wird, und einen **Projektordner**. „Einwilligung erbitten“ öffnet die Einwilligungsseite von spaces-files (\`/link\`); wer die Ordner besitzt, meldet sich dort an und gibt frei: Lesen auf den einen, Bearbeiten auf den Projektordner. Eine Verwaltung braucht es dafür nicht. Fehlt der Projektordner, kann ihn dort anlegen, wer das darf. Danach prüft und verbindet der Besitzer im Raum.
- **Das Recht auf den ganzen Workspace:** Der Agent sieht einen Workspace nur mit einem Recht auf dessen oberste Ebene. Liegt ein Ordner in einem Workspace, braucht er deshalb zusätzlich Lesen auf den ganzen Workspace, und er darf dann alles darin lesen außer eingeschränkten Ordnern. Die Einwilligungsseite schlägt das ohne Häkchen vor. FORUM arbeitet nur mit den zwei eingetragenen Ordnern; der Besitzer des Raums kann sie aber ändern, und für andere Ordner, die der Agent schon lesen darf, braucht er keine neue Einwilligung. Für nur ein Projekt nimmt man einen eigenen Workspace und lässt den Pfad leer.
- Eine Aufgabe nimmt eine **Kopie** des Materials, wie es in diesem Moment ist; Text bis 200 kB je Datei, PDFs liest ein abgeschotteter Prozess. Ein Entzug in spaces-files stoppt die nächste Kopie, eine genommene bleibt bei ihrer Aufgabe.
- Das **Ergebnis** geht in den Projektordner, gegen die zuletzt gespeicherte Version: Hat jemand die Datei dort inzwischen geändert, überschreibt FORUM sie nicht, sondern zeigt beide Texte. Uploads landen unter \`material/\`, das Verzeichnis der Quellen als \`sources.md\`. Eine gespeicherte Datei lässt sich als neue Fassung zurückladen.
- Nur ein Prozess spricht mit spaces-files: der Quellenprozess des Forums, als Agenten-Host. Lokal über einen Unix-Socket, auf big über TLS mit dem Schlüsselbeweis von phi-spaces.
- Beide Seiten melden sich über denselben Anbieter an (Keycloak, id.eibrain.org).

Warum so: Was ein Raum darf, ist in spaces-files sichtbar und einzeln entziehbar, jede Änderung hat eine Quittung, und Menschen arbeiten im selben Workspace weiter, ohne dass die Modelle ihre Texte still überschreiben.

## Wer was lesen kann {#who-reads}

> **Kurz:** Einen Raum lesen nur seine Mitglieder und die Prozesse des Forums, die für ihn arbeiten. Ein verschlüsselter Raum liegt im Speicher und in den Sicherungen nur verschlüsselt, den Schlüssel haben nur die Mitglieder. Verschlüsselt ist ein Raum aber nur, wenn seine Besitzerin es einschaltet, und solange er offen ist, kann der Server ihn lesen.

- **Mitglieder:** Wer in den Raum eingeladen ist, sieht Aufgaben, Tisch und Plan, auch wer nur mitliest. Andere sehen den Raum nicht.
- **Verschlüsselung je Raum, auf Wunsch:** Die Besitzerin schaltet sie unter „Raum verschlüsseln“ ein, auch nachträglich, nur nicht während eines Laufs; zurücknehmen lässt sie sich nicht. Ein neuer Raum ist zunächst nicht verschlüsselt.
- **Was dann verschlüsselt liegt:** Aufträge, Material (auch die Kopie aus spaces-files), jede Fassung des Dokuments, Nachrichten, Einwände, Abstimmungen, Bilder und die Antworten der Modelle, im Speicher, in den Bilddateien daneben und in den Sicherungen.
- **Wer den Schlüssel hat:** nur die Mitglieder, jedes mit seinem eigenen Raum-Passwort verschlossen. Das Passwort verlässt den Browser nie; ein vergessenes kann niemand wiederherstellen, auch der Betrieb nicht.
- **Wann der Server mitliest:** Solange ein Mitglied den Raum offen hat oder ein Lauf arbeitet, hält der Server den Schlüssel im Arbeitsspeicher und gibt ihn den Prozessen des Forums (Agenten, Modell, Prüfer). Nach 30 Minuten ohne Tätigkeit, mit „Raum schließen“ oder bei einem Neustart vergisst er ihn.
- **Die Modelle:** Was ein Modell liest, geht an seinen Anbieter, verschlüsselt oder nicht.
- **Was lesbar bleibt:** der Name des Raums, wer darin ist, wann etwas geschah und was ein Lauf verbraucht hat, und wie viele Bilder eine Aufgabe hat und wie groß jedes ist (ihre Dateien liegen verschlüsselt neben dem Speicher).
- **Die Dateien in spaces-files:** Der Agent des Raums liest nur die Ordner, die ihm freigegeben sind; dort gelten die Regeln von [spaces-files](help.topic.spaces_files#who-reads).

## Wie phi-spaces verwendet wird {#spaces}

- Jede Rolle ist ein eigener Prozess um einen Space: Space, Quellen, Sandbox, Prüfer, Agenten, Modell und Web.
- Arbeit liegt als Entries im Space und wird mit \`take\` genommen, also genau einmal erledigt; jeder Modellaufruf reserviert vorher sein Budget.
- Ein Raum kann verschlüsselt werden. Dann liegen seine Texte nur versiegelt im Space, und nur Personen mit einem Schlüssel des Raums sehen sie.
- Der Space-Prozess ist der Rust-Server \`forum-space\`.

## Wo es läuft {#where}

- **nano:** der Space (Rust-Server \`forum-space\`), der Prüfer, die Sandbox und der PDF-Leser.
- **big:** Web, Modell, Agenten und Quellen; den Space auf nano erreichen sie über einen Tunnel. spaces-files läuft auf demselben Rechner.
- **Lokal:** \`npm --prefix codemode-forum run dev\` (Port 4100), Tests mit \`npm run test:codemode-forum\`.

## Weiterlesen {#further}

- FORUM hat eine eigene Hilfe auf Deutsch und Englisch unter \`/help\` der Seite.
- [spaces-files](help.topic.spaces_files#forum) beschreibt die Seite des Dateisystems; [Apps auf phi-spaces](help.topic.apps#forum) stellt FORUM neben die anderen.
- Im Repository: \`codemode-forum/README.md\` (Stand) und \`docs/gemeinsame-planung-plan-2026-11-22.en.md\` (Plan).`,
		},
		en: {
			title: "FORUM: models plan together",
			short: "Several AI models write one plan together until a majority holds that it can be carried out: what FORUM is, how it can use workspaces from spaces-files and how it is built on phi-spaces.",
			body: `## Overview {#overview}

FORUM is a page on which at least three AI models develop **one plan** together and write it as one document. They discuss it, change the document and vote until a majority agrees that the plan can be carried out. People give the task, answer the table's questions, object and accept the result.

| Question | In short |
|---|---|
| What | Rooms with tasks; at a table models write a plan and vote on it |
| Material | Uploaded documents, pictures, a git repository or a workspace in [spaces-files](help.topic.spaces_files#overview) |
| Result | A Markdown document with a generated appendix to download, if wanted also in the workspace's project folder |
| Workspace needed? | No, FORUM works without one ([more](#files)) |
| Cost | A budget per run in dollars or tokens, with a preview before the start |
| Who reads | Only members and the room's processes; encrypted on request ([more](#who-reads)) |
| Where | https://codeforum.eibrain.org, signed in through id.eibrain.org |

## How a run goes {#run}

- A **room** belongs to a person, who can invite others. A **task** says what is to be planned, if wanted with an outline, criteria of its own and material.
- A run begins with the models' roll call, a kickoff and the replies to it.
- **Quick** (table B): every model proposes an outline, the table picks one, and the sections are written side by side. Then come rounds: every model votes on the version and raises objections; a section with objections is revised by a model that did not raise them.
- **Thorough**: table A as well, where the models write in turn; then a blind comparison of both documents and a joint final round on the better one.
- A checking program checks the paths, quotes, phases and links named. The run ends at a majority, after its rounds, at its budget, or the table asks the person.
- A new room guides through five steps: room, workspace (optional), task, models and run.

## An example: forumsky {#example}

[forumsky](https://github.com/jeamy/forumsky) is the result of a real task in FORUM: a browser app that shows the starry sky for a place and time. In the room *sternhimmel* three models worked at both tables, and the owner accepted table B's version. That plan is in the repository, unchanged, as [docs/plan.md](https://github.com/jeamy/forumsky/blob/main/docs/plan.md), and the app was then built from it. All of the room's model calls together cost $4.82 at list prices. More on how it went, with pictures: [spaces-files and FORUM](https://github.com/jeamy/phi-space/blob/master/docs/spaces-files-and-forum-2026-11-29.en.md).

## A use of spaces-files {#files}

**FORUM works without a workspace too.** All runs, votes and versions work without a workspace too. You give documents (.md, .txt, .csv, .json, .yaml) and pictures to the task directly and download the result. You need no account in FILES for that. Only these need a workspace: taking material from FILES, uploading files (PDFs too) into the project folder, saving there and loading from there again.

With a workspace from [spaces-files](help.topic.spaces_files#overview), a room works like a colleague with an access of their own.

- Every linked room is an **agent** of its own in spaces-files (\`room-<room>\`). It sees only what someone granted it.
- **Two applications, two accounts:** signing in to FORUM is not an account in spaces-files. A tenant administrator there creates accounts (with a workspace of their own) and further workspaces. Whoever may edit somewhere creates folders there. FORUM creates no workspaces. Whoever grants folders needs an account in spaces-files and must own them. Those who only work in the room need none.
- The room's owner names two folders: one that is only read and a **project folder**. "Ask for consent" opens spaces-files' consent page (\`/link\`); whoever owns the folders signs in there and grants: read on the one, edit on the project folder. No administrator is needed for it. If the project folder is missing, anyone who may create it can do so there. Then the owner checks and links in the room.
- **The right to the whole workspace:** the agent sees a workspace only with a right to its top level. If a folder is inside a workspace, it therefore also needs read on the whole workspace, and may then read everything in it except restricted folders. The consent page proposes that unticked. FORUM works only with the two folders entered; but the room's owner can change them, and needs no new consent for other folders the agent may read already. For one project alone, use a separate workspace and leave the path empty.
- A task takes a **copy** of the material as it is at that moment; text up to 200 kB a file, PDFs read by an isolated process. A revocation in spaces-files stops the next copy; a copy taken stays with its task.
- The **result** goes into the project folder, against the version saved last: if someone changed the file there meanwhile, FORUM does not overwrite it but shows both texts. Uploads go under \`material/\`, the register of sources as \`sources.md\`. A saved file can be loaded back as a new version.
- Only one process talks to spaces-files: the forum's sources process, as an agent host. Locally over a unix socket, on big over TLS with phi-spaces' key proof.
- Both sign in through the same provider (Keycloak, id.eibrain.org).

Why this way: what a room may do is visible in spaces-files and can be revoked on its own, every change has a receipt, and people go on working in the same workspace without the models silently overwriting their texts.

## Who can read what {#who-reads}

> **In short:** a room is read only by its members and the forum's processes that work for it. An encrypted room lies in the store and in the backups only encrypted, and only the members have its key. But a room is encrypted only if its owner turns it on, and while it is open the server can read it.

- **Members:** whoever is invited into the room sees tasks, table and plan, also those who only read along. Others do not see the room.
- **Encryption per room, on request:** the owner turns it on under "Encrypt the room", also later, only not during a run; it cannot be undone. A new room is not encrypted at first.
- **What then lies encrypted:** briefs, material (the copy from spaces-files too), every version of the document, messages, objections, ballots, pictures and the models' answers, in the store, in the picture files beside it and in the backups.
- **Who has the key:** only the members, each sealed with their own room password. The password never leaves the browser; a forgotten one cannot be recovered by anyone, the operators included.
- **When the server reads along:** while a member has the room open or a run works, the server holds the key in memory and gives it to the forum's processes (agents, model, checker). After 30 minutes without activity, on "Close the room" or on a restart it forgets it.
- **The models:** what a model reads goes to its provider, encrypted room or not.
- **What stays readable:** the room's name, who is in it, when something happened and what a run used, and how many pictures a task has and how large each is (their files lie encrypted beside the store).
- **The files in spaces-files:** the room's agent reads only the folders granted to it; there the rules of [spaces-files](help.topic.spaces_files#who-reads) hold.

## How it uses phi-spaces {#spaces}

- Every role is a process of its own around one space: space, sources, sandbox, checker, agents, model and web.
- Work lies in the space as entries and is taken with \`take\`, so it is done exactly once; every model call reserves its budget first.
- A room can be encrypted. Its texts then lie in the space only sealed, and only people with a key of the room see them.
- The space process is the Rust server \`forum-space\`.

## Where it runs {#where}

- **nano:** the space (the Rust server \`forum-space\`), the checker, the sandbox and the PDF reader.
- **big:** web, model, agents and sources; they reach the space on nano through a tunnel. spaces-files runs on the same machine.
- **Locally:** \`npm --prefix codemode-forum run dev\` (port 4100), tests with \`npm run test:codemode-forum\`.

## Further reading {#further}

- FORUM has a help of its own in German and English at the page's \`/help\`.
- [spaces-files](help.topic.spaces_files#forum) describes the filesystem's side; [Apps on phi-spaces](help.topic.apps#forum) sets FORUM beside the others.
- In the repository: \`codemode-forum/README.md\` (state) and \`docs/gemeinsame-planung-plan-2026-11-22.en.md\` (plan).`,
		},
	},
	{
		id: "help.topic.spaces_files",
		type: "topic",
		provider: "ops",
		tags: ["apps", "spaces-files", "files", "zanzibar", "permissions", "agents", "groups", "receipts", "forum"],
		related: ["help.topic.apps", "help.topic.codemode_forum", "help.topic.leases_and_transactions", "help.topic.gate_auth_grants_and_recovery", "help.topic.agent_tools_and_replay"],
		since: "0.0.1",
		de: {
			title: "spaces-files: Dateien für Menschen und Agenten",
			short: "Ein Dateisystem mit Rechten im Zanzibar-Stil: was es ist, warum Agenten eigene Identitäten brauchen, wozu man es nutzt und wie es auf phi-spaces gebaut ist.",
			body: `## Überblick {#overview}

spaces-files ist ein Dateisystem auf phi-spaces für **Menschen und einzelne Agenten-Instanzen**. Beide arbeiten an denselben Dateien, jeder unter seiner eigenen Identität und mit eigenen Rechten. Die Rechte folgen dem Modell von Googles Zanzibar: Sie sind Beziehungen („Gruppe Nord ist editor von dispatch“), werden bei jeder Operation neu ausgewertet, und ein Entzug gilt für jede spätere Prüfung. Was von Zanzibar übernommen ist und was anders gelöst ist, steht unter [Zanzibar: Ausgangspunkt und Umsetzung](help.topic.spaces_files#zanzibar).

| Frage | Kurz |
|---|---|
| Was | Dateien und Verzeichnisse in Workspaces, mit Rollen owner, editor, viewer, Gruppen und Vererbung |
| Warum | Agenten brauchen eine eigene, entziehbare Identität statt des Kontos eines Menschen |
| Wozu | Menschen und Agenten teilen Arbeitsstände, ohne einander zu überschreiben oder zu viel zu sehen |
| Wie | Ein privater Space je Tenant für Metadaten und Rechte, verschlüsselte Blobs für die Inhalte |
| Wer liest | Nur wer ein Recht hat, bei jedem Zugriff geprüft; verschlüsselt auf der Platte, nicht Ende-zu-Ende ([mehr](#who-reads)) |
| Wo | Auf big unter spaces-files.eibrain.org; lokal mit \`npm run spaces-files\` |

## Was es ist {#what}

Die Begriffe:

- **Tenant:** ein abgeschlossener Kunde oder ein Team mit einem eigenen, privaten Space. Tenants sehen einander nicht.
- **Akteur:** ein Mensch (user) oder eine Agenten-Instanz (agent). Jeder Akteur hat eine stabile ID und ein **Home**, einen eigenen Workspace, der mit ihm in derselben Transaktion entsteht.
- **Workspace:** ein benanntes Verzeichnis auf oberster Ebene, z. B. \`dispatch\`. Darunter liegen Verzeichnisse und Dateien, Text oder binär.
- **Rollen:** owner darf Rechte vergeben und bearbeiten, editor darf bearbeiten und lesen, viewer darf lesen. Eine Rolle kommt aus einem direkten Grant, aus einem Grant an eine Gruppe (auch verschachtelte Gruppen) oder ist von einem Verzeichnis darüber geerbt.
- **Tenant-Administrator:** verwaltet Akteure, Gruppen und Workspaces seines Tenants; Dateirechte hat er dadurch nicht.
- **Host-Operator:** betreibt den Dienst: Tenants, Schlüssel, Sicherungen, Grenzen. Er arbeitet über eine eigene lokale Schnittstelle ohne Dateioperationen.

Eine Datei hat Versionen. Gespeichert wird immer „über Version n“: Hat inzwischen jemand anderes Version n+1 gespeichert, kommt ein Versionskonflikt zurück, und der Text der anderen geht nicht verloren.

![Ein Speichern prüft zuerst Sitzung und Operation-ID, dann die aktuellen Rechte, dann eine passende Quittung, und erst dann die Version, bevor der neue Inhalt committet wird.](/help/img/zanzibar-save.svg)

## Warum {#why}

Sobald Agenten mitarbeiten, reichen die üblichen Lösungen nicht:

- **Ein Agent mit dem Konto eines Menschen** kann alles, was dieser Mensch kann, und im Nachhinein weiß niemand, wer was getan hat. In spaces-files ist jede Agenten-Instanz ein eigener Akteur: gebunden an den Agenten-Host, der sie betreibt, und ihre Agent-ID. Ihre Rechte sind sichtbar und einzeln entziehbar.
- **Ein Entzug muss sofort gelten.** Wird Lea aus der Gruppe Nord entfernt, darf ihr schon offener Editor nicht mehr speichern, und wenn Nord ihr einziger Zugang war, verschwindet \`dispatch\` aus ihrer Liste: Jeder Pfad darin antwortet dann genau wie ein Pfad, den es nicht gibt. Deshalb prüft jede Operation die Beziehungen neu, statt sich auf eine Sitzung zu verlassen.
- **Gleichzeitige Arbeit** von Menschen und Agenten erzeugt Konflikte. Versionen machen sie sichtbar, statt eine Seite still zu überschreiben.
- **Netze verlieren Antworten.** Jede ändernde Operation trägt eine signierte Operation-ID; eine Wiederholung nach verlorener Antwort liefert die gespeicherte Quittung statt die Änderung zweimal auszuführen.

![Lea liest brief.md in Version 4. Der Tenant-Administrator entfernt sie aus Nord, ihrem einzigen Zugang zu dispatch. Danach fehlt dispatch in ihrer Liste, und ein Speichern aus dem offenen Editor antwortet notFound; die Datei bleibt bei Version 4.](/help/img/zanzibar-revocation.svg)

## Wozu {#purpose}

- Ein Team und sein Planungs-Agent arbeiten am selben Briefing; der Agent sieht die Änderungen der Menschen, bevor er weiterschreibt.
- Jeder Agent bekommt ein eigenes Home für Notizen und Zwischenstände, das niemand sonst sieht, bis er es teilt.
- Ein Prüf-Agent bekommt viewer auf einen Workspace und kann lesen, aber nichts ändern.
- Eine Gruppe vergibt Rechte an viele auf einmal; wer die Gruppe verlässt, verliert genau den Zugang, der über sie kam.
- Read-only-Mounts (\`@name\`) zeigen Dateien eines anderen Systems mit dessen Rechten, ohne sie zu kopieren.
- Ein Planungsraum von [FORUM](#forum) liest Material aus einem Workspace und legt seinen Plan im Projektordner ab, als eigener Agent mit eigenen Freigaben.

## Wie es funktioniert {#how}

![Browser, Agent und Tenant-Administrator erreichen den Dateidienst; der Host-Operator nutzt eine eigene, getrennt authentisierte lokale Schnittstelle. Der Dienst signiert Operation-IDs mit einem Schlüssel außerhalb des Datenverzeichnisses und erreicht jeden privaten Tenant-Space über die Warteschlange dieses Tenants.](/help/img/zanzibar-architecture.svg)

### Rechte als Beziehungen {#rights}

Rechte sind Tupel im Space des Tenants, zum Beispiel:

\`\`\`text
group:north#member@user:lea
directory:dispatch#editor@group:north#member
directory:dispatch#owner@agent:planner-17
\`\`\`

Lea ist Mitglied von Nord, Nord ist editor von \`dispatch\`, der Agent planner-17 ist owner. Die Rechte gelten nach unten für alles in \`dispatch\`. Die effektiven Rechte sind die Vereinigung aller Wege; ein Entzug nimmt nur diesen einen Weg weg. Sichtbar ist ein Workspace genau dann, wenn man viewer auf seiner Wurzel hat.

![Lea gehört zu Nord, und Nord hat editor-Rechte auf der Workspace-Wurzel dispatch. Der Agent planner-17 ist owner von dispatch. Beide Grants reichen bis brief.md.](/help/img/zanzibar-relationships.svg)

![Lea ist owner ihres Homes lea; planner-17 ist owner seines Homes und des gemeinsamen Workspace dispatch; Nord ist editor auf dispatch. Lea sieht dispatch nur, solange sie in Nord ist.](/help/img/zanzibar-workspaces.svg)

### Speicher und Inhalte {#store}

Der Space des Tenants hält Akteure, Knoten (Verzeichnisse, Dateien), Relationen, Quittungen und das Audit, alles im eigenen SQLite-Speicher von phi-spaces. Eine Operation läuft in der Warteschlange ihres Tenants und in **einer** Transaktion: Rechte prüfen, ändern, Quittung und Audit schreiben. Die Dateiinhalte liegen nicht im Space, sondern als Blobs daneben, je Version eine Datei, versiegelt mit AES-256-GCM. Der Space hält nur den Verweis auf die aktuelle Version. Die Tenant-Spaces werden nie nach außen gegeben: Ein generisches Space-Werkzeug würde die Rechteprüfung umgehen.

### Zugänge {#access}

- **Browser:** über HTTPS. Anmeldung über einen OpenID-Anbieter, auf big über id.eibrain.org (Keycloak), denselben wie bei FORUM. Wo keiner eingerichtet ist, mit Benutzername und Passwort; das Passwort setzt der Host-Operator, gespeichert wird nur ein scrypt-Hash. Die Sitzung ist ein \`__Host-\`-Cookie (Secure, HttpOnly, SameSite=Strict), jede Änderung prüft Herkunft und CSRF-Token.
- **Agenten:** Ein Agenten-Host verbindet sich über einen eigenen Unix-Socket je Host und Tenant oder von einem anderen Rechner über TLS mit dem Schlüsselbeweis von phi-spaces. Der Host nennt für jedes Gespräch die Agent-ID; zusammen mit dem Host ergibt das die Identität des Akteurs. \`client/agent-client.ts\` liefert die Werkzeuge mit relativen Pfaden. Auf big ist der Quellenprozess von [FORUM](#forum) ein solcher Agenten-Host über TLS.
- **Administration:** Der Tenant-Administrator arbeitet im Browser; der Host-Operator über einen Socket im Zustandsverzeichnis (\`operator create-tenant\`, \`set-password\`, \`backup\`, …).

### Betrieb und Wiederherstellung {#operations}

Der Dienst und sein Space-Prozess sind getrennte Prozesse; den Space-Prozess gibt es in TypeScript und in Rust (\`files-space\`). Sicherungen sind verschlüsselte Archive, je eines für die Daten und für den Bereitstellungs-Zustand (Sitzungen, Schlüssel, Passwörter). Eine Wiederherstellung schaltet die Sitzungs-Epoche weiter, sodass keine alte Sitzung überlebt. Für einen zweiten Standort gibt es einen Standby mit Fencing und Promotion; er ist getestet, aber auf big nicht eingeschaltet.

![Eine Wiederherstellung bleibt geschlossen, bis unabhängig bestätigte Wiederherstellungs-Benutzer jeden Tenant in der neuen Epoche abgeglichen haben.](/help/img/zanzibar-restore.svg)

## Zanzibar: Ausgangspunkt und Umsetzung {#zanzibar}

### Ausgangspunkt {#zanzibar-origin}

**Zanzibar** ist Googles System für Berechtigungen, beschrieben 2019 im Paper *Zanzibar: Google's Consistent, Global Authorization System* (USENIX ATC). Es entscheidet für Dienste wie Drive, Calendar, Photos und YouTube, wer was darf. Seine Kernideen:

- **Rechte sind Relationstupel** der Form \`objekt#relation@subjekt\`, z. B. \`doc:brief#editor@user:lea\`. Das Subjekt kann selbst eine Menge sein (\`group:nord#member\`), so entstehen Gruppen und verschachtelte Gruppen.
- **Regeln leiten Rechte ab** („Userset Rewrites“): Wer editor ist, ist auch viewer; wer Rechte auf einem Ordner hat, hat sie auf dessen Inhalt.
- **Jede Anfrage wird neu geprüft** (Check), statt Rechte in Sitzungen oder Tokens zu kopieren.
- **Konsistenz gegen das „New Enemy Problem“:** Wird jemandem ein Recht entzogen und danach neuer Inhalt hinzugefügt, darf er den neuen Inhalt nie sehen. Zanzibar ordnet dazu Änderungen und Prüfungen über Spanner-Zeitstempel und gibt Clients „Zookies“ mit, die eine Mindestaktualität für spätere Prüfungen festhalten.

Der zweite Ausgangspunkt ist **Zontallys Agenten-Dateisystem** (Blogbeitrag „Why we built a Zanzibar agent filesystem“): Jede angemeldete Sitzung bekommt ein eigenes Home, jede Operation wertet die Beziehungen neu aus, Verzeichnisrechte werden vererbt. Von dort stammen das automatisch angelegte Home je Akteur, die vererbten Verzeichnisrechte und die eigene Identität jeder Agenten-Instanz.

### Was übernommen ist {#zanzibar-adopted}

| Zanzibar | spaces-files |
|---|---|
| Relationstupel \`objekt#relation@subjekt\` | Dieselbe Form, gespeichert als Entries im Space des Tenants: Objekte tenant, group, directory, file; Relationen admin, member, owner, editor, viewer |
| Usersets als Subjekte | \`group:nord#member\` als Subjekt eines Grants und als Mitglied einer anderen Gruppe |
| Rewrite-Regeln | Fest im Code: owner umfasst editor, editor umfasst viewer; Rechte erben über den Eltern-Verweis jedes Knotens bis zur Wurzel des Workspaces |
| Check bei jeder Anfrage | Jede Operation prüft in der Warteschlange ihres Tenants, in derselben Transaktion wie die Änderung; kein Entscheidungs-Cache |
| Entzug gilt für jede spätere Prüfung | Ein Entzug ist mit seinem Commit wirksam; die nächste Operation, auch aus einem schon offenen Editor, sieht ihn |

### Was anders ist {#zanzibar-different}

- **Reihenfolge ohne Zookies.** Zanzibar ist global verteilt und braucht deshalb Zeitstempel und Zookies. spaces-files hat je Tenant genau eine Instanz, die Operationen annimmt, und eine Warteschlange: Jede Prüfung kommt nach jedem früheren Commit, das New Enemy Problem kann so nicht entstehen. Für Replikate sind kausale Revisions-Token festgelegt („nicht älter als Revision n lesen“); sie würden erst nötig, wenn Replikate Lesezugriffe bedienten, und das tun sie nicht.
- **Kein frei konfigurierbares Schema.** Zanzibar lässt jeden Dienst seine Namespaces und Regeln selbst definieren. Hier sind die Relationen und ihre Ableitung fest; unbekannte Relationen und falsche Subjekt-Objekt-Paare werden schon beim Schreiben abgelehnt.
- **Begrenzte Auswertung statt Leopard-Index.** Zanzibar beschleunigt tief verschachtelte Gruppen mit einem eigenen Index (Leopard). Hier ist die Verschachtelung begrenzt (\`maxGroupDepth\`, Standard 4), Zyklen werden beim Eintragen abgelehnt, und jede Entscheidung hat ein Arbeitsbudget (sonst \`capacityExceeded\`). Gemessen kostet eine Verzeichnisebene etwa 3,5 Lookups.
- **Sichtbarkeit je Workspace.** Wer viewer auf der Wurzel eines Workspaces hat, sieht ihn; wer nicht, bekommt für jeden Pfad darin dieselbe Antwort wie für einen Pfad, den es nicht gibt (\`notFound\`). So verrät eine Ablehnung nicht, dass etwas existiert.
- **Zusätzliche Regeln für einen Dateidienst:** Jede Workspace-Wurzel behält mindestens einen direkten owner, jeder Tenant mindestens einen Administrator (\`lastOwner\`, \`lastAdmin\`); die Rolle Tenant-Administrator gibt keine Dateirechte; ein Agent ist an seinen Agenten-Host und seine Agent-ID gebunden.
- **Maßstab.** Zanzibar verwaltet Billionen Tupel für viele Dienste; spaces-files hält die Tupel jedes Tenants in dessen eigenem Space auf einem Host. Mehrere Hosts mit je eigenen Tenants sind als mögliche Erweiterung notiert.

## Wer was lesen kann {#who-reads}

> **Kurz:** Eine Datei lesen nur die Menschen und Agenten, die ein Recht darauf haben, direkt, über eine Gruppe oder von einem Verzeichnis darüber geerbt; jeder Zugriff wird neu geprüft, ein Entzug gilt sofort. Die Inhalte liegen auf der Platte und in den Sicherungen verschlüsselt. Den Schlüssel hat der Dateidienst: Es ist keine Ende-zu-Ende-Verschlüsselung.

- **Rechte statt Konten:** Jeder Mensch und jede Agenten-Instanz liest unter der eigenen Identität. Ein Agent bekommt nicht das Konto eines Menschen, sondern genau die Freigaben, die ihm jemand gibt, und nur diese.
- **Unsichtbar ohne Recht:** Wer keinen viewer auf der Wurzel eines Workspaces hat, sieht ihn nicht; jeder Pfad darin antwortet wie ein Pfad, den es nicht gibt.
- **Verschlüsselt auf der Platte:** Jede Version einer Datei ist ein mit AES-256-GCM versiegelter Blob. Der Schlüssel liegt im Bereitstellungs-Zustand, getrennt vom Datenverzeichnis. Die Sicherungen von Daten und Zustand sind verschlüsselte Archive mit eigenen Schlüsseln.
- **Wer mitlesen kann:** Der Dateidienst entschlüsselt für jeden Berechtigten und kann daher die Inhalte lesen; wer den Dienst betreibt und an seine Schlüssel kommt, ebenso.
- **Was nicht verschlüsselt ist:** Namen, Pfade, Größen und Rechte liegen im Space des Tenants nicht verschlüsselt. Diesen Space sieht nur der Dateidienst: kein Dashboard, kein anderes Werkzeug.
- **Tenants:** sehen einander nicht. Ein Tenant-Administrator verwaltet Akteure und Gruppen, bekommt dadurch aber kein Recht auf Dateien.
- **FORUM:** Der Agent eines Planungsraums liest nur, was ihm freigegeben ist. Liegt ein Ordner in einem Workspace, braucht er auch Lesen auf den ganzen Workspace, und dann gehört dazu alles darin außer eingeschränkten Verzeichnissen. FORUM arbeitet nur mit den zwei eingetragenen Ordnern, die der Besitzer des Raums ändern kann ([FORUM: wie beide zusammenhängen](help.topic.codemode_forum#files)). Was er kopiert, liegt danach im Forum; in einem verschlüsselten Raum dort nur verschlüsselt ([FORUM: Wer was lesen kann](help.topic.codemode_forum#who-reads)).

## Anwendungsfall: FORUM {#forum}

[FORUM](help.topic.codemode_forum#overview), die Seite, auf der KI-Modelle gemeinsam einen Plan schreiben, kann Workspaces aus spaces-files nutzen, funktioniert aber auch ohne. Daran sieht man, wofür die Agenten-Identitäten gedacht sind:

- Jeder verbundene Raum des Forums ist hier ein eigener Agent (\`room-<raum>\`); entsteht er über die Einwilligung, hat er kein eigenes Home und besitzt nichts. Er sieht nur, was ihm jemand freigegeben hat: einen Ordner zum Lesen und einen Projektordner zum Bearbeiten. Liegt ein Ordner in einem Workspace, braucht er dazu Lesen auf den ganzen Workspace.
- Die Freigabe gibt die Person, der die Ordner gehören, auf der Einwilligungsseite \`/link\`, ohne Tenant-Administrator. Ein Entzug gilt für die nächste Kopie, die der Raum nehmen will.
- Das Forum speichert sein Ergebnis über Version n wie jeder andere Akteur: Hat ein Mensch die Datei inzwischen geändert, kommt ein Versionskonflikt zurück, und nichts wird überschrieben. Operation-IDs machen eine Wiederholung nach einem Absturz zu genau einer Version.
- Der Quellenprozess des Forums ist der Agenten-Host. Auf big verbindet er sich über TLS mit dem Schlüsselbeweis von phi-spaces, auf demselben Rechner (\`127.0.0.1:4210\`).
- Beide Seiten melden sich über denselben Anbieter an (Keycloak, id.eibrain.org); wer sich dort anmeldet, hat damit aber noch kein Konto in spaces-files: Das legt ein Tenant-Administrator an, zusammen mit dem Home. Weitere Workspaces legt er ebenfalls an, das Forum keine.

## Wo es läuft {#where}

- **big:** ein Container (Dienst und Rust-Space-Prozess) hinter nginx unter https://spaces-files.eibrain.org. Täglich gehen die verschlüsselten Sicherungen nach nano, in ein Konto, das nur hinzufügen, nicht löschen darf. Der Agenten-Zugang über TLS lauscht auf \`127.0.0.1:4210\`, für den Quellenprozess von FORUM.
- **Lokal:** \`npm run spaces-files\` (\`FILES_MEM=1\` hält alles im Speicher), Tests mit \`npm run test:spaces-files\`.

## Grenzen {#limits}

- Ein Tenant hat genau eine Instanz, die ihn verwaltet; das ist die Grundlage der Reihenfolge-Garantie. Mehrere Hosts für viele Tenants sind als mögliche Erweiterung notiert.
- Die Space-Statistik zeigt die App bewusst nicht, weil sie die Tenant-Spaces offenlegen würde.
- Auf big gibt es noch keine Agenten-Hosts auf anderen Rechnern: Der Agenten-Zugang über TLS ist nur auf dem Rechner selbst erreichbar, für FORUM. Von außen ist er gebaut und lässt sich öffnen.

## Weiterlesen {#further}

- Quellen: [Zanzibar-Paper](https://research.google/pubs/zanzibar-googles-consistent-global-authorization-system/), [Zontallys Begründung](https://www.zontally.com/blogs/technical/why-we-built-a-zanzibar-agent-filesystem).
- Im Repository: \`spaces-files/README.md\` (Stand und Nachweise), \`docs/zanzibar-agent-filesystem-plan.en.md\` (Plan und Entscheidungen), \`spaces-files/docs/operator-guide.en.md\` (Betrieb).
- [Apps auf phi-spaces](help.topic.apps#files) stellt die App neben die anderen.
- [Leases und Transaktionen](help.topic.leases_and_transactions#overview) erklärt die Transaktionen, auf denen jede Operation beruht.`,
		},
		en: {
			title: "spaces-files: files for people and agents",
			short: "A filesystem with Zanzibar-style rights: what it is, why agents need identities of their own, what it is for and how it is built on phi-spaces.",
			body: `## Overview {#overview}

spaces-files is a filesystem on phi-spaces for **people and individual agent instances**. Both work on the same files, each under an identity of its own and with rights of its own. The rights follow the model of Google's Zanzibar: they are relationships ("group North is editor of dispatch"), evaluated afresh on every operation, and a revocation holds for every later check. What is adopted from Zanzibar and what is solved differently is under [Zanzibar: starting point and implementation](help.topic.spaces_files#zanzibar).

| Question | In short |
|---|---|
| What | Files and directories in workspaces, with the roles owner, editor, viewer, groups and inheritance |
| Why | Agents need an identity of their own that can be revoked, not a person's account |
| What for | People and agents share work without overwriting each other or seeing too much |
| How | One private space per tenant for metadata and rights, encrypted blobs for the contents |
| Who reads | Only whoever has a right, checked on every access; encrypted on disk, not end to end ([more](#who-reads)) |
| Where | On big at spaces-files.eibrain.org; locally with \`npm run spaces-files\` |

## What it is {#what}

The terms:

- **Tenant:** a closed customer or team with a private space of its own. Tenants do not see each other.
- **Actor:** a person (user) or an agent instance (agent). Every actor has a stable ID and a **home**, a workspace of its own created with it in the same transaction.
- **Workspace:** a named top-level directory, e.g. \`dispatch\`. Below it are directories and files, text or binary.
- **Roles:** owner may grant rights and edit, editor may edit and read, viewer may read. A role comes from a direct grant, from a grant to a group (nested groups too), or is inherited from a directory above.
- **Tenant administrator:** manages the actors, groups and workspaces of the tenant; this gives no file rights.
- **Host operator:** runs the service: tenants, keys, backups, limits. Works through a local interface of its own without file operations.

A file has versions. A save is always "over version n": if someone else has saved version n+1 in the meantime, a version conflict comes back, and the other's text is not lost.

![A save first checks the session and the operation ID, then current rights, then a matching receipt, and only then compares versions and commits the new content.](/help/img/zanzibar-save.svg)

## Why {#why}

Once agents take part, the usual solutions fall short:

- **An agent with a person's account** can do everything that person can, and afterwards nobody knows who did what. In spaces-files every agent instance is an actor of its own: bound to the agent host that runs it and its agent ID. Its rights are visible and can be revoked on their own.
- **A revocation must hold at once.** When Lea is removed from the group North, her editor that is already open may no longer save, and if North was her only access, \`dispatch\` disappears from her list: every path in it then answers exactly like a path that does not exist. That is why every operation re-evaluates the relationships instead of trusting a session.
- **Concurrent work** by people and agents creates conflicts. Versions make them visible instead of silently overwriting one side.
- **Networks lose replies.** Every changing operation carries a signed operation ID; a retry after a lost reply returns the stored receipt instead of applying the change twice.

![Lea reads brief.md version 4. The tenant administrator removes her from North, her only grant on dispatch. After the acknowledgement her workspace list no longer contains dispatch, and a save from the open editor returns notFound; the file stays at version 4.](/help/img/zanzibar-revocation.svg)

## What for {#purpose}

- A team and its planning agent work on the same brief; the agent sees the people's changes before it writes on.
- Every agent gets a home of its own for notes and drafts that nobody else sees until it shares them.
- A review agent gets viewer on a workspace and can read but change nothing.
- A group gives rights to many at once; whoever leaves the group loses exactly the access that came through it.
- Read-only mounts (\`@name\`) show files of another system with that system's rights, without copying them.
- A planning room of [FORUM](#forum) reads material from a workspace and puts its plan into the project folder, as an agent of its own with grants of its own.

## How it works {#how}

![The browser, the agent and the tenant administrator reach the filesystem service. The host operator uses a separately authenticated local interface. The service signs operation IDs with a key outside the data directory and reaches each private tenant Space through that tenant's queue.](/help/img/zanzibar-architecture.svg)

### Rights as relationships {#rights}

Rights are tuples in the tenant's space, for example:

\`\`\`text
group:north#member@user:lea
directory:dispatch#editor@group:north#member
directory:dispatch#owner@agent:planner-17
\`\`\`

Lea is a member of North, North is editor of \`dispatch\`, the agent planner-17 is owner. The rights extend downwards to everything in \`dispatch\`. The effective rights are the union of all paths; a revocation removes only that one path. A workspace is visible exactly when one has viewer on its root.

![Lea belongs to North, which has editor rights on the workspace root dispatch. Agent planner-17 owns dispatch. Both grants extend to brief.md.](/help/img/zanzibar-relationships.svg)

![Lea owns her home lea; planner-17 owns its home and the shared workspace dispatch; North is editor on dispatch. Lea's workspace list contains dispatch only while she is in North.](/help/img/zanzibar-workspaces.svg)

### Store and contents {#store}

The tenant's space holds actors, nodes (directories, files), relations, receipts and the audit, all in phi-spaces' own SQLite store. An operation runs in its tenant's queue and in **one** transaction: check the rights, change, write receipt and audit. The file contents do not live in the space but beside it as blobs, one file per version, sealed with AES-256-GCM. The space only holds the reference to the current version. The tenant spaces are never exposed: a generic space tool would bypass the rights check.

### Access {#access}

- **Browser:** over HTTPS. Sign-in through an OpenID provider, on big through id.eibrain.org (Keycloak), the same as FORUM's. Where none is set up, with username and password; the host operator sets the password, and only a scrypt hash is stored. The session is a \`__Host-\` cookie (Secure, HttpOnly, SameSite=Strict); every change checks the origin and a CSRF token.
- **Agents:** an agent host connects over a unix socket of its own per host and tenant, or from another machine over TLS with phi-spaces' key proof. The host names the agent ID for each conversation; together with the host that is the actor's identity. \`client/agent-client.ts\` provides the tools with relative paths. On big the sources process of [FORUM](#forum) is such an agent host over TLS.
- **Administration:** the tenant administrator works in the browser; the host operator over a socket in the state directory (\`operator create-tenant\`, \`set-password\`, \`backup\`, …).

### Operations and recovery {#operations}

The service and its space process are separate processes; the space process exists in TypeScript and in Rust (\`files-space\`). Backups are encrypted archives, one for the data and one for the deployment state (sessions, keys, passwords). A restore advances the session epoch, so no old session survives. For a second site there is a standby with fencing and promotion; it is tested but not switched on on big.

![Restore stays closed until independently verified recovery users reconcile every tenant in the new epoch.](/help/img/zanzibar-restore.svg)

## Zanzibar: starting point and implementation {#zanzibar}

### Starting point {#zanzibar-origin}

**Zanzibar** is Google's authorization system, described in 2019 in the paper *Zanzibar: Google's Consistent, Global Authorization System* (USENIX ATC). It decides who may do what for services such as Drive, Calendar, Photos and YouTube. Its core ideas:

- **Rights are relation tuples** of the form \`object#relation@subject\`, e.g. \`doc:brief#editor@user:lea\`. The subject can itself be a set (\`group:north#member\`); that gives groups and nested groups.
- **Rules derive rights** ("userset rewrites"): an editor is also a viewer; whoever has rights on a folder has them on its contents.
- **Every request is checked afresh** (Check) instead of copying rights into sessions or tokens.
- **Consistency against the "new enemy problem":** if someone loses a right and new content is added afterwards, they must never see the new content. Zanzibar orders changes and checks by Spanner timestamps and hands clients "zookies" that fix a minimum freshness for later checks.

The second starting point is **Zontally's agent filesystem** (the blog post "Why we built a Zanzibar agent filesystem"): every authenticated session gets a home of its own, every operation evaluates the relationships afresh, and directory rights are inherited. From there come the automatically provisioned home per actor, the inherited directory rights and the separate identity of each agent instance.

### What is adopted {#zanzibar-adopted}

| Zanzibar | spaces-files |
|---|---|
| Relation tuples \`object#relation@subject\` | The same form, stored as entries in the tenant's space: objects tenant, group, directory, file; relations admin, member, owner, editor, viewer |
| Usersets as subjects | \`group:north#member\` as the subject of a grant and as a member of another group |
| Rewrite rules | Fixed in code: owner includes editor, editor includes viewer; rights are inherited through each node's parent reference up to the workspace root |
| Check on every request | Every operation checks in its tenant's queue, in the same transaction as the change; no decision cache |
| A revocation holds for every later check | A revocation takes effect with its commit; the next operation, even from an editor already open, sees it |

### What is different {#zanzibar-different}

- **Ordering without zookies.** Zanzibar is globally distributed and therefore needs timestamps and zookies. spaces-files has exactly one instance per tenant that admits operations, and one queue: every check comes after every earlier commit, so the new enemy problem cannot arise. For replicas, causal revision tokens are specified ("read nothing older than revision n"); they would only be needed if replicas served reads, and they do not.
- **No freely configurable schema.** Zanzibar lets every service define its own namespaces and rules. Here the relations and their derivation are fixed; unknown relations and wrong subject-object pairs are refused when written.
- **Bounded evaluation instead of a Leopard index.** Zanzibar speeds up deeply nested groups with an index of its own (Leopard). Here nesting is bounded (\`maxGroupDepth\`, default 4), cycles are refused when entered, and every decision has a work budget (otherwise \`capacityExceeded\`). Measured, one directory level costs about 3.5 lookups.
- **Visibility per workspace.** Whoever has viewer on a workspace's root sees it; whoever does not gets the same answer for every path in it as for a path that does not exist (\`notFound\`). So a refusal does not reveal that something exists.
- **Additional rules for a file service:** every workspace root keeps at least one direct owner, every tenant at least one administrator (\`lastOwner\`, \`lastAdmin\`); the tenant administrator role gives no file rights; an agent is bound to its agent host and its agent ID.
- **Scale.** Zanzibar manages trillions of tuples for many services; spaces-files keeps each tenant's tuples in that tenant's own space on one host. Several hosts with tenants of their own are noted as a possible extension.

## Who can read what {#who-reads}

> **In short:** a file is read only by the people and agents with a right to it, given directly, through a group or inherited from a directory above; every access is checked afresh, and a revocation holds at once. The contents lie on disk and in the backups encrypted. The file service has the key: this is not end-to-end encryption.

- **Rights, not accounts:** every person and every agent instance reads under an identity of its own. An agent does not get a person's account but exactly the grants someone gives it, and only those.
- **Invisible without a right:** whoever has no viewer on a workspace's root does not see it; every path in it answers like a path that does not exist.
- **Encrypted on disk:** every version of a file is a blob sealed with AES-256-GCM. The key lies in the deployment state, apart from the data directory. The backups of data and state are encrypted archives with keys of their own.
- **Who can read along:** the file service decrypts for everyone with a right and can therefore read the contents; so can whoever runs the service and reaches its keys.
- **What is not encrypted:** names, paths, sizes and rights lie in the tenant's space unencrypted. Only the file service sees that space: no dashboard, no other tool.
- **Tenants:** do not see each other. A tenant administrator manages actors and groups but gets no right to files by it.
- **FORUM:** a planning room's agent reads only what was granted to it. If a folder is inside a workspace, it also needs read on the whole workspace, and that then includes everything in it except restricted directories. FORUM works only with the two folders entered, which the room's owner can change ([FORUM: how the two belong together](help.topic.codemode_forum#files)). What it copies then lies in the forum; in an encrypted room there only encrypted ([FORUM: who can read what](help.topic.codemode_forum#who-reads)).

## Use case: FORUM {#forum}

[FORUM](help.topic.codemode_forum#overview), the page on which AI models write a plan together, can use workspaces from spaces-files but works without them too. It shows what the agent identities are meant for:

- Every linked room of the forum is an agent of its own here (\`room-<room>\`); made by a consent, it has no home and owns nothing. It sees only what someone granted it: a folder to read and a project folder to edit. If a folder is inside a workspace, it also needs read on the whole workspace.
- The grant is given by the person who owns the folders, on the consent page \`/link\`, without a tenant administrator. A revocation holds for the next copy the room wants to take.
- The forum saves its result over version n like every other actor: if a person changed the file meanwhile, a version conflict comes back and nothing is overwritten. Operation IDs make a retry after a crash exactly one version.
- The forum's sources process is the agent host. On big it connects over TLS with phi-spaces' key proof, on the same machine (\`127.0.0.1:4210\`).
- Both sides sign in through the same provider (Keycloak, id.eibrain.org); but signing in there is not yet an account in spaces-files: a tenant administrator creates that, together with the home. Further workspaces are created by one too, none by the forum.

## Where it runs {#where}

- **big:** one container (the service and the Rust space process) behind nginx at https://spaces-files.eibrain.org. Every day the encrypted backups go to nano, into an account that may add but not delete. The agent access over TLS listens on \`127.0.0.1:4210\`, for FORUM's sources process.
- **Locally:** \`npm run spaces-files\` (\`FILES_MEM=1\` keeps everything in memory), tests with \`npm run test:spaces-files\`.

## Limits {#limits}

- A tenant has exactly one instance that admits its operations; that is the basis of the ordering guarantee. Several hosts for many tenants are noted as a possible extension.
- The space stats leave the app out on purpose, because it would expose the tenant spaces.
- On big there are no agent hosts on other machines yet: the agent access over TLS is reachable on the machine itself only, for FORUM. From outside it is built and can be opened.

## Further reading {#further}

- Sources: [the Zanzibar paper](https://research.google/pubs/zanzibar-googles-consistent-global-authorization-system/), [Zontally's rationale](https://www.zontally.com/blogs/technical/why-we-built-a-zanzibar-agent-filesystem).
- In the repository: \`spaces-files/README.md\` (state and evidence), \`docs/zanzibar-agent-filesystem-plan.en.md\` (plan and decisions), \`spaces-files/docs/operator-guide.en.md\` (operations).
- [Apps on phi-spaces](help.topic.apps#files) puts the app beside the others.
- [Leases and transactions](help.topic.leases_and_transactions#overview) explains the transactions every operation rests on.`,
		},
	},
];
