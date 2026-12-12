# Puerta 18 — Muestra 26: Real-Time Stand Manager

Implementation log. Records every technical decision, data structure and completed stage. Will become the project README.

---

## Stage 1 — Backend foundation (2026-10-27) ✅

### What was built
- `npm init` + dependencies: `express` (^5.3.0), `socket.io` (^4.8.4). No other runtime packages.
- `server.js`: Express static server serving `public/`, with Socket.io on the same HTTP server.
- In-memory state for 7 stands.
- Socket.io event handlers for traffic status and the SOS lifecycle.
- npm scripts: `npm start` (production), `npm run dev` (uses `node --watch`, so no nodemon is needed).

### Running
```bash
npm install
npm start            # http://0.0.0.0:3000  (override with PORT=xxxx)
```
The server binds to `0.0.0.0` so phones on the local WiFi can reach it at `http://<pc-ip>:3000`.

### Data structure
```js
{
  id: 'stand-1',                 // string, stable key used in every event
  name: 'Stand 1',               // display name (placeholders, rename in STAND_NAMES)
  status: 'libre',               // 'libre' | 'normal' | 'explotado'
  hasQueue: false,               // boolean
  incident: {
    active: false,               // SOS active?
    handler: null                // staff name handling it, or null
  }
}
```
Stands are created from the `STAND_NAMES` array in `server.js`. IDs come from position (`stand-1` … `stand-7`). Initial state: `libre`, `hasQueue: true`, no incident. Stage 3 changed the `hasQueue` default from `false`; see that stage for the reason.

### Socket.io API

| Direction | Event | Payload | Behavior |
|---|---|---|---|
| client → server | `request_initial_state` | — | Server replies **to that socket only** with `state`. |
| client → server | `update_status` | `{ id, status?, hasQueue? }` | Sets `status` (must be valid) and/or `hasQueue` (must be boolean). Broadcasts. |
| client → server | `trigger_sos` | `{ id }` | Sets `incident = { active: true, handler: null }`. Ignored if already active. Broadcasts. |
| client → server | `take_sos` | `{ id, handler }` | Assigns the handler name (trimmed, max 40 chars). Only if the incident is active. Broadcasts. |
| client → server | `resolve_sos` | `{ id }` | Resets `incident = { active: false, handler: null }`. Broadcasts. |
| server → clients | `state` | `Stand[]` | The full stands array. |

### Technical decisions
1. **Full-state broadcast (`io.emit('state', stands)`) instead of diffs.** 7 stands come to roughly 1 KB of JSON. Sending everything keeps clients in sync without any merge logic, and a client that reconnects never ends up with stale data. Diffs are not worth the added complexity at this size.
2. **A single `state` event name** for both the initial load and updates. The frontend needs only one listener.
3. **`hasQueue` goes through `update_status`.** It is traffic information, so it shares the status event instead of getting a separate one. Both fields are optional, so a client can update either one alone.
4. **Silent validation.** Unknown stand IDs, invalid statuses, empty handler names and impossible transitions (taking or resolving an inactive SOS, or triggering one that is already active) are dropped without a broadcast. This blocks malformed or duplicate taps from creating state churn. *(Revised in Stage 4: the sender now receives a `state` resync.)*
5. **Re-triggering an active SOS is a no-op.** If a second person presses SOS, the handler who already took the incident is kept.
6. **No persistence yet.** State lives only in RAM and resets on restart. Optional `fs` JSON backup is deferred to a later stage.
7. **Express 5.** This is the current major version. Static serving behaves the same as in v4.

### Verified
A smoke test with `socket.io-client` (run outside the project, not added as a dependency) checked every event, in order: initial state → status + queue update → invalid status ignored → SOS trigger → take (`" Ana "` saved as `"Ana"`) → resolve.

---

## Stage 2 — Stand UI (`public/stand.html`) (2026-10-27) ✅

