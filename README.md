# MirEal

A live power grid map with three alert levels, incident history, load forecasting and anonymous open data.
Green Tech Hackathon · Track 5 · Energy data

## What it does

| Part | What it does |
|---|---|
| **IoT sensor** (`firmware/`) | ESP32 + SCT-013 + ZMPT101B. Measures a transformer's current and voltage and sends them to the server |
| **Map** (`/`) | Every transformer: 🟢 normal / 🟡 warning / 🔴 critical |
| **Alerts** | 🟢 <80%: normal · 🟡 80–100%: in-app notification · 🔴 >100% or no power: Telegram alert |
| **History** | Every incident: **when, what, how, why** (the cause is determined automatically) |
| **Forecast** | Tomorrow's load hour by hour, based on load history, weather and day of the week |
| **Open data** (`/open`) | 15-minute averages, no addresses, only transformers with 10+ homes, CSV/JSON |

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | **React 19** + Vite, React Router, Leaflet (map), Chart.js (charts) |
| Backend | **Node.js** + Express (API, simulation, forecasting, Telegram) |
| Database | **MySQL 8** (transformers, 15-minute load history, incidents, alerts) |

## Running

You need **Node.js 18+** and **MySQL 8** (MySQL Installer, XAMPP or Docker all work).

1. Install dependencies (root, `server/` and `client/` in one go):
   ```bash
   cd GridEye
   npm install
   ```
2. Copy `.env.example` to `.env` and set your MySQL user and password:
   ```
   DB_HOST=localhost
   DB_USER=root
   DB_PASSWORD=your_password
   DB_NAME=mireal
   ```
   The server creates the `mireal` database and its tables automatically on first start (`server/db/schema.sql`).
3. Development (API on :3000 and React with hot reload on :5173):
   ```bash
   npm run dev
   ```
   Open **http://localhost:5173**.
4. Production (one server serves both the API and the built React app):
   ```bash
   npm run build
   npm start
   ```
   Open **http://localhost:3000**.

Tests: `npm test`.

**Without MySQL** the server still starts, but in memory only (it prints a warning and the data is lost on restart). `/api/status` shows `"database": "mysql"` or `"memory"`.

| Environment variable | What it does |
|---|---|
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | MySQL connection (defaults: localhost, 3306, root, empty, mireal) |
| `PORT` | API port (default 3000) |
| `GRIDEYE_SENSOR_KEY` | If set, `/api/readings` requires an `X-API-Key` header (`API_KEY` on the ESP32) |
| `GRIDEYE_DEMO=0` | Disables the demo scenarios and "cold weather" (`/api/simulate` → 403) |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | Telegram alerts (see below) |

**In VS Code:** run `npm run build` once, then press **F5** ("MirEal server"). The server starts and the site opens in your browser.

## Database

| Table | Contents |
|---|---|
| `transformers` | The transformer list (seeded on first start) and whether a real sensor has reported |
| `load_history` | 15-minute averages: load, voltage, temperature, outage minutes. Kept indefinitely; the server keeps the last 14 days in memory for the forecast |
| `incidents` | Every incident with when / what / how / why and the readings around it (JSON) |
| `alerts` | "Now" alerts. Forecast alerts are recomputed, not stored |

The simulation runs in memory (every 5 seconds) and writes each change to MySQL in the background; on startup the state is loaded back from MySQL. The open data page is a direct SQL query.

## Pages

| Page | URL | Contents |
|---|---|---|
| Map | `/` | All transformers on a map, details, chart, scenarios |
| Alerts | `/alerts` | All alerts, filtered by level (critical/warning) and type (now/forecast) |
| Incidents | `/incidents` | All outages: when, what, how, why, filtered by cause |
| Forecast | `/forecast` | 24-hour forecast for every transformer, sorted by risk |
| Transformers | `/transformers` | Live readings, sensor status |
| Open data | `/open` | Anonymous data, CSV download |

The site works on phones and tablets: on small screens the menu collapses into ☰, the map page shows the map on top and the panel below, and tables turn into cards.

> Transformer data is **simulated** (14 days of history + live readings every 5 seconds).
> Temperature is **real**, from Open-Meteo (Yerevan); without internet it falls back to synthetic values.
> Transformer coordinates are for demonstration only, not real facilities.

## How to demo

1. Click any transformer on the map: the panel shows its load, forecast, chart and history.
2. **Demo scenario** buttons:
   - **Overload**: load rises to ~118%, then the power goes out → cause: *Overload*
   - **Voltage drop**: voltage falls to ~183 V, then the power goes out → cause: *Line fault*
   - **Sudden outage**: power disappears with no warning → cause: *External damage*
   - **Restore**: power returns and the incident is closed (with its duration)
3. **"Cold weather tomorrow"**: tomorrow's temperature drops by 12° → the forecast turns yellow/red for several transformers and alerts arrive.

## How the "why" is determined

| Before the outage | Cause |
|---|---|
| Load >100% or rose quickly to ≥90% | Overload (+ weather, if it is cold) |
| Voltage <200 V, load normal | Line fault |
| Everything was normal, power vanished abruptly | External damage |

## How the forecast works

`load = [mean for that hour, weekday/weekend] + b × (heating degrees − their mean)`

