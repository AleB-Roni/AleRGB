## AleRGB 1.9.5 – keine doppelten Geräte mehr

### Behoben
- **Geräte wurden doppelt angezeigt** (Tastatur, RAM, Grafikkarte, Mikrofon …). Eine zweite OpenRGB-Instanz hat sich als Client mit der ersten verbunden und deren Geräte noch einmal gemeldet.
  - AleRGB startet OpenRGB jetzt mit `--noautoconnect`. Damit verbindet es sich nicht mehr mit anderen Instanzen.
  - Meldet OpenRGB ein Gerät doppelt, zeigt AleRGB es nur **einmal** an.
  - Bleibt beim Aufräumen eine OpenRGB-Instanz mit Adminrechten übrig, beendet AleRGB sie mit Adminrechten. Windows fragt dafür einmal nach.
- **Nollie doppelt:** Steuert AleRGB ein Gerät schon mit dem eigenen Treiber (Nollie, NZXT, Corsair, Razer, Logitech, SteelSeries), wird die OpenRGB-Variante ausgeblendet. So steuern nicht zwei Programme gleichzeitig dasselbe Gerät.

### Tipp
Wenn noch Geräte doppelt erscheinen: Alle OpenRGB-Fenster schließen und in AleRGB unter *Integrationen → OpenRGB* auf „Neu verbinden“ klicken.

### Installation
Über **Einstellungen → Updates**, oder `AleRGB-Setup-1.9.5.exe` von dieser Seite herunterladen.
