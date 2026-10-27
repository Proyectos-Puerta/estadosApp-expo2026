const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 3000;

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

// ---------------------------------------------------------------------------
// In-memory state (RAM only — zero latency, resets on restart)
// ---------------------------------------------------------------------------
const VALID_STATUSES = ['libre', 'normal', 'explotado'];

const STAND_NAMES = [
  'Stand 1',
  'Stand 2',
  'Stand 3',
  'Stand 4',
  'Stand 5',
  'Stand 6',
  'Stand 7',
];

const stands = STAND_NAMES.map((name, i) => ({
  id: `stand-${i + 1}`,
  name,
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
io.on('connection', (socket) => {
  socket.on('request_initial_state', () => {
    socket.emit('state', stands);
  });

  // payload: { id, status, hasQueue? }
  socket.on('update_status', ({ id, status, hasQueue } = {}) => {
    const stand = findStand(id);
    if (!stand) return;
    if (status !== undefined) {
      if (!VALID_STATUSES.includes(status)) return;
      stand.status = status;
    }
    if (typeof hasQueue === 'boolean') stand.hasQueue = hasQueue;
    broadcastState();
  });

  // payload: { id }
  socket.on('trigger_sos', ({ id } = {}) => {
    const stand = findStand(id);
    if (!stand || stand.incident.active) return;
    stand.incident = { active: true, handler: null };
    broadcastState();
  });

  // payload: { id, handler }
  socket.on('take_sos', ({ id, handler } = {}) => {
    const stand = findStand(id);
    if (!stand || !stand.incident.active) return;
    if (typeof handler !== 'string' || !handler.trim()) return;
    stand.incident.handler = handler.trim().slice(0, 40);
    broadcastState();
  });

  // payload: { id }
  socket.on('resolve_sos', ({ id } = {}) => {
    const stand = findStand(id);
    if (!stand || !stand.incident.active) return;
    stand.incident = { active: false, handler: null };
    broadcastState();
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Muestra 26 Stand Manager running on http://0.0.0.0:${PORT}`);
});
