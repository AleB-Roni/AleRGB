## AleRGB 1.9.8 – OpenRGB: Farben kommen an, auch wenn OpenRGB Geräte mehrfach meldet

### Behoben
- **Keine Farbänderungen und kein „Identifizieren“ bei OpenRGB-Geräten.** Hängt OpenRGB bei der Geräteerkennung fest, wiederholt es die Erkennung und hängt jedes Mal neue Kopien der Geräte an die Liste an. Im Debug-Protokoll wuchs die Zahl der Duplikate von 8 auf über 100. AleRGB hat an die erste, oft „tote“ Kopie gesendet. Jetzt bekommen zusätzlich die **neuesten Kopien** jeden Befehl, damit die Farben sicher am Gerät ankommen.

### Enthalten aus 1.9.7
- Echter Moduswechsel auf „Direct“ (UpdateMode) und Steuerungsmodus pro Gerät: Direct oder Static (kompatibel)

### Installation
Über **Einstellungen → Updates**, oder `AleRGB-Setup-1.9.8.exe` von dieser Seite herunterladen.
