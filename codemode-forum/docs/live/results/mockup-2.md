# Plane eine Website nach den Anforderungen im hochgeladenen Dokument (website-requirements.md). Der Plan sagt, was womit 

## Entscheidung und Geltungsbereich

Die Website wird mit **Hugo als statischem Site-Generator** gebaut. Für Browser-Redaktion, Veröffentlichung und geschützte Formulare ist eine Kombination verwalteter EU-Dienste vorgesehen; deren konkrete Eignung und Verfügbarkeit müssen vor Beauftragung nachgewiesen werden. Die Architektur steht unter [Website und Technik](#website-und-technik).

**Umfangsentscheidung:** Zum Start in Woche zehn sind 15 statt 40 vollständig aufbereiteter Galerieprojekte vorgesehen. Die übrigen 25 sind ein nachgelagertes Inhaltsziel, nicht zum Start zugesagt; das Nachholziel steht unter [Umsetzung und Abnahme](#umsetzung-und-abnahme). Alle übrigen Anforderungen bleiben Abnahmeziele. Nicht erfüllte Anforderungen werden ausdrücklich als Abweichung ausgewiesen, nicht stillschweigend gestrichen.

Shop, Preise, Kundenlogin, Newsletter und Chat gehören nicht zum Umfang. Weitere individuelle Funktionen sind nicht angenommen.

**Grenzen der Zusage:** Zehn Wochen, 18.000 € Baukosten, höchstens 60 € Betriebskosten und höchstens eine externe Betriebsstunde pro Monat gelten nur vorbehaltlich der termingerechten Zulieferungen und Entscheidungen sowie einer nachweislich geeigneten, bezahlbaren Dienstkombination. Insbesondere müssen EU-Betrieb, Formularverarbeitung, Sicherungen, Wiederherstellung und Wartung vor Beauftragung bestätigt werden. Aufwand und Preise sind Schätzungen, keine Angebote; bei Überschreitung oder Verzögerung sind Termin, Budget oder Umfang ausdrücklich neu zu entscheiden. Mitwirkung und Kosten stehen unter [Annahmen und Mitwirkung](#annahmen-und-mitwirkung) und [Kosten und Betrieb](#kosten-und-betrieb).

## Annahmen und Mitwirkung

**Planungsannahmen:** Außer R1–R24 gibt es keine weiteren Wünsche oder Integrationen. Bestehende Domain- und Hosting-Verträge sowie verwertbare Inhalte sind nicht bestätigt; bis zur Prüfung wird weder deren Übernahme noch ein Anbieterwechsel vorausgesetzt. Die Tischlerei benennt zu Projektbeginn eine entscheidungsbefugte Ansprechperson und zwei Mitarbeitende für die Redaktion; das externe Projektteam übernimmt Umsetzung, Anleitung und technische Prüfung.

**Zulieferung und Freigabe:** Wochen zählen ab dem gemeinsamen Projektstart. Die Ansprechperson der Tischlerei bündelt die Rückmeldungen und trägt die Verantwortung für Rechte, Richtigkeit und Freigabe aller gelieferten Inhalte.

| Bis Ende | Lieferung und Verantwortung |
|---|---|
| Woche 1 | Tischlerei: Ansprechperson, beide Redakteure, Zuständigkeit der zwei Inhaber für Bewerbungen und verfügbare Vertrags- bzw. Zugangsdaten für Domain und Hosting benennen. |
| Woche 2 | Tischlerei: vollständige Liste der 60 bisherigen Adressen samt vorgeschlagenem neuem Ziel, Öffnungszeiten und belastbare Angaben für Impressum, Datenschutz und Werkstattseite liefern; Nutzungs- und Persönlichkeitsrechte für Bilder und Texte klären. Externes Team prüft Liste und technische Zugänge. |
| Woche 3 | Tischlerei: freigegebene deutsche Texte und Originalfotos für die Kernseiten sowie Rohmaterial und Projektangaben für die ersten 15 Galerieprojekte liefern. |
| Woche 5 | Tischlerei: die bearbeiteten Fotos und die deutschen Inhalte der 15 Projekte abschließend freigeben. Das externe Team richtet Bildgrößen und Darstellung ein; Auswahl, Beschriftung und inhaltliche Prüfung liegen bei der Tischlerei. |
| Woche 6 | Tischlerei: freigegebene englische Texte für die Kernseiten und die ersten 15 Projekte liefern. Bis zur jeweiligen Veröffentlichung einer Übersetzung gilt der vorgesehene deutsche Sprachfallback. |
| Bis Ende Woche 8 | Tischlerei: rechtliche Texte nach eigener fachkundiger Prüfung sowie die umgesetzten Inhalte und Weiterleitungsziele verbindlich freigeben. |

Wir nehmen an, dass die Tischlerei vorhandene Fotos in ausreichender Qualität und mit geklärten Rechten bereitstellt und die Bildauswahl sowie einfache Aufbereitung selbst erledigt. Neue Fotografie und umfangreiche Retusche sind nicht eingerechnet. Englische Texte werden von der Tischlerei oder einem von ihr beauftragten Übersetzungsdienst geliefert und freigegeben; dessen Kosten sind nicht eingerechnet. Für die späteren 25 Projekte gelten dieselben Zuständigkeiten; ihre konkrete Lieferung wird gesondert vereinbart.

**Bei ausbleibender Lieferung:** Das externe Team meldet fehlende oder nicht freigegebene Ergebnisse spätestens am folgenden Arbeitstag mit Auswirkungen auf Termin und Abnahme. Die benannte Ansprechperson entscheidet innerhalb von zwei Arbeitstagen mit den Inhabern über Nachliefertermin oder, soweit fachlich und rechtlich vertretbar, Verschiebung des betreffenden Inhalts. Ohne Entscheidung oder ohne notwendige rechtliche Angaben, Rechte, technische Zugänge oder Redirect-Liste wird der betroffene Teil nicht als erfüllt ausgegeben; gefährdet dies den sicheren oder rechtssicheren Start, wird der Start verschoben. Termin-, Umfangs- oder Budgetänderungen bedürfen der ausdrücklichen Freigabe der Tischlerei.

## Website und Technik

### Dienste und Datenfluss

| Werkzeug oder Dienst | Aufgabe und Voraussetzung |
|---|---|
| **Hugo** | Erzeugt aus Markdown, YAML und lokalen Templates statisches HTML. |
| **Decap CMS und EU-Git-Dienst** | Ermöglichen beiden Redaktionspersonen die browserbasierte Pflege von Texten und Bildern, Entwürfe und Veröffentlichung. Authentifizierung und Vorschau müssen ebenfalls verwaltet und in der EU betrieben werden. |
| **EU-Hosting und Build-Dienst** | Bauen den freigegebenen Git-Stand und liefern ausschließlich das Build-Ergebnis aus. Ein separates verwaltetes EU-Backend übernimmt die Filterweiterleitung. |
| **EU-Formulardienst** | Verarbeitet Eingaben und Anhänge getrennt vom öffentlichen Build, versendet Benachrichtigungen und setzt Aufbewahrung und Löschung um. |
| **EU-Sicherungsdienst** | Sichert Website und geschützte Formulardaten täglich; Export und Wiederherstellung innerhalb eines Arbeitstags müssen nachweislich möglich sein. |
| **Domain- und DNS-Dienst** | Verwaltet die Domain und deren Umstellung; das Hosting setzt die dauerhaften Weiterleitungen der Altadressen um. Bestehende Verträge und Zugänge sind zunächst zu prüfen. |

Die konkrete Dienstkombination ist noch nicht ausgewählt. EU-Betrieb, Rechte, Limits, Kosten und Betriebsumfang müssen vor Beauftragung nachgewiesen werden; kein Werkzeug allein garantiert die Anforderungen. Reihenfolge und scheiterbare Prüfungen stehen unter [Umsetzung und Abnahme](#umsetzung-und-abnahme).

Die Redaktion erfasst Inhalte im CMS. Dieses speichert sie in `site/content/` (new) und `site/data/` (new), Originalbilder in `site/assets/images/` (new). Nach Freigabe erzeugt Hugo mit `site/layouts/` (new) und lokalen Ressourcen aus `site/assets/` (new) den Stand in `site/public/` (new). Build und Deployment veröffentlichen ausschließlich dieses Ergebnis. Formulareingaben gelangen dagegen direkt über HTTPS zum getrennten Formulardienst, nie nach Git oder in den öffentlichen Build.

### Seiten, Sprachen und Redaktion

Die Navigation führt zu **Arbeiten**, **Projekte**, **Werkstatt & Menschen**, **Lehrstellen** und **Kontakt**. Küchen, Wohnen, Büro und Restaurierung erhalten eigene Seiten mit Bild und Kurztext. Projekte haben Übersicht und Detailseiten; die Werkstattseite enthält Öffnungszeiten, eine lokal gespeicherte beschriftete Karte und eine textliche Wegbeschreibung. Impressum und Datenschutz sind in der Fußzeile verlinkt.

Deutsche und englische Fassungen liegen als getrennte Dateien und Entwürfe vor und werden über einen gemeinsamen Seitenschlüssel zugeordnet. Deutsch kann unabhängig veröffentlicht und geändert werden. Fehlt eine veröffentlichte englische Fassung, erzeugt Hugo unter deren englischer Adresse die deutsche Fassung mit englischem Hinweis und Sprachkennzeichnung des deutschen Inhalts. Eine später veröffentlichte Übersetzung ersetzt den Fallback beim nächsten Build. Die Sprachwahl führt zur zugeordneten Seite. Seitentitel, Beschreibungen, Sprachbeziehungen, Sitemap und Business-Markup entstehen beim Build.

Entwürfe bleiben außerhalb des Produktionszweigs und sind über eine geschützte Vorschau prüfbar. Nur der freigegebene Stand wird veröffentlicht. Git hält frühere Seitenstände mindestens 90 Tage vor. **Beide Redaktionspersonen erhalten einen verwalteten, zugriffsgeschützten Browser-Ablauf**, in dem sie für eine Seite datierte frühere Fassungen auswählen, prüfen und als neuen Entwurf wiederherstellen können. Nach Vorschau und Freigabe wird dieser wie eine gewöhnliche Änderung veröffentlicht; andere Seiten bleiben unverändert. Die Dienstkombination muss diesen Ablauf einschließlich zugehöriger Bildbezüge ohne Git-Kenntnisse nachweislich unterstützen. Die Sichtbarkeitsfrist umfasst Warteschlange, Bildverarbeitung, Build, Deployment und Cache-Aktualisierung. Auch mit einem 12-MB-Bild und repräsentativem Projektbestand muss die Veröffentlichung innerhalb von fünf Minuten nachweislich gelingen.

### Galerie und Bilder

Jedes Projekt erhält eine Markdown-Datei mit Titel, Jahr, Materialien, einem Text von höchstens 200 Wörtern, fünf bis zwölf Bildverweisen sowie Arbeits- und Holzarten. Hugo erzeugt aus den Originalen passende Bildgrößen in WebP und einem kompatiblen Ersatzformat, nach Prüfung gegebenenfalls auch AVIF; `srcset` bietet passende Größen an. Die paginierte Übersicht lädt nur Vorschaubilder, Detailseiten zeigen alle Projektbilder. Aussagekräftige Bilder erhalten Alternativtexte, dekorative einen leeren Alternativtext.

Die kombinierte Filterung nach Arbeits- und Holzart funktioniert ohne öffentliches JavaScript: Hugo erzeugt statische Ergebnisseiten für vorhandene Kombinationen; ein verwaltetes EU-Backend leitet die GET-Auswahl auf die passende, teilbare URL weiter. Leere Kombinationen erhalten eine verständliche Ergebnisseite. Das Backend ist Betriebsvoraussetzung für den Filter.

### Formulare und geschützte Daten

Der verwaltete EU-Formulardienst funktioniert ohne JavaScript. Er validiert serverseitig Pflichtfelder, Größen und tatsächlichen Dateiinhalt, vergibt zufällige Dateinamen und speichert Formulardaten und Anhänge verschlüsselt; Anhänge liegen außerhalb des öffentlichen Webroots. Zulässige Kontaktanhänge und ihr Gesamtlimit werden vor Freigabe festgelegt und im Formular genannt.

Kontaktanfragen und Bewerbungen liegen in getrennten geschützten Bereichen. Die Anwendung gewährt nur den zwei Inhaberkonten Zugriff auf Bewerbungsinhalte und Anhänge. Das Büro erhält bei Bewerbungen lediglich eine personenbezogen leere Benachrichtigung; Kontaktanfragen werden inhaltlich per E-Mail zugestellt. Die Einschränkung gegenüber R18 ist unter [Anforderungen R1 bis R24](#anforderungen-r1-bis-r24) ausgewiesen.

Ein täglicher Löschlauf entfernt Datensätze und Anhänge nach sechs Monaten. Postfachkopien und Sicherungen benötigen eigene Löschregeln; wiederhergestellte Daten durchlaufen vor erneuter Nutzung den Löschlauf. Privilegierte Infrastruktur- und Sicherungszugriffe werden technisch und vertraglich begrenzt und dokumentiert. Serverseitiger Spam-Schutz kombiniert Mengen- und Zeitbegrenzung, Plausibilitätsprüfung und Köderfeld ohne externes CAPTCHA; Ablehnungen erklären das Problem und erlauben eine erneute Eingabe.

### Qualität, Weiterleitungen und Sicherung

Templates und Formulare verwenden semantisches HTML, sichtbaren Tastaturfokus, ausreichende Kontraste, zugeordnete Beschriftungen und verständliche Fehlerzustände. Bilder werden komprimiert; nicht sofort sichtbare Bilder laden verzögert, das erste sichtbare Hauptbild nicht. Navigation und Sprachwahl benötigen kein JavaScript. Die öffentliche Website bindet keine externen Schriften, Karten oder Tracker ein und setzt keine einwilligungspflichtigen Cookies. Barrierefreiheit und Ladezeit sind zu prüfen, nicht aus der Wahl von Hugo abzuleiten.

Das EU-Webhosting setzt die freigegebenen Altadressen als dauerhafte Weiterleitungen um. Tägliche Sicherungen umfassen Repository und Originalbilder, Hostingkonfiguration sowie den getrennten Formularspeicher mit Anhängen. Inhalte und Bilder sind als Markdown, YAML und Bilddateien exportierbar; Formulardaten werden getrennt und zugriffsgeschützt exportiert.

## Umsetzung und Abnahme

Wochen zählen ab dem gemeinsamen Start. Bis zum Wechsel arbeitet das externe Team auf einer geschützten Testumgebung; die bestehende Website bleibt unverändert. **Rollen:** Die Projektleitung koordiniert Anbieter und Freigaben, die Entwicklung setzt um, die Qualitätssicherung prüft. Die Tischlerei stellt die benannten Redaktionspersonen und Inhaber. Die Projektleitung protokolliert Prüfungen und Entscheidungen.

Die Phasen folgen aufeinander; jede beginnt erst nach bestandener Prüfung der vorherigen und endet mit einem nutzbaren Zwischenstand. Zusätzliche Voraussetzungen stehen bei der jeweiligen Phase. Fehlt eine Voraussetzung, verschieben sich abhängige Arbeiten und gegebenenfalls der Start. Für Zulieferungen und Verzögerungen gilt [Annahmen und Mitwirkung](#annahmen-und-mitwirkung).

### Phase 1 – Anbieter und Grundlage, Woche 1

**Änderung und Reihenfolge:** Projektleitung und Entwicklung prüfen Angebote, Verträge und technische Nachweise. Die Tischlerei legt danach **vor der Beauftragung verbindlich eine konkrete EU-Dienstkombination** für Git, Redaktion, Build, Vorschau, Hosting, Filter-Backend, Formulare, Mail und Sicherung fest. Sie dokumentiert Anbieter, Zuständigkeiten, Schnittstellen, Kosten und Grenzen. Die Auswahl umfasst ausdrücklich ein verwaltetes Filter-Backend; der Formulardienst kann ein separater Dienst sein. Scheitert die Auswahl an einem zwingenden Nachweis oder an den Kosten, beginnt die Umsetzung nicht; Anbieter, Budget oder Termin müssen neu entschieden werden.

Erst nach dieser Entscheidung legt die Entwicklung das Git-Repository mit `site/` (new) und der Hugo-Konfiguration `site/hugo.yaml` (new) an und richtet einen geschützten Test-Build samt Auslieferung ein. Zugangsdaten und Personendaten bleiben außerhalb des Repositorys.

**Risiko und Rückweg:** Eine falsche Zugriffskonfiguration kann den Teststand offenlegen. Vor Änderungen an gemeinsamen Diensteinstellungen dokumentiert die Entwicklung deren Ausgangszustand; bei Fehler stellt sie ihn wieder her oder entfernt die isolierte Umgebung. Domain und alte Website bleiben unangetastet.

**Lauffähig und Prüfung:** Eine geschützte Hugo-Testseite lässt sich bauen und abrufen. Projektleitung und Entwicklung prüfen die ausgewählte Kombination anhand von Anbieterangaben und Tests insbesondere auf EU-Betrieb, Upload- und Build-Limits, Filter- und Formulardienst, Sicherung, Kosten und Zuständigkeiten. Ein fehlender zwingender Nachweis lässt die Phase scheitern.

### Phase 2 – Seiten und Sprachen, Woche 2

**Eintritt:** Phase 1 ist bestanden.

**Änderung und Reihenfolge:** Die Entwicklung erstellt `site/content/` (new), `site/data/` (new), `site/layouts/` (new) und `site/assets/` (new). Zuerst entstehen gemeinsame Templates, lokale Gestaltung und deutsche Beispielseiten für die geplanten Seitentypen; danach englische Adressen, Sprachzuordnung und Fallback. Die Tischlerei prüft Aufbau und Benennung.

**Risiko und Rückweg:** Fehlerhafte Zuordnungen können Seiten oder Übersetzungen vertauschen. Änderungen werden vor dem Zusammenführen im Git-Entwurf geprüft; bei Fehler setzt die Entwicklung den betreffenden Commit zurück und baut den Teststand erneut.

**Lauffähig und Prüfung:** Die Qualitätssicherung ruft die Seitentypen und Navigation im geschützten Stand auf. Eine absichtlich nicht übersetzte Seite muss unter ihrer englischen Adresse den deutschen Inhalt mit englischem Hinweis und korrekter Sprachkennzeichnung zeigen. Fehlerhafte Links, fehlende Seitentypen oder ein falscher Fallback lassen die Prüfung scheitern.

### Phase 3 – Galerie und Redaktion, Woche 3

**Eintritt:** Phase 2 ist bestanden; das in Phase 1 festgelegte Filter-Backend ist für die Testumgebung zugänglich.

**Änderung und Reihenfolge:**

1. Die Entwicklung ergänzt Projektfelder und Galerie-Templates und legt `site/assets/images/` (new) für Originalbilder an. Sie richtet Bildvarianten und statische Filterergebnisse ein.
2. **Filter-Backend:** Sie richtet den in Phase 1 ausgewählten verwalteten Dienst für die GET-Weiterleitung ein und konfiguriert vorhandene und leere Kombinationen. Erst nach einem erfolgreichen Aufruf verbindet sie das Filterformular damit.
3. Sie konfiguriert Decap, getrennte Entwürfe, geschützte Vorschau, Veröffentlichung und Revisionsaufbewahrung. Die Redaktion legt ein vollständiges Testprojekt an.

Das Filter-Backend ist eine eigenständige Funktion. Phase 4 baut auf der bestandenen Einrichtung und der in Phase 1 festgelegten Dienstkombination auf; sie richtet die Formularverarbeitung getrennt davon ein.

**Risiko und Rückweg:** Schema- oder Medienänderungen können Inhalte und Bildbezüge beschädigen; eine fehlerhafte Backend-Konfiguration kann den Filter unbenutzbar machen. Vor Änderungen sichert die Entwicklung Repository und Originalbilder gemeinsam und dokumentiert die Backend-Konfiguration. Bei Fehler stellt sie den passenden Stand wieder her und pausiert redaktionelle Änderungen währenddessen.

**Lauffähig und Prüfung:** Das Testprojekt ist mit Detailseite und beiden Filtern nutzbar. Die Qualitätssicherung prüft über das eingerichtete Backend die GET-Weiterleitung für vorhandene und leere Kombinationen sowie deren teilbare Zieladressen. Beide Redaktionspersonen laden je ein 12-MB-Bild hoch, speichern und prüfen einen Entwurf und veröffentlichen ihn. Die Qualitätssicherung misst bis zur öffentlichen Sichtbarkeit einschließlich Bildverarbeitung, Build und Cache: höchstens fünf Minuten. Sie prüft Bildvarianten sowie Konfiguration und Rücksicherung eines datierten Seitenstands für die 90-Tage-Aufbewahrung. Jeder Fehlschlag sperrt die Phase.

### Phase 4 – Formulare und geschützte Daten, Wochen 4–5

**Eintritt:** Phase 3 einschließlich Filter-Backend ist bestanden. Die Entscheidungen zu Bewerbungszugriff und -versand, Postfächern, Löschung von Kopien sowie Kontaktanhängen aus [Risiken und offene Entscheidungen](#risiken-und-offene-entscheidungen) liegen vor; andernfalls beginnt die Phase nicht. Tests verwenden ausschließlich künstliche Personendaten.

**Änderung und Reihenfolge:** Die Entwicklung richtet den in Phase 1 ausgewählten Formulardienst **getrennt vom Filter-Backend** mit Validierung, Speicherbereichen und Rechten ein. Danach richtet sie Versand, Löschlauf und Spam-Schutz ein und bindet beide Formulare in die Hugo-Seiten ein. Die Integrationskonfiguration wird in `site/data/forms.yaml` (new) dokumentiert; Zugangsdaten bleiben außerhalb des Repositorys. Die Inhaber prüfen das umgesetzte Zugriffskonzept.

**Risiko und Rückweg:** Bewerbungsdaten könnten offengelegt werden oder Nachrichten verloren gehen. Vor Änderungen an Formularspeicher und Dienstkonfiguration werden Testdaten und Konfiguration gesichert. Bei einem Rechte- oder Versandfehler deaktiviert die Entwicklung die Formulare, stellt den vorherigen Stand wieder her und wiederholt die Prüfung. Echte Eingaben werden noch nicht angenommen.

**Lauffähig und Prüfung:** Beide Formulare funktionieren ohne JavaScript. Die Qualitätssicherung prüft Pflichtfelder, verständliche Fehler, zulässige und abgewiesene Dateitypen und Größen, Zustellung und erneute Eingabe nach Spam-Ablehnung. Beide Inhaberkonten müssen Bewerbungen sehen können; Redaktions- und allgemeines Administrationskonto dürfen in der Anwendung keinen Zugriff auf Bewerbungsinhalte oder Anhänge haben. Ein auf älter als sechs Monate datierter Testdatensatz muss samt Anhang durch den Löschlauf verschwinden. Ein Fehlschlag sperrt das betroffene Formular und die Phase.

### Phase 5 – Inhalte und Qualitätsprüfung, Wochen 6–8

**Eintritt:** Phase 4 ist bestanden. Die bis Woche 6 vereinbarten englischen Texte sowie die freigegebenen deutschen Inhalte und Projektfotos liegen vor; fehlende Fassungen oder Freigaben werden nach [Annahmen und Mitwirkung](#annahmen-und-mitwirkung) behandelt.

**Änderung und Reihenfolge:** Redaktion und externes Team übernehmen die freigegebenen Inhalte und mindestens 15 vollständige Projekte nach `site/content/` und `site/assets/images/`. Die Entwicklung ergänzt je Seite Titel und Beschreibung und prüft Sitemap und Business-Markup. Sie legt `site/data/redirects.csv` (new) mit den freigegebenen 60 Zuordnungen an und erzeugt beziehungsweise konfiguriert daraus die dauerhaften Weiterleitungen im Testhosting. Anschließend erfolgen Inhalts-, Rechts- und Qualitätsprüfung; die Tischlerei gibt Inhalte und Ziele bis Ende Woche 8 frei.

**Risiko und Rückweg:** Import oder Weiterleitungen könnten Inhalte überschreiben oder falsch leiten. Vor Import und Aktivierung sichert die Entwicklung den Repository- und Bildstand sowie die bisherige Hostingkonfiguration. Bei Fehler stellt sie den jeweiligen Stand wieder her, korrigiert und prüft erneut.

**Lauffähig und Prüfung:** Der Startumfang ist auf der Testwebsite nutzbar. Die Prüfung scheitert bei weniger als 15 vollständigen Projekten mit je 5–12 Bildern, fehlenden geforderten Angaben, einer nicht dauerhaft zum freigegebenen Ziel führenden Altadresse oder fehlendem Titel, fehlender Beschreibung, Sitemap oder Markup. Die Qualitätssicherung prüft Seitentypen und Formularzustände automatisiert und manuell auf WCAG 2.2 AA, einschließlich Tastatur, Fokus, Vergrößerung und Screenreader-Stichprobe. Auf dokumentierter mobiler 4G-Konfiguration misst sie das größte sichtbare Element mit höchstens 2,5 Sekunden und den ersten Galerieaufruf mit weniger als 1,5 MB. Ergebnisse und offene Verstöße werden protokolliert; Verstöße sperren die Freigabe.

### Phase 6 – Betrieb und Wiederherstellung, Woche 9

**Eintritt:** Phase 5 ist bestanden; rechtliche Texte und Weiterleitungsziele sind freigegeben.

**Änderung und Reihenfolge:** Die Entwicklung richtet Produktionsumgebung und tägliche Sicherungen für Repository, Originalbilder, Hostingkonfiguration und getrennten Formularspeicher ein. Sie dokumentiert Betrieb und Export in `site/docs/betrieb.md` (new). Danach stellt sie eine Sicherung isoliert wieder her und exportiert Inhalte, Bilder und getrennt geschützte Formulardaten.

**Risiko und Rückweg:** Eine unvollständige Sicherung oder Wiederherstellung auf das falsche Ziel kann Daten verlieren. Die Übung erfolgt ausschließlich isoliert; vor produktiven Konfigurationsänderungen werden Ausgangszustand und Rücksicherung gesichert. Bei Fehlschlag wird die Produktionsumgebung zurückgesetzt; alte Website und Domain bleiben unverändert.

**Lauffähig und Prüfung:** Die wiederhergestellte Website zeigt Seiten, Medien und Konfiguration; Formularzugriff bleibt beschränkt und der Löschlauf ist auf wiederhergestellte Daten anwendbar. Die zeitlich protokollierte Wiederherstellung muss innerhalb eines Arbeitstags gelingen. Exportierte Dateien und Bilder müssen sich stichprobenartig öffnen und zuordnen lassen. Anbieter und externes Team bestätigen zudem den vorgesehenen Leistungsumfang für Kosten- und Betriebsgrenzen; ohne Nachweis scheitert die Phase.

### Phase 7 – Freigabe und Veröffentlichung, Woche 10

**Eintritt:** Phasen 1–6 sind bestanden; Tischlerei und Inhaber haben die erforderlichen Freigaben erteilt.

**Änderung und Reihenfolge:** Die Entwicklung sichert unmittelbar vor dem Wechsel die alte Website und den neuen Produktionsstand und dokumentiert Domain-, DNS-, Mail- und Servereinstellungen. Sie veröffentlicht den freigegebenen Build, aktiviert die geprüften Weiterleitungen und stellt danach die Domain um. Projektleitung und Tischlerei prüfen den öffentlichen Stand.

**Risiko und Rückweg:** Wechsel und Caches können Website oder Mail stören. Bei kritischem Fehler stellt die Entwicklung die dokumentierte vorherige Domain- beziehungsweise Serverkonfiguration wieder her. Alte Website und Sicherung bleiben bis zur bestätigten Stabilisierung verfügbar. Inzwischen eingegangene neue Formulardaten werden geschützt gesichert und nach Klärung getrennt übergeben, nicht unkontrolliert in einen älteren Stand eingespielt. DNS-Caches können den Rückweg verzögern.

**Lauffähig und Prüfung:** Öffentlich müssen Kernseiten, Sprachfallback, beide Formulare, Mailzustellung und geschützter Bewerbungszugriff funktionieren; alte Adressen werden stichprobenartig geprüft. Eine erneute Messung von Galeriegröße und Ladezeit muss die Grenzen aus Phase 5 einhalten. Ein kritischer Fehler verhindert die Abnahme und löst Behebung oder Rückweg aus; die Projektleitung dokumentiert Ergebnis und Entscheidung.

### Nach dem Start

Die Tischlerei bereitet die übrigen 25 Projekte mit denselben Feldern und geklärten Bildrechten vor und prüft sie vor Veröffentlichung. **Nachholziel:** bis Ende des sechsten Monats nach Start, vorbehaltlich gesondert vereinbarter Liefertermine und Freigaben. Externe Unterstützung wird gegebenenfalls gesondert beauftragt; die Projektleitung hält Fortschritt und Abweichungen fest.

## Anforderungen R1 bis R24

Status: **Ziel** bezeichnet eine geplante Erfüllung, keine bereits bestandene Abnahme. Die Prüfungen und ihre Sperrwirkung stehen unter [Umsetzung und Abnahme](#umsetzung-und-abnahme).

| Nr. | Zuordnung und Abnahmekriterium | Status |
|---|---|---|
| R1 | Startseite und Seiten für Küchen und Wohnen sprechen private Auftraggeber mit Maßmöbeln an; Inhaltsprüfung in Phase 5. | Ziel |
| R2 | Büro- und Projektseiten sprechen Architektur- und Baupartner mit Innenausbau und Referenzen an; Inhaltsprüfung in Phase 5. | Ziel |
| R3 | Die Lehrstellenseite richtet sich an Bewerbende und nennt zwei Lehrstellen pro Jahr; Inhaltsprüfung in Phase 5. | Ziel |
| R4 | Je eine Seite für Küchen, Wohnen, Büro und Restaurierung mit Foto und Kurztext; Prüfung in Phasen 2 und 5. | Ziel |
| R5 | Projektübersicht und -details mit Jahr, Material, Text bis 200 Wörter, 5–12 Fotos sowie kombinierbaren Filtern nach Arbeits- und Holzart; Prüfung in Phasen 3 und 5. | **Teilweise zum Start:** 15 statt 40 Projekte; die übrigen 25 bis Ende des sechsten Monats nach Start als bedingtes Nachholziel. Etwa 15 weitere jährlich sind redaktionell einzuplanen, nicht Teil des Bauauftrags. |
| R6 | Werkstatt- und Menschenseite mit Öffnungszeiten, lokaler Karte und Wegbeschreibung; Inhaltsprüfung in Phase 5. | Ziel |
| R7 | Lehrstellenseite mit Bewerbungsformular einschließlich Name, E-Mail, Telefon, Anschreiben und PDF bis 5 MB; Funktions- und Grenzwertprüfung in Phase 4. | Ziel |
| R8 | Kontaktformular mit Name, E-Mail, Telefon, Arbeitsart, Nachricht und bis zu drei Bildern oder Plänen; Validierungs- und Versandprüfung in Phase 4. | Ziel; konkrete Anhangsformate und Gesamtgrößenlimit sind vor Freigabe festzulegen. |
| R9 | Deutsche und englische Adressen, unabhängig veröffentlichbare Fassungen und deutscher Fallback mit englischem Hinweis; Prüfung in Phasen 2 und 5. | Ziel |
| R10 | Zwei Redaktionspersonen pflegen Inhalte und Fotos im Browser. Der Hugo-Build erzeugt aus hochgeladenen Telefonbildern bis 12 MB die benötigten Bildgrößen; beide Redaktionspersonen testen Upload und Ergebnis in Phase 3. | Ziel; ausreichende Upload- und Build-Limits sind Voraussetzung. |
| R11 | Entwurfsvorschau und Cache-Invalidierung; Phase 3 misst die öffentliche Sichtbarkeit einer veröffentlichten Änderung innerhalb von fünf Minuten. | Ziel |
| R12 | Seitenrevisionen bleiben mindestens 90 Tage rücksetzbar; Konfigurations- und Wiederherstellungsprüfung in Phase 3. | Ziel |
| R13 | Passende Bildgrößen und begrenzte Galerie-Erstladung; Messung auf dokumentierter mobiler 4G-Konfiguration in Phasen 5 und 7: größtes sichtbares Element höchstens 2,5 Sekunden, Galerie unter 1,5 MB. | Ziel |
| R14 | Semantische, mit Tastatur und Hilfstechnologien bedienbare Seitentypen und Zustände; automatisierte und manuelle WCAG-2.2-AA-Prüfung in Phase 5. | Ziel; ein Werkzeug allein belegt keine Konformität. |
| R15 | Eigene Titel und Beschreibungen, Business-Markup und Sitemap; Prüfung in Phase 5. | Ziel |
| R16 | Dauerhafte Weiterleitungen für alle 60 Altadressen auf freigegebene Ziele; vollständige Prüfung in Phase 5, öffentliche Stichprobe in Phase 7. | Ziel; vollständige Liste und Freigabe sind Voraussetzung. |
| R17 | EU-Standorte und keine einwilligungspflichtigen Cookies; Statistik nur bei geprüfter Auswertung ohne personenbezogene Daten, sonst keine. Anbieterprüfung in Phase 1, Prüfung der eingebundenen Dienste vor Freigabe. | Ziel; Anbieter- und Dienstnachweise erforderlich. |
| R18 | Sechsmonatige Formularspeicherung mit Löschlauf; Bewerbungsinhalte nur für die beiden Inhaber in der Anwendung. Rechte-, Versand- und Löschprüfung in Phase 4. | **Teilweise beziehungsweise auslegungsbedürftig:** Kontaktanfragen gehen inhaltlich ans Büro; bei Bewerbungen erhält es nur eine personenbezogen leere Benachrichtigung, um die Zugriffsbeschränkung nicht zu verletzen. Umgang mit Postfachkopien, Sicherungen und privilegiertem Infrastrukturzugriff ist vor Freigabe zu klären; keine uneingeschränkte Erfüllung zusagen. |
| R19 | Impressum und Datenschutz nach fachkundiger Prüfung; serverseitiger Spam-Schutz ohne außereuropäischen Drittanbieter. Formularprüfung in Phase 4, Rechts- und Inhaltsfreigabe in Phase 5. | Ziel; rechtliche Freigabe liegt bei der Tischlerei. |
| R20 | Verwalteter Betrieb ohne Serveradministration durch Beschäftigte; Leistungsumfang und Aufwand werden vor Start in Phasen 1 und 6 geprüft. | Ziel unter Anbieterannahmen; höchstens eine externe Stunde monatlich ist noch nicht belegt. |
| R21 | Bau- und Betriebsansatz unter den genannten Grenzen; Anbieter- und Leistungsprüfung in Phasen 1 und 6, Einzelansatz unter [Kosten und Betrieb](#kosten-und-betrieb). | Ziel unter ausdrücklichen Preis- und Mitwirkungsannahmen, kein Angebot. |
| R22 | Tägliche Sicherung und nutzbarer Export; isolierter Wiederherstellungs- und Exporttest innerhalb eines Arbeitstags in Phase 6. | Ziel; geeigneter Anbieter und Zugriff auf alle benötigten Daten vorausgesetzt. |
| R23 | Veröffentlichung in Woche 10 mit mindestens 15 Projekten; Freigabe und öffentlicher Funktionstest in Phase 7. | Ziel unter den Zuliefer-, Anbieter- und Abnahmebedingungen; Rückstand auf 40 Projekte siehe R5. |
| R24 | Kein Shop, keine Preise, kein Kundenlogin, Newsletter oder Chat; Umfangs- und Inhaltsprüfung in Phase 5. | Ziel |

## Kosten und Betrieb

Alle Beträge sind **Schätzungen in Euro netto**, keine Angebote. Da die Budgetbasis noch ungeklärt ist, wird zusätzlich mit angenommenen 20 % Umsatzsteuer gerechnet. Vor Beauftragung ist ein verbindlicher Gesamtpreis einschließlich aller zurechenbaren Leistungen einzuholen.

### Einmaliger Bau

Kalkulationsannahme für das externe Team: **90 €/Stunde netto**.

| Arbeitspaket | Aufwand | Kosten netto |
|---|---:|---:|
| Projektleitung, Anbieterprüfung und Abstimmung | 14 h | 1.260 € |
| Hugo-Templates, Seitenstruktur, Sprachen und Fallback | 30 h | 2.700 € |
| Galerie, Decap-Redaktion, Bilder, Filter, Revisionen und Veröffentlichung | 30 h | 2.700 € |
| EU-Formulardienst: Berechtigungen, Versand, Löschung und Spam-Schutz | 38 h | 3.420 € |
| Inhalte einrichten, Weiterleitungen und Suchmaschinenangaben | 20 h | 1.800 € |
| Qualitäts-, Sicherheits- und Leistungstests, Korrekturen | 24 h | 2.160 € |
| Sicherung, Export, Dokumentation, Schulung und Start | 16 h | 1.440 € |
| **Summe** | **172 h** | **15.480 €** |

Bei einer **Netto-Budgetgrenze** von 18.000 € bleiben rechnerisch **2.520 € netto**. Bei 20 % Umsatzsteuer ergeben sich **18.576 € brutto**: Eine Brutto-Obergrenze von 18.000 € wäre um **576 € überschritten**, eine Reserve bestünde nicht. Gilt die Grenze brutto, muss für denselben Umfang ein Angebot über höchstens **15.000 € netto** vorliegen oder das Budget ausdrücklich geändert werden. Nicht geprüfte Pflichtleistungen werden nicht stillschweigend gestrichen.

Eigenleistungen und ausgeschlossene Fremdleistungen richten sich nach [Annahmen und Mitwirkung](#annahmen-und-mitwirkung); insbesondere sind neue Fotografie, umfangreiche Retusche, externe Übersetzung und Rechtsberatung sowie die spätere externe Bearbeitung weiterer Projekte nicht enthalten.

### Monatlicher Betrieb

Beispielansatz pro Monat, **nicht durch Angebote belegt**; jährliche Zahlungen sind umgelegt. Die Positionen unterstellen eine geeignete verwaltete EU-Dienstkombination für die in [Website und Technik](#website-und-technik) beschriebene Lösung.

| Position | Schätzung netto/Monat |
|---|---:|
| Verwaltetes EU-Hosting für statische Website, Git, Decap-Authentifizierung, Build, Vorschau und SSL | 15 € |
| Verwalteter EU-Formulardienst einschließlich getrenntem Speicher, Löschlauf und Mailtransport | 10 € |
| Domain | 2 € |
| Tägliche Sicherungen einschließlich Formularspeicher und Anhängen | 5 € |
| Externe Betriebskontrolle: durchschnittlich 20 Minuten zu 90 €/h | 30 € |
| **Summe** | **62 € netto; 74,40 € bei 20 % USt.** |

Damit wird die Grenze von **60 € monatlich bereits netto um 2 €**, bei angenommener Bruttogrenze um **14,40 €** überschritten. Für eine Brutto-Obergrenze ist ein verbindlicher Gesamtpreis von höchstens **50 € netto monatlich** erforderlich. Ob eine Dienstkombination diesen Preis ohne Streichung notwendiger Leistungen erreicht, ist offen; bis zum Nachweis sind weder Kosten- noch Betriebsgrenze zugesagt.

Der Ansatz setzt geeignete vorhandene Büro- und Inhaberpostfächer ohne zurechenbare Mehrkosten voraus. Andernfalls sind sie zusätzlich einzurechnen. Angebote müssen außerdem Lizenz-, Speicher-, Traffic-, Build-, Transaktions- und Versandkosten sowie Kosten vereinbarter Wiederherstellungen enthalten. Preis- und Leistungsgrenzen einschließlich etwaiger Mehrverbrauchskosten sind vor Beauftragung zu prüfen.

### Betriebsbedingung

Der Ansatz setzt voraus, dass die verwalteten Dienste Updates, Serverbetrieb, Überwachung und tägliche Sicherungen übernehmen. Die externe Betriebskontrolle prüft insbesondere Sicherungsstatus, Löschlauf und Zustellfehler. **20 Minuten monatlich sind eine Schätzung**, keine Zusage; die Grenze von einer externen Stunde ist nur plausibel, wenn Zuständigkeiten und der tatsächliche Aufwand vertraglich belegt sind.

Vor Beauftragung bestätigen Anbieter und externes Team schriftlich Leistungsumfang, Reaktionszeiten, Datenzugriffe, Wiederherstellungskosten und erwarteten externen Monatsaufwand. Größere Störungen, Inhaltsarbeiten und Änderungen können zusätzlich kosten oder Zeit beanspruchen. Sind sie nicht abgedeckt, bleiben Kosten- und Stundengrenze für diese Fälle offen; das Vorgehen bei Überschreitung steht unter [Risiken und offene Entscheidungen](#risiken-und-offene-entscheidungen).

## Risiken und offene Entscheidungen

### Wesentliche Risiken

| Risiko | Gegenmaßnahme und Folge bei Eintritt |
|---|---|
| Zulieferungen oder Entscheidungen verzögern sich; Fotorechte sind unklar. | Die Projektleitung führt eine Liefer- und Freigabeliste und meldet Abweichungen. Nicht freigegebene Inhalte bleiben unveröffentlicht; gefährdet die Lücke den sicheren Start oder den Mindestumfang, wird der Start verschoben. |
| Die Dienstkombination erfüllt technische, rechtliche oder wirtschaftliche Voraussetzungen nicht. | Die Projektleitung lässt die Leistungs- und Preiszusagen vor Beauftragung schriftlich bestätigen; Entwicklung erprobt kritische Funktionen. Scheitert der Nachweis, wird eine andere Dienstkombination geprüft und gegebenenfalls Termin oder Budget neu entschieden. |
| Bewerbungsdaten werden offengelegt, Nachrichten gehen verloren oder Löschungen erfassen Kopien nicht. | Entwicklung prüft Rechte, Versand, Löschung und Wiederherstellung mit künstlichen Daten. Bei einem Vorfall sperrt sie die Formulare, sichert Daten geschützt und bezieht Inhaber und Datenschutzberatung unverzüglich ein. Meldepflichten werden geprüft; Wiederaufnahme erst nach Behebung und erneutem Test. |
| Rechtstexte oder die Behandlung von Mail, Statistik und Bewerbungsdaten sind rechtlich unzureichend. | Die Tischlerei veranlasst die fachkundige Prüfung anhand der tatsächlichen Dienste und Datenflüsse. Ohne erforderliche Klärung wird die betroffene Verarbeitung nicht freigegeben; gegebenenfalls verschiebt sich der Start. |
| Ladezeit, Barrierefreiheit oder Veröffentlichungszeit verfehlen die Abnahme. | Qualitätssicherung misst früh mit repräsentativen Bildern und Redaktionsabläufen; Entwicklung bessert nach. Bleibt ein Grenzwert verfehlt, ist die Anforderung nicht erfüllt und die Tischlerei entscheidet über Termin oder Budget. |
| Beim Wechsel sind Website oder Mail zeitweise nicht erreichbar; neue Eingaben könnten verloren gehen. | Entwicklung erprobt und überwacht Wechsel und Rückweg gemäß [Umsetzung und Abnahme](#umsetzung-und-abnahme). Bei kritischem Fehler löst sie den Rückweg aus und sichert inzwischen eingegangene Formulardaten geschützt zur getrennten Übergabe. |
| Wartung oder Störungsbehebung überschreitet Kosten- oder Zeitgrenze. | Die Projektleitung klärt vertraglich abgedeckte Aufgaben und erfasst Aufwand und Kosten monatlich. Bei Überschreitung werden Betrieb und Finanzierung neu vereinbart; die Grenzen gelten bis dahin nicht als nachgewiesen. |

### Offene Entscheidungen

Die Architekturentscheidung **Hugo mit Git-gestütztem Browser-CMS** ist durch den Mehrheitsbeschluss getroffen und keine offene Wahl zwischen Hugo und WordPress. WordPress war eine diskutierte Alternative; für Hugo sprechen der statische öffentliche Betrieb und die vorgesehene Trennung geschützter Formulardaten. Ob die benötigte Dienstkombination die Anforderungen tatsächlich erfüllt, ist jedoch offen. Scheitert ihr Nachweis, wird nicht stillschweigend auf WordPress gewechselt: Die Tischrunde beziehungsweise die Tischlerei muss Architektur, Kosten und Termin erneut entscheiden.

Zeitpunkte sind späteste Entscheidungszeitpunkte ab gemeinsamem Projektstart; die Projektleitung dokumentiert Entscheidung und Folgen.

| Entscheidung | Empfehlung | Verantwortlich | Spätestens |
|---|---|---|---|
| Budgetgrenzen netto oder brutto; Umgang mit Überschreitungen | Vorsorglich brutto ansetzen und nur mit verbindlichem Gesamtangebot innerhalb beider Grenzen beauftragen; andernfalls Budget oder Termin ausdrücklich ändern. | Entscheidungsbefugte Ansprechperson der Tischlerei mit Inhabern | Ende Woche 1, vor Beauftragung |
| EU-Dienstkombination, Vertragsumfang und bestehende Domain-/Hostingverträge | Bestehende Verträge und Zugänge prüfen. Für die beschlossene Hugo-/Git-CMS-Architektur nur eine Kombination mit nachgewiesenen EU-Standorten, geeigneten Zugriffsrechten, Sicherungen und bezahlbarem Betrieb wählen. | Tischlerei beauftragt; externes Team prüft | Ende Woche 1 |
| Büro- und Inhaberpostfächer, Mailtransport und Wiederherstellungen | Geeignete, zugriffsbeschränkte Postfächer verwenden und alle zurechenbaren Kosten sowie Lösch- und Wiederherstellungsleistungen im Gesamtpreis erfassen. | Inhaber mit externem Team und Datenschutzberatung | Ende Woche 2 |
| Versand und Zugriff bei Bewerbungen einschließlich privilegierter Infrastrukturzugriffe | Personenleere Bürobenachrichtigung und Inhaltszugriff nur über die beiden Inhaberkonten vorsehen; verbleibende Betreiberzugriffe begrenzen und dokumentieren. Die Auslegung beziehungsweise Abweichung zu R18 ausdrücklich freigeben. | Inhaber mit Datenschutzberatung | Ende Woche 2, vor Umsetzung des endgültigen Mailkonzepts |
| Aufbewahrung und Löschung von Mailkopien und Sicherungen | Löschregeln für alle Kopien einschließlich wiederhergestellter Daten verbindlich festlegen und technisch prüfen; keine unbefristete Archivierung personenbezogener Formulardaten. | Inhaber mit Datenschutzberatung und Anbieter | Ende Woche 3 |
| Formate und Gesamtgröße der Kontaktanhänge | Übliche Bildformate und PDF zulassen; ein anhand der Dienstgrenzen getestetes Gesamtlimit wählen und im Formular nennen, ohne drei zulässige Anhänge grundsätzlich auszuschließen. | Inhaber mit externem Team | Ende Woche 3 |
| Statistik | Zum Start weglassen, sofern keine nachweislich personenbezogene-datenfreie, geprüfte Lösung innerhalb des Betriebsbudgets verfügbar ist. | Tischlerei mit Datenschutzberatung | Ende Woche 6 |
| Rechtstexte und tatsächliche Datenverarbeitung | Individuell fachkundig prüfen und erst nach Abgleich mit den eingesetzten Diensten freigeben. | Tischlerei mit Rechts- und Datenschutzberatung | Ende Woche 8 |
| Fehlende oder nicht rechtzeitig freigegebene Inhalte | Nicht notwendige Einzelinhalte nur verschieben, wenn Mindestumfang und sichere Veröffentlichung erhalten bleiben; andernfalls Start verschieben. | Entscheidungsbefugte Ansprechperson mit Inhabern | Binnen zwei Arbeitstagen nach Meldung, spätestens vor Startfreigabe |
| Zulieferung und Finanzierung der übrigen 25 Projekte | Lieferlose und Freigabetermine für das Nachholziel vereinbaren; externe Unterstützung nur separat beauftragen. | Tischlerei | Ende Woche 10 |

## Mockup

Die angegebenen Öffnungszeiten sind eine **Mockup-Annahme** und vor Veröffentlichung durch die bestätigten Zeiten zu ersetzen.

```html
<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="Tischlerei Lindenhof: Möbel nach Maß, Innenausbau und Restaurierung aus Oberösterreich.">
  <title>Tischlerei Lindenhof – Handwerk für Räume und Menschen</title>
  <style>
    :root{color-scheme:light;--ink:#202820;--green:#294c39;--cream:#f6f3e9;--wood:#ddd0b4;--white:#fff}
    *{box-sizing:border-box}
    body{margin:0;background:var(--cream);color:var(--ink);font:1rem/1.6 system-ui,sans-serif}
    a{color:#173f2a;text-underline-offset:.2em}
    a:hover{text-decoration-thickness:.15em}
    :focus-visible{outline:3px solid #ad5200;outline-offset:3px}
    .skip{position:absolute;left:.5rem;top:-5rem;background:var(--white);padding:.5rem;z-index:2}
    .skip:focus{top:.5rem}
    .wrap{width:min(100% - 2rem,72rem);margin:auto}
    header{background:var(--white);border-bottom:1px solid #a9b3a6}
    .head{display:flex;align-items:center;justify-content:space-between;gap:1rem;flex-wrap:wrap;padding:1rem 0}
    .brand{font-size:1.2rem;font-weight:750;text-decoration:none}
    nav ul,.langs{display:flex;gap:.5rem 1rem;flex-wrap:wrap;list-style:none;padding:0;margin:0}
    nav a,.langs a{display:inline-block;padding:.3rem 0}
    .langs [aria-current]{font-weight:700}
    main section{padding:3.5rem 0}
    .hero{background:#dce6da}
    .hero-grid{display:grid;grid-template-columns:1.1fr 1fr;gap:2rem;align-items:center}
    h1,h2,h3{line-height:1.2}
    h1{font-size:clamp(2.1rem,5vw,4rem);max-width:17ch;margin:.3rem 0 1rem}
    h2{font-size:clamp(1.7rem,3vw,2.4rem);margin:0 0 1rem}
    h3{margin:.8rem 0 .4rem;font-size:1.25rem}
    p{max-width:65ch}
    .eyebrow{font-weight:700;letter-spacing:.06em;text-transform:uppercase;font-size:.85rem}
    .button{display:inline-block;background:var(--green);color:var(--white);padding:.7rem 1rem;text-decoration:none;font-weight:700;border:2px solid var(--green)}
    .button:hover{background:#173525}
    figure{margin:0}
    .photo{display:block;min-height:12rem;background:var(--wood);border:1px solid #8a806c}
    .hero .photo{min-height:19rem}
    figcaption{padding-top:.4rem;font-size:.95rem}
    .grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:1rem}
    .projects{grid-template-columns:repeat(3,minmax(0,1fr))}
    .card{background:var(--white);border:1px solid #c1c9bc;padding:1rem}
    .card p{margin:.4rem 0}
    .alt{background:#e7ede3}
    .two{display:grid;grid-template-columns:1fr 1fr;gap:2rem}
    .steps{padding-left:1.4rem}
    .steps li{padding:.25rem 0}
    footer{background:#20382b;color:var(--white);padding:2.5rem 0}
    footer a{color:var(--white)}
    .foot{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1.5rem}
    footer h2{font-size:1.15rem}
    footer ul{list-style:none;margin:0;padding:0}
    @media(max-width:48rem){
      .hero-grid,.two{grid-template-columns:1fr}
      .grid{grid-template-columns:repeat(2,minmax(0,1fr))}
      .foot{grid-template-columns:1fr 1fr}
    }
    @media(max-width:30rem){
      .grid,.foot{grid-template-columns:1fr}
      main section{padding:2.5rem 0}
    }
  </style>
</head>
<body>
<a class="skip" href="#inhalt">Zum Inhalt springen</a>
<header>
  <div class="wrap head">
    <a class="brand" href="/de/">Tischlerei Lindenhof</a>
    <nav aria-label="Hauptnavigation">
      <ul>
        <li><a href="/de/arbeiten/">Arbeiten</a></li>
        <li><a href="/de/projekte/">Projekte</a></li>
        <li><a href="/de/werkstatt/">Werkstatt &amp; Menschen</a></li>
        <li><a href="/de/lehrstellen/">Lehrstellen</a></li>
        <li><a href="/de/kontakt/">Kontakt</a></li>
      </ul>
    </nav>
    <nav aria-label="Sprache">
      <ul class="langs">
        <li><a href="/de/" lang="de" aria-current="page">Deutsch</a></li>
        <li><a href="/en/" lang="en">English</a></li>
      </ul>
    </nav>
  </div>
</header>

<main id="inhalt">
  <section class="hero">
    <div class="wrap hero-grid">
      <div>
        <p class="eyebrow">Tischlerei Lindenhof · Oberösterreich</p>
        <h1>Aus Holz wird ein Stück Zuhause.</h1>
        <p>Wir fertigen Möbel und Innenräume nach Maß. Von der ersten Skizze bis zum letzten Handgriff arbeiten wir mit Blick für Material, Alltag und die Menschen, die darin leben und arbeiten.</p>
        <a class="button" href="/de/kontakt/">Ihr Vorhaben anfragen</a>
      </div>
      <figure>
        <div class="photo" aria-hidden="true"></div>
        <figcaption>Blick in unsere Werkstatt</figcaption>
      </figure>
    </div>
  </section>

  <section aria-labelledby="arbeiten">
    <div class="wrap">
      <h2 id="arbeiten">Was wir für Sie machen</h2>
      <p>Ob ein einzelnes Möbelstück oder ein ganzer Innenausbau: Wir hören zu, planen sorgfältig und setzen Ideen in Holz um.</p>
      <div class="grid">
        <article class="card">
          <h3>Küchen</h3>
          <p>Durchdachte Küchen, die zu Ihren Wegen und Gewohnheiten passen.</p>
          <a href="/de/arbeiten/kuechen/">Mehr über Küchen</a>
        </article>
        <article class="card">
          <h3>Wohnen</h3>
          <p>Schränke, Tische und Einbauten, maßgefertigt für Ihren Raum.</p>
          <a href="/de/arbeiten/wohnen/">Mehr über Wohnen</a>
        </article>
        <article class="card">
          <h3>Büro</h3>
          <p>Innenausbau und Möbel für Arbeitsräume – auch gemeinsam mit Architektur- und Bauteams.</p>
          <a href="/de/arbeiten/buero/">Mehr über Büro</a>
        </article>
        <article class="card">
          <h3>Restaurierung</h3>
          <p>Wir erhalten, was Bestand hat, und gehen behutsam mit vorhandener Substanz um.</p>
          <a href="/de/arbeiten/restaurierung/">Mehr über Restaurierung</a>
        </article>
      </div>
    </div>
  </section>

  <section class="alt" aria-labelledby="projekte">
    <div class="wrap">
      <h2 id="projekte">Einblicke in unsere Arbeit</h2>
      <p>Jedes Projekt beginnt mit einem Gespräch. In der Galerie zeigen wir, was daraus werden kann.</p>
      <div class="grid projects">
        <article class="card">
          <figure>
            <div class="photo" aria-hidden="true"></div>
            <figcaption>Küche aus Holz</figcaption>
          </figure>
          <h3>Eine Küche nach Maß</h3>
          <p>Platz zum Kochen, Zusammensitzen und Aufbewahren.</p>
        </article>
        <article class="card">
          <figure>
            <div class="photo" aria-hidden="true"></div>
            <figcaption>Einbauschrank im Wohnraum</figcaption>
          </figure>
          <h3>Ein Schrank für den Raum</h3>
          <p>Ein Einbau, der vorhandenen Platz sinnvoll nutzt.</p>
        </article>
        <article class="card">
          <figure>
            <div class="photo" aria-hidden="true"></div>
            <figcaption>Holzarbeiten in einem Büro</figcaption>
          </figure>
          <h3>Arbeiten mit Holz</h3>
          <p>Ein Innenausbau für konzentriertes Arbeiten und Begegnung.</p>
        </article>
      </div>
      <p><a href="/de/projekte/">Alle Projekte ansehen und nach Arbeitsart und Holz filtern</a></p>
    </div>
  </section>

  <section aria-labelledby="anfrage">
    <div class="wrap two">
      <div>
        <h2 id="anfrage">Ihr Weg zur Anfrage</h2>
        <p>Erzählen Sie uns, was Sie vorhaben. Eine fertige Zeichnung ist nicht nötig; auch erste Gedanken helfen uns weiter.</p>
        <ol class="steps">
          <li>Wählen Sie im Kontaktformular die Art Ihrer Arbeit aus.</li>
          <li>Beschreiben Sie Ihr Vorhaben und fügen Sie bei Bedarf bis zu drei Fotos oder Pläne hinzu.</li>
          <li>Wir sehen uns Ihre Anfrage an und melden uns bei Ihnen.</li>
        </ol>
        <a class="button" href="/de/kontakt/">Zum Kontaktformular</a>
      </div>
      <div>
        <h2>Menschen und Werkstatt</h2>
        <p>In unserer Werkstatt in Oberösterreich verbinden wir handwerkliche Erfahrung mit Freude an gut durchdachten Lösungen.</p>
        <p><a href="/de/werkstatt/">Unsere Werkstatt und das Team kennenlernen</a></p>
      </div>
    </div>
  </section>

  <section class="alt" aria-labelledby="lehre">
    <div class="wrap two">
      <div>
        <h2 id="lehre">Lerne das Tischlerhandwerk</h2>
        <p>Du arbeitest gern mit den Händen und möchtest wissen, wie aus Holz ein Möbelstück wird? Bei uns kannst du das Handwerk in der Werkstatt kennenlernen und Schritt für Schritt mitarbeiten.</p>
        <p>Wir nehmen jedes Jahr zwei Lehrlinge auf.</p>
        <a class="button" href="/de/lehrstellen/">Zur Lehre und Bewerbung</a>
      </div>
      <figure>
        <div class="photo" aria-hidden="true"></div>
        <figcaption>Handwerk in der Werkstatt</figcaption>
      </figure>
    </div>
  </section>
</main>

<footer>
  <div class="wrap foot">
    <div>
      <h2>Tischlerei Lindenhof</h2>
      <p>Möbel und Innenräume nach Maß aus Oberösterreich.</p>
      <p><a href="/de/kontakt/">Kontakt aufnehmen</a></p>
    </div>
    <div>
      <h2>Öffnungszeiten</h2>
      <p>Mo–Do 7–17 Uhr<br>Fr 7–12 Uhr</p>
      <p><a href="/de/werkstatt/#oeffnungszeiten">Öffnungszeiten und Anfahrt</a></p>
    </div>
    <div>
      <h2>Rechtliches</h2>
      <ul>
        <li><a href="/de/impressum/">Impressum</a></li>
        <li><a href="/de/datenschutz/">Datenschutz</a></li>
      </ul>
    </div>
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

- M1: openai/gpt-6.1-terra
- M2: openrouter/mistralai/codestral-2508
- M3: anthropic/claude-sonnet-5-5

### Ergebnis

Tisch A, Fassung 25: das Ergebnis des Laufs mit beiden Tischen.

Arbeitsweise: Tisch A: Die Modelle sind abwechselnd am Zug.

Beide Tische haben gleichzeitig am Auftrag gearbeitet.
Basis des Ergebnisses ist das Dokument von Tisch A: 2 von 3 Modellen zogen es im Blindvergleich vor.
Gemeinsame Schlussrunde: 4 von 3 Punkten des anderen Dokuments übernommen; ihre Abstimmung scheiterte, die Basis bleibt das Ergebnis.

- Tisch A: 5 Runden, 1088443 Tokens, $1.7165, nicht einig
- Tisch B: 5 Runden, 1219235 Tokens, $1.7973, nicht einig

- M3 (anthropic/claude-sonnet-5-5), 1: X beantwortet den Auftrag vollständig, grenzt klar aus (Shop, Preise, Login, Newsletter, Chat) und benennt die Abweichungen zu R5 und R18. Y hat gute Ausschlüsse, kürzt aber ohne Not R5 (Filter nicht kombinierbar) und enthält Fehler. Dazu gehören ein kaputter Architekturabschnitt und die Annahme "Englisch erst nach Livegang", die R9 und R23 umgeht.
- M3 (anthropic/claude-sonnet-5-5), 2: X nennt bei den Schritten Dateien und Formate (`site/hugo.yaml`, `site/data/forms.yaml`, `redirects.csv`) und eine Reihenfolge. Y ist bei den Dateien teils konkreter (`cms/config.yml`, `ci/pipeline.yml`). Seine Abschnitte "Architektur" und "Datenfluss" wiederholen sich aber leer ("Backups werden erstellt…") und sagen nichts Prüfbares.
- M1 (openai/gpt-6.1-terra), 1: Beide ordnen R1–R24 zu und benennen Ausschlüsse. X entscheidet aber auch für kombinierbare Galeriefilter und kennzeichnet die Einschränkung bei Bewerbungsbenachrichtigungen ausdrücklich. Y verzichtet zusätzlich auf die Kombination der Filter und behandelt den Fallback widersprüchlich.
- M1 (openai/gpt-6.1-terra), 2: X benennt Dienste, Datenfluss und die zu ändernden Dateien ausreichend konkret; insbesondere richtet es Filter-Backend und Formulardienst getrennt ein. Y lässt das CMS unbestimmt und verwendet für Weiterleitungen widersprüchlich YAML und CSV.

### Vom anderen Tisch übernommene Abschnitte

Keine.

### Entscheidungen des Tischs

- Mit 15 Projekten starten und 40 als nachgelagertes Inhaltsziel planen; Kosten und Termin nur unter ausdrücklich genannten Mitwirkungs- und Anbieterannahmen zusagen. (dafür: M1, M2, M3; von 3)
- take over "Architektur und Werkzeuge" into "Website und Technik": Der Plan verwendet ein statisches Site-Generator-Tool (Hugo) auf EU-Hosting, um die Anforderungen R10-R12 zu erfüllen. Dies würde auch die Anforderungen R13-R16 erfüllen, da statische Websites normalerweise schnell laden und barrierefrei sein können. (dafür: M2, M3; dagegen: M1; von 3)
- take over "Architektur und Werkzeuge" into "Website und Technik": Der Plan verwendet ein statisches Site-Generator-Tool (Hugo) auf EU-Hosting, um die Anforderungen R10-R12 zu erfüllen. Dies würde auch die Anforderungen R13-R16 erfüllen, da statische Websites normalerweise schnell laden und barrierefrei sein können. (dafür: M2, M3; dagegen: M1; von 3)
- take over "Prüfungen je Phase" into "Phasenplan mit Reihenfolge und Abhängigkeiten": The section provides a detailed breakdown of the acceptance criteria for each phase, including the specific tests and measurements that need to be performed. This ensures that each phase is completed successfully and meets the requirements of the project. Additionally, the section includes a list of the acceptance criteria for each phase, which helps to ensure that all requirements are met and that the project is completed on time and within budget. (dafür: M2, M1, M3; von 3)
- take over "Architektur und Werkzeuge" into "Website und Technik": Der Plan verwendet ein statisches Site-Generator-Tool (Hugo) auf EU-Hosting, um die Anforderungen R10-R12 zu erfüllen. Dies würde auch die Anforderungen R13-R16 erfüllen, da statische Websites normalerweise schnell laden und barrierefrei sein können. (dafür: M2, M1; dagegen: M3; von 3)
- take over "Architektur und Werkzeuge" into "Website und Technik": The section describes the architecture and tools that will be used to build the website, including the static site generator Hugo, the Git-based CMS, the form service, the backup service, and the domain service. This ensures that the website is built using the latest technologies and best practices, and that it is hosted on a reliable and secure platform. Additionally, the section includes a list of the technologies and tools that will be used, which helps to ensure that the project is completed on time and within budget. (dafür: M2, M3, M1; von 3)
- take over "Website und Technik" into "Architektur und Werkzeuge": Die andere Tabelle beschreibt die Prüfung hochgeladener Dateien anhand ihres Inhalts, zufällige Dateinamen und Speicherung außerhalb des Webroots sowie die Einschränkung privilegierter Hostingzugriffe konkreter. (dafür: M2, M3; dagegen: M1; von 3)
- take over "Architektur und Werkzeuge" into "Website und Technik": Der Plan verwendet ein statisches Site-Generator-Tool (Hugo) auf EU-Hosting, um die Anforderungen R10-R12 zu erfüllen. Dies würde auch die Anforderungen R13-R16 erfüllen, da statische Websites normalerweise schnell laden und barrierefrei sein können. (dafür: M2, M3, M1; von 3)
- take over "Prüfungen je Phase" into "Phasenplan mit Reihenfolge und Abhängigkeiten": The section provides a detailed breakdown of the acceptance criteria for each phase, including the specific tests and measurements that need to be performed. This ensures that each phase is completed successfully and meets the requirements of the project. Additionally, the section includes a list of the acceptance criteria for each phase, which helps to ensure that all requirements are met and that the project is completed on time and within budget. (dafür: M2, M3, M1; von 3)
- take over "Prüfungen je Phase" into "Phasenplan mit Reihenfolge und Abhängigkeiten": The section provides a detailed breakdown of the acceptance criteria for each phase, including the specific tests and measurements that need to be performed. This ensures that each phase is completed successfully and meets the requirements of the project. Additionally, the section includes a list of the acceptance criteria for each phase, which helps to ensure that all requirements are met and that the project is completed on time and within budget. (dafür: M2, M3, M1; von 3)
- Take over from the other document, section "Phasenplan mit Reihenfolge und Abhängigkeiten", into the section "Umsetzung und Abnahme": Die detailliertere und strukturiertere Planung mit klaren Phasen und Abhängigkeiten (dafür: M3, M1; von 3)
- Take over from the other document, section "Architektur und Werkzeuge", into the section "Website und Technik": Die detailliertere und strukturiertere Beschreibung der Architektur und der verwendeten Technologien (dafür: M2, M3, M1; von 3)
- Take over from the other document, section "Erfüllung der Anforderungen R1 bis R24", into the section "Anforderungen R1 bis R24": Die detailliertere und strukturiertere Beschreibung der Anforderungen und ihrer Erfüllung (dafür: M3, M1; dagegen: M2; von 3)
- Die doppelten Phasenabschnitte unter R1–R24 entfernen, damit Kriterium 3 erfüllt und Platz gespart wird. (dafür: M3, M2, M1; von 3)

### Annahmen

Fragen an die Person, die ohne Antwort blieben; die Modelle sollten eine Annahme treffen und sie im Plan nennen:

- Welche spezifischen Anforderungen hat die Tischlerei Lindenhof, die nicht in den Anforderungen (R1-R24) genannt sind?
- Wer liefert und bearbeitet die Fotos der 40 Projekte und die englischen Texte, und gibt es schon einen Domain- und Hosting-Vertrag?
- Wer liefert bis wann die freigegebenen Texte, Fotos, Übersetzungen und die Liste der 60 bisherigen Adressen, und wer entscheidet bei ausbleibender Lieferung?

### Abstimmungen

Abstimmungsrunden: 5.

| Runde | Fassung | Modell | Stimme | Zählt als Zustimmung |
|---|---|---|---|---|
| 1 | 9 | M3 (anthropic/claude-sonnet-5-5) | Ablehnung | nein |
| 1 | 9 | M1 (openai/gpt-6.1-terra) | Ablehnung | nein |
| 1 | 9 | M2 (openrouter/mistralai/codestral-2508) | Zustimmung | nein: the words it gives for criterion 1, 8 are not in the plan |
| 2 | 17 | M2 (openrouter/mistralai/codestral-2508) | Zustimmung | nein: the words it gives for criterion 3, 7 are not in the plan |
| 2 | 17 | M3 (anthropic/claude-sonnet-5-5) | Zustimmung | ja |
| 2 | 17 | M1 (openai/gpt-6.1-terra) | Ablehnung | nein |
| 3 | 20 | M2 (openrouter/mistralai/codestral-2508) | Zustimmung | nein: the words it gives for criterion 4 are not in the plan |
| 3 | 20 | M1 (openai/gpt-6.1-terra) | Zustimmung | ja |
| 3 | 20 | M3 (anthropic/claude-sonnet-5-5) | Ablehnung | nein |
| 4 | 23 | M3 (anthropic/claude-sonnet-5-5) | Zustimmung | ja |
| 4 | 23 | M1 (openai/gpt-6.1-terra) | Zustimmung | nein: the words it gives for criterion 8 are not in the plan |
| 4 | 23 | M2 (openrouter/mistralai/codestral-2508) | Zustimmung | ja |
| 5 | 25 | M2 (openrouter/mistralai/codestral-2508) | Zustimmung | nein: the words it gives for criterion 4, 7 are not in the plan |
| 5 | 25 | M1 (openai/gpt-6.1-terra) | Zustimmung | nein: the words it gives for criterion 8 are not in the plan |
| 5 | 25 | M3 (anthropic/claude-sonnet-5-5) | Zustimmung | ja |
| 1 | 28 | M3 (anthropic/claude-sonnet-5-5) | Ablehnung | nein |
| 1 | 28 | M1 (openai/gpt-6.1-terra) | Ablehnung | nein |
| 1 | 28 | M2 (openrouter/mistralai/codestral-2508) | Ablehnung | nein |

### Einwände, die noch stehen

Keine.

### Notizen

Keine.

### Kosten

Beide Tische zusammen: 2307678 Tokens, $3.5139 (Vergleich und Schlussrunde kommen hinzu).
Der letzte Lauf auf dieser Aufgabe hat insgesamt 2669165 Tokens, $4.0973 verbraucht.
