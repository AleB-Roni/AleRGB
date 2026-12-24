## AleRGB 1.9.15 – OpenRGB-Geräte bekommen wieder Effekte

### Behoben
- **Seit 1.9.8 kamen Effekte nicht mehr bei OpenRGB-Geräten an.** Tastatur, Maus, Mikrofon, Grafikkarte usw. wurden angezeigt, haben aber nichts übernommen. Eine neue Hilfsfunktion hatte versehentlich denselben Namen wie die Grundfunktion, über die die Effekt-Schleife jedes Bild an ein Gerät übergibt, und hat sie überschrieben. Die Bilder wurden dadurch nie gesendet. Der Verbindungstest war nicht betroffen, weil er direkt sendet. Behoben und über den kompletten Weg der Effekt-Schleife getestet.

### Installation
Über **Einstellungen → Updates**, oder `AleRGB-Setup-1.9.15.exe` von dieser Seite herunterladen.
