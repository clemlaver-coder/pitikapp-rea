// Pont USB entre le telephone et le PC : « adb reverse » ouvre le port du serveur
// (45800) sur le telephone (127.0.0.1). L'application Android se connecte alors par le
// cable USB, sans Wi-Fi. Le pont est remis en place tout seul : branchement du cable,
// reveil du PC, redemarrage du telephone.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';

const ADB_TIMEOUT_MS = 5000;

// Cherche adb : variable ADB, dossier du SDK Android, puis le PATH.
export function findAdb() {
  const exe = process.platform === 'win32' ? 'adb.exe' : 'adb';
  const list = [];
  if (process.env.ADB) list.push(process.env.ADB);
  for (const key of ['ANDROID_HOME', 'ANDROID_SDK_ROOT']) {
    if (process.env[key]) list.push(path.join(process.env[key], 'platform-tools', exe));
  }
  if (process.platform === 'win32') {
    const local = process.env.LOCALAPPDATA || '';
    if (local) {
      list.push(path.join(local, 'Android', 'Sdk', 'platform-tools', 'adb.exe'));
      list.push(path.join(local, 'Microsoft', 'WinGet', 'Links', 'adb.exe'));
    }
  }
  for (const dir of String(process.env.PATH || '').split(path.delimiter)) {
    if (dir) list.push(path.join(dir.replace(/^"|"$/g, ''), exe));
  }
  for (const file of list) {
    try {
      if (fs.statSync(file).isFile()) return file;
    } catch {}
  }
  return '';
}

function runAdb(adbPath, args) {
  return new Promise((resolve) => {
    execFile(adbPath, args, { timeout: ADB_TIMEOUT_MS, windowsHide: true }, (err, stdout, stderr) => {
      resolve({ ok: !err, out: String(stdout || ''), err: String(stderr || (err && err.message) || '') });
    });
  });
}

// Etat du pont. « run » est injectable pour les essais automatiques.
export function createUsbBridge({ port, log = () => {}, adbPath, run, intervalMs = 3000 }) {
  const adb = adbPath != null ? adbPath : findAdb();
  const exec = run || ((args) => runAdb(adb, args));
  const mapping = `tcp:${port}`;
  const waitLine = 'Pont USB : en attente du telephone (activez le debogage USB sur le telephone).';
  let state = '';
  let announced = '';
  // Vrai si un telephone etait branche au dernier essai (pour distinguer l'attente du debranchement).
  let phoneSeen = false;
  let busy = false;
  let stopped = false;
  let timer = null;

  // N'ecrit dans le journal que quand la situation change (pas de repetition toutes les 3 s).
  function announce(key, line) {
    if (announced === key) return;
    announced = key;
    log(line);
  }

  async function tick() {
    if (busy || stopped) return;
    busy = true;
    try {
      if (!adb) {
        state = 'noadb';
        announce('noadb', 'Pont USB : adb introuvable, connexion par Wi-Fi seulement.');
        return;
      }
      const devices = await exec(['devices']);
      const serials = [];
      if (devices.ok) {
        for (const line of devices.out.split(/\r?\n/)) {
          const m = /^(\S+)\t+device$/.exec(line.trim());
          if (m) serials.push(m[1]);
        }
      }
      if (serials.length === 0) {
        state = 'waiting';
        announce(phoneSeen ? 'gone' : 'wait', phoneSeen ? 'Pont USB : telephone debranche, attente du cable.' : waitLine);
        phoneSeen = false;
        return;
      }
      phoneSeen = true;
      // Un pont par appareil relie (-s <serie> : adb refuse la commande sans lui s'il y en a plusieurs).
      let mapped = 0;
      let reason = '';
      for (const serial of serials) {
        const list = await exec(['-s', serial, 'reverse', '--list']);
        const has = list.ok && list.out.split(/\r?\n/).some((line) => line.trim().split(/\s+/).filter((x) => x === mapping).length >= 2);
        if (has) {
          mapped += 1;
          continue;
        }
        const add = await exec(['-s', serial, 'reverse', mapping, mapping]);
        if (add.ok) mapped += 1;
        else if (!reason) reason = add.err.split(/\r?\n/).map((s) => s.trim()).find(Boolean) || 'erreur adb';
      }
      if (mapped > 0) {
        state = 'connected';
        announce('ready', `Pont USB pret : le telephone joint le PC sur 127.0.0.1:${port}.`);
        return;
      }
      state = 'waiting';
      announce('fail:' + reason, `Pont USB : pont refuse par adb (${reason}).`);
    } catch {
      // Erreur passagere (adb occupe, cable retire...) : le prochain essai reessaie.
    } finally {
      busy = false;
    }
  }

  return {
    start() {
      if (timer) return;
      tick();
      timer = setInterval(tick, intervalMs);
    },
    stop() {
      stopped = true;
      if (timer) clearInterval(timer);
      timer = null;
    },
    tick,
    getState: () => state,
  };
}
