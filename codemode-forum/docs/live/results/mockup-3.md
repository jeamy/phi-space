# Plane eine Website nach den Anforderungen im hochgeladenen Dokument (website-requirements.md). Der Plan sagt, was womit 

## Ziel, Umfang und Annahmen

Die Website richtet sich an Privatkundschaft für maßgefertigte Möbel, Architekturbüros und Bauherrschaft für Innenausbau sowie Bewerbende für die jährlich zwei Lehrstellen.

**Seitenstruktur:** Startseite; je eine Seite für Küchen, Wohnen, Büro und Restaurierung; Projektgalerie mit Projektseiten und Filterlinks nach Arbeitsart und Holz; Werkstatt und Menschen mit Öffnungszeiten und Karte; Lehrstellen mit Bewerbungsformular; Kontakt mit Anfrageformular; Impressum und Datenschutz. Deutsch ist die Ausgangssprache; Englisch wird nachgereicht, fehlende englische Seiten zeigen Deutsch mit Hinweis. Die Galerie startet mit mindestens 15 statt 40 Projekten; die weiteren 25 werden nach dem Start eingeplant. Details und Nachweise stehen in [Erfüllung der Anforderungen](#erfüllung-der-anforderungen).

**Ausgeschlossen:** Shop, Preisangaben, Kundenlogin, Newsletter und Chat. Das geschützte Abrufverfahren für Bewerbungen ist kein Kundenlogin.

**Annahmen mangels Rückmeldung:**

- **Gestaltung:** Die Tischlerei hat zunächst keinen verbindlichen Markenleitfaden. Angenommen werden eine ruhige, handwerkliche Gestaltung, warme Holztöne und gut lesbare Schrift; die Inhaber geben sie bis Ende Woche 2 frei.
- **Inhalte und Rechte:** Eine von der Tischlerei benannte Inhaltsverantwortliche koordiniert Fotos und deutsche Texte; Herkunft und Umfang bereits vorhandenen Materials sind ungeklärt. Die Tischlerei liefert bis Ende Woche 3 mindestens 15 vollständig dokumentierte Projekte mit je 5–12 Fotos, Jahr, Materialien und Text sowie nachweisbaren Bild- und Persönlichkeitsrechten; sie gibt diese bis Ende Woche 4 frei. Die Inhaltsverantwortliche koordiniert auch die englischen Übersetzungen. Für die übrigen 25 Projekte werden bis zum Start Liefer- und Freigabetermine vereinbart.
- **Entscheidungen und Altbestand:** Eine Inhaberin oder ein Inhaber bündelt fachliche und rechtliche Freigaben. Die Tischlerei stellt bis Ende Woche 2 alle 60 alten URLs und, soweit vorhanden, den Zugriff auf den Altbestand bereit.
- **Betreuung:** Eine externe Betreuungsperson oder Agentur wird bis Ende Woche 2 benannt; die Tischlerei übernimmt die redaktionelle Pflege. Ob Betreuung und Dienste die Betriebsgrenzen einhalten, ist vor Beauftragung anhand von Angeboten und einem Praxistest zu klären.

Diese Termine sind Planungsannahmen, keine Zusagen. Fehlen Material, Rechte oder Freigaben, sind Umfang und Starttermin neu zu entscheiden; die Galerie startet nicht mit ungeklärten Rechten.

## Architektur und Betriebsmodell

### Bausteine und Redaktion

**Entscheidung:** Hugo erzeugt HTML und optimierte Bilder; ein verwaltetes Headless-CMS mit EU-Datenhaltung liefert Inhalte und Medien über eine API. Der Build läuft bei einem verwalteten EU-Dienst; das Ergebnis wird als statische Dateien auf EU-Hosting veröffentlicht. Es gibt keinen selbst betriebenen Server. Das konkrete CMS und die Dienste werden vor Beauftragung anhand der folgenden Abnahmekriterien gewählt; ihre Verfügbarkeit, Preise und Grenzen sind noch nicht belegt.

- Zwei Redaktionskonten mit MFA und Rollen bearbeiten im Browser strukturierte Seiten, Projekte, Übersetzungen, Öffnungszeiten und SEO-Felder. Pflichtfelder, Bildrechte und Projektkategorien werden im CMS geprüft; ein Redaktionsleitfaden erklärt die Oberfläche.
- Der CMS-Webhook startet nach dem **Speichern zur Veröffentlichung** automatisch einen Hugo-Build und ersetzt die öffentliche Version erst nach erfolgreichem Build vollständig. Entwürfe bleiben unveröffentlicht; eine geschützte Vorschau zeigt den Entwurfsstand über einen separaten Build. Vorschauzugang ist auf Redaktion und beauftragte Umsetzung beschränkt und wird nicht indexiert.
- Ziel ist **höchstens fünf Minuten vom Speichern bis zur öffentlichen Sichtbarkeit**, einschließlich Warteschlange, Build und Cache-Aktualisierung. Vor Anbieterentscheidung mit einem realistischen Bestand und mehrfachen Änderungen messen; bei Fehlschlag Verfahren oder Dienst wechseln. Ein fehlgeschlagener Build lässt die letzte funktionierende Version online und alarmiert die Betreuung.
- Das CMS hält mindestens 90 Tage Seitenversionen einschließlich Medienreferenzen vor und ermöglicht den beiden Redaktionskonten, eine Version als neuen Stand wiederherzustellen und erneut zu veröffentlichen. Medien selbst bleiben während dieser Frist verfügbar. Ein Wiederherstellungstest ist Auswahlbedingung.
- Originalfotos bis 12 MB werden im Browser hochgeladen und in EU-Speicherung abgelegt. Hugo erzeugt beim Build mehrere Bildbreiten und moderne Formate mit Fallback; `srcset`, passende Größen, Bildmaße und verzögertes Laden unterhalb des sichtbaren Bereichs begrenzen Datenmenge und Layoutsprünge. Das wichtigste sichtbare Bild wird nicht verzögert geladen. Alternativtexte werden redaktionell gepflegt. Upload-, Speicher- und Build-Limits sowie die Fünf-Minuten-Grenze sind mit dem geplanten Bildbestand zu prüfen.

Die Projektliste und Filterkombinationen werden beim Build vorgerendert: je Arbeitsart, je Holz und je vorhandener Kombination eine eigene URL; Links und Seitennavigation funktionieren ohne JavaScript. Die URLs sind stabil und indexierbar; kanonische URLs und Sitemap verhindern unbeabsichtigte Dubletten. Deutsch und Englisch erhalten getrennte URLs. Fehlt die englische Fassung einer Seite, erzeugt der Build unter der englischen URL den deutschen Inhalt mit sichtbarem Hinweis; vorhandene englische Fassungen ersetzen diesen Fallback nach Veröffentlichung.

### Formulare und Datenbetrieb

Für Kontakt und Bewerbung wird ein **verwalteter EU-Formulardienst** mit EU-Speicherung und automatischer Löschung benötigt; die statische Website sendet per HTTPS an dessen Endpunkt. Der Dienst muss Dateigrenzen serverseitig durchsetzen, Anhänge auf Schadsoftware prüfen, Eingaben validieren und Spam ohne Drittanbieter außerhalb der EU begrenzen. Kontakt und Bewerbung werden getrennt gespeichert und berechtigt.

**Offener Widerspruch:** R18 verlangt E-Mail-Zustellung an das Büro und zugleich Bewerbungen nur für die beiden Inhaber. Daher soll das Bewerbungsformular eine inhaltsfreie E-Mail mit geschütztem Abruflink an ein ausschließlich den beiden Inhabern zugängliches Büro-Postfach senden; der Abruf erfordert persönliche Konten mit MFA. Anfragen gehen per E-Mail an das allgemeine Büro. Ob die Link-Benachrichtigung als geforderte Zustellung der Bewerbung per E-Mail genügt, ist vor Umsetzung mit der Tischlerei und rechtlicher Beratung zu entscheiden; bis dahin ist R18 nicht vollständig nachgewiesen. Auch Betreiber können technisch unter Umständen Zugriff haben: vertragliche und technische Zugriffsbeschränkungen sind zu prüfen, absolute Exklusivität wird nicht behauptet.

Der Dienst muss Einreichungen **und Anhänge sechs Monate nach Eingang** automatisch löschen; Löschung, Fehlversand und Wiederherstellung sind zu testen. Die Tischlerei legt für erhaltene E-Mails und Anhänge eine dazu passende Löschregel fest; Backups dürfen gelöschte Formulardaten nicht dauerhaft wiederherstellen. Ein Auftragsverarbeitungsvertrag, EU-Unterauftragnehmer und Zugriffsprotokolle sind Voraussetzung. Ob ein Dienst alle Bedingungen innerhalb der Betriebsgrenzen erfüllt, ist offen.

CMS-Inhalte, Originalmedien, Konfiguration und Weiterleitungen werden täglich automatisiert gesichert; ein vom Anbieter unabhängiger Export in gebräuchlichen Formaten und ein dokumentierter Rückimport verhindern Anbieterbindung. Formulardaten werden getrennt, verschlüsselt und mit begrenzter Aufbewahrung gesichert. Regelmäßige Rücksicherungstests müssen die Wiederherstellung binnen eines Arbeitstags einschließlich Website und berechtigter Daten belegen. Zustimmungspflichtige Cookies und personenbezogene Statistik werden nicht eingesetzt; falls eine Statistik gewünscht ist, nur nach Prüfung tatsächlich anonymer, EU-gehosteter Auswertung. Die konkreten Prüfschritte, Zuständigkeiten und Kosten stehen in [Ablauf und Zuständigkeiten](#ablauf-und-zuständigkeiten) und [Aufwand, Kosten und Entscheidung zum Umfang](#aufwand-kosten-und-entscheidung-zum-umfang).

## Ablauf und Zuständigkeiten

**Rollen:** Die technische Leitung (TL) verantwortet Architektur, Integration und Abnahmeumgebung; eine Entwicklerin oder ein Entwickler (DEV) setzt Templates, Builds und Schnittstellen um. Die Inhaltsverantwortliche (IV) der Tischlerei liefert und pflegt Inhalte; eine Inhaberin oder ein Inhaber (IH) gibt sie und rechtliche Texte frei. Die externe Betreuung (BT) übernimmt nach Übergabe die vereinbarten Betriebskontrollen. Eine Rechtsberatung (RB) prüft die Rechtstexte und Datenverarbeitung. Eine Person kann mehrere Rollen übernehmen; die Tischlerei benennt IV, IH und BT nach den Annahmen in [Ziel, Umfang und Annahmen](#ziel-umfang-und-annahmen).

**Arbeitsregel:** Phasen bauen auf dem jeweils abgenommenen Stand auf. Das Projekt beginnt ohne vorhandenen Quellcode; die folgenden Pfade sind neu und werden in der genannten Phase angelegt. CMS-Inhalte werden als JSON und Medien als Originaldateien exportiert; Zugangsdaten liegen nicht im Repository. Tests laufen zunächst auf einer zugangsgeschützten, nicht indexierten Staging-Adresse mit Testdaten. Bei einem fehlgeschlagenen Check bleibt der zuletzt erfolgreiche Stand stehen; die Phase wird vor der nächsten korrigiert.

### Phase 1 – Dienstprobe und Grundgerüst, Woche 1

1. **TL** holt Angebote und Vertragsunterlagen für CMS, Build und Hosting, Formulare, Mail und Sicherung ein. Sie dokumentiert Grenzen, EU-Datenorte, Berechtigungen und einen Ende-zu-Ende-Probelauf in `docs/dienstpruefung.md` (new). Die Entscheidungskriterien stehen in [Architektur und Betriebsmodell](#architektur-und-betriebsmodell).
2. **DEV** legt das Hugo-Projekt mit `hugo.toml` (new), `layouts/index.html` (new), `assets/css/site.css` (new) und `content/_index.de.md` (new) an. `README.md` (new) beschreibt lokale Installation und Build; `config/build.yml` (new) beschreibt den verwalteten Build und die Veröffentlichung nach Staging.
3. **TL und DEV** richten Staging und getrennte Dienstkonten ein. **Risiko:** Eine falsche Zieladresse könnte bestehende Dienste oder DNS verändern. Deshalb vorerst keine Änderung an produktiver Domain oder Altserver; bei fehlerhaftem Staging-Deployment auf den vorherigen Build zurücksetzen und Zugang sperren.

**Endstand und Check:** Die geschützte Staging-Startseite ist als statische Seite erreichbar; `hugo --minify` läuft ohne Fehler. TL prüft die Angebote und führt mit einem Testinhalt Speichern, Build, Veröffentlichung und Zeitmessung durch. Scheitert ein zwingendes Dienstkriterium oder ist es unbelegt, wird kein langfristiger Vertrag darauf gestützt; Ersatz prüfen und Auswirkungen auf Termin und Budget entscheiden.

### Phase 2 – Inhaltsmodell und Redaktion, Wochen 2–3

**Voraussetzung:** Phase 1 ist abgenommen und die für die Probe benötigten Dienste sind zugänglich.

1. **DEV** definiert Felder, Validierung und Rollen im gewählten CMS; `config/cms-schema.json` (new) hält das übertragbare Inhaltsmodell für Seiten, Projekte, Medien, Übersetzungen und SEO fest. `scripts/export-content.sh` (new) exportiert Inhalte und Medienreferenzen; `data/` (new) nimmt den für den Build erzeugten JSON-Export auf.
2. **DEV** verbindet CMS-Webhook, Produktions- und Entwurfsbuild sowie Alarmierung mit `config/build.yml`. **IV** testet mit zwei getrennten Redaktionskonten Upload, Entwurf, Vorschau, Veröffentlichung und Wiederherstellung; `docs/redaktion.md` (new) hält die tatsächlich funktionierenden Schritte fest.
3. **IV und IH** beginnen Lieferung und Freigabe der Inhalte; **DEV** verwendet bis dahin gekennzeichnete interne Testdaten. **Risiko:** Versehentlich veröffentlichte Entwürfe oder überschriebene Inhalte. Entwürfe bleiben vom öffentlichen Build getrennt; vor Schemaänderungen Export und Version sichern. Bei Fehlern letzte CMS-Version wiederherstellen und erneut bauen.

**Endstand und Check:** Staging zeigt eine aus CMS-Daten gebaute Seite. IV lädt ein 12-MB-Testfoto hoch, ändert eine Seite und sieht sie nach Veröffentlichung innerhalb von fünf Minuten öffentlich auf Staging; ein unveröffentlichter Entwurf erscheint nur in der geschützten Vorschau. Anschließend stellt IV eine ältere Version einschließlich Bild wieder her. Schlägt einer der Tests mit dem vereinbarten realistischen Datenbestand fehl, ist die Phase nicht abgenommen.

### Phase 3 – Seiten, Galerie und Sprachen, Wochen 3–5

**Voraussetzung:** Das Inhaltsmodell und der Redaktionsablauf aus Phase 2 funktionieren.

1. **DEV** ergänzt Seitengerüst, Navigation und wiederverwendbare Bausteine in `layouts/_default/baseof.html` (new), `layouts/_default/single.html` (new) und `layouts/partials/` (new). `assets/css/site.css` erhält responsives Layout, sichtbare Fokuszustände und ausreichende Kontraste.
2. **DEV** erstellt Arbeitsarten, Werkstatt, Lehrstellen und Kontakt zunächst mit freigegebenen oder internen Testinhalten in `content/arbeiten/` (new), `content/werkstatt/` (new), `content/lehrstellen/` (new) und `content/kontakt/` (new). Die Werkstattkarte wird ohne externes Karten-Skript eingebunden; ihr Inhalt muss ohne Bild verständlich sein.
3. **DEV** ergänzt Projektseiten, Bildverarbeitung und vorgerenderte Filter in `layouts/projekte/` (new), `content/projekte/` (new) und `scripts/generate-filters.py` (new). Danach folgen Sprachrouting und deutscher Fallback im Hugo-Build; **IV** pflegt deutsche und vorhandene englische Inhalte.
4. **Risiko:** Fehler im Import oder bei Bildtransformationen können Inhalte verlieren oder falsche Fassungen veröffentlichen. Originale und Export vor jedem Massenimport sichern; zuerst einen einzelnen Testdatensatz importieren. Bei Fehlern Import zurücknehmen und den letzten erfolgreichen Staging-Build wiederherstellen.

**Endstand und Check:** Alle vorgesehenen Seitentypen sind auf Staging erreichbar; Filter und Sprachwechsel funktionieren ohne JavaScript. DEV prüft je Arbeitsart, Holz und vorhandener Kombination die URL und Ergebnisliste sowie eine fehlende englische Fassung samt Hinweis. TL testet Tastaturbedienung und Screenreader-Stichproben und misst eine Galerie-Erstladung unter 1,5 MB sowie das größte sichtbare Element innerhalb von 2,5 Sekunden unter 4G-Bedingungen. Fehlende Inhalte oder nicht bestandene Messungen verhindern die Abnahme.

### Phase 4 – Formulare, Recht und Wiederherstellung, Wochen 5–7

**Voraussetzung:** Seiten und Inhaltsmodell aus Phase 3 stehen; der ausgewählte Formulardienst hat die in [Architektur und Betriebsmodell](#architektur-und-betriebsmodell) genannten Fähigkeiten nachgewiesen.

1. **DEV** bindet Kontakt- und Bewerbungsformulare in `layouts/kontakt/` (new) und `layouts/lehrstellen/` (new) an getrennte Dienst-Endpunkte an. `config/forms.json` (new) dokumentiert Feldregeln, Dateigrenzen, getrennte Berechtigungen, Benachrichtigung und Löschfristen ohne Geheimnisse.
2. **TL und IH** richten persönliche Inhaberkonten mit MFA und das dafür bestimmte Postfach ein. **RB und IH** geben Verarbeitung, E-Mail-Verfahren und Rechtstexte frei; **IV** pflegt Impressum und Datenschutz über `content/impressum/` (new) und `content/datenschutz/` (new).
3. **TL** richtet tägliche Sicherung und unabhängigen Export ein; `docs/wiederherstellung.md` (new) beschreibt Rücksicherung, Verantwortliche und Prüfung gelöschter Formulardaten. **Risiko:** Testeinsendungen oder Sicherungen könnten personenbezogene Daten offenlegen oder gelöschte Daten zurückbringen. Nur synthetische Testdaten verwenden, Rechte getrennt prüfen und Rücksicherung isoliert durchführen; bei Fehlkonfiguration Endpunkt deaktivieren, Zugriff entziehen und nach dokumentiertem Vorfallverfahren handeln.

**Endstand und Check:** Beide Formulare sind auf Staging benutzbar und zeigen Erfolg oder verständliche Fehler. TL prüft Pflichtfelder, PDF über 5 MB, unerlaubte Dateitypen, mehr als drei Anfrageanhänge, Spambegrenzung, Benachrichtigung und Abrufrechte mit Testkonten; ein nicht berechtigtes Konto muss abgewiesen werden. Ein Löschtest mit verkürzter Testfrist belegt die automatische Löschung von Datensatz und Anhang; die Produktionsregel wird auf sechs Monate geprüft. BT stellt Website, Inhalte und zulässige Daten in einer isolierten Umgebung wieder her und misst höchstens einen Arbeitstag. Offene rechtliche Zustimmung zum Bewerbungsverfahren bleibt als Abnahmevorbehalt bestehen.

### Phase 5 – Migration und Gesamtprüfung, Wochen 7–9

**Voraussetzung:** Phase 4 ist technisch abgenommen; freigegebene Inhalte, Rechte und Alt-URLs liegen vor.

1. **IV** erfasst mindestens 15 freigegebene Projekte mit Bildalternativen und prüft die Zuordnung zu Arbeitsarten und Holz. **IH** gibt Inhalte, Karte, Öffnungszeiten und Rechtstexte frei.
2. **DEV** erfasst die 60 alten URLs und Ziele in `data/redirects.csv` (new); `scripts/check-redirects.py` (new) prüft Vollständigkeit, erreichbare Ziele und Schleifen. Hosting-Regeln werden daraus erzeugt und zunächst nur auf Staging angewandt.
3. **DEV** ergänzt Seitentitel, Beschreibungen, strukturierte Geschäftsdaten und Sitemap in `layouts/partials/seo.html` (new) und `layouts/sitemap.xml` (new). **TL** führt die Gesamtprüfung gegen [Erfüllung der Anforderungen](#erfüllung-der-anforderungen) durch.
4. **Risiko:** Migration kann falsche Weiterleitungen, fehlende Medien oder unbeabsichtigt veröffentlichte Daten erzeugen. Vor Import und Regeländerung CMS-Export, Medienliste und bisherige Hosting-Konfiguration sichern. Bei Fehlern Import oder Regeldatei zurücksetzen und den vorherigen Build erneut veröffentlichen.

**Endstand und Check:** Staging enthält den freigegebenen Startumfang. Der Redirect-Check muss alle 60 gelieferten Alt-URLs ohne Schleife auf erreichbare, passende Ziele prüfen. TL wiederholt Leistungs-, Tastatur-, Screenreader-, Sprach-, Formular- und Wiederherstellungs-Stichproben; ein automatisierter Accessibility-Check ergänzt, ersetzt aber nicht die manuelle Prüfung. IH prüft Inhalte und gibt den konkreten Staging-Build schriftlich frei. Fehlende Rechte, kritische Barrieren oder fehlgeschlagene Prüfungen blockieren den Start.

### Phase 6 – Start und Übergabe, Woche 10

**Voraussetzung:** Phase 5 ist abgenommen; Verträge, DNS-Zugriff, Betriebszuständigkeit und rechtliche Freigaben liegen vor.

1. **TL** sichert die aktuelle DNS- und Hosting-Konfiguration sowie den letzten Stand der Altseite; sie notiert TTL, Zuständigkeiten und Rückweg in `docs/start-und-rueckfall.md` (new). **DEV** veröffentlicht den freigegebenen Build und die geprüften Weiterleitungen; **TL** schaltet erst danach die Domain um.
2. **Risiko:** DNS-, TLS- oder Weiterleitungsfehler können die Website oder bestehende Maildienste beeinträchtigen. Vor der Änderung DNS-Zonenstand exportieren und Mail-Einträge unverändert lassen. Bei kritischem Fehler Domain auf den gesicherten Altstand zurückstellen beziehungsweise Hosting auf den letzten funktionierenden Build zurücksetzen; TL prüft anschließend Website und Mailzustellung.
3. **IV und BT** erhalten `docs/redaktion.md`, `docs/wiederherstellung.md` und `docs/start-und-rueckfall.md`. **IH, IV und BT** terminieren die Nachlieferung der übrigen Projekte und die laufenden Kontrollen.

**Endstand und Check:** Unter der eigenen Domain sind die freigegebenen Seiten per HTTPS erreichbar. TL prüft exemplarisch echte Alt-URLs, beide Sprachwege, Filter, eine synthetische Testeinsendung je Formular, Benachrichtigungen, Mailzustellung, Sitemap und Sicherungsstatus. IV veröffentlicht eine kleine freigegebene Änderung und misst die Sichtbarkeit; BT demonstriert Export und Rückweg. IH erklärt erst nach bestandenen Checks und geklärten Abnahmevorbehalten den Start.

**Nach Übergabe:** BT kontrolliert monatlich Build- und Sicherungsalarme sowie Löschstatus und protokolliert Aufwand und Auffälligkeiten. Wiederherstellung und unabhängiger Export werden regelmäßig praktisch getestet; deren tatsächlicher Aufwand zählt zur Betriebsgrenze. Wird sie überschritten, müssen Dienste oder Leistungsumfang neu entschieden werden.

## Aufwand, Kosten und Entscheidung zum Umfang

Alle Beträge sind **unbelegte Planungsschätzungen**; Angebote und Steuersituation können sie verändern. Die Grenzen aus R21 gelten als **Endbeträge inklusive Umsatzsteuer**. Das ist eine Annahme: Ob die Tischlerei vorsteuerabzugsberechtigt ist, klärt IH in Woche 1. Dann gelten die Nettowerte. Eigenleistung von IV und IH ist nicht bezahlt, braucht aber Kapazität.

### Einmaliger Bauaufwand

Für TL, DEV und RB werden 90 €/h netto angesetzt (Schätzung). Die Stunden sind je Phase kumuliert.

| Phase | Stunden extern | Netto |
|---|---:|---:|
| Phase 1 – Dienstprobe und Grundgerüst | 28 h | 2.520 € |
| Phase 2 – Inhaltsmodell und Redaktion | 28 h | 2.520 € |
| Phase 3 – Seiten, Galerie und Sprachen | 48 h | 4.320 € |
| Phase 4 – Formulare, Recht und Wiederherstellung | 33 h | 2.970 € |
| Phase 5 – Migration und Gesamtprüfung | 28 h | 2.520 € |
| Phase 6 – Start und Übergabe | 14 h | 1.260 € |
| **Summe** | **179 h** | **16.110 € netto = 19.332 € brutto** |

Bei 20 % USt. liegt die Schätzung 1.332 € über 18.000 €. Enthalten sind Einrichtung, Tests, Schulung und Rechtsprüfung; nicht enthalten sind Fotografie, Textarbeit, Übersetzung, Bildrechte und die Erfassung der 25 Folgeprojekte durch Externe. Eigenleistung von IV und IH: geschätzt 70–100 h für den Start, später 25–50 h für die 25 Folgeprojekte.

### Entscheidung zum Bau

Entschieden wird in dieser Reihenfolge der Hebel; sie senken zusammen rund 1.800 € brutto und schaffen eine Reserve:

1. **Festpreis:** Beauftragt wird nur mit Festpreisangebot ≤ 18.000 € brutto einschließlich Rechtsprüfung. Ohne Vorsteuerabzug ist das die verbindliche Obergrenze.
2. **Eigenleistung statt Fremdstunden:** IV übernimmt Dateneingabe und Alternativtexte in Phase 5 sowie das Testen in Phase 2 und 6 und spart DEV/TL etwa 8 h (720 € netto). Die Eigenleistung steigt dadurch auf 80–110 h; IH bestätigt die Kapazität in Woche 1.
3. **Kürzung von Phase 3:** Die Sprachfassung Englisch wird nur als Fallback gebaut (deutscher Inhalt mit Hinweis, R9), keine eigenen englischen Vorlagen. Zudem wird `scripts/generate-filters.py` (new) nur für die Filter je Arbeitsart und je Holz erzeugt, nicht für alle Kombinationen. Ersparnis geschätzt 8 h (720 € netto).
4. **Gebündelte Dienste:** Ein Anbieter für Build und Hosting mit Formularen reduziert Einrichtung in Phase 1 und 4 um geschätzt 4 h (360 € netto); Voraussetzung ist der Nachweis aller Kriterien aus [Architektur und Betriebsmodell](#architektur-und-betriebsmodell).
5. **Nicht gekürzt:** Barrierefreiheits-, Datenschutz-, Wiederherstellungs- und Redirect-Prüfungen bleiben.

Rechnung: 19.332 € − 20 % × 1.800 € netto (2.160 €) ≈ 17.170 € brutto. Das ist eine Schätzung, kein Angebot. Wird der Festpreis dennoch überschritten, erhöht **IH das Baubudget** (Fallback) bis höchstens 20 %, also 21.600 €, oder streicht den Englisch-Fallback aus dem Start; darüber entscheidet IH in Woche 1 vor Beauftragung.

### Laufender Betrieb

| Bestandteil | Netto/Monat |
|---|---:|
| CMS einschließlich Medien und Versionen | 15 € |
| Build und statisches Hosting | 8 € |
| Formulardienst mit Löschung und Benachrichtigung | 8 € |
| Mail/Postfachanteil | 4 € |
| Sicherung und Export | 4 € |
| Domainanteil | 1 € |
| Dienste zusammen | 40 € |
| Betreuung ursprünglich 1 h zu 60 € | 60 € |

Ursprünglich 100 € netto, 120 € brutto – das überschreitet 60 € deutlich. Entscheidung:

- **Betreuung als Pauschale** mit höchstens 15 € netto/Monat (rund 15 Minuten Kontrolle, Alarme, Löschstatus) verhandeln; Wiederherstellungstests quartalsweise durch die Tischlerei selbst mit Anleitung aus `docs/wiederherstellung.md` (new), Störfälle nach Aufwand zu festem Stundensatz. Die Stundengrenze von R20 bleibt maßgeblich; wird sie im Betriebsversuch überschritten, gilt die Entscheidung unten.
- **Dienste bündeln** (CMS-Tarif mit Medien und Formularen, ein Hoster mit Build): Ziel 30 € netto statt 40 €.
- Ziel-Summe: 45 € netto, rund 54 € brutto (Schätzung, Reserve ca. 6 €).
- **Fallback:** Liegen die Gesamtangebote bis Ende Woche 1 über 60 € brutto, erhöht IH das Betriebsbudget ausdrücklich auf den Angebotswert oder streicht die Betreuungspauschale zugunsten reiner Störfallabrechnung. Ein ungeprüft billigerer Dienst gilt nicht als Lösung.

### Umfang und Termin

- 15 Startprojekte; die 25 weiteren sind verbindlich terminierter Nachlieferumfang außerhalb des Baupreises (R23).
- Zehn Wochen sind ein Planungsziel bei rechtzeitigen Inhalten, Rechten und Entscheidungen. Verschiebung statt Umgehung der Abnahme; TL und IH entscheiden.

### Prüfung der Kostenentscheidung

Dies ist ein Check, der scheitern kann, und er liegt in Phase 1: TL legt bis Ende Woche 1 in `docs/dienstpruefung.md` (new) die Angebote vor. Der Check fällt durch, wenn Festpreis > 18.000 € brutto oder Betrieb > 60 € brutto/Monat; dann greift der jeweilige Fallback durch IH, ohne den sich Phase 2 nicht beginnen lässt. In Phase 6 wird die Betreuungszeit protokolliert; zwei Monate über einer Stunde lösen eine Neuverhandlung aus.

Offene Anbieter- und Freigabepunkte stehen unter [Risiken und offene Entscheidungen](#risiken-und-offene-entscheidungen), Phasen unter [Ablauf und Zuständigkeiten](#ablauf-und-zuständigkeiten).

## Erfüllung der Anforderungen

**Status:** Die folgende Zuordnung beschreibt den geplanten Nachweis, keine bereits erfüllte Abnahme. Die genannten Phasen und ihre durchfallfähigen Checks stehen unter [Ablauf und Zuständigkeiten](#ablauf-und-zuständigkeiten).

| Nr. | Lösung und überprüfbarer Nachweis |
|---|---|
| **R1** | Maßmöbel für Privatkundschaft sind über Arbeitsarten, passende Projekte und Anfrageweg auffindbar. **Nachweis:** In Phase 5 den Weg von der Startseite zu Küchen, Wohnen und Kontakt durchspielen. |
| **R2** | Arbeitsarten und Projekte zeigen auch Innenausbau als Angebot für Architektur und Bauherrschaft. **Nachweis:** IH prüft in Phase 5 die freigegebenen Texte und den Anfrageweg auf Eignung für diese Zielgruppe. |
| **R3** | Die Lehrstellenseite spricht Bewerbende an und nennt die Annahme von zwei Lehrlingen jährlich. **Nachweis:** IH prüft Aussage und Weg zum Bewerbungsformular in Phase 5. |
| **R4** | Küchen, Wohnen, Büro und Restaurierung erhalten jeweils eine eigene Seite mit Fotos und kurzem Text. **Nachweis:** In Phase 5 alle vier Seiten einschließlich Bildern und Text aufrufen und fachlich freigeben. |
| **R5** | Projektseiten enthalten 5–12 Fotos, Jahr, Materialien und höchstens 200 Wörter; Filter nach Arbeitsart und Holz sind einzeln und kombiniert nutzbar. **Abweichung:** Zum Start 15 statt 40 Projekte; R23 erlaubt diesen Startumfang. Die übrigen 25 werden terminiert; die jährlichen rund 15 weiteren Projekte sind redaktionell einzuplanen, ihre Lieferung ist nicht zugesagt. **Nachweis:** In Phase 5 Pflichtfelder und Fotomengen der Startprojekte sowie Filterergebnisse prüfen. |
| **R6** | Die Werkstattseite stellt Betrieb und Menschen vor und enthält Öffnungszeiten sowie eine ohne externes Kartenskript nutzbare Karte mit verständlicher Textalternative. **Nachweis:** IH prüft Angaben und Karte in Phase 5; die Textalternative wird ohne Bild getestet. |
| **R7** | Die Lehrstellenseite bietet Name, E-Mail, Telefon, Anschreiben und PDF-Upload bis 5 MB. **Nachweis:** In Phase 4 vollständige Testbewerbung senden; fehlende Pflichtangaben, falschen Dateityp und PDF über 5 MB zurückweisen. |
| **R8** | Das Anfrageformular erfasst Name, E-Mail, Telefon, Arbeitsart und Nachricht sowie höchstens drei Fotos oder Pläne. **Nachweis:** In Phase 4 vollständige Testanfrage senden und eine vierte Datei sowie unzulässige Dateien serverseitig zurückweisen. Zulässige Formate und Größen für Anfrageanhänge sind vor Freigabe festzulegen und verständlich anzugeben. |
| **R9** | Deutsch wird zuerst veröffentlicht; Englisch hat eigene URLs. Fehlt eine englische Fassung, erscheint unter der englischen URL der deutsche Inhalt mit sichtbarem Hinweis. **Nachweis:** In Phase 3 vorhandene und fehlende Übersetzung sowie Sprachwechsel ohne JavaScript prüfen; IV verantwortet die spätere Übersetzung. |
| **R10** | Zwei Beschäftigte pflegen sämtliche Inhalte und Fotos im Browser; Originale bis 12 MB werden hochgeladen und passende Bildgrößen beim Build erzeugt. **Nachweis:** In Phase 2 testen beide Konten mit einem 12-MB-Foto und einer Inhaltsänderung; die bearbeitbaren Inhaltstypen werden gegen die Seitenstruktur geprüft. |
| **R11** | Veröffentlichung erfolgt nach Speichern zur Veröffentlichung; unveröffentlichte Entwürfe haben eine geschützte Vorschau. **Nachweis:** In Phase 2 mit realistischem Bestand mehrfach die Zeit vom Speichern bis zur Sichtbarkeit messen: jedes Ergebnis höchstens fünf Minuten; Entwurf darf nicht öffentlich erscheinen. Ein Dienst ohne bestandenen Test wird nicht akzeptiert. |
| **R12** | Seitenversionen und zugehörige Medien bleiben mindestens 90 Tage wiederherstellbar. **Nachweis:** In Phase 2 stellt IV eine ältere Fassung samt Bild wieder her und veröffentlicht sie; Aufbewahrungsdauer und Medienverfügbarkeit sind zusätzlich anhand des Dienstvertrags zu belegen. |
| **R13** | Bildvarianten, passende Auslieferung und statische Seiten begrenzen Ladezeit und Datenmenge. **Nachweis:** In Phase 3 und erneut in Phase 5 eine repräsentative Galerie-Erstladung unter 1,5 MB und das größte sichtbare Element innerhalb von 2,5 Sekunden unter dokumentierten 4G-Bedingungen messen. Überschreitung blockiert die Abnahme. |
| **R14** | Ziel ist WCAG 2.2 AA für alle Seitentypen und Formularzustände, einschließlich Tastatur, Fokus, Kontrast, Beschriftungen und verständlicher Fehler. **Nachweis:** In Phase 5 automatische Prüfung sowie manuelle Tastatur- und Screenreader-Prüfung repräsentativer Seiten, Filter und Formulare; festgestellte Verstöße beheben und erneut prüfen. Stichproben allein beweisen keine vollständige Konformität. |
| **R15** | Jede Seite erhält eigenen Titel und Beschreibung; Geschäftsdaten werden strukturiert ausgegeben, eine Sitemap wird erzeugt. Filter- und Sprach-URLs werden entsprechend der Architektur behandelt. **Nachweis:** In Phase 5 Quelltext, strukturierte Daten, Sitemap und Indexierbarkeit der öffentlichen Seiten prüfen; Staging und Vorschau bleiben ausgeschlossen. |
| **R16** | Die 60 gelieferten Alt-URLs erhalten passende dauerhafte Weiterleitungen. **Nachweis:** In Phase 5 alle 60 auf Ziel, Erreichbarkeit und Schleifenfreiheit prüfen; in Phase 6 produktiv zusätzlich Stichproben durchführen. Vollständigkeit hängt von der gelieferten URL-Liste ab. |
| **R17** | Dienste und Datenhaltung liegen in der EU; es werden keine einwilligungspflichtigen Cookies gesetzt. Statistik entfällt zunächst. **Nachweis:** Vor Vertragsschluss Datenorte und Unterauftragnehmer anhand der Verträge prüfen; in Phase 5 Cookies und Netzwerkverbindungen kontrollieren. Ohne belastbaren EU-Nachweis keine Freigabe. |
| **R18** | Anfragen gehen ans Büro; Einsendungen und Anhänge sollen sechs Monate gespeichert und danach gelöscht werden. Bewerbungen sind getrennt und nur für die beiden Inhaber zugänglich. **Abweichung/offen:** Eine inhaltsfreie E-Mail mit Abruflink ist keine nachgewiesene Zustellung der Bewerbung selbst per E-Mail; technischer Zugriff des Dienstbetreibers ist nicht sicher ausgeschlossen. Auch E-Mail-Kopien und Sicherungen brauchen wirksame Löschregeln. **Nachweis:** In Phase 4 Berechtigungen, Benachrichtigung und Löschautomatik einschließlich Anhängen und Wiederherstellung testen; rechtliche und fachliche Freigabe des E-Mail-Verfahrens bleibt erforderlich. |
| **R19** | Impressum und Datenschutzhinweis werden für den tatsächlichen Betrieb rechtlich geprüft; Spamabwehr nutzt keinen Drittanbieter außerhalb der EU. **Nachweis:** RB und IH geben Texte und Datenverarbeitung in Phase 4 frei; TL prüft Spamabwehr und beteiligte Dienste mit Testeinsendungen und Verträgen. |
| **R20** | Verwaltete Dienste vermeiden einen von Mitarbeitenden betriebenen Server. **Nachweis/offen:** Ein Betriebsversuch und die Zeiterfassung nach Übergabe müssen zeigen, dass externe Kontrollen einschließlich anteiliger Wiederherstellungstests höchstens eine Stunde monatlich benötigen. Das ist bislang nicht belegt; Störungen können zusätzlichen Aufwand verursachen. |
| **R21** | Bau- und Gesamtbetriebskosten werden einschließlich Betreuung und Nebenkosten betrachtet. **Abweichung:** Die vorliegenden Schätzungen überschreiten beide Grenzen: Bau 19.332 € brutto statt höchstens 18.000 €, Betrieb 120 € brutto monatlich statt höchstens 60 €. Einhaltung ist nicht nachgewiesen; vor Beauftragung ist eine Entscheidung gemäß [Aufwand, Kosten und Entscheidung zum Umfang](#aufwand-kosten-und-entscheidung-zum-umfang) nötig. |
| **R22** | Tägliche Sicherungen und unabhängiger Export umfassen Inhalte, Originalmedien und Konfiguration; Formulardaten werden getrennt und unter Beachtung der Löschfristen behandelt. **Nachweis:** In Phase 4 Rücksicherung isoliert innerhalb eines Arbeitstags durchführen und Export in nutzbaren Formaten prüfen; in Phase 6 demonstriert BT den Export erneut. |
| **R23** | Woche 10 ist Zieltermin mit mindestens 15 freigegebenen Projekten, nicht zugesichert. **Nachweis:** In Phase 5 Projektbestand und Freigaben zählen; in Phase 6 die produktiven Checks bestehen. Fehlen Voraussetzungen oder scheitert eine Prüfung, wird neu terminiert statt ungeprüft gestartet. |
| **R24** | Shop, Preise, Kundenlogin, Newsletter und Chat gehören nicht zum Umfang; der geschützte Abruf von Bewerbungen dient ausschließlich den Inhabern. **Nachweis:** In Phase 5 Navigation, Seitentypen und eingesetzte Dienste gegen diese Ausschlüsse prüfen. |

## Risiken und offene Entscheidungen

| Risiko | Gegenmaßnahme und Auswirkung |
|---|---|
| Kein einzelner oder kombinierter Dienst erfüllt Vorschau, Fünf-Minuten-Grenze, Versionierung, Formulare und EU-Vorgaben zugleich. | In Phase 1 mit realistischem Bestand und schriftlichen Zusicherungen prüfen. Bei Fehlschlag Anbieter wechseln; gelingt das nicht, vor weiteren Aufträgen Termin, Budget oder Anforderungen neu entscheiden. |
| Bildmenge und parallele Veröffentlichungen verlängern Builds oder überschreiten Speicher- und Tarifgrenzen. | Bereits in der Dienstprobe Spitzenlast, 12-MB-Uploads und vorgesehenen Projektbestand testen; bei Überschreitung von fünf Minuten Build wird nur geänderte Bildermenge neu verarbeitet. Das kann laufende Kosten und Termin erhöhen. |
| Bewerbungsdaten gelangen an Unbefugte oder bleiben nach sechs Monaten in Postfach oder Sicherung erhalten. | Getrennte Rechte, MFA, Löschregeln und isolierte Rücksicherung vor Freigabe prüfen. Bei Vorfall Endpunkt sperren, Zugriff entziehen und IH sowie RB einschalten; Meldepflichten und Wiederanlauf mit RB klären. Das Verfahren bleibt bis zur Freigabe ein Startvorbehalt. |
| Material, Übersetzungen, Bildrechte oder Entscheidungen kommen verspätet; eine unvollständige Alt-URL-Liste verursacht verlorene Zugriffe. | IV führt eine Liefer- und Rechtematrix, IH entscheidet wöchentlich über Lücken. Ohne Rechte keine Veröffentlichung; fehlende Mindestinhalte oder Redirects gefährden den Start. Fehlende englische Fassungen erhalten den vorgesehenen Hinweis. |
| Budget und Betreuung sind mit den Schätzungen nicht vereinbar; Dienststörungen oder Rücksicherungen benötigen zusätzliche Zeit. | Vor Beauftragung Gesamtangebote und Zuständigkeiten einschließlich Störfällen vereinbaren. Ohne finanzierte Lösung kein verbindlicher Startauftrag; Auswirkungen stehen unter [Aufwand, Kosten und Entscheidung zum Umfang](#aufwand-kosten-und-entscheidung-zum-umfang). |

### Offene Entscheidungen

Fristen beziehen sich auf den Projektbeginn. **IH** bezeichnet die freigebende Inhaberin oder den freigebenden Inhaber; weitere Rollen sind unter [Ablauf und Zuständigkeiten](#ablauf-und-zuständigkeiten) definiert.

| Entscheidung | Empfehlung | Zuständig | Frist |
|---|---|---|---|
| Anbieter und Verträge für CMS, Build, Hosting, Formulare, Mail und Sicherung | Nur EU-Dienste beauftragen, deren Zusammenspiel, Datenorte, Unterauftragnehmer, Löschung und Grenzen nachweislich passen; bei unzureichender Probe Ersatz suchen. | TL prüft, IH beauftragt | Ende Woche 1 |
| Bau- und Betriebsbudget, einschließlich Steuern und Betreuung | Festpreis- und Gesamtbetriebsangebote einholen; falls die Grenzen nicht erreichbar sind, vor Beauftragung ausdrücklich Budget oder Anforderungen ändern. | IH mit TL | Ende Woche 1 |
| Externe Betreuung und Vertretung | Eine verantwortliche Person mit Stellvertretung und klarer Regelung für Störungen, Wiederherstellung und Zusatzkosten beauftragen; Zeitgrenze im Versuch prüfen. | IH | Ende Woche 2 |
| Gestaltung und Markenauftritt | Ruhige Gestaltung mit warmen Holztönen und gut lesbarer Systemschrift als Ausgangspunkt freigeben oder vorhandene Vorgaben liefern. | IH | Ende Woche 2 |
| Inhalte, Übersetzungen und laufende Redaktion | IV und eine zweite Redaktionsperson benennen; Lieferplan für deutsche und englische Texte sowie jährlich neue Projekte vereinbaren. | IH benennt, IV koordiniert | Ende Woche 2; Startmaterial bis Ende Woche 3 |
| Fotos, Persönlichkeits- und Bildrechte | Herkunft und Nutzungsrechte je Bild dokumentieren; nur vollständig dokumentierte und freigegebene Projekte verwenden. | IV beschafft Nachweise, IH gibt frei | Lieferung Ende Woche 3, Freigabe Ende Woche 4 |
| Alte URLs und Zielzuordnung | Vollständige Liste samt Zugriff auf Altbestand liefern; fachlich passende Ziele gemeinsam prüfen. | IH liefert, IV und DEV ordnen zu | Liste Ende Woche 2, Zuordnung bis Phase 5 |
| Nachlieferung der 25 Projekte | Je Projekt Verantwortliche sowie Liefer- und Freigabetermin schriftlich festlegen; Eigenleistung und etwaige Zusatzkosten unterscheiden. | IV plant, IH bestätigt | Vor Start, spätestens Woche 10 |
| Bewerbungszustellung und Zugriff | Geschütztes Inhaberpostfach mit inhaltsfreier Benachrichtigung bevorzugen; IH und RB müssen entscheiden, ob dies die gewünschte E-Mail-Zustellung ausreichend erfüllt. Andernfalls Verfahren und Auswirkungen neu vereinbaren. | IH mit RB und TL | Vor Abschluss von Phase 4, spätestens Woche 7 |
| Anfrageanhänge und Spamabwehr | Zulässige Formate und Größen anhand des Dienstangebots festlegen und im Formular nennen; EU-konforme, barrierefreie Spamabwehr ohne Pflicht-CAPTCHA bevorzugen. | TL empfiehlt, IH und RB geben frei | Vor Abschluss von Phase 4 |
| Rechtstexte, Verarbeitung und Karte | Tatsächliche Anbieter, Datenflüsse und Karteninhalt prüfen; Impressum, Datenschutz und Darstellung erst nach fachlicher und rechtlicher Freigabe veröffentlichen. | RB prüft, IH gibt frei | Vor Abschluss von Phase 4 |
| Start oder Verschiebung | Nur den abgenommenen Stand mit geklärten Vorbehalten starten; bei fehlgeschlagenen Prüfungen neu terminieren. | IH auf Empfehlung von TL | Woche 10 |

### Grundsatz für Daten und gemeinsame Server

Vor jedem Schritt, der gespeicherte Daten oder den Live-Server verändert, gilt: Sicherung ziehen, Zustand benennen (Git-Tag oder Snapshot), Rückweg einmal in der Testumgebung üben. Der Rückweg ist erst gültig, wenn die Übung bestanden ist. Auf dem Live-Server läuft nichts ohne Staging-Gegenstück.

### Risiken je Phase

**Phase 1 – Dienstprobe und Grundgerüst, Woche 1**
- *Risiko:* Kein Anbieter belegt Preis, Vorschau in fünf Minuten, Versionen, Export und EU-Standort. *Rückweg:* Entscheidung nach [Offene Entscheidungen](#offene-entscheidungen): Umfang kürzen (einfachere Vorschau), nicht Datenschutz oder Barrierefreiheit. Das Angebot, das den Test nicht besteht, wird nicht beauftragt.
- *Risiko:* Die Liste der 60 alten Adressen fehlt. *Rückweg:* Erhebung aus Server-Log und Crawl der alten Seite, bevor diese abgeschaltet wird. Die alte Seite bleibt bis zur Abnahme von Phase 5 unverändert online.
- *Prüfung:* `docs/dienstpruefung.md` (new) hat Angebote und Probelauf; `redirects.csv` (new) hat 60 Zeilen; die Machbarkeitsmessung des Anbieters (Speichern bis öffentlich sichtbar, mehrfach) liegt vor. Eine Zeile zu wenig oder eine Messung über fünf Minuten lässt die Phase scheitern.

**Phase 2 – Inhaltsmodell und Redaktion, Wochen 2–3**
- *Risiko:* Das CMS schreibt direkt auf den Hauptzweig, Fehler gehen sofort live. *Rückweg:* Veröffentlichung nur über einen geschützten Zweig mit Build; `git revert` stellt jeden Stand wieder her. Hauptzweig gegen Direktschreiben gesperrt.
- *Risiko:* Zugänge liegen bei der Entwicklung. *Rückweg:* Konten von Beginn an auf die Tischlerei angelegt; die Entwicklung erhält nur Mitgliedsrechte, die widerrufbar sind.
- *Prüfung:* Ein Testeintrag wird im CMS gespeichert, erscheint in der Vorschau, aber nicht öffentlich; ein Direktschreiben auf den Hauptzweig wird abgewiesen.

**Phase 3 – Seiten, Galerie und Sprachen, Wochen 3–5**
- *Risiko:* Originale bis 12 MB sprengen die Build-Zeit oder das Repository. *Rückweg:* Originale in `public/media/` (new) mit Git LFS oder Objektspeicher; bei Überschreitung von fünf Minuten Build wird nur geänderte Bildermenge neu verarbeitet. Fallback: manuelle Verkleinerung (siehe Bildpipeline).
- *Risiko:* Ladegrenze R13 reißt bei der Galerie. *Rückweg:* weniger Karten je Seite oder kleinere Vorschaubilder; Grenzen werden nicht gelockert.
- *Prüfung:* `scripts/check-weight.mjs` (new) und Lighthouse CI bestehen auf 15 Testprojekten; ein Bild über 120 kB oberhalb des Falzes bricht den Lauf.

**Phase 4 – Formulare, Recht und Wiederherstellung, Wochen 5–7**
- *Risiko:* Bewerbungsdaten werden für Unbefugte lesbar, etwa über das Büropostfach, Logs oder Backups. *Rückweg:* Zugriff sofort sperren, Zugangsdaten und Schlüssel tauschen, Umfang prüfen, Betroffene und Inhaber informieren; Meldepflicht an die Datenschutzbehörde wird von der Rechtsprüfung bewertet.
- *Risiko:* Die Löschung nach sechs Monaten greift nicht oder trifft zu viel. *Rückweg:* Löschlauf zuerst im Probelauf, der nur auflistet; erst nach Kontrolle löscht er. Löschprotokoll ohne Inhalte. Zu viel Gelöschtes ist aus der täglichen Sicherung wiederherstellbar, sofern diese jünger als ihre eigene Frist ist. Die Sicherung des Backends hält daher höchstens sechs Monate plus wenige Tage.
- *Risiko:* Backend fällt aus, Anfragen gehen verloren. *Rückweg:* Das Formular zeigt bei Fehler Telefon und E-Mail; Zustellfehler löschen eine Meldung an die Betreuung aus. Aufnahme erst nach Speicherung bestätigt, nie vorher.
- *Risiko:* Spamflut füllt den Mailversand und den Speicher. *Rückweg:* Ratenbegrenzung je Absender, Größenlimit gesamt; bei Flut Formular auf Anzeige von Telefon und E-Mail umschalten.
- *Risiko:* Der gemeinsame Server wird durch das Backend angreifbar. *Rückweg:* Backend als eigener Prozess mit eigenem Benutzer, ohne Schreibrechte auf die Website; Snapshot vor jeder Änderung.
- *Prüfung:* Testzustellung mit null und drei Anhängen; Rechtetest (Büro darf keine Bewerbung lesen); Löschlauf auf Testdaten mit vorgestelltem Datum, einschließlich Kopien und Sicherung; Wiederherstellung aus der Sicherung in der Testumgebung. Eine einzige lesbare Bewerbung beim Büro oder eine übrig gebliebene Kopie lässt die Phase scheitern.

**Phase 5 – Migration und Gesamtprüfung, Wochen 7–9**
- *Risiko:* Eine unfertige englische Fassung wird als Übersetzung ausgegeben oder indexiert. *Rückweg:* Status „englisch ausstehend“ erzeugt Rückfall mit Hinweis und `noindex`; bei Fehlern Datensatz auf ausstehend zurücksetzen.
- *Risiko:* Fotos ohne Rechte oder mit Personen. *Rückweg:* Veröffentlichte Projekte sind einzeln auf Entwurf stellbar; die Freigabe der Inhaber umfasst die Rechte.
- *Prüfung:* Sprachwahl und direkte URL für ein Paar und eine fehlende Übersetzung; Zählung von mindestens 15 vollständigen Projekten (5–12 Bilder, Alternativtexte); `pa11y-ci` auf beiden Sprachen.

**Phase 6 – Start und Übergabe, Woche 10**
- *Risiko:* Die Umstellung der Domain legt die alte Seite lahm oder bricht E-Mail. *Rückweg:* Vorher die DNS-Einträge sichern und die Gültigkeitsdauer (TTL) einen Tag vorher auf 300 Sekunden senken. Mail-Einträge (MX, SPF) bleiben unberührt. Zurückstellen der Einträge bringt die alte Seite binnen Minuten zurück; sie bleibt dafür 30 Tage nach Go-Live unverändert erreichbar.
- *Risiko:* Weiterleitungen falsch: Ketten, Schleifen, Ziele mit Fehler, Verlust in der Suche. *Rückweg:* Regeln liegen in `data/redirects.csv` (new) unter Versionskontrolle; Korrektur und neuer Build. Bei Schleife den letzten geprüften Stand per `git revert` zurückholen.
- *Risiko:* Zertifikat fehlt oder läuft ab. *Rückweg:* Zertifikat vor dem Umstellen auf Staging ausgestellt und die automatische Erneuerung geprüft; Ablaufwarnung geht an die Betreuung.
- *Risiko:* Der Termin der zehn Wochen wird knapp. *Rückweg:* Reihenfolge der Kürzung: Englisch der Projektseiten, dann Projekte bis zur Mindestzahl 15, dann Englisch der Kernseiten. Verschoben wird nie die Rechtsfreigabe oder die Prüfung der Barrierefreiheit.
- *Prüfung:* `scripts/check-redirects.py` (new) gegen alle 60 Adressen (genau eine 301, Ziel 200, keine Kette); alle Sitemap-URLs liefern 200; Mailtest nach der Umstellung; Messung auf dem echten Telefon. Ein Fehlschlag verschiebt den Go-Live.

**Phase 7 (Nachpflege und Betrieb)**
- *Risiko:* Der Aufwand der Betreuung übersteigt eine Stunde im Monat oder 60 €. *Rückweg:* Checkliste kürzen, Aufgaben automatisieren (Updates, Löschprotokoll, Zertifikatwarnung); danach Entscheidung der Inhaber, nicht stille Mehrarbeit.
- *Risiko:* Der Anbieter ändert Preis oder Bedingungen, oder fällt aus. *Rückweg:* Quartalsweise Export-Probe (Repository-Klon samt Originalen) und Aufbau auf einem zweiten EU-Anbieter in der Testumgebung innerhalb eines Arbeitstags. Die Probe ist Teil der Betreuungs-Checkliste.
- *Risiko:* Die Wiederherstellung (R12) nach 90 Tagen ist noch nie erprobt. *Rückweg:* Nachprüfung am Tag 90 mit einem echten alten Stand; Fehlschlag geht als offener Mangel an die Entwicklung.
- *Prüfung:* Quartalsweise Wiederherstellungs- und Exportprobe; ein nicht bestandener Test wird den Inhabern schriftlich gemeldet.

### Übergreifende Risiken

| Risiko | Rückweg |
|---|---|
| Inhalte, Fotos oder Adressliste kommen zu spät | Tischlerei-Ansprechperson antwortet binnen zwei Arbeitstagen; sonst Umfang nach der Kürzungsreihenfolge, Termin bleibt |
| Rechtsprüfung findet Mängel am Backend (Aufbewahrung, Auftragsverarbeitung) | Backend vor Go-Live ändern; ohne Freigabe kein Go-Live der Formulare, die Seite geht dann mit Telefon und E-Mail online |
| Ausfall der Entwicklung | Repository, Dokumentation und Zugänge gehören der Tischlerei; Betreuung hält Wartung aufrecht |
| Fehlbedienung der Redakteure | Versionen über `git revert` oder CMS; Schulung wird wiederholt, wenn der Test scheitert |

### Was dieser Abschnitt nicht abdeckt

Keine Risikobewertung nach Eintrittswahrscheinlichkeit und kein Notfallvertrag mit dem Anbieter; beides folgt erst mit dem gewählten Angebot.

## Mockup

Das Mockup zeigt die Startseite so, wie Phase 3 sie baut (`layouts/index.html`, `assets/css/site.css`). Es ist ein einziger HTML-Block ohne JavaScript und ohne externe Ressourcen, kleiner als 12 kB.

**Geändert gegenüber der Vorfassung:**
- Der Footer nennt Öffnungszeiten als Beispielwerte. Sie sind eine Annahme und werden in Phase 5 von IH bestätigt.
- Die Holzfilter führen Eiche, Nussbaum, Esche, Fichte und Ahorn. Die Liste wird beim Build aus den vorhandenen Projekten erzeugt (`scripts/generate-filters.py`), und Hölzer ohne Projekt erscheinen nicht.
- Ein sichtbarer Hinweis erklärt, dass englische Seiten noch deutsch sein können. Auf der Startseite steht er unter der Sprachwahl; auf Seiten ohne Übersetzung zeigt der Build ihn an der Stelle des Inhalts.

**Prüfung (Phase 3 und Phase 5):** Der Check scheitert, wenn eine der Filter-URLs im Mockup auf einer Staging-Seite nicht erreichbar ist, wenn die Öffnungszeiten im Footer von der Werkstattseite abweichen oder wenn das HTML 12 kB überschreitet. Siehe [Ablauf und Zuständigkeiten](#ablauf-und-zuständigkeiten).

```html
<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Tischlerei Lindenhof – Möbel und Innenausbau</title>
<meta name="description" content="Tischlerei Lindenhof: Möbel nach Maß, Innenausbau und Restaurierung in Oberösterreich.">
<style>
:root{color-scheme:light;--ink:#24211c;--paper:#faf8f2;--wood:#704329;--line:#b9aa98}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font:1rem/1.6 system-ui,sans-serif}
a{color:#653719;text-underline-offset:.18em}
a:hover{text-decoration-thickness:.18em}
a:focus-visible{outline:3px solid #174c75;outline-offset:4px}
.wrap{width:min(100% - 2rem,72rem);margin:auto}
.skip{position:absolute;left:-9999px}
.skip:focus{left:1rem;top:1rem;z-index:2;background:#fff;padding:.5rem}
header{border-bottom:1px solid var(--line)}
.head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.5rem 2rem;padding:1rem 0}
.brand{font-size:1.25rem;font-weight:800;color:var(--ink);text-decoration:none}
nav ul,.filters{display:flex;flex-wrap:wrap;gap:.5rem 1.2rem;list-style:none;margin:0;padding:0}
nav a[aria-current]{font-weight:700}
.note{margin:0;padding:.5rem 0;font-size:.9rem;background:#efe6d6}
section{padding:2.5rem 0;border-bottom:1px solid var(--line)}
h1,h2,h3{line-height:1.2}
h1{font-size:clamp(2rem,6vw,4rem);max-width:17ch;margin:.3em 0}
h2{font-size:clamp(1.6rem,4vw,2.3rem)}
h3{font-size:1.2rem}
.lead{max-width:58ch;font-size:1.15rem}
.button{display:inline-block;background:var(--wood);color:#fff;padding:.7rem 1rem;text-decoration:none;font-weight:700}
.button:hover{background:#4e2c19}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,14rem),1fr));gap:1rem}
.card{background:#fff;border:1px solid var(--line);padding:1rem}
.card h3{margin:.4rem 0}
.picture{display:grid;place-items:center;min-height:9rem;background:#e8ddcc;color:#35261c;text-align:center;padding:1rem;border:1px solid #a89782}
.filters{margin:.5rem 0 1.5rem}
.filters a{display:inline-block;padding:.3rem .6rem;border:1px solid var(--wood)}
.steps{padding-left:1.2rem;max-width:60ch}
footer{padding:2rem 0}
footer ul{list-style:none;padding:0}
footer dl{margin:0}
footer dt{font-weight:700}
footer dd{margin:0 0 .4rem}
.small{font-size:.9rem}
</style>
</head>
<body>
<a class="skip" href="#inhalt">Zum Inhalt springen</a>
<header>
  <div class="wrap head">
    <a class="brand" href="/">Tischlerei Lindenhof</a>
    <nav aria-label="Hauptnavigation">
      <ul>
        <li><a href="/" aria-current="page">Start</a></li>
        <li><a href="/arbeiten/">Arbeiten</a></li>
        <li><a href="/projekte/">Projekte</a></li>
        <li><a href="/werkstatt/">Werkstatt</a></li>
        <li><a href="/lehrstellen/">Lehrstellen</a></li>
        <li><a href="/kontakt/">Kontakt</a></li>
      </ul>
    </nav>
    <nav aria-label="Sprache">
      <ul>
        <li><a href="/" lang="de" aria-current="page">Deutsch</a></li>
        <li><a href="/en/" lang="en" hreflang="en">English</a></li>
      </ul>
    </nav>
  </div>
  <p class="note"><span class="wrap" style="display:block">Hinweis: English pages are being added. Seiten ohne englische Fassung zeigen den deutschen Text mit einem Hinweis. / Pages without an English version show the German text with a notice.</span></p>
</header>
<main id="inhalt">
  <section>
    <div class="wrap">
      <p>Tischlerei Lindenhof · Oberösterreich</p>
      <h1>Aus Holz. Fürs Leben gemacht.</h1>
      <p class="lead">Wir fertigen Möbel und Innenausbauten nach Maß: für Menschen, die gerne gut wohnen und arbeiten, und für Architektur- und Bauteams mit einem gemeinsamen Vorhaben.</p>
      <a class="button" href="/kontakt/">Vorhaben anfragen</a>
    </div>
  </section>

  <section aria-labelledby="arbeiten">
    <div class="wrap">
      <h2 id="arbeiten">Was wir machen</h2>
      <div class="grid">
        <article class="card">
          <h3><a href="/arbeiten/kuechen/">Küchen</a></h3>
          <p>Durchdacht geplant und für Ihren Alltag gefertigt.</p>
        </article>
        <article class="card">
          <h3><a href="/arbeiten/wohnen/">Wohnen</a></h3>
          <p>Schränke, Tische und Möbel, die zu Ihrem Zuhause passen.</p>
        </article>
        <article class="card">
          <h3><a href="/arbeiten/buero/">Büro</a></h3>
          <p>Arbeitsplätze und Innenausbau mit Platz für gute Ideen.</p>
        </article>
        <article class="card">
          <h3><a href="/arbeiten/restaurierung/">Restaurierung</a></h3>
          <p>Wir erhalten, was ein Möbelstück besonders macht.</p>
        </article>
      </div>
    </div>
  </section>

  <section aria-labelledby="galerie">
    <div class="wrap">
      <h2 id="galerie">Ein Blick in unsere Arbeiten</h2>
      <p>Jedes Stück beginnt mit einem Gespräch. In der Galerie sehen Sie, was daraus werden kann.</p>
      <nav aria-label="Projekte nach Arbeitsart">
        <ul class="filters">
          <li><a href="/projekte/">Alle Projekte</a></li>
          <li><a href="/projekte/arbeitsart/kuechen/">Küchen</a></li>
          <li><a href="/projekte/arbeitsart/wohnen/">Wohnen</a></li>
          <li><a href="/projekte/arbeitsart/buero/">Büro</a></li>
          <li><a href="/projekte/arbeitsart/restaurierung/">Restaurierung</a></li>
        </ul>
      </nav>
      <nav aria-label="Projekte nach Holz">
        <ul class="filters">
          <li><a href="/projekte/holz/eiche/">Eiche</a></li>
          <li><a href="/projekte/holz/nussbaum/">Nussbaum</a></li>
          <li><a href="/projekte/holz/esche/">Esche</a></li>
          <li><a href="/projekte/holz/fichte/">Fichte</a></li>
          <li><a href="/projekte/holz/ahorn/">Ahorn</a></li>
        </ul>
      </nav>
      <div class="grid">
        <article class="card">
          <div class="picture" role="img" aria-label="Bildfläche: Küche aus Eiche">Küche aus Eiche</div>
          <h3><a href="/projekte/kueche-eiche/">Eine Küche für jeden Tag</a></h3>
          <p>Klare Linien und viel Platz zum gemeinsamen Kochen.</p>
        </article>
        <article class="card">
          <div class="picture" role="img" aria-label="Bildfläche: Einbaumöbel für einen Wohnraum">Einbaumöbel im Wohnraum</div>
          <h3><a href="/projekte/wohnen-nussbaum/">Wohnen mit Nussbaum</a></h3>
          <p>Einbaumöbel, die sich ruhig in den Raum einfügen.</p>
        </article>
        <article class="card">
          <div class="picture" role="img" aria-label="Bildfläche: restaurierter Tisch aus Esche">Restaurierter Tisch aus Esche</div>
          <h3><a href="/projekte/tisch-esche/">Ein Tisch, neu geschliffen</a></h3>
          <p>Alte Spuren bleiben, die Platte trägt wieder die ganze Familie.</p>
        </article>
      </div>
      <p><a href="/projekte/">Zur gesamten Galerie</a></p>
    </div>
  </section>

  <section aria-labelledby="anfrage">
    <div class="wrap">
      <h2 id="anfrage">Von Ihrer Idee zur Anfrage</h2>
      <ol class="steps">
        <li>Sie beschreiben Ihr Vorhaben, bei Bedarf mit bis zu drei Fotos oder Plänen.</li>
        <li>Wir melden uns und besprechen alles in der Werkstatt oder bei Ihnen vor Ort.</li>
        <li>Wir planen, fertigen und bauen ein, was wir gemeinsam festgelegt haben.</li>
      </ol>
      <a class="button" href="/kontakt/">Zum Anfrageformular</a>
    </div>
  </section>

  <section aria-labelledby="lehre">
    <div class="wrap">
      <h2 id="lehre">Mit Holz arbeiten lernen</h2>
      <p>Bei uns lernen Sie das Tischlerhandwerk in der Werkstatt und an echten Projekten kennen. Wir nehmen jedes Jahr zwei Lehrlinge auf. Neugierig auf Holz und handwerkliche Arbeit? Wir freuen uns auf Ihre Bewerbung.</p>
      <a href="/lehrstellen/">Mehr zur Lehre und zum Bewerbungsformular</a>
    </div>
  </section>
</main>
<footer>
  <div class="wrap">
    <div class="grid">
      <div>
        <strong>Tischlerei Lindenhof</strong>
        <p>Handwerk aus Oberösterreich.</p>
        <p><a href="/werkstatt/">Werkstatt, Menschen und Anfahrt</a></p>
      </div>
      <div>
        <strong>Öffnungszeiten</strong>
        <dl>
          <dt>Montag bis Freitag</dt>
          <dd>7–12 und 13–17 Uhr</dd>
          <dt>Samstag und Sonntag</dt>
          <dd>nach Vereinbarung</dd>
        </dl>
        <p class="small">Beispielzeiten, von den Inhabern zu bestätigen. Mehr auf der <a href="/werkstatt/#oeffnungszeiten">Werkstattseite</a>.</p>
      </div>
      <nav aria-label="Rechtliches">
        <strong>Informationen</strong>
        <ul>
          <li><a href="/impressum/">Impressum</a></li>
          <li><a href="/datenschutz/">Datenschutz</a></li>
          <li><a href="/kontakt/">Kontakt</a></li>
        </ul>
      </nav>
    </div>
    <p class="small">© Tischlerei Lindenhof</p>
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
- M2: anthropic/claude-sonnet-5-5
- M3: openrouter/mistralai/codestral-2508

### Ergebnis

Tisch A, Fassung 13: das Ergebnis des Laufs mit beiden Tischen.

Arbeitsweise: Tisch A: Die Modelle sind abwechselnd am Zug.

Beide Tische haben gleichzeitig am Auftrag gearbeitet.
Basis des Ergebnisses ist das Dokument von Tisch A: 1 von 2 Modellen zogen es im Blindvergleich vor.
Gemeinsame Schlussrunde: 5 von 6 Punkten des anderen Dokuments übernommen; ihre Abstimmung scheiterte, die Basis bleibt das Ergebnis.

- Tisch A: 1 Runde, 387284 Tokens, $0.6489, nicht einig
- Tisch B: 5 Runden, 1244400 Tokens, $2.2410, nicht einig

- M3 (openrouter/mistralai/codestral-2508), 1: X has a better structured plan with clear phases and responsibilities, making it easier to follow and execute.
- M3 (openrouter/mistralai/codestral-2508), 2: X provides a more detailed and concrete mockup of the website, including specific design elements and content.

### Vom anderen Tisch übernommene Abschnitte

Keine.

### Entscheidungen des Tischs

- We should use a static site generator (SSG) like Hugo or Jekyll for the website, as it allows for fast loading times, easy content management, and compliance with the requirements for non-technical employees. This decision is based on the need for a simple, lightweight solution that can be hosted on a shared server without requiring server-side processing. (dafür: M3, M2; dagegen: M1; von 3)
- Ein verwaltetes CMS mit EU-Hosting (z. B. Headless-CMS plus statischer Build oder Managed-Hosting) statt Eigenbetrieb; Begründung: erfüllt R10 bis R12 und R20 ohne Server, Kosten müssen unter 60 €/Monat bleiben. (dafür: M2, M1; von 3)
- Galerie-Filter ohne JavaScript als serverseitig vorgerenderte Filterseiten (je Werkart und Holz eine URL), damit R13, R14 und R15 zusammen halten; im Mockup als Links. (dafür: M2, M3, M1; von 3)
- Den Start mit 15 Projekten planen und die weiteren 25 terminieren; Budget und Zehnwochenfrist ausdrücklich gegen geschätzten Aufwand und Anbieterangebote prüfen, statt ihre Einhaltung zu behaupten. (dafür: M1, M2; dagegen: M3; von 3)
- take over "Risiken und Rückwege" into "Risiken und offene Entscheidungen": Die Sicherungen dürfen sechs Monate plus wenige Tage bestehen und können damit nach Ablauf der geforderten Frist noch Bewerbungen enthalten. E-Mail-Kopien und Wiederherstellungen sind nicht technisch in eine fristgerechte Löschung eingebunden. (dafür: M3, M2; dagegen: M1; von 3)
- take over "Risiken und Rückwege" into "Risiken und offene Entscheidungen": Die Sicherungen dürfen sechs Monate plus wenige Tage bestehen und können damit nach Ablauf der geforderten Frist noch Bewerbungen enthalten. E-Mail-Kopien und Wiederherstellungen sind nicht technisch in eine fristgerechte Löschung eingebunden. (dafür: M3, M2; dagegen: M1; von 3)
- Take over from the other document, section "Architektur und Seitenstruktur", into the section "Architektur und Betriebsmodell": The detailed plan for the website's architecture and technology stack, including specific tools and services (dafür: M3, M1; von 3)
- Take over from the other document, section "Aufgaben und Zuständigkeiten", into the section "Architektur und Betriebsmodell": The detailed plan for the website's CMS and redaktion, including specific tools and workflows (dafür: M3, M1; von 3)
- Take over from the other document, section "Entscheidungen und Zielkonflikte", into the section "Architektur und Betriebsmodell": Den konkreten Ziel-Stack samt durchfallfähigem Anbieter- und Betriebs-Stopptor übernehmen, ohne dessen Eignung vor dem Test als erwiesen darzustellen. (dafür: M3, M1; von 3)
- Take over from the other document, section "Phasen und Reihenfolge", into the section "Ablauf und Zuständigkeiten": Beim Go-live-Rückfall festlegen, dass bereits angenommene Formulardaten geschützt erhalten und geprüft weiterbearbeitet werden. (dafür: M3, M1; von 3)
- Take over from the other document, section "Qualität: Barrierefreiheit, Ladezeit, Suche", into the section "Ablauf und Zuständigkeiten": Messbedingungen und Reserven für Ladezeit sowie konkrete manuelle Accessibility-Prüfungen festlegen; Automatik und Stichproben dabei nicht als vollständigen Konformitätsnachweis ausgeben. (dafür: M3, M1; von 3)

### Annahmen

Fragen an die Person, die ohne Antwort blieben; die Modelle sollten eine Annahme treffen und sie im Plan nennen:

- Can the person confirm if the joinery has any specific design preferences or branding guidelines that should be incorporated into the website?
- Wer liefert Fotos (40 Projekte, je 5 bis 12) und deutsche Texte bis wann, und gibt es eine Person oder Agentur für die Betreuung (R20, eine Stunde im Monat)?
- Wer übernimmt auf Ihrer Seite Inhalte, Freigaben und die Bereitstellung der alten URLs, und stehen für den Start mindestens 15 freigegebene Projekte samt Bildrechten zur Verfügung?

### Abstimmungen

Abstimmungsrunden: 1.

| Runde | Fassung | Modell | Stimme | Zählt als Zustimmung |
|---|---|---|---|---|
| 1 | 10 | M2 (anthropic/claude-sonnet-5-5) | Ablehnung | nein |
| 1 | 10 | M3 (openrouter/mistralai/codestral-2508) | Zustimmung | nein: the words it gives for criterion 4, 5 are not in the plan |
| 1 | 10 | M1 (openai/gpt-6.1-terra) | Ablehnung | nein |

### Einwände, die noch stehen

- M2 (anthropic/claude-sonnet-5-5) zu „Aufwand, Kosten und Entscheidung zum Umfang“ (offen): Die Einsparsumme ist inkonsistent. "rund 1.800 € brutto" steht neben der Rechnung "20 % × 1.800 € netto (2.160 €)", und die Phasenstunden wurden nicht um die Hebel gekürzt. Verlangte Abhilfe: Einsparung einheitlich netto oder brutto angeben und die Phasentabelle mit den gekürzten Stunden neu summieren.
- M2 (anthropic/claude-sonnet-5-5) zu „Ablauf und Zuständigkeiten“ (offen): Die Ladezeit-Messung in Phase 3 läuft mit Testinhalten. Das Hosting bzw. CDN-Verhalten und der echte Bildbestand fehlen, daher ist die Messung nicht belastbar. Verlangte Abhilfe: Eine Messung mit 15 realistischen Projekten auf dem endgültigen Hosting in Phase 5 verbindlich als Stopptor festlegen und die Phase-3-Messung als Vorprüfung kennzeichnen.
- M1 (openai/gpt-6.1-terra) zu „Aufwand, Kosten und Entscheidung zum Umfang“ (offen): Die Kürzung auf einzelne Filter widerspricht der Architektur, Phase 3 und R5, die kombinierte Filter vorsehen. Ebenso widersprechen „keine eigenen englischen Vorlagen“ und das mögliche Streichen des Fallbacks dem zweisprachigen Seitenmodell und R9. Verlangte Abhilfe: Eine einheitliche Entscheidung treffen: kombinierte Filter und funktionierende englische Fassungen samt deutschem Fallback im Umfang belassen; Einsparungen nur mit belegter Neukalkulation an anderer Stelle vorsehen oder die Abweichung ausdrücklich als solche entscheiden.
- M1 (openai/gpt-6.1-terra) zu „Aufwand, Kosten und Entscheidung zum Umfang“ (offen): Die Kostenrechnung ist fehlerhaft beschrieben; der Betriebsfallback streicht die Pauschale und lässt Störfälle nach Aufwand offen, ohne deren zu erwartenden Anteil in die 60-€-Grenze einzurechnen. Eine Budgeterhöhung ist eine Abweichung von R21, keine Einhaltung. Verlangte Abhilfe: Rechnung auf 19.332 € − 2.160 € = 17.172 € brutto berichtigen; ein vollständig beziffertes Betriebsmodell einschließlich anteiliger Tests und Störungen oder einen ausdrücklich nicht bestandenen R21-Nachweis angeben.
- M1 (openai/gpt-6.1-terra) zu „Ablauf und Zuständigkeiten“ (offen): Phase 1 verlangt die Messung von „Speichern, Build, Veröffentlichung“, legt die dafür nötige CMS- und Webhook-Anbindung aber erst in Phase 2 an. Phase 4 prüft die Wiederherstellung vor der vollständigen Erfassung des Startbestands in Phase 5. Verlangte Abhilfe: In Phase 1 einen ausdrücklich provisorischen, lauffähigen Ende-zu-Ende-Prototyp einrichten und in Phase 2 übernehmen; den vollständigen Wiederherstellungstest nach dem Import in Phase 5 wiederholen.
- M1 (openai/gpt-6.1-terra) zu „Mockup“ (offen): Das Inline-Attribut `style` verstößt gegen die Vorgabe, CSS ausschließlich im `<style>`-Element zu halten. Verlangte Abhilfe: Die Deklaration einer Klasse im bestehenden `<style>`-Element zuordnen und das `style`-Attribut entfernen.
- der Tisch zu „Architektur und Betriebsmodell“ (offen): The table decided: Take over from the other document, section "Architektur und Seitenstruktur", into the section "Architektur und Betriebsmodell": The detailed plan for the website's architecture and technology stack, including specific tools and services Verlangte Abhilfe: Work in what the section "Architektur und Seitenstruktur" of the other document does better, as far as it fits this document.
- der Tisch zu „Architektur und Betriebsmodell“ (offen): The table decided: Take over from the other document, section "Aufgaben und Zuständigkeiten", into the section "Architektur und Betriebsmodell": The detailed plan for the website's CMS and redaktion, including specific tools and workflows Verlangte Abhilfe: Work in what the section "Aufgaben und Zuständigkeiten" of the other document does better, as far as it fits this document.
- der Tisch zu „Architektur und Betriebsmodell“ (offen): The table decided: Take over from the other document, section "Entscheidungen und Zielkonflikte", into the section "Architektur und Betriebsmodell": Den konkreten Ziel-Stack samt durchfallfähigem Anbieter- und Betriebs-Stopptor übernehmen, ohne dessen Eignung vor dem Test als erwiesen darzustellen. Verlangte Abhilfe: Work in what the section "Entscheidungen und Zielkonflikte" of the other document does better, as far as it fits this document.

### Notizen

Keine.

### Kosten

Beide Tische zusammen: 1631684 Tokens, $2.8899 (Vergleich und Schlussrunde kommen hinzu).
Der letzte Lauf auf dieser Aufgabe hat insgesamt 1878923 Tokens, $3.0113 verbraucht.
