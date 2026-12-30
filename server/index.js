import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import si from 'systeminformation';
import pkg from '../package.json' with { type: 'json' };
import { isAllowedCommandOrigin } from './origin.js';
import { createUsbBridge } from './usb-bridge.js';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.resolve(__dirname, '../dist');
const EXTRA_TEMPS_SCRIPT = path.join(__dirname, 'read-extra-temps.ps1');
const MEDIA_SCRIPT = path.join(__dirname, 'media-watch.ps1');
const CONTROL_SCRIPT = path.join(__dirname, 'pc-control.ps1');
const SERVER_VERSION = pkg.version;
const PORT = Number(process.env.PORT) || 45800;
const LAYOUT_FILE = process.env.PITIK_LAYOUT_FILE || path.join(__dirname, 'layout.json');
const MAX_LAYOUT_WIDGETS = 40;
const PARENT_PID = Number(process.env.PITIK_PARENT_PID) || 0;
// Adresses de ce PC : seules les pages servies par le PC et l'application Android
// (origine http://localhost) peuvent envoyer des commandes au PC.
const LOCAL_HOSTS = new Set();
for (const list of Object.values(os.networkInterfaces())) {
  for (const i of list || []) {
    if (i && i.address) LOCAL_HOSTS.add(String(i.address).toLowerCase());
  }
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
};

