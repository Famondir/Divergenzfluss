# Divergenzfluss

Eine kleine Webapp zur Visualisierung einer Graph-Traversierung mit fuenf sichtbaren Knoten in einem regulaeren Fuenfeck und vollstaendigem Kantenbild.

## Verhalten

- Direkte Nachbarn im Fuenfeck haben das hoechste Gewicht.
- Gegenueber weiter entfernten Knoten sind Spruenge moeglich, aber deutlich seltener.
- Der zuletzt besuchte Nachbarknoten wird nochmals abgewertet, damit meist ein Kreisfluss entsteht.
- Abkuerzungen und Umkehrungen bleiben trotzdem probabilistisch moeglich.

## Entwicklung

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
```
