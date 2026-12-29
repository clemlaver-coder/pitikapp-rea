import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Icon,
  WIDGET_CATALOG,
  DEFAULT_WIDGETS,
  defaultWide,
  makeDemoStats,
  makeEmptyStats,
  tempColor,
} from './widgets.jsx';
import { APP_VERSION, DEFAULT_UPDATE_REPO } from './config.js';
import { computeFit } from './fit.js';
import { checkForUpdate, cleanRepo, compareVersions, isValidRepo } from './updater.js';
import SetupWizard from './SetupWizard.jsx';

const DEFAULT_PORT = 45800;
const SLEEP_AFTER_MS = 4500;
// PC introuvable ou en veille : un nouvel essai de connexion demarre toutes les 15 s.
const RETRY_MS = 15000;
// Version minimale du serveur PC qui partage la disposition des widgets.
const SYNC_MIN_SERVER_VERSION = '1.4.0';
const LS = {
  theme: 'pitikapp.theme',
  widgets: 'pitikapp.widgets',
  address: 'pitikapp.address',
  brightness: 'pitikapp.brightness',
  repo: 'pitikapp.repo',
  autoUpdate: 'pitikapp.autoupdate',
  onboarded: 'pitikapp.onboarded',
};

// Une installation deja configuree avant l'assistant de depart se considere comme configuree.
function hasOnboarded() {
  try {
    const raw = localStorage.getItem(LS.onboarded);
    if (raw != null) return !!JSON.parse(raw);
    return !!JSON.parse(localStorage.getItem(LS.address) || '""');
  } catch {
    return false;
  }
}

function load(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v == null ? fallback : JSON.parse(v);
  } catch {
    return fallback;
  }
}
function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

function parseAddress(input) {
  let s = (input || '').trim().replace(/^wss?:\/\//i, '').replace(/\/.*$/, '');
  if (!s) return null;
  if (!/:\d+$/.test(s)) s += `:${DEFAULT_PORT}`;
  return s;
}

// Nettoie une liste de widgets venue d'un autre appareil (PC ou telephone).
// Renvoie null si la liste ne contient aucun widget connu.
function sanitizeWidgets(input) {
  if (!Array.isArray(input)) return null;
  const out = [];
  const seenTypes = new Set();
  const seenIds = new Set();
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue;
    const type = String(raw.type || '');
    if (!WIDGET_CATALOG[type] || seenTypes.has(type)) continue;
    let id = typeof raw.id === 'string' ? raw.id.slice(0, 60) : '';
    if (!id || seenIds.has(id)) id = `w${Date.now()}${out.length}`;
    seenIds.add(id);
    seenTypes.add(type);
    out.push({ id, type, wide: !!raw.wide });
    if (out.length >= 40) break;
  }
  if (input.length > 0 && out.length === 0) return null;
  return out;
}

// Meme ordre, memes widgets et memes tailles (les identifiants internes n'importent pas).
function sameWidgets(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].type !== b[i].type || !!a[i].wide !== !!b[i].wide) return false;
  }
  return true;
}

function widgetPercent(def, value) {
  if (value == null) return 0;
  if (def.max) return Math.min(100, Math.max(0, (value / def.max) * 100));
  return Math.min(100, (value / 1048576) * 10);
}

// Texte de la valeur en direct d'un widget (vraie valeur du PC, ou valeur de démonstration).
function widgetLive(type, stats) {
  const def = WIDGET_CATALOG[type];
  if (!def) return { text: '--', color: 'var(--text-dim)', dim: true, def: null };
  if (def.custom === 'temps') {
    const c = stats.cpu.temp == null ? '--' : `${Math.round(stats.cpu.temp)} °C`;
    const g = stats.gpu.temp == null ? '--' : `${Math.round(stats.gpu.temp)} °C`;
    const none = stats.cpu.temp == null && stats.gpu.temp == null;
    return { text: `CPU ${c} · GPU ${g}`, color: '#ff9f43', dim: none, def };
  }
  if (def.custom === 'music') {
    const m = stats.media;
    const active = !!m && m.status !== 'none' && !!(m.title || m.artist);
    return active
      ? { text: m.title || m.artist, color: def.color, dim: false, def }
      : { text: 'Aucune lecture', color: 'var(--text-dim)', dim: true, def };
  }
  if (def.custom === 'clock') {
    const time = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    return { text: time, color: def.color, dim: false, def };
  }
  if (def.custom === 'controls') {
    return { text: 'Prêt', color: def.color, dim: false, def };
  }
  const raw = def.get(stats);
  const value = raw == null || Number.isNaN(raw) ? null : raw;
  if (value == null) return { text: '--', color: 'var(--text-dim)', dim: true, def };
  const text = def.format(value);
  const color = type === 'cpuTemp' || type === 'gpuTemp' ? tempColor(value) : def.color;
  return { text: def.unit ? `${text} ${def.unit}` : String(text), color, dim: false, def };
}

function getNative() {
  return typeof window !== 'undefined' && window.PitikNav ? window.PitikNav : null;
}

function openExternal(url) {
  if (!url) return;
  const n = getNative();
  if (n && n.openUrl) {
    try {
      n.openUrl(url);
      return;
    } catch {}
  }
  window.open(url, '_blank', 'noopener');
}

function Ring({ percent, color }) {
  const r = 22;
  const c = 2 * Math.PI * r;
  const off = c * (1 - Math.min(1, Math.max(0, percent / 100)));
  return (
    <svg className="ring" width="58" height="58" viewBox="0 0 58 58">
      <circle cx="29" cy="29" r={r} className="ring-bg" />
      <circle
        cx="29"
        cy="29"
        r={r}
        className="ring-fg"
        stroke={color}
        strokeDasharray={c}
        strokeDashoffset={off}
      />
    </svg>
  );
}

