# Plane eine Website nach den Anforderungen im hochgeladenen Dokument (website-requirements.md). Der Plan sagt, was womit 

## Ziel, Umfang und Annahmen

### Ziel und Umfang

Die Tischlerei Lindenhof mit zwölf Beschäftigten und einer Werkstatt in Oberösterreich ersetzt ihre zehn Jahre alte Website. Der Plan umfasst:

- eine statische Website für Privatkunden, Architekten und Bauträger sowie Bewerbende: Startseite, vier Werkarten, Galerie, Werkstatt und Team, Lehrstellen, Kontakt, Impressum und Datenschutz;
- Deutsch und Englisch, wobei fehlende englische Übersetzungen zunächst durch Deutsch mit Hinweis ersetzt werden;
- Browserredaktion für zwei Beschäftigte mit Vorschau und 90 Tagen Versionsverlauf sowie Weiterleitungen der 60 alten Adressen, Sitemap und Strukturdaten.

Ziel ist der Livegang in zehn Wochen mit 15 statt 40 Projekten. Die Einschränkungen und Nachlieferung stehen unter [Entscheidungen bei Widersprüchen und Engpässen](#entscheidungen-bei-widersprüchen-und-engpässen). Die Zusage zu Kosten und Termin hängt vom Ergebnis von Phase 1 ab.

### Bewusst nicht enthalten

Nach R24 gibt es keinen Shop, keine Preise, keinen Kundenlogin, Newsletter oder Chat. Auch Preisrechner, Kommentare, Blog, Terminbuchung, eine eigene App und weitere Sprachen sind nicht vorgesehen. Die rechtliche Prüfung ist eine externe Drittleistung, nicht Aufgabe der Agentur.

### Annahmen

Die Rückfragen blieben unbeantwortet. Die folgenden Annahmen müssen durch die Inhaber bestätigt werden; Empfehlungen und Entscheidungstermine stehen unter [Offene Entscheidungen und Empfehlungen](#offene-entscheidungen-und-empfehlungen).

1. **A1 – Deutsche Inhalte und Fotos:** Die Tischlerei liefert deutsche Textentwürfe; die Agentur lektoriert sie einmal. Ein von der Tischlerei beauftragter Fotograf erstellt die Fotos der 15 Startprojekte in Woche 2 bis 4; die Tischlerei stellt Werkstücke und Rechte bereit. Alle freigegebenen Startinhalte liegen bis Ende Woche 6 vor. Bei Verzug gilt die Entscheidungsregel unter [Entscheidungen bei Widersprüchen und Engpässen](#entscheidungen-bei-widersprüchen-und-engpässen).
2. **A2 – Englisch:** Ein externer Übersetzer arbeitet nach deutscher Freigabe. Fehlende Übersetzungen verhindern den deutschen Start nicht; Termine und Ersatzregel stehen unter [Entscheidungen bei Widersprüchen und Engpässen](#entscheidungen-bei-widersprüchen-und-engpässen).
3. **A3 – Rechtsprüfung und Drittleistungen:** Die Agentur entwirft die Rechtstexte; Rechtsberatung oder Wirtschaftskammer prüft sie vor dem Livegang. Die Prüfung ist eine von der Tischlerei beauftragte Drittleistung und **vorsorglich im Gesamtbaubudget von 18.000 € enthalten**. Umfang, Honorar und genaue Budgetabgrenzung müssen bestätigt werden. Gleiches gilt für die angesetzten externen Foto- und Übersetzungsleistungen; die Schätzungen stehen unter [Kosten und Aufwand](#kosten-und-aufwand).
4. **A4 – Anbieter und Betrieb:** Ein geeigneter EU-basierter Dienstverbund für Hosting, Browser-CMS, Formulare und die weiteren notwendigen Betriebsleistungen lässt sich innerhalb von 60 € monatlich finden. Das ist nicht belegt. Eine Kombination wird erst nach dem Prototyp und der Anbieterprüfung in Phase 1 gewählt; GitHub Pages mit Netlify CMS wird ohne Nachweis der EU-Verarbeitung und erforderlichen Verträge nicht übernommen.
5. **A5 – Betriebsangaben:** Die Tischlerei liefert und prüft Adresse, Telefon, E-Mail, Öffnungszeiten und die für ihre Rechtsform erforderlichen Firmenbuch-, UID- und weiteren Rechtsangaben. Ohne bestätigte Angaben werden sie nicht als Tatsachen veröffentlicht.
6. **A6 – Freigaben:** Die zwei Inhaber entscheiden innerhalb von drei Arbeitstagen über vorgelegte Freigaben. Bleibt eine Entscheidung aus, wird der Terminplan gemeinsam angepasst; Schweigen gilt nicht als Freigabe.
7. **A7 – Domain und Altbestand:** Die bestehende Domain bleibt bei der Tischlerei, DNS-Zugang ist verfügbar und die alte Website bleibt bis zur Umschaltung online. Die Liste der 60 alten Adressen muss erst ermittelt und geprüft werden.

### Zeit- und Kostenanteile

Als unbestätigte Schätzung plant die Tischlerei durchschnittlich drei Stunden pro Woche für Texte und Rückmeldungen sowie zwei Tage für Fototermine ein. Honorare und Leistungsumfang für Fotografie, Übersetzung und Rechtsprüfung sind noch nicht angeboten; Anbieterpreise und die Vollständigkeit der Altadressenliste sind ebenfalls offen.

## Entscheidungen bei Widersprüchen und Engpässen

Die folgenden Entscheidungen begrenzen den Umfang, ohne ungesicherte Zusagen zu verdecken. Ablauf und Prüfungen stehen in [Phasen und Schritte](#phasen-und-schritte); Kosten und Anbieterwahl müssen nach dem Prototyp bestätigt werden.

| Nr. | Engpass | Entscheidung |
|---|---|---|
| E1 | 40 Projekte zum Start gegen Zeit und verfügbare Inhalte | Start mit 15; 25 weitere bis Ende Woche 32 |
| E2 | Übersetzung gegen Starttermin | Deutsch zuerst, fehlendes Englisch mit Hinweis durch Deutsch ersetzen |
| E3 | Galeriefilter gegen Ladezeit und Prüfaufwand | Vorgebaute Filterseiten ohne JavaScript; keine Kombination der Filter |
| E4 | Gesamtumfang gegen zehn Wochen | Kernseiten zuerst; gesetzliche und sicherheitsrelevante Teile nicht streichen |
| E5 | Funktionsumfang gegen 60 € monatlich | EU-Dienste und tatsächliche Gesamtkosten im Prototyp nachweisen; sonst keine Budgetzusage |

### E1: 15 statt 40 Projekte zum Start

R23 erlaubt den Start mit 15 Projekten; R5 ist damit zunächst nur teilweise erfüllt. Die Tischlerei wählt Projekte aus, die möglichst alle vier Werkarten und mindestens drei Holzarten abdecken. Für die übrigen 25 plant die Redaktion **fünf Projekte je vier Wochen**, beginnend in Woche 13: jeweils fünf bis Ende Woche 16, 20, 24, 28 und 32. Voraussetzung sind rechtzeitig gelieferte Texte, Fotos und Rechte; der Nachtrag ist Redaktionsarbeit nach dem Bauauftrag. Die Galerie behauptet nicht, bereits 40 Projekte zu enthalten.

### E2: Deutsch zuerst, Englisch nachgereicht

Englische Texte folgen nach deutscher Freigabe. Fehlt eine Übersetzung, zeigt die englische Adresse Deutsch mit englischem Hinweis; auch die Formularbeschriftung bleibt dann deutsch. Vorrang haben Startseite, Kontakt, Werkarten, Lehrstellen und Werkstatt; Ziel für diese Kernseiten ist Woche 12, für Projekte danach. Damit bleibt die Sprachwahl funktionsfähig, ohne den Start von allen Übersetzungen abhängig zu machen.

### E3: Filter ohne JavaScript

Werkart und Holzart erhalten getrennte, vorgebaute Filterseiten mit normalen Links. Eine **gleichzeitige Kombination** beider Kriterien wird nicht angeboten; soweit R5 diese verlangt, bleibt sie unerfüllt. Das spart Seitenvarianten und Prüfaufwand. Ob die Lösung die Ladezeitgrenzen tatsächlich einhält, entscheidet die Messung, nicht allein die Anzahl der Vorschaubilder.

### E4: Reihenfolge bei Zeitdruck

Zuerst werden Prototyp und Kernseiten gebaut, danach Galerie und Werkstatt, Altadressen und Englisch sowie schließlich Abnahme und Umschaltung. Bei Verzug werden zuerst englische Projektübersetzungen zurückgestellt. Auch ein Verzicht auf den Holzfilter wäre nur als ausdrücklich zu dokumentierende zusätzliche Abweichung von R5 möglich. Die Werkstattkarte bleibt ein eigenes Bild mit Link statt einer Fremdeinbettung. Bewerbungs- und Kontaktformular, Barrierefreiheitsziel, EU-Hosting sowie Impressum und Datenschutz werden nicht zugunsten des Termins gestrichen.

### E5: Budget erst nach Nachweis zusagen

CMS, Hosting, Formulare, Sicherungen, Statistik und erforderliche Fremdhilfe müssen **zusammen** innerhalb der Betriebsgrenze liegen; ein passendes Paket ist noch nicht belegt. Phase 1 prüft Anbieter, Preise und den vertikalen Prototyp vor einer verbindlichen Zusage zu Budget und Termin. Eine gemeinsame geschützte Vorschau statt eigener Vorschauumgebungen je Entwurf ist zulässig, sofern jeder Entwurf vor Veröffentlichung geprüft werden kann. Versionierung, Löschung, Zugriffsschutz und Wiederherstellung entfallen dadurch nicht. Wird die Grenze nicht nachgewiesen, entscheiden die Inhaber über eine ausdrücklich benannte Anforderungs- oder Budgetänderung; andernfalls wird nicht beauftragt.

### Entscheidungsregel bei Inhaltsverzug

Verspäten sich Inhalte aus A1 um mehr als eine Woche, entscheiden die Inhaber binnen drei Arbeitstagen: **Empfohlen ist die Verschiebung bis 15 veröffentlichungsfähige Projekte vorliegen**, wenn R23 eingehalten werden soll. Ein Start mit mindestens zehn Projekten kann den Termin retten, wäre aber eine ausdrückliche Abweichung sowohl von R5 als auch von der in R23 erlaubten Startmenge und braucht die Zustimmung der Inhaber. Verzögert sich dadurch der Livegang über Woche 10, ist auch der Termin aus R23 verfehlt.

## Architektur und Werkzeuge

Die öffentliche Website wird mit Eleventy statisch gebaut; Redaktion, Build und Formulare laufen bei gehosteten Diensten mit EU-Verarbeitung. Es wird kein eigener Server betrieben. Seiten und Datenfelder stehen in [Seitenstruktur, Sprachen und Inhaltsmodell](#seitenstruktur-sprachen-und-inhaltsmodell), Messgrenzen in [Qualität: Ladezeit und Barrierefreiheit](#qualität-ladezeit-und-barrierefreiheit).

### Anbieterwahl: Verfahren statt Vorabfestlegung

Der Einwand, die Anbieter seien nicht festgelegt, ist teilweise richtig. Der Plan nennt deshalb Anforderungen, Kandidatenklassen und ein Auswahlverfahren, legt den Namen aber erst nach dem Prototyp fest. Ein Name ohne Beleg für EU-Verarbeitung, Auftragsverarbeitung und Preis wäre eine ungesicherte Zusage (A4, E5). GitHub Pages mit Netlify CMS bleibt ausgeschlossen, solange diese Belege fehlen.

Ablauf in Phase 1, Schritt 1.2, Ergebnis in `docs/anbieterwahl.md` (new):

1. **Muss-Kriterien** (jedes kann einen Kandidaten ausscheiden lassen): Verarbeitung und Unterauftragnehmer in der EU belegt (J3); AV-Vertrag verfügbar; Kündigung mit Datenherausgabe; Git-Historie mindestens 90 Tage (R12); Webhook-Bau unter 5 Minuten (R11); HEIC-Upload bis 12 MB (R10); Formularendpunkt mit Dateien bis 16 MB und getrenntem, nur für die Inhaber lesbarem Bereich (R18); 301-Weiterleitungen aus `static/_redirects`.
2. **Kandidaten:** mindestens zwei Kombinationen je Klasse (Hosting mit Build und Funktionen, Git-CMS, Formularspeicher mit Mailversand). Genannt werden sie erst in `docs/anbieterwahl.md` mit Preisseite und Datum der Abfrage.
3. **Kosten:** Die Summe aller Dienste muss unter 60 € im Monat liegen (R21); nicht belegte Preise gelten als Schätzung.
4. **Entscheidung:** Die Agentur empfiehlt, die Inhaber entscheiden am Ende von Phase 1 (O1 bis O3 in [Offene Entscheidungen und Empfehlungen](#offene-entscheidungen-und-empfehlungen)). Besteht keine Kombination alle Muss-Kriterien, gibt es keine Budget- und Terminzusage.

### Bausteine und Übergänge

| Baustein | Wahl und Aufgabe |
|---|---|
| Generator | Eleventy 3 mit Node.js und Nunjucks; erzeugt statisches HTML und Filterseiten ohne Client-JavaScript. |
| Inhalte | Markdown mit YAML-Kopf und JSON in `content/` (new), Originalbilder in `content/bilder/` (new); Eigentum und Export liegen bei der Tischlerei. |
| Redaktion | Gehostetes Git-CMS mit Browseroberfläche, Upload, Vorschau; Konfiguration in `static/admin/config.yml` (new). |
| Bau und Hosting | EU-Builddienst und statisches EU-Hosting mit CDN, geschützter Vorschau und Webhook. Nur ein erfolgreicher Bau ersetzt den öffentlichen Stand. |
| Bilder | `@11ty/eleventy-img` mit sharp in `package.json` (new). |
| Formulare | EU-Serverless-Endpunkte, EU-Speicher, EU-Mailversand; Zugriff und Löschfristen nach [Recht und Daten](#recht-und-daten). |
| Statistik | Serverseitige, aggregierte Zählung ohne Cookies und ohne Personenbezug, kein Statistikskript; Dienst vor Auswahl zu belegen. |

### Bau und Auslieferung

- `eleventy.config.js` (new) bindet Vorlagen, Sammlungen und Bildverarbeitung ein; Ausgabe in `_site/` (new). Gerüst: `src/_includes/basis.njk` (new), `src/_includes/kopf.njk` (new), `src/_includes/fuss.njk` (new), `src/_includes/bild.njk` (new); Gestaltung in `src/css/main.css` (new) mit Systemschriften.
- Nach „Veröffentlichen“ schreibt das CMS nach Git und löst den Bau per Webhook aus. Die geschützte Vorschau zeigt auch unveröffentlichte Entwürfe samt Bildern. Der Bau speichert unveränderte Bildvarianten zwischen; der Prototyp misst die Zeit bis zum öffentlichen Abruf.
- Das CDN komprimiert; Bilder mit Hash im Namen ein Jahr im Cache, HTML wird bei jedem Abruf geprüft. Sicherheitsheader samt Content Security Policy ohne fremde Ressourcen stehen in der Hosting-Konfiguration.
- `static/_redirects` (new) entsteht aus der Weiterleitungstabelle; das Hosting muss 301 liefern.

### Bildverarbeitung

Die Redaktion lädt JPEG, PNG oder HEIC bis 12 MB im Browser hoch. Der Prototyp muss HEIC eines üblichen Telefons vom Upload bis zur Ausgabe nachweisen; scheitert das ohne Alternative, ist der Kandidat nicht freizugeben. Originale bleiben außerhalb von `_site/`.

`src/_includes/bild.njk` erzeugt ein `<picture>` mit AVIF und WebP in 400, 800, 1200 und 1800 px sowie JPEG als Rückfall, mit `srcset`, `sizes`, Abmessungen und Beschreibung. Das erste sichtbare Bild lädt bevorzugt, die übrigen verzögert. Fehlt die Beschreibung, scheitert der Bau.

### Formulare ohne Client-JavaScript

`/kontakt/` und `/lehrstellen/` bleiben statisch. Die Links „Anfrage beginnen“ und „Bewerbung beginnen“ führen per GET zu `functions/submit.js` (new). Dieser liefert eine vollständige Formularseite mit signiertem Zeitstempel und `Cache-Control: no-store`, mit Navigation, Sprachwahl, Datenschutzlink und Rückweg.

Der POST (`multipart/form-data`) läuft so:

1. Prüfung von Signatur, Alter und Formularart. Gefülltes Honeypot-Feld oder Absendezeit unter vier Sekunden wird abgewiesen; nach zwei Stunden ist das Token abgelaufen.
2. Bei Ablauf oder anderen Fehlern: nicht zwischenspeicherbare Fehlerseite mit Feldbezug, erhaltenen Textwerten und neuem Zeitfeld. Anhänge sind neu zu wählen; ein Hinweis steht am Dateifeld. Bei Systemfehlern keine vorgetäuschte Bestätigung.
3. Kontakt: höchstens drei JPEG-, PNG- oder PDF-Dateien, je 5 MB, zusammen 15 MB; Bewerbung: ein PDF bis 5 MB. Der gesamte Request ist auf 16 MB begrenzt; geprüft werden Anzahl, tatsächliche Größe und Dateisignatur. Die Limits des Dienstes müssen passen.
4. Ein gültiger Eingang wird mit `loeschen_am` im EU-Speicher abgelegt und per E-Mail gemeldet; Bewerbungen getrennt, die Büromail enthält nur Hinweis und geschützten Link (siehe R18 in [Recht und Daten](#recht-und-daten)). Die Bestätigung erscheint erst nach Speicherung und Mailannahme; Wiederholungen dürfen keine Doppeleinträge erzeugen.

Der tägliche Löschlauf entfernt fällige Einträge und Anhänge; `functions/backup.js` (new) exportiert für die Sicherung ([Betrieb, Backup und Ausstieg](#betrieb-backup-und-ausstieg)). Schutz vor Schadsoftware in Anhängen und Verhalten bei ausgefallenem Maildienst sind bei der Anbieterwahl nachzuweisen; sonst geht das Formular nicht live.

### Technische Prüftore

Reihenfolge in [Phasen und Schritte](#phasen-und-schritte). Jedes Tor kann fehlschlagen; der letzte lauffähige Stand bleibt erhalten.

- **Phase 1:** Telefonfoto wird hochgeladen und in allen Varianten ausgeliefert (HEIC, Vorschau, Veröffentlichung); drei Veröffentlichungen je unter fünf Minuten sichtbar. Formular-GET liefert frisches Feld und `no-store`; POST-Tests für frühes und abgelaufenes Token, Dateigrenzen, manipulierten Dateityp, Zugriffsschutz, Löschung samt Anhang, Wiederherstellung. Fehlt ein Nachweis oder liegt die Kombination über 60 €, gibt es keine Zusage.
- **Phase 2:** Kernseiten und Formularseiten über die Vorschau abgerufen; Fehlschlag bei Client-JavaScript (außer `application/ld+json`), fehlender Beschriftung, verlorenen Textwerten oder nicht zugestellter Testmeldung.
- **Phase 3:** Bau mit den Startprojekten prüft Bildvarianten und Filterseiten; die Messung scheitert an den Grenzen aus [Qualität: Ladezeit und Barrierefreiheit](#qualität-ladezeit-und-barrierefreiheit).
- **Phase 4:** Alle Weiterleitungen auf der Vorschau als HTTP-Antworten; fehlende 301 oder totes Ziel lässt die Prüfung scheitern. Ersatzseiten auf Hinweis und Sprachkennzeichnung.
- **Phase 5:** Formularzustellung, Zugriffsschutz, Wiederherstellung und öffentlicher Abruf erneut geprüft; ein Fehlschlag sperrt die Freigabe oder löst nach der Umschaltung den Rückweg aus.

## Seitenstruktur, Sprachen und Inhaltsmodell

Dieser Abschnitt legt fest, was die Besucher sehen: Seitenbaum, Adressen, Sprachen, Inhaltstypen, Filterseiten, Suchmaschinendaten und Weiterleitungen. Die Technik steht in [Architektur und Werkzeuge](#architektur-und-werkzeuge), die Entscheidungen E2 und E3 in [Entscheidungen bei Widersprüchen und Engpässen](#entscheidungen-bei-widersprüchen-und-engpässen).

### Seitenbaum und URL-Schema

Deutsch liegt ohne Präfix im Wurzelverzeichnis, Englisch unter `/en/`. Adressen sind kleingeschrieben, ohne Umlaute, mit abschließendem Schrägstrich. Die Slugs steht im Kopf der Datei (`slug`) und ändert sich nach Veröffentlichung nicht.

| Seite | Deutsch | Englisch | Quelle |
|---|---|---|---|
| Startseite | `/` | `/en/` | `content/seiten/de/start.md` (new) |
| Werkart | `/kueche/`, `/wohnen/`, `/buero/`, `/restaurierung/` | `/en/kitchens/`, `/en/living/`, `/en/office/`, `/en/restoration/` | `content/werkarten/` (new) |
| Galerie | `/galerie/` | `/en/gallery/` | Sammlung aus `content/projekte/` |
| Projekt | `/galerie/{slug}/` | `/en/gallery/{slug}/` | `content/projekte/` |
| Filter Werkart | `/galerie/werkart/{werkart}/` | `/en/gallery/kind/{werkart}/` | gebaut |
| Filter Holz | `/galerie/holz/{holz}/` | `/en/gallery/wood/{holz}/` | gebaut |
| Werkstatt und Team | `/werkstatt/` | `/en/workshop/` | `content/seiten/` |
| Lehrstellen | `/lehrstellen/` | `/en/apprenticeships/` | `content/seiten/` |
| Kontakt | `/kontakt/` | `/en/contact/` | `content/seiten/` |
| Bestätigung | `/danke/` | `/en/thanks/` | `content/seiten/` |
| Impressum, Datenschutz | `/impressum/`, `/datenschutz/` | `/en/imprint/`, `/en/privacy/` | `content/seiten/` |
| Fehlerseite | `/404.html` | – | `content/seiten/de/404.md` (new) |

Die Navigation hat fünf Punkte: Arbeiten (Werkarten als Untermenü, als verschachtelte Liste ohne Skript, immer sichtbar im Fuß der Seite und per `<details>` auf Telefonen), Galerie, Werkstatt, Lehrstellen, Kontakt. Impressum und Datenschutz stehen in der Fußzeile jeder Seite.

### Sprachumschaltung mit deutschem Ersatz

- Jede deutsche Seite hat eine englische Gegenseite mit gleichem Schlüssel `id` im Seitenkopf. Der Build verknüpft über `id`; die Sprachwahl führt immer auf die Gegenseite, nie auf die Startseite.
- Ist `en_freigegeben` leer oder falsch, rendert `src/_includes/basis.njk` unter der englischen Adresse den deutschen Text mit `lang="de"` am Inhaltsbereich und einem Hinweis oben: „This page is not yet available in English. Showing the German version.“
- Ersatzseiten tragen `<meta name="robots" content="noindex">` und verweisen per `rel="canonical"` auf die deutsche Seite; sie stehen nicht in der Sitemap.
- Freigegebene Seiten tragen `hreflang` für `de`, `en` und `x-default` (Deutsch).
- Die Sprache wird nur über die Adresse bestimmt, nicht über Cookie oder Browsersprache (R17).

### Inhaltstypen

Alle Felder sind im CMS in `static/admin/config.yml` als Pflicht oder Option gesetzt.

**Projekt** (`content/projekte/*.md`): `titel`, `slug`, `jahr` (Zahl), `werkart` (Auswahl aus Werkart), `holz` (Mehrfachauswahl aus Holzart), `material` (Text), `bilder` (5 bis 12, je mit `datei` und `beschreibung` als Pflicht), `text` (höchstens 200 Wörter), `en_titel`, `en_text`, `en_freigegeben`, `entwurf`. Das erste Bild ist Titelbild.

**Werkart** (`content/werkarten/*.md`, new): `titel`, `slug`, `kurztext`, `text`, `bilder` (3 bis 6), englische Felder wie oben. Die Seite listet automatisch bis zu drei neueste Projekte dieser Werkart.

**Holzart** (`content/holzarten.json`, new): Liste mit `schluessel`, `name_de`, `name_en`. Die Redaktion wählt nur aus dieser Liste, so entstehen keine Schreibvarianten („Eiche“, „eiche “), die Filterseiten verdoppeln würden. Neue Holzarten legt die Redaktion in der Liste an.

**Seite** (`content/seiten/de/*.md`, `content/seiten/en/*.md`): `id`, `titel`, `beschreibung` (für Suchtreffer, 70 bis 160 Zeichen), `inhalt`, `en_freigegeben`. Betriebsdaten stehen nie in Seiten, sondern nur in `content/einstellungen.json`.

### Vorgebaute Filterseiten

Eleventy paginiert die Sammlung `projekte` nach `werkart` und nach jeder Holzart, die mindestens ein veröffentlichtes Projekt hat. Jede Filterseite zeigt höchstens 12 Projekte; ab dem 13. folgt `…/seite/2/` mit „Weiter“ und „Zurück“ als Links. Die Filterleiste auf `/galerie/` hat zwei Linklisten („Werkart“, „Holz“) mit „Alle“ als erstem Eintrag. Filterseiten tragen einen eigenen Titel („Eichenmöbel – Projekte“) und stehen in der Sitemap; Seite 2 und folgende bekommen `noindex, follow`.

### Suchmaschinendaten (R15)

- Titel: `{Seitentitel} – Tischlerei Lindenhof`, höchstens 60 Zeichen; Beschreibung aus dem Feld `beschreibung`. Der Build bricht ab, wenn eines fehlt oder ein Titel doppelt vorkommt.
- Strukturdaten als `application/ld+json` (ein Datenblock, kein Skript im Sinn von Programmcode): auf jeder Seite `Organization`, auf Startseite und Kontakt zusätzlich `LocalBusiness` (Typ `HomeAndConstructionBusiness`) mit Adresse, Telefon und Öffnungszeiten aus `content/einstellungen.json`; auf Projekten `CreativeWork` mit `dateCreated` aus `jahr`. Der Satz „kein `<script>` in `_site/`“ aus der Prüfung von Phase 2 nimmt diesen Typ ausdrücklich aus.
- `sitemap.xml` (new) wird aus der Sammlung erzeugt, mit `xhtml:link` für Sprachen; `robots.txt` (new) verweist darauf und sperrt die Vorschau.
- Open-Graph-Bild: das Titelbild der Seite in 1200 px.

### Weiterleitungen der 60 alten Adressen (R16)

Die Liste der alten Adressen liegt nicht vor (siehe Annahmen in [Ziel, Umfang und Annahmen](#ziel-umfang-und-annahmen)). Ablauf:

1. Woche 1: Die Agentur liest die alte Sitemap und die Zugriffsprotokolle aus und legt `content/weiterleitungen.csv` (new) an mit den Spalten `alt`, `neu`, `status`.
2. Jede alte Adresse bekommt genau ein Ziel mit Status 301; Adressen ohne Gegenstück gehen auf die thematisch nächste Seite, nie pauschal auf die Startseite.
3. Der Build erzeugt daraus `static/_redirects`. Er bricht ab, wenn ein Ziel nicht als gebaute Seite existiert, ein Eintrag doppelt ist oder eine Kette länger als eine Stufe entsteht.

Muster, bis die echte Liste da ist (Beispiele, nicht belegt):

| alt | neu |
|---|---|
| `/index.php` | `/` |
| `/kuechen.html` | `/kueche/` |
| `/moebel.html` | `/wohnen/` |
| `/referenzen.html` | `/galerie/` |
| `/ueber-uns.html` | `/werkstatt/` |
| `/lehrling.html` | `/lehrstellen/` |
| `/kontakt.php` | `/kontakt/` |
| `/impressum.html` | `/impressum/` |

Die Weiterleitungen werden erst in Phase 4 scharf geschaltet; Prüfung dort: ein Skript ruft alle 60 alten Adressen auf und schlägt fehl, wenn eine nicht mit 301 auf eine Seite mit Status 200 führt.

### Prüfungen für diesen Abschnitt

- Phase 2 (Kernseiten): Build-Test auf Pflichtfelder, eindeutige Titel und `id`-Paare; er schlägt fehl, wenn eine deutsche Seite ohne englische Gegenseite gebaut wird.
- Phase 3 (Galerie): Test auf leere Filterseiten und auf Projekte mit weniger als 5 oder mehr als 12 Bildern.
- Phase 4 (Altadressen und Englisch): Weiterleitungsskript wie oben; Ersatzseiten tragen Hinweis und `noindex`, geprüft per Suche im gebauten HTML.

## Qualität: Ladezeit und Barrierefreiheit

### Messbudgets und Messverfahren

Die Agentur prüft öffentliche und geschützte Vorschauseiten mit realistischen Inhalten auf einem Telefonprofil mit langsamem 4G. Lighthouse und WebPageTest messen jeweils im Erstaufruf ohne warmen Cache; bei WebPageTest dient Frankfurt als Standort. Maßgeblich ist der Median aus drei Läufen je Seite und Werkzeug. Die Konfiguration und auswertbaren Schwellen liegen in `lighthouserc.json` (new); WebPageTest-Ergebnisse werden gesondert protokolliert.

| Messgröße | Grenze |
|---|---:|
| LCP | unter 2,5 s |
| Galerie einschließlich beim Erstaufruf geladener Bilder | unter 1,5 MB; Ziel unter 1,2 MB |
| HTML und CSS je Seite ohne Bilder | höchstens 150 kB |
| CLS | unter 0,1 |
| Lighthouse-Barrierefreiheit | mindestens 95 |

Ein Median, der eine Grenze erreicht oder überschreitet, lässt die jeweilige Prüfung scheitern; bei den Höchstwerten von 150 kB und mindestens 95 Punkten sind die Grenzwerte zulässig. Der Lighthouse-Wert ist ein Frühindikator, kein Nachweis für WCAG-Konformität. Maßnahmen zur Bildauslieferung und Skriptfreiheit stehen in [Architektur und Werkzeuge](#architektur-und-werkzeuge).

### Umsetzung von WCAG 2.2 AA

Die Agentur setzt die Kriterien für alle Seitentypen und Formularzustände um. Insbesondere:

- **Semantische HTML-Struktur:** Die Vorlagen in `src/_includes/` verwenden semantische HTML-Elemente wie `<header>`, `<nav>`, `<main>`, `<section>`, `<article>`, `<footer>` und `<aside>`, um die Bedeutung von Inhalten zu vermitteln.
- **Ausreichende Kontraste:** Das CSS in `src/css/main.css` stellt sicher, dass Text und Hintergrund ausreichende Kontraste aufweisen. Dies wird durch die Verwendung von Farbwerten mit ausreichendem Kontrast und durch die Einhaltung von WCAG 2.2 AA-Kriterien sichergestellt.
- **Beschreibungen für Bilder und Multimedia-Inhalte:** Jedes Bild in der Galerie hat einen Alternativtext (`alt`-Attribut) und eine Bildunterschrift (`caption`), die in der Projektvorlage `src/_includes/bild.njk` definiert sind. Multimedia-Inhalte werden mit Beschreibungen und Transkripten versehen.
- **Tastaturnavigation und Fokus-Indikatoren:** Das CSS in `src/css/main.css` stellt sicher, dass alle interaktiven Elemente (Links, Buttons, Formulare) mit der Tastatur bedienbar sind und sichtbare Fokus-Indikatoren haben.
- **Kompatibilität mit Bildschirmlesern:** Die Website wird mit Screenreader-Software wie NVDA oder VoiceOver getestet, um sicherzustellen, dass alle Inhalte barrierefrei zugänglich sind.

### Prüfungen je Phase

Prüfablauf und Ergebnisse dokumentiert die Agentur in `docs/abnahme-barrierefreiheit.md` (new), einschließlich Seite, Zustand, Werkzeug, Befund und Nachprüfung. Automatische Tests erkennen nur einen Teil möglicher Verstöße. Ein bestandener Test belegt deshalb nicht allein die vollständige Konformität.

- **Phase 1 – Prototyp:** Ein Testprojekt mit acht Fotos sowie beide Formularabläufe werden geprüft. Der Prototyp scheitert, wenn die einschlägigen Messbudgets verfehlt werden oder ein Formular nicht vollständig per Tastatur bedienbar ist.
- **Phase 2 – Kernseiten:** `pa11y-ci` als Entwicklungsabhängigkeit und Lighthouse laufen über die Kernseiten und Formularzustände. Zusätzlich werden Navigation und beide Formulare einschließlich Fehlerfall ohne Maus geprüft. Ein automatisch erkannter AA-Verstoß, ein verfehltes Messbudget, eine Tastaturfalle oder ein nicht erreichbares Element lässt die Prüfung scheitern.
- **Phase 3 – Galerie:** Die Agentur misst `/galerie/`, eine Projektseite und die Filterseite mit zwölf Vorschaubildern; sie prüft Filter und Seitennavigation per Tastatur. Eine Budgetüberschreitung oder ein Bedienfehler lässt die Prüfung scheitern.
- **Phase 4 – Sprachen:** `pa11y-ci` prüft englische Seiten und deutsche Ersatzseiten. Zusätzlich prüft die Agentur Sprachkennzeichnung, Hinweis und Bedienbarkeit der Sprachwahl sowie die Messbudgets auf repräsentativen Seiten. Fehlende Kennzeichnung, ein AA-Befund oder eine Budgetüberschreitung lässt die Prüfung scheitern.
- **Phase 5 – Abnahme:** Tastatur- und Screenreadertests mit NVDA und Firefox unter Windows sowie VoiceOver auf dem iPhone umfassen Startseite, Werkart, Galerie und Filter, Projekt, Werkstatt, Kontakt- und Bewerbungsformular einschließlich Fehlerzuständen. Hinzu kommen Prüfung von Kontrast und Zielgrößen sowie ein Test auf einem echten Telefon mit gedrosselter Verbindung und 200 % Zoom. Die Freigabe scheitert bei **jedem bekannten, noch offenen WCAG-2.2-AA-Verstoß**, nicht nur bei aufgabenblockierenden Befunden.

Soll trotz eines offenen AA-Verstoßes veröffentlicht werden, müssen die Inhaber dies ausdrücklich entscheiden; Befund, betroffene Seiten, Auswirkung und Nachbesserung werden als **Abweichung von R14** dokumentiert. Ohne diese Entscheidung gibt es keine Freigabe. Ein externes Barrierefreiheitsgutachten und eine Konformitätserklärung sind nicht eingeplant; eine unabhängige Prüfung wäre eine gesondert zu beziffernde Leistung.

## Recht und Daten

### Geltungsbereich und Rechtsprüfung

Die Agentur entwirft Impressum und Datenschutzerklärung; die Tischlerei liefert und prüft die Betriebsangaben. Die Rechtsberatung oder Wirtschaftskammer prüft die Texte vor dem Livegang. Dieser Plan ist keine Rechtsberatung; Kosten und Annahmen stehen unter [Ziel, Umfang und Annahmen](#ziel-umfang-und-annahmen). Die tatsächlichen Dienste und ihre Verträge sind vor Freigabe mit den Texten abzugleichen.

### Impressum und Datenschutz

Das Impressum berücksichtigt insbesondere § 5 ECG, § 25 MedienG und die einschlägigen Bestimmungen der GewO. Es nennt, soweit auf die tatsächliche Rechtsform anwendbar: Firma und Rechtsform, Anschrift, Telefon und E-Mail, Firmenbuchnummer und -gericht, UID, Kammerzugehörigkeit, Gewerbebehörde, Berufsvorschriften sowie die medienrechtliche Offenlegung. Die Angaben stammen aus `content/einstellungen.json` (new); der Build lehnt fehlende Pflichtangaben ab. Die Fußzeile verlinkt Impressum und Datenschutz auf jeder Seite.

Die Datenschutzerklärung beschreibt anhand der tatsächlich gewählten Dienste:

- Verantwortliche Stelle, Kontakt, Betroffenenrechte und Beschwerdemöglichkeit bei der österreichischen Datenschutzbehörde; die Rechtsberatung prüft, ob ein Datenschutzbeauftragter erforderlich ist.
- Verarbeitung und Rechtsgrundlagen für Anfragen und Bewerbungen, Empfänger, Speicherdauer und Löschung. Besondere Kategorien personenbezogener Daten werden nicht angefordert; Bewerbende werden gebeten, solche Angaben nicht zu machen.
- Hosting- und Sicherheitsprotokolle mit Datenarten und tatsächlicher Vorhaltezeit; Empfehlung: IP-Adressen frühzeitig kürzen und Logs höchstens sieben Tage aufbewahren, soweit Sicherheit und Recht nichts anderes verlangen.
- Hosting, CMS, Formularspeicher, Mailversand und gegebenenfalls Statistik einschließlich Unterauftragsverarbeitern, Verarbeitungsorten und erforderlichen Verträgen. EU-Sitz allein belegt keine ausschließliche EU-Verarbeitung.
- Die Karte wird nicht als Fremddienst eingebettet. Ein Link zu einem externen Kartendienst weist darauf hin, dass dessen Website geöffnet wird.

### R18: E-Mail und Löschung nur teilweise erfüllt

**Entscheidung zum Start:** Bewerbungen werden zum Schutz ihres Inhalts im getrennten Bewerbungsbereich abgelegt; die E-Mail an das Büro enthält nur einen Hinweis und einen geschützten Link. Das ist nicht die verlangte vollständige Übermittlung der Bewerbung per E-Mail. Kontaktanfragen werden dem Büro per E-Mail zugestellt. Damit ist **R18 teilweise erfüllt**, bis für Bewerbungen ein Verfahren nachgewiesen ist, das die Einsendung einschließlich Anhang per E-Mail zustellt und zugleich ausschließlich den beiden Inhabern Zugriff erlaubt.

Das bevorzugte Nachbesserungsverfahren ist ein separates, ausschließlich für die beiden Inhaber zugängliches Postfach mit eigenen Konten und Zwei-Faktor-Anmeldung, verschlüsselter Übertragung, Schutz der gespeicherten Nachrichten und automatischer Löschung. Vor Einsatz sind insbesondere Zugriff des Mailanbieters und administrativer Konten, Weiterleitungen, Anhänge, Kopien, Zustellfehler, EU-Verarbeitung, Kosten und Wiederherstellung zu prüfen. Eine bloße Zusage des Anbieters oder ein Link in der Büromail genügt nicht als Nachweis. Scheitert die Prüfung, bleibt die Abweichung bestehen und wird den Inhabern vor Freigabe schriftlich vorgelegt.

**Löschfrist:** Der tägliche Job entfernt fällige Einträge und Anhänge aus dem aktiven Formularspeicher. Zusätzlich ist vor Livegang eine automatische Löschregel für aus Formularen stammende Nachrichten und Anhänge im Büro- sowie gegebenenfalls im geschützten Bewerbungspostfach einzurichten und mit Testnachrichten zu prüfen. Papierkorb, Archiv, Weiterleitungen und weitere Mailkopien sind einzubeziehen; unkontrollierte Weiterleitungen sind zu sperren. Für Kopien außerhalb dieser Systeme legt die Tischlerei ein dokumentiertes Löschverfahren fest.

Die unter [Betrieb, Backup und Ausstieg](#betrieb-backup-und-ausstieg) vorgesehene 35-tägige Vorhaltung verschlüsselter Formularsicherungen bedeutet: Ein vor Fristablauf erstelltes Backup kann Daten **bis zu 35 Tage über sechs Monate hinaus** enthalten. Die strikte Löschung aller Kopien nach sechs Monaten ist damit nicht nachgewiesen und R18 auch insoweit nur teilweise erfüllt. Die Datenschutzerklärung muss die tatsächliche Sicherungsfrist nennen; eine rechtliche Prüfung ersetzt nicht die Erfüllung von R18.

Vor jeder Wiederherstellung filtert ein von den Inhabern ausgeführtes Verfahren abgelaufene Einträge und Anhänge anhand von `loeschen_am` heraus. Individuelle Löschverlangen werden zusätzlich in einer getrennt geschützten Löschliste berücksichtigt, damit auch früher gelöschte Daten nicht wiederhergestellt werden. Die Liste enthält nur die dafür nötigen Kennungen und wird selbst nach festgelegter Frist bereinigt. Ablauf und Prüfung stehen in `docs/loeschung.md` (new). Soll R18 vollständig erfüllt werden, ist zusätzlich ein bezahlbares Verfahren nachzuweisen, das fällige Daten auch aus **allen noch vorgehaltenen Sicherungen** fristgerecht entfernt; andernfalls bleibt die Abweichung dokumentiert.

### Zugriff und weitere Schutzmaßnahmen

Bewerbungen und ihre Anhänge dürfen nur die zwei Inhaber mit getrennten Konten und Zwei-Faktor-Anmeldung lesen. Redaktion und Agentur erhalten keine Inhaltsrechte; Betriebs- und Fehlermeldungen enthalten keine Formulardaten. Verschlüsselte Sicherungen dürfen nur die Inhaber entschlüsseln. Die Anbieter- und Vertragsprüfung muss auch privilegierte Zugriffe, Support und Wiederherstellung erfassen; die Behauptung „nur zwei Inhaber“ ist erst nach diesem Nachweis belastbar.

Die öffentliche Website verwendet keine einwilligungspflichtigen Cookies oder lokalen Speicher und keine personenbezogene Statistik. Zugriffsschutz für CMS und Vorschau ist davon getrennt. Der EU-Formulardienst verarbeitet den signierten Zeitstempel und das Honeypot-Feld zur Spam-Abwehr; eine IP-Sperrliste ist nicht vorgesehen. Die Erklärung beschreibt die tatsächliche Verarbeitung, einschließlich etwaiger technisch notwendiger Server-Logs.

### Prüfaufträge vor Freigabe

| Nr. | Auftrag und verantwortliche Stelle | Frist |
|---|---|---|
| J1 | Impressum auf Vollständigkeit und Anwendbarkeit der Angaben prüfen: Rechtsberatung oder Wirtschaftskammer | vor Phase 5 |
| J2 | Datenschutzerklärung einschließlich Logs, Diensten, Betroffenenrechten und tatsächlicher Sicherungsfrist prüfen: Rechtsberatung | vor Phase 5 |
| J3 | Verarbeitungsorte, Unterauftragnehmer, AV-Verträge, Export und Kosten aller benötigten Dienste belegen: Agentur prüft, Inhaber entscheiden | Phase 1 |
| J4 | Rechtsgrundlagen und Aufbewahrung von Kontakt- und Bewerbungsdaten einschließlich Mail- und Backupkopien prüfen: Rechtsberatung; Inhaber entscheiden über die dokumentierte R18-Abweichung | vor Phase 5 |
| J5 | Tatsächliche Statistik und Cookie-Freiheit rechtlich prüfen: Rechtsberatung | vor Phase 5 |
| J6 | Rechte und gegebenenfalls wirksame Einwilligungen für erkennbare Personen klären und dokumentieren: Tischlerei | vor Aufnahme beziehungsweise Veröffentlichung |
| J7 | Nutzungsrechte an Projektfotos und erforderliche Zustimmung zur Darstellung oder Nennung von Kunden und Werkstücken klären: Tischlerei | vor Veröffentlichung der Projekte |
| J8 | Anwendbarkeit des Barrierefreiheitsgesetzes prüfen: Rechtsberatung; WCAG 2.2 AA bleibt unabhängig davon Ziel | vor Phase 5 |

Ein Häkchen im CMS dokumentiert die Prüfung von J6/J7, ersetzt aber weder Rechte noch Einwilligungen. Rechtsberatung und etwaige Drittleistungen sind gemäß A3 nicht im Bauauftrag enthalten.

### Verifikation je Phase

- **Phase 1:** J3 anhand von Verträgen, Unterauftragnehmerliste und technischen Nachweisen prüfen; ein fehlender EU-Verarbeitungsnachweis oder erforderlicher AV-Vertrag lässt den Kandidaten scheitern. Mit Testdaten Zugriffsschutz, fällige Löschung samt Anhang und gefilterte Wiederherstellung prüfen; ein unberechtigter Lesezugriff oder wiederhergestellter fälliger Eintrag lässt den Test scheitern.
- **Phase 2:** Pflichtangaben und Fußzeilenlinks maschinell prüfen. Öffentliche Seiten **und Formularendpunkte** per HTTP auf `Set-Cookie` untersuchen; eingebundene Ressourcen und Speichernutzung im Browser prüfen. Ein nicht erklärter Treffer verhindert die Freigabe.
- **Phase 3:** J6 und J7 anhand der Rechteunterlagen stichprobenartig mit den CMS-Häkchen abgleichen. Ohne dokumentierte Rechte wird das betreffende Projekt nicht veröffentlicht.
- **Phase 4:** Prüfen, dass die englischen Ersatzseiten für Impressum und Datenschutz den Hinweis und `noindex` tragen; ein fehlender Hinweis oder ein fehlendes Attribut lässt den Test scheitern.
- **Phase 5:** J1, J2, J4, J5 und J8 sowie die Entscheidung der Inhaber zur R18-Abweichung schriftlich ablegen. Mit Testnachrichten die automatische Postfachlöschung einschließlich Anhängen und Papierkorb sowie die bereinigte Wiederherstellung prüfen. Ein fehlender Nachweis verhindert den Livegang. Die Abweichung zu älteren Backupkopien bleibt bis zum Nachweis ihrer fristgerechten Entfernung ausdrücklich bestehen.

## Betrieb, Backup und Ausstieg

### Redaktionsablauf

Zwei Beschäftigte pflegen alle Inhalte im CMS in der Browseroberfläche (R10). Technik und Dateien stehen in [Architektur und Werkzeuge](#architektur-und-werkzeuge); hier steht nur der Ablauf im Betrieb.

1. **Entwurf:** Die Redaktion legt einen Eintrag an oder ändert ihn. Das Feld `entwurf` bleibt gesetzt, solange nichts veröffentlicht werden soll.
2. **Vorschau:** Das CMS erzeugt die Vorschau-Umgebung mit Zugangsschutz und `noindex`. Die Redaktion prüft dort Text, Bilder und Sprachumschaltung (R11).
3. **Veröffentlichen:** Mit „Veröffentlichen“ schreibt das CMS die Änderung nach Git und löst per Webhook den Bau aus. Sichtbar ist sie nach höchstens 5 Minuten, gemessen von Speichern bis Abruf auf der öffentlichen Adresse. Bricht der Build ab (etwa wegen fehlender Bildbeschreibung), bleibt die alte Seite stehen; die Fehlermeldung geht an die Büro-Adresse der Redaktion.
4. **Zurückholen (R12):** Jede Veröffentlichung ist ein Git-Commit. Die Redaktion bittet bei Bedarf die externe Person, einen Commit zurückzunehmen (`git revert`); die Versionen bleiben mindestens 90 Tage abrufbar. Sie sind sogar länger vorhanden, weil Git nichts löscht; zugesagt werden 90 Tage.
5. **Englisch:** Das Feld `en_freigegeben` setzt die Redaktion erst, wenn die Übersetzung geprüft ist (E2).

Übergabe: eine Anleitung von zwei Seiten (Foto hochladen, Beschreibung schreiben, Vorschau, Veröffentlichen) in `docs/redaktion.md` (new), dazu eine Schulung von 2 Stunden in Woche 9.

### Backups und Wiederherstellung (R22)

| Was | Wie | Takt | Vorhaltung | Ort |
|---|---|---|---|---|
| Texte, Seiten, Einstellungen | Git-Verlauf plus Spiegel des Repositorys | bei jedem Speichern, Spiegel täglich | unbegrenzt | zweiter EU-Anbieter |
| Originalfotos `content/bilder/` | Teil des Spiegels | täglich | unbegrenzt | zweiter EU-Anbieter |
| Formulardaten und Anhänge | Export als verschlüsselte Datei | täglich | 35 Tage (siehe [Recht und Daten](#recht-und-daten)) | zweiter EU-Anbieter |

- Der Export läuft als geplanter Job in `functions/backup.js` (new), getrennt von `functions/submit.js`. Der Schlüssel liegt bei den zwei Inhabern, nicht bei der Agentur.
- Der Job meldet Erfolg oder Fehler an die Agentur ohne Inhalte. Bleibt eine Meldung zwei Tage aus, prüft die Agentur im Rahmen der Monatsstunde, siehe unten.
- **Wiederherstellung binnen eines Arbeitstages:** Die Seite selbst ist aus dem Repository in unter 5 Minuten neu gebaut, auch bei einem neuen Hoster. Formulardaten werden aus dem letzten Export zurückgespielt. Das Vorgehen steht in `docs/wiederherstellung.md` (new) als nummerierte Liste mit den Befehlen.
- **Übung:** Vor dem Livegang (Phase 5) spielt die Agentur einen Neuaufbau auf einem leeren Konto durch. Der Test schlägt fehl, wenn er länger als 4 Stunden dauert oder ein Bild oder ein Formulareintrag fehlt. Danach wiederholt sie ihn einmal im Jahr.

### Ausstieg

Die Tischlerei kann den Anbieter wechseln, ohne etwas zu verlieren (R22):

- Inhalte liegen als Markdown mit YAML-Kopf und JSON in `content/`, Originalfotos in `content/bilder/`. Beides ist ohne das CMS lesbar.
- Das Repository gehört der Tischlerei, nicht der Agentur; die Inhaber sind Eigentümer des Kontos beim Git-Anbieter und beim Hoster.
- Formulardaten gibt der Export als CSV mit Anhängen heraus.
- Als Ausstiegsprüfung in Phase 5 klont die Tischlerei das Repository auf einen Rechner, baut mit `npm ci && npx eleventy` und öffnet `_site/`. Die Prüfung scheitert, wenn eine Seite oder ein Bild fehlt.
- Verträge mit Hoster und CMS müssen eine Kündigung mit Datenherausgabe erlauben; das gehört zu J3 und ist ein Auswahlkriterium der Anbieter.

### Aufwand für Externe (R20)

Annahme (Schätzung, ohne belegte Zeiten): höchstens 60 Minuten pro Monat.

| Aufgabe | Minuten je Monat |
|---|---|
| Build- und Backupmeldungen prüfen, Fehlerfall klären | 15 |
| Abhängigkeiten und Sicherheitsmeldungen von Eleventy und `package.json` einspielen, Build testen | 25 |
| Weiterleitungs- und Linkprüfung, Lighthouse-Lauf | 10 |
| Fragen der Redaktion, Commit zurücknehmen | 10 |

Darüber hinaus fällt nur auf Auftrag Arbeit an. Überschreitet der Aufwand zwei Monate in Folge 60 Minuten, meldet die Agentur das, und die Inhaber entscheiden, ob der Posten wächst oder der Umfang sinkt. Die Beträge stehen in [Kosten und Aufwand](#kosten-und-aufwand).

### Phasen: Prüfung der Betriebsteile

- **Phase 1:** Der Prototyp enthält den Backup-Export und das Zurückspielen eines Testeintrags; die Prüfung scheitert, wenn der zurückgespielte Eintrag vom Original abweicht. Messung Speichern bis sichtbar unter 5 Minuten.
- **Phase 2:** Die Redaktion legt ohne Hilfe einen Entwurf an, sieht ihn in der Vorschau und veröffentlicht ihn; fehlt die Bildbeschreibung, muss das CMS die Veröffentlichung verweigern.
- **Phase 5:** Neuaufbau-Übung und Ausstiegsprüfung wie oben; Rücknahme eines Commits durch die Agentur, Seite danach im alten Zustand.

### Risiken im Betrieb

- Der Formularexport enthält Bewerbungen. Er ist verschlüsselt und nur mit dem Schlüssel der Inhaber lesbar; geht der Schlüssel verloren, sind die Daten weg. Rückweg: Der Schlüssel liegt zusätzlich versiegelt in der Geschäftsführung.
- Fällt der Agentur-Kontakt aus, kann die Tischlerei die Wartung an eine dritte Person übergeben; `docs/wiederherstellung.md` ist so geschrieben, dass das ohne Vorwissen möglich ist.

## Phasen und Schritte

Fünf Phasen; jede endet mit einem lauffähigen Vorschau- oder Live-Stand und einer Prüfung, die scheitern kann. Die alte Website bleibt bis zur Umschaltung erreichbar. Technik und Prüftore stehen in [Architektur und Werkzeuge](#architektur-und-werkzeuge), Messverfahren in [Qualität: Ladezeit und Barrierefreiheit](#qualität-ladezeit-und-barrierefreiheit), Rückwege für Daten und Server in [Rückwege und Risiken bei Daten und Servern](#rückwege-und-risiken-bei-daten-und-servern).

### Wochenraster

| Phase | Zeit | Voraussetzung |
|---|---|---|
| Phase 1: Prototyp | Wochen 1–3 | Start |
| Phase 2: Kernseiten | Wochen 4–6 | Phase 1 bestanden; Inhaber geben Budget und Termin frei |
| Phase 3: Galerie und Werkstatt | Wochen 5–7 | Schritt 2.1 fertig; weitere Abhängigkeiten siehe Schritte |
| Phase 4: Altadressen, Sprachen und Umschaltvorbereitung | Wochen 8–9 | Alle Weiterleitungsziele gebaut; Adressinventur ab Woche 1 |
| Phase 5: Abnahme und Umschaltung | Woche 10 | Phase 4 bestanden; DNS-Vorlauf eingehalten |
| Nachbeobachtung | bis Woche 12 | Umschaltung erfolgt; kein Bestandteil des Zehn-Wochen-Livegangs |

Phase 3 überlappt Phase 2. Projekte und Werkstatt benötigen zusätzlich die jeweils genannten Inhalte und Freigaben. Freigegebene englische Kernseiten sind Ziel für Woche 12, keine Bedingung für den Livegang; bis dahin gelten die Ersatzseiten aus E2.

### Phase 1: Vertikaler Prototyp

| Schritt | Änderung und Ort | Voraussetzung | Zuständig |
|---|---|---|---|
| 1.1 | Repository im Konto der Tischlerei und baubares Gerüst: `package.json` (new), `eleventy.config.js` (new), `src/_includes/basis.njk` (new) | – | Inhaber legen Konto an; Agentur baut |
| 1.2 | Kandidaten, Belege, Kosten und Empfehlung in `docs/anbieterwahl.md` (new) festhalten | – | Agentur prüft; Inhaber entscheiden |
| 1.3 | Bildpipeline und Testprojekt mit acht Fotos einschließlich 12-MB-Telefonfoto: `src/_includes/bild.njk` (new), `content/bilder/` (new), `content/projekte/` (new) | 1.1 | Agentur |
| 1.4 | Browser-CMS, geschützte Entwurfsvorschau und Build-Webhook: `static/admin/config.yml` (new) | 1.1, 1.2; Testzugänge | Agentur |
| 1.5 | Formular-GET und -POST, Spamprüfung, getrennten Bewerbungsspeicher und Löschlauf erproben: `functions/submit.js` (new) | 1.2; Testzugänge | Agentur |
| 1.6 | Verschlüsselten Export und gefilterte Wiederherstellung mit Testdaten erproben: `functions/backup.js` (new) | 1.5 | Agentur, Inhaber für Schlüsselzugang |

**Prüfung und Stand:** Die Agentur protokolliert Soll und Ist in `tests/prototyp.md` (new) und führt die Phase-1-Prüftore aus [Architektur und Werkzeuge](#architektur-und-werkzeuge) aus. Zusätzlich scheitert der Bildtest, wenn eine vorgesehene Variante fehlt oder das 800-px-AVIF mehr als 120 kB wiegt; letzterer Wert ist eine Annahme. Der zurückgespielte zulässige Testeintrag muss einschließlich Anhang dem Original entsprechen.

Das Gerüst ist auf einer geschützten Vorschau-Adresse erreichbar; die alte Website bleibt unverändert. Bei Fehlschlag wird der betroffene Kandidat oder Schritt ersetzt und erneut geprüft. Testdaten und Testzugänge werden anschließend entfernt. Besteht kein Dienstverbund die Muss-Kriterien, gibt es keine Budget- und Terminzusage; die Inhaber entscheiden Ende Woche 3 über das weitere Vorgehen.

### Phase 2: Kernseiten

| Schritt | Änderung und Ort | Voraussetzung | Zuständig |
|---|---|---|---|
| 2.1 | Gemeinsame Vorlagen, Navigation, Fußzeile, Sprungmarke und Stil: `src/_includes/kopf.njk` (new), `src/_includes/fuss.njk` (new), `src/css/main.css` (new) | Phase 1 | Agentur |
| 2.2 | Betriebsdaten und Pflichtfeldprüfung: `content/einstellungen.json` (new) | Bestätigte Angaben aus A5 | Tischlerei liefert; Agentur baut |
| 2.3 | Startseite, vier Werkarten, Kontakt, Lehrstellen, Bestätigung und Fehlerseite samt englischen Ersatzseiten: `content/seiten/de/` (new), `content/werkarten/` (new) | 2.1, 2.2; Texte | Agentur baut; Tischlerei liefert Inhalte |
| 2.4 | Entwürfe für Impressum und Datenschutz: `content/seiten/de/` | 2.2 | Agentur |
| 2.5 | Build- und HTTP-Prüfungen für Seiten, Pflichtfelder und Formulare: `tests/build-checks.js` (new) | 2.3, 2.4 | Agentur |
| 2.6 | Sitemap, `robots.txt` (new) und Strukturdaten aus den gebauten Seiten erzeugen: `src/`, `sitemap.xml` (new) | 2.3, 2.4 | Agentur |
| 2.7 | Redaktionsanleitung und erster selbstständig angelegter Entwurf: `docs/redaktion.md` (new) | 2.3, CMS aus 1.4 | Agentur schreibt; Redaktion testet |

**Prüfung und Stand:** `tests/build-checks.js` scheitert unter anderem bei fehlenden Pflichtfeldern oder Sprachgegenseiten, doppelten Titeln, unerklärtem `Set-Cookie`, unerlaubten Fremdressourcen oder ausführbarem Client-JavaScript. Die Qualitätsprüfungen der Phase 2 umfassen beide Formulare und Fehlerzustände. Zwei Testeinsendungen müssen ankommen; ein Eintrag ohne erforderliche Bildbeschreibung darf nicht veröffentlicht werden.

Die Kernseiten laufen in der Vorschau; die Domain zeigt weiterhin die alte Seite. Bei Fehlern bleibt der letzte funktionierende Stand der Phase 1 verfügbar. Testeinsendungen einschließlich Anhängen und Mailkopien werden kontrolliert gelöscht.

### Phase 3: Galerie und Werkstatt

| Schritt | Änderung und Ort | Voraussetzung | Zuständig |
|---|---|---|---|
| 3.1 | Holzartenliste und Projekttyp im CMS: `content/holzarten.json` (new), `static/admin/config.yml` | Phase 1 | Agentur |
| 3.2 | Galerie-, Projekt- und getrennte Filterseiten mit Seitennavigation: `src/galerie/` (new) | 2.1, 3.1 | Agentur |
| 3.3 | 15 Startprojekte mit je 5–12 Bildern einpflegen: `content/projekte/` | 3.2; freigegebene Inhalte bis Ende Woche 6; Rechte nach J6/J7 | Fotograf liefert; Redaktion pflegt |
| 3.4 | Werkstattseite mit Öffnungszeiten, Textadresse und eigenem Kartenbild samt Link: `content/seiten/de/` | 2.1, 2.2; freigegebene Inhalte und Kartenbild | Tischlerei liefert; Agentur baut |
| 3.5 | Rechtehäkchen und Projektumfang beim Bau prüfen: `tests/build-checks.js` | 3.3 | Agentur |

**Prüfung und Stand:** Der Build scheitert bei Projekten außerhalb der Bildanzahl oder ohne dokumentiertes Rechtehäkchen sowie bei leeren Filterseiten. Die Messung von Galerie, Projekt und Filterseite und der Tastaturtest folgen [Qualität: Ladezeit und Barrierefreiheit](#qualität-ladezeit-und-barrierefreiheit).

Die deutsche Vorschau enthält den geplanten Seitenumfang und die Startprojekte. Fehlerhafte Projekte bleiben Entwurf oder werden per Commit zurückgenommen. Bei Inhaltsverzug gilt die Regel in [Entscheidungen bei Widersprüchen und Engpässen](#entscheidungen-bei-widersprüchen-und-engpässen).

### Phase 4: Altadressen, Sprachen und Umschaltvorbereitung

| Schritt | Änderung und Ort | Voraussetzung | Zuständig |
|---|---|---|---|
| 4.1 | Alte Adressen ab Woche 1 lesend inventarisieren und Ziele zuordnen: `content/weiterleitungen.csv` (new) | Zugriff auf alte Seite und verfügbare Bestandsdaten | Agentur |
| 4.2 | Weiterleitungen erzeugen und auf Doppelungen, Ketten und existierende Ziele prüfen: `static/_redirects` (new), `tests/redirects.js` (new) | 4.1; **alle zugeordneten Zielseiten gebaut** aus 2.3, 2.4, 3.2, 3.3 und 3.4 | Agentur |
| 4.3 | Deutsche Ersatzseiten prüfen; vorliegende englische Texte nach Freigabe ergänzen: `content/seiten/en/` (new), `content/werkarten/`, `content/projekte/` | Deutsche Seiten und Sprachmodell gebaut; Übersetzungen nur soweit freigegeben | Übersetzer liefert; Redaktion gibt frei und pflegt |
| 4.4 | Redaktion zwei Stunden schulen und Anleitung abschließen: `docs/redaktion.md` | 2.7 | Agentur, Redaktion |
| 4.5 | **Spätestens in Woche 9**, mindestens sieben Tage vor Umschaltung: DNS-TTL auf fünf Minuten senken und altes Formular durch bestätigten Mailhinweis ersetzen; Zuständigkeit für das Lesen und Weiterleiten festlegen und dokumentieren: DNS-Zone, alte Website, `docs/wiederherstellung.md` (new) | Zugang und Freigabe der Inhaber; bestätigtes Empfängerpostfach; 4.2 | Agentur setzt um; Inhaber geben frei und benennen Empfänger |

**Prüfung und Stand:** `tests/redirects.js` ruft alle 60 alten Adressen auf der Vorschau ab und scheitert, wenn eine Regel nicht mit 301 auf ein erreichbares Ziel mit Status 200 führt. Ersatzseiten werden auf Hinweis, Sprachkennzeichnung, `noindex` und `canonical` geprüft; die Sprach- und Qualitätsprüfungen der Phase 4 müssen bestehen. Eine Testmail über den Hinweis muss den benannten Empfänger erreichen. TTL-Änderung, Zeitpunkt und tatsächliche DNS-Antwort werden dokumentiert.

Die vollständige Vorschau ist erreichbar; Weiterleitungen gelten dort, noch nicht an der Live-Domain. Eine fehlerhafte Regel wird per Commit zurückgenommen. Für den Eingriff auf der alten Seite werden vorheriger Formularstand und DNS-Werte gesichert; bei Rücknahme werden sie kontrolliert wiederhergestellt und die Zuständigen informiert.

### Phase 5: Abnahme und Umschaltung

| Schritt | Änderung und Ort | Voraussetzung | Zuständig |
|---|---|---|---|
| 5.1 | Abschließende Qualitäts-, Tastatur-, Screenreader- und Telefontests dokumentieren: `docs/abnahme-barrierefreiheit.md` (new) | Phase 4 bestanden | Agentur |
| 5.2 | Rechtsbestätigungen J1, J2, J4, J5 und J8 sowie Entscheidung zur dokumentierten R18-Abweichung ablegen: `docs/recht-bestaetigung.md` (new) | 2.4; Prüfung der tatsächlichen Dienste und Datenflüsse | Rechtsberatung, Inhaber |
| 5.3 | Neuaufbau, gefilterte Datenwiederherstellung und Ausstieg mit dem fertigen Stand üben: `docs/wiederherstellung.md` | Phase 4; Schlüsselzugang der Inhaber | Agentur, Inhaber |
| 5.4 | Nach Freigabe Domain auf neuen Hoster umstellen; alte Seite erreichbar halten: DNS-Zone der Tischlerei | 5.1–5.3 bestanden beziehungsweise ausdrücklich dokumentierte Abweichung; mindestens sieben Tage seit 4.5 | Agentur setzt; Inhaber geben frei |
| 5.5 | Öffentlichen Stand sofort prüfen und anschließend **14 Tage bis Woche 12** beobachten: Hosting- und Buildmeldungen, `tests/redirects.js` | 5.4 | Agentur; Inhaber erhalten Störungsmeldungen |

**Prüfung und Stand:** Vor der Umschaltung sperren fehlende Rechtsbestätigungen, ein misslungener Neuaufbau oder Ausstieg und jeder bekannte offene WCAG-2.2-AA-Verstoß die Freigabe; für einen dennoch veröffentlichten AA-Befund ist die ausdrückliche Entscheidung der Inhaber gemäß [Qualität: Ladezeit und Barrierefreiheit](#qualität-ladezeit-und-barrierefreiheit) nötig. Der Neuaufbau scheitert insbesondere bei mehr als vier Stunden oder fehlenden erwarteten Daten; der lokale Klon muss mit `npm ci && npx eleventy` vollständig bauen.

Nach der Umschaltung werden alle 60 Weiterleitungen, eine Testeinsendung je Formular und die Startseite gegen die LCP-Grenze geprüft. Schlägt eine kritische Prüfung fehl, gilt der Rückweg aus [Rückwege und Risiken bei Daten und Servern](#rückwege-und-risiken-bei-daten-und-servern); insbesondere wird die DNS-Änderung zurückgenommen und der Eingang der Meldungen überwacht. Die Nachbeobachtung endet erst 14 Tage nach der Umschaltung und liegt damit teilweise nach Woche 10.

## Rückwege und Risiken bei Daten und Servern

### Grundsatz

Für Änderungen an gespeicherten Daten oder gemeinsam genutzten Diensten gelten die Rückwege unten. Die Reihenfolge und Freigaben stehen in [Phasen und Schritte](#phasen-und-schritte), die Sicherungen in [Betrieb, Backup und Ausstieg](#betrieb-backup-und-ausstieg).

### Formularspeicher, Löschung und Bewerbungszugriff — Phase 1 und 2

- **Löschjob:** Der tägliche Lauf löscht **alle** zu seinem Laufzeitpunkt fälligen Einträge samt Anhängen, unabhängig von Anzahl und Anteil. Er protokolliert nur Kennungen und `loeschen_am`, nicht die Inhalte. Mehr als zehn Fällige und mehr als 20 % des Bestands lösen eine Warnung an Agentur und Inhaber aus, aber keinen Abbruch. Ein fehlgeschlagener Lauf wird gemeldet und wiederholt; bleibt eine Erfolgsmeldung 26 Stunden aus, alarmiert die Überwachung die Agentur.
- **Risiko und Rückweg:** Ein fehlerhafter Datumsvergleich kann zu viel löschen, ein Ausfall zu spät. Die Agentur stoppt einen fehlerhaften Job; die Inhaber spielen bei Bedarf den verschlüsselten Vortagsexport zurück. Dabei bleiben `loeschen_am` und die Löschliste erhalten; fällige oder individuell zu löschende Einträge werden **nicht** wiederhergestellt. Nicht mehr vorhandene Daten können nicht aus dem Backup gerettet werden. Den korrigierten Lauf nach Freigabe erneut starten und kontrollieren.
- **R18-Status:** Der tägliche Takt kann die Entfernung aus dem aktiven Speicher bis zum nächsten Lauf verzögern; Ausfälle können zusätzlich verzögern. Die getrennte Abweichung durch Backupkopien und die Einschränkung bei Bewerbungs-E-Mails stehen in [Recht und Daten](#recht-und-daten). Eine zusätzliche absichtliche Wartefrist oder Freigabe vor Löschung ist nicht vorgesehen.
- **Zugriffsschutz:** Werden Bewerbungen durch falsche Rechte lesbar, sperrt die Agentur den Bereich, prüft Zugriffsprotokolle und informiert die Inhaber. Die Rechtsberatung beurteilt eine mögliche Meldepflicht. Rechte werden erst nach erneutem Zugriffstest freigegeben.
- **Prüfung Phase 1:** Ein fälliger Testeintrag samt Anhang ist nach dem Lauf verschwunden, ein zukünftiger bleibt. Bei fünf vollständig fälligen Einträgen sind alle gelöscht. Die gefilterte Wiederherstellung bringt keinen fälligen oder individuell gelöschten Eintrag zurück und erhält die übrigen unverändert. Jede Abweichung lässt die Prüfung scheitern.
- **Prüfung Phase 2:** Bei 100 Testeinträgen, davon 60 fällig, löscht ein Lauf alle 60 samt Anhängen, erhält die übrigen 40 und sendet die Warnung. Ein ausgesetzter Lauf muss die Überwachung auslösen. Ein Nicht-Inhaber-Konto darf weder Bewerbungen noch Anhänge lesen. Jede Abweichung sperrt die Freigabe.

### Weiterleitungen — Phase 4

Falsche Regeln aus `content/weiterleitungen.csv` (new) können Besucher auf falsche Ziele oder in Schleifen schicken. Regeln werden zunächst auf dem Vorschau-Host geprüft. Bei einem Fehler nimmt die Agentur den verursachenden Commit zurück und baut den vorherigen Stand neu; die erzeugte Datei `static/_redirects` (new) wird nicht unabhängig von ihrer Quelle korrigiert.

**Prüfung Phase 4:** Alle 60 ermittelten alten Adressen müssen direkt mit HTTP 301 auf ihr vorgesehenes Ziel führen; dieses muss HTTP 200 liefern. Ein fehlender Eintrag, eine Schleife oder ein anderes Ergebnis lässt die Prüfung scheitern.

### Altes Formular und Domainumschaltung — Phase 5

Der alte Auftritt bleibt während der Beobachtungszeit als Rückfall erreichbar. Risiko sind verlorene Einsendungen, ein Ausfall der Website und uneinheitliche DNS-Stände.

1. **Sieben Tage vorher:** Die Agentur sichert die Originaldatei des alten Formulars und ersetzt das Formular durch einen Hinweis auf die bestätigte Büro-E-Mail-Adresse. Zuvor übernimmt und sichert das Büro vorhandene alte Einsendungen; sie unterliegen anschließend der geltenden Löschregel. Die Agentur sichert sämtliche DNS-Einträge in `docs/dns-vorher.txt` (new) und senkt die TTL auf 300 Sekunden. MX-, SPF- und DKIM-Einträge bleiben unverändert.
2. **Vor Umschaltung:** Die neue Seite muss auf der Hoster-Adresse erreichbar sein; Zertifikat, Weiterleitungen und Formulare müssen funktionieren. Andernfalls wird nicht umgeschaltet.
3. **Umschaltung:** Die Agentur ändert nur die Web-Einträge für Hauptdomain und `www`, an einem Dienstagvormittag und nicht unmittelbar vor einem Feiertag.
4. **Beobachtung:** 14 Tage lang prüft die Agentur täglich die alten Adressen und die Formularzustellung. Der alte Auftritt bleibt mit Mailhinweis online.
5. **Rückfall:** Ist ein schwerer Fehler nach zwei Stunden nicht behoben, stellt die Agentur die gesicherten Web-DNS-Einträge wieder her. Neue Einsendungen bleiben im neuen Speicher und werden gesichert und an das Büro beziehungsweise die Inhaber übergeben; sie dürfen beim Rückfall nicht verworfen werden. Das alte Formular bleibt zunächst durch den Mailhinweis ersetzt. Die Originaldatei wird nur nach gesonderter Entscheidung und Prüfung zurückkopiert.
6. **Abschluss:** Nach 14 störungsfreien Tagen wird die TTL erhöht und der alte Auftritt abgeschaltet. Resolver können Änderungen länger als ihre TTL zwischenspeichern; HSTS wird erst nach der Beobachtungszeit gesetzt.

**Prüfung Phase 5:** Auf dem alten Auftritt zeigt ein Testaufruf den Mailhinweis und erzeugt keinen Formulareintrag. Auf einer Testdomain werden Umschaltung und Rückfall geprobt; zeigt sie den alten Stand nicht innerhalb von 15 Minuten, scheitert die Probe. Nach Livegang müssen alle 60 Weiterleitungen und ein Test je Formular funktionieren; andernfalls gilt der Fehlerfall.

### Git-Rücknahme und Anbieterwechsel

- **Git, Betrieb:** Ein Revert kann Bildverweise beschädigen. Schlägt der Build fehl, bleibt der letzte erfolgreiche Stand öffentlich. Die Agentur nimmt den fehlerhaften Revert seinerseits zurück. Originalbilder in `content/bilder/` (new) werden nicht durch das Entfernen eines Verweises gelöscht. **Prüfung Phase 5:** Einen Testcommit zurücknehmen und den früheren Seitenzustand samt Bildern abrufen; bei Abweichung scheitert der Test.
- **Prototyp, Phase 1:** Testkonten enthalten ausschließlich erfundene Daten. Scheidet ein Kandidat aus, werden dessen Testdaten und Konto gelöscht; der Stand im Repository bleibt erhalten. **Prüfung Phase 1:** Auf einem zweiten Konto gelingt der Neuaufbau mit `npm ci && npx eleventy` anhand der dokumentierten Schritte; fehlende Seiten oder Bilder lassen den Test scheitern.

### Offene Punkte

- **Alter Hostingvertrag:** Ob der alte Auftritt 14 Tage ohne Zusatzkosten verfügbar bleibt, ist unbewiesen. Empfehlung: Vertrag vor Phase 4 prüfen und gegebenenfalls verlängern.
- **DNS-Zugang:** Wer ihn hält, ist ungeklärt. Empfehlung: Die Inhaber behalten die Kontoinhaberschaft und bevollmächtigen die Agentur für die Umschaltung.

## Zeitplan und Zuständigkeiten

Dieser Abschnitt verteilt Zuständigkeiten und Liefertermine. Schritte und technische Prüftore stehen in [Phasen und Schritte](#phasen-und-schritte), die Kosten in [Kosten und Aufwand](#kosten-und-aufwand).

### Beteiligte

| Rolle | Verantwortung |
|---|---|
| Agentur: Entwicklung und Projektleitung | Prototyp, Bau, Tests, Weiterleitungsliste, Schulung und Übergabe |
| Tischlerei: zwei Inhaber | Anbieterwahl, Angaben und Freigaben; Entscheidungen binnen drei Arbeitstagen gemäß A6 |
| Tischlerei: zwei Redakteure | Deutsche Inhalte liefern, Projekte im CMS einpflegen und an der Schulung teilnehmen |
| Fotograf | Fotos der 15 Startprojekte und des Teams |
| Übersetzer | Englisch nach deutscher Freigabe |
| Rechtsberatung oder Wirtschaftskammer | Rechtliche Prüfung der vorgelegten Angaben, Texte und Dienste |

### Wochenplan

Phase 1 dauert von Woche 1 bis 3; Phase 2 beginnt nach dem positiven Entscheidungspunkt in Woche 4. **Phase 3 beginnt erst nach Abschluss von Schritt 2.1:** Zuerst erstellt die Agentur Galerie- und Filtervorlagen, danach pflegt die Redaktion die Projekte ein. Phase 4 liegt in Woche 8 und 9, Phase 5 beginnt in Woche 10. Vorbereitungen zählen nicht als abgeschlossenes Phasenergebnis.

| Woche | Agentur | Tischlerei | Dritte | Phase |
|---|---|---|---|---|
| 1 | Prototyp-Gerüst und Bildpipeline beginnen; alte Sitemap auswerten und `content/weiterleitungen.csv` (new) anlegen | 15 Projekte auswählen; Zugang zu DNS und alter Seite sowie Betriebsangaben bereitstellen | – | Phase 1 |
| 2 | Formular, Löschjob, Zugriffsschutz und CMS-Anbindung im Prototyp bauen | Einwilligungen einholen und Werkstücke bereitstellen | Fotograf beginnt; Rechtsberatung erhält Auftrag und Anbieterliste | Phase 1 |
| 3 | Prototyp prüfen und Anbieterentscheidung vorbereiten | Stichworte für Startseite, Werkarten und Lehrstellen liefern; Inhaber entscheiden über Anbieter, Budget und Termin | Fotograf arbeitet | Phase 1 |
| 4 | Vorlagen, Startseite, Werkarten und Kontakt bauen | Texte weiterliefern und binnen drei Arbeitstagen Rückmeldung geben | Fotograf beendet Aufnahmen | Phase 2 |
| 5 | Lehrstellen und Bewerbung sowie Entwürfe für Impressum und Datenschutz bauen; Barrierefreiheit prüfen. Nach Abschluss von Schritt 2.1 Galerie- und Filtervorlagen beginnen | Projekttexte vorbereiten und Rechte für Kundendarstellungen klären | Rechtsberatung prüft vorliegende Entwürfe | Phase 2; danach Beginn Phase 3 |
| 6 | Galerie- und Filtervorlagen fertigstellen; deutsche Texte lektorieren und Redaktion beim Einpflegen unterstützen | Bis Ende der Woche alle freigegebenen Startinhalte liefern; **nach Fertigstellung der Vorlagen** 15 Projekte im CMS einpflegen | – | Phase 3 |
| 7 | Galerie und Filter mit eingepflegten Projekten prüfen; Werkstattseite mit Karte fertigstellen | Ergebnisse prüfen und deutsche Kernseiten freigeben | Übersetzer beginnt nach deutscher Freigabe mit Kernseiten | Phase 3 |
| 8 | Weiterleitungen **nur in der Vorschau** einrichten und prüfen; englische Ersatzseiten mit Hinweis prüfen | Eingegangene englische Texte freigeben | Übersetzer liefert Kernseiten, soweit verfügbar | Phase 4 |
| 9 | Verfügbare englische Kernseiten einbauen; Ersatzseiten prüfen; zweistündige Schulung und `docs/redaktion.md` (new) | An Schulung teilnehmen; Redaktion legt einen Entwurf an | Rechtsberatung bestätigt die erforderlichen Prüfungen für den Livegang | Phase 4 |
| 10 | Neuaufbau- und Ausstiegsprüfung sowie Screenreadertests; nach Abnahme Umschaltung, Live-Prüfung und Beobachtung | Inhaber nehmen ab | – | Phase 5 |

Englische Kernseiten sind ein Ziel für Woche 12; Phase 4 verlangt für noch nicht übersetzte Seiten den funktionierenden deutschen Ersatz mit Hinweis, nicht bereits freigegebene Übersetzungen.

### Terminbestimmende Lieferungen

1. **Positiver Entscheidungspunkt Ende Woche 3:** Ohne bestandenen Prototyp und eine Entscheidung der Inhaber werden Budget und Termin nicht zugesagt; Phase 2 beginnt nicht.
2. **Fotos der 15 Projekte bis Ende Woche 4:** Zwei Wochen Puffer bleiben bis zur vollständigen Inhaltslieferung Ende Woche 6.
3. **Freigegebene deutsche Startinhalte bis Ende Woche 6:** Sie ermöglichen die Einpflege nach Fertigstellung der Galerie- und Filtervorlagen. Die Prüfung und Freigabe folgen in Woche 7.
4. **Rechtsbestätigung bis Woche 9:** Dafür müssen die Entwürfe spätestens Ende Woche 5 vorliegen; vier Wochen Prüfzeit sind geschätzt.
5. **Freigaben der Inhaber:** Jeweils binnen drei Arbeitstagen; ausbleibende Entscheidungen gelten nicht als Zustimmung.

Englische Projekttexte und die weiteren 25 Projekte sind nicht Voraussetzung für den Start. Bei Inhaltsverzug gilt die Entscheidungsregel in [Entscheidungen bei Widersprüchen und Engpässen](#entscheidungen-bei-widersprüchen-und-engpässen).

### Terminprüfungen und Freigaben

| Phase | Prüfung am Phasenende; Fehlschlag |
|---|---|
| **Phase 1** | Ende Woche 3 liegen Prototyp-Prüfbericht und Anbieterentscheidung vor. Fehlt ein erforderlicher Nachweis oder wird ein Prüftor verfehlt, gibt es keine Budget- und Terminzusage. |
| **Phase 2** | Die Agentur gleicht bis Woche 5 den Kernseitenstand mit den Lieferungen ab. Fehlender Inhalt oder ein nicht bestandenes Kernseiten-Prüftor verhindert den Abschluss; mit der Galeriearbeit wird erst nach Schritt 2.1 begonnen. |
| **Phase 3** | Ende Woche 7 prüft der Build 15 eingepflegte Projekte mit je 5 bis 12 Bildern sowie Galerie und Filter. Ein fehlendes Projekt, eine falsche Bildzahl oder ein fehlgeschlagener Filtertest verhindert den Abschluss. |
| **Phase 4** | Ende Woche 9 prüft ein Skript alle 60 Altadressen in der Vorschau auf 301 und erreichbares Ziel sowie Ersatzseiten auf Hinweis, Sprachkennzeichnung und `noindex`. Ein Fehler verhindert den Abschluss; öffentlich ist noch nichts umgeschaltet. |
| **Phase 5** | In Woche 10 müssen die Abnahmetests, die schriftliche Rechtsbestätigung und die Abnahme der Inhaber vorliegen. Andernfalls bleiben DNS und alte Seite unverändert. Nach der Umschaltung werden alle 60 Weiterleitungen öffentlich erneut geprüft; ein Fehlschlag löst den vorgesehenen Rückweg aus. |

## Kosten und Aufwand

Alle Beträge sind **Schätzungen ohne Angebote**, netto und ohne Umsatzsteuer. Ob die Tischlerei vorsteuerabzugsberechtigt ist und ob die Grenzen netto oder brutto gelten, ist unbestätigt. R21 setzt 18.000 € für den Bau und 60 € monatlich für den gesamten Betrieb. Der Agentursatz von 95 €/Stunde ist angenommen. Bau und Betrieb werden getrennt bewertet; die Bewertung steht unter [Erfüllung der Anforderungen R1 bis R24](#erfüllung-der-anforderungen-r1-bis-r24) in der Zeile R21 und muss mit diesem Abschnitt übereinstimmen.

### Bau gegen 18.000 €

Der Ansatz wurde gegenüber ursprünglich 175 Stunden um 21 Stunden gekürzt: je acht Stunden in Phase 2 und sieben in Phase 3 durch weniger Gestaltungsvarianten und Feinabstimmung, sechs in Phase 5 durch geringeren Entwurfsaufwand für die Rechtstexte.

| Umfang | Stunden | Schätzung |
|---|---:|---:|
| Phase 1: vertikaler Prototyp | 38 | 3.610 € |
| Phase 2: Vorlagen, Kernseiten, Redaktion, Prüfungen | 44 | 4.180 € |
| Phase 3: Galerie, 15 Projekte, Werkstatt | 23 | 2.185 € |
| Phase 4: Weiterleitungen und Sprachfassungen | 14 | 1.330 € |
| Phase 5: Abnahme, Wiederherstellung, Umschaltung, Übergabe | 22 | 2.090 € |
| Projektleitung zusätzlich | 13 | 1.235 € |
| **Agentur gesamt** | **154** | **14.630 €** |

| Drittleistung | Schätzung |
|---|---:|
| Fotografie: 15 Projekte, Team, Werkstatt (etwa zwei Tage plus Bearbeitung) | 1.800 € |
| Englisch für Kernseiten: etwa 6.000 Wörter zu 0,15 €/Wort | 900 € |
| Rechtsprüfung: Spanne 600–1.200 €, Mittelwert | 900 € |
| **Dritte gesamt** | **3.600 €** |

**Bauprognose: 18.230 €, also 230 € über dem Budget.** Bei 600 € Rechtsprüfung wären es 17.930 € (70 € Reserve), bei 1.200 € 18.530 €. Fotoumfang und Einpflege der 15 Projekte in den angesetzten Stunden sind nicht belegt. Nicht eingerechnet sind Eigenzeit der Tischlerei, Einpflege und Übersetzung der 25 Nachlieferprojekte sowie ein externes Barrierefreiheitsgutachten. Die Drittleistungen zählen vorsorglich zum Baubudget (A3); Beauftragung und Abgrenzung sind offen.

**Bewertung Bau:** R21 ist beim Bau nach heutiger Schätzung **nicht eingehalten** (+230 €).

**Empfehlung:** Bis Ende Phase 1 Angebote einholen und neu schätzen. Reicht der Leistungsumfang nachweislich, können etwa drei Stunden Feinabstimmung in Phase 3 entfallen (285 € gespart, bei mittlerer Rechtsschätzung 55 € Reserve). Sonst Umfang oder Budget ausdrücklich ändern; eine Erhöhung um etwa 600 € ist eine Verhandlungsgröße, keine Reserve. Ohne tragfähige Prognose keine Bauzusage.

### Betrieb gegen 60 € monatlich

| Posten | Schätzung je Monat |
|---|---:|
| EU-Hosting, CDN, Builds, Formularfunktion | 15 € |
| Gehostetes Git-CMS | 0–10 € |
| Formularspeicher, Löschjob, Zugriffsschutz | 8 € |
| Zweiter EU-Speicher für Sicherungen | 4 € |
| Personenfreie Statistik | 0–9 € |
| Domain | 2 € |
| Betreuungspauschale, **nur bei verbindlichem Angebot** | höchstens 12 € |
| **Summe** | **41–60 €** |

Dienstansätze, auch eine etwa enthaltene Mailzustellung, sind unbestätigt; Mehrkosten für Mail, Datenverkehr, Speicher, Steuern oder Mindestlaufzeiten kommen bei der Anbieterprüfung hinzu. Kostenloser CMS-Tarif und enthaltene Statistik sind Ziele, keine Zusagen.

Zwölf Euro entsprechen bei 95 €/Stunde rund acht Minuten und decken **nicht** die in [Betrieb, Backup und Ausstieg](#betrieb-backup-und-ausstieg) geschätzten 60 Minuten. Eine voll bezahlte Stunde ergäbe **124–143 € monatlich**. Ob der Bedarf auf acht Minuten sinken kann, ist nicht belegt.

**Empfehlung:** Bis Ende Phase 1 ein Angebot für höchstens 12 € mit klaren Aufgaben und Reaktionszeiten einholen. Ohne dieses Angebot wird keine Pauschale unterstellt und keine Betriebszusage gegeben; die Inhaber entscheiden dann über weniger Umfang oder eine bezifferte Änderung von R20 oder R21.

### R21-Bewertung

| Fall | Ergebnis |
|---|---|
| Bau | 18.230 €, über dem Budget; nicht erfüllt |
| Betrieb mit Pauschale bis 12 € | 41–60 €, rechnerisch im Limit, ungesichert; keine Zusage |
| Betrieb mit voll bezahlter Stunde | 124–143 €, über dem Limit; nur Obergrenze nach R20, keine Pflichtmenge |

### Kostentore

Vor jedem weiteren kostenpflichtigen Umfang werden Ist-Kosten, gebundene Beträge und Restprognose geprüft; ein Fehlschlag erfordert eine dokumentierte Entscheidung der Inhaber.

- **Phase 1:** Schriftliche Angebote für Drittleistungen, Dienste und Betreuung liegen vor. Das Tor scheitert bei fehlendem Nachweis oder wenn die Prognose 18.000 € Bau oder 60 € monatlich übersteigt.
- **Phase 2:** Ist-Stunden gegen 82 Stunden für Phase 1 und 2 plus angefallene Projektleitung prüfen. Das Tor scheitert, wenn ohne beschlossene Änderung mehr als 154 Agenturstunden oder 18.000 € prognostiziert werden.
- **Phase 3:** Aufwand der Projekte und gemessenen Dienstverbrauch hochrechnen; Überschreitung der fortgeschriebenen Bau- oder Monatsgrenze lässt das Tor scheitern.
- **Phase 4:** Beauftragte Drittleistungen, Reststunden und Dienstangebote abgleichen; eine Schlussprognose über 18.000 € oder ein nicht belegter Betriebsbetrag lässt das Tor scheitern.
- **Phase 5:** Schlussabrechnung und verbindliche Betriebsangebote gegen beide Grenzen prüfen; Abweichungen sind vor Freigabe schriftlich zu entscheiden. Danach wird die erste Monatsrechnung mit der Prognose verglichen.

## Erfüllung der Anforderungen R1 bis R24

Die Tabelle ordnet jede Anforderung dem geplanten Ergebnis und dem maßgeblichen Prüfschritt zu. **Bedingt** bedeutet: Die Umsetzung ist vorgesehen, aber noch nicht nachgewiesen. Die ausführbaren Prüfungen stehen in [Phasen und Schritte](#phasen-und-schritte), die Kostenschätzung in [Kosten und Aufwand](#kosten-und-aufwand).

| Nr. | Umsetzung und maßgebliche Prüfung | Phase | Status |
|---|---|---|---|
| R1 | Einstieg für Privatkunden über Werkartenseiten und Anfrageweg. Prüfung: Kernseiten und Kontaktweg in der Vorschau abrufen. | Phase 2 | Bedingt |
| R2 | Einstieg für Architekten und Bauträger mit Wegen zu Galerie und Kontakt. Prüfung: Links und Zielseiten abrufen. | Phase 2 und 3 | Bedingt |
| R3 | Einstieg für Bewerbende und Lehrstellenseite für zwei Lehrstellen jährlich. Prüfung: Seite und Bewerbungsweg abrufen. | Phase 2 | Bedingt |
| R4 | Vier Werkartenseiten mit Fotos und Kurztext. Prüfung: Build und Sichtprüfung aller vier Seiten; fehlender Inhalt lässt die Abnahme scheitern. | Phase 2 | Bedingt |
| R5 | Projekte mit fünf bis zwölf Fotos, Jahr, Materialien und Text; Filterseiten nach Werkart oder Holz. Prüfung: Projektfelder, Bildanzahl und beide Filterarten prüfen. | Phase 3 | **Teilweise:** 15 statt 40 Projekte zum Start, weitere 25 bis Ende Woche 32 geplant. Kombinierte Filter fehlen dauerhaft, soweit R5 sie verlangt. |
| R6 | Werkstatt- und Teamseite mit Öffnungszeiten, Textadresse und eigener Karte. Prüfung: Angaben, Karte und Link gegen die freigegebenen Betriebsdaten prüfen. | Phase 3 | Bedingt; eine interaktive Karte ist nicht verlangt. |
| R7 | Lehrstellenseite mit Weg zum Bewerbungsformular für Name, E-Mail, Telefon, Brief und PDF bis 5 MB. Prüfung: gültige und ungültige Testbewerbung einschließlich PDF-Grenze absenden. | Phase 1 und 2 | Bedingt |
| R8 | Kontaktseite mit Weg zum Formular für Name, E-Mail, Telefon, Werkart, Text und bis zu drei Fotos oder Pläne. Prüfung: Zustellung und Dateigrenzen mit Testanfragen prüfen. | Phase 1 und 2 | Bedingt |
| R9 | Deutsche und englische Adressen; fehlende Übersetzung erscheint auf Deutsch mit englischem Hinweis. Prüfung: freigegebene Übersetzung und Ersatzseite samt Sprachkennzeichnung abrufen. | Phase 2 und 4 | Bedingt; das Nachreichen englischer Texte ist nach R9 zulässig. |
| R10 | Zwei Beschäftigte bearbeiten Inhalte und Telefonfotos im Browser; der Build erzeugt die Bildgrößen. Prüfung: Upload eines Originals bis 12 MB und Veröffentlichung nach Vorschau ohne Hilfe; HEIC im Prototyp. | Phase 1 und 2 | Bedingt |
| R11 | Geschützte Entwurfsvorschau, Veröffentlichung per Webhook. Prüfung: Vorschau eines Entwurfs und drei Veröffentlichungen jeweils unter fünf Minuten. | Phase 1 und 2 | Bedingt; eine gemeinsame Vorschau ist zulässig, wenn jeder Entwurf vor Veröffentlichung prüfbar ist. |
| R12 | Git-Historie für mindestens 90 Tage; Rücknahme durch die externe Person. Prüfung: ältere Version wiederherstellen und öffentlichen Zustand vergleichen. | Phase 1 und 5 | Bedingt; eigenständige Rücknahme durch die Redaktion ist nicht zugesagt. |
| R13 | Responsive Bildvarianten und statische Seiten. Prüfung: LCP unter 2,5 s und Galerie-Erstaufruf unter 1,5 MB mit realistischen Inhalten messen. | Phase 1, 3 und 5 | Bedingt bis zu bestandenen Messungen |
| R14 | WCAG 2.2 AA als Ziel; automatische, Tastatur- und Screenreaderprüfungen. Prüfung: Verstöße dokumentieren und vor Abnahme beheben; Werkzeuge allein belegen keine Konformität. | Phase 2 bis 5 | Bedingt bis zur Abnahme |
| R15 | Seitentitel, Beschreibungen, Strukturdaten und Sitemap. Prüfung: Build auf fehlende Pflichtdaten; Sitemap und Strukturdaten kontrollieren. | Phase 2 | Bedingt |
| R16 | Zuordnung der alten Adressen auf passende neue Ziele. Prüfung: alle 60 tatsächlichen Adressen führen per HTTP mit 301 auf ein erreichbares Ziel. | Phase 4 | Bedingt; die echte Adressliste fehlt noch. |
| R17 | EU-Verarbeitung, keine einwilligungspflichtigen Cookies, nur anonym aggregierte Statistik. Prüfung: Dienst- und Unterauftragnehmernachweise; Cookies und Ressourcen von Seiten und Formularen. | Phase 1 und 2 | Bedingt; Anbieter und Verarbeitung sind noch nicht belegt. |
| R18 | Anfragen gehen per E-Mail ans Büro; Bewerbungen liegen getrennt, die Büromail enthält Hinweis und geschützten Link. Prüfung: Testnachrichten, Zugriffsschutz, Löschlauf und bereinigte Wiederherstellung. | Phase 1 und 5 | **Teilweise, drei Abweichungen:** (1) Die vollständige Bewerbung wird nicht per E-Mail übermittelt. (2) Der tägliche Löschlauf kann aktive Daten bis zum nächsten Lauf, also bis zu einem Tag über sechs Monate hinaus, vorhalten. Bei mehr als 20 % fälligen Einträgen warnt der Lauf, löscht aber ohne Abbruch. (3) Backupkopien können bis zu 35 Tage länger bestehen. Mailkopien und Schutz vor unberechtigtem Zugriff müssen vor Livegang nachgewiesen sein. Details in [Recht und Daten](#recht-und-daten). |
| R19 | Impressum und Datenschutz rechtlich geprüft; Spam-Schutz durch Honeypot und Zeitprüfung ohne Drittanbieter außerhalb der EU. Prüfung: Freigaben J1 und J2 sowie Spam-Tests liegen vor. | Phase 1, 2 und 5 | Bedingt |
| R20 | Gehostete Dienste statt eigenem Server; Fremdhilfe höchstens eine Stunde monatlich. Prüfung: Übergabe und Betriebsabläufe testen, tatsächliche Zeiten erfassen. | Phase 5 | Bedingt; der Aufwand ist eine Schätzung. |
| R21 | Bau und Betrieb getrennt gegen die jeweilige Grenze bewerten. Prüfung: Preise aller Dienste und der Betreuung im Prototyp belegen und summieren. | Phase 1 | **Bau: nicht eingehalten** – Prognose 18.230 € gegen 18.000 €, Überschreitung 230 €; ohne Kürzung oder Beschluss der Inhaber keine Zusage. **Betrieb: bedingt, ungesichert** – Schätzung 41–60 € liegt rechnerisch im Limit, ist aber nicht belegt; mit einer voll bezahlten Betreuungsstunde wären es 124–143 € und damit über 60 €. Empfehlung: Betreuung höchstens 12 € monatlich oder geringerer Umfang; siehe [Offene Entscheidungen und Empfehlungen](#offene-entscheidungen-und-empfehlungen). Eine Reserve von 10 % wird nicht behauptet. |
| R22 | Tägliche Sicherungen, exportierbare Inhalte und Originalfotos. Prüfung: Neuaufbau auf leerem Konto, Wiederherstellung und Export; länger als ein Arbeitstag oder fehlende Daten lassen die Prüfung scheitern. | Phase 1 und 5 | Bedingt; die längere Vorhaltung von Formular-Backups ist die Abweichung 3 unter R18. |
| R23 | Livegang in zehn Wochen mit 15 Projekten. Prüfung: Phase-5-Freigabe und öffentlicher Abruf bis Ende Woche 10. | Phase 1 bis 5 | Bedingt durch Prototyp, Inhalte und Freigaben; bei Verzug gilt die Regel in [Entscheidungen bei Widersprüchen und Engpässen](#entscheidungen-bei-widersprüchen-und-engpässen). |
| R24 | Kein Shop, keine Preise, kein Kundenlogin, Newsletter oder Chat. Prüfung: Seitenbaum und Funktionsumfang gegen die Ausschlüsse prüfen. | Phase 2 und 5 | Bedingt bis zur Abnahme; bewusst weggelassen. |

Die wesentlichen Abweichungen sind **R5, R18 und der Baupreis bei R21**. Der Betrieb bei R21 ist offen, nicht überschritten. Die übrigen Punkte sind Planungszusagen, keine Nachweise. Scheitert ein Prüftor, wird der Status nicht als erfüllt ausgegeben.

## Offene Entscheidungen und Empfehlungen

Dieser Abschnitt nennt die noch benötigten Entscheidungen. Empfehlungen gelten **nicht durch Schweigen als angenommen**. Die Inhaber geben Entscheidungen ausdrücklich frei; insbesondere Änderungen an Kosten, Terminen oder Datenschutz sowie die dokumentierten Abweichungen von R18 benötigen ihre schriftliche Zustimmung. Ohne Freigabe gilt A6: Termin und weiteres Vorgehen werden gemeinsam angepasst. Annahmen und Rückfallregeln stehen in [Ziel, Umfang und Annahmen](#ziel-umfang-und-annahmen) und [Entscheidungen bei Widersprüchen und Engpässen](#entscheidungen-bei-widersprüchen-und-engpässen).

### Entscheidungen

| Nr. | Offen | Empfehlung | Entscheidung und Frist |
|---|---|---|---|
| O1 | CMS | EU-gehostetes Git-CMS mit Browservorschau, 90-Tage-Verlauf und Export; nur nach bestandener Anbieterprüfung wählen. | Inhaber auf Vorschlag der Agentur; Ende Phase 1 |
| O2 | Hosting und CDN | EU-Hosting mit geschützter Vorschau, Webhook-Build und geprüften Weiterleitungen; Dienste möglichst bündeln, aber nicht zulasten der Muss-Kriterien. | Inhaber auf Vorschlag der Agentur; Ende Phase 1 |
| O3 | Formulare | EU-Serverless-Funktion `functions/submit.js` (new); ein fertiger EU-Dienst ist gleichwertig, wenn er alle Schutz-, Speicher- und Löschanforderungen nachweislich erfüllt. | Inhaber auf Vorschlag der Agentur; Ende Phase 1 |
| O4 | Fotografie | Regionalen Möbel- und Innenraumfotografen zum Festpreis für 15 Projekte mit je 5 bis 12 Bildern und geklärten Nutzungsrechten beauftragen. | Inhaber; Angebot Ende Woche 1, Auftrag vor Woche 2 |
| O5 | Übersetzung | Fachübersetzer Deutsch–Englisch mit Holz- und Bauvokabular nach deutscher Freigabe einsetzen. | Inhaber; Angebot und Auftrag bis Woche 6 |
| O6 | Betriebsangaben | Bestätigte Kontaktdaten, Öffnungszeiten und rechtliche Unternehmensangaben für `content/einstellungen.json` (new) liefern; keine Beispiele veröffentlichen. | Inhaber; Ende Woche 2 |
| O7 | Rechtsprüfung | Wirtschaftskammer oder Rechtsberatung anfragen und ein Angebot für die Prüfung vor Livegang einholen. | Inhaber; Anfrage Woche 2, Prüfung vor Phase 5 |
| O8 | Statistik | Nur eine nachweislich anonyme, serverseitige Auswertung ohne Skript wählen; andernfalls zunächst keine Statistik einsetzen. | Inhaber auf Vorschlag der Agentur; Ende Phase 1 |
| O9 | Datenschutz und R18 | Rechtsberatung zu Datenschutzbeauftragtem, Postfach- und Löschregeln einholen; die in [Recht und Daten](#recht-und-daten) benannten R18-Abweichungen ausdrücklich zur Freigabe vorlegen. | Rechtsberatung empfiehlt, Inhaber entscheiden schriftlich; vor Phase 5 |
| **O10** | **Bau- und Betriebsbudget, Betreuung** | Nach Prototyp alle Bauleistungen einschließlich angesetzter Drittleistungen gegen 18.000 € und alle laufenden Kosten einschließlich Fremdhilfe gegen 60 €/Monat prüfen. Betreuungspauschale höchstens 12 €/Monat oder geringeren Umfang empfehlen; keine unbelegte Zusage machen. | Inhaber auf Kostenaufstellung der Agentur; Ende Phase 1 |
| O11 | Englische Kernseiten | Woche 12 als nachgelagertes Inhaltsziel führen, nicht als Livegangstor; fehlende Übersetzungen bleiben gekennzeichnete deutsche Ersatzseiten. | Inhaber; Auftrag nach O5, Stand in Woche 12 prüfen |

Für **O1 bis O3 und O8** dokumentiert die Agentur Kandidaten, Verträge, Verarbeitungsorte, technische Nachweise und Preise gemäß [Architektur und Werkzeuge](#architektur-und-werkzeuge). GitHub Pages mit Netlify CMS ist ohne diese Nachweise keine gewählte Lösung. Besteht keine Kombination die Muss-Kriterien oder überschreitet sie die Betriebsgrenze, gilt die Rückfallregel E5.

Für **O10** sind Preise und Arbeitszeiten bis zu Angeboten und Prototypergebnis Schätzungen. Reicht die empfohlene Betreuungspauschale nicht für den tatsächlich vereinbarten Umfang, wird sie nicht stillschweigend beauftragt; die Inhaber entscheiden über eine ausdrücklich bezifferte Änderung. Auch eine Erhöhung der Grenzen oder eine Terminverschiebung bedarf ihrer ausdrücklichen Freigabe.

### Prüfung nach Phase

- **Phase 1:** O1 bis O3, O8 und O10 sind anhand von Belegen und Kostenaufstellung entschieden. Fehlt ein Muss-Nachweis, scheidet der Kandidat aus; ohne passende Kombination und ausdrückliche Budgetfreigabe gibt es keine verbindliche Bau- und Terminzusage.
- **Phase 2:** Bestätigte Angaben zu O6 und schriftliche Angebote zu O4, O5 und O7 liegen vor. Leere Pflichtangaben lassen den Build scheitern; fehlende Angebote werden zur Entscheidung vorgelegt.
- **Phase 3:** Die Fotos und übrigen freigegebenen Inhalte für 15 Projekte liegen bis Ende Woche 6 vor. Andernfalls entscheiden die Inhaber ausdrücklich nach der Inhaltsverzugsregel; ein Start mit weniger Projekten ist nicht stillschweigend freigegeben.
- **Phase 4:** Ein Test jeder englischen Adresse scheitert, wenn weder eine freigegebene englische Fassung noch eine korrekt gekennzeichnete deutsche Ersatzseite mit `noindex` und Canonical-Link vorliegt. O5 muss beauftragt sein; der Übersetzungsstand von O11 wird berichtet, ist aber kein Tor.
- **Phase 5:** Die Nachweise zu J1, J2, J4, J5 und J8 und die schriftliche Entscheidung zu O9 liegen vor; andernfalls kein Livegang. O11 wird im Übergabeprotokoll festgehalten und in Woche 12 erneut geprüft.

## Mockup

Das Mockup zeigt die deutsche Startseite `/`. Die beschrifteten Flächen stehen für Projektfotos; Projekttitel und Angaben sind Entwurfsbeispiele. Öffnungszeiten, Anschrift und Telefon sind Beispiele und im Fuß ausdrücklich als „zu bestätigen“ gekennzeichnet (Annahme A5 in [Ziel, Umfang und Annahmen](#ziel-umfang-und-annahmen)). Sie stehen später nur in `content/einstellungen.json` (new) und werden von der Tischlerei geliefert und geprüft, vor der Veröffentlichung. Das Werkartenmenü ist ohne JavaScript bedienbar; die Werkarten sind zusätzlich im Fuß verlinkt.

**Größe:** Der HTML-Block ist rund 11 kB groß (Schätzung, Grenze 12 kB). Die Prüfung misst die Bytes des Blocks und schlägt bei mehr als 12 288 Bytes fehl.

**Prüfung in Phase 2:** Den HTML-Block als Datei öffnen und bei 320 px Breite sowie mit Tastatur prüfen. Die Prüfung scheitert, wenn das Menü nicht bedienbar ist, Fokus oder Inhalt abgeschnitten werden, CSS außerhalb des einzigen `<style>`-Elements steht, ein `<script>`, eine externe Adresse oder mehr als 12 288 Bytes vorkommen. Die gebaute Startseite wird zusätzlich nach [Qualität: Ladezeit und Barrierefreiheit](#qualität-ladezeit-und-barrierefreiheit) geprüft.

```html
<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Tischlerei Lindenhof – Möbel und Innenausbau nach Maß</title>
<meta name="description" content="Küchen, Möbel, Innenausbau und Restaurierung aus der Tischlerei Lindenhof in Oberösterreich.">
<style>
:root{--holz:#50331c;--hell:#f6f0e6;--text:#241b13;--gruen:#285336}
*{box-sizing:border-box}
body{margin:0;font:1.0625rem/1.55 Georgia,serif;color:var(--text);background:var(--hell)}
a{color:var(--gruen)}
a:focus-visible,summary:focus-visible{outline:3px solid #b35a00;outline-offset:2px}
.skip{position:absolute;left:-9999px}
.skip:focus{left:8px;top:8px;background:#fff;padding:8px;z-index:2}
.w{max-width:64rem;margin:auto;padding:0 1rem}
header{background:var(--holz);color:#fff}
header a{color:#fff}
.top{display:flex;flex-wrap:wrap;gap:.5rem 1.5rem;align-items:center;justify-content:space-between;padding:.75rem 0}
.logo{font-size:1.4rem;font-weight:bold;text-decoration:none}
nav ul{list-style:none;margin:0;padding:0}
.haupt>ul{display:flex;flex-wrap:wrap;gap:.25rem 1rem;align-items:flex-start}
.haupt a,.haupt summary,.sprache a{display:inline-block;min-height:44px;padding:.55rem .25rem}
.haupt summary{cursor:pointer}
.haupt details ul{padding-left:1rem}
.sprache{font-size:.95rem}
.hero{padding:2.5rem 0 1.5rem}
h1{font-size:2rem;line-height:1.2;margin:0 0 .5rem}
h2{font-size:1.5rem;margin:2.5rem 0 .75rem;color:var(--holz)}
.ein,.raster,.schritte{display:grid;gap:1rem;grid-template-columns:repeat(auto-fit,minmax(min(100%,14rem),1fr))}
.ein{margin-top:1.5rem}
.karte{background:#fff;border:1px solid #d8cbb6;padding:1rem}
.karte h2,.karte h3{margin:.2rem 0}
.knopf{display:inline-block;min-height:44px;padding:.6rem 1.1rem;background:var(--gruen);color:#fff;text-decoration:none;font-weight:bold}
.raster,.schritte{list-style:none;padding:0}
figure{margin:0}
figcaption{font-size:.95rem}
.bild{display:flex;align-items:center;justify-content:center;min-height:11rem;padding:1rem;text-align:center;background:#d9c7a8;color:#3b2a18}
.bild.hellgruen{background:#c9d3bd;color:#22331f}
.bild.rosa{background:#d6c0b5;color:#3a2118}
.schritte{counter-reset:s}
.schritte li{counter-increment:s;background:#fff;padding:1rem;border-left:5px solid var(--gruen)}
.schritte li::before{content:counter(s) ". ";font-weight:bold}
.lehre{background:var(--holz);color:#fff;padding:1.5rem;margin-top:2.5rem}
.lehre h2{color:#fff;margin-top:0}
.lehre .knopf{background:#fff;color:var(--holz)}
footer{background:#2b2118;color:#fff;margin-top:2.5rem;padding:1.5rem 0}
footer a{color:#fff}
footer .spalten{display:grid;gap:1.5rem;grid-template-columns:repeat(auto-fit,minmax(min(100%,14rem),1fr))}
footer h2{color:#fff;font-size:1.1rem;margin:0 0 .5rem}
footer ul{list-style:none;margin:0;padding:0}
footer nav a{display:inline-block;min-height:44px;padding:.55rem 0}
.hinweis{font-size:.9rem;color:#eadfc9}
</style>
</head>
<body>
<a class="skip" href="#inhalt">Zum Inhalt springen</a>
<header>
<div class="w top">
<a class="logo" href="/">Tischlerei Lindenhof</a>
<nav class="haupt" aria-label="Hauptnavigation">
<ul>
<li>
<details>
<summary>Arbeiten</summary>
<ul>
<li><a href="/kueche/">Küchen</a></li>
<li><a href="/wohnen/">Wohnen</a></li>
<li><a href="/buero/">Büro</a></li>
<li><a href="/restaurierung/">Restaurierung</a></li>
</ul>
</details>
</li>
<li><a href="/galerie/">Galerie</a></li>
<li><a href="/werkstatt/">Werkstatt</a></li>
<li><a href="/lehrstellen/">Lehrstellen</a></li>
<li><a href="/kontakt/">Kontakt</a></li>
</ul>
</nav>
<nav class="sprache" aria-label="Sprache">
<a href="/" lang="de" aria-current="page">Deutsch</a> ·
<a href="/en/" lang="en" hreflang="en">English</a>
</nav>
</div>
</header>
<main id="inhalt">
<div class="w">
<section class="hero">
<h1>Möbel und Innenausbau, die zu Ihrem Haus passen</h1>
<p>In unserer Werkstatt in Oberösterreich entstehen Küchen, Schränke, Tische und Einrichtungen nach Maß. Wir arbeiten für Menschen, die Holz und sorgfältiges Handwerk schätzen.</p>
<div class="ein">
<div class="karte">
<h2>Für Ihr Zuhause</h2>
<p>Küche, Garderobe oder Esstisch? Erzählen Sie uns, was Sie brauchen.</p>
<a href="/kontakt/">Anfrage stellen</a>
</div>
<div class="karte">
<h2>Für Architektur und Bau</h2>
<p>Sie planen einen Innenausbau? Sprechen wir über Räume, Materialien und Ausführung.</p>
<a href="/kontakt/">Projekt besprechen</a>
</div>
<div class="karte">
<h2>Für Lehrlinge</h2>
<p>Wir nehmen jedes Jahr zwei Lehrlinge auf.</p>
<a href="/lehrstellen/">Zu den Lehrstellen</a>
</div>
</div>
</section>

<section aria-labelledby="arten">
<h2 id="arten">Was wir bauen</h2>
<ul class="raster">
<li class="karte"><h3><a href="/kueche/">Küchen</a></h3><p>Fronten, Arbeitsflächen und Stauraum, passend zum Raum.</p></li>
<li class="karte"><h3><a href="/wohnen/">Wohnen</a></h3><p>Schränke, Tische und Regale für Räume mit Ecken und Nischen.</p></li>
<li class="karte"><h3><a href="/buero/">Büro</a></h3><p>Einrichtungen für Empfang, Arbeitsplatz und Besprechung.</p></li>
<li class="karte"><h3><a href="/restaurierung/">Restaurierung</a></h3><p>Möbel und Holzarbeiten, die erhalten bleiben sollen.</p></li>
</ul>
</section>

<section aria-labelledby="galerie">
<h2 id="galerie">Aus der Werkstatt</h2>
<ul class="raster">
<li><figure>
<div class="bild">Foto: Küche in Eiche</div>
<figcaption><a href="/galerie/">Eichenküche mit Insel</a>, 2023, Eiche geölt</figcaption>
</figure></li>
<li><figure>
<div class="bild hellgruen">Foto: Schrank unter der Schräge</div>
<figcaption><a href="/galerie/">Schrank unter der Schräge</a>, 2022, Fichte, weiß lasiert</figcaption>
</figure></li>
<li><figure>
<div class="bild rosa">Foto: restaurierte Haustür</div>
<figcaption><a href="/galerie/">Restaurierte Haustür</a>, 2024, Lärche</figcaption>
</figure></li>
</ul>
<p>Nach Art der Arbeit: <a href="/galerie/werkart/kueche/">Küchen</a>, <a href="/galerie/werkart/wohnen/">Wohnen</a>, <a href="/galerie/werkart/buero/">Büro</a>, <a href="/galerie/werkart/restaurierung/">Restaurierung</a>.</p>
<p>Nach Holz: <a href="/galerie/holz/eiche/">Eiche</a>, <a href="/galerie/holz/laerche/">Lärche</a>, <a href="/galerie/holz/fichte/">Fichte</a>.</p>
<p><a class="knopf" href="/galerie/">Alle Projekte ansehen</a></p>
</section>

<section aria-labelledby="weg">
<h2 id="weg">So kommt Ihre Anfrage zu uns</h2>
<ol class="schritte">
<li><strong>Anfrage schicken.</strong> Beschreiben Sie kurz Ihr Vorhaben; Fotos oder Pläne können Sie anhängen.</li>
<li><strong>Ins Gespräch kommen.</strong> Wir besprechen mit Ihnen den Raum und Ihre Wünsche.</li>
<li><strong>Planen und bauen.</strong> Aus den Ideen wird ein Werkstück für Ihren Raum.</li>
</ol>
<p><a class="knopf" href="/kontakt/">Zur Anfrage</a></p>
</section>

<section class="lehre" aria-labelledby="lehre">
<h2 id="lehre">Lehre als Tischlerin oder Tischler</h2>
<p>Du arbeitest gern mit Holz und möchtest ein Handwerk lernen? Wir nehmen jedes Jahr zwei Lehrlinge auf. Auf der Lehrstellenseite erfährst du, wie du dich mit einem Brief und einer PDF-Datei bewirbst.</p>
<a class="knopf" href="/lehrstellen/">Mehr zur Lehre</a>
</section>
</div>
</main>
<footer>
<div class="w spalten">
<div>
<h2>Tischlerei Lindenhof</h2>
<p>Beispielstraße 1, 4000 Beispielort, Oberösterreich<br>Tel. +43 7xx xxx xxx</p>
<p class="hinweis">Angaben zu bestätigen.</p>
<p><a href="/werkstatt/">Werkstatt, Team und Anfahrt</a></p>
</div>
<div>
<h2>Öffnungszeiten</h2>
<ul>
<li>Montag bis Donnerstag: 7:00–12:00 und 13:00–17:00</li>
<li>Freitag: 7:00–12:00</li>
<li>Samstag und Sonntag: geschlossen</li>
</ul>
<p class="hinweis">Beispielzeiten, zu bestätigen.</p>
</div>
<nav aria-label="Werkarten">
<h2>Arbeiten</h2>
<ul>
<li><a href="/kueche/">Küchen</a></li>
<li><a href="/wohnen/">Wohnen</a></li>
<li><a href="/buero/">Büro</a></li>
<li><a href="/restaurierung/">Restaurierung</a></li>
</ul>
</nav>
<nav aria-label="Rechtliches">
<h2>Rechtliches</h2>
<ul>
<li><a href="/impressum/">Impressum</a></li>
<li><a href="/datenschutz/">Datenschutz</a></li>
</ul>
</nav>
</div>
</footer>
</body>
</html>
```

---

<!-- appendix: generated by codemode-forum, not written by a model -->

## Anhang: Wie dieser Plan entstand

Erzeugt von codemode-forum am 2026-11-23 aus den Einträgen des Laufs. Kein Modell hat diesen Anhang geschrieben.

### Auftrag

> Plane eine Website nach den Anforderungen im hochgeladenen Dokument (website-requirements.md). Der Plan sagt, was womit gebaut wird, in welchen Schritten und in welcher Reihenfolge, wer was tut, was Bau und Betrieb kosten, und wie jede Anforderung (R1 bis R24) erfüllt wird oder warum nicht. Wo sich Anforderungen widersprechen oder nicht alle in das Budget und die zehn Wochen passen: sag es und entscheide. Nenne die Risiken und was offen bleibt.
>
> Das Ergebnis ist zugleich ein Mockup der Website. Ein Abschnitt mit dem Titel „Mockup“ enthält die Startseite als einen einzigen HTML-Codeblock (```html … ```), so wie sie nach diesem Plan aussehen wird: Kopf mit Navigation und Sprachwahl, die Arten der Arbeit, eine Auswahl aus der Galerie, der Weg zur Anfrage, die Lehrstellen, Fußzeile mit Öffnungszeiten, Impressum und Datenschutz. Die Texte der Seite sind deutsch und klingen nach der Tischlerei, nicht nach Platzhaltern. Das HTML ist in sich geschlossen: CSS nur in einem <style>-Element, kein JavaScript, keine Schriften, Bilder oder Adressen von außen (Fotos als beschriftete Flächen oder als inline-SVG), höchstens 12 kB. Es folgt den Entscheidungen des Plans (Seitenstruktur, Sprachen, Barrierefreiheit, Ladezeit).
>
> Der ganze Plan hat höchstens 60 kB: schreibe knapp und wiederhole nichts, was ein anderer Abschnitt schon sagt.

Kriterien, an denen der Plan gemessen wurde:

1. The plan answers the brief and names what it leaves out.
2. Every step says what changes, where (files, modules, formats), and in which order.
3. Dependencies between steps are named, and no step needs a later one.
4. Every phase ends runnable and has a check that can fail.
5. Risks and the way back are named for the steps that change stored data or shared servers.
6. Open decisions are listed with a recommendation each, not hidden in the text.
7. Effort and cost are estimated where the sources allow it, and marked as a guess where they do not.
8. Der Abschnitt „Mockup“ enthält die Startseite als ein in sich geschlossenes HTML (ein ```html-Block, kein JavaScript, nichts von außen, höchstens 12 kB), das zu den Entscheidungen des Plans passt.

### Quellen

- 1 hochgeladenes Dokument (2985 Bytes), nur lesend

### Modelle

- M1: anthropic/claude-sonnet-5-5
- M2: openrouter/mistralai/codestral-2508
- M3: openai/gpt-6.1-terra

### Ergebnis

Tisch A, Fassung 40: das Ergebnis des Laufs mit beiden Tischen.

Arbeitsweise: Tisch A: Die Modelle sind abwechselnd am Zug.

Beide Tische haben gleichzeitig am Auftrag gearbeitet.
Basis des Ergebnisses ist das Dokument von Tisch A: 2 von 3 Modellen zogen es im Blindvergleich vor.
Gemeinsame Schlussrunde: 2 von 4 Punkten des anderen Dokuments übernommen; ihre Abstimmung scheiterte, die Basis bleibt das Ergebnis.

- Tisch A: 5 Runden, 2422099 Tokens, $4.9142, nicht einig
- Tisch B: 0 Runden, 325792 Tokens, $0.5642, nicht einig

- M1 (anthropic/claude-sonnet-5-5), 1: X beantwortet den Auftrag vollständig und nennt Ausschlüsse (R24) sowie die Entscheidungen bei Widersprüchen (E1–E5). Y hat Lücken: Der Abschnitt „Mockup“ steht dort mehrfach, auch in einem Betriebsabschnitt, und die Kosten sind Pauschalen.
- M1 (anthropic/claude-sonnet-5-5), 2: X nennt bei den Schritten Änderung, Ort (Dateien, Formate) und Reihenfolge in Tabellen mit Voraussetzungen. Y nennt Dateien, bleibt bei Kosten und Anbietern aber vage.
- M3 (openai/gpt-6.1-terra), 1: X behandelt R1–R24 einzeln und kennzeichnet die Abweichungen bei Galerie, Löschung, Bewerbungszustellung und Baukosten. Y enthält ebenfalls eine Matrix, widerspricht ihr aber unter anderem bei Anbieterwahl, Kosten und Rückfallumfang.
- M3 (openai/gpt-6.1-terra), 2: Die nummerierten Schritte benennen Änderungen, Dateien, Voraussetzungen und Zuständigkeiten. Y nennt Dateien und Rollen ebenfalls, verteilt aber teils widersprüchliche Umsetzungsangaben über mehrere Abschnitte.

### Vom anderen Tisch übernommene Abschnitte

- „Qualität: Ladezeit und Barrierefreiheit“: aus table B, version 18, section "Barrierefreiheit, Ladezeit und Suchmaschinen"; table B, version 18, section "Barrierefreiheit, Ladezeit und Suchmaschinen"

### Entscheidungen des Tischs

- Statischer Seitenbau (Generator) mit gehostetem, EU-basiertem Git-/Headless-CMS in der Browseroberfläche statt eigenem Server; das erfüllt R20, R11 (Neubau per Webhook in unter 5 Minuten) und R12 (Git-Historie, 90 Tage); Bildgrößen erzeugt der Build. (dafür: M1, M3; von 3)
- Formulare über einen kleinen EU-Dienst oder eine Serverless-Funktion in der EU mit Honeypot und Zeitprüfung statt Captcha. Speicherung 6 Monate mit automatischer Löschung, Bewerbungen nur für die beiden Inhaber lesbar (R18/R19). (dafür: M1, M3, M2; von 3)
- We should prioritize the development of the core pages (homepage, work types, gallery, apprenticeships, contact) first, as they address the most critical requirements (R1-R9, R15, R17, R18, R20, R21, R24). The remaining pages and features can be developed in subsequent phases. This approach ensures that the website is functional and meets the basic requirements within the given timeframe and budget. (dafür: M2, M1; dagegen: M3; von 3)
- Zum Start 15 statt 40 Projekte planen und die übrigen nachliefern; vor einer Zusage zu Budget und Termin einen vertikalen Prototyp für Bildverarbeitung, Formulare, Zugriffsschutz und Löschung prüfen. (dafür: M3, M2, M1; von 3)
- take over "Barrierefreiheit, Ladezeit und Suchmaschinen" into "Qualität: Ladezeit und Barrierefreiheit": It has a more detailed breakdown of the requirements and a more comprehensive plan for meeting them. (dafür: M2, M1, M3; von 3)
- take over "Barrierefreiheit, Ladezeit und Suchmaschinen" into "Qualität: Ladezeit und Barrierefreiheit": It has a more detailed breakdown of the requirements and a more comprehensive plan for meeting them. (dafür: M2, M1, M3; von 3)
- take over "Barrierefreiheit, Ladezeit und Suchmaschinen" into "Qualität: Ladezeit und Barrierefreiheit": It has a more detailed breakdown of the requirements and a more comprehensive plan for meeting them. (dafür: M2, M1, M3; von 3)
- take over "Barrierefreiheit, Ladezeit und Suchmaschinen" into "Qualität: Ladezeit und Barrierefreiheit": It has a more detailed breakdown of the requirements and a more comprehensive plan for meeting them. (dafür: M2, M1, M3; von 3)
- take over "Barrierefreiheit, Ladezeit und Suchmaschinen" into "Qualität: Ladezeit und Barrierefreiheit": It has a more detailed breakdown of the requirements and a more comprehensive plan for meeting them. (dafür: M2, M1, M3; von 3)
- take over "Barrierefreiheit, Ladezeit und Suchmaschinen" into "Qualität: Ladezeit und Barrierefreiheit": It has a more detailed breakdown of the requirements and a more comprehensive plan for meeting them. (dafür: M2, M1, M3; von 3)
- take over "Barrierefreiheit, Ladezeit und Suchmaschinen" into "Qualität: Ladezeit und Barrierefreiheit": It has a more detailed breakdown of the requirements and a more comprehensive plan for meeting them. (dafür: M2, M1, M3; von 3)
- take over "Barrierefreiheit, Ladezeit und Suchmaschinen" into "Qualität: Ladezeit und Barrierefreiheit": It has a more detailed breakdown of the requirements and a more comprehensive plan for meeting them. (dafür: M2, M1, M3; von 3)
- take over "Barrierefreiheit, Ladezeit und Suchmaschinen" into "Qualität: Ladezeit und Barrierefreiheit": It has a more detailed breakdown of the requirements and a more comprehensive plan for meeting them. (dafür: M2, M1, M3; von 3)
- Take over from the other document, section "Seitenstruktur, Sprachen und Inhaltsmodell", into the section "Seitenstruktur, Sprachen und Inhaltsmodell": Kombinierbare statische Filter nach Arbeitsart und Holz statt dauerhaftem Verzicht auf die Kombination; Machbarkeit und Aufwand müssten in X vor Übernahme geprüft werden (dafür: M2, M3; von 3)
- Take over from the other document, section "Recht, Daten und Aufbewahrung", into the section "Recht und Daten": Zielbild für vollständige Bewerbungszustellung an ein getrenntes Eigentümerpostfach und fristgerechte Löschung aller Kopien; der geeignete Dienst bleibt auch in Y unbewiesen (dafür: M2, M3; von 3)

### Annahmen

Fragen an die Person, die ohne Antwort blieben; die Modelle sollten eine Annahme treffen und sie im Plan nennen:

- Wer schreibt und fotografiert die Inhalte (Texte, Fotos der 15 Startprojekte, Englisch) und bis wann? Das bestimmt, ob die 10 Wochen halten.
- What is the preferred hosting provider for the website, considering the EU hosting requirement (R17) and the budget constraint (R21)?
- Welchen Zeit- und Kostenanteil übernehmen die Tischlerei und gegebenenfalls Dritte für Texte, Übersetzungen, Projektfotos und rechtliche Prüfung?
- The table is stuck after round 5: 0 of 3 approve version 40 (0 of 3 approve). Still standing: - M3 on "Zeitplan und Zuständigkeiten": Die Wochenzuordnung widerspricht den Phasenüberschriften und ihren Abhängigkeiten: Phase 1 endet dort erst in Woche 3, obwohl Phase 2 schon für Wochen 3 bis 5 geplant ist. (the reviser found it wrong) - M2 on "Qualität: Ladezeit und Barrierefreiheit": The mockup does not include any images, which are essential for the gallery and project pages. - the person on "Qualität: Ladezeit und Barrierefreiheit": The table decided: take over "Barrierefreiheit, Ladezeit und Suchmaschinen" into "Qualität: Ladezeit und Barrierefreiheit": It has a more detailed breakdown of the requirements and a more comprehensive plan for meeting them. - the person on "Qualität: Ladezeit und Barrierefreiheit": The table decided: take over "Barrierefreiheit, Ladezeit und Suchmaschinen" into "Qualität: Ladezeit und Barrierefreiheit": It has a more detailed breakdown of the requirements and a more comprehensive plan for meeting them. - the person on "Qualität: Ladezeit und Barrierefreiheit": The table decided: take over "Barrierefreiheit, Ladezeit und Suchmaschinen" into "Qualität: Ladezeit und Barrierefreiheit": It has a more detailed breakdown of the requirements and a more comprehensive plan for meeting them. - the person on "Qualität: Ladezeit und Barrierefreiheit": The table decided: take over "Barrierefreiheit, Ladezeit und Suchmaschinen" into "Qualität: Ladezeit und Barrierefreiheit": It has a more detailed breakdown of the requirements and a more comprehensive plan for meeting them. - the person on "Qualität: Ladezeit und Barrierefreiheit": The table decided: take over "Barrierefreiheit, Ladezeit und Suchmaschinen" into "Qualität: Ladezeit und Barrierefreiheit": It has a more detailed breakdown of the requirements and a more comprehensive plan for meeting them. How shall the table go on?

### Abstimmungen

Abstimmungsrunden: 5.

| Runde | Fassung | Modell | Stimme | Zählt als Zustimmung |
|---|---|---|---|---|
| 1 | 21 | M1 (anthropic/claude-sonnet-5-5) | Ablehnung | nein |
| 1 | 21 | M2 (openrouter/mistralai/codestral-2508) | Zustimmung | nein: the words it gives for criterion 1, 2, 4, 6, 8 are not in the plan |
| 1 | 21 | M3 (openai/gpt-6.1-terra) | Ablehnung | nein |
| 2 | 34 | M2 (openrouter/mistralai/codestral-2508) | Zustimmung | nein: the words it gives for criterion 1, 3, 4, 5, 6, 7 are not in the plan |
| 2 | 34 | M1 (anthropic/claude-sonnet-5-5) | Zustimmung | ja |
| 2 | 34 | M3 (openai/gpt-6.1-terra) | Ablehnung | nein |
| 3 | 40 | M2 (openrouter/mistralai/codestral-2508) | Zustimmung | nein: the words it gives for criterion 3, 4, 8 are not in the plan |
| 3 | 40 | M1 (anthropic/claude-sonnet-5-5) | Zustimmung | ja |
| 3 | 40 | M3 (openai/gpt-6.1-terra) | Zustimmung | nein: an objection of its own still stands (neither resolved nor withdrawn) |
| 4 | 40 | M2 (openrouter/mistralai/codestral-2508) | Zustimmung | nein: the words it gives for criterion 1, 2, 3, 4, 5, 6, 7 are not in the plan |
| 4 | 40 | M3 (openai/gpt-6.1-terra) | Ablehnung | nein |
| 4 | 40 | M1 (anthropic/claude-sonnet-5-5) | Zustimmung | ja |
| 5 | 40 | M2 (openrouter/mistralai/codestral-2508) | Zustimmung | nein: the words it gives for criterion 1, 2, 4, 6 are not in the plan |
| 5 | 40 | M3 (openai/gpt-6.1-terra) | Zustimmung | nein: an objection of its own still stands (neither resolved nor withdrawn) |
| 5 | 40 | M1 (anthropic/claude-sonnet-5-5) | Zustimmung | ja |
| 1 | 41 | M1 (anthropic/claude-sonnet-5-5) | Ablehnung | nein |
| 1 | 41 | M3 (openai/gpt-6.1-terra) | Ablehnung | nein |
| 1 | 41 | M2 (openrouter/mistralai/codestral-2508) | Ablehnung | nein |

### Einwände, die noch stehen

- M3 (openai/gpt-6.1-terra) zu „Zeitplan und Zuständigkeiten“ (vom Überarbeiter abgelehnt, steht für den Einwender): Die Wochenzuordnung widerspricht den Phasenüberschriften und ihren Abhängigkeiten: Phase 1 endet dort erst in Woche 3, obwohl Phase 2 schon für Wochen 3 bis 5 geplant ist. Verlangte Abhilfe: Ein gemeinsames Ende des Prototyptors und darauf aufbauende Wochen für alle Phasen festlegen; kritischen Pfad und Zehn-Wochen-Prognose daran anpassen.
- M2 (openrouter/mistralai/codestral-2508) zu „Qualität: Ladezeit und Barrierefreiheit“ (offen): The mockup does not include any images, which are essential for the gallery and project pages. Verlangte Abhilfe: Include placeholder images in the mockup to demonstrate the image handling and loading performance.
- der Tisch zu „Qualität: Ladezeit und Barrierefreiheit“ (offen): The table decided: take over "Barrierefreiheit, Ladezeit und Suchmaschinen" into "Qualität: Ladezeit und Barrierefreiheit": It has a more detailed breakdown of the requirements and a more comprehensive plan for meeting them. Verlangte Abhilfe: Work in what the section "Barrierefreiheit, Ladezeit und Suchmaschinen" of the other document does better, as far as it fits this document.
- der Tisch zu „Qualität: Ladezeit und Barrierefreiheit“ (offen): The table decided: take over "Barrierefreiheit, Ladezeit und Suchmaschinen" into "Qualität: Ladezeit und Barrierefreiheit": It has a more detailed breakdown of the requirements and a more comprehensive plan for meeting them. Verlangte Abhilfe: Work in what the section "Barrierefreiheit, Ladezeit und Suchmaschinen" of the other document does better, as far as it fits this document.
- der Tisch zu „Qualität: Ladezeit und Barrierefreiheit“ (offen): The table decided: take over "Barrierefreiheit, Ladezeit und Suchmaschinen" into "Qualität: Ladezeit und Barrierefreiheit": It has a more detailed breakdown of the requirements and a more comprehensive plan for meeting them. Verlangte Abhilfe: Work in what the section "Barrierefreiheit, Ladezeit und Suchmaschinen" of the other document does better, as far as it fits this document.
- der Tisch zu „Qualität: Ladezeit und Barrierefreiheit“ (offen): The table decided: take over "Barrierefreiheit, Ladezeit und Suchmaschinen" into "Qualität: Ladezeit und Barrierefreiheit": It has a more detailed breakdown of the requirements and a more comprehensive plan for meeting them. Verlangte Abhilfe: Work in what the section "Barrierefreiheit, Ladezeit und Suchmaschinen" of the other document does better, as far as it fits this document.
- der Tisch zu „Qualität: Ladezeit und Barrierefreiheit“ (offen): The table decided: take over "Barrierefreiheit, Ladezeit und Suchmaschinen" into "Qualität: Ladezeit und Barrierefreiheit": It has a more detailed breakdown of the requirements and a more comprehensive plan for meeting them. Verlangte Abhilfe: Work in what the section "Barrierefreiheit, Ladezeit und Suchmaschinen" of the other document does better, as far as it fits this document.
- M1 (anthropic/claude-sonnet-5-5) zu „Qualität: Ladezeit und Barrierefreiheit“ (offen): Der Abschnitt behauptet, Multimedia-Inhalte erhielten Transkripte, obwohl es sie nicht gibt. Die Bildunterschrift (`caption`) steht nicht im Inhaltsmodell. Verlangte Abhilfe: Den Satz streichen und das Feld `caption` aus dem Projektmodell ableiten oder entfernen.
- M2 (openrouter/mistralai/codestral-2508) zu „Qualität: Ladezeit und Barrierefreiheit“ (offen): The mockup does not include any images, which are essential for the gallery and project pages. Verlangte Abhilfe: Include images in the mockup to represent the gallery and project pages.

### Notizen

- M2 (openrouter/mistralai/codestral-2508) zu „Qualität: Ladezeit und Barrierefreiheit“: The mockup does not include any images, which are essential for the gallery and project pages.

### Kosten

Beide Tische zusammen: 2747891 Tokens, $5.4784 (Vergleich und Schlussrunde kommen hinzu).
Der letzte Lauf auf dieser Aufgabe hat insgesamt 3355598 Tokens, $6.5593 verbraucht.
