const http = require('node:http');
const crypto = require('node:crypto');

const PROTOCOL_VERSION = '2025-03-26';

const MCP_TOOLS = [
  {
    name: 'get_project_info',
    description: 'Retourne les informations du projet 2D actif (dimensions, calques, groupes, masques, frames, FPS, tags, outils).',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'create_project',
    description: 'Crée un nouveau projet Kroma2D Studio vide ou coloré.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Nom du projet' },
        width: { type: 'number', description: 'Largeur en pixels (4..1024)' },
        height: { type: 'number', description: 'Hauteur en pixels (4..1024)' },
        backgroundColor: { type: 'string', description: 'Couleur hex optionnelle (ex: #18181a), sinon transparent' },
      },
      required: ['width', 'height'],
    },
  },
  {
    name: 'draw_pixels',
    description: 'Dessine un lot de pixels précis sur le calque et la frame actifs.',
    inputSchema: {
      type: 'object',
      properties: {
        pixels: {
          type: 'array',
          description: 'Liste de pixels [{x, y, color}]',
          items: {
            type: 'object',
            properties: {
              x: { type: 'number' },
              y: { type: 'number' },
              color: { type: 'string', description: 'Hex #RRGGBB ou "transparent"' },
            },
            required: ['x', 'y', 'color'],
          },
        },
        frameIndex: { type: 'number' },
        layerId: { type: 'string' },
      },
      required: ['pixels'],
    },
  },
  {
    name: 'draw_shape',
    description: 'Dessine une forme géométrique pixel-art (line, rect, filledRect, ellipse, filledEllipse).',
    inputSchema: {
      type: 'object',
      properties: {
        shape: { type: 'string', enum: ['line', 'rect', 'filledRect', 'ellipse', 'filledEllipse'] },
        x0: { type: 'number' },
        y0: { type: 'number' },
        x1: { type: 'number' },
        y1: { type: 'number' },
        color: { type: 'string', description: 'Couleur hex #RRGGBB' },
        size: { type: 'number', description: 'Épaisseur du pinceau (1..16)' },
      },
      required: ['shape', 'x0', 'y0', 'x1', 'y1', 'color'],
    },
  },
  {
    name: 'fill_region',
    description: 'Remplit une zone (pot de peinture / flood fill) à partir des coordonnées (x, y).',
    inputSchema: {
      type: 'object',
      properties: {
        x: { type: 'number' },
        y: { type: 'number' },
        color: { type: 'string' },
        tolerance: { type: 'number' },
        contiguous: { type: 'boolean' },
      },
      required: ['x', 'y', 'color'],
    },
  },
  {
    name: 'apply_filter',
    description: 'Applique un filtre professionnel (outline, glow, shadow, hsl, pixelate, clean, quantize, remove_bg).',
    inputSchema: {
      type: 'object',
      properties: {
        filter: {
          type: 'string',
          enum: ['outline', 'glow', 'shadow', 'hsl', 'pixelate', 'clean', 'quantize', 'remove_bg'],
        },
        color: { type: 'string' },
        thickness: { type: 'number' },
        tolerance: { type: 'number' },
        hue: { type: 'number' },
        saturation: { type: 'number' },
        lightness: { type: 'number' },
        paletteId: { type: 'string' },
        allFrames: { type: 'boolean' },
      },
      required: ['filter'],
    },
  },
  {
    name: 'manage_layer',
    description: 'Gère les calques, groupes et masques (add, add_group, delete, duplicate, visibility, opacity, lock, add_mask, select, rename, merge_down).',
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['add', 'add_group', 'delete', 'duplicate', 'visibility', 'opacity', 'lock', 'add_mask', 'select', 'rename', 'merge_down'],
        },
        layerId: { type: 'string' },
        name: { type: 'string' },
        visible: { type: 'boolean' },
        opacity: { type: 'number' },
        locked: { type: 'boolean' },
      },
      required: ['action'],
    },
  },
  {
    name: 'manage_frame',
    description: 'Gère la timeline d’animation (add, duplicate, delete, select, set_fps, set_duration).',
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['add', 'duplicate', 'delete', 'select', 'set_fps', 'set_duration'],
        },
        frameIndex: { type: 'number' },
        fps: { type: 'number' },
        durationMs: { type: 'number' },
      },
      required: ['action'],
    },
  },
  {
    name: 'add_animation_tag',
    description: 'Ajoute un tag d’animation sur la timeline (ex: Idle, Walk, Run, Attack).',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        from: { type: 'number', description: 'Frame de début (0-based)' },
        to: { type: 'number', description: 'Frame de fin (0-based)' },
        color: { type: 'string' },
      },
      required: ['name', 'from', 'to'],
    },
  },
  {
    name: 'auto_animate',
    description: 'Génère une animation procédurale à partir de la frame courante.',
    inputSchema: {
      type: 'object',
      properties: {
        preset: {
          type: 'string',
          enum: ['idleBreathe', 'walkBob', 'hitFlash', 'float', 'spin', 'pulseGlow'],
        },
        glowColor: { type: 'string' },
      },
      required: ['preset'],
    },
  },
  {
    name: 'slice_sprite_sheet',
    description: 'Lance la détection/séparation automatique sur la sprite sheet courante et envoie les sprites dans la timeline.',
    inputSchema: {
      type: 'object',
      properties: {
        mergeGap: { type: 'number' },
        minSize: { type: 'number' },
        bgTolerance: { type: 'number' },
        normalizeSize: { type: 'boolean' },
      },
    },
  },
  {
    name: 'load_mit_asset',
    description: 'Charge un asset 2D sous licence MIT (ex: cyber-bot, pixel-knight, arcane-mage, emerald-slime, laser-blade, gold-coin, vfx-slash, vfx-explosion, magic-portal...).',
    inputSchema: {
      type: 'object',
      properties: {
        assetId: { type: 'string' },
        mode: { type: 'string', enum: ['open', 'layer', 'scene'] },
      },
      required: ['assetId'],
    },
  },
  {
    name: 'transform_canvas',
    description: 'Applique une transformation globale au canvas (flip_x, flip_y, rotate_90_cw, rotate_90_ccw, trim, center).',
    inputSchema: {
      type: 'object',
      properties: {
        operation: {
          type: 'string',
          enum: ['flip_x', 'flip_y', 'rotate_90_cw', 'rotate_90_ccw', 'trim', 'center'],
        },
      },
      required: ['operation'],
    },
  },
  {
    name: 'export_asset',
    description: 'Exporte l’asset actif en PNG, JPG, SVG (crisp/animated), GIF ou projet P2D sur disque.',
    inputSchema: {
      type: 'object',
      properties: {
        format: { type: 'string', enum: ['png', 'jpg', 'svg', 'svg-anim', 'gif', 'p2d'] },
        outputPath: { type: 'string', description: 'Chemin de sortie absolu sur disque' },
        scale: { type: 'number' },
        fps: { type: 'number' },
        transparent: { type: 'boolean' },
      },
      required: ['format'],
    },
  },
  {
    name: 'get_frame_preview',
    description: 'Capture la frame courante composite et la retourne en image PNG base64 pour inspection visuelle.',
    inputSchema: {
      type: 'object',
      properties: {
        frameIndex: { type: 'number' },
        scale: { type: 'number' },
      },
    },
  },
  {
    name: 'scene_add_track',
    description: 'Ajoute une piste dans le studio Scène & Vidéo MP4 (texte, particules, asset MIT, sprite projet).',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['projectSprite', 'mitAsset', 'text', 'particles'] },
        name: { type: 'string' },
        text: { type: 'string' },
        mitAssetId: { type: 'string' },
        particlePreset: { type: 'string', enum: ['sparks', 'snow', 'rain', 'dust', 'smoke', 'aura', 'stars', 'fire'] },
        x: { type: 'number' },
        y: { type: 'number' },
      },
      required: ['kind'],
    },
  },
  {
    name: 'set_layer_effects',
    description: 'Configure les effets de calque non-destructifs (outline, dropShadow, glow, hitFlash, motionBlur).',
    inputSchema: {
      type: 'object',
      properties: {
        layerId: { type: 'string' },
        enabled: { type: 'boolean' },
        outline: { type: 'object', properties: { enabled: { type: 'boolean' }, color: { type: 'string' }, thickness: { type: 'number' } } },
        dropShadow: { type: 'object', properties: { enabled: { type: 'boolean' }, color: { type: 'string' }, offsetX: { type: 'number' }, offsetY: { type: 'number' } } },
        glow: { type: 'object', properties: { enabled: { type: 'boolean' }, color: { type: 'string' }, radius: { type: 'number' } } },
        hitFlash: { type: 'object', properties: { enabled: { type: 'boolean' }, color: { type: 'string' }, intensity: { type: 'number' } } },
        motionBlur: { type: 'object', properties: { enabled: { type: 'boolean' }, angle: { type: 'number' }, distance: { type: 'number' } } },
      },
    },
  },
  {
    name: 'palette_swap',
    description: 'Remplace une couleur (from->to) ou applique une palette complète par luminance sur toutes les frames.',
    inputSchema: {
      type: 'object',
      properties: {
        fromColor: { type: 'string' },
        toColor: { type: 'string' },
        tolerance: { type: 'number' },
        targetPaletteId: { type: 'string' },
        allFrames: { type: 'boolean' },
      },
    },
  },
  {
    name: 'generate_particles',
    description: 'Génère une séquence sprite 2D transparente de particules animées (sparks, dust, smoke, fire, rain, snow, aura, stars).',
    inputSchema: {
      type: 'object',
      properties: {
        preset: { type: 'string', enum: ['sparks', 'dust', 'smoke', 'fire', 'rain', 'snow', 'aura', 'stars'] },
        width: { type: 'number' },
        height: { type: 'number' },
        frames: { type: 'number' },
        color: { type: 'string' },
        colorEnd: { type: 'string' },
        speed: { type: 'number' },
        gravity: { type: 'number' },
        count: { type: 'number' },
      },
    },
  },
  {
    name: 'export_atlas',
    description: 'Exporte un atlas de textures optimisé (packed) + métadonnées JSON/TRES/TS (unity, godot, phaser3, pixijs, unreal, aseprite, typescript) avec hitboxes/sockets + Normal Map optionnelle.',
    inputSchema: {
      type: 'object',
      properties: {
        engine: { type: 'string', enum: ['unity', 'godot', 'phaser3', 'pixijs', 'unreal', 'aseprite', 'typescript', 'generic'] },
        layout: { type: 'string', enum: ['packed', 'grid', 'horizontal', 'vertical'] },
        outputPngPath: { type: 'string' },
        outputMetaPath: { type: 'string' },
        outputNormalPath: { type: 'string' },
        scale: { type: 'number' },
      },
      required: ['engine'],
    },
  },
  {
    name: 'manage_tabs',
    description: 'Gère les onglets multi-projets (list, create, switch, close).',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'create', 'switch', 'close'] },
        tabId: { type: 'string' },
        name: { type: 'string' },
        width: { type: 'number' },
        height: { type: 'number' },
      },
      required: ['action'],
    },
  },
  // v4.0 Cinema + Game Dev Pro Tools
  {
    name: 'manage_rig',
    description: 'Crée et anime le squelette 2D & cinématique inverse (list, add_bone, pose_bone, set_ik_target, add_keyframe, attach_layer, bake_frames).',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'add_bone', 'pose_bone', 'set_ik_target', 'add_keyframe', 'attach_layer', 'bake_frames'] },
        boneId: { type: 'string' },
        parentId: { type: 'string' },
        name: { type: 'string' },
        angle: { type: 'number' },
        length: { type: 'number' },
        targetX: { type: 'number' },
        targetY: { type: 'number' },
        time: { type: 'number' },
        layerId: { type: 'string' },
        framesCount: { type: 'number' },
      },
      required: ['action'],
    },
  },
  {
    name: 'manage_hitboxes',
    description: 'Gère les zones de collision frame par frame (hitbox, hurtbox, collider) et les sockets nommés.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'add_box', 'delete_box', 'add_socket', 'delete_socket', 'clear_frame'] },
        kind: { type: 'string', enum: ['hitbox', 'hurtbox', 'collider'] },
        id: { type: 'string' },
        name: { type: 'string' },
        x: { type: 'number' },
        y: { type: 'number' },
        w: { type: 'number' },
        h: { type: 'number' },
      },
      required: ['action'],
    },
  },
  {
    name: 'manage_audio_lipsync',
    description: 'Inspecte les pistes audio, ajoute une piste synthétique/voix ou lance l’assistant Auto Lip-Sync.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list_tracks', 'add_synthetic_voice', 'run_lipsync'] },
        trackId: { type: 'string' },
        durationSec: { type: 'number' },
        name: { type: 'string' },
      },
      required: ['action'],
    },
  },
  {
    name: 'manage_cinema_shots',
    description: 'Monte une séquence multi-plans cinéma, ajoute des lumières 2D, sous-titres ou règle le Color Grading LUT.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'add_shot', 'delete_shot', 'add_light', 'add_subtitle', 'set_grading'] },
        id: { type: 'string' },
        name: { type: 'string' },
        durationSec: { type: 'number' },
        transition: { type: 'string', enum: ['cut', 'fadeBlack', 'crossfade', 'wipeLeft', 'wipeRight'] },
        lightKind: { type: 'string', enum: ['ambient', 'point', 'spot'] },
        x: { type: 'number' },
        y: { type: 'number' },
        color: { type: 'string' },
        intensity: { type: 'number' },
        text: { type: 'string' },
        startSec: { type: 'number' },
        endSec: { type: 'number' },
        lut: { type: 'string', enum: ['none', 'tealOrange', 'noir', 'vintage', 'cyberCold', 'bleachBypass'] },
        cinemascope219: { type: 'boolean' },
      },
      required: ['action'],
    },
  },
  {
    name: 'run_script',
    description: 'Exécute un script JS/TS personnalisé via l’API Script Studio (kroma.*) sur le projet actif.',
    inputSchema: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'Code JavaScript/TypeScript léger utilisant l’objet kroma' },
      },
      required: ['code'],
    },
  },
  {
    name: 'render_cinema_video',
    description: 'Lance un rendu vidéo cinéma (MP4 H.264/H.265, WebM Alpha ou séquence PNG) avec mixage audio.',
    inputSchema: {
      type: 'object',
      properties: {
        outputPath: { type: 'string' },
        resolution: { type: 'string', enum: ['720p', '1080p', '4k'] },
        fps: { type: 'number' },
        format: { type: 'string', enum: ['mp4', 'webm', 'mov', 'png-seq'] },
        codec: { type: 'string', enum: ['h264', 'h265', 'av1', 'vp9', 'prores422', 'prores4444', 'h264_nvenc', 'hevc_nvenc', 'av1_nvenc'] },
      },
      required: ['outputPath'],
    },
  },
  // Outils v5
  {
    name: 'inspect_viewport',
    description: 'Capture un screenshot PNG base64 du viewport actif (canvas, studio3d, shader, physics, scene, playtest) pour inspection visuelle IA.',
    inputSchema: {
      type: 'object',
      properties: {
        target: { type: 'string', enum: ['canvas', 'studio3d', 'shader', 'physics', 'scene', 'playtest', 'mocap', 'ai', 'compositor', 'fluid', 'daw', 'paint', 'storyboard'] },
        scale: { type: 'number' },
      },
    },
  },
  {
    name: 'studio_3d_to_2d',
    description: 'Pilote le pont 3D → 2D (choisir mesh procédural, angle/caméra, cel-shading, outline, ou lancer un baking 4/8/16 directions).',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['configure', 'bake_multidir'] },
        meshPreset: { type: 'string', enum: ['mannequin', 'sword', 'crate', 'crystal', 'spaceship', 'pillar'] },
        cameraPreset: { type: 'string', enum: ['side', 'threeQuarter', 'isometric', 'topDown', 'front'] },
        renderStyle: { type: 'string', enum: ['pixel', 'cel', 'flat'] },
        directions: { type: 'number', enum: [1, 4, 8, 16] },
        resolution: { type: 'number' },
        outlineEnabled: { type: 'boolean' },
      },
      required: ['action'],
    },
  },
  {
    name: 'manage_shader_graph',
    description: 'Contrôle le Shader Graph Nodal 2D (load_preset, add_node, connect, compile_glsl, export_code).',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['load_preset', 'add_node', 'connect', 'compile_glsl', 'export_code'] },
        preset: { type: 'string', enum: ['fire', 'water', 'portal', 'ice', 'teleport', 'wind'] },
        nodeKind: { type: 'string' },
        fromNode: { type: 'string' },
        fromPort: { type: 'string' },
        toNode: { type: 'string' },
        toPort: { type: 'string' },
        target: { type: 'string', enum: ['glsl', 'godot', 'unity', 'pygame'] },
      },
      required: ['action'],
    },
  },
  {
    name: 'manage_physics_2d',
    description: 'Configure la physique 2D temps réel (add_chain, set_env, bake_frames) : capes Verlet, gravité, vent, ressorts.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['add_chain', 'set_env', 'bake_frames', 'reset'] },
        chainKind: { type: 'string', enum: ['cape', 'scarf', 'hair', 'tail', 'rope', 'chain'] },
        name: { type: 'string' },
        gravityY: { type: 'number' },
        windX: { type: 'number' },
        frames: { type: 'number' },
      },
      required: ['action'],
    },
  },
  {
    name: 'manage_gi_lighting',
    description: 'Configure l’éclairage global 2D, les ombres raycastées, God Rays, brouillard, occluders/émissifs et le cycle Jour/Nuit.',
    inputSchema: {
      type: 'object',
      properties: {
        enabled: { type: 'boolean' },
        raycastShadows: { type: 'boolean' },
        giBounceEnabled: { type: 'boolean' },
        giIntensity: { type: 'number' },
        godRaysEnabled: { type: 'boolean' },
        fogDensity: { type: 'number' },
        timeOfDay: { type: 'number', description: 'Heure 0..24 (6=aube, 12=midi, 18.5=crépuscule, 23=nuit)' },
        trackId: { type: 'string' },
        isOccluder: { type: 'boolean' },
        isEmissive: { type: 'boolean' },
      },
    },
  },
  {
    name: 'manage_level_playtest',
    description: 'Génère/édite un niveau Auto-Tile 47-Blob dans Monde & Playtest (paint_rect, add_entity, set_mode, export_tiled, export_ldtk).',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['paint_rect', 'add_entity', 'set_mode', 'export_tiled', 'export_ldtk', 'reset'] },
        x: { type: 'number' },
        y: { type: 'number' },
        w: { type: 'number' },
        h: { type: 'number' },
        tileVal: { type: 'number' },
        entityKind: { type: 'string', enum: ['spawn', 'platform', 'light', 'coin', 'hazard', 'decor'] },
        name: { type: 'string' },
        playtestMode: { type: 'string', enum: ['platformer', 'topdown'] },
      },
      required: ['action'],
    },
  },
  {
    name: 'manage_sfx_lab',
    description: 'Génère un bruitage procédural (sword, laser, explosion, jump, footstep_stone, coin, hit, ui_click, ambient_wind), crée des variations ou attache un Sound Marker sur une frame.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['create_preset', 'mutate', 'attach_frame', 'list'] },
        preset: { type: 'string', enum: ['sword', 'laser', 'explosion', 'jump', 'footstep_stone', 'footstep_grass', 'coin', 'hit', 'ui_click', 'ambient_wind'] },
        sfxId: { type: 'string' },
        frameIndex: { type: 'number' },
      },
      required: ['action'],
    },
  },
  {
    name: 'manage_collab',
    description: 'Pilote la collaboration temps réel LAN (status, host, stop, chat).',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['status', 'host', 'stop', 'chat'] },
        port: { type: 'number' },
        message: { type: 'string' },
      },
      required: ['action'],
    },
  },
  ...require('./mcp-tools-v3.cjs'),
  ...require('./mcp-tools-v4.cjs'),
  ...require('./mcp-tools-v5.cjs'),
];

