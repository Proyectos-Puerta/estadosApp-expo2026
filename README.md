# Puerta 18 — Muestra 26: Real-Time Stand Manager

A lightweight, real-time internal tool that replaces walkie-talkies at **Muestra 26** (Puerta 18). Every exhibition stand reports its traffic level and can call for help (SOS) with one tap. Coordinators see all stands live on a control board and dispatch themselves to incidents.

It is an internal staff tool, not public-facing. It runs on a small PC on the venue WiFi and can optionally be exposed to the internet through a Cloudflare Tunnel, without opening any router ports.

```
 Stand phones                     Small PC (Docker)                  Coordinators
┌──────────────┐  Socket.io   ┌──────────────────────────┐  Socket.io  ┌──────────────┐
│ stand.html   │◄────────────►│ app  (Node + Express +   │◄───────────►│ staff.html   │
│ ?id=stand-3  │   LAN WiFi   │       Socket.io, RAM)    │             │ PIN + name   │
└──────────────┘              │          ▲               │             └──────────────┘
                              │          │ http://app:3000              ▲
                              │ tunnel (cloudflared) ────┼──► Cloudflare ┘ (off-site / 4G)
                              └──────────────────────────┘
```

---

## Features

- **Stand view** (`/stand.html`): huge one-hand buttons for traffic (**Libre / Normal / Explotado**) and an always-visible **⚠️ SOS / AUXILIO** button. The SOS button shows live feedback: "SOS enviado · esperando", then "🏃 Ana va en camino".
- **Staff control tower** (`/staff.html`): a PIN-gated live grid of every stand. Card colors follow traffic status, and a card flashes magenta during an SOS. Coordinators claim an incident with **Voy yo** and close it with **Cerrar Incidente**.
- **Zero latency:** state lives in RAM and every change is pushed to every client instantly over WebSockets.
- **Resilient clients:** automatic reconnect with a full resync, a visible connection indicator, and buttons disabled while offline.
- **Haptic feedback** on Android (`navigator.vibrate`), including an alert pattern on the staff device when a new SOS arrives.

## Tech Stack

| Layer | Choice | Notes |
|---|---|---|
| Runtime | Node.js 24 (Alpine in Docker) | |
| Server | Express 5 + Socket.io 4 | The only two npm dependencies. |
| Frontend | Vanilla HTML + Alpine.js 3.14.9 + Tailwind CSS 3.4.17 (play CDN) | No build step. Edit the HTML and reload. |
| Font | Poppins (Google Fonts) | |
| Storage | In-memory JS array | No database. **State resets when the server restarts.** |
| Infra | Docker Compose + Cloudflare Tunnel (`cloudflared`) | |

The Socket.io browser client is served by the server itself at `/socket.io/socket.io.js`, so its version always matches the server.

### Design system
| Token | Hex | Use |
|---|---|---|
| `p18Dark` | `#0a0a0a` | Background |
| `p18Purple` | `#490073` | Frames, headers, neutral cards |
| `p18Cyan` | `#14DDF1` | **Libre**, online, positive actions |
| `p18Yellow` | `#F1D74E` | **Normal** |
| `p18Magenta` | `#EF0787` | **Explotado**, **SOS**, errors |

Cyberpunk/workshop style: dark surfaces, thick visible borders, and neon glow on active states (`shadow-[0_0_15px_<color>]`).

---

## Project Structure

```
.
├── server.js              # Express static server + Socket.io + in-memory state
├── public/
│   ├── stand.html         # Stand UI (mobile, one-hand)
│   └── staff.html         # Staff control tower
├── Dockerfile             # node:24-alpine production image
├── docker-compose.yml     # app + cloudflared tunnel
├── .env.example           # TUNNEL_TOKEN template
├── IMPLEMENTATION_LOG.md  # Stage-by-stage technical decision log
└── package.json
```

---

## Data Structure

The server holds one array of 7 stands in RAM:

```js
{
  id: 'stand-1',          // string: stable key used in URLs and events
  name: 'Stand 1',        // string: display name
  zone: 'zona-vjpentagono', // string: floor-plan zone (SVG <g id>) shown on the staff map
  status: 'libre',        // 'libre' | 'normal' | 'explotado'
  hasQueue: true,         // boolean: false = stand only has SOS (no traffic)
  incident: {
    active: false,        // boolean: SOS in progress?
    handler: null         // string | null: staff member handling it
  }
}
```

