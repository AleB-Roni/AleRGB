## AleRGB 1.9.13 – USB-Geräte über OpenRGB wie früher

### Behoben
- Seit 1.9.6 hat AleRGB unveränderte Farben an OpenRGB-Geräte nur noch alle 1,5 Sekunden gesendet. Manche USB-Geräte, etwa Mikrofone, fallen dann in ihren eigenen Modus zurück. Diese Drosselung gilt jetzt nur noch für Geräte am langsamen I²C/SMBus (Grafikkarte, RAM, Mainboard). USB-Geräte bekommen wieder jedes Bild, wie vor 1.9.6.

### Installation
Über **Einstellungen → Updates**, oder `AleRGB-Setup-1.9.13.exe` von dieser Seite herunterladen.
