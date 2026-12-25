/**
 * Kroma2D Studio v5.0 — Zero-Dependency RFC 6455 WebSocket LAN Collaboration Server
 * Supports live cursors, pixel strokes, layer locking, timeline sync, and studio chat.
 */
const http = require('node:http');
const crypto = require('node:crypto');
const os = require('node:os');

const WS_MAGIC = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

function encodeWsFrame(text) {
  const payload = Buffer.from(text, 'utf8');
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x81; // FIN + text opcode
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeUInt32BE(0, 2);
    header.writeUInt32BE(len, 6);
  }
  return Buffer.concat([header, payload]);
}

function decodeWsFrames(buffer) {
  const messages = [];
  let offset = 0;
  while (offset + 2 <= buffer.length) {
    const b0 = buffer[offset];
    const b1 = buffer[offset + 1];
    const opcode = b0 & 0x0f;
    const masked = (b1 & 0x80) !== 0;
    let payloadLen = b1 & 0x7f;
    let pos = offset + 2;

    if (payloadLen === 126) {
      if (pos + 2 > buffer.length) break;
      payloadLen = buffer.readUInt16BE(pos);
      pos += 2;
    } else if (payloadLen === 127) {
      if (pos + 8 > buffer.length) break;
      payloadLen = buffer.readUInt32BE(pos + 4);
      pos += 8;
    }

    const maskLen = masked ? 4 : 0;
    if (pos + maskLen + payloadLen > buffer.length) break;

    let payload = buffer.subarray(pos + maskLen, pos + maskLen + payloadLen);
    if (masked) {
      const mask = buffer.subarray(pos, pos + 4);
      const unmasked = Buffer.alloc(payloadLen);
      for (let i = 0; i < payloadLen; i++) unmasked[i] = payload[i] ^ mask[i % 4];
      payload = unmasked;
    }
    messages.push({ opcode, text: payload.toString('utf8') });
    offset = pos + maskLen + payloadLen;
  }
  return { messages, remaining: buffer.subarray(offset) };
}

function getLanAddresses(port) {
  const urls = [`ws://127.0.0.1:${port}`];
  try {
    const nets = os.networkInterfaces();
    for (const ifaces of Object.values(nets)) {
      for (const iface of ifaces || []) {
        if (iface.family === 'IPv4' && !iface.internal) {
          urls.push(`ws://${iface.address}:${port}`);
        }
      }
    }
  } catch { /* ignore */ }
  return urls;
}

