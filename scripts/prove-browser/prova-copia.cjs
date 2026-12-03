// Apre la copia senza server (npm run copia) da file:// e controlla che regga:
// caratteri, immagini, navigazione, moduli, collegamenti interni.
// Uso: npm run prova:copia   oppure   node scripts/prove-browser/prova-copia.cjs <cartella>
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const radice = path.resolve(process.argv[2] || 'copia-locale');
if (!fs.existsSync(path.join(radice, 'index.html'))) { console.error('Manca ' + radice + ': prima `npm run copia`.'); process.exit(1); }
const base = 'file://' + radice;
let falliti = 0;
const verifica = (nome, ok, d = '') => { console.log((ok ? '  ok       ' : '  FALLITA  ') + nome + (ok ? '' : '  ' + d)); if (!ok) falliti++; };
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const fallite = []; const errori = [];
  p.on('requestfailed', r => fallite.push(r.url().slice(-70)));
  p.on('pageerror', e => errori.push(e.message.slice(0, 120)));
  p.on('console', m => { if (m.type() === 'error') errori.push(m.text().slice(0, 120)); });
  await p.goto(base + '/index.html', { waitUntil: 'load' });
  await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(800);
  verifica('Playfair caricato per i titoli', await p.evaluate(() => document.fonts.check('400 40px "Playfair Variable"')) && (await p.locator('h1').evaluate(e => getComputedStyle(e).fontFamily)).includes('Playfair'));
  verifica('Playfair anche nei testi', (await p.evaluate(() => getComputedStyle(document.body).fontFamily)).includes('Playfair'));
  verifica('fotografia di apertura caricata', await p.locator('.eroe__foto img').evaluate(i => i.complete && i.naturalWidth > 0));
  await p.locator('.nav summary').first().click();
  await p.locator('.pannello a').nth(1).click(); await p.waitForLoadState('load');
  verifica('dal menu si arriva a Ristrutturazioni', p.url().endsWith('/ristrutturazioni/index.html') && (await p.locator('h1').textContent()).includes('Ristrutturazioni'), p.url());
  verifica('immagine della pagina caricata', await p.locator('.testata--foto img').evaluate(i => i.complete && i.naturalWidth > 0));
  const modulo = p.locator('form[data-modulo]').first();
  await modulo.locator('[name=nome]').fill('Prova'); await modulo.locator('[name=telefono]').fill('070 123456');
  await modulo.locator('button[type=submit]').click();
  await p.locator('[data-esito]:not([hidden])').first().waitFor({ timeout: 5000 });
  verifica('il modulo mostra la conferma senza server', (await p.locator('[data-esito]:not([hidden])').first().textContent()).includes('Richiesta ricevuta'));
  await p.locator('.lingue a[hreflang=en]').click(); await p.waitForLoadState('load');
  verifica('cambio lingua', p.url().endsWith('/en/renovations/index.html'), p.url());
  await p.locator('.marchio').first().click(); await p.waitForLoadState('load');
  verifica('il marchio riporta alla home inglese', p.url().endsWith('/en/index.html'), p.url());
  await p.locator('.prova-caratteri summary').click(); await p.locator('.prova-caratteri button[data-carattere=bodoni]').click();
  await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(500);
  verifica('prova caratteri funziona', await p.evaluate(() => document.fonts.check('500 40px "Bodoni Moda Variable"')) && (await p.locator('h1').evaluate(e => getComputedStyle(e).fontFamily)).includes('Bodoni Moda'));
  verifica('nessuna risorsa mancante', fallite.length === 0, fallite.join(' | '));
  verifica('nessun errore in pagina', errori.length === 0, errori.join(' | '));
  // tutte le pagine: collegamenti interni che puntano a file esistenti
  let rotti = [];
  const giro = d => fs.readdirSync(d).flatMap(n => { const f = path.join(d, n); return fs.statSync(f).isDirectory() ? giro(f) : [f]; });
  for (const f of giro(radice).filter(f => f.endsWith('.html'))) {
    const html = fs.readFileSync(f, 'utf8');
    for (const m of html.matchAll(/\b(?:href|src)="([^"#?]+)[^"]*"/g)) {
      const u = m[1]; if (/^(https?:|data:|mailto:|tel:)/.test(u)) continue;
      if (u.startsWith('/')) { rotti.push(path.relative(radice, f) + ' -> ' + u + ' (assoluto)'); continue; }
      if (!fs.existsSync(path.resolve(path.dirname(f), u))) rotti.push(path.relative(radice, f) + ' -> ' + u);
    }
  }
  verifica('tutti i collegamenti interni puntano a file che esistono', rotti.length === 0, rotti.slice(0, 6).join(' | '));
  await b.close();
  console.log(falliti === 0 ? '\nTutto a posto.' : `\n${falliti} prove fallite.`);
  process.exitCode = falliti === 0 ? 0 : 1;
})();
