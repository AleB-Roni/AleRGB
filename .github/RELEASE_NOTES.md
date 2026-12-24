## AleRGB 1.9.14 – OpenRGB-Geräte zeigen wieder Farben

### Behoben
- **Tastatur, Maus, Mikrofon, Grafikkarte usw. blieben über OpenRGB dunkel.** Der Verbindungstest hat gezeigt, dass die Verbindung funktioniert, wenn alle LEDs eines Geräts auf einmal gesetzt werden („UpdateLEDs“). Im Normalbetrieb hat AleRGB die Farben aber pro Zone gesendet („UpdateZone“), und das verarbeiten neuere OpenRGB-Versionen (1.0) nicht zuverlässig. AleRGB sendet jetzt bei allen Geräten, die einen ganzen Controller abdecken, alle LEDs auf einmal. Nur einzelne ARGB-Anschlüsse am Mainboard laufen weiter pro Zone.
- Der Verbindungstest prüft zusätzlich die Zonen-Methode (Feld `zoneUpdateWorks` im kopierten Ergebnis).

### Installation
Über **Einstellungen → Updates**, oder `AleRGB-Setup-1.9.14.exe` von dieser Seite herunterladen.
