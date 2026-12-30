// Verifie l'origine d'un message (commande ou disposition) envoye au PC par WebSocket.
// Seuls le telephone (application Android, origine http://localhost) et les pages
// servies par ce PC (navigateur local) peuvent piloter le PC et changer l'ecran.
// Une page ouverte sur un autre site (autre origine ou autre port) ne peut rien envoyer.
// Sans en-tete Origin, rien n'est accepte : par le pont USB (adb reverse), une connexion
// arrive avec l'adresse 127.0.0.1, comme un programme du PC ; seule la page de
// l'application (qui envoie toujours Origin) doit pouvoir commander le PC.

export function isAllowedCommandOrigin(origin, requestHost, localHosts) {
  if (!origin) return false;
  let u;
  try {
    u = new URL(origin);
  } catch {
    return false;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
  let h = u.hostname.toLowerCase();
  if (h.startsWith('[') && h.endsWith(']')) h = h.slice(1, -1);
  // Application Android (WebView) installee sur le telephone.
  if (h === 'localhost' || h === '127.0.0.1' || h === '::1') return true;
  let req;
  try {
    req = new URL(`http://${requestHost || ''}`);
  } catch {
    return false;
  }
  const reqHost = req.hostname.toLowerCase();
  if (h !== reqHost && !(localHosts && localHosts.has(h))) return false;
  const reqPort = req.port || '80';
  const originPort = u.port || (u.protocol === 'https:' ? '443' : '80');
  return originPort === reqPort;
}