A single-page, mobile-first control panel for each exhibition stand. It is one static HTML file with no build step.

### Dependencies (CDN, pinned versions)
- Tailwind CSS play CDN `3.4.17`, with the custom palette in `tailwind.config`: `p18Dark`, `p18Purple`, `p18Cyan`, `p18Magenta`, `p18Yellow`. `Poppins` is set as the default `sans` font.
- Alpine.js `3.14.9` (jsDelivr, `defer`).
- Poppins 400/600/800 from Google Fonts.
- The Socket.io client is loaded from `/socket.io/socket.io.js`, which the server serves itself, so there is no CDN and the version always matches the server.

### Routing (URL parameters)
| Param | Values | Effect |
|---|---|---|
| `id` | a stand id, e.g. `stand-1` | Selects which stand this device controls. Missing or unknown → "Stand no encontrado" screen. |
| `queue` | `true` / `false` / missing | Only the exact string `false` hides the traffic buttons. Anything else, including a missing param, shows them. |

Examples:
- `/stand.html?id=stand-1`: traffic buttons + SOS
- `/stand.html?id=stand-5&queue=false`: SOS only, with the SOS button filling the screen

Each stand device is expected to keep its own URL bookmarked or installed as a home-screen app.

### UI structure
```
<main x-data="standApp()">           full-height flex column
├── Error screen     (no id, or id not in server state)
├── Loading screen   (id present, first `state` not received yet)
└── Stand view
    ├── Header       stand name + connection dot (cyan "En línea" / pulsing magenta "Sin conexión")
    ├── Traffic      3 × flex-1 buttons: Libre (cyan) · Normal (yellow) · Explotado (magenta)   [x-show="hasQueue"]
    └── SOS button   always visible, pinned to the bottom; grows to fill the screen when queue=false
```
- **Traffic buttons:** the inactive button shows a colored outline and colored text. The active button is filled with the color and has a neon glow (`shadow-[0_0_25px_<color>]`). All buttons shrink slightly when pressed (`active:scale-95`).
- **SOS button, three visual states:**
  1. Idle: `⚠️ SOS / AUXILIO`, magenta outline with glow.
  2. Active, nobody assigned: `📡 SOS enviado · esperando`, solid magenta, pulsing.
  3. Taken: `🏃 <handler> va en camino`, purple with cyan glow, so the stand knows help is coming.
  The button is disabled while an incident is active. Only staff can resolve an SOS, from the staff view to be built later.

### Client logic (`standApp()`)
- On `connect`: emits `request_initial_state`. This runs on every reconnect too, so a phone that loses WiFi resyncs automatically.
- On `state`: picks its own stand out of the full array by `id`.
- **Optimistic updates:** a tap changes the local state first, then emits the event. The server broadcast confirms the change, or overwrites it if the server rejected it.
- **Haptics:** `navigator.vibrate(40)` on a traffic tap and `[120, 60, 120]` on SOS. The call is skipped where the API is missing (iOS Safari).
- Buttons are disabled while disconnected, so taps are never silently lost.
- Tapping the status that is already active does nothing: no event is sent and there is no vibration.

### Technical decisions
1. **The URL `queue` param is the source of truth for `hasQueue`.** The first `state` received after each connection compares it with the server. If they differ, the client emits `update_status { id, hasQueue }`, so the future dashboard knows which stands have a queue without any config on the server. The sync runs **only once per connection**. Two devices opened with conflicting URLs would otherwise flip the value back and forth forever.
2. **The component is a global `standApp()` function** defined before Alpine loads (Alpine is `defer`red). This is the simplest pattern and needs no `alpine:init` listener.
3. **Viewport:** `viewport-fit=cover`, safe-area padding, `user-scalable=no`, no tap highlight, and `overscroll-behavior: none`. Together these make the page feel like a native app.
4. **Spanish UI copy**, for the on-site staff.

