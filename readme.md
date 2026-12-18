# Lynkivo

Ein selbst-gehosteter URL Shortener mit Browser-UI und REST API — bereit für Docker mit Compose.

---

## Schnellstart mit Docker (empfohlen)

### 1. Repository klonen / Dateien bereitstellen

```bash
git clone https://github.com/CaptainN3ro/lynkivo.git
cd lynkivo
```

### 2. `.env` anlegen

```bash
cp .env.example .env
```

Dann `.env` bearbeiten:

```env
BASE_URL=https://lnk.example.com   # Deine öffentliche Domain — wird für alle Kurzlinks verwendet
MASTER_PASSWORD=sehrGeheimerWert
SESSION_SECRET=<zufälliger-langer-string>
PORT=3000
```

> **SESSION_SECRET** generieren (mindestens 32 Zeichen):
> ```bash
> openssl rand -hex 32
> ```

### 3. Zugriff festlegen: `docker-compose.override.yml`

Die `docker-compose.yml` gibt bewusst **keinen Port nach außen** frei. Wie der Container erreichbar ist, steht in einer eigenen `docker-compose.override.yml`. Sie ist nicht im Repo (`.gitignore`) und wird von Docker Compose automatisch dazugeladen.

```bash
cp docker-compose.override.example.yml docker-compose.override.yml
```

- **Variante A – hinter einem Reverse Proxy im Docker-Netzwerk** (z. B. Nginx Proxy Manager): Netzwerknamen des Proxys eintragen (`docker network ls`). Im Proxy als Ziel `http://lynkivo:<PORT>` angeben.
- **Variante B – lokal testen**: Port `127.0.0.1:<PORT>` freigeben und `COOKIE_SECURE=false`, damit der Login über `http://localhost` funktioniert.

### 4. Starten

```bash
docker compose up -d --build
```

### Weitere nützliche Befehle

```bash
docker compose logs -f          # Logs verfolgen
docker compose restart lynkivo  # Neustart
docker compose down             # Stoppen (Daten bleiben im Volume erhalten)
docker compose down -v          # Stoppen UND Volume löschen (Datenverlust!)
docker compose up -d --build     # Update nach Code-Änderung
```

---

## Lokale Entwicklung (ohne Docker)

```bash
npm install
cp .env.example .env   # .env anpassen
# für http://localhost in .env: COOKIE_SECURE=false
npm run dev            # startet mit --watch (auto-reload)
npm test               # Tests (Node 24)
```

Ohne lokales Node 24 laufen die Tests auch im Container:

```bash
docker run --rm -v "$PWD":/w -w /w node:24-alpine sh -c "npm ci && npm test"
```

---

## Datenstruktur

Alle persistenten Daten werden im Volume unter `/app/data` gespeichert:

```
/app/data/
├── db.json          # Links-Datenbank
├── settings.json    # UI-Einstellungen (Farbe, Sprache, Firma …)
└── uploads/         # Hochgeladene Logos & Favicons
```

Beim lokalen Betrieb liegt der `data/`-Ordner im Projektverzeichnis.

---

## Umgebungsvariablen

| Variable          | Pflicht | Standard   | Beschreibung |
|-------------------|---------|------------|--------------|
| `BASE_URL`        | ✅      | —          | Öffentliche URL ohne abschließenden Slash. Wird für alle generierten Kurzlinks verwendet. |
| `MASTER_PASSWORD` | ✅      | —          | Passwort für Login & API. |
| `SESSION_SECRET`  | ✅      | —          | Zufälliger String (mind. 32 Zeichen) zum Signieren von Session-Cookies. |
| `PORT`            | —       | `3000`     | Port der App im Container. Wird überall aus `.env` übernommen (Compose, Healthcheck, `EXPOSE`). |
| `COOKIE_SECURE`   | —       | `true`     | Session-Cookie nur über HTTPS. Nur für lokale Tests über http auf `false` setzen. |
| `TRUST_PROXY`     | —       | `1`        | Anzahl Reverse Proxys vor der App. Nötig für Client-IP (Login-Sperre) und HTTPS-Erkennung. `0`, wenn die App direkt erreichbar ist. |
| `DATA_DIR`        | —       | `/app/data`| Pfad für persistente Daten (wird vom Dockerfile gesetzt). |

