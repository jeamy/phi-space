// Short help for the "?" buttons beside the controls, German and English (docs/forum-seite-plan-2026-11-26.en.md,
// section 11). Each tip links to the help section that explains the control in full; tests/help.test.ts holds every
// tip to both languages, an existing article and anchor, and a use in the page.
import type { Lang } from "./theme.ts";

export type TipId = "signin" | "name" | "signout" | "rooms" | "newroom" | "invite" | "yourid"
	| "files" | "table" | "plan" | "panes" | "task" | "brief" | "doclang" | "outline" | "criteria" | "docs"
	| "models" | "way" | "rounds" | "vote" | "modelcheck" | "budget" | "budgetusd" | "preset" | "modelset" | "advanced" | "sets" | "guide" | "start" | "stop" | "answer" | "say"
	| "scriptlanguage" | "version" | "compare" | "accept" | "adopt" | "status" | "reach" | "object" | "tableview" | "language" | "mode" | "palette"
	| "providers" | "providerkey" | "providersignin" | "loginanswer" | "providertest" | "providerremove" | "allowed" | "limits" | "people" | "roomdefaults"
	| "roomlink" | "consent" | "openfiles" | "folders" | "linkcheck" | "fromworkspace" | "workspacefiles" | "pictures" | "picturemode" | "picturenote" | "upload" | "filenote"
	| "save" | "saveall" | "savename" | "conflict" | "saveonaccept" | "writesection" | "taskkind" | "docname" | "githubpush" | "roomdocs" | "register" | "refadd" | "refdecide" | "loadback" | "research" | "researchroom" | "scripts"
	| "ownaccess" | "ownmodels" | "github" | "connections" | "mcpcopy" | "chat" | "chatsend" | "chatrun" | "chatfiles" | "createaccount" | "roompassword" | "unlock" | "encrypt" | "closeroom" | "runscript" | "directcalls";
type Tip = { text: Record<Lang, string>; article: string; anchor: string };

