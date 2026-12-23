## AleRGB 1.6.0 – Anschluss-Scanner & NZXT-Lüfter

### Neu: „Anschlüsse scannen“ (Seite *Geräte*)
Ein Assistent findet alle RGB-Anschlüsse im PC und richtet sie Schritt für Schritt ein. Er funktioniert auf beliebigen PCs, auch ohne Nollie.
1. **Was leuchtet?** Der Anschluss blinkt bunt. Du klickst „Ja, es leuchtet“ oder „Nichts leuchtet“.
2. **Wie viele LEDs?** Die ersten LEDs leuchten weiß, die letzte davon rot und jede zehnte blau. Den Regler schiebst du, bis die rote LED genau die letzte ist. Dazu gibt es Schnellwahl-Knöpfe (8, 12, 16, 18, 24 …) und Pfeiltasten.
3. Du wählst die **Art** (Lüfter oder Strip) und die **Anzahl der Lüfter in Reihe** und vergibst bei Bedarf einen Namen. Im Layout erscheinen die Lüfter danach als einzelne Ringe.

Unterstützt werden die **ARGB-Anschlüsse am Mainboard** (ASUS, MSI, Gigabyte, ASRock über OpenRGB) und die Nollie-Kanäle. Die LED-Anzahl stellt AleRGB **direkt in OpenRGB** ein, du musst dort nichts mehr selbst einrichten.

### Neu: NZXT-Lüfter werden automatisch erkannt
Neuer Treiber **„NZXT RGB“** für den **NZXT RGB Controller** (wird mit der Kraken Elite geliefert), RGB & Fan Controller, Smart Device V2, HUE 2 und den Kraken-Pumpenring. Die Controller melden selbst, was an welchem Kanal steckt, z. B. „3 × F120 RGB Core“. AleRGB legt daraus automatisch die richtigen Geräte mit der passenden LED-Anzahl an. NZXT CAM und OpenRGB werden dafür nicht gebraucht.

### OpenRGB läuft unsichtbar mit
- AleRGB **findet** eine vorhandene OpenRGB-Installation selbst und **startet sie im Hintergrund**.
- Ist OpenRGB noch nicht installiert, kann AleRGB es über **„OpenRGB installieren“** per Windows-winget einrichten, z. B. im Scanner oder unter *Integrationen*.
- Jeder ARGB-Anschluss am Mainboard ist jetzt ein **eigenes Gerät** im Layout.

### Gut zu wissen
ARGB-Anschlüsse können technisch nicht melden, wie viele LEDs angeschlossen sind. Das kann kein Programm, auch SignalRGB und OpenRGB nicht. Deshalb gibt es dafür den Assistenten. Nur NZXT-Controller (und wenige andere Hersteller-Controller) erkennen ihr Zubehör selbst.

### Installation
**`AleRGB-Setup-1.6.0.exe`** herunterladen und ausführen. Die Installation aktualisiert eine vorhandene Version.
> Windows SmartScreen warnt, weil das Programm nicht signiert ist: **Weitere Informationen → Trotzdem ausführen**.
