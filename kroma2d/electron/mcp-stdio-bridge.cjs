#!/usr/bin/env node
// Standalone stdio <-> Streamable HTTP bridge for Kroma2D Studio MCP Server.
const http = require('node:http');
const readline = require('node:readline');

const PORT = Number(process.env.KROMA2D_MCP_PORT || 43210);
const HOST = '127.0.0.1';

function forwardRpc(jsonLine) {
  return new Promise((resolve) => {
    const body = Buffer.from(jsonLine, 'utf8');
    const req = http.request(
      {
        hostname: HOST,
        port: PORT,
        path: '/mcp',
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Content-Length': body.length },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk.toString('utf8'); });
        res.on('end', () => resolve(res.statusCode === 202 || !data.trim() ? null : data.trim()));
      }
    );
    req.on('error', (err) => {
      try {
        const parsed = JSON.parse(jsonLine);
        if (parsed.id !== undefined && parsed.id !== null) {
          resolve(
            JSON.stringify({
              jsonrpc: '2.0',
              id: parsed.id,
              error: {
                code: -32000,
                message: `Kroma2D Studio inaccessible sur ${HOST}:${PORT} (${err.message}). Vérifiez que l'application est lancée.`,
              },
            })
          );
          return;
        }
      } catch { /* ignore */ }
      resolve(null);
    });
    req.write(body);
    req.end();
  });
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  const reply = await forwardRpc(trimmed);
  if (reply) process.stdout.write(reply + '\n');
});