- **Traffic** and **incident** are independent. A stand can be `explotado` and have an SOS at the same time.
- Initial state: `libre`, `hasQueue: true`, no incident.
- IDs are `stand-1` … `stand-7`. To rename stands or move them on the map, edit the `STAND_CONFIG` array (`{ name, zone }`) in `server.js`. The array length sets the number of stands. IDs follow array position, so reordering the array changes which name each ID gets.
- Valid zones: `zona-vjpentagono`, `zona-dibunautas`, `zona-mapping`, `zona-robotica`, `zona-lsa`, `zona-cch`, `zona-audio`. Several stands can share a zone. The current names and zones are placeholders.

---

## Socket.io API

| Direction | Event | Payload | Effect |
|---|---|---|---|
| client → server | `request_initial_state` | — | Replies `state` to the requesting socket only. |
| client → server | `update_status` | `{ id, status?, hasQueue? }` | Sets traffic `status` and/or `hasQueue`. |
| client → server | `trigger_sos` | `{ id }` | Opens an incident (`active: true, handler: null`). No-op if one is already active. |
| client → server | `take_sos` | `{ id, handler }` | Assigns the handler (trimmed, max 40 chars). Requires an active incident. |
| client → server | `resolve_sos` | `{ id }` | Closes the incident (`active: false, handler: null`). |
| server → client | `state` | `Stand[]` | The full stands array. |

**Rules:**
- **Accepted change** → `state` is broadcast to **all** clients. The array is small, about 1 KB.
- **Rejected or no-op event** (unknown id, invalid status, empty handler, inactive incident, malformed payload) → `state` is sent **only to the sender**, which rolls back that client's optimistic UI update. Nobody else gets traffic.
- Payloads that are not objects (`null`, strings, numbers) are treated as empty and rejected. They cannot crash the server.
- Clients emit `request_initial_state` on every `connect`, so reconnecting always resyncs.
- `take_sos` on an incident that already has a handler **overwrites** the handler (last write wins).

---

## Stand URL API (`/stand.html`)

| Param | Values | Default | Effect |
|---|---|---|---|
| `id` | `stand-1` … `stand-7` | — (required) | Which stand this device controls. Missing or unknown → "Stand no encontrado" screen. |
| `queue` | `true` \| `false` | `true` | `false` hides the 3 traffic buttons and the SOS button fills the screen. Any value other than the exact string `false` counts as `true`. |

```
/stand.html?id=stand-1                → traffic buttons + SOS
/stand.html?id=stand-5&queue=false    → SOS only
```

The `queue` param is the **source of truth** for the stand's `hasQueue`. When the stand page connects, it pushes `hasQueue` to the server if the value differs, so the staff board shows "Sin fila" for that stand. The sync runs once per connection, so two devices opened with conflicting URLs can't overwrite each other in a loop.

**Tip:** open each stand's URL on its phone once and use "Add to Home Screen", so the stand device is one tap away all day.

## Staff UI (`/staff.html`)

`/` redirects here.

1. **PIN:** on-screen keypad. The PIN is the `STAFF_PIN` constant in `staff.html` (default **`2026`**). It is asked on every page load.
2. **Name:** "Ingresá tu nombre:", asked only the first time. It is saved in `localStorage` (`p18_staff_name`) and can be changed later from the "cambiar" link in the header.
3. **Board:** the socket connects **only after** the PIN is accepted.

| Card condition | Visual | Action |
|---|---|---|
| Libre / Normal / Explotado | Cyan / yellow / magenta border + glow | — |
| No queue (`hasQueue: false`) | Purple border, "Sin fila" | — |
| SOS, no handler | Intense magenta/white flashing | **🏃 Voy yo** → `take_sos` with your name |
| SOS, handled by **you** | Flashing | **✅ Cerrar Incidente** → `resolve_sos` |
| SOS, handled by someone else | Flashing | "En camino: *Nombre*" (no actions) |

A banner shows the number of active incidents, and staff phones vibrate when a new SOS comes in.

**Floor plan map** (above the cards): every zone is painted with its status: cyan (libre), yellow (normal), magenta (explotado), flashing magenta (active SOS), or slate gray (no stands, or no stand in the zone reports traffic). When several stands share a zone, an SOS wins over traffic, and otherwise the worst traffic among stands with `hasQueue: true` is shown. Tap a zone to filter the cards to that zone; tap it again or press "Ver todos" to clear the filter. On narrow phones the map scrolls sideways inside its box.