### Verified
Rendered in headless Firefox at 400×820 against a live server. Checked: traffic view with the active state highlighted, SOS-only view (`queue=false`, server `hasQueue` synced to `false`), SOS waiting, SOS taken, and an unknown id.

---

## Stage 3 — Staff UI / Control tower (`public/staff.html`) (2026-10-27) ✅

The coordinators' dashboard: every stand at a glance, plus SOS dispatching. It uses the same stack as the stand page: Tailwind `3.4.17` with the identical `p18*` palette, Alpine `3.14.9`, Poppins, and the Socket.io client from `/socket.io/socket.io.js`.

### Initialization flow
```
screen: 'pin' ──(PIN === '2026')──► localStorage['p18_staff_name']?
                                     ├─ yes ──► 'board' + connect Socket.io
                                     └─ no  ──► 'name' ("Ingresá tu nombre:") ──save──► 'board' + connect
```
- **PIN screen:** an on-screen numeric keypad with four indicator dots. The PIN is checked as soon as the 4th digit is entered. A wrong PIN turns the dots magenta, shows "PIN incorrecto", vibrates and clears the input. The PIN is the hardcoded `STAFF_PIN = '2026'` constant. Per the project rules there is no real auth: anyone who reads the page source can see it.
- **The PIN is asked on every page load** and is not remembered. Only the name persists.
- **Name screen:** an input labelled "Ingresá tu nombre:". The name is trimmed and capped at 40 characters, the same normalisation the server applies in `take_sos`. Otherwise `incident.handler === username` could fail on a name with spaces or a very long one. It is saved under the `localStorage` key `p18_staff_name`. Every `localStorage` access is wrapped in try/catch so private-mode browsers don't crash.
- **`io()` is only called inside `startBoard()`**, after the PIN is verified. An unauthenticated page never opens a socket. Socket.io's `<script>` tag only defines the `io` function and does not connect by itself.
- A "cambiar" link in the header reopens the name screen and keeps the existing socket.
- **On-page screens instead of native `prompt()`.** `prompt()` dialogs look out of place on mobile, can't show a numeric keypad, and some in-app browsers block them. The flow and the Spanish copy are the same as the spec asked for.

### Board layout
```
<header sticky>   👤 username · "cambiar" · connection dot
<banner>          🚨 N incidentes activos            (only when N > 0, pulsing)
<grid>            1 col (mobile) · 2 (sm) · 3 (lg) · 4 (xl)
  └── card × 7    name · SOS badge · "Tránsito: <STATUS>" · incident action
```
Cards stay in the server's order (they are not re-sorted when an SOS starts), so coordinators always find a stand in the same place.

### Card states
| Condition | Visual |
|---|---|
| `incident.active` | `.sos-alarm`: a custom 0.7 s keyframe that switches the border between magenta and white and the glow between strong and faint. It **overrides** the traffic color. A magenta `SOS` badge is also shown. |
| `status: libre` | cyan border + `shadow-[0_0_15px_#14DDF1]` |
| `status: normal` | yellow border + yellow glow |
| `status: explotado` | magenta border + magenta glow |
| `hasQueue: false` | purple border, no glow. Traffic reads "Sin fila", because a stand without a queue never reports traffic. |

### Incident handling (per card)
| `incident.active` | `incident.handler` | UI |
|---|---|---|
| `true` | `null` | **🏃 VOY YO** button (magenta) → `take_sos { id, handler: username }` |
| `true` | `=== username` | **✅ CERRAR INCIDENTE** button (cyan) → `resolve_sos { id }` |
| `true` | someone else | "En camino: **<handler>**" text only. No actions on the card. |
| `false` | — | nothing |

- Both actions update the card immediately and the server broadcast then confirms the change. If two coordinators press "Voy yo" at the same time, the server processes the events in order. The second `take_sos` overwrites the handler, and both screens converge on the final broadcast. The first coordinator's card then switches to "En camino: <other>".
- Action buttons are disabled while disconnected.
- **Alert on a new SOS:** when a `state` arrives with a stand that has an active incident it didn't have before, the device vibrates `[200,100,200,100,200]`. The first load is skipped, so opening the board doesn't buzz for SOSes that were already active.

