import React from 'react';

const P = ({ d, size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);

const PATHS = {
  cpu: 'M6 6h12v12H6z M9 2v4 M15 2v4 M9 18v4 M15 18v4 M2 9h4 M2 15h4 M18 9h4 M18 15h4',
  gpu: 'M3 7h18v10H3z M7 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0 M15 10v4 M18 12h.01',
  ram: 'M3 8h18v8H3z M6 8v8 M10 8v8 M14 8v8 M18 8v8 M7 16v3 M17 16v3',
  temp: 'M10 14V5a2 2 0 1 1 4 0v9a4 4 0 1 1 -4 0z M12 9v6',
  net: 'M7 17V7 M7 7l-3 3 M7 7l3 3 M17 7v10 M17 17l-3 -3 M17 17l3 -3',
  clock: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0 -18z M12 7v5l3 2',
  disk: 'M4 6h16v12H4z M7 12h.01 M11 12h6',
  up: 'M12 19V5 M6 11l6 -6l6 6',
  down: 'M12 5v14 M6 13l6 6l6 -6',
  dash: 'M4 4h7v7H4z M13 4h7v4h-7z M13 10h7v10h-7z M4 13h7v7H4z',
  sliders: 'M4 7h10 M18 7h2 M4 17h2 M10 17h10 M16 5v4 M8 15v4',
  gear: 'M12 9a3 3 0 1 0 0 6a3 3 0 0 0 0 -6z M12 2v3 M12 19v3 M4.2 4.2l2.1 2.1 M17.7 17.7l2.1 2.1 M2 12h3 M19 12h3 M4.2 19.8l2.1 -2.1 M17.7 6.3l2.1 -2.1',
  plus: 'M12 5v14 M5 12h14',
  minus: 'M5 12h14',
  check: 'M5 12l5 5l9 -10',
  trash: 'M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1 -13',
  chevronUp: 'M6 15l6 -6l6 6',
  chevronDown: 'M6 9l6 6l6 -6',
  sun: 'M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0 -8z M12 2v2 M12 20v2 M2 12h2 M20 12h2 M4.9 4.9l1.4 1.4 M17.7 17.7l1.4 1.4 M4.9 19.1l1.4 -1.4 M17.7 6.3l1.4 -1.4',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z',
  wifi: 'M2 8.5a15 15 0 0 1 20 0 M5 12.5a10 10 0 0 1 14 0 M8.5 16a5 5 0 0 1 7 0 M12 19.5h.01',
  refresh: 'M20 11a8 8 0 0 0 -14.9 -3 M4 4v4h4 M4 13a8 8 0 0 0 14.9 3 M20 20v-4h-4',
  expand: 'M9 4H4v5 M15 4h5v5 M9 20H4v-5 M15 20h5v-5',
  compress: 'M4 9h5V4 M20 9h-5V4 M4 15h5v5 M20 15h-5v5',
  download: 'M12 4v12 M6 11l6 6l6 -6 M4 20h16',
  fan: 'M3 8h11a3 3 0 1 0 -3 -3 M3 12h15a3 3 0 1 1 -3 3 M3 16h8',
  music: 'M9 18V5l12 -2v13 M9 18a3 3 0 1 1 -6 0a3 3 0 0 1 6 0 M21 16a3 3 0 1 1 -6 0a3 3 0 0 1 6 0',
  play: 'M7 4l13 8l-13 8z',
  pause: 'M8 5v14 M16 5v14',
  prev: 'M19 20L9 12l10 -8v16 M5 5v14',
  next: 'M5 4l10 8l-10 8z M19 5v14',
  volume: 'M11 5L6 9H2v6h4l5 4V5z M15.5 8.5a5 5 0 0 1 0 7 M18.4 5.6a9 9 0 0 1 0 12.8',
  volumeLow: 'M11 5L6 9H2v6h4l5 4V5z M15.5 8.5a5 5 0 0 1 0 7',
  mute: 'M11 5L6 9H2v6h4l5 4V5z M22 9l-5 6 M17 9l5 6',
  lock: 'M5 11h14v10H5z M8 11V7a4 4 0 0 1 8 0v4',
  power: 'M18.36 6.64a9 9 0 1 1 -12.73 0 M12 2v10',
};

export function Icon({ name, size }) {
  return <P d={PATHS[name] || PATHS.dash} size={size} />;
}

export function formatRate(bytesPerSec) {
  if (bytesPerSec == null) return '--';
  if (bytesPerSec < 1024) return `${Math.round(bytesPerSec)} o/s`;
  if (bytesPerSec < 1048576) return `${(bytesPerSec / 1024).toFixed(1)} Ko/s`;
  return `${(bytesPerSec / 1048576).toFixed(1)} Mo/s`;
}

export function tempColor(t) {
  if (t == null) return '#7d8799';
  if (t < 55) return '#2ec4a6';
  if (t < 75) return '#f5b84a';
  if (t < 88) return '#ff9f43';
  return '#ff6b6b';
}

export const WIDGET_CATALOG = {
  cpu: {
    label: 'Processeur',
    icon: 'cpu',
    unit: '%',
    max: 100,
    color: '#4f8cff',
    get: (s) => s.cpu.usage,
    format: (v) => Math.round(v),
    sub: (s) => (s.cpu.cores ? `${s.cpu.cores} cœurs${s.cpu.speed ? ` · ${s.cpu.speed.toFixed(1)} GHz` : ''}` : ''),
  },
  gpu: {
    label: 'Carte graphique',
    icon: 'gpu',
    unit: '%',
    max: 100,
    color: '#a06bff',
    get: (s) => s.gpu.usage,
    format: (v) => Math.round(v),
    sub: (s) => s.gpu.model,
  },
  ram: {
    label: 'Mémoire vive',
    icon: 'ram',
    unit: '%',
    max: 100,
    color: '#2ec4a6',
    get: (s) => s.ram.usage,
    format: (v) => Math.round(v),
    sub: (s) => (s.ram.used != null && s.ram.total ? `${(s.ram.used / 1073741824).toFixed(1)} / ${(s.ram.total / 1073741824).toFixed(1)} Go` : ''),
  },
  cpuTemp: {
    label: 'Temp. processeur',
    icon: 'temp',
    unit: '°C',
    max: 100,
    color: '#ff9f43',
    get: (s) => s.cpu.temp,
    format: (v) => Math.round(v),
    sub: () => '',
  },
  gpuTemp: {
    label: 'Temp. graphique',
    icon: 'temp',
    unit: '°C',
    max: 100,
    color: '#ff6b6b',
    get: (s) => s.gpu.temp,
    format: (v) => Math.round(v),
    sub: (s) => s.gpu.model,
  },
  temps: {
    label: 'Températures',
    icon: 'temp',
    unit: '',
    max: null,
    color: '#ff9f43',
    custom: 'temps',
    defaultWide: true,
    get: (s) => s.cpu.temp ?? s.gpu.temp,
    format: (v) => Math.round(v),
    sub: () => '',
  },
  music: {
    label: 'Musique',
    icon: 'music',
    unit: '',
    max: null,
    color: '#f472b6',
    custom: 'music',
    defaultWide: true,
    get: () => null,
    format: (v) => String(v),
    sub: () => '',
  },
  clock: {
    label: 'Horloge',
    icon: 'clock',
    unit: '',
    max: null,
    color: '#38bdf8',
    custom: 'clock',
    get: () => null,
    format: (v) => String(v),
    sub: () => '',
  },
  controls: {
    label: 'Contrôles du PC',
    icon: 'power',
    unit: '',
    max: null,
    color: '#2ec4a6',
    custom: 'controls',
    defaultWide: true,
    get: () => null,
    format: (v) => String(v),
    sub: () => '',
  },
  netDown: {
    label: 'Réception réseau',
    icon: 'down',
    unit: '',
    max: null,
    color: '#38bdf8',
    get: (s) => s.net.rx,
    format: formatRate,
    sub: () => 'Débit descendant',
  },
  netUp: {
    label: 'Envoi réseau',
    icon: 'up',
    unit: '',
    max: null,
    color: '#f472b6',
    get: (s) => s.net.tx,
    format: formatRate,
    sub: () => 'Débit montant',
  },
  gpuFan: {
    label: 'Ventilateur GPU',
    icon: 'fan',
    unit: '%',
    max: 100,
    color: '#38bdf8',
    get: (s) => s.gpu.fan,
    format: (v) => Math.round(v),
    sub: (s) => s.gpu.model || '',
  },
  gpuMem: {
    label: 'Mémoire GPU',
    icon: 'gpu',
    unit: '%',
    max: 100,
    color: '#8b7bff',
    get: (s) => (s.gpu.memUsed != null && s.gpu.memTotal > 0 ? (s.gpu.memUsed / s.gpu.memTotal) * 100 : null),
    format: (v) => Math.round(v),
    sub: (s) => (s.gpu.memUsed != null && s.gpu.memTotal ? `${(s.gpu.memUsed / 1024).toFixed(1)} / ${(s.gpu.memTotal / 1024).toFixed(1)} Go` : ''),
  },
  disk: {
    label: 'Disque système',
    icon: 'disk',
    unit: '%',
    max: 100,
    color: '#facc15',
    get: (s) => s.disk.usage,
    format: (v) => Math.round(v),
    sub: (s) => (s.disk.used != null && s.disk.size ? `${(s.disk.used / 1073741824).toFixed(0)} / ${(s.disk.size / 1073741824).toFixed(0)} Go` : ''),
  },
};

// Taille par defaut d'un widget quand on l'ajoute (les cartes a contenu riche sont larges).
export function defaultWide(type) {
  return !!WIDGET_CATALOG[type]?.defaultWide;
}

export const DEFAULT_WIDGETS = [
  { id: 'w1', type: 'cpu', wide: false },
  { id: 'w2', type: 'gpu', wide: false },
  { id: 'w3', type: 'ram', wide: false },
  { id: 'w4', type: 'cpuTemp', wide: false },
  { id: 'w5', type: 'gpuTemp', wide: false },
  { id: 'w6', type: 'temps', wide: true },
  { id: 'w7', type: 'netDown', wide: true },
];

// Valeurs vides utilisees avant l'arrivee des donnees reelles du PC.
export function makeEmptyStats() {
  return {
    time: null,
    hostname: '',
    platform: '',
    uptime: null,
    cpu: { usage: null, temp: null, tempMax: null, cores: null, speed: null },
    ram: { usage: null, used: null, total: null },
    gpu: { model: '', usage: null, temp: null, fan: null, memUsed: null, memTotal: null },
    net: { rx: null, tx: null },
    disk: { usage: null, used: null, size: null },
    media: null,
  };
}

// Morceaux de demonstration du widget Musique (mode demo uniquement).
const DEMO_TRACKS = [
  { title: 'Nuit étoilée', artist: 'Démo Sonore', album: 'Mode démo', app: 'Démo', duration: 214 },
  { title: 'Route sans fin', artist: 'Les Tests', album: 'Mode démo', app: 'Démo', duration: 188 },
];

export function demoMedia(t) {
  const loop = DEMO_TRACKS.reduce((a, x) => a + x.duration, 0);
  let pos = (t / 1000) % loop;
  let track = DEMO_TRACKS[0];
  for (const tr of DEMO_TRACKS) {
    if (pos < tr.duration) {
      track = tr;
      break;
    }
    pos -= tr.duration;
  }
  return {
    status: 'playing',
    title: track.title,
    artist: track.artist,
    album: track.album,
    app: track.app,
    position: Math.round(pos * 10) / 10,
    duration: track.duration,
    artHash: '',
  };
}

export function makeDemoStats(t) {
  const wave = (period, phase = 0) => (Math.sin(t / period + phase) + 1) / 2;
  const jitter = (amp) => Math.sin(t * 7.13 + amp * 31) * amp;
  const cpu = Math.max(4, Math.min(96, 28 + wave(9000) * 40 + jitter(6)));
  const gpu = Math.max(2, Math.min(99, 45 + wave(13000, 1.3) * 42 + jitter(5)));
  const ram = 52 + wave(41000, 0.6) * 12;
  const netRx = Math.max(0, (1.4 + wave(5200, 2) * 3.8 + jitter(0.7)) * 1048576);
  const netTx = Math.max(0, (0.25 + wave(7300, 0.4) * 0.9 + jitter(0.15)) * 1048576);
  const cpuTemp = 44 + cpu * 0.42;
  const gpuTemp = 40 + gpu * 0.48;
  return {
    time: Date.now(),
    hostname: 'PC-DEMO',
    platform: 'Windows 11',
    uptime: 3 * 3600 + Math.floor(Date.now() / 1000) % 86400,
    cpu: { usage: cpu, temp: cpuTemp, tempMax: cpuTemp + 6, cores: 12, speed: 3.8 + wave(20000) * 0.7 },
    ram: { usage: ram, used: (ram / 100) * 32 * 1073741824, total: 32 * 1073741824 },
    gpu: { model: 'RTX 4070 (démo)', usage: gpu, temp: gpuTemp, fan: 35 + wave(16000, 0.8) * 25, memUsed: 1800 + wave(21000, 0.8) * 2400, memTotal: 12288 },
    net: { rx: netRx, tx: netTx },
    disk: { usage: 63.4, used: 634 * 1073741824, size: 1000 * 1073741824 },
    media: demoMedia(t),
  };
}
