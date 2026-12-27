import React, { useState } from 'react';
import { Icon, WIDGET_CATALOG, defaultWide } from './widgets.jsx';
import { APP_VERSION, DEFAULT_UPDATE_REPO } from './config.js';
import { cleanRepo, isValidRepo } from './updater.js';

const DEFAULT_PORT = 45800;
const STEPS = ['Bienvenue', 'PC', 'Affichage', 'Widgets', 'Mises à jour', 'Terminé'];
const CATALOG_KEYS = Object.keys(WIDGET_CATALOG);
const DEFAULT_TYPES = ['cpu', 'gpu', 'ram', 'cpuTemp', 'gpuTemp', 'temps', 'netDown'];

function parseAddress(input) {
  let s = (input || '').trim().replace(/^wss?:\/\//i, '').replace(/\/.*$/, '');
  if (!s) return null;
  if (!/:\d+$/.test(s)) s += `:${DEFAULT_PORT}`;
  return s;
}

/**
 * Assistant du premier lancement : pose toutes les questions de configuration
 * (PC, affichage, widgets, mises a jour) avant d'afficher le tableau de bord.
 */
export default function SetupWizard({ initial, theme, setTheme, brightness, setBrightness, onFinish, onCancel }) {
  const initialWidgets = Array.isArray(initial.widgets) ? initial.widgets : [];
  const [step, setStep] = useState(0);
  const [address, setAddress] = useState(initial.address || '');
  const [demo, setDemo] = useState(false);
  const [selected, setSelected] = useState(() => {
    const types = initialWidgets.map((w) => w.type).filter((t) => WIDGET_CATALOG[t]);
    return types.length ? types : DEFAULT_TYPES;
  });
  const [autoUpdate, setAutoUpdate] = useState(initial.autoUpdate !== false);
  const [repo, setRepo] = useState(initial.repo || DEFAULT_UPDATE_REPO);
  const [error, setError] = useState('');

  const toggleWidget = (type) => {
    setError('');
    setSelected((s) => (s.includes(type) ? s.filter((t) => t !== type) : [...s, type]));
  };

  // Garde l'ordre et la taille des widgets deja configures, puis ajoute les nouveaux choisis.
  const buildWidgets = () => {
    const list = [];
    for (const w of initialWidgets) {
      if (selected.includes(w.type) && !list.some((x) => x.type === w.type)) list.push(w);
    }
    for (const type of CATALOG_KEYS) {
      if (selected.includes(type) && !list.some((x) => x.type === type)) {
        list.push({ id: `w${Date.now()}${list.length}`, type, wide: defaultWide(type) });
      }
    }
    return list;
  };

  const next = () => {
    setError('');
    if (step === 1 && !demo && !parseAddress(address)) {
      setError("Entrez l'adresse du PC (icône Pitikapp près de l'horloge → Adresse du PC).");
      return;
    }
    if (step === 3 && selected.length === 0) {
      setError('Choisissez au moins un widget à afficher.');
      return;
    }
    if (step === 4) {
      const clean = cleanRepo(repo || DEFAULT_UPDATE_REPO);
      if (!isValidRepo(clean)) {
        setError('Le dépôt GitHub doit être au format compte/nom-du-depot.');
        return;
      }
      setRepo(clean);
    }
    setStep((s) => Math.min(STEPS.length - 1, s + 1));
  };
  const back = () => {
    setError('');
    setStep((s) => Math.max(0, s - 1));
  };

  const finish = () => {
    onFinish({
      address: demo ? '' : parseAddress(address),
      demo,
      widgets: buildWidgets(),
      autoUpdate,
      repo: cleanRepo(repo || DEFAULT_UPDATE_REPO),
    });
  };

  return (
    <main className="setup">
      <section className="setup-card wizard-card" aria-label="Configuration de départ">
        <div className="wizard-head">
          <div className="wizard-head-row">
            <span className="wizard-count">Étape {step + 1} sur {STEPS.length} · {STEPS[step]}</span>
            {onCancel && (
              <button className="wizard-cancel" onClick={onCancel} aria-label="Fermer la configuration">
                Fermer
              </button>
            )}
          </div>
          <div className="wizard-dots" aria-hidden="true">
            {STEPS.map((s, i) => (
              <span key={s} className={`wizard-dot${i === step ? ' on' : ''}${i < step ? ' done' : ''}`} />
            ))}
          </div>
        </div>

        {step === 0 && (
          <>
            <span className="setup-logo"><Icon name="dash" size={26} /></span>
            <h1>Bienvenue dans Pitikapp</h1>
            <p className="setup-lead">
              Pitikapp transforme un téléphone ou une tablette en écran de surveillance fixe pour votre PC :
              il reste allumé en permanence et affiche les vraies valeurs du PC, sans avoir à y toucher.
            </p>
            <ul className="wizard-list">
              <li>Quelques questions pour tout configurer correctement.</li>
              <li>Ensuite, l'écran affiche le tableau de bord seul, sans barres en haut ni en bas.</li>
              <li>Pour changer les widgets plus tard : ouvrez le tableau de bord sur le PC (navigateur, onglet « Personnaliser »). L'écran du boîtier suit tout seul, sans être touché.</li>
              <li>Les mises à jour s'installent toutes seules : l'interface en arrière-plan, et l'application Android avec le bouton « Faire la mise à jour ».</li>
            </ul>
          </>
        )}

        {step === 1 && (
          <>
            <h1>Adresse du PC</h1>
            <p className="setup-lead">Sur le PC, lancez le serveur, puis recopiez l'adresse du PC affichée par son icône près de l'horloge.</p>
            <ol className="setup-steps">
              <li>
                Sur le PC, lancez <code>server/start-server.bat</code>. Pour voir aussi la température du processeur,
                lancez plutôt <code>server/start-server-admin.bat</code> (Windows demande l'accord administrateur).
              </li>
              <li>Le serveur n'a pas de fenêtre : cliquez sur l'icône Pitikapp près de l'horloge (icônes masquées) → <strong>Adresse du PC</strong>. Exemple : <code>192.168.1.20:{DEFAULT_PORT}</code>.</li>
              <li>Le téléphone et le PC doivent être sur le même Wi-Fi.</li>
            </ol>
            <form
              className="connect-form"
              onSubmit={(e) => {
                e.preventDefault();
                next();
              }}
            >
              <input
                className="input"
                value={address}
                onChange={(e) => {
                  setAddress(e.target.value);
                  setDemo(false);
                }}
                placeholder={`192.168.1.20:${DEFAULT_PORT}`}
                inputMode="url"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck="false"
                aria-label="Adresse du PC"
              />
            </form>
            <button
              className={`link-btn${demo ? ' chosen' : ''}`}
              onClick={() => {
                setDemo((d) => !d);
                setError('');
              }}
            >
              {demo ? '✓ Mode démo choisi (sans PC)' : 'Essayer sans PC (mode démo)'}
            </button>
          </>
        )}

        {step === 2 && (
          <>
            <h1>Affichage</h1>
            <p className="setup-lead">Choisissez le thème et la luminosité de l'écran. Le résultat s'applique tout de suite.</p>
            <div className="wizard-row">
              <span className="row-label">Thème</span>
              <div className="segmented" role="group" aria-label="Thème">
                <button className={theme === 'dark' ? 'on' : ''} onClick={() => setTheme('dark')}>
                  <Icon name="moon" size={15} />
                  Sombre
                </button>
                <button className={theme === 'light' ? 'on' : ''} onClick={() => setTheme('light')}>
                  <Icon name="sun" size={15} />
                  Clair
                </button>
              </div>
            </div>
            <div className="wizard-row column">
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
          </>
        )}

        {step === 3 && (
          <>
            <h1>Widgets à afficher</h1>
            <p className="setup-lead">
              Choisissez ce que le tableau de bord montre. Vous pourrez ajouter, retirer, agrandir et
              réordonner les widgets plus tard, depuis le PC (onglet « Personnaliser » dans le navigateur) :
              l'écran du boîtier suit tout seul.
            </p>
            <div className="list wizard-widgets">
              {CATALOG_KEYS.map((type) => {
                const def = WIDGET_CATALOG[type];
                const on = selected.includes(type);
                return (
                  <button
                    key={type}
                    className={`wrow wizard-widget${on ? ' on' : ''}`}
                    onClick={() => toggleWidget(type)}
                    aria-pressed={on}
                  >
                    <span className="wrow-main">
                      <span className="card-icon" style={{ color: def.color, background: `${def.color}1f` }}>
                        <Icon name={def.icon} size={16} />
                      </span>
                      <span className="wrow-name">{def.label}</span>
                    </span>
                    <span className={`wrow-check${on ? ' on' : ''}`}>{on && <Icon name="check" size={14} />}</span>
                  </button>
                );
              })}
            </div>
          </>
        )}

        {step === 4 && (
          <>
            <h1>Mises à jour</h1>
            <p className="setup-lead">
              Le boîtier se met à jour sans que vous y touchiez : l'application vérifie GitHub et installe seule
              les nouvelles versions de l'interface, sans confirmation sur le téléphone. Quand une version modifie
              l'application Android, le bouton « Faire la mise à jour » la télécharge et l'installe sans navigateur
              (silencieusement sur Android 12 et plus, sinon Android demande de toucher « Mettre à jour »).
            </p>
            <div className="setting-row">
              <span className="row-label">Mises à jour automatiques</span>
              <button
                role="switch"
                aria-checked={autoUpdate}
                aria-label="Mises à jour automatiques"
                className={`switch${autoUpdate ? ' on' : ''}`}
                onClick={() => setAutoUpdate((v) => !v)}
              >
                <span className="knob" />
              </button>
            </div>
            <label className="wizard-label" htmlFor="wizard-repo">Dépôt GitHub des versions</label>
            <input
              id="wizard-repo"
              className="input"
              value={repo}
              onChange={(e) => setRepo(e.target.value)}
              placeholder="compte/nom-du-depot"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck="false"
            />
            <p className="hint">
              Laissez <code>{DEFAULT_UPDATE_REPO}</code> pour les versions officielles de Pitikapp Rea.
              Version actuelle : {APP_VERSION}.
            </p>
          </>
        )}

        {step === 5 && (
          <>
            <span className="setup-logo"><Icon name="check" size={26} /></span>
            <h1>Tout est prêt</h1>
            <div className="wizard-recap">
              <div><span>Connexion</span><strong>{demo ? 'Mode démo (sans PC)' : parseAddress(address)}</strong></div>
              <div><span>Thème</span><strong>{theme === 'dark' ? 'Sombre' : 'Clair'}</strong></div>
              <div><span>Luminosité</span><strong>{brightness} %</strong></div>
              <div><span>Widgets</span><strong>{selected.length} affiché{selected.length > 1 ? 's' : ''}</strong></div>
              <div><span>Mises à jour</span><strong>{autoUpdate ? 'Automatiques' : 'Manuelles'}</strong></div>
            </div>
            <p className="setup-lead">
              Le tableau de bord s'affiche en plein écran, sans barres, et n'a plus besoin d'être touché.
              Pour changer les widgets plus tard, ouvrez-le sur le PC (navigateur, onglet « Personnaliser »).
            </p>
          </>
        )}

        {error && <p className="err-text">{error}</p>}

        <div className="wizard-actions">
          {step > 0 && step < STEPS.length - 1 && (
            <button className="btn" onClick={back}>Précédent</button>
          )}
          {step < STEPS.length - 1 ? (
            <button className="btn primary" onClick={next}>{step === 0 ? 'Commencer' : 'Suivant'}</button>
          ) : (
            <button className="btn primary" onClick={finish}>
              <Icon name="check" size={16} />
              Afficher le tableau de bord
            </button>
          )}
        </div>
      </section>
    </main>
  );
}