### Backend change: `hasQueue` default → `true`
In Stage 1 every stand started with `hasQueue: false`, while `stand.html` treats a missing `queue` param as `true`. Until each stand's phone connected, the dashboard showed every stand as "Sin fila", without its traffic color. The server default is now `true`, the same as the URL default. Only stands opened with `queue=false` switch to `false`, through the Stage 2 sync.

### Verified
Rendered in headless Firefox. Checked: the PIN screen, the wrong-PIN state, the name screen (empty `localStorage`), and the board at 400 px (1 column) and 1280 px (4 columns). The server was seeded with all card states: explotado, normal, libre, SOS waiting (Voy yo), SOS taken by the local user (Cerrar Incidente), SOS taken by someone else (En camino: Luis), and a stand without a queue.

---

## Stage 4 — Infrastructure, review & final docs (2026-10-27) ✅

### Infrastructure
- **`Dockerfile`:** `node:24-alpine`, `NODE_ENV=production`, and `npm ci --omit=dev` in its own cached layer before the source is copied. Runs as the non-root `node` user. `HEALTHCHECK` uses busybox `wget` against `/stand.html`, so no curl install is needed.
- **`.dockerignore`:** excludes `node_modules`, `.git`, `.env*`, docs and Compose files, which keeps the build context small and secrets out of the image.
- **`docker-compose.yml`:**
  - `app`: built from the Dockerfile. `ports: 3000:3000` so LAN phones connect directly; the walkie-talkie replacement must not depend on the venue's internet uplink. `init: true` makes tini PID 1, so SIGTERM reaches node and `docker compose down` takes about 0.4 s instead of the 10 s timeout. `restart: unless-stopped`.
  - `tunnel`: `cloudflare/cloudflared:latest` with `tunnel --no-autoupdate run`. `TUNNEL_TOKEN` comes from `.env` (cloudflared reads this variable natively). `depends_on: app: condition: service_healthy`, so the tunnel never routes to a booting app. The ingress target (`http://app:3000`) is set in the Cloudflare dashboard, because token tunnels are remotely managed.
  - **`${TUNNEL_TOKEN}` instead of `${TUNNEL_TOKEN:?…}`:** the strict form made *every* Compose command fail without a token (`logs`, `ps`, `up app` for LAN-only use). The plain form only warns, and cloudflared fails with a clear message.
- **`.env.example`** was added and `.env` was added to `.gitignore`.

### Codebase review: findings & fixes
- **Socket listener audit:** all 5 client→server events (`request_initial_state`, `update_status`, `trigger_sos`, `take_sos`, `resolve_sos`) have server listeners. The single server→client event (`state`) is handled by both pages. No listener was missing.
- **🐛 Crash on `null` payload (fixed):** handlers destructured with `({ id } = {})`, and that default only applies to `undefined`. `socket.emit('trigger_sos', null)` threw inside the Socket.io event handler and **killed the process**, which matters once the server is reachable through the tunnel. Fix: an `onMutation(socket, event, handler)` wrapper turns any non-object payload into `{}`.
- **🐛 Optimistic UI could get stuck (fixed):** rejected events produced no response, so a client that applied an optimistic change the server refused stayed out of sync until the next broadcast. Handlers now return `true`/`false`. `true` → broadcast to everyone; `false` → `socket.emit('state')` to the sender only, which rolls the client back.
- `update_status` now only broadcasts when a value actually changed. Re-sending the same status no longer causes a broadcast.
- **`GET /`** returned 404 and now redirects to `/staff.html`.

