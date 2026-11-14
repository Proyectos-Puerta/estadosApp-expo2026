const fs = require('fs');
const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 3000;

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.get('/', (req, res) => res.redirect('/staff.html'));
app.use(express.static(path.join(__dirname, 'public')));

// ---------------------------------------------------------------------------
// In-memory state (RAM = source of truth, mirrored to state.json on every change)
// ---------------------------------------------------------------------------
const VALID_STATUSES = ['libre', 'normal', 'explotado'];

// `id` is used in the stand URL: /stand.html?id=<id>
// `zone` is the <g id> of the area on the staff floor plan (public/staff.html).
// Several stands can share a zone; the map shows the worst status among them.
const STAND_CONFIG = [
  { id: 'vjpentagono',   name: 'VJ Pentágono',               zone: 'zona-vjpentagono' }, // Zaramella
  { id: 'dibunautas',    name: 'Dibunautas',                 zone: 'zona-dibunautas' },  // Zaramella
  { id: 'videojuego',    name: 'Videojuego',                 zone: 'zona-mapping' },
  { id: 'mapping',       name: 'Mapping',                    zone: 'zona-mapping' },
  { id: 'robotica',      name: 'Robótica',                   zone: 'zona-robotica' },    // Hall
  { id: 'lsa',           name: 'Animación en LSA',           zone: 'zona-lsa' },         // Patio
  { id: 'sharea',        name: 'Sharea',                     zone: 'zona-cch' },
  { id: 'empleabilidad', name: 'Empleabilidad (VR Nivel 5)', zone: 'zona-cch' },
  { id: 'vralgoritmo',   name: 'VR Algoritmo',               zone: 'zona-cch' },
  { id: 'audio',         name: 'Audio',                      zone: 'zona-audio' },
];

const stands = STAND_CONFIG.map(({ id, name, zone }) => ({
  id,
  name,
  zone,
  status: 'libre',
  hasQueue: true, // matches stand.html default (queue param missing = true)
  incident: { active: false, handler: null },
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
    if (s.incident?.active === true) {
      stand.incident = { active: true, handler: typeof s.incident.handler === 'string' ? s.incident.handler : null };
    }
  }
  console.log(`Restored state from ${STATE_FILE}`);
};

let saveWarned = false;
const saveState = () => {
  try {
    fs.writeFileSync(STATE_FILE, JSON.stringify(stands, null, 2));
  } catch (err) {
    // Never let a disk problem take the live app down; warn once.
    if (!saveWarned) console.warn(`Could not save ${STATE_FILE}:`, err.message);
    saveWarned = true;
  }
};

loadState();

// Sends the full array to everyone and saves it. With 10 small objects the
// payload is ~1-2 KB, so full-state broadcasts keep clients trivially in sync.
const broadcastState = () => {
  io.emit('state', stands);
  saveState();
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
    else socket.emit('state', stands);
  });
};

io.on('connection', (socket) => {
  socket.on('request_initial_state', () => {
    socket.emit('state', stands);
  });

  // payload: { id, status?, hasQueue? }
  onMutation(socket, 'update_status', ({ id, status, hasQueue }) => {
    const stand = findStand(id);
    if (!stand) return false;
    if (status !== undefined && !VALID_STATUSES.includes(status)) return false;
    let changed = false;
    if (status !== undefined && stand.status !== status) {
      stand.status = status;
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
    stand.incident = { active: true, handler: null };
    return true;
  });

  // payload: { id, handler }
  onMutation(socket, 'take_sos', ({ id, handler }) => {
    const stand = findStand(id);
    if (!stand || !stand.incident.active) return false;
    if (typeof handler !== 'string' || !handler.trim()) return false;
    stand.incident.handler = handler.trim().slice(0, 40);
    return true;
  });

  // payload: { id }
  onMutation(socket, 'resolve_sos', ({ id }) => {
    const stand = findStand(id);
    if (!stand || !stand.incident.active) return false;
    stand.incident = { active: false, handler: null };
    return true;
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Muestra 26 Stand Manager running on http://0.0.0.0:${PORT}`);
});
