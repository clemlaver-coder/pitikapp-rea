import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Icon,
  WIDGET_CATALOG,
  DEFAULT_WIDGETS,
  makeDemoStats,
  makeEmptyStats,
  tempColor,
} from './widgets.jsx';
import { APP_VERSION, DEFAULT_UPDATE_REPO } from './config.js';
import { checkForUpdate, cleanRepo, isValidRepo } from './updater.js';

const DEFAULT_PORT = 45800;
const SLEEP_AFTER_MS = 4500;
const LS = {
  theme: 'pitikapp.theme',
  widgets: 'pitikapp.widgets',
  address: 'pitikapp.address',
  fullscreen: 'pitikapp.fullscreen',
  brightness: 'pitikapp.brightness',
  repo: 'pitikapp.repo',
};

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
    <article className={`card${widget.wide ? ' wide' : ''}`}>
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

function WidgetCard({ widget, stats, history }) {
  const def = WIDGET_CATALOG[widget.type];
  if (!def) return null;
  if (def.custom === 'temps') return <TempCard stats={stats} widget={widget} />;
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
  // Au premier lancement, on demande l'adresse du PC : aucune valeur simulée par défaut.
  const [conn, setConn] = useState(() => (load(LS.address, '') ? 'connecting' : 'setup'));
  const [stats, setStats] = useState(makeEmptyStats);
  const [dataReady, setDataReady] = useState(false);
  const [history, setHistory] = useState({});
  const [now, setNow] = useState(() => Date.now());
  const [revealed, setRevealed] = useState(false);
  const [fullscreen, setFullscreen] = useState(() => !!load(LS.fullscreen, false));
  const [brightness, setBrightness] = useState(() => {
    const b = Number(load(LS.brightness, 100));
    return Number.isFinite(b) ? Math.min(100, Math.max(10, b)) : 100;
  });
  const [repoInput, setRepoInput] = useState(() => load(LS.repo, DEFAULT_UPDATE_REPO));
  const [updates, setUpdates] = useState({ state: 'idle' });

  const wsRef = useRef(null);
  const retryRef = useRef(null);
  const lastMsgRef = useRef(0);
  const connectedAtRef = useRef(0);
  const wasOnlineRef = useRef(false);
  const autoRef = useRef(!!load(LS.address, ''));
  const connectRef = useRef(null);
  const fullscreenRef = useRef(fullscreen);
  const brightnessRef = useRef(brightness);
  fullscreenRef.current = fullscreen;
  brightnessRef.current = brightness;

  const hasNative = typeof window !== 'undefined' && !!window.PitikNav && !!(window.PitikNav.setFullscreen || window.PitikNav.setBrightness);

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

  // ---------- Plein écran ----------
  useEffect(() => {
    save(LS.fullscreen, fullscreen);
    const n = getNative();
    if (n && n.setFullscreen) {
      try {
        n.setFullscreen(fullscreen);
        return;
      } catch {}
    }
    try {
      if (fullscreen) {
        if (!document.fullscreenElement) {
          const p = document.documentElement.requestFullscreen?.();
          if (p && p.catch) p.catch(() => setFullscreen(false));
        }
      } else if (document.fullscreenElement) {
        document.exitFullscreen?.()?.catch?.(() => {});
      }
    } catch {}
  }, [fullscreen]);

  useEffect(() => {
    const onChange = () => {
      const n = getNative();
      if (!n && !document.fullscreenElement && fullscreenRef.current) setFullscreen(false);
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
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
        if (n.setFullscreen) n.setFullscreen(fullscreenRef.current);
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
    setTargetAddr(addr);
    if (!opts.silent) {
      setConn('connecting');
      setRevealed(false);
      setStats(makeEmptyStats());
      setHistory({});
    }
    let ws;
    try {
      ws = new WebSocket(`ws://${addr}`);
    } catch {
      autoRef.current = false;
      if (!opts.silent) setConn('error');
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
        }
      } catch {}
    };
    ws.onerror = () => {
      if (!opened && !opts.silent && !opts.auto && wsRef.current === ws) setConn('error');
    };
    ws.onclose = () => {
      if (wsRef.current !== ws) return;
      wsRef.current = null;
      clearTimeout(openTimer);
      autoRef.current = false;
      const sleepMode = opts.silent || opts.auto;
      if (sleepMode || wasOnlineRef.current) {
        // PC en veille, serveur arrêté ou PC introuvable au lancement : écran noir + reconnexion auto
        setConn('asleep');
        retryRef.current = setTimeout(() => {
          retryRef.current = null;
          connectRef.current(addr, { silent: true });
        }, 4000);
      } else {
        setConn('error');
      }
    };
  }, [closeSocket, pushHistory]);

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
    wasOnlineRef.current = false;
    setSavedAddress('');
    setTargetAddr('');
    setAddrInput('');
    setStats(makeEmptyStats());
    setHistory({});
    setRevealed(false);
    setAddrError('');
    setTab('dashboard');
    setConn('setup');
  }, [closeSocket]);

  // ---------- Mises à jour GitHub ----------
  const runUpdateCheck = useCallback(async (repoValue) => {
    const clean = cleanRepo(repoValue);
    setRepoInput(clean);
    save(LS.repo, clean);
    setUpdates({ state: 'checking' });
    const r = await checkForUpdate(clean, APP_VERSION);
    setUpdates(r);
    return r;
  }, []);

  useEffect(() => {
    const savedRepo = cleanRepo(load(LS.repo, DEFAULT_UPDATE_REPO));
    if (!isValidRepo(savedRepo)) return;
    if (savedRepo === DEFAULT_UPDATE_REPO && /^votre-compte\//i.test(savedRepo)) return;
    let cancelled = false;
    checkForUpdate(savedRepo, APP_VERSION)
      .then((r) => {
        if (!cancelled) setUpdates((u) => (u.state === 'idle' ? r : u));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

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

  // ---------- Widgets ----------
  const addWidget = (type) => setWidgets((w) => [...w, { id: `w${Date.now()}`, type, wide: WIDGET_CATALOG[type]?.custom === 'temps' }]);
  const removeWidget = (id) => setWidgets((w) => w.filter((x) => x.id !== id));
  const toggleWide = (id) => setWidgets((w) => w.map((x) => (x.id === id ? { ...x, wide: !x.wide } : x)));
  const moveWidget = (id, dir) => {
    setWidgets((w) => {
      const i = w.findIndex((x) => x.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= w.length) return w;
      const copy = [...w];
      [copy[i], copy[j]] = [copy[j], copy[i]];
      return copy;
    });
  };
  const resetWidgets = () => setWidgets(DEFAULT_WIDGETS);

  const activeTypes = useMemo(() => new Set(widgets.map((w) => w.type)), [widgets]);
  const dispo = Object.keys(WIDGET_CATALOG).filter((k) => !activeTypes.has(k));

  const submitAddress = (e) => {
    e.preventDefault();
    if (!parseAddress(addrInput)) {
      setAddrError("Entrez l'adresse affichée sur la fenêtre du serveur.");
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

  // ---------- Écran de connexion (premier lancement) ----------
  if (conn === 'setup') {
    return (
      <div className="app">
        {!hasNative && brightness < 100 && (
          <div className="dim-layer" style={{ opacity: ((100 - brightness) / 100) * 0.8 }} />
        )}
        <header className="topbar">
          <div className="brand">
            <span className="logo"><Icon name="dash" size={18} /></span>
            <span className="brand-name">Pitikapp</span>
          </div>
          <div className="topbar-right">
            <button
              className="icon-btn"
              aria-label="Changer de thème"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            >
              <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={18} />
            </button>
          </div>
        </header>
        <main className="setup">
          <section className="setup-card">
            <span className="setup-logo"><Icon name="dash" size={26} /></span>
            <h1>Connectez votre PC</h1>
            <p className="setup-lead">
              Pitikapp affiche les vraies valeurs de votre PC : utilisation du processeur et de la carte graphique,
              températures, mémoire, ventilateur, réseau et disque.
            </p>
            <ol className="setup-steps">
              <li>
                Sur le PC, lancez <code>server/start-server.bat</code>. Pour voir aussi la température du processeur,
                lancez plutôt <code>server/start-server-admin.bat</code> (Windows demande l’accord administrateur).
              </li>
              <li>La fenêtre du serveur affiche une adresse, par exemple <code>192.168.0.20:{DEFAULT_PORT}</code>.</li>
              <li>Saisissez-la ci-dessous. Le téléphone et le PC doivent être sur le même Wi-Fi.</li>
            </ol>
            <form className="connect-form" onSubmit={submitAddress}>
              <input
                className="input"
                value={addrInput}
                onChange={(e) => setAddrInput(e.target.value)}
                placeholder={`192.168.0.20:${DEFAULT_PORT}`}
                inputMode="url"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck="false"
                aria-label="Adresse du PC"
              />
              <button className="btn primary" type="submit">
                <Icon name="wifi" size={16} />
                Connecter
              </button>
            </form>
            {addrError && <p className="err-text">{addrError}</p>}
            <button className="link-btn" onClick={startDemo}>Essayer sans PC (mode démo)</button>
          </section>
        </main>
      </div>
    );
  }

  if (blank) {
    return <div className="blank-screen" onClick={handleBlankTap} role="button" aria-label="Écran noir" />;
  }

  return (
    <div className="app">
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
            aria-label={fullscreen ? 'Quitter le plein écran' : 'Plein écran'}
            title={fullscreen ? 'Quitter le plein écran' : 'Plein écran'}
            onClick={() => setFullscreen((v) => !v)}
          >
            <Icon name={fullscreen ? 'compress' : 'expand'} size={18} />
          </button>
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
              onClick={() => setTab(t.id)}
            >
              <span className="nav-ico">
                <Icon name={t.icon} size={20} />
                {t.id === 'settings' && updates.state === 'available' && <span className="nav-dot" />}
              </span>
              <span>{t.label}</span>
            </button>
          ))}
        </nav>

        <main className="content">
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
                  <span>PC introuvable ({targetAddr || savedAddress}). Lancez le serveur sur le PC, puis réessayez.</span>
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
              {updates.state === 'available' && (
                <div className="banner update">
                  <Icon name="download" size={16} />
                  <span>Mise à jour {updates.version} disponible.</span>
                  <button className="btn small primary" onClick={() => setTab('settings')}>Voir</button>
                </div>
              )}
              <div className="grid">
                {widgets.map((w) => (
                  <WidgetCard key={w.id} widget={w} stats={stats} history={history} />
                ))}
              </div>
              {widgets.length === 0 && (
                <div className="empty">
                  <p>Aucun widget affiché.</p>
                  <button className="btn primary" onClick={() => setTab('widgets')}>Ajouter des widgets</button>
                </div>
              )}
              {widgets.length > 0 && (
                <p className="footnote">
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
                {widgets.length > 0 ? (
                  <div className="preview-box">
                    <div className="grid">
                      {widgets.map((w) => (
                        <WidgetCard key={`p-${w.id}`} widget={w} stats={stats} history={history} />
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="hint">Aucun widget à afficher.</p>
                )}
              </section>

              <section>
                <h2>Mes widgets</h2>
                <p className="hint">Valeurs en direct. Réorganisez, agrandissez ou retirez chaque widget.</p>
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
                <p className="hint">Touchez « + » pour l’afficher sur le tableau de bord.</p>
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
                  Sur le PC, lancez <code>server/start-server.bat</code>. Il affiche une adresse à recopier ici.
                  Le PC et le téléphone doivent être sur le même Wi-Fi.
                </p>
                <form className="connect-form" onSubmit={submitAddress}>
                  <input
                    className="input"
                    value={addrInput}
                    onChange={(e) => setAddrInput(e.target.value)}
                    placeholder={`192.168.0.20:${DEFAULT_PORT}`}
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
              </section>

              <section>
                <h2>Affichage</h2>
                <p className="hint">Plein écran et luminosité de l'écran.</p>
                <div className="setting-row">
                  <span className="row-label">Plein écran</span>
                  <button
                    role="switch"
                    aria-checked={fullscreen}
                    aria-label="Plein écran"
                    className={`switch${fullscreen ? ' on' : ''}`}
                    onClick={() => setFullscreen((v) => !v)}
                  >
                    <span className="knob" />
                  </button>
                </div>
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
                  L'application vérifie les nouvelles versions publiées sur GitHub Releases.
                  Version actuelle : <strong>{APP_VERSION}</strong>.
                </p>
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
                  <button className="btn primary" type="submit" disabled={updates.state === 'checking'}>
                    <Icon name="refresh" size={16} />
                    {updates.state === 'checking' ? 'Vérification…' : 'Vérifier'}
                  </button>
                </form>
                {updates.state === 'available' && (
                  <div className="update-box">
                    <div className="update-title">
                      <Icon name="download" size={16} /> Version {updates.version} disponible
                    </div>
                    {updates.notes && <pre className="notes">{updates.notes}</pre>}
                    <div className="update-actions">
                      <button className="btn primary" onClick={() => openExternal(updates.apkUrl || updates.pageUrl)}>
                        <Icon name="download" size={16} />
                        {updates.apkUrl ? "Télécharger l'APK" : 'Voir la publication'}
                      </button>
                      {updates.apkUrl && (
                        <button className="btn" onClick={() => openExternal(updates.pageUrl)}>Détails</button>
                      )}
                    </div>
                  </div>
                )}
                {updates.state === 'uptodate' && (
                  <p className="ok-text"><Icon name="check" size={14} /> Vous avez la dernière version ({APP_VERSION}).</p>
                )}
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

              <p className="footnote center">Pitikapp Rea · {APP_VERSION}</p>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