---

## Reverse Proxy (nginx)

- Die öffentliche URL muss `BASE_URL` aus der `.env` entsprechen.
- Der Proxy muss `X-Forwarded-For` und `X-Forwarded-Proto` setzen (Nginx Proxy Manager macht das standardmäßig). Ohne `X-Forwarded-Proto: https` wird das Session-Cookie nicht gesetzt und der Login schlägt fehl.
- Die App sollte nur über den Proxy erreichbar sein, sonst lässt sich die Login-Sperre über einen gefälschten `X-Forwarded-For`-Header umgehen.

---

## Deployment per SFTP

Wenn auf dem Server kein Git verwendet wird:

```bash
npm run bundle
```

Das legt unter `dist/lynkivo/` genau die Dateien ab, die der Server braucht, mit LF-Zeilenenden und einer `SHA256SUMS`. `.env`, `docker-compose.override.yml` und Daten sind nie enthalten, die Server-Dateien bleiben also unberührt. Inhalt des Ordners ins Projektverzeichnis auf dem Server kopieren, dann dort:

```bash
sha256sum -c SHA256SUMS && rm SHA256SUMS && docker compose up -d --build
```

Hinweis: Das Volume heißt `<Ordnername>_lynkivo_data`. Den Projektordner auf dem Server deshalb nicht umbenennen, sonst startet die App mit leerer Datenbank.

---

## Sicherheit

- Login und API: nach 5 bzw. 10 Fehlversuchen pro IP 15 Minuten gesperrt (HTTP 429)
- Session-Cookie `Secure`, `HttpOnly`, `SameSite=Lax`; neue Session-ID nach dem Login
- Alle Ausgaben werden escaped, Content-Security-Policy mit Nonce
- Uploads nur als PNG, JPG, WebP oder ICO (kein SVG)

---

## REST API

Alle Anfragen benötigen den Header:
```
Authorization: Bearer <MASTER_PASSWORD>
```

### Links auflisten
```
GET /api/links
```
```json
{
  "count": 1,
  "links": [
    {
      "slug": "gh",
      "target": "https://github.com",
      "hits": 42,
      "created": "2026-01-01T10:00:00.000Z",
      "shortUrl": "https://lnk.example.com/gh"
    }
  ]
}
```

### Link erstellen
```
POST /api/links
Content-Type: application/json

{ "target": "https://example.com", "slug": "ex" }
```
`slug` ist optional — wird automatisch generiert wenn weggelassen.

### Link aktualisieren
```
PUT /api/links/:slug
Content-Type: application/json

{ "target": "https://neue-url.de" }
```

### Link löschen
```
DELETE /api/links/:slug
```

### Einstellungen abrufen
```
GET /api/settings
```

---

## Beispiele (curl)

```bash
# Alle Links
curl -H "Authorization: Bearer meinPasswort" https://lnk.example.com/api/links

# Link erstellen
curl -X POST \
  -H "Authorization: Bearer meinPasswort" \
  -H "Content-Type: application/json" \
  -d '{"target":"https://github.com","slug":"gh"}' \
  https://lnk.example.com/api/links

# Link löschen
curl -X DELETE \
  -H "Authorization: Bearer meinPasswort" \
  https://lnk.example.com/api/links/gh
```

---

## Features

- 🔗 Kurzlinks mit eigenem Slug oder auto-generiert
- 📊 Hit-Zähler pro Link
- 🎨 Akzentfarbe frei wählbar — alle Farben werden automatisch abgeleitet
- 🌓 Dark / Light Mode
- 🌍 Mehrsprachig (Deutsch, English, Französisch)
- 🏢 Firmenname, Logo & Favicon hochladbar
- ⚖️ Datenschutz-, Impressum- und AGB-Links auf der Login-Seite
- 🔐 Master-Passwort für UI & API, mit Sperre nach Fehlversuchen
- 🐳 Docker-ready mit Named Volume für persistente Daten