### Verified
- Integration test against the **Docker container**, with two socket clients: initial state (7 stands, `hasQueue: true`), the server surviving `null`/string/number payloads on all 4 mutation events, broadcasts reaching the other client, a rejected event resyncing only the sender, handler trimming, and resolve. **7/7 passing.**
- `app` container reports `healthy`. The tunnel container waits for that, then (without a token) fails with a clear cloudflared error. `GET /` → 302 `/staff.html`.
- Not verified: a live tunnel connection, because no real token was available.

### Documentation
- **`README.md`** is now the full project reference: description, architecture, stack, design tokens, data structure, Socket.io API, stand URL API, staff UI, local and Docker/Cloudflare setup, security notes, and known limitations.
- This log is kept as the stage-by-stage decision history, as the project rules require.

### Open items / suggestions
- Protect the tunnel hostname with **Cloudflare Access**, because the PIN is client-side only.
- Optional JSON-file persistence (`fs`) so a restart doesn't wipe live state.
- PWA manifest + service worker for a real "install" experience.
- Decide whether `take_sos` should be first-wins instead of last-wins.

---

## Stage 5 — Interactive floor plan on the staff board (2026-11-14) ✅

The staff board now shows the venue floor plan (`docs/planosvg.svg`, traced from `docs/Plano-P18---stefy.jpg`) above the cards, with every zone painted in real time.

### What was built
- **Backend:** `STAND_NAMES` became `STAND_CONFIG = [{ name, zone }]`. Each stand now carries a `zone` that matches a `<g id>` in the SVG. This is the only server change; no events changed. **The names and zones are placeholders** until the real stand list is confirmed.
- **`staffMap()` Alpine component** in `staff.html`. The SVG is inlined. The six `zona-*` groups are interactive; Mauri and Baños/Coord stay static. The component takes three "props", passed as functions so Alpine keeps them reactive:
  - `zoneStatuses()` → `{ [zoneId]: 'libre' | 'normal' | 'explotado' | 'sos' }`
  - `selectedZone()` → zoneId or `null`
  - `onZoneClick(zoneId)`
- **Zone status** (`staffApp.zoneStatuses` getter): an active SOS wins. Otherwise the zone shows the worst traffic among its stands that have `hasQueue: true`. A zone with no data is left out and drawn slate gray (`#334155`).
- **Click:** filters the card grid to that zone and scrolls to it. Tapping the same zone again, or "Ver todos", clears the filter. Each card also shows its zone name.

### Visual rules
| Zone status | Fill |
|---|---|
| `libre` | `#14DDF1` cyan |
| `normal` | `#F1D74E` yellow |
| `explotado` | `#EF0787` magenta |
| `sos` | magenta, fill-opacity flashing 1 ↔ 0.25 (0.7 s, same rhythm as `.sos-alarm`) |
| no data | `#334155` |

The fill is at `fill-opacity: 0.8` and goes to 1 on hover or keyboard focus, with `cursor: pointer`. A selected zone gets a white 5px stroke. Labels have a dark `paint-order: stroke` outline, so white text stays readable on cyan and yellow, and they ignore pointer events so taps reach the group. Zones are `role="button"` with `tabindex="0"`, Enter/Space activation, and an `aria-label` that reads the status.

### Technical decisions
1. **Alpine, not React.** The original brief asked for a React component. The project rules require vanilla HTML + Alpine with no build step, so the component follows the same props + callback API in Alpine.
2. **P18 palette instead of green/yellow/red.** The brief suggested Tailwind green/yellow/red. The map uses the same strict cyan/yellow/magenta as the cards, so a color means the same thing everywhere on the board.
3. **Filter instead of a modal.** Tapping a zone reuses the existing cards, including their Voy yo / Cerrar Incidente actions, instead of duplicating them in a bottom sheet.
4. **The zone lives on the server**, next to the stand name, so a stand's name and its place on the map are set in one spot.
5. **Mobile:** the SVG has `min-width: 600px` and scrolls sideways inside its own box. At full phone width the 920-unit plan would shrink its labels to about 6 px. The page itself does not scroll horizontally.

