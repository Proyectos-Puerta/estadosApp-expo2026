# Puerta 18 — Muestra 26: Real-Time Stand Manager

A lightweight, real-time internal tool that replaces walkie-talkies at **Muestra 26** (Puerta 18). Every exhibition stand reports its traffic level and can call for help (SOS) with one tap. Coordinators see all stands live on a control board and dispatch themselves to incidents.

It is an internal staff tool, not public-facing. It runs on a small PC on the venue WiFi and can optionally be exposed to the internet through a Cloudflare Tunnel, without opening any router ports.

```
 Stand phones                     Small PC (Docker)                  Coordinators
┌──────────────┐  Socket.io   ┌──────────────────────────┐  Socket.io  ┌──────────────┐
│ stand.html   │◄────────────►│ app  (Node + Express +   │◄───────────►│ staff.html   │
│ ?id=robotica │   LAN WiFi   │       Socket.io, RAM)    │             │ PIN + name   │
└──────────────┘              │          ▲               │             └──────────────┘
                              │          │ http://app:3000              ▲
                              │ tunnel (cloudflared) ────┼──► Cloudflare ┘ (off-site / 4G)
                              └──────────────────────────┘
```

---

## 🇦🇷 Guía de uso (español)

Guía rápida para el equipo que opera la app el día de la Muestra. El resto de este README (en inglés) es la referencia técnica.

### Arrancar el servidor
En la PC que va a quedar conectada al WiFi del evento:

```bash
npm install      # solo la primera vez
npm start        # arranca en el puerto 3000
```

- Para ver la IP de la PC: `ipconfig` → "Dirección IPv4" (por ejemplo `192.168.0.18`). Todos los links de abajo usan `http://<IP>:3000`.
- Para frenarlo: `Ctrl + C` en la terminal.
- **No hace falta internet.** Alcanza con que la PC y los celulares estén en el mismo WiFi.

### Rutas

| Ruta | Para quién | Qué hace |
|---|---|---|
| `/` | Staff | Redirige a `/staff.html`. |
| `/staff.html` | Coordinadores | Torre de control: mapa del lugar + estado de todos los stands + SOS. |
| `/stand.html?id=<id>` | Celular de cada stand | Botones de tránsito (Libre / Normal / Explotado) + botón SOS. |
| `/stand.html?id=<id>&queue=false` | Stands sin fila | Solo el botón SOS, ocupando toda la pantalla. |

**Parámetros de `/stand.html`:**
- `id` (obligatorio): el stand que controla ese celular (ver tabla de abajo). Si falta o no existe, aparece "Stand no encontrado".
- `queue` (opcional): solo el valor exacto `false` oculta los botones de tránsito. Si no se pone, se muestran. En la torre de control ese stand aparece como "Sin fila".

### Links de cada stand

| Stand | `id` | Link | Zona del mapa |
|---|---|---|---|
| VJ Pentágono | `vjpentagono` | `http://<IP>:3000/stand.html?id=vjpentagono` | Zaramella (arriba) |
| Dibunautas | `dibunautas` | `http://<IP>:3000/stand.html?id=dibunautas` | Zaramella (abajo) |
| Videojuego | `videojuego` | `http://<IP>:3000/stand.html?id=videojuego` | Mapping |
| Mapping | `mapping` | `http://<IP>:3000/stand.html?id=mapping` | Mapping |
| Robótica | `robotica` | `http://<IP>:3000/stand.html?id=robotica` | Hall |
| Animación en LSA | `lsa` | `http://<IP>:3000/stand.html?id=lsa` | Patio |
| Sharea | `sharea` | `http://<IP>:3000/stand.html?id=sharea` | CCH |
| Empleabilidad · Lv 1 | `empleabilidad-lv1` | `http://<IP>:3000/stand.html?id=empleabilidad-lv1` | CCH |
| Empleabilidad · Lv 2 | `empleabilidad-lv2` | `http://<IP>:3000/stand.html?id=empleabilidad-lv2` | CCH |
| Empleabilidad · Lv 3 | `empleabilidad-lv3` | `http://<IP>:3000/stand.html?id=empleabilidad-lv3` | CCH |
| Empleabilidad · Lv 4 | `empleabilidad-lv4` | `http://<IP>:3000/stand.html?id=empleabilidad-lv4` | CCH |
| Empleabilidad · Lv 5 | `empleabilidad-lv5` | `http://<IP>:3000/stand.html?id=empleabilidad-lv5` | CCH |
| VR Algoritmo | `vralgoritmo` | `http://<IP>:3000/stand.html?id=vralgoritmo` | CCH |

