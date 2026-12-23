## AleRGB 1.7.3 – Mainboard-Beleuchtung & RAM

### Neu
- **OpenRGB mit Adminrechten starten.** Das Onboard-Licht des Mainboards (bei vielen ASUS-, MSI- und Gigabyte-Boards) und RAM-Riegel hängen am SMBus. Den erreicht OpenRGB nur mit Adminrechten.
  - Neuer Button **„Mit Adminrechten neu starten“** im Anschluss-Scanner und unter *Integrationen → OpenRGB*. AleRGB beendet OpenRGB und startet es mit Adminrechten neu. Danach erscheinen Mainboard und RAM nach etwa 10 bis 20 Sekunden.
  - Die Einstellung wird gespeichert. Windows fragt beim nächsten PC-Start einmal nach Adminrechten.
- Der **Kompatibilitäts-Check** weist darauf hin, wenn Mainboard-Licht oder RAM fehlen, weil die Adminrechte fehlen.

> Zusätzlich muss der Treiber **PawnIO** installiert sein. Der OpenRGB-Installer bietet ihn an, alternativ gibt es ihn auf pawnio.eu.

### Installation
Über **Einstellungen → Updates**, oder `AleRGB-Setup-1.7.3.exe` von dieser Seite herunterladen.
