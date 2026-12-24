## AleRGB 1.9.6 – Kraken-Systemanzeige frei gestalten

### Neu: Design-Editor für die Kraken-Systemanzeige
NZXT Kraken → Systemanzeige → **„Gestalten …“** (oder auf die Vorschau klicken)
- **Elemente frei platzieren:** ziehen zum Verschieben, Mausrad oder Ecke ziehen für die Größe, Pfeiltasten für Feinarbeit. Die Mitte rastet ein.
- **Elemente:** Text/Werte mit Platzhaltern (`{cpu}`, `{gpu}`, `{liquid}`, `{cpuLoad}`, `{pump}`, `{time}`, `{date}` …), Ringe/Tachos (auch in Segmenten), Balken, Rechtecke, Kreise, Linien, Bilder
- **Eigene Schriftarten:** jede installierte Windows-Schrift per Name, oder eine .ttf/.otf-Datei laden
- Farben fest oder **nach Temperatur** (grün → rot), Leuchten, Kontur, Drehung, Deckkraft, Ebenen-Reihenfolge, Ein-/Ausblenden
- Hintergrund: Verlauf rund/linear, einfarbig oder eigenes Bild
- Rückgängig (Strg+Z), Duplizieren (Strg+D), **eigene Designs speichern**, Export/Import als Datei
- **9 neue Vorlagen**, die das ganze Display füllen: Vollbild-Ringe, Tacho, Zwei Hälften, Neon, Minimal, Balken, Terminal, Uhr + Werte, Zwei Tachos

### Verbessert: Geräte über OpenRGB
- Ausgeschaltete Geräte bekommen alle 2 Sekunden erneut Schwarz. Langsame Geräte (z. B. Grafikkarten) haben einzelne Befehle verschluckt.
- Grafikkarten, RAM und Mainboard (langsamer I²C-Bus) werden mit 20 statt 60 Bildern pro Sekunde angesteuert. Unveränderte Farben werden nicht dauernd neu gesendet, damit sich nichts staut.
- AleRGB fordert alle 30 Sekunden erneut die Direktsteuerung an, falls ein OpenRGB-Profil oder andere Software den Modus zurückgesetzt hat.

### Installation
Über **Einstellungen → Updates**, oder `AleRGB-Setup-1.9.6.exe` von dieser Seite herunterladen.
