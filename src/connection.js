// Adresses essayees pour joindre le serveur du PC.
export const DEFAULT_PORT = 45800;

// Adresse par cable USB : le serveur du PC ouvre le port du telephone (127.0.0.1)
// vers le sien avec « adb reverse ». Le port est celui de l'adresse enregistree.
export function usbAddress(addr) {
  const m = /:(\d+)$/.exec(String(addr || ''));
  return `127.0.0.1:${m ? m[1] : DEFAULT_PORT}`;
}

// Dans l'application Android, le cable USB est essaye d'abord, puis l'adresse Wi-Fi.
// Dans le navigateur du PC (ou d'un autre appareil), seule l'adresse enregistree sert.
export function connectionCandidates(addr, hasNative) {
  if (!addr) return [];
  if (!hasNative) return [addr];
  const usb = usbAddress(addr);
  return usb === addr ? [addr] : [usb, addr];
}