const httpServer = http.createServer((req, res) => {
  let urlPath;
  let query;
  try {
    const u = new URL(req.url, 'http://x');
    urlPath = decodeURIComponent(u.pathname);
    query = u.searchParams;
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Requete invalide');
    return;
  }
  // Pochette de la musique en cours (image envoyee par le telephone ou le navigateur).
  if (urlPath === '/api/media/art') {
    const v = query.get('v') || '';
    const art = mediaArt;
    if (!art.data || (v && v !== art.hash)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end('Aucune pochette');
      return;
    }
    res.writeHead(200, {
      'Content-Type': art.mime,
      'Content-Length': art.data.length,
      'Cache-Control': v ? 'public, max-age=86400, immutable' : 'no-cache',
    });
    res.end(art.data);
    return;
  }
  if (!fs.existsSync(DIST)) {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end("Serveur Pitikapp actif. Lancez \"npm run build\" pour aussi servir l'interface web.");
    return;
  }
  let file = path.join(DIST, urlPath === '/' ? 'index.html' : urlPath);
  if (!file.startsWith(DIST)) {
    res.writeHead(403);
    res.end();
    return;
  }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, 'index.html');
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

const wss = new WebSocketServer({ server: httpServer });

// ---------- Musique en cours (Windows GSMTC) ----------
// Un script PowerShell tourne en fond et envoie l'etat de la lecture (titre, artiste,
// position, duree, pochette). Le telephone l'affiche et peut piloter la lecture.
function emptyMedia() {
  return { status: 'none', title: '', artist: '', album: '', app: '', position: 0, duration: 0, artHash: '' };
}
let lastMedia = emptyMedia();
let mediaArt = { hash: '', mime: 'image/jpeg', data: null };
let mediaProc = null;
let mediaLastLineAt = 0;
let mediaWarned = false;
let shuttingDown = false;

function applyMediaLine(line) {
  let m;
  try {
    m = JSON.parse(line);
  } catch {
    return;
  }
  if (!m || m.type !== 'media') return;
  const str = (v) => (typeof v === 'string' ? v.slice(0, 200) : '');
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
  const status = m.status === 'playing' || m.status === 'paused' || m.status === 'stopped' ? m.status : 'none';
  const artHash = typeof m.artHash === 'string' ? m.artHash.replace(/[^a-f0-9]/gi, '').toLowerCase().slice(0, 64) : '';
  // La pochette n'arrive qu'au changement de morceau (base64) : on la garde en memoire.
  if (typeof m.artBase64 === 'string' && artHash && artHash !== mediaArt.hash && m.artBase64.length <= 3000000) {
    try {
      const data = Buffer.from(m.artBase64, 'base64');
      if (data.length > 0 && data.length <= 2200000) {
        const declared = typeof m.artMime === 'string' ? m.artMime.toLowerCase() : '';
        let mime = 'image/jpeg';
        if (declared === 'image/png' || data[0] === 0x89) mime = 'image/png';
        else if (declared === 'image/webp') mime = 'image/webp';
        else if (declared === 'image/gif') mime = 'image/gif';
        mediaArt = { hash: artHash, mime, data };
      }
    } catch {}
  }
  lastMedia = {
    status,
    title: status === 'none' ? '' : str(m.title),
    artist: status === 'none' ? '' : str(m.artist),
    album: status === 'none' ? '' : str(m.album),
    app: status === 'none' ? '' : str(m.app).replace('Lecteur multimedia', 'Lecteur multimédia'),
    position: status === 'none' ? 0 : Math.round(num(m.position) * 10) / 10,
    duration: status === 'none' ? 0 : Math.round(num(m.duration) * 10) / 10,
    artHash: status === 'none' ? '' : artHash,
  };
  if (status === 'none' && mediaArt.data) mediaArt = { hash: '', mime: 'image/jpeg', data: null };
}

function startMediaWatch() {
  if (process.platform !== 'win32' || shuttingDown) return;
  let child;
  try {
    child = spawn(
      'powershell.exe',
      ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', MEDIA_SCRIPT, '-ParentPid', String(process.pid)],
      { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }
    );
  } catch {
    setTimeout(startMediaWatch, 15000);
    return;
  }
  mediaProc = child;
  mediaLastLineAt = Date.now();
  const rl = readline.createInterface({ input: child.stdout });
  rl.on('line', (line) => {
    mediaLastLineAt = Date.now();
    applyMediaLine(line);
  });
  child.stderr.on('data', (d) => {
    const text = String(d).trim();
    if (text && !mediaWarned) {
      mediaWarned = true;
      console.error('Musique : ' + text.slice(0, 300));
    }
  });
  const onDone = () => {
    if (mediaProc !== child) return;
    mediaProc = null;
    lastMedia = emptyMedia();
    mediaArt = { hash: '', mime: 'image/jpeg', data: null };
    if (!shuttingDown) setTimeout(startMediaWatch, 15000);
  };
  child.on('exit', onDone);
  child.on('error', onDone);
}

// Commandes envoyees par le telephone (musique, volume, verrouillage, veille, extinction).
// Liste fixe : tout autre nom est ignore. "repeat" = nombre de crans de volume (6 %).
const PC_COMMANDS = {
  playpause: { repeat: 0 },
  next: { repeat: 0 },
  prev: { repeat: 0 },
  stop: { repeat: 0 },
  volup: { repeat: 3 },
  voldown: { repeat: 3 },
  mute: { repeat: 0 },
  lock: { repeat: 0 },
  sleep: { repeat: 0 },
  restart: { repeat: 0 },
  shutdown: { repeat: 0 },
};
let lastCommandAt = 0;

function handleCommand(msg) {
  if (process.platform !== 'win32') return;
  const action = typeof msg.action === 'string' ? msg.action : '';
  const cmd = Object.prototype.hasOwnProperty.call(PC_COMMANDS, action) ? PC_COMMANDS[action] : null;
  if (!cmd) return;
  const now = Date.now();
  if (now - lastCommandAt < 150) return;
  lastCommandAt = now;
  const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', CONTROL_SCRIPT, '-Action', action];
  if (cmd.repeat) args.push('-Repeat', String(cmd.repeat));
  execFile('powershell.exe', args, { timeout: 12000, windowsHide: true }, (err, stdout, stderr) => {
    if (err) console.error('Commande PC ' + action + ' : ' + String(stderr || err.message).trim().slice(0, 200));
  });
}

let lastGpu = { model: 'GPU', usage: null, temp: null, fan: null, memUsed: null, memTotal: null };
let lastNet = { rx: 0, tx: 0 };
let lastDisk = { usage: 0, used: 0, size: 0 };
let lastCpuTemp = { main: null, max: null };
let lastCpu = { usage: 0, cores: 0, speed: 0 };
let lastRam = { usage: 0, used: 0, total: 0 };
const staticInfo = { hostname: os.hostname(), platform: `${os.type()} ${os.release()}` };

function num(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
function positive(v) {
  const n = num(v);
  return n && n > 0 ? n : null;
}
function clamp(v) {
  return Number.isFinite(v) ? Math.min(100, Math.max(0, v)) : 0;
}
function cleanGpuName(s) {
  return String(s).replace(/^(NVIDIA|AMD|Intel)\s+/i, '').replace(/\s*\(.*?\)\s*$/, '').trim() || 'GPU';
}

// ---------- Temperature fallbacks (CPU via PowerShell/WMI, GPU via nvidia-smi) ----------
let tempFallbackOk = false;
let tempFallbackFails = 0;
let tempProbeNextAt = 0;
let nvidiaOk = false;
let nvidiaFails = 0;
const nvidiaInfo = { name: null, temp: null, fan: null, usage: null, memUsed: null, memTotal: null };

async function readTempFallback() {
  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', EXTRA_TEMPS_SCRIPT],
      { timeout: 8000, windowsHide: true }
    );
    const line = stdout.trim().split(/\r?\n/).filter(Boolean).pop();
    if (!line) return null;
    const data = JSON.parse(line);
    const cpu = positive(data.cpu);
    if (cpu == null) return null;
    return { cpu, max: positive(data.cpuMax) ?? cpu };
  } catch {
    return null;
  }
}

