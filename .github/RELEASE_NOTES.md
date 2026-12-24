## AleRGB 1.9.9 – Korrektur für Maus und Mikrofon

### Behoben
- **Logitech-Maus reagierte nicht mehr.** Fand AleRGBs eigener Logitech-Treiber die Maus erst nach OpenRGB, hat AleRGB sie zusätzlich über OpenRGB angesteuert. Seit 1.9.7 wirkt der Moduswechsel dort wirklich, daher hat OpenRGB die Maus übernommen und mit G HUB gekämpft. Geräte mit eigenem Treiber (Logitech, Nollie, NZXT, Corsair, Razer, SteelSeries) werden bei OpenRGB jetzt **laufend** ausgeblendet, nicht nur beim Einlesen.
- **HyperX-Mikrofon reagierte nicht mehr.** 1.9.8 hat Befehle an mehrere Kopien eines doppelt gemeldeten Geräts gesendet. Bei Geräten mit mehrteiligem Protokoll vermischen sich dann die Pakete. Jetzt geht jeder Befehl nur an **eine** Kopie, die neueste.

### Installation
Über **Einstellungen → Updates**, oder `AleRGB-Setup-1.9.9.exe` von dieser Seite herunterladen.