`b` is estimated automatically from the last 14 days of data (linear regression). Heating degrees = max(0, 18°C − temperature). Weather forecast: Open-Meteo.

**Accuracy:** the model is trained on data up to yesterday, forecasts the last 24 hours and is compared with what actually happened (mean absolute error, in percentage points). The result is shown on the Forecast page and in the transformer details.

## Limitations (honestly)

- Historical data is **simulated** with the same kind of formula the model learns, so the displayed accuracy is optimistic. Real accuracy will only show with data from real sensors.
- The "why" is determined by **3 simple rules**. A real grid has many more causes (phase imbalance, overheating, protection tripping), and the rules need tuning on real incidents.
- The sensor measures **one phase**. A real transformer needs 3 clamps (one per phase), with load computed from the most heavily loaded phase.

## Telegram alerts (optional)

1. In Telegram, message [@BotFather](https://t.me/BotFather) → `/newbot` → get a **token**.
2. Send your bot any message, then open `https://api.telegram.org/bot<TOKEN>/getUpdates` → find `chat.id`.
3. Run:
   ```powershell
   $env:TELEGRAM_BOT_TOKEN="123:ABC"; $env:TELEGRAM_CHAT_ID="123456"; npm start
   ```
On a critical level (live or forecast) a message is sent via Telegram.
For the same transformer, an alert repeats at most every 15 minutes.

## Alert rules

- **Hysteresis:** red turns on above 100% but only turns off below 95%; yellow turns on at ≥80% and off below 75%. This way hovering around 100% doesn't open dozens of incidents.
- **"Now" alerts:** an alert of the same level for the same transformer within 15 minutes is not repeated but updated (×N).
- **Forecast alerts:** at most one per transformer, reflecting the current forecast. When the forecast turns green, the alert disappears.
- **Sensor connection loss:** if a real sensor sends no data for 2 minutes, its marker turns grey and an alert is raised. The data is not replaced by simulation. The "Restore" button returns the transformer to simulation.

## ESP32 sensor

File: `firmware/grideye_sensor/grideye_sensor.ino`.

1. Arduino IDE → Boards Manager → **esp32**; Library Manager → **EmonLib**.
2. In the file, set `WIFI_SSID`, `WIFI_PASS`, `SERVER_URL` (your computer's IP, e.g. `http://192.168.1.10:3000/api/readings`) and `API_KEY` (if the server uses `GRIDEYE_SENSOR_KEY`).
3. `TRANSFORMER = "DEMO"`. The DEMO transformer's rated current is 10 A, so a kettle (~9 A) shows ~90% (yellow).
4. Upload → the DEMO marker on the map starts showing real data (📡).

Wiring: SCT-013 → GPIO34 (burden resistor + 1.65 V bias), ZMPT101B → GPIO35.
⚠ **The ZMPT101B connects to 230 V mains.** Only work with the mains switched off and all connections insulated. The SCT-013 clamp is safe (it doesn't touch the wire).
For a real transformer (hundreds of amps) you need a larger clamp (e.g. 400 A) and `SEND_EVERY_MS` set to 60000.

## API

| Method | Path | Description |
|---|---|---|
| GET | `/api/transformers` | All transformers: load, level, forecast level |
| GET | `/api/transformers/:id` | Details: 24 h history, 24 h forecast, incidents |
| GET | `/api/incidents` | All incidents (when, what, how, why) |
| GET | `/api/forecast` | 24 h forecast for all transformers, sorted by risk |
| GET | `/api/alerts` | Alerts (`live` / `forecast`, `green` / `yellow` / `red`) |
| POST | `/api/readings` | From the sensor: `{"id":"DEMO","current_a":8.7,"voltage_v":229.5}` (+ `X-API-Key` if `GRIDEYE_SENSOR_KEY` is set) |
| POST | `/api/simulate` | `{"id":"TP-101","scenario":"overload\|voltage\|outage\|restore"}` or `{"scenario":"cold","on":true}` |
| GET | `/api/open/data?days=7&format=csv` | Open data (JSON or CSV) |

## Structure

```
GridEye/
├── package.json            Root scripts: npm install / dev / build / start / test
├── .env.example            MySQL and other settings (copy to .env)
├── server/                 Node.js + Express API
│   ├── index.js            HTTP API, serves the built React app
│   ├── db/schema.sql       MySQL tables
│   ├── src/
│   │   ├── db.js           MySQL: connect, load state, save changes, open data query
│   │   ├── grid.js         State, history, incidents, alerts, simulator
│   │   ├── model.js        Levels, cause diagnosis, forecasting
│   │   ├── transformers.js Initial transformer list (seeds the database)
│   │   ├── weather.js      Temperature (Open-Meteo)
│   │   ├── telegram.js     Telegram alerts
│   │   └── time.js         Yerevan time
│   └── test/               Tests (npm test)
├── client/                 React + Vite
│   ├── src/
│   │   ├── App.jsx         Routes
│   │   ├── lib.js          API calls, polling, labels, formatting
│   │   ├── components/     Header, map (Leaflet), load chart (Chart.js), UI pieces
│   │   ├── pages/          Map, Alerts, Incidents, Forecast, Transformers, Open data
│   │   └── styles.css      Styles
│   └── public/             Logo and favicon
├── .vscode/launch.json     F5: run the server from VS Code
└── firmware/               ESP32 sensor code
```
