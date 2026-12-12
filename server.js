const fs = require('fs');
const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 3000;

const app = express();
const server = http.createServer(app);
// Faster dead-connection detection than the defaults (25s + 20s): a phone that
// drops off the WiFi is flagged as offline in ~15s instead of ~45s.
const io = new Server(server, { pingInterval: 10000, pingTimeout: 5000 });

app.get('/', (req, res) => res.redirect('/staff.html'));
app.use(express.static(path.join(__dirname, 'public')));

// ---------------------------------------------------------------------------
// In-memory state (RAM = source of truth, mirrored to state.json on every change)
// ---------------------------------------------------------------------------
const VALID_STATUSES = ['libre', 'normal', 'explotado'];

// `id` is used in the stand URL: /stand.html?id=<id>
// `zone` is the <g id> of the area on the staff floor plan (public/staff.html).
// Several stands can share a zone; the map shows the worst status among them.
// Adding a NEW zone also needs an entry in ZONE_LABELS and a <g> in the SVG (staff.html).
const STAND_CONFIG = [
  { id: 'vjpentagono',   name: 'VJ Pentágono',               zone: 'zona-vjpentagono' }, // Zaramella
  { id: 'dibunautas',    name: 'Dibunautas',                 zone: 'zona-dibunautas' },  // Zaramella
  { id: 'videojuego',    name: 'Videojuego',                 zone: 'zona-mapping' },
  { id: 'mapping',       name: 'Mapping',                    zone: 'zona-mapping' },
  { id: 'robotica',      name: 'Robótica',                   zone: 'zona-robotica' },    // Hall
  { id: 'lsa',           name: 'Animación en LSA',           zone: 'zona-lsa' },         // Patio
  { id: 'sharea',        name: 'Sharea',                     zone: 'zona-sharea' },
  { id: 'empleabilidad-lv1', name: 'Empleabilidad · Lv 1', zone: 'zona-emp-lv1' },
  { id: 'empleabilidad-lv2', name: 'Empleabilidad · Lv 2', zone: 'zona-emp-lv2' },
  { id: 'empleabilidad-lv3', name: 'Empleabilidad · Lv 3', zone: 'zona-emp-lv3' },
  { id: 'empleabilidad-lv4', name: 'Empleabilidad · Lv 4', zone: 'zona-emp-lv4' },
  { id: 'empleabilidad-lv5', name: 'Empleabilidad · Lv 5', zone: 'zona-emp-lv5' },
  { id: 'vralgoritmo',   name: 'VR Algoritmo',               zone: 'zona-vralgoritmo' },
];

const stands = STAND_CONFIG.map(({ id, name, zone }) => ({
  id,
  name,
  zone,
  status: 'libre',
  hasQueue: true, // matches stand.html default (queue param missing = true)
  updatedAt: null, // ms timestamp of the last traffic status change
  online: false,   // true while at least one stand device is connected (never persisted)
  incident: { active: false, handler: null, since: null }, // since = ms timestamp of the SOS
}));

const findStand = (id) => stands.find((s) => s.id === id);

// ---- Backup to disk -------------------------------------------------------
// So a crash or a PC restart doesn't wipe live statuses and open SOS calls.
// Only the live fields are restored; id/name/zone always come from STAND_CONFIG,
// so editing the config and restarting just works. Delete state.json to reset.
const STATE_FILE = process.env.STATE_FILE || path.join(__dirname, 'state.json');

const loadState = () => {
  let saved;
  try {
    saved = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  } catch (err) {
    if (err.code !== 'ENOENT') console.warn(`Could not read ${STATE_FILE}, starting fresh:`, err.message);
    return;
  }
  if (!Array.isArray(saved)) return;
  for (const s of saved) {
    const stand = findStand(s?.id);
    if (!stand) continue; // stand was removed from the config
    if (VALID_STATUSES.includes(s.status)) stand.status = s.status;
    if (typeof s.hasQueue === 'boolean') stand.hasQueue = s.hasQueue;
    if (Number.isFinite(s.updatedAt)) stand.updatedAt = s.updatedAt;
    if (s.incident?.active === true) {
      stand.incident = {
        active: true,
        handler: typeof s.incident.handler === 'string' ? s.incident.handler : null,
        since: Number.isFinite(s.incident.since) ? s.incident.since : Date.now(),
      };
    }
  }
  console.log(`Restored state from ${STATE_FILE}`);
};

