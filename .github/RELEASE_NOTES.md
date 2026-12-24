## AleRGB 1.9.7 – OpenRGB-Geräte reagieren wieder

### Behoben
- **Geräte über OpenRGB zeigten keine Farben** (Tastatur, Grafikkarte, Mikrofon …), obwohl AleRGB sie als angesteuert angezeigt hat. AleRGB hat nur „SetCustomMode“ gesendet. Damit stellt OpenRGB zwar intern auf „Direct“, schaltet aber die **Hardware nicht um**. Die Geräte blieben in ihrem alten Modus und haben die Farben ignoriert.
  - Jetzt sendet AleRGB zusätzlich den echten Moduswechsel („UpdateMode“), genau wie ein Klick auf den Modus in OpenRGB.
  - Der Modus wird alle 30 Sekunden erneut gesetzt, falls ihn andere Software zurückstellt.

### Neu
- **Steuerungsmodus pro Gerät** (Geräte-Seite → „Modus“): Automatisch, Direct (alle Effekte) oder **Static (kompatibel)**. Static ist für Geräte gedacht, die bei Direct nicht reagieren. Sie bekommen dann eine gemeinsame Farbe über den statischen Modus.
- Voreinstellung für alle Geräte unter Integrationen → OpenRGB → „Steuerungsmodus“.

### Installation
Über **Einstellungen → Updates**, oder `AleRGB-Setup-1.9.7.exe` von dieser Seite herunterladen.
