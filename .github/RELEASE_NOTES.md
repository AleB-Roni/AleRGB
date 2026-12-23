## AleRGB 1.9.1 – Systemanzeige: kein Schwarzblinken mehr

### Behoben
- **Kurzes Schwarzblinken** der Systemanzeige auf manchen Kraken-Displays. Das Live-Bild wird jetzt als Bild ohne Wiederholschleife übertragen. Manche Firmwares haben das Bild bei jedem Schleifendurchlauf neu gezeichnet und dabei kurz Schwarz gezeigt. Außerdem wartet AleRGB jetzt auf die Empfangsbestätigung der Kraken, bevor es auf das neue Bild umschaltet.

### Verbessert
- **Fehlende CPU-Temperatur:** Die Systemanzeige sagt jetzt genau, woran es liegt, und bietet die Lösung direkt an:
  - Lüfter-Dienst läuft nicht → Button **„Lüfter-Dienst starten“** (Windows fragt nach Adminrechten)
  - Treiber **PawnIO** fehlt oder kein CPU-Sensor gefunden → Link zu pawnio.eu

### Installation
Über **Einstellungen → Updates**, oder `AleRGB-Setup-1.9.1.exe` von dieser Seite herunterladen.
