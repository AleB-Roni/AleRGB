## AleRGB 1.9.12 – OpenRGB-Geräte „aufwecken“

### Behoben
- **OpenRGB-Geräte reagieren nach dem Start erst nach Herumschalten der Modi.** Viele Geräte übernehmen die Softwaresteuerung erst bei einem *echten* Moduswechsel. Steht OpenRGB schon auf „Direct“, passiert bei einem erneuten „Direct“ nichts. AleRGB schaltet jetzt beim ersten Ansteuern nach dem Verbinden jedes Gerät kurz auf „Static“ und sofort zurück auf „Direct“, genau wie man es in OpenRGB von Hand macht. Der Verbindungstest auf der Diagnose-Seite macht das ebenfalls.

### Installation
Über **Einstellungen → Updates**, oder `AleRGB-Setup-1.9.12.exe` von dieser Seite herunterladen.
