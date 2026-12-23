## AleRGB 1.9.4 – OpenRGB hängt nicht mehr bei „Verbinde …“

### Behoben
- **Hängen bei „Verbinde …“.** Solange OpenRGB Geräte erkennt (Fortschrittsbalken „OpenRGB erkennt Geräte …“), beantwortet es keine Anfragen zur Geräteliste. AleRGB hat danach nicht erneut gefragt.
  - Jetzt fragt AleRGB **alle 5 Sekunden erneut**, bis die Liste da ist. Danach prüft es alle 15 Sekunden, ob Geräte hinzugekommen sind, auch wenn OpenRGB keine Änderung meldet.
  - Klarer Status: „Verbunden – OpenRGB erkennt noch Geräte …“
- **Doppelte Verbindungen:** AleRGB öffnet nur noch **eine** Verbindung zu OpenRGB. Vorher konnten zwei gleichzeitig offen sein, und Geräte wurden doppelt angesteuert.

### Installation
Über **Einstellungen → Updates**, oder `AleRGB-Setup-1.9.4.exe` von dieser Seite herunterladen.