function createCollabServer() {
  let server = null;
  let running = false;
  let activePort = 43211;
  let sessionCode = '';
  const clients = new Map(); // socket -> { id, name, color, cursorX, cursorY, activeLayerId }
  const lockedLayers = {}; // layerId -> peerName

  function broadcast(obj, excludeSocket = null) {
    const frame = encodeWsFrame(JSON.stringify(obj));
    for (const sock of clients.keys()) {
      if (sock === excludeSocket || sock.destroyed) continue;
      try { sock.write(frame); } catch { /* ignore */ }
    }
  }

  function broadcastRoster() {
    broadcast({
      type: 'roster',
      peers: Array.from(clients.values()),
      lockedLayers,
      sessionCode,
    });
  }

  function tryListen(port) {
    return new Promise((resolve, reject) => {
      const srv = http.createServer((_req, res) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, app: 'kroma2d-collab', sessionCode, peers: clients.size }));
      });

      srv.on('upgrade', (req, socket) => {
        const key = req.headers['sec-websocket-key'];
        if (!key) { socket.destroy(); return; }
        const accept = crypto.createHash('sha1').update(key + WS_MAGIC).digest('base64');
        socket.write(
          'HTTP/1.1 101 Switching Protocols\r\n' +
          'Upgrade: websocket\r\n' +
          'Connection: Upgrade\r\n' +
          `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
        );

        const peerId = crypto.randomUUID().slice(0, 8);
        const palette = ['#e4e4e7', '#a1a1aa', '#4ade80', '#facc15', '#fb923c', '#f472b6'];
        const peer = {
          id: peerId,
          name: `Artiste-${peerId.slice(0, 4)}`,
          color: palette[clients.size % palette.length],
          cursorX: 0,
          cursorY: 0,
          activeLayerId: null,
        };
        clients.set(socket, peer);

        let rxBuf = Buffer.alloc(0);
        try {
          socket.write(encodeWsFrame(JSON.stringify({ type: 'welcome', selfId: peerId, sessionCode, peers: Array.from(clients.values()), lockedLayers })));
        } catch { /* ignore */ }
        broadcastRoster();

        socket.on('data', (chunk) => {
          rxBuf = Buffer.concat([rxBuf, chunk]);
          const { messages, remaining } = decodeWsFrames(rxBuf);
          rxBuf = remaining;
          for (const m of messages) {
            if (m.opcode === 8) { socket.end(); return; }
            if (m.opcode === 9) {
              // Pong
              try { socket.write(Buffer.from([0x8a, 0x00])); } catch { /* ignore */ }
              continue;
            }
            if (m.opcode !== 1) continue;
            let msg;
            try { msg = JSON.parse(m.text); } catch { continue; }
            const p = clients.get(socket);
            if (!p) continue;

            if (msg.type === 'hello') {
              if (msg.name) p.name = String(msg.name).slice(0, 24);
              broadcastRoster();
            } else if (msg.type === 'cursor') {
              p.cursorX = Number(msg.x || 0);
              p.cursorY = Number(msg.y || 0);
              p.activeLayerId = msg.layerId || null;
              broadcast({ type: 'cursor', peerId: p.id, name: p.name, color: p.color, x: p.cursorX, y: p.cursorY, layerId: p.activeLayerId }, socket);
            } else if (msg.type === 'lock_layer') {
              if (msg.layerId) {
                if (msg.lock) lockedLayers[msg.layerId] = p.name;
                else if (lockedLayers[msg.layerId] === p.name) delete lockedLayers[msg.layerId];
                broadcastRoster();
              }
            } else if (msg.type === 'stroke' || msg.type === 'timeline_sync') {
              broadcast({ ...msg, peerId: p.id, sender: p.name }, socket);
            } else if (msg.type === 'chat') {
              broadcast({ type: 'chat', id: crypto.randomUUID(), sender: p.name, text: String(msg.text || '').slice(0, 300), timestamp: Date.now() });
            }
          }
        });

        const cleanup = () => {
          const p = clients.get(socket);
          clients.delete(socket);
          if (p) {
            for (const [lid, owner] of Object.entries(lockedLayers)) {
              if (owner === p.name) delete lockedLayers[lid];
            }
          }
          broadcastRoster();
        };
        socket.on('close', cleanup);
        socket.on('error', cleanup);
      });

      srv.once('error', reject);
      srv.listen(port, '0.0.0.0', () => resolve(srv));
    });
  }

  async function start(preferredPort = 43211) {
    if (running) return { ok: true, ...getState() };
    sessionCode = 'K2D-' + crypto.randomBytes(2).toString('hex').toUpperCase();
    for (let p = preferredPort; p <= preferredPort + 10; p++) {
      try {
        server = await tryListen(p);
        activePort = p;
        running = true;
        return { ok: true, ...getState() };
      } catch (err) {
        if (err.code !== 'EADDRINUSE') return { ok: false, error: String(err.message || err), ...getState() };
      }
    }
    return { ok: false, error: 'Port collab indisponible', ...getState() };
  }

  function stop() {
    return new Promise((resolve) => {
      for (const sock of clients.keys()) { try { sock.destroy(); } catch { /* ignore */ } }
      clients.clear();
      for (const k of Object.keys(lockedLayers)) delete lockedLayers[k];
      if (!server || !running) {
        running = false;
        resolve({ ok: true });
        return;
      }
      const s = server;
      server = null;
      running = false;
      s.close(() => resolve({ ok: true }));
    });
  }

  function getState() {
    const lanUrls = getLanAddresses(activePort);
    return {
      running,
      port: activePort,
      url: lanUrls[lanUrls.length - 1] || `ws://127.0.0.1:${activePort}`,
      lanUrls,
      sessionCode,
      peerCount: clients.size,
    };
  }

  return { start, stop, getState };
}

module.exports = { createCollabServer, encodeWsFrame, decodeWsFrames };
