## AleRGB 1.8.0 – Lüfterprofile

### Neu: Lüfterprofile (Seite *Lüfter* und Tray-Menü)
Ein Klick schaltet **alle Mainboard-Lüfter sowie Pumpe und Radiator der Kraken** gleichzeitig um.

| Profil | Gehäuse-/Mainboard-Lüfter | Kraken-Radiator | Kraken-Pumpe |
|---|---|---|---|
| **Lautlos 20 %** | fest 20 % | fest 20 % | leise Kurve |
| **Leise** | flache Kurve | leise Kurve | leise |
| **Ausgewogen** *(empfohlen)* | Standardkurve | Standard | Standard |
| **Leistung** | steile Kurve | steil | hoch |
| **Volle Leistung** | 100 % | 100 % | 100 % |
| **Lüfter aus bis 55 °C** | 0 %, ab 55 °C CPU hochfahrend | 0 % bis 40 °C Wasser | leise (läuft immer) |
| **BIOS-Standard** | BIOS steuert | Ausgewogen | Ausgewogen |

- **Eigene Profile:** Lüfter nach Wunsch einstellen und mit **„Aktuelles als Profil speichern“** sichern, z. B. „Silent Nacht“ oder „Gaming“. Eigene Profile lassen sich überschreiben, umbenennen und löschen.
- Nach dem Wechsel kannst du einzelne Lüfter weiter anpassen. Das Profil gilt dann als Vorlage für alle übrigen Lüfter.
- Auch im **Tray-Menü** gibt es jetzt den Punkt „Lüfterprofil“.

### Sicherheit
Der **Notlauf bleibt bei jedem Profil aktiv**, auch bei „Lautlos“ und „Lüfter aus“: Ab CPU 90 °C, GPU 88 °C oder Wasser 50 °C laufen alle gesteuerten Lüfter mit 100 %, die Kraken zusätzlich ab 59 °C Wasser. **Die Pumpe läuft nie unter 20 %.**

### Installation
Über **Einstellungen → Updates**, oder `AleRGB-Setup-1.8.0.exe` von dieser Seite herunterladen.