---

## Setup

### Option A — Local (Node.js)

Requires Node.js 20+ (developed on 24+).

```bash
npm install
npm start          # http://0.0.0.0:3000   (PORT=xxxx npm start to change)
npm run dev        # same, auto-restarts on file changes (node --watch)
```

Find the PC's LAN IP (`ip a` on Linux, `ipconfig` on Windows) and open the app from phones on the same WiFi:

- Staff: `http://<pc-ip>:3000/` (redirects to the staff board)
- Stands: `http://<pc-ip>:3000/stand.html?id=stand-1`, and so on

### Option B — Docker + Cloudflare Tunnel

The tunnel opens an **outbound** connection to Cloudflare, so the app is reachable at `https://<your-hostname>` with no router ports opened and no public IP needed.

**1. Create the tunnel (one time, in the Cloudflare dashboard)**
1. Go to **Zero Trust → Networks → Tunnels → Create a tunnel** and choose the **Cloudflared** type.
2. Name it (e.g. `muestra26`). In the install step, copy the **token**: the long string after `--token`.
3. Under **Public Hostname**, add your subdomain (e.g. `muestra.yourdomain.com`), with **Service** set to `HTTP` and **URL** set to **`app:3000`**. `app` is the Compose service name, which the tunnel container resolves on the internal Docker network.

**2. Configure and run**
```bash
cp .env.example .env
# edit .env → TUNNEL_TOKEN=eyJhIjoi...
docker compose up -d --build
docker compose ps          # app should be "healthy", tunnel "Up"
docker compose logs -f tunnel   # look for "Registered tunnel connection"
```

**What Compose runs**
| Service | Details |
|---|---|
| `app` | Built from `Dockerfile` (`node:24-alpine`, production deps only, runs as the non-root `node` user). Publishes port `3000` on the host so LAN phones can connect directly with no internet round-trip. It has a healthcheck, `init: true` for fast clean shutdown, and `restart: unless-stopped`. |
| `tunnel` | `cloudflare/cloudflared`, running `tunnel --no-autoupdate run` with `TUNNEL_TOKEN` from `.env`. It starts only after `app` is healthy. |

**Useful commands**
```bash
docker compose up -d app        # LAN only, no tunnel
docker compose restart app      # ⚠️ resets all stand state (RAM only)
docker compose down
docker compose up -d --build    # after editing code
```

Cloudflare Tunnels support WebSockets natively, so no extra configuration is needed for Socket.io. Without a token, the `tunnel` container keeps restarting with `"cloudflared tunnel run" requires the ID or name of the tunnel`. That means `.env` is missing or empty.

---

## Security Notes

- Following the project's "no auth overkill" rule, the staff PIN is a **client-side gate only**. It keeps casual visitors off the board, but the Socket.io endpoint itself is not authenticated. Anyone who knows the URL could send events with a script.
- **On the LAN** this is acceptable. **Once exposed through the tunnel**, protect the hostname with **Cloudflare Access** (Zero Trust → Access → Applications), using for example a one-time PIN sent to staff emails. This needs no code changes and blocks all non-staff traffic, WebSockets included.
- Do not commit `.env`. It is already in `.gitignore` and `.dockerignore`.
- The server validates every payload and never crashes on malformed input. Handler names are capped at 40 characters, and Alpine renders all text with `x-text` (no HTML injection).

## Known Limitations

- **No persistence:** restarting the server or container resets all stands to `libre` with no incidents. An optional JSON-file backup using `fs` is a planned enhancement.
- **Not installable as a PWA yet:** there is no `manifest.json` or service worker. "Add to Home Screen" still works as a bookmark.
- **iOS has no vibration:** Safari does not implement `navigator.vibrate`. It is skipped without any error.
- **Simultaneous "Voy yo":** if two coordinators claim the same SOS at the same moment, the last one to reach the server becomes the handler. Both screens converge to that result.
- Tailwind's play CDN logs a console warning recommending a build step for production. This is expected: it is the accepted trade-off for having no build step.

---

## Development History

See [`IMPLEMENTATION_LOG.md`](./IMPLEMENTATION_LOG.md) for the stage-by-stage log of technical decisions.
