const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const SERVER_KEY = 'kroma2d';

function getHome(homeDirOverride) {
  return homeDirOverride || os.homedir();
}

function readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return {};
    const raw = fs.readFileSync(filePath, 'utf8').trim();
    if (!raw) return {};
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function writeJsonSafe(filePath, obj) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(obj, null, 2) + '\n', 'utf8');
}

function removeTomlServerBlock(content, serverName) {
  const targetHeader = `[mcp_servers.${serverName}]`;
  const lines = content.split(/\r?\n/);
  const out = [];
  let skipping = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      if (trimmed === targetHeader) {
        skipping = true;
        continue;
      }
      skipping = false;
    }
    if (!skipping) out.push(line);
  }

  // Collapse extra trailing blank lines cleanly
  while (out.length > 0 && out[out.length - 1].trim() === '') out.pop();
  return out.join('\n');
}

function upsertTomlServerBlock(content, serverName, url) {
  const base = removeTomlServerBlock(content, serverName);
  const block = `[mcp_servers.${serverName}]\nurl = "${url}"\n`;
  return base.trim().length > 0 ? `${base}\n\n${block}` : block;
}

function hasTomlServerBlock(content, serverName) {
  const re = new RegExp(`^\\s*\\[mcp_servers\\.${serverName}\\]\\s*$`, 'm');
  return re.test(content);
}

function getClientDefs(homeDir) {
  return [
    {
      id: 'claude-code',
      name: 'Claude Code',
      subtitle: 'MCP HTTP & CLI',
      configPath: path.join(homeDir, '.claude.json'),
      detectDir: path.join(homeDir, '.claude'),
      type: 'json-claude',
    },
    {
      id: 'antigravity',
      name: 'Antigravity',
      subtitle: 'Serveur MCP Global',
      configPath: path.join(homeDir, '.gemini', 'config', 'mcp_config.json'),
      detectDir: path.join(homeDir, '.gemini', 'antigravity'),
      type: 'json-antigravity',
    },
    {
      id: 'codex',
      name: 'Codex',
      subtitle: 'MCP TOML & CLI',
      configPath: path.join(homeDir, '.codex', 'config.toml'),
      detectDir: path.join(homeDir, '.codex'),
      type: 'toml-codex',
    },
    {
      id: 'gemini-cli',
      name: 'Gemini CLI',
      subtitle: 'Settings JSON',
      configPath: path.join(homeDir, '.gemini', 'settings.json'),
      detectDir: path.join(homeDir, '.gemini'),
      type: 'json-gemini',
    },
  ];
}

function listClients({ port = 43210, homeDir } = {}) {
  const home = getHome(homeDir);
  const url = `http://127.0.0.1:${port}/mcp`;
  const defs = getClientDefs(home);

  const items = defs.map((d) => {
    const detected = fs.existsSync(d.configPath) || fs.existsSync(d.detectDir);
    let connected = false;
    let error;

    try {
      if (d.type === 'toml-codex') {
        if (fs.existsSync(d.configPath)) {
          const content = fs.readFileSync(d.configPath, 'utf8');
          connected = hasTomlServerBlock(content, SERVER_KEY);
        }
      } else {
        if (fs.existsSync(d.configPath)) {
          const json = readJsonSafe(d.configPath);
          if (json && json.mcpServers && json.mcpServers[SERVER_KEY]) {
            connected = true;
          } else if (json === null) {
            error = 'Fichier JSON invalide';
          }
        }
      }
    } catch (err) {
      error = String(err.message || err);
    }

    let cliCommand;
    if (d.id === 'claude-code') {
      cliCommand = `claude mcp add --transport http ${SERVER_KEY} ${url}`;
    } else if (d.id === 'codex') {
      cliCommand = `codex mcp add ${SERVER_KEY} --url ${url}`;
    } else if (d.id === 'gemini-cli') {
      cliCommand = `gemini mcp add --transport http ${SERVER_KEY} ${url}`;
    }

    return {
      id: d.id,
      name: d.name,
      subtitle: d.subtitle,
      configPath: d.configPath,
      detected,
      connected,
      cliCommand,
      error,
    };
  });

  return items;
}