function createMcpServer({ onToolCall, onLog }) {
  let server = null;
  let running = false;
  let activePort = 43210;

  const log = (level, tool, summary, durationMs) => {
    onLog?.({
      id: crypto.randomUUID(),
      timestamp: Date.now(),
      level,
      tool,
      summary,
      durationMs,
    });
  };

  function setCors(res) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept, Mcp-Session-Id');
  }

  function sendJson(res, status, obj) {
    setCors(res);
    const body = JSON.stringify(obj);
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(body),
    });
    res.end(body);
  }

  async function handleRpc(msg) {
    const id = msg.id !== undefined ? msg.id : null;
    const method = msg.method;
    const params = msg.params || {};

    // Notifications (no id)
    if (method === 'notifications/initialized' || method === 'notifications/cancelled') {
      return { notification: true };
    }

    if (method === 'initialize') {
      log('info', 'initialize', `Client MCP connecté (${params.clientInfo?.name || 'inconnu'})`);
      return {
        response: {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: PROTOCOL_VERSION,
            serverInfo: {
              name: 'kroma2d-studio',
              version: require('../package.json').version,
            },
            capabilities: {
              tools: { listChanged: true },
            },
          },
        },
      };
    }

    if (method === 'ping') {
      return { response: { jsonrpc: '2.0', id, result: {} } };
    }

    if (method === 'tools/list') {
      return {
        response: {
          jsonrpc: '2.0',
          id,
          result: { tools: MCP_TOOLS },
        },
      };
    }

    if (method === 'tools/call') {
      const toolName = params.name;
      const toolArgs = params.arguments || {};
      const t0 = Date.now();
      try {
        const result = await onToolCall(toolName, toolArgs);
        const dt = Date.now() - t0;
        const firstText = result?.content?.find((c) => c.type === 'text')?.text || 'OK';
        log(result?.isError ? 'error' : 'ok', toolName, firstText.slice(0, 140), dt);
        return {
          response: {
            jsonrpc: '2.0',
            id,
            result: result || { content: [{ type: 'text', text: 'OK' }] },
          },
        };
      } catch (err) {
        const dt = Date.now() - t0;
        const errMsg = String(err?.message || err);
        log('error', toolName, errMsg, dt);
        return {
          response: {
            jsonrpc: '2.0',
            id,
            result: {
              content: [{ type: 'text', text: `Erreur outil ${toolName}: ${errMsg}` }],
              isError: true,
            },
          },
        };
      }
    }

    return {
      response: {
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Méthode MCP inconnue: ${method}` },
      },
    };
  }

  function tryListen(port) {
    return new Promise((resolve, reject) => {
      const srv = http.createServer(async (req, res) => {
        // Un site web ouvert dans un navigateur ne doit jamais pouvoir piloter l'application : seules les pages locales passent.
        const origin = req.headers.origin, host = String(req.headers.host || '').replace(/:\d+$/, '');
        if ((origin && !/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin)) || !['localhost', '127.0.0.1', '[::1]'].includes(host)) { res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Origine refusée'); return; }
        setCors(res);
        if (req.method === 'OPTIONS') {
          res.writeHead(204);
          res.end();
          return;
        }

        const urlPath = (req.url || '/').split('?')[0];

        if (req.method === 'GET' && urlPath === '/health') {
          sendJson(res, 200, {
            ok: true,
            name: 'kroma2d-studio',
            version: require('../package.json').version,
            protocolVersion: PROTOCOL_VERSION,
            port: activePort,
            url: `http://127.0.0.1:${activePort}/mcp`,
            tools: MCP_TOOLS.length,
          });
          return;
        }

        if (urlPath !== '/mcp') {
          sendJson(res, 404, { error: 'Not Found' });
          return;
        }

        if (req.method === 'GET') {
          // Streamable HTTP optional SSE endpoint - return 405 cleanly if client just probes
          sendJson(res, 200, {
            ok: true,
            transport: 'streamable-http',
            endpoint: `http://127.0.0.1:${activePort}/mcp`,
          });
          return;
        }

        if (req.method === 'DELETE') {
          res.writeHead(204);
          res.end();
          return;
        }

        if (req.method === 'POST') {
          let raw = '';
          req.on('data', (chunk) => {
            raw += chunk.toString('utf8');
            if (raw.length > 10 * 1024 * 1024) {
              req.destroy();
            }
          });
          req.on('end', async () => {
            let parsed;
            try {
              parsed = JSON.parse(raw || '{}');
            } catch {
              sendJson(res, 400, {
                jsonrpc: '2.0',
                id: null,
                error: { code: -32700, message: 'JSON invalide' },
              });
              return;
            }

            if (Array.isArray(parsed)) {
              const responses = [];
              for (const item of parsed) {
                const out = await handleRpc(item);
                if (out.response) responses.push(out.response);
              }
              if (responses.length === 0) {
                res.writeHead(202);
                res.end();
              } else {
                sendJson(res, 200, responses);
              }
              return;
            }

            const out = await handleRpc(parsed);
            if (out.notification) {
              res.writeHead(202);
              res.end();
              return;
            }
            sendJson(res, 200, out.response);
          });
          return;
        }

        sendJson(res, 405, { error: 'Method Not Allowed' });
      });

      srv.once('error', (err) => reject(err));
      srv.listen(port, '127.0.0.1', () => {
        resolve(srv);
      });
    });
  }

  async function start(preferredPort = 43210) {
    if (running) return getState();
    const startPort = Math.max(1024, Math.min(65535, Math.round(preferredPort)));
    let lastErr = null;
    for (let p = startPort; p <= startPort + 15; p++) {
      try {
        server = await tryListen(p);
        activePort = p;
        running = true;
        log('ok', 'server', `Serveur MCP démarré sur http://127.0.0.1:${activePort}/mcp`);
        return { ok: true, ...getState() };
      } catch (err) {
        lastErr = err;
        if (err.code !== 'EADDRINUSE') break;
      }
    }
    return {
      ok: false,
      error: lastErr ? String(lastErr.message || lastErr) : 'Port indisponible',
      ...getState(),
    };
  }

  function stop() {
    return new Promise((resolve) => {
      if (!server || !running) {
        running = false;
        resolve(getState());
        return;
      }
      const s = server;
      server = null;
      running = false;
      s.close(() => {
        log('info', 'server', 'Serveur MCP arrêté');
        resolve(getState());
      });
      // Force close idle keep-alive sockets quickly
      if (typeof s.closeAllConnections === 'function') s.closeAllConnections();
    });
  }

  function getState() {
    return {
      running,
      port: activePort,
      url: `http://127.0.0.1:${activePort}/mcp`,
      toolCount: MCP_TOOLS.length,
    };
  }

  return { start, stop, getState, tools: MCP_TOOLS };
}

module.exports = { createMcpServer, MCP_TOOLS, PROTOCOL_VERSION };
