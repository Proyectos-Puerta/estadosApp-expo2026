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
// In-memory state (RAM only — zero latency, resets on restart)
// ---------------------------------------------------------------------------
const VALID_STATUSES = ['libre', 'normal', 'explotado'];

// `zone` = the <g id> of the area on the staff floor plan (public/staff.html).
// Several stands can share a zone; the map shows the worst status among them.
// Valid zones: zona-vjpentagono, zona-dibunautas, zona-mapping, zona-robotica,
// zona-lsa, zona-cch, zona-audio.
// TODO: placeholder names/zones — replace with the real stand list.
const STAND_CONFIG = [
  { name: 'Stand 1', zone: 'zona-vjpentagono' },
  { name: 'Stand 2', zone: 'zona-mapping' },
  { name: 'Stand 3', zone: 'zona-robotica' },
  { name: 'Stand 4', zone: 'zona-lsa' },
  { name: 'Stand 5', zone: 'zona-cch' },
  { name: 'Stand 6', zone: 'zona-audio' },
  { name: 'Stand 7', zone: 'zona-dibunautas' },
];

const stands = STAND_CONFIG.map(({ name, zone }, i) => ({
  id: `stand-${i + 1}`,
  name,
  zone,
  status: 'libre',
  hasQueue: true, // matches stand.html default (queue param missing = true)
  incident: { active: false, handler: null },
}));

const findStand = (id) => stands.find((s) => s.id === id);

// Sends the full array to everyone. With 7 small objects the payload is
// a few hundred bytes, so full-state broadcasts keep clients trivially in sync.
const broadcastState = () => io.emit('state', stands);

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