Para agregar, renombrar o mover stands: editar `STAND_CONFIG` en `server.js` y reiniciar el servidor.

**Empleabilidad:** cualquier link `empleabilidad-lv*` permite que ese celular cambie entre Lv 1–5 desde el encabezado, sin recargar. Mientras esté conectado, los 5 niveles figuran en línea. El borde del selector se pone magenta si otro nivel tiene un SOS activo.

**Códigos QR** (en `docs/qr/`): `staff.png` abre la torre de control y `stand-<id>.png` abre cada stand. Apuntan a `http://192.168.0.161:3000`; si cambia la IP de la PC hay que generarlos de nuevo.

### Cómo se usa: celular del stand
1. Abrir el link del stand y tocar "Agregar a pantalla de inicio", así queda como una app.
2. Configurar el **tiempo de apagado de pantalla al máximo** (el navegador no puede mantenerla prendida por sí solo sin HTTPS).
3. Tocar el estado del tránsito cuando cambie:
   - **Libre** (cyan): sin gente esperando.
   - **Normal** (amarillo): tránsito moderado.
   - **Explotado** (magenta): lleno o con demora.
4. **⚠️ SOS / AUXILIO** para pedir ayuda. El botón muestra en qué va el pedido:
   - "SOS enviado · esperando": todavía nadie lo tomó.
   - "🏃 *Nombre* va en camino": alguien del staff ya va.
   - El SOS solo lo puede cerrar el staff.

El punto de arriba a la derecha indica la conexión: cyan = "En línea", magenta titilando = "Sin conexión". Sin conexión los botones se desactivan, y al volver el WiFi se resincroniza solo.

### Cómo se usa: torre de control (staff)
1. Entrar a `http://<IP>:3000` e ingresar el **PIN: `2026`**. Se pide una sola vez por celular: queda guardado y al recargar entra directo. Para cambiarlo, editar `STAFF_PIN` en `public/staff.html` (al cambiarlo, todos los celulares lo vuelven a pedir).
2. La primera vez pide el nombre. Queda guardado en el celular y se puede cambiar con "cambiar" en el encabezado.
3. **Mapa:** cada zona se pinta según su estado:
   - Cyan = libre · Amarillo = normal · Magenta = explotado
   - **Magenta titilando = SOS activo**
   - Gris = sin datos (por ejemplo, stands sin fila o con el celular desconectado)
   - **📵 en la zona** = al menos un stand de esa zona tiene el celular desconectado (pantalla bloqueada, sin batería o fuera del WiFi).
   - Si una zona tiene varios stands, muestra el peor estado. Un SOS siempre tiene prioridad. El tránsito de un stand desconectado no se tiene en cuenta porque puede estar desactualizado.
4. **Tocar una zona** filtra las tarjetas y muestra solo los stands de esa zona. Se quita tocándola de nuevo o con "Ver todos". En celulares el mapa se desliza hacia los costados.
5. **Tarjetas:** cada stand muestra su tránsito con el color del borde y hace cuánto lo actualizó ("hace 5 min"). Si el celular del stand está desconectado, la tarjeta tiene borde punteado y dice **📵 Sin conexión**: lo que muestra es el último dato conocido. Con un SOS, la tarjeta muestra **⏱ SOS hace m:ss** y:
   - **🏃 VOY YO**: tomás el incidente y el stand ve tu nombre. Gana el primero que toca: si otra persona ya lo tomó, tu pantalla se corrige sola.
   - **✅ CERRAR INCIDENTE**: aparece solo para quien lo tomó, una vez resuelto.
   - "En camino: *Nombre*": otra persona ya lo tomó.
   - **↩ Liberar** (con confirmación): saca a quien lo tomó y el SOS vuelve a "sin asignar", para que otra persona lo tome. Sirve si no podés ir, o si a quien lo tomó se le murió el celular.
   - **✖ Cerrar** (con confirmación): cerrar un SOS que tomó otra persona. Usarlo solo si ya está resuelto y esa persona no lo puede cerrar.
