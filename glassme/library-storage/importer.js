import { Jar, parseManifest, decodeText } from '../emulator-core/jar.js';

export const RESOLUTIONS = ['128x128', '128x160', '176x208', '176x220', '208x208', '240x320', '320x240'];
const DEFAULT_RESOLUTION = '240x320';

/** Finds the screen size a game was made for from its manifest, then its file name. */
export function targetResolution(props, fileName = '') {
  const hints = ['Nokia-MIDlet-Original-Display-Size', 'Nokia-MIDlet-Target-Display-Size', 'MIDxlet-ScreenSize', 'MIDlet-Screen-Size'].map((k) => props[k]).concat(fileName);
  for (const h of hints) {
    const m = /(\d{3})\s*[x×,_*]\s*(\d{3})/i.exec(h ?? '');
    if (m) { const w = +m[1], v = +m[2]; if (w >= 96 && v >= 65 && w <= 640 && v <= 640) return `${w}x${v}`; }
  }
  return DEFAULT_RESOLUTION;
}

/** Reads one JAR (and optional JAD text) into a library entry. Throws with a user-readable message. */
export function readGame(buffer, fileName, jad = null) {
  const jar = new Jar(buffer), mf = jar.get('META-INF/MANIFEST.MF');
  const props = { ...(mf ? parseManifest(decodeText(mf)) : {}), ...(jad ? parseManifest(jad) : {}) };
  const first = (props['MIDlet-1'] ?? '').split(',').map((s) => s.trim());
  if (first.length < 3 || !first[2]) throw new Error(`${fileName} is not a Java ME game: its manifest lists no MIDlet.`);
  const iconPath = (first[1] || props['MIDlet-Icon'] || '').replace(/^\//, '');
  let icon = null;
  try { icon = iconPath ? jar.get(iconPath) : null; } catch { /* a broken icon should not block the import */ }
  return {
    title: props['MIDlet-Name'] || first[0] || fileName.replace(/\.jar$/i, ''), vendor: props['MIDlet-Vendor'] || 'Unknown vendor', version: props['MIDlet-Version'] || '',
    resolution: targetResolution(props, fileName), icon, jad: jad ? parseManifest(jad) : null, jar: buffer, size: buffer.byteLength,
  };
}

/** Stable id, so importing the same game twice updates it and keeps its saves. */
export const gameId = (g) => `${g.title}|${g.vendor}`.toLowerCase();

/** Pairs .jad files with their .jar by name. Returns { games, problems }. */
export async function importFiles(files) {
  const list = [...files], games = [], problems = [], base = (f) => f.name.replace(/\.(jar|jad)$/i, '').toLowerCase();
  const jads = list.filter((f) => /\.jad$/i.test(f.name)), jars = list.filter((f) => !/\.jad$/i.test(f.name));
  for (const f of jars) {
    try {
      const jad = jads.find((j) => base(j) === base(f)) ?? (jars.length === 1 && jads.length === 1 ? jads[0] : null);
      if (jad) jad.used = true;
      games.push(readGame(await f.arrayBuffer(), f.name, jad ? await jad.text() : null));
    } catch (e) { problems.push(e.message.includes(f.name) ? e.message : `${f.name}: ${e.message}`); }
  }
  for (const j of jads) if (!j.used) problems.push(`${j.name} only describes a game. Select its .jar file together with it.`);
  return { games, problems };
}
