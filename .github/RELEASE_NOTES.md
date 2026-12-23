## AleRGB 1.9.0 – Systemanzeige auf dem Kraken-Display

### Neu: Temperaturen live auf dem Kraken-Display
Unter **NZXT Kraken → Systemanzeige** zeigt das Pumpen-Display deine Werte live an, alle 2 Sekunden aktualisiert:
- Wählbare Werte: **CPU-Temperatur** (mit Auslastung), **GPU-Temperatur**, **Wassertemperatur** und **Pumpendrehzahl**. Der erste Wert wird groß angezeigt.
- **Stile:** „Ringe“ (farbige Anzeigen von Grün über Gelb bis Rot), „Nur ein Wert, groß“ und „Ringe in Akzentfarbe“. Auf Wunsch mit **Uhrzeit** und eigener Akzentfarbe.
- **Live-Vorschau** in der App, die genau zeigt, was auf dem Display ist.
- **Kein Flackern:** AleRGB schreibt abwechselnd in zwei eigene Display-Speicherplätze und schaltet erst um, wenn das neue Bild vollständig angekommen ist. Deine eigenen Bilder und GIFs bleiben dabei gespeichert.
- „Temperatur-Anzeige“ oder ein eigenes Bild beendet die Systemanzeige.

### Woher die Werte kommen
- **Wasser und Pumpe** liefert die Kraken selbst.
- **CPU und GPU** liefert die Lüftersteuerung (Seite *Lüfter* → „Lüftersteuerung starten“), weil Windows diese Sensoren nur mit Adminrechten herausgibt.
- Bei **NVIDIA-Grafikkarten** kommt die GPU-Temperatur auch ohne Lüftersteuerung.

### Installation
Über **Einstellungen → Updates**, oder `AleRGB-Setup-1.9.0.exe` von dieser Seite herunterladen.