6. **Alertas:** cuando entra un SOS nuevo, el celular vibra (Android) y suena un triple bip (todos, incluido iPhone). **Mientras haya algún SOS sin asignar, la alarma se repite cada 10 segundos.** El navegador solo permite sonido después de tocar la pantalla: si aparece el cartel amarillo "🔇 Tocá acá para activar el sonido", tocarlo. No suena con la pantalla bloqueada, y en iPhone el modo silencio lo apaga.

### Guardado del estado (`state.json`)
- Cada cambio se guarda en `state.json` (la escritura es atómica: si la PC se apaga en medio, queda la versión anterior entera). Si la PC se reinicia o el servidor se cae, al volver a correr `npm start` todo vuelve como estaba, SOS abiertos incluidos.
- **Para arrancar el evento de cero: borrar `state.json` antes de `npm start`.**

### Checklist del día del evento
1. PC enchufada y con la suspensión desactivada.
2. Conectarse al WiFi del evento y anotar la IP con `ipconfig`. Si se puede, reservar esa IP en el router para que los links no cambien.
3. En Windows, poner la red WiFi como **Privada** y aceptar el permiso del firewall para Node.js la primera vez. Sin esto, los celulares no se conectan.
4. Borrar `state.json` si quedó con datos de prueba y correr `npm start`.
5. Abrir cada link en el celular de su stand y configurar la pantalla para que no se apague.
6. Staff: entrar con el PIN en cada celular y tocar la pantalla una vez para habilitar el sonido (no debe quedar el cartel amarillo 🔇).
7. En la torre de control, confirmar que **ningún stand dice 📵 Sin conexión**.
8. Prueba final: mandar un SOS desde un stand y confirmar que llega a todos los celulares del staff.

---

## Features

- **Stand view** (`/stand.html`): huge one-hand buttons for traffic (**Libre / Normal / Explotado**) and an always-visible **⚠️ SOS / AUXILIO** button. The SOS button shows live feedback: "SOS enviado · esperando", then "🏃 Ana va en camino".
- **Staff control tower** (`/staff.html`): a PIN-gated live grid of every stand. Card colors follow traffic status, and a card flashes magenta during an SOS. Coordinators claim an incident with **Voy yo** and close it with **Cerrar Incidente**.
- **Zero latency:** state lives in RAM and every change is pushed to every client instantly over WebSockets.
- **Stand presence:** staff see which stand phones are disconnected (📵) within ~15 s, and how long ago each stand last updated its traffic.
- **Incident safety:** first "Voy yo" wins, elapsed SOS timer, a repeating alarm every 10 s while any SOS is unassigned, and "Liberar / Cerrar" escape hatches for stuck incidents.
- **Resilient clients:** automatic reconnect with a full resync, a visible connection indicator, and buttons disabled while offline.
- **SOS alerts on staff phones:** vibration on Android (`navigator.vibrate`) plus a triple beep on every phone, iPhones included.
- **Works without internet:** Tailwind, Alpine and the Poppins font are served from `public/vendor/`, so only the local WiFi is needed.
- **Survives restarts:** every change is saved to `state.json` and restored on startup.

## Tech Stack

