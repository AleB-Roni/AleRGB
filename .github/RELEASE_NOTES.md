## AleRGB 1.9.3 – Systemanzeige flackerfrei auf der Kraken Z

### Behoben
- **Flackern der Systemanzeige auf der Kraken Z.** Die ältere Firmware der Kraken Z leert das Display, wenn ein GIF zu Ende gespielt ist, und zeichnet es bei kurzer Anzeigedauer bei jeder Runde neu. Beides hat zu Schwarzblinken geführt.
  - Neue Einstellung **„Übertragung“** in der Systemanzeige:
    - **Automatisch (empfohlen):** Kraken Z → Standbild, neuere Kraken (2023/Elite) → GIF
    - **Standbild (flackerfrei):** unkomprimiertes Bild, kein GIF-Abspielen (etwa 400 KB pro Bild)
    - **GIF (schnell):** sehr klein, jetzt mit 10 Minuten Anzeigedauer und Schleife, sodass es nie neu gezeichnet wird
- Die Änderung aus 1.9.1 („einmal abspielen“) ist zurückgenommen. Auf der Kraken Z hat sie das Flackern verstärkt.

### Installation
Über **Einstellungen → Updates**, oder `AleRGB-Setup-1.9.3.exe` von dieser Seite herunterladen.
