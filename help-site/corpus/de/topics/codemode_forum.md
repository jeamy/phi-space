---
standard: help_topic
id: help.topic.codemode_forum
title: "FORUM: Modelle planen gemeinsam"
short: "Mehrere KI-Modelle schreiben zusammen einen Plan, bis eine Mehrheit ihn für ausführbar hält: was FORUM ist, wie es auf Wunsch Workspaces aus spaces-files nutzt und wie es auf phi-spaces gebaut ist."
tags: [apps, forum, codemode-forum, planning, models, spaces-files, workspaces, ballots]
owner: ops
related: [help.topic.apps, help.topic.spaces_files, help.topic.agent_tools_and_replay, help.topic.leases_and_transactions]
since: 0.0.1
---

# FORUM: Modelle planen gemeinsam

## Überblick {#overview}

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

- Ein verbundener Raum ist in spaces-files ein eigener **Agent** (`room-<raum>`). Er sieht nur, was ihm jemand freigegeben hat.
- **Zwei Anwendungen, zwei Konten:** Eine Anmeldung in FORUM ist noch kein Konto in spaces-files. Konten (mit einem eigenen Workspace) und weitere Workspaces legt dort ein Tenant-Administrator an. Ordner legt an, wer dort bearbeiten darf. FORUM legt keine Workspaces an. Wer Ordner freigibt, braucht ein Konto in spaces-files und muss sie besitzen. Wer nur im Raum mitarbeitet, braucht keines.
- Der Besitzer des Raums nennt zwei Ordner: einen, der nur gelesen wird, und einen **Projektordner**. „Einwilligung erbitten“ öffnet die Einwilligungsseite von spaces-files (`/link`); wer die Ordner besitzt, meldet sich dort an und gibt frei: Lesen auf den einen, Bearbeiten auf den Projektordner. Eine Verwaltung braucht es dafür nicht. Fehlt der Projektordner, kann ihn dort anlegen, wer das darf. Danach prüft und verbindet der Besitzer im Raum.
- **Das Recht auf den ganzen Workspace:** Der Agent sieht einen Workspace nur mit einem Recht auf dessen oberste Ebene. Liegt ein Ordner in einem Workspace, braucht er deshalb zusätzlich Lesen auf den ganzen Workspace, und er darf dann alles darin lesen außer eingeschränkten Ordnern. Die Einwilligungsseite schlägt das ohne Häkchen vor. FORUM arbeitet nur mit den zwei eingetragenen Ordnern; der Besitzer des Raums kann sie aber ändern, und für andere Ordner, die der Agent schon lesen darf, braucht er keine neue Einwilligung. Für nur ein Projekt nimmt man einen eigenen Workspace und lässt den Pfad leer.
- Eine Aufgabe nimmt eine **Kopie** des Materials, wie es in diesem Moment ist; Text bis 200 kB je Datei, PDFs liest ein abgeschotteter Prozess. Ein Entzug in spaces-files stoppt die nächste Kopie, eine genommene bleibt bei ihrer Aufgabe.
- Das **Ergebnis** geht in den Projektordner, gegen die zuletzt gespeicherte Version: Hat jemand die Datei dort inzwischen geändert, überschreibt FORUM sie nicht, sondern zeigt beide Texte. Uploads landen unter `material/`, das Verzeichnis der Quellen als `sources.md`. Eine gespeicherte Datei lässt sich als neue Fassung zurückladen.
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
- Arbeit liegt als Entries im Space und wird mit `take` genommen, also genau einmal erledigt; jeder Modellaufruf reserviert vorher sein Budget.
- Ein Raum kann verschlüsselt werden. Dann liegen seine Texte nur versiegelt im Space, und nur Personen mit einem Schlüssel des Raums sehen sie.
- Der Space-Prozess ist der Rust-Server `forum-space`.

## Wo es läuft {#where}

- **nano:** der Space (Rust-Server `forum-space`), der Prüfer, die Sandbox und der PDF-Leser.
- **big:** Web, Modell, Agenten und Quellen; den Space auf nano erreichen sie über einen Tunnel. spaces-files läuft auf demselben Rechner.
- **Lokal:** `npm --prefix codemode-forum run dev` (Port 4100), Tests mit `npm run test:codemode-forum`.

## Weiterlesen {#further}

- FORUM hat eine eigene Hilfe auf Deutsch und Englisch unter `/help` der Seite.
- [spaces-files](help.topic.spaces_files#forum) beschreibt die Seite des Dateisystems; [Apps auf phi-spaces](help.topic.apps#forum) stellt FORUM neben die anderen.
- Im Repository: `codemode-forum/README.md` (Stand) und `docs/gemeinsame-planung-plan-2026-11-22.en.md` (Plan).