### Verified
Rendered in headless Edge against a live server, with state seeded through `socket.io-client` (run from outside the project): Zaramella normal, Mapping libre, Robótica explotado, LSA with an SOS (flashing), CCH with normal + explotado (shows explotado), and Audio with no queue (gray). At 1280 px every zone had the right color. With the `zona-cch` filter, only Stand 5 and Stand 7 were shown. At the smallest headless width (496 px) the page `scrollWidth` was 481 px, so there is no page-level overflow.

### Follow-up: Zaramella split into two zones (2026-11-14)
VJ Pentágono and Dibunautas share the Zaramella room but are separate booths. The single `zona-zaramella` area is now two interactive zones, each half the height of the room: `zona-vjpentagono` (y 35–200) and `zona-dibunautas` (y 200–365). Each zone has its own status, color and filter. The `zoneStatuses` logic is generic, so it needed no change. Only `ZONE_LABELS`, the SVG and the server's `STAND_CONFIG` were updated. Placeholder assignments: Stand 1 → VJ Pentágono, Stand 7 → Dibunautas (it moved out of CCH, so every zone has at least one stand).

---

## Stage 6 — Event-day hardening: real stands, offline assets, state backup, SOS beep (2026-11-14) ✅

The app will run with plain `npm start` on one PC, reached by phones over the venue WiFi router. This stage removes the remaining ways that setup could fail on the day.

### 1. Real stand list
`STAND_CONFIG` is now `{ id, name, zone }` with the 10 real stands. IDs are explicit and readable (`robotica`, `sharea`…) instead of `stand-N`, so stand URLs are `/stand.html?id=robotica`, and reordering the config no longer changes which stand an id points to. The venue zones map onto the SVG: Zaramella → `zona-vjpentagono` / `zona-dibunautas`, Mapping → `zona-mapping` (Videojuego + Mapping), Hall → `zona-robotica`, Patio → `zona-lsa`, CCH → `zona-cch` (Sharea + Empleabilidad + VR Algoritmo), Audio → `zona-audio`.

### 2. No internet dependency
The pages loaded Tailwind and Alpine from CDNs and Poppins from Google Fonts. On a router without internet, phones would get an unstyled page with no working buttons. All of them now live in `public/vendor/`:
- `tailwind-3.4.17.js` (the same play-CDN script, ~400 KB) and `alpine-3.14.9.min.js`. These are the same versions as before, downloaded once.
- `fonts/poppins-{400,600,800}.woff2` (latin subset, ~8 KB each, covering Spanish accents, ñ, ¿ and ¡) plus a small `poppins.css`.
No npm package or build step was added. Both pages now make no external requests.

### 3. State backup to `state.json`
- `broadcastState()` (which runs after every accepted change) also runs `fs.writeFileSync(STATE_FILE, …)`. At 10 stands that's about 2 KB per write, and a few per second at most.
- On startup, `loadState()` restores only `status`, `hasQueue` and active incidents, validating each one. `id`, `name` and `zone` always come from the config, so config edits apply on restart. Unknown ids are skipped.
- **Failure modes:** a missing file means a fresh start, silently. A corrupt file means a fresh start with a warning. A write error is logged once and never crashes the server, because the live app matters more than the backup.
- `STATE_FILE` env var to override the path. Added to `.gitignore` and `.dockerignore`. The Dockerfile now runs `chown node:node /app`, so the non-root user can write it.
- **Reset = delete `state.json`.**

### 4. SOS beep for iPhones
iOS Safari has no `navigator.vibrate`, so iPhone staff got no SOS alert at all. A new SOS now also plays three short 880 Hz square-wave beeps through the Web Audio API, alongside the existing vibration. Browsers only allow audio after a user gesture, so a document-level `click`/`touchend` listener creates and resumes the `AudioContext`. The PIN keypad is the first such tap, so every staff phone is unlocked before the board even appears. This adds no audio files.