export const TIPS: Record<TipId, Tip> = {
	roompassword: {
		text: {
			de: "Ein Passwort nur für die verschlüsselten Räume, nicht das der Anmeldung. Es verlässt deinen Browser nie; vergessen kann es niemand wiederherstellen.",
			en: "A password for the encrypted rooms alone, not the one you sign in with. It never leaves your browser; forgotten, nobody can recover it.",
		},
		article: "help.topic.encrypted_rooms", anchor: "password",
	},
	unlock: {
		text: {
			de: "Öffnet den Raum mit deinem Raum-Passwort. Der Server liest ihn dann, solange jemand im Raum ist oder ein Lauf arbeitet.",
			en: "Opens the room with your room password. The server then reads it while somebody is in the room or a run works.",
		},
		article: "help.topic.encrypted_rooms", anchor: "open",
	},
	encrypt: {
		text: {
			de: "Verschlüsselt einen Raum ohne Aufgabe, für immer. Nur seine Mitglieder öffnen ihn dann, jedes mit seinem Raum-Passwort.",
			en: "Encrypts a room without a task, for good. Only its members open it then, each with their room password.",
		},
		article: "help.topic.encrypted_rooms", anchor: "encrypt",
	},
	closeroom: {
		text: {
			de: "Schließt den Raum sofort: Der Server vergisst seinen Schlüssel, ein Lauf wartet, bis jemand ihn wieder öffnet.",
			en: "Closes the room at once: the server forgets its key, a run waits until somebody opens it again.",
		},
		article: "help.topic.encrypted_rooms", anchor: "open",
	},
	ownaccess: {
		text: {
			de: "Deine eigenen API-Schlüssel. Nur Läufe, die du startest, nutzen sie. Entfernst du einen, gilt das ab dem nächsten Aufruf.",
			en: "Your own API keys. Only runs you start use them. Remove one, and it is no longer used from the next call on.",
		},
		article: "help.topic.own_access", anchor: "key",
	},
	chat: {
		text: {
			de: "Ein Gespräch mit einem Modell deines eigenen Zugangs. Es sieht deine Räume mit deiner Rolle, beantwortet Fragen der Tische, schreibt Nachrichten und Abschnitte. Hier öffnest, schließt, wählst und löschst du Gespräche; den rechten Rand ziehst du mit der Maus breiter oder schmäler (oder mit den Pfeiltasten).",
			en: "A conversation with a model of your own access. It sees your rooms with your role, answers the tables' questions, writes messages and sections. Here you open, close, choose and delete conversations; drag its right edge with the mouse to make it wider or narrower (or use the arrow keys).",
		},
		article: "help.topic.chat", anchor: "overview",
	},
	chatsend: {
		text: {
			de: "Deine Nachricht an das Modell; Enter sendet, Umschalt+Enter macht eine neue Zeile. Mit mehreren Modellen wählst du darunter eines. Jeder Aufruf zahlt dein eigener Zugang.",
			en: "Your message to the model; Enter sends, Shift+Enter starts a new line. With several models you choose one below it. Every call is paid by your own access.",
		},
		article: "help.topic.chat", anchor: "models",
	},
	chatfiles: {
		text: {
			de: "Verbindet den Chat mit deinen Dateien in FILES: In einem eigenen Fenster meldest du dich bei FILES an und wählst die Ordner. Was das Modell daraus liest, geht an seinen Anbieter.",
			en: "Connects the chat to your files in FILES: in a window of its own you sign in at FILES and choose the folders. What the model reads there goes to its provider.",
		},
		article: "help.topic.chat", anchor: "files",
	},
	chatrun: {
		text: {
			de: "Ein Lauf oder das Entfernen einer Datei, das das Modell vorschlägt. Es geschieht erst mit deinem Klick; ein Lauf kostet dann das genannte Budget.",
			en: "A run, or the removal of a file, the model proposes. It happens only on your click; a run then costs the budget it names.",
		},
		article: "help.topic.chat", anchor: "run",
	},
	mcpcopy: {
		text: {
			de: "Kopiert die Adresse oder den Befehl, um einen KI-Client wie Claude oder einen anderen MCP-Client mit FORUM zu verbinden. Die Schritte stehen darunter.",
			en: "Copies the address or the command to connect an AI client such as Claude, or another MCP client, to FORUM. The steps are below it.",
		},
		article: "help.topic.ai_clients", anchor: "connect",
	},
	directcalls: {
		text: {
			de: "Fragen, die ein Programm über eine MCP-Verbindung einzeln an ein Modell gestellt hat, mit den Bildern dieser Aufgabe: Modell, Zustand, Tokens und Kosten der letzten drei Tage. Fragen und Antworten sieht nur das Programm.",
			en: "Questions a program put to a model one at a time over an MCP connection, with this task's pictures: model, state, tokens and cost of the last three days. Only the program sees questions and answers.",
		},
		article: "help.topic.ai_clients", anchor: "reach",
	},
	connections: {
		text: {
			de: "KI-Clients wie Claude, die du mit deinen Räumen verbunden hast: was jeder darf, seine Grenze in Dollar pro Tag für Läufe. Trennen beendet eine Verbindung sofort.",
			en: "AI clients such as Claude you connected to your rooms: what each may do, its cap in dollars per day for runs. Disconnect ends a connection at once.",
		},
		article: "help.topic.ai_clients", anchor: "end",
	},
	github: {
		text: {
			de: "Verbinde dein GitHub-Konto. FORUM darf dann die Repositories lesen, die du auf GitHub auswählst, und schreibt nur, wenn du im Raum ein Ergebnis auf einen Branch forum/… schreibst.",
			en: "Connect your GitHub account. FORUM may then read the repositories you choose on GitHub, and writes only when you put a result onto a branch forum/… in a room.",
		},
		article: "help.topic.github", anchor: "overview",
	},
	ownmodels: {
		text: {
			de: "Welche deiner Modelle das Startformular anbietet. Du kannst nur Modelle wählen, die deine Schlüssel erreichen.",
			en: "Which of your models the start form offers. You can only choose models your keys reach.",
		},
		article: "help.topic.own_access", anchor: "models",
	},
	createaccount: {
		text: {
			de: "Legt beim Anmeldedienst ein neues Konto an und bringt dich angemeldet zurück. Für Läufe brauchst du danach eigene Schlüssel.",
			en: "Makes a new account at the sign-in service and brings you back signed in. For runs you then need keys of your own.",
		},
		article: "help.topic.own_access", anchor: "account",
	},
	signin: {
		text: {
			de: "Du meldest dich beim Anmeldedienst an, nicht beim Forum selbst. Dasselbe Konto gilt auch für die Dateien.",
			en: "You sign in at the sign-in service, not at the forum itself. The same account also serves the files.",
		},
		article: "help.topic.signing_in", anchor: "account",
	},
	name: {
		text: {
			de: "So sehen dich die anderen am Tisch und in der Liste der Personen eines Raums. Du kannst ihn jederzeit ändern.",
			en: "This is how the others see you at the table and in a room's list of people. You can change it at any time.",
		},
		article: "help.topic.signing_in", anchor: "name",
	},
	signout: {
		text: {
			de: "Beendet deine Sitzung hier und beim Anmeldedienst. Beim nächsten Mal fragt er wieder nach deinem Passwort.",
			en: "Ends your session here and at the sign-in service. Next time it asks for your password again.",
		},
		article: "help.topic.signing_in", anchor: "signout",
	},
	rooms: {
		text: {
			de: "Die Räume, in denen du eine Rolle hast: Besitz, Mitglied oder mitlesend. Andere Räume gibt es für dich nicht.",
			en: "The rooms in which you have a role: owner, member or reading along. Other rooms do not exist for you.",
		},
		article: "help.topic.signing_in", anchor: "rooms",
	},
	newroom: {
		text: {
			de: "Ein neuer Raum gehört dir. Sein Name besteht aus Buchstaben, Ziffern, Punkten und Bindestrichen und ist für alle eindeutig.",
			en: "A new room belongs to you. Its name is made of letters, digits, dots and dashes and is unique for everyone.",
		},
		article: "help.topic.signing_in", anchor: "rooms",
	},
	invite: {
		text: {
			de: "Gib die ID der Person ein, die sie dir aus ihrem Menü nennt. Mitglieder schreiben im Raum mit, Mitlesende sehen nur zu.",
			en: "Enter the person's ID, which they read to you from their menu. Members write in the room, readers only watch.",
		},
		article: "help.topic.signing_in", anchor: "invite",
	},
	yourid: {
		text: {
			de: "Diese ID gibst du jemandem, der dich in einen Raum einladen will. Sie verrät weder Namen noch Adresse.",
			en: "You give this ID to someone who wants to invite you to a room. It tells neither your name nor your address.",
		},
		article: "help.topic.signing_in", anchor: "invite",
	},
	files: {
		text: {
			de: "Das Material der gezeigten Aufgabe: die Dokumente, die du ihr mitgegeben hast. Die Modelle lesen nur darin.",
			en: "The material of the task shown: the documents you gave it. The models read only in these.",
		},
		article: "help.topic.forum", anchor: "panes",
	},
	table: {
		text: {
			de: "Hier arbeiten die Modelle: Aufgaben, Läufe, ihre Diskussion und ihre Fragen an dich.",
			en: "Here the models work: tasks, runs, their discussion and their questions to you.",
		},
		article: "help.topic.forum", anchor: "panes",
	},
	plan: {
		text: {
			de: "Das Dokument, das am Tisch entsteht, Fassung für Fassung, mit Einwänden und Abstimmungen.",
			en: "The document the table writes, version by version, with objections and ballots.",
		},
		article: "help.topic.forum", anchor: "panes",
	},
	panes: {
		text: {
			de: "Auf dem Telefon siehst du einen Bereich auf einmal; hier wechselst du zwischen Dateien, Tisch und Plan.",
			en: "On a phone you see one part at a time; here you switch between files, table and plan.",
		},
		article: "help.topic.phone", anchor: "tabs",
	},
	task: {
		text: {
			de: "Ein Raum kann mehrere Aufgaben haben. Wähle, welche du siehst; Tisch und Plan zeigen dann deren Stand.",
			en: "A room can hold several tasks. Choose the one you see; table and plan then show its state.",
		},
		article: "help.topic.first_plan", anchor: "brief",
	},
	brief: {
		text: {
			de: "Schreib, wofür der Plan ist und was er leisten muss. Daran messen die Modelle jede Fassung.",
			en: "Write what the plan is for and what it must achieve. The models measure every version against it.",
		},
		article: "help.topic.first_plan", anchor: "brief",
	},
	doclang: {
		text: {
			de: "In dieser Sprache schreiben die Modelle das Dokument, unabhängig von der Sprache der Seite.",
			en: "The models write the document in this language, whatever the language of the page.",
		},
		article: "help.topic.first_plan", anchor: "brief",
	},
	outline: {
		text: {
			de: "Wenn du die Überschriften vorgibst, schreiben die Modelle genau diese Abschnitte. Leer lassen sie die Modelle selbst.",
			en: "If you give the headings, the models write exactly these sections. Left empty, the models choose them.",
		},
		article: "help.topic.first_plan", anchor: "brief",
	},
	criteria: {
		text: {
			de: "Was der Plan auf jeden Fall erfüllen muss, eins je Zeile. Jedes Modell prüft jede Fassung daran.",
			en: "What the plan must meet in any case, one a line. Every model checks every version against them.",
		},
		article: "help.topic.first_plan", anchor: "brief",
	},
	docs: {
		text: {
			de: "Text, den die Modelle lesen dürfen. Auszüge daraus gehen an die Anbieter der gewählten Modelle.",
			en: "Text the models may read. Excerpts of it go to the providers of the chosen models.",
		},
		article: "help.topic.first_plan", anchor: "brief",
	},
	models: {
		text: {
			de: "Mindestens drei verschiedene Modelle; jedes bringt eine eigene Sicht an den Tisch.",
			en: "At least three different models; each brings a view of its own to the table.",
		},
		article: "help.topic.first_plan", anchor: "run",
	},
	way: {
		text: {
			de: "Abwechselnd, gleichzeitig, oder beide Arbeitsweisen gegeneinander mit einem Vergleich am Ende.",
			en: "Taking turns, at the same time, or both ways against each other with a comparison at the end.",
		},
		article: "help.topic.table", anchor: "ways",
	},
	rounds: {
		text: {
			de: "Wie oft die Modelle höchstens überarbeiten und abstimmen, bevor der Lauf endet.",
			en: "How often at most the models revise and vote before the run ends.",
		},
		article: "help.topic.table", anchor: "ways",
	},
	modelcheck: {
		text: {
			de: "Fragt jedes gewählte Modell kurz an, bevor der Lauf beginnt: wenige Tokens je Modell. Was nicht antwortet, nimmst du besser nicht an den Tisch.",
			en: "Asks each chosen model briefly before the run begins: a few tokens a model. What does not answer you better leave away from the table.",
		},
		article: "help.topic.runs_and_tables", anchor: "models",
	},
	vote: {
		text: {
			de: "Eine Schlussrunde auf dem Dokument, wie es ist: alle Modelle stimmen ab, nichts wird mehr überarbeitet. Nur an einem Tisch, wenn jeder Abschnitt geschrieben ist.",
			en: "One closing round on the document as it is: every model votes, nothing is revised any more. At one table only, when every section is written.",
		},
		article: "help.topic.table", anchor: "ways",
	},
	budget: {
		text: {
			de: "So viele Tokens darf der Lauf verbrauchen; ist das Budget aufgebraucht, hält er an.",
			en: "The run may use this many tokens; when the budget is used up, it stops.",
		},
		article: "help.topic.table", anchor: "budget",
	},
	guide: {
		text: {
			de: "Fünf Schritte vom neuen Raum zum ersten Lauf: Raum, Workspace, Aufgabe, Modelle, Lauf. „Alle Bereiche zeigen“ verlässt den Weg; der Raum ist dann wie sonst.",
			en: "Five steps from a new room to its first run: room, workspace, task, models, run. \"Show all panes\" leaves the path; the room is then as always.",
		},
		article: "help.topic.first_run", anchor: "overview",
	},
	preset: {
		text: {
			de: "Schnell: Tisch B allein, alle schreiben und prüfen einander, zwei Runden. Gründlich: beide Tische, dann der Blindvergleich und die gemeinsame Schlussrunde; kostet mehr.",
			en: "Quick: table B alone, all write and review each other, two rounds. Thorough: both tables, then the blind comparison and the joint final round; costs more.",
		},
		article: "help.topic.runs_and_tables", anchor: "presets",
	},
	modelset: {
		text: {
			de: "Stark: von drei Anbietern je das teuerste Modell. Günstig: die billigsten, möglichst von verschiedenen Anbietern. Rote Modelle bleiben draußen. Eigene Auswahl: die Häkchen unter „Erweitert“.",
			en: "Strong: from three providers each its dearest model. Cheap: the cheapest, from different providers where possible. Red models stay out. Own choice: the ticks under \"Advanced\".",
		},
		article: "help.topic.runs_and_tables", anchor: "presets",
	},
	advanced: {
		text: {
			de: "Was Schnell und Gründlich festlegen, einzeln: die Modelle, Tisch A, die Runden, nur abstimmen, Agenten je Modell und das Budget in Tokens.",
			en: "What Quick and Thorough set, one by one: the models, table A, the rounds, vote only, agents per model and the budget in tokens.",
		},
		article: "help.topic.runs_and_tables", anchor: "presets",
	},
	sets: {
		text: {
			de: "Die Modelle von „Stark“ und „Günstig“, statt sie aus Preis und Anbieter zusammenzustellen. Nur erlaubte Modelle, drei bis fünf.",
			en: "The models of \"Strong\" and \"Cheap\", instead of making them from price and provider. Allowed models only, three to five.",
		},
		article: "help.topic.models_and_providers", anchor: "sets",
	},
	budgetusd: {
		text: {
			de: "So viele Dollar darf der Lauf zu Listenpreisen kosten; was zuerst erreicht ist, Dollar oder Tokens, hält ihn an. Darunter steht, was er voraussichtlich kostet.",
			en: "The run may cost this many dollars at list prices; whichever is reached first, dollars or tokens, stops it. Below it stands what it is expected to cost.",
		},
		article: "help.topic.table", anchor: "budget",
	},
	start: {
		text: {
			de: "Die Modelle melden sich, besprechen den Auftrag und beginnen zu schreiben. Der Browser fragt dabei, ob er dir Fragen der Modelle melden darf.",
			en: "The models report, discuss the brief and start writing. The browser asks whether it may tell you about the models' questions.",
		},
		article: "help.topic.first_plan", anchor: "run",
	},
	stop: {
		text: {
			de: "Hält den Lauf sofort an. Was geschrieben ist, bleibt; ein neuer Lauf macht dort weiter.",
			en: "Stops the run at once. What is written stays; a new run goes on from there.",
		},
		article: "help.topic.first_plan", anchor: "run",
	},
	answer: {
		text: {
			de: "Ein Modell fragt dich. Der Tisch wartet eine Weile auf deine Antwort und arbeitet dann von selbst weiter; deine Antwort gilt vor jeder Entscheidung. Alle offenen Fragen stehen oben im Raum.",
			en: "A model asks you. The table waits a while for your answer, then works on by itself; your answer outranks any decision. All open questions are listed at the top of the room.",
		},
		article: "help.topic.table", anchor: "you",
	},
	say: {
		text: {
			de: "Sag dem Tisch etwas, jederzeit. Die Modelle lesen es vor ihrem nächsten Schritt.",
			en: "Say something to the table, at any time. The models read it before their next step.",
		},
		article: "help.topic.table", anchor: "you",
	},
	version: {
		text: {
			de: "Jede Änderung ergibt eine neue Fassung. Hier liest du eine ältere nach.",
			en: "Every change makes a new version. Here you read an older one.",
		},
		article: "help.topic.plan", anchor: "versions",
	},
	compare: {
		text: {
			de: "Zeigt, was sich gegenüber einer anderen Fassung geändert hat, Zeile für Zeile.",
			en: "Shows what changed against another version, line by line.",
		},
		article: "help.topic.plan", anchor: "compare",
	},
	accept: {
		text: {
			de: "Du nimmst diese Fassung als Ergebnis an, auch ohne Mehrheit der Modelle.",
			en: "You accept this version as the result, even without a majority of the models.",
		},
		article: "help.topic.plan", anchor: "accept",
	},
	reach: {
		text: {
			de: "Nur bei einer Anmeldung mit Abo: ruft jedes Modell des Katalogs einmal kurz auf (dauert, je Modell ein Aufruf) und legt fest, welche unter „Erlaubte Modelle“ wählbar sind. Ob der Zugang überhaupt geht, sagt schneller „Testen“.",
			en: "Only for a sign-in with a subscription: calls each model of the catalog once, briefly (takes a while, one call a model), and sets which can be chosen under \"Allowed models\". Whether the access works at all, \"Test\" tells sooner.",
		},
		article: "help.topic.models_and_providers", anchor: "reach",
	},
	status: {
		text: {
			de: "Was der Raum gerade tut und was als Nächstes kommt; der Knopf führt zum nächsten Schritt.",
			en: "What the room is doing and what comes next; the button takes you to the next step.",
		},
		article: "help.topic.table", anchor: "status",
	},
	adopt: {
		text: {
			de: "Nimmt die genannte Fassung an, speichert sie in den Projektordner und lädt sie herunter, in einem Schritt.",
			en: "Accepts the version named, saves it into the project folder and downloads it, in one step.",
		},
		article: "help.topic.plan", anchor: "adopt",
	},
	object: {
		text: {
			de: "Sag, was an einem Abschnitt nicht stimmt. Ein Einwand von dir kann kein Modell ablehnen.",
			en: "Say what is wrong with a section. No model can decline an objection of yours.",
		},
		article: "help.topic.plan", anchor: "object",
	},
	tableview: {
		text: {
			de: "Haben zwei Tische gearbeitet, wählst du hier das Dokument, oder beide nebeneinander.",
			en: "When two tables worked, you choose the document here, or both side by side.",
		},
		article: "help.topic.plan", anchor: "tables",
	},
	language: {
		text: {
			de: "Die Sprache der Seite. Dein Browser merkt sie sich.",
			en: "The language of the page. Your browser remembers it.",
		},
		article: "help.topic.forum", anchor: "settings",
	},
	mode: {
		text: {
			de: "Helle oder dunkle Seite. Dein Browser merkt es sich.",
			en: "A light or a dark page. Your browser remembers it.",
		},
		article: "help.topic.forum", anchor: "settings",
	},
	palette: {
		text: {
			de: "Die Farben der Seite. Dein Browser merkt sie sich.",
			en: "The colours of the page. Your browser remembers them.",
		},
		article: "help.topic.forum", anchor: "settings",
	},
	providers: {
		text: {
			de: "Die Anbieter dieses Modell-Prozesses; oben die mit Zugang. Das Feld sucht nach Namen.",
			en: "This model process's providers; those with access at the top. The field finds one by name.",
		},
		article: "help.topic.models_and_providers", anchor: "providers",
	},
	providerkey: {
		text: {
			de: "Startet die Anmeldung mit einem Schlüssel. Ihre Fragen erscheinen darunter; der Schlüssel geht verschlüsselt an den Modell-Prozess.",
			en: "Starts the login with a key. Its questions appear below; the key goes encrypted to the model process.",
		},
		article: "help.topic.models_and_providers", anchor: "key",
	},
	providersignin: {
		text: {
			de: "Anmelden mit deinem Konto beim Anbieter: ein Link, vielleicht ein Code, am Ende der Code, den der Anbieter zeigt. Abbrechen beendet die Anmeldung. Ist das Konto ein Abo, werden Läufe und einzelne Modellaufrufe darüber nicht nach Tokens abgerechnet: die gezeigten Kosten sind Listenpreise, keine Rechnung des Anbieters zeigt sie, und es gelten die Grenzen und Bedingungen des Abos.",
			en: "Signing in with your account at the provider: a link, perhaps a code, at the end the code the provider shows. Cancel ends the login. If the account is a subscription, runs and single model calls on it are not billed per token: the costs shown are list prices, no bill of the provider shows them, and the subscription's limits and terms apply.",
		},
		article: "help.topic.models_and_providers", anchor: "signin",
	},
	loginanswer: {
		text: {
			de: "Deine Antwort auf die Frage der Anmeldung. Sie wird hier verschlüsselt und ist nach einer Minute weg.",
			en: "Your answer to the login's question. It is encrypted here and gone after a minute.",
		},
		article: "help.topic.models_and_providers", anchor: "answer",
	},
	providertest: {
		text: {
			de: "Ein einziger kurzer Aufruf an ein Modell: zeigt in Sekunden, ob Schlüssel oder Anmeldung noch gilt. Ändert nichts an der Liste der Modelle. Braucht eingeschaltete Modellaufrufe.",
			en: "One short call to one model: shows within seconds whether the key or sign-in still works. Changes nothing in the list of models. Needs model calls on.",
		},
		article: "help.topic.models_and_providers", anchor: "test",
	},
	providerremove: {
		text: {
			de: "Löscht den Zugang, den eine Anmeldung hier angelegt hat. Zugänge aus der Umgebung des Servers bleiben.",
			en: "Deletes the access a login here created. Access from the server's environment stays.",
		},
		article: "help.topic.models_and_providers", anchor: "remove",
	},
	allowed: {
		text: {
			de: "Welche Modelle die Räume für ihre Läufe wählen dürfen, und ob die Modell-Agenten überhaupt arbeiten.",
			en: "Which models rooms may choose for their runs, and whether the model agents work at all.",
		},
		article: "help.topic.models_and_providers", anchor: "allowed",
	},
	people: {
		text: {
			de: "Alle, die sich hier mindestens einmal angemeldet haben, die neuesten zuerst: wann zuerst, die neueste Sitzung, Räume, eigener Modellzugang, GitHub. Keine E-Mail-Adressen und keine Schlüssel.",
			en: "Everyone who signed in here at least once, newest first: when first, the newest session, rooms, own model access, GitHub. No e-mail addresses and no keys.",
		},
		article: "help.topic.operations", anchor: "people",
	},
	limits: {
		text: {
			de: "Grenzen für alle, innerhalb der Obergrenzen des Betriebs daneben. Leer heißt: die des Betriebs gilt.",
			en: "Limits for everyone, within the operator's ceilings beside them. Empty means the operator's applies.",
		},
		article: "help.topic.budgets_and_limits", anchor: "limits",
	},
	roomdefaults: {
		text: {
			de: "Was ein Lauf in diesem Raum nimmt, wenn niemand anderes wählt. Das Budget ist zugleich das Höchste für ein Mitglied.",
			en: "What a run in this room takes when nobody chooses otherwise. The budget is also the most a member may ask for.",
		},
		article: "help.topic.budgets_and_limits", anchor: "room",
	},
	roomlink: {
		text: {
			de: "Freiwillig: Verbindet den Raum über seinen eigenen Agenten mit Ordnern in spaces-files. Was er sieht, entscheiden die Besitzer der Ordner.",
			en: "Optional: links the room to folders in spaces-files through its own agent. What it sees is decided by the folders' owners.",
		},
		article: "help.topic.material", anchor: "link",
	},
	consent: {
		text: {
			de: "Öffnet die Einwilligungsseite von spaces-files: Wer die Ordner besitzt, gibt sie dem Agenten dort mit dem eigenen Konto frei. Eine Verwaltung braucht es dafür nicht.",
			en: "Opens spaces-files' consent page: whoever owns the folders shares them with the agent there, with their own account. No administrator is needed for that.",
		},
		article: "help.topic.forum_and_files", anchor: "steps",
	},
	openfiles: {
		text: {
			de: "Öffnet FILES (spaces-files). Dort brauchst du ein eigenes Konto, das die Verwaltung von FILES anlegt. Sie legt auch Workspaces an; Ordner legt an, wer dort bearbeiten darf.",
			en: "Opens FILES (spaces-files). You need an account of your own there, which the administrators of FILES create. They create workspaces too; whoever may edit somewhere creates folders there.",
		},
		article: "help.topic.forum_and_files", anchor: "who",
	},
	folders: {
		text: {
			de: "Ein Workspace aus FILES und ein Pfad darin, ohne den Namen des Workspace. Der Agent braucht immer auch ein Recht auf den ganzen Workspace.",
			en: "A workspace from FILES and a path in it, without the workspace's name. The agent always needs a right to the whole workspace too.",
		},
		article: "help.topic.forum_and_files", anchor: "rights",
	},
	linkcheck: {
		text: {
			de: "Fragt spaces-files, was der Agent sieht. Ein Ordner, den er nicht sieht oder der ihm gehört, wird abgelehnt.",
			en: "Asks spaces-files what the agent sees. A folder it does not see, or one it owns, is refused.",
		},
		article: "help.topic.forum_and_files", anchor: "problems",
	},
	fromworkspace: {
		text: {
			de: "Nimmt jetzt eine Kopie der verbundenen Ordner für diese Aufgabe. Auszüge gehen an die Modellanbieter.",
			en: "Takes a copy of the linked folders for this task now. Excerpts go to the model providers.",
		},
		article: "help.topic.material", anchor: "task",
	},
	workspacefiles: {
		text: {
			de: "Die Kopie dieser Aufgabe. Texte lesen die Modelle; andere Dateien kennen sie nur mit Art und Größe. Ein Bild sehen sie erst, wenn du es mit „Den Modellen zeigen“ zu den Bildern für die Modelle gibst.",
			en: "This task's copy. The models read the texts; other files they know only by kind and size. They see a picture only once you hand it to the pictures for the models with “Show it to the models”.",
		},
		article: "help.topic.material", anchor: "files",
	},
	pictures: {
		text: {
			de: "Fotos oder Skizzen für die Modelle. Die Seite verkleinert sie und entfernt Ort und Kameradaten, bevor sie gesendet werden.",
			en: "Photos or sketches for the models. The page reduces them and removes the place and camera data before they are sent.",
		},
		article: "help.topic.pictures", anchor: "add",
	},
	picturemode: {
		text: {
			de: "Alle Bilder bei jedem Aufruf (bis 24), oder nur die, die ein Modell anfordert (bis 200): Es bekommt dann ein Verzeichnis und fordert an, was es ansehen will. Ohne Wahl entscheidet die Anzahl beim Start des Laufs.",
			en: "All pictures on every call (up to 24), or only those a model asks for (up to 200): it then gets an index and asks for what it wants to look at. Without a choice their number decides when the run starts.",
		},
		article: "help.topic.pictures", anchor: "view",
	},
	picturenote: {
		text: {
			de: "Was das Bild zeigt, in Worten. Alle Modelle bekommen diese Beschreibung; deine Korrektur zählt.",
			en: "What the picture shows, in words. Every model gets this description; your correction counts.",
		},
		article: "help.topic.pictures", anchor: "describe",
	},
	upload: {
		text: {
			de: "Legt Dateien in material/ des Projektordners in spaces-files ab, als Agent des Raums. Bis 16 MB je Datei; nichts wird überschrieben.",
			en: "Puts files into material/ of the project folder in spaces-files, as the room's agent. Up to 16 MB a file; nothing is overwritten.",
		},
		article: "help.topic.pictures", anchor: "upload",
	},
	save: {
		text: {
			de: "Schreibt das Dokument dieser Aufgabe als Markdown in den Projektordner, mit dem erzeugten Anhang. Eine geänderte Datei wird nie überschrieben.",
			en: "Writes this task's document as Markdown into the project folder, with the generated appendix. A changed file is never overwritten.",
		},
		article: "help.topic.documents", anchor: "save",
	},
	saveall: {
		text: {
			de: "Speichert jedes Dokument des Raums in seine eigene Datei und das Quellenregister als sources.md. Was nicht gespeichert werden konnte, steht danach in der Liste.",
			en: "Saves every document of the room into a file of its own, and the register of sources as sources.md. What could not be saved is listed afterwards.",
		},
		article: "help.topic.documents", anchor: "save",
	},
	savename: {
		text: {
			de: "Der Name der Datei im Projektordner; .md wird ergänzt. Leer: der Name vom letzten Speichern.",
			en: "The file's name in the project folder; .md is added. Empty: the name of the last save.",
		},
		article: "help.topic.documents", anchor: "save",
	},
	saveonaccept: {
		text: {
			de: "Wird eine Fassung angenommen, von der Mehrheit oder von dir, speichert FORUM sie gleich in den Projektordner. Aus, bis du es einschaltest.",
			en: "When a version is accepted, by the majority or by you, FORUM saves it to the project folder right away. Off until you switch it on.",
		},
		article: "help.topic.documents", anchor: "save",
	},
	taskkind: {
		text: {
			de: "Plan: ein Umsetzungsplan in nummerierten Phasen, gemessen an sieben festen Kriterien (Schritte mit Ort und Reihenfolge, Abhängigkeiten, jede Phase lauffähig und prüfbar, Risiken und Rückweg, offene Entscheidungen, Aufwand). Dokument: jeder andere Text, etwa Anforderungen, Architektur oder ein Vergleich, ohne Phasen, gemessen an drei Kriterien (beantwortet den Auftrag, nennt Quellen, listet offene Entscheidungen) und an deinen eigenen.",
			en: "Plan: an implementation plan in numbered phases, held against seven fixed criteria (steps with place and order, dependencies, every phase runnable and checkable, risks and the way back, open decisions, effort). Document: any other text, such as requirements, an architecture or a comparison, without phases, held against three criteria (answers the brief, names its sources, lists open decisions) and your own.",
		},
		article: "help.topic.documents", anchor: "kinds",
	},
	githubpush: {
		text: {
			de: "Schreibt das Dokument (und bei einer angenommenen Fassung die Skripte, die es zitiert) als einen Commit auf einen Branch forum/… deines Repositories, mit deiner GitHub-Verbindung. Erst die Vorschau, dann der Commit; nie auf den Hauptbranch, nie mit Force, nie unter .github/.",
			en: "Writes the document (and for an accepted version the scripts it cites) as one commit onto a branch forum/… of your repository, with your GitHub connection. The preview first, then the commit; never the main branch, never forced, never under .github/.",
		},
		article: "help.topic.github", anchor: "push",
	},
	docname: {
		text: {
			de: "Der Name des Dokuments im Raum und seiner Datei: aus anforderungen wird anforderungen.md. Buchstaben, Ziffern, Leerzeichen, - und _, höchstens 60 Zeichen, am Anfang ein Buchstabe oder eine Ziffer. Bei einem Dokument Pflicht, bei einem Plan freiwillig (sonst plan.md). Jeder Name nur einmal im Raum.",
			en: "The name of the document in the room and of its file: requirements becomes requirements.md. Letters, digits, blanks, - and _, at most 60 characters, starting with a letter or digit. Required for a document, optional for a plan (else plan.md). Each name only once in a room.",
		},
		article: "help.topic.documents", anchor: "name",
	},
	roomdocs: {
		text: {
			de: "Die Modelle lesen diese Dokumente des Raums so, wie sie jetzt sind: die angenommene Fassung, sonst den neuesten Entwurf. Spätere Fassungen ändern die Kopie nicht.",
			en: "The models read these documents of the room as they are now: the accepted version, else the newest draft. Later versions do not change the copy.",
		},
		article: "help.topic.documents", anchor: "room",
	},
	scripts: {
		text: {
			de: "Kleine Programme, mit denen der Tisch etwas nachrechnet. Sie laufen abgeschottet und ohne Netz; von FORUM dürfen sie nur die Dateien dieser Aufgabe lesen.",
			en: "Small programs the table checks something with. They run sealed off and without a network; of FORUM they may read only this task's files.",
		},
		article: "help.topic.scripts", anchor: "overview",
	},
	runscript: {
		text: {
			de: "Führt das Programm in der Sandbox aus. await read(\"docs:datei.csv\") gibt den Text einer Datei der Aufgabe. In JavaScript gibt return das Ergebnis zurück, in Python ist es der letzte Ausdruck.",
			en: "Runs the program in the sandbox. await read(\"docs:file.csv\") gives the text of a file of the task. In JavaScript return gives the result, in Python it is the last expression.",
		},
		article: "help.topic.scripts", anchor: "own",
	},
	scriptlanguage: {
		text: {
			de: "JavaScript oder Python. Python bringt seine Standardbibliothek mit, startet aber langsamer. Wer es benutzen darf, legt der Betreiber fest.",
			en: "JavaScript or Python. Python brings its standard library but starts more slowly. The operator decides who may use it.",
		},
		article: "help.topic.scripts", anchor: "python",
	},
	research: {
		text: {
			de: "Schaltet die Websuche der Modelle für das ganze Forum ein. Zusätzlich muss der Raum sie erlauben. Die Suchwörter gehen an DuckDuckGo; keine Seite wird geöffnet.",
			en: "Switches the models' web search on for the whole forum. The room must allow it as well. The search words go to DuckDuckGo; no page is opened.",
		},
		article: "help.topic.research", anchor: "switch",
	},
	researchroom: {
		text: {
			de: "Erlaubt den Modellen dieses Raums, im Web nach Quellen zu suchen, wenn ein Administrator die Recherche eingeschaltet hat. Gefundene Quellen kommen als Vorschlag ins Register.",
			en: "Lets the models of this room search the web for sources, if an administrator switched research on. Sources they find come into the register as proposed.",
		},
		article: "help.topic.research", anchor: "switch",
	},
	loadback: {
		text: {
			de: "Liest die gespeicherte Datei aus dem Projektordner. Ist sie neuer als das letzte Speichern, wird ihr Text eine neue Fassung: Abschnitte nach ihren Überschriften, ohne Anhang, mit dir als Autor. Ein Lauf macht danach mit diesem Text weiter.",
			en: "Reads the saved file from the project folder. If it is newer than the last save, its text becomes a new version: sections by their headings, without the appendix, with you as author. A run then goes on from that text.",
		},
		article: "help.topic.documents", anchor: "load",
	},
	register: {
		text: {
			de: "Jede Quelle, die eine Aufgabe liest, kommt als Vorschlag ins Register. Daneben steht, welche Abschnitte sie zitieren. Ein Mitglied nimmt eine Quelle an oder lehnt sie mit Grund ab. Mit „Alle speichern“ wird das Register als sources.md gespeichert.",
			en: "Every source a task reads comes into the register as proposed, with the sections that cite it. A member accepts it, or declines it with the reason. Save all writes the register as sources.md.",
		},
		article: "help.topic.documents", anchor: "register",
	},
	refadd: {
		text: {
			de: "Eine Quelle von Hand: ihre Adresse (https://…), ein Titel und wofür sie da ist. Dieselbe Adresse zweimal bleibt ein Eintrag.",
			en: "A source by hand: its address (https://…), a title and what it is for. The same address twice stays one entry.",
		},
		article: "help.topic.documents", anchor: "register",
	},
	refdecide: {
		text: {
			de: "Angenommen heißt: Diese Quelle darf eine Aussage tragen. Ein Ablehnen braucht den Grund, etwa veraltet, Lizenz unklar oder sagt etwas anderes. Die Lizenz trägst du ein, soweit du sie gefunden hast.",
			en: "Accepted means this source may carry a claim. Declining needs the reason: out of date, licence unclear, says something else. Enter the licence as far as you found it.",
		},
		article: "help.topic.documents", anchor: "register",
	},
	writesection: {
		text: {
			de: "Du schreibst den Abschnitt selbst. Er wird eine neue Fassung mit dir als Autor; ein Modell, das ihn danach überarbeitet, bekommt deinen Text.",
			en: "You write the section yourself. It becomes a new version with you as its author; a model that revises it later gets your text.",
		},
		article: "help.topic.documents", anchor: "people",
	},
	conflict: {
		text: {
			de: "Die Datei im Workspace wurde seit dem letzten Speichern geändert. Beide Texte stehen hier; nichts wurde überschrieben.",
			en: "The file in the workspace was changed since the last save. Both texts are here; nothing was overwritten.",
		},
		article: "help.topic.documents", anchor: "conflict",
	},
	filenote: {
		text: {
			de: "Die Modelle lesen diese Datei nicht. Sie bekommen ihren Namen, ihre Art und Größe und diese Notiz.",
			en: "The models do not read this file. They get its name, kind and size, and this note.",
		},
		article: "help.topic.pictures", anchor: "other",
	},
};