function Spark({ values, color }) {
  const pts = values.length ? values : [0];
  const max = Math.max(...pts, 1);
  const n = Math.max(pts.length - 1, 1);
  const coords = pts.map((v, i) => `${(i / n) * 100},${36 - (Math.min(v, max) / max) * 32 - 2}`);
  const area = `0,36 ${coords.join(' ')} 100,36`;
  return (
    <svg className="spark" viewBox="0 0 100 36" preserveAspectRatio="none">
      <polygon points={area} fill={color} opacity="0.12" />
      <polyline points={coords.join(' ')} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

function TempCard({ stats, widget }) {
  const tempRow = (key, label, value) => ({
    key,
    label,
    text: value == null ? '--' : `${Math.round(value)}°C`,
    color: tempColor(value),
    missing: value == null,
  });
  const rows = [
    tempRow('cpu', 'Processeur', stats.cpu.temp),
    tempRow('gpu', stats.gpu.model || 'Carte graphique', stats.gpu.temp),
  ];
  if (stats.cpu.tempMax != null && stats.cpu.temp != null && stats.cpu.tempMax > stats.cpu.temp + 0.5) {
    rows.push(tempRow('cpumax', 'Pic processeur', stats.cpu.tempMax));
  }
  if (stats.gpu.fan != null) {
    rows.push({ key: 'fan', label: 'Ventilateur graphique', text: `${Math.round(stats.gpu.fan)} %`, color: '#38bdf8', missing: false });
  }
  const none = stats.cpu.temp == null && stats.gpu.temp == null;
  return (
    <article className={`card${widget.wide ? ' wide' : ''} temp-card`}>
      <header className="card-head">
        <span className="card-icon" style={{ color: '#ff9f43', background: '#ff9f431f' }}>
          <Icon name="temp" size={16} />
        </span>
        <span className="card-label">Températures</span>
      </header>
      <div className="temp-list">
        {rows.map((r) => (
          <div className="temp-row" key={r.key}>
            <span className="temp-name">
              <span className="temp-dot" style={{ background: r.color }} />
              {r.label}
            </span>
            <span className="temp-val" style={{ color: r.missing ? 'var(--text-dim)' : r.color }}>
              {r.text}
            </span>
          </div>
        ))}
      </div>
      {none && (
        <div className="card-sub temp-hint">
          Aucune température lisible. Lancez start-server-admin.bat sur le PC ou installez LibreHardwareMonitor.
        </div>
      )}
      {stats.cpu.temp == null && stats.gpu.temp != null && (
        <div className="card-sub temp-hint">
          Température du processeur non lisible. Lancez start-server-admin.bat sur le PC (ou installez LibreHardwareMonitor).
        </div>
      )}
    </article>
  );
}

function fmtMediaTime(sec) {
  const s = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// Carte Musique : morceau en cours sur le PC, pochette, barre de progression et commandes.
function MusicCard({ widget, stats, now, artBase, canControl, mediaOldServer, onControl }) {
  const m = stats.media;
  const [artFailed, setArtFailed] = useState(false);
  const artHash = m && m.artHash ? String(m.artHash) : '';
  useEffect(() => {
    setArtFailed(false);
  }, [artHash]);
  const color = '#f472b6';
  const head = (
    <header className="card-head">
      <span className="card-icon" style={{ color, background: `${color}1f` }}>
        <Icon name="music" size={16} />
      </span>
      <span className="card-label">Musique</span>
      {m && m.status !== 'none' && m.app && <span className="music-app">{m.app}</span>}
    </header>
  );
  if (mediaOldServer) {
    return (
      <article className={`card${widget.wide ? ' wide' : ''} music-card`}>
        {head}
        <div className="music-empty">
          <span className="music-empty-ico"><Icon name="refresh" size={20} /></span>
          <div>
            <div className="music-title">Serveur du PC à relancer</div>
            <div className="music-artist">{OLD_SERVER_NOTE}</div>
          </div>
        </div>
      </article>
    );
  }
  const active = !!m && m.status !== 'none' && !!(m.title || m.artist);
  if (!active) {
    return (
      <article className={`card${widget.wide ? ' wide' : ''} music-card`}>
        {head}
        <div className="music-empty">
          <span className="music-empty-ico"><Icon name="music" size={20} /></span>
          <div>
            <div className="music-title">Aucune musique en cours</div>
            <div className="music-artist">Lancez une lecture sur le PC : Spotify, Deezer, un navigateur…</div>
          </div>
        </div>
      </article>
    );
  }
  const playing = m.status === 'playing';
  const duration = Number.isFinite(m.duration) && m.duration > 0 ? m.duration : 0;
  let position = Number.isFinite(m.position) && m.position > 0 ? m.position : 0;
  if (playing && stats.time) {
    const drift = (now - stats.time) / 1000;
    if (drift > 0 && drift < 3) position += drift;
  }
  if (duration > 0) position = Math.min(position, duration);
  const progress = duration > 0 ? Math.max(0, Math.min(100, (position / duration) * 100)) : 0;
  const showArt = !!artHash && !!artBase && !artFailed;
  const sub = [m.artist, m.album].filter(Boolean).join(' · ');
  return (
    <article className={`card${widget.wide ? ' wide' : ''} music-card`}>
      {head}
      <div className="music-main">
        <div className="music-art">
          {showArt ? (
            <img src={`${artBase}?v=${encodeURIComponent(artHash)}`} alt="" onError={() => setArtFailed(true)} />
          ) : (
            <Icon name="music" size={24} />
          )}
        </div>
        <div className="music-info">
          <div className="music-title">{m.title || m.artist}</div>
          <div className="music-artist">{sub || 'Lecture en cours'}</div>
        </div>
        <div className="music-controls">
          <button className="mctl" onClick={() => onControl && onControl('prev')} disabled={!canControl} aria-label="Morceau précédent">
            <Icon name="prev" size={17} />
          </button>
          <button
            className="mctl play"
            onClick={() => onControl && onControl('playpause')}
            disabled={!canControl}
            aria-label={playing ? 'Mettre en pause' : 'Lire'}
          >
            <Icon name={playing ? 'pause' : 'play'} size={19} />
          </button>
          <button className="mctl" onClick={() => onControl && onControl('next')} disabled={!canControl} aria-label="Morceau suivant">
            <Icon name="next" size={17} />
          </button>
        </div>
      </div>
      <div className="music-progress">
        <div className="music-bar"><span style={{ width: `${progress}%` }} /></div>
        <div className="music-times">
          <span>{fmtMediaTime(position)}</span>
          {duration > 0 && <span>{fmtMediaTime(duration)}</span>}
        </div>
      </div>
    </article>
  );
}

// Carte Horloge : heure et date du telephone (ou du navigateur).
function ClockCard({ widget, now }) {
  const d = new Date(now);
  const time = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const dateRaw = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const date = dateRaw.charAt(0).toUpperCase() + dateRaw.slice(1);
  return (
    <article className={`card${widget.wide ? ' wide' : ''} clock-card`}>
      <header className="card-head">
        <span className="card-icon" style={{ color: '#38bdf8', background: '#38bdf81f' }}>
          <Icon name="clock" size={16} />
        </span>
        <span className="card-label">Horloge</span>
      </header>
      <div className="clock-body">
        <div className="clock-time">
          {time}
          <span className="clock-sec">{String(d.getSeconds()).padStart(2, '0')}</span>
        </div>
        <div className="clock-date">{date}</div>
      </div>
    </article>
  );
}

// Message affiche par les cartes Musique et Controles tant que l'ancien serveur tourne.
const OLD_SERVER_NOTE = 'Sur le PC : icône Pitikapp près de l’horloge → Arrêter le serveur, puis relancez server/start-server.bat.';

const PC_CONFIRM = {
  sleep: { question: 'Mettre le PC en veille ?', yes: 'Oui, veille', done: 'Veille demandée' },
  restart: { question: 'Redémarrer le PC maintenant ?', yes: 'Oui, redémarrer', done: 'Redémarrage demandé' },
  shutdown: { question: 'Éteindre le PC maintenant ?', yes: 'Oui, éteindre', done: 'Extinction demandée' },
};

// Carte Contrôles : volume, muet, verrouillage, veille, redemarrage et extinction du PC.
function ControlsCard({ widget, onControl, canControl, hint, oldServer }) {
  const [confirm, setConfirm] = useState('');
  const [note, setNote] = useState('');
  const noteTimer = useRef(null);
  useEffect(() => () => {
    if (noteTimer.current) clearTimeout(noteTimer.current);
  }, []);
  const flash = (text) => {
    setNote(text);
    if (noteTimer.current) clearTimeout(noteTimer.current);
    noteTimer.current = setTimeout(() => {
      noteTimer.current = null;
      setNote('');
    }, 1800);
  };
  const run = (action, label) => {
    if (!canControl || !onControl) return;
    onControl(action);
    flash(label);
  };
  // Libelles neutres : la commande part vers le PC, sans affirmer un resultat.
  const flashLabels = { voldown: 'Volume −', mute: 'Muet', volup: 'Volume +', lock: 'Verrouiller' };
  const c = confirm ? PC_CONFIRM[confirm] : null;
  return (
    <article className={`card${widget.wide ? ' wide' : ''} controls-card`}>
      <header className="card-head">
        <span className="card-icon" style={{ color: '#2ec4a6', background: '#2ec4a61f' }}>
          <Icon name="power" size={16} />
        </span>
        <span className="card-label">Contrôles du PC</span>
        {(note || hint) && <span className="controls-note">{note || hint}</span>}
      </header>
      {oldServer ? (
        <div className="music-empty controls-empty">
          <span className="music-empty-ico"><Icon name="refresh" size={20} /></span>
          <div>
            <div className="music-title">Serveur du PC à relancer</div>
            <div className="music-artist">{OLD_SERVER_NOTE}</div>
          </div>
        </div>
      ) : c ? (
        <div className="controls-confirm">
          <span className="controls-q">{c.question}</span>
          <div className="controls-confirm-actions">
            <button
              className="btn small danger"
              onClick={() => {
                const action = confirm;
                setConfirm('');
                run(action, c.done);
              }}
            >
              {c.yes}
            </button>
            <button className="btn small" onClick={() => setConfirm('')}>Annuler</button>
          </div>
        </div>
      ) : (
        <div className="controls-rows">
          <div className="controls-row">
            <button className="cbtn" onClick={() => run('voldown', flashLabels.voldown)} disabled={!canControl} aria-label="Baisser le volume">
              <Icon name="volumeLow" size={15} />
              <span>Vol −</span>
            </button>
            <button className="cbtn" onClick={() => run('mute', flashLabels.mute)} disabled={!canControl} aria-label="Couper ou remettre le son">
              <Icon name="mute" size={15} />
              <span>Muet</span>
            </button>
            <button className="cbtn" onClick={() => run('volup', flashLabels.volup)} disabled={!canControl} aria-label="Monter le volume">
              <Icon name="volume" size={15} />
              <span>Vol +</span>
            </button>
          </div>
          <div className="controls-row">
            <button className="cbtn" onClick={() => run('lock', flashLabels.lock)} disabled={!canControl} aria-label="Verrouiller le PC">
              <Icon name="lock" size={15} />
              <span>Verrouiller</span>
            </button>
            <button className="cbtn" onClick={() => setConfirm('sleep')} disabled={!canControl} aria-label="Mettre le PC en veille">
              <Icon name="moon" size={15} />
              <span>Veille</span>
            </button>
            <button className="cbtn" onClick={() => setConfirm('restart')} disabled={!canControl} aria-label="Redémarrer le PC">
              <Icon name="refresh" size={15} />
              <span>Redémarrer</span>
            </button>
            <button className="cbtn danger" onClick={() => setConfirm('shutdown')} disabled={!canControl} aria-label="Éteindre le PC">
              <Icon name="power" size={15} />
              <span>Éteindre</span>
            </button>
          </div>
        </div>
      )}
    </article>
  );
}

function WidgetCard({ widget, stats, history, now, artBase, canControl, controlHint, mediaOldServer, onControl }) {
  const def = WIDGET_CATALOG[widget.type];
  if (!def) return null;
  if (def.custom === 'temps') return <TempCard stats={stats} widget={widget} />;
  if (def.custom === 'music') {
    return (
      <MusicCard
        widget={widget}
        stats={stats}
        now={now}
        artBase={artBase}
        canControl={canControl}
        mediaOldServer={mediaOldServer}
        onControl={onControl}
      />
    );
  }
  if (def.custom === 'clock') return <ClockCard widget={widget} now={now} />;
  if (def.custom === 'controls') {
    return (
      <ControlsCard
        widget={widget}
        onControl={onControl}
        canControl={canControl}
        hint={controlHint}
        oldServer={mediaOldServer}
      />
    );
  }
  const raw = def.get(stats);
  const value = raw == null || Number.isNaN(raw) ? null : raw;
  const percent = widgetPercent(def, value);
  const series = history[widget.type] || [];
  const color = widget.type === 'cpuTemp' || widget.type === 'gpuTemp' ? tempColor(value) : def.color;
  return (
    <article className={`card${widget.wide ? ' wide' : ''}`}>
      <header className="card-head">
        <span className="card-icon" style={{ color, background: `${def.color}1f` }}>
          <Icon name={def.icon} size={16} />
        </span>
        <span className="card-label">{def.label}</span>
      </header>
      <div className="card-body">
        <div className="card-value">
          <span className="num">{value == null ? '--' : def.format(value)}</span>
          {def.unit && value != null && <span className="unit">{def.unit}</span>}
        </div>
        <Ring percent={percent} color={color} />
      </div>
      {widget.wide && <Spark values={series} color={color} />}
      <div className="card-sub">
        {value == null ? 'Donnée indisponible' : <span>{def.sub(stats)}</span>}
      </div>
    </article>
  );
}

function WidgetRow({ info, children }) {
  const def = info.def;
  if (!def) return null;
  return (
    <div className="wrow">
      <div className="wrow-main">
        <span className="card-icon" style={{ color: def.color, background: `${def.color}1f` }}>
          <Icon name={def.icon} size={16} />
        </span>
        <span className="wrow-name">{def.label}</span>
        <span className="wrow-val" style={{ color: info.color }}>{info.text}</span>
      </div>
      <div className="wrow-actions">{children}</div>
    </div>
  );
}

export default function App() {
  const [theme, setTheme] = useState(() => load(LS.theme, 'dark'));
  const [widgets, setWidgets] = useState(() => {
    const list = load(LS.widgets, null);
    return Array.isArray(list) && list.length ? list : DEFAULT_WIDGETS;
  });
  const [savedAddress, setSavedAddress] = useState(() => load(LS.address, ''));
  const [targetAddr, setTargetAddr] = useState(() => load(LS.address, ''));
  const [addrInput, setAddrInput] = useState(() => load(LS.address, ''));
  const [addrError, setAddrError] = useState('');
  const [tab, setTab] = useState('dashboard');
  // Au premier lancement, l'assistant de configuration pose toutes les questions.
  const [showWizard, setShowWizard] = useState(() => !hasOnboarded());
  const [conn, setConn] = useState(() => (hasOnboarded() && load(LS.address, '') ? 'connecting' : 'setup'));
  const [stats, setStats] = useState(makeEmptyStats);
  const [dataReady, setDataReady] = useState(false);
  const [history, setHistory] = useState({});
  const [now, setNow] = useState(() => Date.now());
  const [revealed, setRevealed] = useState(false);
  // Mode boitier : les barres du haut et du bas sont masquees, un appui sur l'ecran les affiche.
  const [barsVisible, setBarsVisible] = useState(false);
  const [brightness, setBrightness] = useState(() => {
    const b = Number(load(LS.brightness, 100));
    return Number.isFinite(b) ? Math.min(100, Math.max(10, b)) : 100;
  });
  const [repoInput, setRepoInput] = useState(() => load(LS.repo, DEFAULT_UPDATE_REPO));
  const [autoUpdate, setAutoUpdate] = useState(() => load(LS.autoUpdate, true) !== false);
  const [updates, setUpdates] = useState({ state: 'idle' });

  const wsRef = useRef(null);
  const retryRef = useRef(null);
  const lastMsgRef = useRef(0);
  const connectedAtRef = useRef(0);
  const wasOnlineRef = useRef(false);
  const autoRef = useRef(!!load(LS.address, ''));
  const connectRef = useRef(null);
  const brightnessRef = useRef(brightness);
  const hideTimerRef = useRef(null);
  const installingRef = useRef(false);
  const widgetsRef = useRef(widgets);
  // Disposition choisie dans l'assistant : envoyee au serveur des que la connexion s'ouvre.
  const pendingLayoutRef = useRef(null);
  // Vrai quand l'assistant a ete ouvert par « Refaire la configuration ».
  const wizardReplacesRef = useRef(false);
  brightnessRef.current = brightness;
  widgetsRef.current = widgets;

  const native = typeof window !== 'undefined' && window.PitikNav ? window.PitikNav : null;
  const hasNative = !!native && !!(native.setFullscreen || native.setBrightness);
  const nativeUpdater = !!native && typeof native.installWebUpdate === 'function';
  // Mise a jour de l'APK depuis l'application elle-meme (bouton « Faire la mise a jour »).
  const nativeApkUpdater = !!native && typeof native.installApkUpdate === 'function';
  const [apkUpdate, setApkUpdate] = useState({ state: 'idle', progress: -1, message: '' });
  const apkUpdateRef = useRef(apkUpdate);
  apkUpdateRef.current = apkUpdate;
  // Telephone (application Android ou ecran tactile etroit) : le tableau de bord s'adapte a l'ecran.
  const [phoneUi, setPhoneUi] = useState(() => {
    try {
      if (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return true;
      return typeof window !== 'undefined' && window.innerWidth < 760;
    } catch {
      return false;
    }
  });
  const fitPhone = hasNative || phoneUi;
  // Navigateur du PC avec souris : le menu reste toujours affiché. Le mode boîtier
  // (barres masquées, appui pour les montrer) ne sert que sur un écran tactile.
  const [mouseUi, setMouseUi] = useState(() => {
    try {
      return typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(pointer: fine)').matches;
    } catch {
      return false;
    }
  });
  useEffect(() => {
    let mq;
    try {
      mq = window.matchMedia('(pointer: fine)');
    } catch {
      return undefined;
    }
    const onChange = () => setMouseUi(mq.matches);
    onChange();
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else if (mq.addListener) mq.addListener(onChange);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener('change', onChange);
      else if (mq.removeListener) mq.removeListener(onChange);
    };
  }, []);
  const desktopMenu = !hasNative && mouseUi;
  const dashWrapRef = useRef(null);
  const footnoteRef = useRef(null);
  const [fitBox, setFitBox] = useState({ w: 0, top: 0, vh: 0, reserve: 48 });
  const [, setResizeTick] = useState(0);
  // Version de l'interface installee automatiquement (plus recente que celle de l'APK).
  const [webVersion] = useState(() => {
    try {
      if (native && typeof native.getWebVersion === 'function') return String(native.getWebVersion() || '').trim();
    } catch {}
    return '';
  });
  // Version de l'APK installe (partie Android) : elle peut rester plus ancienne que l'interface web.
  const [apkVersion] = useState(() => {
    try {
      if (native && typeof native.getApkVersion === 'function') {
        const v = String(native.getApkVersion() || '').trim();
        if (v) return v;
      }
    } catch {}
    return APP_VERSION;
  });
  const effectiveVersion = compareVersions(webVersion, APP_VERSION) > 0 ? webVersion : APP_VERSION;
  const effectiveVersionRef = useRef(effectiveVersion);
  effectiveVersionRef.current = effectiveVersion;

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    save(LS.theme, theme);
  }, [theme]);
  useEffect(() => save(LS.widgets, widgets), [widgets]);
  useEffect(() => save(LS.address, savedAddress), [savedAddress]);

  // Horloge interne pour détecter la veille du PC (plus de données reçues)
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // ---------- Plein écran permanent ----------
  // Le telephone reste dans le boitier du PC : les barres Android sont toujours masquees.
  useEffect(() => {
    const n = getNative();
    if (n && n.setFullscreen) {
      try {
        n.setFullscreen(true);
      } catch {}
    }
  }, []);

  // ---------- Écran toujours allumé (secours côté web) ----------
  // Le code Android garde l'écran allumé ; cette veille d'écran (Wake Lock) sert aussi
  // quand seule l'interface web a été mise à jour sur un ancien APK.
  useEffect(() => {
    let sentinel = null;
    let cancelled = false;
    const request = async () => {
      if (cancelled || document.visibilityState !== 'visible') return;
      if (typeof navigator === 'undefined' || !navigator.wakeLock || !navigator.wakeLock.request) return;
      try {
        sentinel = await navigator.wakeLock.request('screen');
        sentinel.addEventListener('release', () => {
          sentinel = null;
        });
      } catch {}
    };
    const onVis = () => {
      if (document.visibilityState === 'visible' && !sentinel) request();
    };
    request();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVis);
      if (sentinel) {
        try {
          sentinel.release();
        } catch {}
      }
    };
  }, []);

  // ---------- Luminosité ----------
  useEffect(() => {
    save(LS.brightness, brightness);
    const n = getNative();
    if (n && n.setBrightness) {
      try {
        n.setBrightness(brightness / 100);
      } catch {}
    }
  }, [brightness]);

  // Réapplique plein écran + luminosité quand l'application revient au premier plan
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState !== 'visible') return;
      const n = getNative();
      if (!n) return;
      try {
        if (n.setFullscreen) n.setFullscreen(true);
        if (n.setBrightness) n.setBrightness(brightnessRef.current / 100);
      } catch {}
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  // ---------- Historique ----------
  const pushHistory = useCallback((s) => {
    setHistory((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(WIDGET_CATALOG)) {
        if (WIDGET_CATALOG[key].custom) continue;
        const v = WIDGET_CATALOG[key].get(s);
        const arr = (prev[key] || []).slice(-29);
        arr.push(v == null ? 0 : v);
        next[key] = arr;
      }
      return next;
    });
  }, []);

  // Valeurs de démonstration : uniquement quand l'utilisateur choisit le mode démo.
  useEffect(() => {
    if (conn !== 'demo') return undefined;
    const tick = () => {
      const s = makeDemoStats(Date.now());
      setStats(s);
      pushHistory(s);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [conn, pushHistory]);

  const closeSocket = useCallback(() => {
    if (retryRef.current) {
      clearTimeout(retryRef.current);
      retryRef.current = null;
    }
    if (wsRef.current) {
      const old = wsRef.current;
      wsRef.current = null;
      old.onclose = null;
      old.onerror = null;
      old.onmessage = null;
      old.onopen = null;
      try {
        old.close();
      } catch {}
    }
    autoRef.current = false;
  }, []);

  // Envoie la disposition des widgets au serveur PC : les autres appareils connectes
  // (le telephone dans le boitier) l'appliquent tout de suite, sans etre touches.
  const sendLayout = useCallback((list) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== 1) return false;
    try {
      ws.send(JSON.stringify({ type: 'layout', widgets: list }));
      return true;
    } catch {
      return false;
    }
  }, []);

  // Envoie une commande au PC : musique (lecture, precedent, suivant), volume, muet,
  // verrouillage, veille, redemarrage ou extinction. Le serveur PC verifie la commande.
  const sendControl = useCallback((action) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== 1) return false;
    try {
      ws.send(JSON.stringify({ type: 'cmd', action }));
      return true;
    } catch {
      return false;
    }
  }, []);

  // Disposition recue du serveur PC.
  const onLayoutMessage = useCallback((msg) => {
    // Choix qui vient d'etre fait dans l'assistant : il remplace la disposition du serveur.
    const pending = pendingLayoutRef.current;
    if (pending) {
      pendingLayoutRef.current = null;
      sendLayout(pending);
      return;
    }
    if (Array.isArray(msg.widgets)) {
      const clean = sanitizeWidgets(msg.widgets);
      if (clean && !sameWidgets(clean, widgetsRef.current)) {
        widgetsRef.current = clean;
        setWidgets(clean);
      }
      return;
    }
    // Premiere utilisation (aucune disposition enregistree) : le navigateur du PC
    // (sans l'application Android) envoie la sienne pour que le telephone la recoive.
    if (msg.widgets == null && !hasNative) {
      sendLayout(widgetsRef.current);
    }
  }, [hasNative, sendLayout]);

  // ---------- Connexion au serveur PC ----------
  const connect = useCallback((rawAddress, opts = {}) => {
    const addr = parseAddress(rawAddress);
    closeSocket();
    wasOnlineRef.current = false;
    autoRef.current = !!opts.auto;
    setDataReady(false);
    if (!addr) {
      autoRef.current = false;
      setConn('setup');
      setSavedAddress('');
      setTargetAddr('');
      setRevealed(false);
      setStats(makeEmptyStats());
      setHistory({});
      return;
    }
    const quiet = !!(opts.silent || opts.retryError);
    setTargetAddr(addr);
    if (!quiet) {
      setConn('connecting');
      setRevealed(false);
      setStats(makeEmptyStats());
      setHistory({});
    }
    const startedAt = Date.now();
    // Un seul minuteur de reconnexion : closeSocket() l'annule (changement d'adresse,
    // mode démo, déconnexion, démontage).
    const scheduleRetry = (nextOpts, wait) => {
      if (retryRef.current) clearTimeout(retryRef.current);
      retryRef.current = setTimeout(() => {
        retryRef.current = null;
        connectRef.current(addr, nextOpts);
      }, Math.max(0, wait));
    };
    // Prochain essai 15 s après le début de la tentative ratée (le PC peut mettre
    // jusqu'à 6 s à répondre : on ne rajoute pas 15 s par-dessus).
    const retryAfterFailure = (nextOpts) => scheduleRetry(nextOpts, RETRY_MS - (Date.now() - startedAt));
    let ws;
    try {
      ws = new WebSocket(`ws://${addr}`);
    } catch {
      autoRef.current = false;
      if (!quiet) setConn('error');
      retryAfterFailure({ retryError: true });
      return;
    }
    wsRef.current = ws;
    let opened = false;
    // Si le PC est en veille, la connexion peut rester bloquée : on abandonne après 6 s
    const openTimer = setTimeout(() => {
      if (!opened && wsRef.current === ws) {
        try { ws.close(); } catch {}
      }
    }, 6000);
    ws.onopen = () => {
      opened = true;
      clearTimeout(openTimer);
      autoRef.current = false;
      wasOnlineRef.current = true;
      lastMsgRef.current = Date.now();
      connectedAtRef.current = Date.now();
      setDataReady(false);
      setConn('online');
      setSavedAddress(addr);
      setRevealed(false);
    };
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg && msg.type === 'stats') {
          lastMsgRef.current = Date.now();
          setDataReady(true);
          setStats(msg);
          pushHistory(msg);
        } else if (msg && msg.type === 'layout') {
          onLayoutMessage(msg);
        }
      } catch {}
    };
    ws.onerror = () => {
      if (!opened && !opts.silent && !opts.auto && !opts.retryError && wsRef.current === ws) setConn('error');
    };
    ws.onclose = () => {
      if (wsRef.current !== ws) return;
      wsRef.current = null;
      clearTimeout(openTimer);
      autoRef.current = false;
      const sleepMode = opts.silent || opts.auto;
      if (sleepMode || wasOnlineRef.current) {
        // PC en veille, serveur arrêté ou PC introuvable au lancement : écran noir + reconnexion auto.
        // Connexion établie puis perdue : nouvel essai dans 15 s ; échec de connexion :
        // 15 s après le début de l'essai.
        setConn('asleep');
        if (opened) scheduleRetry({ silent: true }, RETRY_MS);
        else retryAfterFailure({ silent: true });
      } else {
        // PC introuvable : message affiché + nouvel essai automatique toutes les 15 s.
        setConn('error');
        retryAfterFailure({ retryError: true });
      }
    };
  }, [closeSocket, pushHistory, onLayoutMessage]);

  useEffect(() => {
    connectRef.current = connect;
  }, [connect]);

  useEffect(() => {
    const a = load(LS.address, '');
    if (a) connect(a, { auto: true });
    return () => {
      if (retryRef.current) clearTimeout(retryRef.current);
      if (wsRef.current) {
        const ws = wsRef.current;
        wsRef.current = null;
        ws.onclose = null;
        try { ws.close(); } catch {}
      }
    };
  }, [connect]);

  // Mode démo choisi explicitement par l'utilisateur (valeurs simulées).
  const startDemo = useCallback(() => {
    closeSocket();
    pendingLayoutRef.current = null;
    wasOnlineRef.current = false;
    setStats(makeEmptyStats());
    setHistory({});
    setRevealed(false);
    setTab('dashboard');
    setConn('demo');
  }, [closeSocket]);

  // Oublie le PC enregistré et revient à l'écran de connexion.
  const disconnectPc = useCallback(() => {
    closeSocket();
    pendingLayoutRef.current = null;
    wizardReplacesRef.current = false;
    wasOnlineRef.current = false;
    setSavedAddress('');
    setTargetAddr('');
    setAddrInput('');
    setStats(makeEmptyStats());
    setHistory({});
    setRevealed(false);
    setAddrError('');
    setTab('dashboard');
    setBarsVisible(false);
    setShowWizard(true);
    setConn('setup');
  }, [closeSocket]);

  // ---------- Assistant de configuration ----------
  // Fin de l'assistant : on enregistre tous les choix puis on affiche le tableau de bord.
  const finishWizard = useCallback((result) => {
    save(LS.onboarded, true);
    setShowWizard(false);
    if (Array.isArray(result.widgets)) {
      widgetsRef.current = result.widgets;
      setWidgets(result.widgets);
      // Le choix de l'assistant est envoye au serveur :
      // - sur le telephone (application Android) ;
      // - sur le PC seulement avec « Refaire la configuration », pas a la premiere
      //   ouverture d'un navigateur, pour ne pas ecraser la disposition enregistree.
      const publishWizard = !result.demo && (hasNative || wizardReplacesRef.current);
      pendingLayoutRef.current = publishWizard ? result.widgets : null;
    }
    wizardReplacesRef.current = false;
    setAutoUpdate(result.autoUpdate);
    save(LS.autoUpdate, result.autoUpdate);
    const clean = cleanRepo(result.repo || DEFAULT_UPDATE_REPO);
    setRepoInput(clean);
    save(LS.repo, clean);
    setBarsVisible(false);
    setTab('dashboard');
    if (result.demo) {
      startDemo();
      return;
    }
    setAddrInput(result.address);
    connect(result.address);
  }, [connect, startDemo, hasNative]);

  const openWizard = () => {
    wizardReplacesRef.current = true;
    setBarsVisible(false);
    setShowWizard(true);
  };

  // ---------- Barres du haut et du bas (mode boitier) ----------
  const armBarsHide = useCallback((ms) => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => {
      hideTimerRef.current = null;
      setBarsVisible(false);
    }, ms);
  }, []);

  const hideBars = useCallback(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    setBarsVisible(false);
  }, []);

  const revealBars = useCallback(() => {
    setBarsVisible(true);
    armBarsHide(10000);
  }, [armBarsHide]);

  useEffect(() => () => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
  }, []);

  // Sur le tableau de bord, les barres s'affichent puis se cachent seules.
  // Sur les autres onglets (Personnaliser, Reglages), elles restent affichees.
  useEffect(() => {
    if (tab !== 'dashboard') {
      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
      setBarsVisible(true);
    } else if (barsVisible) {
      armBarsHide(6000);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const onDashboardTap = (e) => {
    if (desktopMenu) return;
    const el = e.target;
    // Un bouton visible (bandeau, « Voir »...) agit directement, même quand les barres sont masquées.
    if (el && el.closest && el.closest('button, a, input, select, textarea, label')) return;
    if (barsVisible) hideBars();
    else revealBars();
  };

  // ---------- Mises à jour GitHub ----------
  // L'interface se met a jour toute seule : le telephone telecharge la nouvelle archive web
  // et l'installe sans aucune confirmation. L'APK (partie Android) reste telechargeable a la main.
  const runUpdateCheck = useCallback(async (repoValue, opts = {}) => {
    const clean = cleanRepo(repoValue);
    if (!opts.auto) {
      setRepoInput(clean);
      save(LS.repo, clean);
    }
    if (!isValidRepo(clean)) {
      if (!opts.auto) setUpdates({ state: 'norepo', repo: clean });
      return null;
    }
    if (!opts.auto) setUpdates({ state: 'checking' });
    const r = await checkForUpdate(clean, effectiveVersionRef.current);
    const canAuto = opts.auto && load(LS.autoUpdate, true) !== false && nativeUpdater && r.webUrl;
    if (r.state === 'available' && canAuto) {
      installingRef.current = true;
      setUpdates({ ...r, state: 'installing' });
      try {
        native.installWebUpdate(r.webUrl, r.version);
      } catch {
        installingRef.current = false;
        setUpdates(r);
      }
      return r;
    }
    if (opts.auto) setUpdates((u) => (u.state === 'installing' || u.state === 'checking' ? u : r));
    else setUpdates(r);
    return r;
  }, [nativeUpdater]);

  useEffect(() => {
    window.__pitikUpdateError = (message) => {
      installingRef.current = false;
      setUpdates({ state: 'error', message: message || 'Mise à jour automatique impossible.' });
    };
    return () => {
      try {
        delete window.__pitikUpdateError;
      } catch {}
    };
  }, []);

  // Verification automatique au lancement, au retour au premier plan et toutes les 3 heures.
  useEffect(() => {
    if (!nativeUpdater) return undefined;
    const tick = () => {
      if (document.visibilityState !== 'visible' || installingRef.current) return;
      // Pas de rechargement de l'interface pendant une installation de l'APK.
      const apkState = apkUpdateRef.current.state;
      if (apkState === 'downloading' || apkState === 'installing' || apkState === 'confirm') return;
      if (load(LS.autoUpdate, true) === false) return;
      const repo = cleanRepo(load(LS.repo, DEFAULT_UPDATE_REPO));
      if (!isValidRepo(repo)) return;
      runUpdateCheck(repo, { auto: true });
    };
    const first = setTimeout(tick, 5000);
    const id = setInterval(tick, 3 * 60 * 60 * 1000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearTimeout(first);
      clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [nativeUpdater, runUpdateCheck]);

  // Dans un navigateur (sans application Android), verification unique au chargement.
  useEffect(() => {
    if (nativeUpdater) return undefined;
    const savedRepo = cleanRepo(load(LS.repo, DEFAULT_UPDATE_REPO));
    if (!isValidRepo(savedRepo)) return undefined;
    let cancelled = false;
    checkForUpdate(savedRepo, effectiveVersionRef.current)
      .then((r) => {
        if (!cancelled) setUpdates((u) => (u.state === 'idle' ? r : u));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [nativeUpdater]);

  const changeAutoUpdate = (value) => {
    setAutoUpdate(value);
    save(LS.autoUpdate, value);
    if (value) runUpdateCheck(repoInput, { auto: true });
  };

  // ---------- Mise a jour de l'application Android (APK) ----------
  // L'application telecharge l'APK et Android l'installe (silencieusement sur Android 12+
  // quand le systeme l'autorise, sinon fenetre « Mettre a jour »), sans navigateur.
  const startApkUpdate = useCallback((url, version) => {
    if (!nativeApkUpdater || !url) return;
    setApkUpdate((u) => {
      if (u.state === 'downloading' || u.state === 'installing' || u.state === 'confirm') return u;
      return { state: 'downloading', progress: -1, message: '' };
    });
    try {
      native.installApkUpdate(url, version);
    } catch {
      setApkUpdate({ state: 'error', progress: -1, message: 'Mise à jour impossible.' });
    }
  }, [nativeApkUpdater]);

  useEffect(() => {
    window.__pitikApkStatus = (raw) => {
      let o = null;
      try {
        o = typeof raw === 'string' ? JSON.parse(raw) : raw;
      } catch {}
      if (!o || !o.state) return;
      const progress = typeof o.progress === 'number' && Number.isFinite(o.progress) ? o.progress : -1;
      setApkUpdate({ state: String(o.state), progress, message: o.message ? String(o.message) : '' });
    };
    return () => {
      try {
        delete window.__pitikApkStatus;
      } catch {}
    };
  }, []);

  // ---------- Tableau de bord adapte a l'ecran du telephone ----------
  // Mesure la place disponible pour la grille (sous les bandeaux, au-dessus du pied de page).
  useLayoutEffect(() => {
    const el = dashWrapRef.current;
    if (!fitPhone || tab !== 'dashboard' || !el) return;
    if (window.scrollY) window.scrollTo(0, 0);
    const r = el.getBoundingClientRect();
    const w = Math.round(r.width);
    const top = Math.round(r.top);
    const vh = window.innerHeight;
    // Place reservee sous la grille : marge + texte du pied de page + marge du bas.
    const foot = footnoteRef.current;
    const footH = foot ? foot.getBoundingClientRect().height : 18;
    const reserve = Math.round(30 + footH);
    if (w > 0 && vh > 0) {
      setFitBox((prev) =>
        prev.w === w && prev.top === top && prev.vh === vh && prev.reserve === reserve
          ? prev
          : { w, top, vh, reserve },
      );
    }
  });

  useEffect(() => {
    const onResize = () => {
      try {
        setPhoneUi(window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 760);
      } catch {}
      setResizeTick((t) => t + 1);
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab]);

  // La publication indique si la partie Android a change (« Partie Android modifiée : oui/non »).
  // Sans indication (ancienne publication), on se fie au numero de version de l'APK.
  const apkAvailable =
    !!updates.apkUrl &&
    !!updates.version &&
    (updates.state === 'available' || updates.state === 'uptodate') &&
    updates.androidChanged !== false &&
    compareVersions(updates.version, apkVersion) > 0;
  const apkCanStart =
    apkUpdate.state === 'idle' ||
    apkUpdate.state === 'error' ||
    apkUpdate.state === 'cancelled' ||
    apkUpdate.state === 'success';
  const apkBusy =
    apkUpdate.state === 'downloading' || apkUpdate.state === 'installing' || apkUpdate.state === 'confirm';

  const apkStatusText = (version) => {
    const st = apkUpdate.state;
    if (st === 'downloading') {
      return apkUpdate.progress >= 0
        ? `Téléchargement de la mise à jour ${version}… ${apkUpdate.progress} %`
        : `Téléchargement de la mise à jour ${version}…`;
    }
    if (st === 'confirm' || st === 'installing') {
      return `Installation de la version ${version}… Touchez « Mettre à jour » dans la fenêtre Android si elle s'affiche.`;
    }
    if (st === 'overlay') {
      return "Autorisez « Affichage par-dessus les autres applications » (facultatif, pour que Pitikapp se rouvre toute seule après la mise à jour), puis revenez : l'installation continue.";
    }
    if (st === 'permission') {
      return (
        apkUpdate.message ||
        "Autorisez « Installer des applications inconnues » pour Pitikapp dans les réglages Android, puis revenez : la mise à jour continue toute seule."
      );
    }
    if (st === 'error') return apkUpdate.message || 'La mise à jour a échoué.';
    if (st === 'cancelled') return 'Installation annulée.';
    if (st === 'success') return 'Mise à jour installée. L’application redémarre…';
    return `L'application télécharge la version ${version} et l'installe toute seule. Sur Android 8 à 11, Android demande de toucher « Mettre à jour ».`;
  };

  const renderApkBox = () => {
    if (!apkAvailable) return null;
    const version = updates.version;
    return (
      <div className="apk-box">
        <div className="update-title">
          <Icon name="download" size={16} /> Application Android : version {version}
        </div>
        {!native ? (
          <>
            <p className="hint">
              Téléchargez l'APK, puis installez-le sur le téléphone. Sur le téléphone, le bouton « Faire la mise à jour »
              installe ensuite les versions suivantes tout seul.
            </p>
            <div className="update-actions">
              <button className="btn primary" onClick={() => openExternal(updates.apkUrl || updates.pageUrl)}>
                <Icon name="download" size={16} /> Télécharger l'APK
              </button>
              <button className="btn" onClick={() => openExternal(updates.pageUrl)}>Détails</button>
            </div>
          </>
        ) : !nativeApkUpdater ? (
          <>
            <p className="hint">
              L'application installée ({apkVersion}) ne sait pas encore s'installer seule : installez cet APK une dernière
              fois à la main. Ensuite, le bouton « Faire la mise à jour » télécharge et installe les versions suivantes
              tout seul, sans navigateur.
            </p>
            <div className="update-actions">
              <button className="btn primary" onClick={() => openExternal(updates.apkUrl || updates.pageUrl)}>
                <Icon name="download" size={16} /> Télécharger l'APK
              </button>
              <button className="btn" onClick={() => openExternal(updates.pageUrl)}>Détails</button>
            </div>
          </>
        ) : (
          <>
            <p className={apkUpdate.state === 'error' ? 'err-text' : 'hint'}>{apkStatusText(version)}</p>
            {apkUpdate.state === 'downloading' && (
              <div
                className="progress"
                role="progressbar"
                aria-label="Téléchargement de la mise à jour"
                aria-valuemin="0"
                aria-valuemax="100"
                aria-valuenow={apkUpdate.progress >= 0 ? apkUpdate.progress : undefined}
              >
                <span
                  className={apkUpdate.progress < 0 ? 'indet' : ''}
                  style={apkUpdate.progress >= 0 ? { width: `${Math.max(4, Math.min(100, apkUpdate.progress))}%` } : undefined}
                />
              </div>
            )}
            <div className="update-actions">
              {apkCanStart && (
                <button className="btn primary" onClick={() => startApkUpdate(updates.apkUrl, version)}>
                  <Icon name="download" size={16} />{' '}
                  {apkUpdate.state === 'error' || apkUpdate.state === 'cancelled' ? 'Réessayer' : 'Faire la mise à jour'}
                </button>
              )}
              {(apkUpdate.state === 'overlay' || apkUpdate.state === 'permission') && (
                <button className="btn" onClick={() => startApkUpdate(updates.apkUrl, version)}>
                  Réessayer
                </button>
              )}
              {!apkBusy && (
                <button className="btn" onClick={() => openExternal(updates.pageUrl)}>
                  Détails
                </button>
              )}
            </div>
          </>
        )}
      </div>
    );
  };

  // ---------- Veille du PC : écran noir ----------
  // Après l'ouverture de la connexion, on laisse le temps aux premières vraies valeurs d'arriver
  // (environ 4 s au démarrage à froid du serveur) avant de parler de veille.
  const sinceConnect = now - connectedAtRef.current;
  const stale = conn === 'online' && (dataReady ? now - lastMsgRef.current > SLEEP_AFTER_MS : sinceConnect > 15000);
  const autoWaiting = conn === 'connecting' && autoRef.current;
  const blank = (stale || conn === 'asleep' || autoWaiting) && !revealed;

  const handleBlankTap = () => {
    setRevealed(true);
    if (conn === 'asleep') connect(savedAddress);
  };

  const online = conn === 'online';
  const live = online && dataReady;
  const sleepLabel = stale || conn === 'asleep';
  const waitingData = conn === 'connecting' || (online && !dataReady);
  const statusLabel = live && !stale
    ? 'Connecté'
    : waitingData
      ? 'Connexion…'
      : sleepLabel
        ? 'PC en veille'
        : conn === 'error'
          ? 'Hors ligne'
          : conn === 'demo'
            ? 'Mode démo'
            : 'Non configuré';
  const statusKind = live && !stale ? 'ok' : waitingData ? 'warn' : sleepLabel ? 'warn' : conn === 'error' ? 'err' : 'demo';
  // Serveur PC plus ancien que l'interface : il ignore les changements de widgets.
  const serverVersion = online && stats.version ? String(stats.version) : '';
  const serverOutdated = !!serverVersion && compareVersions(serverVersion, SYNC_MIN_SERVER_VERSION) < 0;
  // Musique et controles : il faut le serveur PC 1.7.0 ou plus (il envoie l'etat « media »).
  const mediaReady = online && !!stats.media;
  const mediaOldServer = online && !!stats.version && stats.media === undefined;
  const canControl = mediaReady && conn !== 'demo';
  const controlHint = conn === 'demo' ? 'Mode démo' : !online ? 'PC non connecté' : '';
  const artBase = useMemo(() => {
    if (conn === 'demo') return '';
    const a = targetAddr || savedAddress;
    return a ? `http://${a}/api/media/art` : '';
  }, [conn, targetAddr, savedAddress]);

  // ---------- Widgets ----------
  // Chaque changement local est aussi envoye au serveur PC pour les autres appareils.
  const changeWidgets = (updater) => {
    const prev = widgetsRef.current;
    const next = typeof updater === 'function' ? updater(prev) : updater;
    if (next === prev || !Array.isArray(next)) return;
    widgetsRef.current = next;
    setWidgets(next);
    sendLayout(next);
  };
  const addWidget = (type) => changeWidgets((w) => [...w, { id: `w${Date.now()}`, type, wide: defaultWide(type) }]);
  const removeWidget = (id) => changeWidgets((w) => w.filter((x) => x.id !== id));
  const toggleWide = (id) => changeWidgets((w) => w.map((x) => (x.id === id ? { ...x, wide: !x.wide } : x)));
  const moveWidget = (id, dir) => {
    changeWidgets((w) => {
      const i = w.findIndex((x) => x.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= w.length) return w;
      const copy = [...w];
      [copy[i], copy[j]] = [copy[j], copy[i]];
      return copy;
    });
  };
  const resetWidgets = () => changeWidgets(DEFAULT_WIDGETS);

  const activeTypes = useMemo(() => new Set(widgets.map((w) => w.type)), [widgets]);
  const dispo = Object.keys(WIDGET_CATALOG).filter((k) => !activeTypes.has(k));

  const submitAddress = (e) => {
    e.preventDefault();
    if (!parseAddress(addrInput)) {
      setAddrError("Entrez l'adresse du PC (icône Pitikapp près de l'horloge → Adresse du PC).");
      return;
    }
    setAddrError('');
    connect(addrInput);
  };

  const reconnect = () => {
    setAddrError('');
    connect(targetAddr || savedAddress);
  };

  const previewNote = live && !stale
    ? 'Aperçu en direct avec les vraies valeurs de votre PC.'
    : online && !dataReady
      ? 'Réception des premières valeurs du PC…'
      : conn === 'demo'
        ? 'Aperçu avec des valeurs de démonstration.'
        : conn === 'connecting'
          ? 'Connexion au PC… Les valeurs réelles arrivent ensuite.'
          : 'Aperçu. Les valeurs réelles arrivent quand le PC est connecté.';

  // Tableau de bord adapte au telephone : la grille occupe toute la place disponible.
  const fitActive = fitPhone && tab === 'dashboard' && widgets.length > 0;
  const fitAvail = fitBox.vh - fitBox.top - fitBox.reserve - (barsVisible ? 92 : 0);
  const fit = useMemo(
    () => (fitActive && fitBox.w > 0 && fitAvail > 0 ? computeFit(widgets, fitBox.w, fitAvail) : null),
    [fitActive, fitBox.w, fitAvail, widgets],
  );

  // ---------- Assistant de configuration (premier lancement) ----------
  if (showWizard || conn === 'setup') {
    return (
      <div className="app wizard-app">
        {!hasNative && brightness < 100 && (
          <div className="dim-layer" style={{ opacity: ((100 - brightness) / 100) * 0.8 }} />
        )}
        <SetupWizard
          initial={{ address: addrInput || savedAddress, widgets, autoUpdate, repo: repoInput }}
          theme={theme}
          setTheme={setTheme}
          brightness={brightness}
          setBrightness={setBrightness}
          onFinish={finishWizard}
          onCancel={conn !== 'setup' ? () => setShowWizard(false) : undefined}
        />
      </div>
    );
  }

  if (blank) {
    return <div className="blank-screen" onClick={handleBlankTap} role="button" aria-label="Écran noir" />;
  }

  // Mode boitier : barres masquees par defaut, affichees par un appui sur l'ecran.
  // Sur le PC (navigateur avec souris), le menu reste toujours affiche.
  const barsShown = desktopMenu || barsVisible || tab !== 'dashboard';

  return (
    <div className={`app kiosk${barsShown ? ' bars-visible' : ''}`}>
      {!hasNative && brightness < 100 && (
        <div className="dim-layer" style={{ opacity: ((100 - brightness) / 100) * 0.8 }} />
      )}
      <header className="topbar">
        <div className="brand">
          <span className="logo"><Icon name="dash" size={18} /></span>
          <span className="brand-name">Pitikapp</span>
        </div>
        <div className="topbar-right">
          <span className={`pill pill-${statusKind}`}>
            <span className="dot" />
            {statusLabel}
          </span>
          <button
            className="icon-btn"
            aria-label="Changer de thème"
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          >
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={18} />
          </button>
        </div>
      </header>

      <div className="shell">
        <nav className="nav">
          {[
            { id: 'dashboard', label: 'Tableau de bord', icon: 'dash' },
            { id: 'widgets', label: 'Personnaliser', icon: 'sliders' },
            { id: 'settings', label: 'Réglages', icon: 'gear' },
          ].map((t) => (
            <button
              key={t.id}
              className={`nav-btn${tab === t.id ? ' active' : ''}`}
              onClick={() => {
                if (t.id === 'dashboard' && tab === 'dashboard') armBarsHide(3000);
                setTab(t.id);
              }}
            >
              <span className="nav-ico">
                <Icon name={t.icon} size={20} />
                {t.id === 'settings' && updates.state === 'available' && <span className="nav-dot" />}
              </span>
              <span>{t.label}</span>
            </button>
          ))}
        </nav>

        <main
          className={`content${tab === 'dashboard' && !desktopMenu ? ' tap-zone' : ''}`}
          onClick={tab === 'dashboard' && !desktopMenu ? onDashboardTap : undefined}
        >
          {tab === 'dashboard' && (
            <>
              {sleepLabel && (
                <div className="banner">
                  <Icon name="wifi" size={16} />
                  <span>PC en veille ou déconnecté. Reconnexion automatique en cours…</span>
                  <div className="banner-actions">
                    <button className="btn small" onClick={startDemo}>Mode démo</button>
                  </div>
                </div>
              )}
              {conn === 'error' && (
                <div className="banner">
                  <Icon name="wifi" size={16} />
                  <span>PC introuvable ({targetAddr || savedAddress}). Lancez le serveur sur le PC : nouvel essai automatique toutes les {RETRY_MS / 1000} s.</span>
                  <div className="banner-actions">
                    <button className="btn small" onClick={() => setTab('settings')}>Adresse</button>
                    <button className="btn small primary" onClick={reconnect}>Réessayer</button>
                  </div>
                </div>
              )}
              {conn === 'demo' && (
                <div className="banner subtle">
                  <Icon name="wifi" size={16} />
                  <span>Mode démo : les valeurs affichées sont simulées.</span>
                  <div className="banner-actions">
                    <button className="btn small primary" onClick={savedAddress ? reconnect : disconnectPc}>
                      Connecter mon PC
                    </button>
                  </div>
                </div>
              )}
              {updates.state === 'installing' && (
                <div className="banner update">
                  <Icon name="download" size={16} />
                  <span>Mise à jour {updates.version} en cours d'installation… L'application redémarre toute seule.</span>
                </div>
              )}
              {updates.state === 'available' && !apkAvailable && (
                <div className="banner update">
                  <Icon name="download" size={16} />
                  <span>Mise à jour {updates.version} disponible.</span>
                  <button className="btn small" onClick={() => { revealBars(); setTab('settings'); }}>Voir</button>
                </div>
              )}
              {apkAvailable && (
                <div className="banner update">
                  <Icon name="download" size={16} />
                  {nativeApkUpdater ? (
                    <>
                      <span>{apkStatusText(updates.version)}</span>
                      {apkCanStart && (
                        <button className="btn small primary" onClick={() => startApkUpdate(updates.apkUrl, updates.version)}>
                          {apkUpdate.state === 'error' || apkUpdate.state === 'cancelled' ? 'Réessayer' : 'Faire la mise à jour'}
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      <span>Mise à jour {updates.version} disponible.</span>
                      <button className="btn small" onClick={() => { revealBars(); setTab('settings'); }}>Voir</button>
                    </>
                  )}
                </div>
              )}
              {widgets.length > 0 && (
                <div
                  className={`dash-fit${fit ? ' on' : ''}`}
                  ref={dashWrapRef}
                  style={fit ? { height: fit.boxH } : undefined}
                >
                  <div
                    className={`grid${fit && fit.scale < 1 ? ' scaled' : ''}`}
                    style={
                      fit
                        ? {
                            gridTemplateColumns: `repeat(${fit.cols}, minmax(0, 1fr))`,
                            height: fit.gridH,
                            width: fit.naturalW || undefined,
                            ...(fit.scale < 1 ? { transform: `scale(${fit.scale})` } : null),
                          }
                        : undefined
                    }
                  >
                    {widgets.map((w) => (
                      <WidgetCard
                        key={w.id}
                        widget={w}
                        stats={stats}
                        history={history}
                        now={now}
                        artBase={artBase}
                        canControl={canControl}
                        controlHint={controlHint}
                        mediaOldServer={mediaOldServer}
                        onControl={sendControl}
                      />
                    ))}
                  </div>
                </div>
              )}
              {widgets.length === 0 && (
                <div className="empty">
                  <p>Aucun widget affiché.</p>
                  <button className="btn primary" onClick={() => setTab('widgets')}>Ajouter des widgets</button>
                </div>
              )}
              {widgets.length > 0 && (
                <p className="footnote" ref={footnoteRef}>
                  {live && !stale
                    ? `${stats.hostname || 'PC'} · ${stats.platform || ''}`
                    : conn === 'demo'
                      ? 'Mode démo : valeurs simulées'
                      : conn === 'error'
                        ? 'PC introuvable. Vérifiez l’adresse dans Réglages.'
                        : waitingData
                          ? 'Connexion au PC…'
                          : 'En attente du PC…'}
                </p>
              )}
            </>
          )}

          {tab === 'widgets' && (
            <div className="panel">
              <section>
                <h2>Personnaliser</h2>
                <p className="hint">{previewNote}</p>
                {serverOutdated && (
                  <p className="err-text">
                    Le serveur du PC utilise encore la version {serverVersion} : les changements de widgets ne partent pas vers le
                    téléphone. Sur le PC, icône Pitikapp près de l'horloge → Arrêter le serveur, relancez{' '}
                    <code>server/start-server.bat</code>, puis actualisez cette page.
                  </p>
                )}
                {widgets.length > 0 ? (
                  <div className="preview-box">
                    <div className="grid">
                      {widgets.map((w) => (
                        <WidgetCard
                          key={`p-${w.id}`}
                          widget={w}
                          stats={stats}
                          history={history}
                          now={now}
                          artBase={artBase}
                          canControl={canControl}
                          controlHint={controlHint}
                          mediaOldServer={mediaOldServer}
                          onControl={sendControl}
                        />
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="hint">Aucun widget à afficher.</p>
                )}
              </section>

              <section>
                <h2>Mes widgets</h2>
                <p className="hint">Valeurs en direct. Réorganisez, agrandissez ou retirez chaque widget : le changement s'applique tout de suite au téléphone et aux autres appareils connectés.</p>
                <div className="list">
                  {widgets.map((w, i) => {
                    const info = widgetLive(w.type, stats);
                    const def = info.def;
                    if (!def) return null;
                    return (
                      <WidgetRow key={w.id} info={info}>
                        <button className="icon-btn sm" disabled={i === 0} onClick={() => moveWidget(w.id, -1)} aria-label={`Monter ${def.label}`}>
                          <Icon name="chevronUp" size={16} />
                        </button>
                        <button className="icon-btn sm" disabled={i === widgets.length - 1} onClick={() => moveWidget(w.id, 1)} aria-label={`Descendre ${def.label}`}>
                          <Icon name="chevronDown" size={16} />
                        </button>
                        <button
                          className={`chip-btn${w.wide ? ' on' : ''}`}
                          onClick={() => toggleWide(w.id)}
                          aria-label={`Taille de ${def.label}`}
                        >
                          {w.wide ? 'Large' : 'Petit'}
                        </button>
                        <button className="icon-btn sm danger" onClick={() => removeWidget(w.id)} aria-label={`Retirer ${def.label}`}>
                          <Icon name="trash" size={16} />
                        </button>
                      </WidgetRow>
                    );
                  })}
                  {widgets.length === 0 && <p className="hint">Aucun widget pour l’instant.</p>}
                </div>
              </section>

              <section>
                <h2>Ajouter un widget</h2>
                <p className="hint">Le bouton « + » ajoute le widget au tableau de bord.</p>
                <div className="list">
                  {dispo.map((key) => {
                    const info = widgetLive(key, stats);
                    const def = info.def;
                    return (
                      <WidgetRow key={key} info={info}>
                        <button className="icon-btn sm accent" onClick={() => addWidget(key)} aria-label={`Ajouter ${def.label}`}>
                          <Icon name="plus" size={16} />
                        </button>
                      </WidgetRow>
                    );
                  })}
                  {dispo.length === 0 && <p className="hint">Tous les widgets sont affichés.</p>}
                </div>
              </section>
            </div>
          )}

          {tab === 'settings' && (
            <div className="panel">
              <section>
                <h2>Connexion au PC</h2>
                <p className="hint">
                  Sur le PC, lancez <code>server/start-server.bat</code>. Pour voir l'adresse du PC : icône Pitikapp près de
                  l'horloge → Adresse du PC. Recopiez-la ici.
                  Le PC et le téléphone doivent être sur le même Wi-Fi.
                </p>
                <form className="connect-form" onSubmit={submitAddress}>
                  <input
                    className="input"
                    value={addrInput}
                    onChange={(e) => setAddrInput(e.target.value)}
                    placeholder={`192.168.1.20:${DEFAULT_PORT}`}
                    inputMode="url"
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck="false"
                    aria-label="Adresse du PC"
                  />
                  <button className="btn primary" type="submit" disabled={conn === 'connecting'}>
                    <Icon name="refresh" size={16} />
                    {conn === 'connecting' ? 'Connexion…' : 'Connecter'}
                  </button>
                </form>
                {addrError && <p className="err-text">{addrError}</p>}
                <div className="status-line">
                  <span className={`pill pill-${statusKind}`}>
                    <span className="dot" />
                    {statusLabel}
                  </span>
                  {live && !stale && <span className="hint">{stats.hostname} · {stats.platform}</span>}
                  {(savedAddress || conn === 'demo' || online) && (
                    <button className="btn small" onClick={disconnectPc}>Changer de PC</button>
                  )}
                  {conn === 'demo' ? (
                    savedAddress ? (
                      <button className="btn small" onClick={reconnect}>Quitter le mode démo</button>
                    ) : null
                  ) : (!online || stale || conn === 'asleep') ? (
                    <button className="btn small" onClick={startDemo}>Utiliser le mode démo</button>
                  ) : null}
                </div>
                {serverOutdated && (
                  <p className="err-text">
                    Serveur du PC en version {serverVersion} : sur le PC, icône Pitikapp près de l'horloge → Arrêter le serveur,
                    puis relancez <code>server/start-server.bat</code> pour partager les réglages des widgets avec le téléphone.
                  </p>
                )}
              </section>

              <section>
                <h2>Affichage</h2>
                <p className="hint">Luminosité de l'écran. Le plein écran est toujours actif : les barres Android restent masquées.</p>
                <div className="setting-row column">
                  <div className="slider-head">
                    <span className="row-label">Luminosité</span>
                    <span className="slider-val">{brightness}%</span>
                  </div>
                  <input
                    className="slider"
                    type="range"
                    min="10"
                    max="100"
                    step="5"
                    value={brightness}
                    onChange={(e) => setBrightness(Number(e.target.value))}
                    aria-label="Luminosité"
                    style={{ '--fill': `${((brightness - 10) / 90) * 100}%` }}
                  />
                </div>
              </section>

              <section>
                <h2>Mises à jour</h2>
                <p className="hint">
                  L'application vérifie GitHub et installe toute seule les nouvelles versions de l'interface, sans
                  confirmation sur le téléphone. Quand une version modifie l'application Android, touchez « Faire la mise
                  à jour » : elle se télécharge et s'installe toute seule, sans passer par le navigateur. Interface :{' '}
                  <strong>{effectiveVersion}</strong> · APK : <strong>{apkVersion}</strong>.
                </p>
                <div className="setting-row">
                  <span className="row-label">Mises à jour automatiques</span>
                  <button
                    role="switch"
                    aria-checked={autoUpdate}
                    aria-label="Mises à jour automatiques"
                    className={`switch${autoUpdate ? ' on' : ''}`}
                    onClick={() => changeAutoUpdate(!autoUpdate)}
                  >
                    <span className="knob" />
                  </button>
                </div>
                <form
                  className="connect-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    runUpdateCheck(repoInput);
                  }}
                >
                  <input
                    className="input"
                    value={repoInput}
                    onChange={(e) => setRepoInput(e.target.value)}
                    placeholder="compte/pitikapp-rea"
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck="false"
                    aria-label="Dépôt GitHub"
                  />
                  <button
                    className="btn primary"
                    type="submit"
                    disabled={updates.state === 'checking' || updates.state === 'installing' || apkBusy}
                  >
                    <Icon name="refresh" size={16} />
                    {updates.state === 'checking' ? 'Vérification…' : 'Vérifier'}
                  </button>
                </form>
                {updates.state === 'installing' && (
                  <p className="ok-text">
                    <Icon name="download" size={14} /> Mise à jour {updates.version} en cours d'installation… L'application redémarre toute seule.
                  </p>
                )}
                {updates.state === 'available' && (
                  <div className="update-box">
                    <div className="update-title">
                      <Icon name="download" size={16} /> Version {updates.version} disponible
                    </div>
                    {updates.notes && <pre className="notes">{updates.notes}</pre>}
                    {apkAvailable ? (
                      renderApkBox()
                    ) : updates.webUrl ? (
                      <>
                        <p className="hint">
                          Nouvelle interface : elle s'installe toute seule au prochain essai automatique.
                        </p>
                        <div className="update-actions">
                          {nativeUpdater && (
                            <button
                              className="btn primary"
                              onClick={() => {
                                installingRef.current = true;
                                setUpdates({ ...updates, state: 'installing' });
                                try {
                                  native.installWebUpdate(updates.webUrl, updates.version);
                                } catch {
                                  installingRef.current = false;
                                  setUpdates(updates);
                                }
                              }}
                            >
                              <Icon name="download" size={16} /> Installer l'interface
                            </button>
                          )}
                          <button className="btn" onClick={() => openExternal(updates.pageUrl)}>
                            Détails
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="update-actions">
                        <button className="btn primary" onClick={() => openExternal(updates.pageUrl)}>
                          Voir la publication
                        </button>
                      </div>
                    )}
                  </div>
                )}
                {updates.state === 'uptodate' && (
                  <p className="ok-text"><Icon name="check" size={14} /> Vous avez la dernière version ({effectiveVersion}).</p>
                )}
                {updates.state === 'uptodate' && apkAvailable && renderApkBox()}
                {updates.state === 'norepo' && (
                  <p className="hint">Aucune publication trouvée pour ce dépôt. Vérifiez le nom (format compte/nom).</p>
                )}
                {updates.state === 'error' && <p className="err-text">{updates.message || 'Vérification impossible.'}</p>}
              </section>

              <section>
                <h2>Tableau de bord</h2>
                <p className="hint">Remettre les widgets par défaut.</p>
                <button className="btn" onClick={resetWidgets}>Réinitialiser les widgets</button>
              </section>

              <section>
                <h2>Configuration de départ</h2>
                <p className="hint">Refaire les questions du premier lancement (adresse du PC, affichage, widgets, mises à jour).</p>
                <button className="btn" onClick={openWizard}>
                  <Icon name="refresh" size={16} />
                  Refaire la configuration
                </button>
              </section>

              <p className="footnote center">Pitikapp Rea · {effectiveVersion}</p>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
