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
Stands are created from the `STAND_NAMES` array in `server.js`. IDs come from position (`stand-1` … `stand-7`). Initial state: `libre`, no queue, no incident.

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
4. **Silent validation.** Unknown stand IDs, invalid statuses, empty handler names and impossible transitions (taking or resolving an inactive SOS, or triggering one that is already active) are dropped without a broadcast. This blocks malformed or duplicate taps from creating state churn.
5. **Re-triggering an active SOS is a no-op.** If a second person presses SOS, the handler who already took the incident is kept.
6. **No persistence yet.** State lives only in RAM and resets on restart. Optional `fs` JSON backup is deferred to a later stage.
7. **Express 5.** This is the current major version. Static serving behaves the same as in v4.

### Verified
A smoke test with `socket.io-client` (run outside the project, not added as a dependency) checked every event, in order: initial state → status + queue update → invalid status ignored → SOS trigger → take (`" Ana "` saved as `"Ana"`) → resolve.

### Next
- Waiting for instructions (frontend views: stand view / staff dashboard).