### Not done: screen Wake Lock
`navigator.wakeLock` only exists in secure contexts (HTTPS or localhost). Phones on `http://192.168.x.x` never get it, so the code would do nothing in this deployment. Instead: set each stand phone's screen timeout to the maximum (added to the README's event-day checklist).

### Verified
- `/vendor/*` files are served with 200, and `grep` finds no `https://` resources left in the pages.
- State was seeded over Socket.io: traffic on 4 stands, Audio without a queue, an SOS on Dibunautas, and an SOS on Sharea taken by "Luis". `state.json` matched. After a **server restart** the log printed `Restored state from …state.json`, and the staff board (headless Edge, 1280 px) showed everything restored, including "En camino: Luis", with all 10 stands colored correctly on the map.
- `/stand.html?id=empleabilidad` rendered with the real name, the local Poppins font and Tailwind.
- The test `state.json` was deleted afterwards.
- **Not verified:** the beep. Headless browsers can't play sound and have no real user tap, so it needs a quick check on a real phone.

---

## Stage 7 — Event-critical hardening: incident safety, stand presence, repeating alarm (2026-12-05) ✅

Driven by a project review. Docker-related items were skipped on purpose: the event runs natively with `npm start`.

### 1. Incident safety
- **`take_sos` is now first-wins.** It's rejected when the incident already has a handler, so a stale screen can't silently take over an SOS someone is already running to. The rejected client gets the usual sender-only `state` resync, which rolls back its optimistic update.
- **New `release_sos { id }`:** un-assigns the handler; the incident stays active and keeps `since`, so the repeating alarm starts again for everyone.
- **Escape hatches on staff cards** (both behind `confirm()`): **↩ Liberar** on any taken SOS (including your own: "I can't go"), and **✖ Cerrar** on an SOS taken by someone else. This covers a dead handler phone, a handler who left, or one who changed their name (`handler !== username`). `resolve_sos` was already accepted from any client; only the UI was restrictive.

### 2. Stand presence + faster disconnect detection
- `stand.html` connects with `io({ query: { stand: id } })`. The server counts sockets per stand id (a stand can have several devices) and sets `online` when the count goes 0↔1, emitting `state` without writing to disk. `online` is never restored from `state.json`.
- `updatedAt` = ms timestamp of the last traffic **status** change (not `hasQueue` syncs). Persisted.
- Staff card: dashed gray border + "📵 Sin conexión" when offline, and "hace N min" / "último dato, hace N min" / "sin reportes" next to the traffic. Map: a 📵 icon on any zone with an offline stand, and offline stands' traffic no longer colors the zone (it's stale). An SOS still wins.
- `new Server(server, { pingInterval: 10000, pingTimeout: 5000 })`: a phone that drops off the WiFi is detected in ~15 s instead of ~45 s.

### 3. SOS timer + repeating alarm
- `incident.since` (server ms timestamp) set on `trigger_sos`, persisted and restored (falls back to "now" for old backups without it).
- `state` now carries a second argument, `serverNow`. The staff page keeps `clockOffset = serverNow - Date.now()`, so "⏱ SOS hace m:ss" is correct even if a phone's clock is off. `stand.html` ignores the extra argument (backwards compatible).
- One 1 s `setInterval` on the staff board drives the timers, the sound banner and the alarm: while any SOS is unassigned, vibrate + beep every 10 s (`SOS_REPEAT_MS`). A new SOS alerts immediately and resets that 10 s window, so it never double-beeps.

### 4. UX & persistence polish
- **PIN remembered:** the accepted PIN is stored in `localStorage` (`p18_staff_pin`) and compared with `STAFF_PIN` in `init()`, so reloads skip the keypad and changing `STAFF_PIN` invalidates old sessions.
- Side effect: skipping the keypad also skips the tap that unlocks Web Audio. A yellow "🔇 Tocá acá para activar el sonido" banner now shows whenever the `AudioContext` isn't running (also after iOS suspends it).
- **Atomic `state.json` writes:** write `state.json.tmp`, then `fs.renameSync` over the real file. A crash mid-write keeps the previous complete file.

