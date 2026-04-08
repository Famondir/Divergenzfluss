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

## Container (Docker)

Image bauen:

```bash
docker build -t divergenzfluss:latest .
```

Container starten:

```bash
docker run --rm -p 8080:80 divergenzfluss:latest
```

Danach ist die App erreichbar unter:

```text
http://localhost:8080
```

Alternativ mit Docker Compose:

```bash
docker compose up -d --build
```

## Online Hosting (Render)

Im Repository ist eine `render.yaml` enthalten. Damit kannst du die App als Docker-Service online deployen.

1. Repository zu GitHub pushen.
2. In Render: `New +` -> `Blueprint` waehlen.
3. GitHub-Repo verbinden und deployen.
4. Render baut das Docker-Image automatisch und stellt die App online bereit.

Healthcheck Endpoint:

```text
/healthz
```
