## AleRGB 1.8.2 – Andere RGB-Programme erkennen

### Neu
- **Konflikt-Erkennung:** AleRGB prüft alle 15 Sekunden, ob andere RGB-Programme laufen: **SignalRGB, ASUS Armoury Crate / LightingService, MSI Center, Gigabyte RGB Fusion, ASRock Polychrome, Lian Li L-Connect, NZXT CAM**. Laufen sie parallel, überschreiben sie AleRGBs Farben oder sperren Geräte. Dann bleiben Lüfter bei alten Farben, und Mainboard-Licht wird nicht gefunden.
  - Auf der Seite **Geräte** erscheint dann ein Hinweis mit dem Button **„… beenden“**.
  - **Windows-Dienste** wie ASUS *LightingService* lassen sich **mit Adminrechten** beenden. Auf Wunsch wird ihr Autostart abgeschaltet, das lässt sich in Windows unter „Dienste“ jederzeit rückgängig machen.
  - Danach liest AleRGB die betroffenen Geräte automatisch neu ein.
- **Erweiterte Diagnose:** „Diagnose kopieren“ enthält jetzt alle Controller, die OpenRGB findet, mit Zonen und LED-Zahlen, den Admin-Status und laufende RGB-Programme.

### Installation
Über **Einstellungen → Updates**, oder `AleRGB-Setup-1.8.2.exe` von dieser Seite herunterladen.