| Layer | Choice | Notes |
|---|---|---|
| Runtime | Node.js 24 (Alpine in Docker) | |
| Server | Express 5 + Socket.io 4 | The only two npm dependencies. |
| Frontend | Vanilla HTML + Alpine.js 3.14.9 + Tailwind CSS 3.4.17 (play CDN script) | No build step. Edit the HTML and reload. Both files are self-hosted in `public/vendor/`. |
| Font | Poppins 400/600/800, latin subset | Self-hosted in `public/vendor/fonts/`. |
| Storage | In-memory JS array, mirrored to `state.json` | No database. RAM is the source of truth; the file is a backup restored on startup. |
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
│   ├── staff.html         # Staff control tower + floor plan map
│   └── vendor/            # Self-hosted Tailwind, Alpine and Poppins (no internet needed)
├── state.json             # Created at runtime: state backup (gitignored)
├── Dockerfile             # node:24-alpine production image
├── docker-compose.yml     # app + cloudflared tunnel
├── .env.example           # TUNNEL_TOKEN template
├── IMPLEMENTATION_LOG.md  # Stage-by-stage technical decision log
└── package.json
```

---

## Data Structure

The server holds one array of 13 stands in RAM:

```js
{
  id: 'robotica',         // string: stable key used in URLs and events
  name: 'Robótica',       // string: display name
  zone: 'zona-vjpentagono', // string: floor-plan zone (SVG <g id>) shown on the staff map
  status: 'libre',        // 'libre' | 'normal' | 'explotado'
  hasQueue: true,         // boolean: false = stand only has SOS (no traffic)
  updatedAt: null,        // number | null: ms timestamp of the last traffic status change
  online: false,          // boolean: at least one stand device connected (live only, never restored)
  incident: {
    active: false,        // boolean: SOS in progress?
    handler: null,        // string | null: staff member handling it
    since: null           // number | null: ms timestamp when the SOS was triggered
  }
}
```

- **Traffic** and **incident** are independent. A stand can be `explotado` and have an SOS at the same time.
- Initial state: `libre`, `hasQueue: true`, no incident (or whatever `state.json` holds, see below).
- Stands are defined in the `STAND_CONFIG` array (`{ id, name, zone }`) in `server.js`:

| `id` | Name | Map zone |
|---|---|---|
| `vjpentagono` | VJ Pentágono | `zona-vjpentagono` (Zaramella) |
| `dibunautas` | Dibunautas | `zona-dibunautas` (Zaramella) |
| `videojuego` | Videojuego | `zona-mapping` |
| `mapping` | Mapping | `zona-mapping` |
| `robotica` | Robótica | `zona-robotica` (Hall) |
| `lsa` | Animación en LSA | `zona-lsa` (Patio) |
| `sharea` | Sharea | `zona-sharea` (CCH) |
| `empleabilidad-lv1` | Empleabilidad · Lv 1 | `zona-emp-lv1` (CCH) |
| `empleabilidad-lv2` | Empleabilidad · Lv 2 | `zona-emp-lv2` (CCH) |
| `empleabilidad-lv3` | Empleabilidad · Lv 3 | `zona-emp-lv3` (CCH) |
| `empleabilidad-lv4` | Empleabilidad · Lv 4 | `zona-emp-lv4` (CCH) |
| `empleabilidad-lv5` | Empleabilidad · Lv 5 | `zona-emp-lv5` (CCH) |
| `vralgoritmo` | VR Algoritmo | `zona-vralgoritmo` (CCH) |

- Several stands can share a zone. Valid zones are the `<g id>`s in the staff map: `zona-vjpentagono`, `zona-dibunautas`, `zona-mapping`, `zona-robotica`, `zona-lsa`, `zona-sharea`, `zona-emp-lv1`, `zona-emp-lv2`, `zona-emp-lv3`, `zona-emp-lv4`, `zona-emp-lv5`, `zona-vralgoritmo`.

### State backup (`state.json`)
- Every accepted change is written to `state.json` next to `server.js` (override with `STATE_FILE=/path/file.json`). On startup the server restores `status`, `hasQueue`, `updatedAt` and open incidents (with their `since`) from it. `online` always starts as `false` and comes from live connections. Writes are atomic (`state.json.tmp` then rename), so a crash mid-write never leaves a truncated file.
- `id`, `name` and `zone` always come from `STAND_CONFIG`, so you can edit the config and restart without losing state. Stands removed from the config are ignored.
- **To start the event clean, delete `state.json`** before `npm start`. A corrupt file is ignored with a warning, and a failed write only logs a warning; the live app keeps running.

---

## Event-day checklist (local `npm` + venue WiFi)

1. **PC:** plugged in, with sleep turned off.
2. **IP:** run `ipconfig` after joining the venue WiFi and use that IPv4 address in every link. A DHCP reservation in the router keeps it fixed, so links never break.
3. **Firewall:** set the WiFi network profile to **Private** on Windows and allow Node.js when Windows asks on the first `npm start`. If you skip this, phones can't connect.
4. **Clean start:** delete `state.json` if it holds old or test data, then run `npm start`.
5. **Stand phones:** open their URL, "Add to Home Screen", and set the screen timeout to the maximum.
6. **Staff phones:** enter the PIN (once per phone, it's remembered). Tap the screen if the yellow "🔇 activar el sonido" banner shows, so the SOS beep is unlocked.
7. **Presence:** check that no stand card shows "📵 Sin conexión".
8. **Test:** trigger an SOS from one stand and check that every staff phone gets it.

---

## Socket.io API

| Direction | Event | Payload | Effect |
|---|---|---|---|
| client → server | `request_initial_state` | — | Replies `state` to the requesting socket only. |
| client → server | `update_status` | `{ id, status?, hasQueue? }` | Sets traffic `status` and/or `hasQueue`. |
| client → server | `trigger_sos` | `{ id }` | Opens an incident (`active: true, handler: null, since: now`). No-op if one is already active. |
| client → server | `take_sos` | `{ id, handler }` | Assigns the handler (trimmed, max 40 chars). Requires an active incident **with no handler** (first wins). |
| client → server | `release_sos` | `{ id }` | Un-assigns the handler; the incident stays active and keeps `since`. Requires a handler. |
| client → server | `resolve_sos` | `{ id }` | Closes the incident (`active: false, handler: null, since: null`). Any client may send it. |
| server → client | `state` | `Stand[]`, `serverNow` | The full stands array, plus the server clock (ms) so clients can show timers that don't depend on the phone's clock. |

**Rules:**
- **Accepted change** → `state` is broadcast to **all** clients. The array is small, about 1 KB.
- **Rejected or no-op event** (unknown id, invalid status, empty handler, inactive incident, malformed payload) → `state` is sent **only to the sender**, which rolls back that client's optimistic UI update. Nobody else gets traffic.
- Payloads that are not objects (`null`, strings, numbers) are treated as empty and rejected. They cannot crash the server.
- Clients emit `request_initial_state` on every `connect`, so reconnecting always resyncs.
- `take_sos` on an incident that already has a handler is **rejected** (first write wins). Use `release_sos` first to reassign.
- **Presence:** stand pages connect with `io({ query: { stand: id } })`. The server counts sockets per stand and broadcasts `state` when a stand goes online or offline (not saved to disk). Socket.io runs with `pingInterval: 10000, pingTimeout: 5000`, so a dead connection is detected in about 15 s.

---

## Stand URL API (`/stand.html`)

| Param | Values | Default | Effect |
|---|---|---|---|
| `id` | a stand id from the table above, e.g. `robotica` | — (required) | Which stand this device controls. Missing or unknown → "Stand no encontrado" screen. |
| `queue` | `true` \| `false` | `true` | `false` hides the 3 traffic buttons and the SOS button fills the screen. Any value other than the exact string `false` counts as `true`. |

```
/stand.html?id=robotica               → traffic buttons + SOS
/stand.html?id=lsa&queue=false        → SOS only
```

The `queue` param is the **source of truth** for the stand's `hasQueue`. When the stand page connects, it pushes `hasQueue` to the server if the value differs, so the staff board shows "Sin fila" for that stand. The sync runs once per connection, so two devices opened with conflicting URLs can't overwrite each other in a loop.

**Tip:** open each stand's URL on its phone once and use "Add to Home Screen", so the stand device is one tap away all day.

## Staff UI (`/staff.html`)

`/` redirects here.

1. **PIN:** on-screen keypad. The PIN is the `STAFF_PIN` constant in `staff.html` (default **`2026`**). Once accepted it's saved in `localStorage` (`p18_staff_pin`), so reloads skip the keypad. Changing `STAFF_PIN` invalidates every saved session.
2. **Name:** "Ingresá tu nombre:", asked only the first time. It is saved in `localStorage` (`p18_staff_name`) and can be changed later from the "cambiar" link in the header.
3. **Board:** the socket connects **only after** the PIN is accepted.

| Card condition | Visual | Action |
|---|---|---|
| Libre / Normal / Explotado | Cyan / yellow / magenta border + glow, "hace N min" | — |
| No queue (`hasQueue: false`) | Purple border, "Sin fila" | — |
| Stand device offline | Dashed gray border, "📵 Sin conexión", "último dato" | — |
| SOS, no handler | Intense magenta/white flashing, "⏱ SOS hace m:ss" | **🏃 Voy yo** → `take_sos` with your name |
| SOS, handled by **you** | Flashing + timer | **✅ Cerrar Incidente** → `resolve_sos`; **↩ Liberar** (confirm) → `release_sos` |
| SOS, handled by someone else | Flashing + timer, "En camino: *Nombre*" | **↩ Liberar** (confirm) → `release_sos`; **✖ Cerrar** (confirm) → `resolve_sos` |

A banner shows the number of active incidents. When a new SOS comes in, staff phones vibrate (Android) and play a triple beep (all phones), and the alarm **repeats every 10 s while any SOS is unassigned**. Browsers only allow sound after a tap: the PIN keypad unlocks it, and when the PIN was skipped (saved session) or the browser suspended audio, a yellow "🔇 Tocá acá para activar el sonido" banner asks for a tap. The beep does not play while the phone is locked or the page is in the background, and an iPhone's silent switch mutes it.

**Floor plan map** (above the cards): every zone is painted with its status: cyan (libre), yellow (normal), magenta (explotado), flashing magenta (active SOS), or slate gray (no stands, or no online stand in the zone reports traffic). A 📵 icon marks zones where at least one stand device is offline; offline stands' traffic is ignored because it may be stale. When several stands share a zone, an SOS wins over traffic, and otherwise the worst traffic among stands with `hasQueue: true` is shown. Tap a zone to filter the cards to that zone; tap it again or press "Ver todos" to clear the filter. On narrow phones the map scrolls sideways inside its box.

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
- Stands: `http://<pc-ip>:3000/stand.html?id=robotica`, and so on (ids in the table above)

The router does **not** need internet access. See the event-day checklist below.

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
docker compose restart app      # state survives (state.json inside the container; lost on rebuild)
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

- **Not installable as a PWA yet:** there is no `manifest.json` or service worker. "Add to Home Screen" still works as a bookmark.
- **iOS has no vibration:** Safari does not implement `navigator.vibrate`. Staff iPhones rely on the beep.
- **Stand screens can lock:** the Wake Lock API only works on HTTPS or localhost, so it can't keep screens on over `http://<pc-ip>`. Set each stand phone's screen timeout to the maximum instead.
- **Same staff name on two phones:** the handler is matched by name, so two people both called "Ana" would both see "Cerrar Incidente". Ask staff to use distinct names (e.g. "Ana P.").
- **Stand phones with a cached old page** don't send their stand id and show as "📵 Sin conexión". Reload the stand page once after updating.
- Tailwind's play CDN logs a console warning recommending a build step for production. This is expected: it is the accepted trade-off for having no build step.

---

## Development History

See [`IMPLEMENTATION_LOG.md`](./IMPLEMENTATION_LOG.md) for the stage-by-stage log of technical decisions.