async function readNvidia() {
  try {
    const { stdout } = await execFileAsync(
      'nvidia-smi',
      ['--query-gpu=name,temperature.gpu,fan.speed,utilization.gpu,memory.used,memory.total', '--format=csv,noheader,nounits'],
      { timeout: 4000, windowsHide: true }
    );
    const first = stdout.trim().split(/\r?\n/)[0];
    if (!first) return null;
    const [name, temp, fan, usage, memUsed, memTotal] = first.split(',').map((x) => x.trim());
    const r = {
      name: name || null,
      temp: positive(temp),
      fan: num(fan),
      usage: num(usage),
      memUsed: num(memUsed),
      memTotal: positive(memTotal),
    };
    if (r.name == null && r.temp == null && r.fan == null && r.usage == null) return null;
    return r;
  } catch {
    return null;
  }
}

async function pollTempsFallback() {
  if (process.platform !== 'win32') return;
  const now = Date.now();
  if (now < tempProbeNextAt) return;
  const wasOk = tempFallbackOk;
  const r = await readTempFallback();
  if (r) {
    lastCpuTemp = { main: r.cpu, max: r.max };
    tempFallbackOk = true;
    tempFallbackFails = 0;
    tempProbeNextAt = 0;
    return;
  }
  if (wasOk) {
    tempFallbackFails += 1;
    if (tempFallbackFails >= 3) {
      tempFallbackOk = false;
      tempFallbackFails = 0;
      tempProbeNextAt = Date.now() + 60000;
    }
  } else {
    tempProbeNextAt = Date.now() + 60000; // nouvelle tentative dans 60 s
  }
}

async function pollNvidia() {
  if (!nvidiaOk) return;
  const r = await readNvidia();
  if (r) {
    nvidiaInfo.name = r.name ?? nvidiaInfo.name;
    nvidiaInfo.temp = r.temp;
    nvidiaInfo.fan = r.fan;
    nvidiaInfo.usage = r.usage;
    nvidiaInfo.memUsed = r.memUsed;
    nvidiaInfo.memTotal = r.memTotal ?? nvidiaInfo.memTotal;
    nvidiaFails = 0;
  } else if (++nvidiaFails >= 3) {
    nvidiaOk = false;
    nvidiaInfo.temp = null;
    nvidiaInfo.fan = null;
    nvidiaInfo.usage = null;
  }
}

// ---------- Stats collection ----------
let collecting = false;
async function collect() {
  if (collecting) return;
  collecting = true;
  try {
    await collectOnce();
  } finally {
    collecting = false;
  }
}

async function collectOnce() {
  const tasks = [
    si.currentLoad().then((l) => {
      lastCpu.usage = clamp(l.currentLoad);
      lastCpu.cores = l.cpus?.length || os.cpus().length;
    }).catch(() => {}),
    si.cpuTemperature().then((t) => {
      const main = positive(t.main);
      if (main != null) {
        lastCpuTemp = { main, max: positive(t.max) ?? main };
      }
    }).catch(() => {}),
    si.cpu().then((c) => {
      lastCpu.speed = num(c.speed) ?? lastCpu.speed;
    }).catch(() => {}),
    si.mem().then((m) => {
      lastRam = { usage: m.total ? (m.used / m.total) * 100 : 0, used: m.active ?? m.used, total: m.total };
    }).catch(() => {}),
    si.graphics().then((g) => {
      const controllers = g.controllers || [];
      const c = controllers.find((x) => positive(x.temperatureGpu) != null || x.vram > 0 || x.utilizationGpu != null) || controllers[0];
      const siModel = c && (c.model || c.name) ? cleanGpuName(c.model || c.name) : null;
      const nvModel = nvidiaInfo.name ? cleanGpuName(nvidiaInfo.name) : null;
      lastGpu = {
        model: (siModel && siModel !== 'GPU' ? siModel : null) || nvModel || lastGpu.model || 'GPU',
        usage: num(c?.utilizationGpu) ?? nvidiaInfo.usage ?? lastGpu.usage,
        temp: positive(c?.temperatureGpu) ?? nvidiaInfo.temp ?? lastGpu.temp,
        fan: num(c?.fanSpeed) ?? nvidiaInfo.fan ?? lastGpu.fan,
        memUsed: num(c?.memoryUsed) ?? num(c?.vramUsed) ?? nvidiaInfo.memUsed ?? lastGpu.memUsed,
        memTotal: num(c?.memoryTotal) ?? positive(c?.vram) ?? nvidiaInfo.memTotal ?? lastGpu.memTotal,
      };
    }).catch(() => {}),
    si.networkStats().then((n) => {
      const list = Array.isArray(n) ? n : [n];
      lastNet = {
        rx: list.reduce((a, x) => a + Math.max(0, x.rx_sec || 0), 0),
        tx: list.reduce((a, x) => a + Math.max(0, x.tx_sec || 0), 0),
      };
    }).catch(() => {}),
    si.fsSize().then((f) => {
      const d = (f || []).find((x) => /^[A-Z]:\\?$/.test(x.mount || '')) || (f || [])[0];
      if (d && d.size) lastDisk = { usage: (d.used / d.size) * 100, used: d.used, size: d.size };
    }).catch(() => {}),
  ];
  await Promise.all(tasks);
}

