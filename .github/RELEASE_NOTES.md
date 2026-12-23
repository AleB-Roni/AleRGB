## AleRGB 1.9.2 – OpenRGB stabil & Debug-Protokoll

### Behoben
- **Keine doppelten OpenRGB-Instanzen mehr.** Beim Scannen, bei „Neu suchen“ und bei Treiber-Neustarts hat AleRGB eine weitere Instanz gestartet, wenn OpenRGB noch mit der Geräteerkennung beschäftigt war. Mehrere Instanzen blockieren sich gegenseitig, deshalb fehlten Geräte.
  - AleRGB prüft jetzt, ob OpenRGB schon läuft, und **wartet** dann bis zu 60–90 Sekunden auf die Geräteerkennung.
  - Laufen bereits mehrere Instanzen, **räumt AleRGB auf**: Alle werden beendet, dann startet genau eine neu.
- **Geräte verschwinden nicht mehr nach „Neu suchen“.**
  - „Neu suchen“ startet OpenRGB nicht mehr neu, sondern liest nur die Geräteliste neu ein.
  - Die Liste wird erst ersetzt, wenn das Einlesen vollständig geklappt hat. Antwortet ein Gerät gerade nicht, bleibt sein letzter Stand erhalten.
- **Stabile Geräte-IDs für OpenRGB-Geräte:** Layout und Einstellungen bleiben erhalten, auch wenn OpenRGB die Reihenfolge ändert. Bestehende Einstellungen werden automatisch übernommen.

### Neu: Debug-Protokoll (Einstellungen → Fehlersuche)
- **„Debug-Protokoll aufzeichnen“** einschalten und das Problem nachstellen. AleRGB schreibt Fehler, Warnungen, Statuswechsel aller Treiber, Abstürze und Fehler der Oberfläche in eine Datei.
- **„Protokoll speichern …“** speichert Protokoll, Systeminfos und eine aktuelle Diagnose in eine Textdatei zum Weitergeben. Den Button gibt es auch auf der Diagnose-Seite.

### Installation
Über **Einstellungen → Updates**, oder `AleRGB-Setup-1.9.2.exe` von dieser Seite herunterladen.
