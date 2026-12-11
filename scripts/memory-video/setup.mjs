// Sets up a local show like the evening: package imported, greetings posted in order, state saved.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const require = createRequire('/home/claude/spectrastage/apps/server/package.json');
const WebSocket = require('ws');
const BASE = process.env.BASE || 'http://127.0.0.1:3100';
const GR = process.argv[2], PKG = process.argv[3], OUT = process.argv[4];
const api = async (m, p, body, token, ct = 'application/json') => {
  const r = await fetch(BASE + p, { method: m, headers: { 'content-type': ct, ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : ct === 'application/json' ? JSON.stringify(body) : body });
  const t = await r.text(); let d; try { d = JSON.parse(t) } catch { d = t }
  return { status: r.status, data: d };
};
const s = await api('POST', '/api/sessions', { name: 'DP World Weihnachtsfeier', themeId: 'winter', locale: 'de' });
const token = s.data.ownerToken;
const ws = new WebSocket(BASE.replace('http', 'ws') + '/ws');
let state = null; let secrets = null; const waiters = [];
ws.on('message', (raw) => { const m = JSON.parse(raw.toString()); if (m.type === 'snapshot') { state = m.state; if (m.secrets) secrets = m.secrets; } for (const w of [...waiters]) if (w.p(m)) { waiters.splice(waiters.indexOf(w), 1); w.r(m); } });
await new Promise((r) => ws.on('open', r));
ws.send(JSON.stringify({ type: 'hello', protocol: 2, token, clientId: 'memvid-setup' }));
const wait = (p) => new Promise((r) => waiters.push({ p, r }));
await wait((m) => m.type === 'snapshot');
const cmd = async (c) => { const id = 'c' + Math.random().toString(36).slice(2, 12); ws.send(JSON.stringify({ type: 'cmd', id, cmd: c })); const m = await wait((m) => (m.type === 'ack' || m.type === 'nack') && m.id === id); if (m.type === 'nack') console.log('NACK', c.t, m); return m; };
const pk = await api('POST', '/api/package', readFileSync(PKG), token, 'application/zip');
console.log('package', pk.status, JSON.stringify(pk.data).slice(0, 300));
await cmd({ t: 'session.setLook', look: 'images' });
await cmd({ t: 'session.setCards', cards: 'frame' });
await cmd({ t: 'guest.setup', open: true, sec: 12, where: 'main' });
await new Promise((r) => setTimeout(r, 300));
const code = state.guestWall.code;
const list0 = JSON.parse(readFileSync(GR + '/gruesse.json', 'utf8'));
const list = [...list0.filter((g) => g.fx), ...list0.filter((g) => !g.fx)];
const dataUrl = (f) => { const ext = f.split('.').pop(); const mime = ext === 'jpg' ? 'image/jpeg' : 'image/' + ext; return `data:${mime};base64,` + readFileSync(f).toString('base64'); };
const map = {};
for (const g of list) {
  const body = { name: g.name, text: g.text, consent: true };
  if (g.fx) { body.fx = g.fx; delete body.consent; }
  if (g.photo) {
    body.photo = dataUrl(`${GR}/fotos/${g.file}.jpg`);
    body.aspect = g.aspect;
    for (const e of ['webp', 'png']) if (existsSync(`${GR}/freigestellt/${g.file}.${e}`) && g.cut) body.cut = dataUrl(`${GR}/freigestellt/${g.file}.${e}`);
    if (g.whole) body.whole = true;
  }
  const before = new Set((state.greetings ?? []).map((x) => x.id));
  const r = await api('POST', `/api/guest/${code}`, body);
  if (r.status !== 201) console.log('guest', g.nr, r.status, r.data);
  await new Promise((r) => setTimeout(r, 250));
  const nu = (state.greetings ?? []).find((x) => !before.has(x.id));
  if (nu) map[nu.id] = g.nr;
}
await new Promise((r) => setTimeout(r, 1000));
writeFileSync(OUT, JSON.stringify({ token, state, map }, null, 1));
console.log('greetings', state.greetings.length, 'surfaces', state.surfaces.map((x) => x.name + ':' + x.kind).join(', '));
ws.close();