function payload() {
  // nvidia-smi sert de secours et accelere le premier affichage des valeurs GPU.
  const nvModel = nvidiaInfo.name ? cleanGpuName(nvidiaInfo.name) : null;
  const gpu = {
    model: (lastGpu.model && lastGpu.model !== 'GPU' ? lastGpu.model : null) || nvModel || lastGpu.model || 'GPU',
    usage: lastGpu.usage ?? nvidiaInfo.usage ?? null,
    temp: lastGpu.temp ?? nvidiaInfo.temp ?? null,
    fan: lastGpu.fan ?? nvidiaInfo.fan ?? null,
    memUsed: lastGpu.memUsed ?? nvidiaInfo.memUsed ?? null,
    memTotal: lastGpu.memTotal ?? nvidiaInfo.memTotal ?? null,
  };
  return JSON.stringify({
    type: 'stats',
    version: SERVER_VERSION,
    time: Date.now(),
    hostname: staticInfo.hostname,
    platform: staticInfo.platform,
    uptime: os.uptime(),
    cpu: { ...lastCpu, temp: lastCpuTemp.main, tempMax: lastCpuTemp.max },
    ram: lastRam,
    gpu,
    net: lastNet,
    disk: lastDisk,
    media: lastMedia,
  });
}

let firstCollectDone = false;
function broadcast() {
  const data = payload();
  for (const client of wss.clients) {
    if (client.readyState === 1) client.send(data);
  }
}

// ---------- Disposition des widgets partagee entre le PC et le telephone ----------
// Le navigateur du PC et l'application du telephone envoient ici chaque changement
// (ordre, taille, widgets affiches). Le serveur garde la derniere disposition et la
// renvoie a chaque appareil qui se connecte : le telephone se met ainsi a jour tout
// seul, sans etre touche.
let layoutRev = 0;
let layoutWidgets = null;

function sanitizeLayout(input) {
  if (!Array.isArray(input) || input.length > MAX_LAYOUT_WIDGETS) return null;
  const out = [];
  for (const w of input) {
    if (!w || typeof w !== 'object') return null;
    const type = typeof w.type === 'string' ? w.type.trim() : '';
    if (!/^[A-Za-z0-9_]{1,40}$/.test(type)) return null;
    const rawId = typeof w.id === 'string' ? w.id.trim().slice(0, 60) : '';
    out.push({ id: rawId || `w${out.length + 1}`, type, wide: !!w.wide });
  }
  return out;
}

function layoutPayload() {
  return JSON.stringify({ type: 'layout', rev: layoutRev, widgets: layoutWidgets });
}

function loadLayout() {
  try {
    const data = JSON.parse(fs.readFileSync(LAYOUT_FILE, 'utf8'));
    const widgets = sanitizeLayout(data && data.widgets);
    if (widgets == null) return;
    layoutWidgets = widgets;
    layoutRev = Number.isFinite(data.rev) ? data.rev : 0;
  } catch {}
}