function connectClient(clientId, { port = 43210, homeDir } = {}) {
  const home = getHome(homeDir);
  const url = `http://127.0.0.1:${port}/mcp`;
  const def = getClientDefs(home).find((d) => d.id === clientId);
  if (!def) {
    return { ok: false, error: `Client MCP inconnu: ${clientId}`, clients: listClients({ port, homeDir }) };
  }

  try {
    if (def.type === 'toml-codex') {
      const existing = fs.existsSync(def.configPath) ? fs.readFileSync(def.configPath, 'utf8') : '';
      const updated = upsertTomlServerBlock(existing, SERVER_KEY, url);
      fs.mkdirSync(path.dirname(def.configPath), { recursive: true });
      fs.writeFileSync(def.configPath, updated, 'utf8');
    } else {
      const existing = readJsonSafe(def.configPath);
      if (existing === null) {
        return {
          ok: false,
          error: `Impossible de lire ${def.configPath} (JSON invalide). Corrigez-le manuellement avant la connexion.`,
          clients: listClients({ port, homeDir }),
        };
      }
      if (!existing.mcpServers || typeof existing.mcpServers !== 'object') {
        existing.mcpServers = {};
      }
      if (def.type === 'json-claude') {
        existing.mcpServers[SERVER_KEY] = { type: 'http', url };
      } else if (def.type === 'json-gemini') {
        existing.mcpServers[SERVER_KEY] = { httpUrl: url };
      } else {
        existing.mcpServers[SERVER_KEY] = { url };
      }
      writeJsonSafe(def.configPath, existing);
    }

    return {
      ok: true,
      message: `${def.name} connecté (${url})`,
      clients: listClients({ port, homeDir }),
    };
  } catch (err) {
    return {
      ok: false,
      error: String(err.message || err),
      clients: listClients({ port, homeDir }),
    };
  }
}

function disconnectClient(clientId, { port = 43210, homeDir } = {}) {
  const home = getHome(homeDir);
  const def = getClientDefs(home).find((d) => d.id === clientId);
  if (!def) {
    return { ok: false, error: `Client MCP inconnu: ${clientId}`, clients: listClients({ port, homeDir }) };
  }

  try {
    if (fs.existsSync(def.configPath)) {
      if (def.type === 'toml-codex') {
        const existing = fs.readFileSync(def.configPath, 'utf8');
        const updated = removeTomlServerBlock(existing, SERVER_KEY);
        fs.writeFileSync(def.configPath, updated ? updated + '\n' : '', 'utf8');
      } else {
        const existing = readJsonSafe(def.configPath);
        if (existing && existing.mcpServers && existing.mcpServers[SERVER_KEY]) {
          delete existing.mcpServers[SERVER_KEY];
          writeJsonSafe(def.configPath, existing);
        }
      }
    }
    return {
      ok: true,
      message: `${def.name} déconnecté`,
      clients: listClients({ port, homeDir }),
    };
  } catch (err) {
    return {
      ok: false,
      error: String(err.message || err),
      clients: listClients({ port, homeDir }),
    };
  }
}

function getGenericConfigs({ port = 43210, bridgePath = '' } = {}) {
  const url = `http://127.0.0.1:${port}/mcp`;
  const httpJson = JSON.stringify(
    {
      mcpServers: {
        [SERVER_KEY]: {
          url,
        },
      },
    },
    null,
    2
  );
  const stdioJson = JSON.stringify(
    {
      mcpServers: {
        [SERVER_KEY]: {
          command: 'node',
          args: [bridgePath],
          env: { KROMA2D_MCP_PORT: String(port) },
        },
      },
    },
    null,
    2
  );
  return { httpJson, stdioJson, url, bridgePath };
}

module.exports = {
  SERVER_KEY,
  listClients,
  connectClient,
  disconnectClient,
  getGenericConfigs,
};
