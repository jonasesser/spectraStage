// Grußbuch (PDF): every greeting as it was seen on the wall, with name, time and text.
// usage: node booklet.mjs <gruesse.json> <stills.json> <stillsDir> <logo.png> <out.pdf>
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const [grP, stP, dir, logo, out] = process.argv.slice(2);
const gr = JSON.parse(readFileSync(grP, 'utf8'));
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const FX = { heart: 'Herzen', star: 'Sternschnuppe', truck: 'Weihnachts-Truck', firework: 'Feuerwerk', snowGust: 'Schneegestöber', stamp: 'Weihnachtsstempel' };
const time = (ms) => new Date(ms).toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit' });
const pages = gr.map((g) => {
  const kind = g.fx ? `Effekt: ${FX[g.fx] ?? g.fx}` : g.photo ? 'Gruß mit Foto' : 'Gruß';
  return `<section class="page">
  <div class="shot"><img src="file://${dir}/${g.file}.jpg"></div>
  <div class="cap">
    <div class="meta"><span class="nr">${String(g.nr).padStart(2, '0')}</span><span>${time(g.at)} Uhr</span><span>${kind}</span></div>
    <blockquote>„${esc(g.text).replace(/\n/g, '<br>')}“</blockquote>
    <div class="who">— ${esc(g.name || 'Ein Gast')}</div>
  </div></section>`;
});
const html = `<!doctype html><html lang="de"><head><meta charset="utf-8"><style>
@page { size: A4 landscape; margin: 0 }
* { box-sizing: border-box }
body { margin: 0; background: #070d1f; color: #f3ead7; font-family: Inter, sans-serif; -webkit-print-color-adjust: exact }
.page { width: 297mm; height: 210mm; padding: 12mm 16mm 10mm; page-break-after: always; display: flex; flex-direction: column;
  background: radial-gradient(ellipse at 50% 0%, #13224a 0%, #070d1f 70%) }
.shot { flex: 0 0 auto; height: 135mm; display: flex; justify-content: center }
.shot img { height: 100%; border-radius: 2mm; border: 0.4mm solid #c9a55a; box-shadow: 0 2mm 8mm rgba(0,0,0,.6) }
.cap { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding-top: 4mm }
.meta { font-size: 8.5pt; letter-spacing: .18em; text-transform: uppercase; color: #c9a55a; display: flex; gap: 6mm }
.nr { color: #f3ead7 }
blockquote { margin: 3mm 0 1.5mm; font-family: 'Liberation Serif', serif; font-style: italic; font-size: 17pt; line-height: 1.25; max-width: 230mm }
.who { font-size: 9.5pt; letter-spacing: .16em; text-transform: uppercase; color: #e2c98d }
.cover, .end { justify-content: center; align-items: center; text-align: center }
.cover img.logo { width: 95mm; margin-bottom: 12mm }
.cover h1 { font-family: 'Liberation Serif', serif; font-style: italic; font-weight: normal; font-size: 40pt; margin: 0; color: #f3ead7 }
.cover h2 { font-weight: 400; font-size: 11pt; letter-spacing: .3em; text-transform: uppercase; color: #c9a55a; margin: 6mm 0 0 }
.cover p, .end p { font-size: 10.5pt; color: #cfc6b4; max-width: 170mm; line-height: 1.5; margin-top: 12mm }
.rule { width: 60mm; height: .4mm; background: linear-gradient(90deg, transparent, #c9a55a, transparent); margin: 8mm auto }
</style></head><body>
<section class="page cover"><img class="logo" src="file://${logo}"><h1>Eure Weihnachtsgrüße</h1><h2>Weihnachtsfeier · 10. Dezember 2026</h2><div class="rule"></div>
<p>${gr.length} Grüße, Fotos und Effekte, die ihr an diesem Abend per QR-Code an die Wand geschickt habt, so wie sie dort erschienen sind.</p></section>
${pages.join('\n')}
<section class="page end"><img class="logo" style="width:70mm" src="file://${logo}"><div class="rule"></div><p style="font-family:'Liberation Serif',serif;font-style:italic;font-size:22pt;color:#f3ead7">Frohe Weihnachten<br>und ein erfolgreiches neues Jahr!</p></section>
</body></html>`;
writeFileSync('/tmp/work/booklet.html', html);
const b = await chromium.launch();
const p = await b.newPage();
await p.goto('file:///tmp/work/booklet.html');
await p.waitForLoadState('networkidle');
await p.pdf({ path: out, format: 'A4', landscape: true, printBackground: true, preferCSSPageSize: true });
await b.close();