function saveLayout() {
  try {
    const tmp = `${LAYOUT_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ rev: layoutRev, widgets: layoutWidgets }));
    fs.renameSync(tmp, LAYOUT_FILE);
  } catch (e) {
    console.error('Disposition des widgets non enregistree :', e.message);
  }
}

loadLayout();

wss.on('connection', (ws, req) => {
  const headers = req && req.headers ? req.headers : {};
  // Les commandes (extinction, verrouillage...) et la disposition de l'ecran ne sont
  // acceptees que des pages du PC et de l'application Android, pas d'une page web
  // ouverte sur un autre site (ni d'un script d'un autre appareil du reseau).
  const canCommand = isAllowedCommandOrigin(
    headers.origin,
    headers.host,
    LOCAL_HOSTS,
    req && req.socket ? req.socket.remoteAddress : ''
  );
  // Les valeurs ne sont envoyees qu'une fois la premiere lecture terminee (pas de valeurs vides).
  if (firstCollectDone) ws.send(payload());
  // Disposition actuelle : le client l'applique, ou envoie la sienne si elle est vide.
  if (ws.readyState === 1) ws.send(layoutPayload());
  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }
    if (!msg) return;
    if (msg.type === 'cmd') {
      if (canCommand) handleCommand(msg);
      return;
    }
    if (msg.type !== 'layout') return;
    if (!canCommand) return;
    const widgets = sanitizeLayout(msg.widgets);
    if (widgets == null) return;
    layoutWidgets = widgets;
    layoutRev = Date.now() > layoutRev ? Date.now() : layoutRev + 1;
    saveLayout();
    const data = layoutPayload();
    for (const client of wss.clients) {
      if (client.readyState === 1) client.send(data);
    }
  });
});

httpServer.listen(PORT, '0.0.0.0', () => {
  const addrs = Object.values(os.networkInterfaces())
    .flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => i.address);
  console.log(`Pitikapp Rea - serveur v${SERVER_VERSION} sur le port ${PORT}`);
  console.log(`Ordinateur : ${staticInfo.hostname}`);
  for (const a of addrs) console.log(`Adresse a saisir dans l'appli : ${a}:${PORT}`);
  console.log(`Interface web : http://${addrs[0] || 'localhost'}:${PORT}`);
});

// Pont USB : ouvre 127.0.0.1:PORT sur le telephone relie par le cable (adb reverse).
// Remis en place tout seul au branchement, au reveil du PC ou apres un redemarrage.
const usbBridge = createUsbBridge({ port: PORT, log: (line) => console.log(line) });
usbBridge.start();

// Lance par l'icone pres de l'horloge (server/tray.ps1) : si le processus de l'icone disparait,
// le serveur s'arrete aussi pour ne pas rester orphelin sur le port.
if (PARENT_PID) {
  setInterval(() => {
    try {
      process.kill(PARENT_PID, 0);
    } catch (e) {
      if (e && e.code === 'ESRCH') process.exit(0);
    }
  }, 5000);
}

startMediaWatch();
// Si le script de la musique ne repond plus (plus de ligne depuis 20 s), on le relance.
setInterval(() => {
  if (mediaProc && Date.now() - mediaLastLineAt > 20000) {
    try {
      mediaProc.kill();
    } catch {}
  }
}, 10000);
process.on('exit', () => {
  shuttingDown = true;
  try { usbBridge.stop(); } catch {}
  try {
    if (mediaProc) mediaProc.kill();
  } catch {}
});

await collect();
firstCollectDone = true;
broadcast();
setInterval(() => { collect(); }, 1000);
setInterval(() => { pollNvidia(); }, 2000);
setInterval(() => { pollTempsFallback(); }, 5000);
setInterval(() => { broadcast(); }, 1000);

// Sondes de temperatures en arriere-plan : elles ne bloquent pas le demarrage du serveur.
Promise.all([readTempFallback(), readNvidia()]).then(([fbInit, nvInit]) => {
  if (fbInit) {
    tempFallbackOk = true;
    lastCpuTemp = { main: fbInit.cpu, max: fbInit.max };
  } else {
    tempProbeNextAt = Date.now() + 60000;
  }
  if (nvInit) {
    nvidiaOk = true;
    Object.assign(nvidiaInfo, nvInit);
  }
  const gpuTemp = nvidiaInfo.temp ?? lastGpu.temp;
  console.log(
    `Temperature CPU : ${lastCpuTemp.main != null ? lastCpuTemp.main + ' C' : 'non disponible (lancez start-server-admin.bat ou installez LibreHardwareMonitor)'}`
  );
  console.log(`Temperature GPU : ${gpuTemp != null ? gpuTemp + ' C' : 'non disponible'}`);
});
