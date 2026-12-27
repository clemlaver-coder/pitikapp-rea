export function cleanRepo(repo) {
  return String(repo || '')
    .trim()
    .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');
}

export function isValidRepo(repo) {
  return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo);
}

export function compareVersions(a, b) {
  const parse = (v) =>
    String(v || '')
      .replace(/^v/i, '')
      .split(/[.+-]/)
      .map((x) => parseInt(x, 10) || 0);
  const pa = parse(a);
  const pb = parse(b);
  const n = Math.max(pa.length, pb.length);
  for (let i = 0; i < n; i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d !== 0) return d > 0 ? 1 : -1;
  }
  return 0;
}

export async function checkForUpdate(repo, currentVersion) {
  const clean = cleanRepo(repo);
  if (!isValidRepo(clean)) return { state: 'norepo', repo: clean };
  let res;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    res = await fetch(`https://api.github.com/repos/${clean}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: controller.signal,
    });
  } catch {
    return { state: 'error', repo: clean, message: 'Pas de connexion à GitHub.' };
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 404) return { state: 'norepo', repo: clean };
  if (!res.ok) return { state: 'error', repo: clean, message: `GitHub a répondu ${res.status}.` };
  let data;
  try {
    data = await res.json();
  } catch {
    return { state: 'error', repo: clean, message: 'Réponse GitHub illisible.' };
  }
  const raw = String(data.tag_name || data.name || '').trim();
  if (!raw) return { state: 'error', repo: clean, message: 'Version introuvable dans la publication.' };
  const assets = Array.isArray(data.assets) ? data.assets : [];
  const apk = assets.find((a) => /\.apk$/i.test(a.name || ''));
  // Archive de l'interface (dist Vite) pour la mise a jour automatique sans passer par l'installateur Android.
  const web = assets.find((a) => /-web\.zip$/i.test(a.name || ''));
  // Le workflow ecrit « Partie Android modifiee : oui/non » dans la publication.
  // Une version qui ne change que l'interface n'a pas besoin d'un nouvel APK.
  const marker = /Partie Android modifi[^\n:]*:\s*(oui|non)/i.exec(data.body || '');
  const androidChanged = marker ? marker[1].toLowerCase() === 'oui' : null;
  const info = {
    repo: clean,
    version: raw.replace(/^v/i, ''),
    notes: (data.body || '').trim(),
    pageUrl: data.html_url || `https://github.com/${clean}/releases/latest`,
    apkUrl: apk ? apk.browser_download_url : null,
    webUrl: web ? web.browser_download_url : null,
    androidChanged,
  };
  if (compareVersions(info.version, currentVersion) > 0) return { state: 'available', ...info };
  return { state: 'uptodate', ...info };
}