### Verified
- Socket integration test (14/14) against a live server with a scratch `STATE_FILE`: `serverNow` present, presence online/offline including the 2-device case, `updatedAt` and `since` set, second `take_sos` rejected and the sender resynced, `release_sos` then retake, malformed `release_sos` payloads ignored, non-handler `resolve_sos`, `state.json` written with no `.tmp` left behind.
- Restart with a seeded `state.json`: open SOS and `since`/`updatedAt` restored, `online` ignored from the file.
- Headless Edge (412 px, saved PIN + name in `localStorage`): the board loads without the keypad and with no console errors, and shows the sound banner, the SOS timers, "En camino: Luis" with Liberar/Cerrar, Voy yo, "📵 Sin conexión" cards, "hace 5 min", and 6 📵 zone icons (every zone except the one whose only stand was connected).
- **Not verified:** the repeating beep and vibration on real phones (headless can't play audio), and the 15 s disconnect timing on real WiFi.

## Stage 8 — Split the CCH zone on the staff map (2026-12-05) ✅

- `zona-cch` was one block for 3 stands, so it showed only the worst status among them and filtered all 3 at once. It is now 3 zones, each with its own `<g>` in `public/staff.html` and its own status fill, click/keyboard filter, and 📵 icon in its top-right corner:
  - `zona-sharea`: top-left rectangle (590,35 → 805,155), with a small "(CCH)" sub-label.
  - `zona-empleabilidad`: bottom-left rectangle (590,155 → 805,280), above the Audio cutout.
  - `zona-vralgoritmo`: right strip (x 805–885) that keeps the angled top-right corner and wraps into the lower-right section next to Audio (755–885 × 280–320). Its label is rotated vertically.
- `STAND_CONFIG` in `server.js`, `ZONE_LABELS`, and the README zone table now use the new ids. `state.json` backups are unaffected: `zone` always comes from `STAND_CONFIG`.

## Stage 9 — Right side of the staff map, Audio removed, QR codes (2026-12-12) ✅

- `zona-vralgoritmo` is now only the angled top-right corner (805–885 × 35–110).
- `zona-empleabilidad` is one stepped polygon: the right strip below that cut plus the old Audio block.
- The space under Sharea is empty, and a static "Regalos" label sits bottom-right.
- The `audio` stand is gone from `STAND_CONFIG`, `ZONE_LABELS`, the map and the README (9 stands now).
- `docs/qr/` holds PNG QR codes for `http://192.168.0.161:3000`: `staff.png` plus one `stand-<id>.png` per stand. They are static, so regenerate them if the PC's IP changes.

## Stage 10 — Empleabilidad split into 5 levels (2026-12-12) ✅

- The `empleabilidad` stand is now `empleabilidad-lv1` to `empleabilidad-lv5` (13 stands in total), each with its own zone `zona-emp-lv1` to `zona-emp-lv5`.
- Lv 1 is the bottom block (where Audio was). Lv 2 to Lv 5 are four equal boxes down the right column, below VR Algoritmo. "Regalos" sits under that column.
- QR codes in `docs/qr/` updated to match.

## Stage 11 — Level switcher for Empleabilidad (2026-12-12) ✅

- `stand.html`: on `empleabilidad-lv1..5` the header title is a dropdown that switches level without reloading and updates `?id=` with `history.replaceState`. Other stands keep a static title.
- Options show 🚨 for levels with an active SOS, and the dropdown border turns magenta when a level that is not on screen has one.
- `server.js`: presence accepts `query.stands` (comma-separated) as well as `query.stand`, so one phone marks all 5 levels online.