// Atomic write: a crash mid-write leaves the old state.json intact instead of a
// truncated file (rename replaces the target in one step, also on Windows).
let saveWarned = false;
const saveState = () => {
  const tmp = `${STATE_FILE}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(stands, null, 2));
    fs.renameSync(tmp, STATE_FILE);
  } catch (err) {
    // Never let a disk problem take the live app down; warn once.
    if (!saveWarned) console.warn(`Could not save ${STATE_FILE}:`, err.message);
    saveWarned = true;
  }
};

loadState();

// Sends the full array to everyone. With 13 small objects the payload is
// ~2 KB, so full-state broadcasts keep clients trivially in sync. The second
// argument is the server clock, so clients can show "SOS hace 3:20" correctly
// even if the phone's clock is off.
const emitState = (target) => target.emit('state', stands, Date.now());

const broadcastState = () => {
  emitState(io);
  saveState();
};

// ---- Stand presence -------------------------------------------------------
// Stand pages connect with io({ query: { stand: id } }), or with
// { stands: 'id1,id2' } when one phone covers several. A stand can have more
// than one device, so we count sockets; it's offline when the count hits 0.
const standSockets = new Map(); // id -> number of connected sockets

const setPresence = (stand, delta) => {
  const count = Math.max(0, (standSockets.get(stand.id) || 0) + delta);
  standSockets.set(stand.id, count);
  const online = count > 0;
  if (stand.online !== online) {
    stand.online = online;
    emitState(io); // presence is live-only, no need to save it
  }
};

// ---------------------------------------------------------------------------
// Socket.io events
// ---------------------------------------------------------------------------

// Registers a mutation handler. The handler gets a guaranteed object payload
// (a null/non-object payload would otherwise crash the process on destructuring)
// and returns true if it changed state. On change → broadcast to everyone;
// on rejection → resend the real state to the sender only, so its optimistic
// UI update gets rolled back.
const onMutation = (socket, event, handler) => {
  socket.on(event, (payload) => {
    const data = payload && typeof payload === 'object' ? payload : {};
    if (handler(data)) broadcastState();
    else emitState(socket);
  });
};

io.on('connection', (socket) => {
  const { stand, stands: group } = socket.handshake.query;
  const ids = typeof group === 'string' ? group.split(',') : [stand];
  const presenceStands = [...new Set(ids)].map(findStand).filter(Boolean);
  presenceStands.forEach((s) => setPresence(s, +1));
  socket.on('disconnect', () => presenceStands.forEach((s) => setPresence(s, -1)));

  socket.on('request_initial_state', () => {
    emitState(socket);
  });

  // payload: { id, status?, hasQueue? }
  onMutation(socket, 'update_status', ({ id, status, hasQueue }) => {
    const stand = findStand(id);
    if (!stand) return false;
    if (status !== undefined && !VALID_STATUSES.includes(status)) return false;
    let changed = false;
    if (status !== undefined && stand.status !== status) {
      stand.status = status;
      stand.updatedAt = Date.now();
      changed = true;
    }
    if (typeof hasQueue === 'boolean' && stand.hasQueue !== hasQueue) {
      stand.hasQueue = hasQueue;
      changed = true;
    }
    return changed;
  });

  // payload: { id }
  onMutation(socket, 'trigger_sos', ({ id }) => {
    const stand = findStand(id);
    if (!stand || stand.incident.active) return false;
    stand.incident = { active: true, handler: null, since: Date.now() };
    return true;
  });

  // payload: { id, handler }
  // First tap wins: an SOS that already has a handler can't be taken over
  // (it has to be released with release_sos first).
  onMutation(socket, 'take_sos', ({ id, handler }) => {
    const stand = findStand(id);
    if (!stand || !stand.incident.active || stand.incident.handler) return false;
    if (typeof handler !== 'string' || !handler.trim()) return false;
    stand.incident.handler = handler.trim().slice(0, 40);
    return true;
  });

  // payload: { id }
  // Escape hatch: un-assigns a taken SOS (e.g. the handler's phone died) so
  // someone else can take it. The incident stays active and keeps its `since`.
  onMutation(socket, 'release_sos', ({ id }) => {
    const stand = findStand(id);
    if (!stand || !stand.incident.active || !stand.incident.handler) return false;
    stand.incident.handler = null;
    return true;
  });

  // payload: { id }
  // Any staff member can close an SOS (the UI only offers it behind a confirm()
  // when they are not the handler).
  onMutation(socket, 'resolve_sos', ({ id }) => {
    const stand = findStand(id);
    if (!stand || !stand.incident.active) return false;
    stand.incident = { active: false, handler: null, since: null };
    return true;
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Muestra 26 Stand Manager running on http://0.0.0.0:${PORT}`);
});
