// Prove nel browser sul sito acceso (npm run dev): menu, servizi, galleria, filtri, moduli,
// cambio lingua, menu del telefono, accessibilità con axe a 1440 e 390 px.
// Uso: npm run prova:browser   (istruzioni in LEGGIMI.md)
const { chromium } = require('playwright');
const fs = require('fs');
const B = process.env.SITO || 'http://127.0.0.1:4321';
const out = __dirname + '/schermate';
fs.mkdirSync(out, { recursive: true });
let falliti = 0;
const verifica = (nome, ok, d = '') => { console.log((ok ? '  ok       ' : '  FALLITA  ') + nome + (ok ? '' : '  ' + d)); if (!ok) falliti++; };
(async () => {
  const b = await chromium.launch();
  // ---------- desktop ----------
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  const richiesteEsterne = new Set();
  p.on('request', r => { const h = new URL(r.url()).host; if (h !== new URL(B).host && !r.url().startsWith('data:')) richiesteEsterne.add(h); });
  await p.goto(B + '/', { waitUntil: 'networkidle' });

  // intestazione sopra la fotografia: trasparente in cima, piena dopo lo scorrimento
  const fondo = () => p.locator('.intestazione').evaluate(e => getComputedStyle(e).backgroundColor);
  verifica('intestazione trasparente in cima alla home', (await fondo()) === 'rgba(0, 0, 0, 0)', await fondo());
  await p.evaluate(() => window.scrollTo(0, 400)); await p.waitForTimeout(500);
  verifica('intestazione piena dopo lo scorrimento', (await fondo()) === 'rgb(255, 255, 255)', await fondo());
  await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(500);

  // servizi: passando su una voce cambia la fotografia accanto
  await p.locator('#servizi').scrollIntoViewIfNeeded();
  await p.locator('[data-servizio=investimenti]').hover(); await p.waitForTimeout(200);
  verifica('servizi: la fotografia segue la voce', await p.locator('.servizi__strato[data-attiva]').getAttribute('data-per') === 'investimenti' && await p.locator('.servizi__strato[data-attiva]').count() === 1);
  await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(300);

  // menu Servizi
  await p.locator('.nav summary').first().click();
  verifica('menu Servizi aperto', await p.locator('.nav details').first().evaluate(d => d.open));
  verifica('pannello con 4 servizi visibile', await p.locator('.nav details[open] .pannello a').count() === 4 && await p.locator('.nav details[open] .pannello').isVisible());
  await p.screenshot({ path: out + '/ui-menu-servizi.png', clip: { x: 0, y: 0, width: 1440, height: 420 } });
  await p.locator('.nav summary').nth(1).click();
  verifica('aprendo Immobili si chiude Servizi', await p.locator('.nav details').first().evaluate(d => !d.open) && await p.locator('.nav details').nth(1).evaluate(d => d.open));
  await p.screenshot({ path: out + '/ui-menu-immobili.png', clip: { x: 0, y: 0, width: 1440, height: 300 } });
  await p.keyboard.press('Escape');
  verifica('Esc chiude il menu', await p.locator('.nav details[open]').count() === 0);
  await p.locator('.nav summary').first().click(); await p.mouse.click(700, 700);
  verifica('clic fuori chiude il menu', await p.locator('.nav details[open]').count() === 0);

  // galleria
  const attiva = () => p.locator('[data-diapositiva]').evaluateAll(els => els.findIndex(e => e.hasAttribute('data-attiva')));
  const prima = await attiva();
  await p.locator('.galleria__comandi [data-passo="1"]').click();
  verifica('la freccia cambia immagine', (await attiva()) !== prima);
  verifica('annuncio per lettori di schermo', (await p.locator('[data-conteggio]').textContent()).includes('2 di 4'));

  // modulo richiamata: errori e invio
  const modulo = p.locator('form[data-modulo]').first();
  await modulo.locator('button[type=submit]').click();
  verifica('invio vuoto: errori sui due campi', await modulo.locator('[data-errore-di]:not([hidden])').count() === 2);
  verifica('il primo campo sbagliato prende il fuoco', await p.evaluate(() => document.activeElement?.getAttribute('name')) === 'nome');
  await modulo.screenshot({ path: out + '/ui-modulo-errori.png' });
  await modulo.locator('[name=nome]').fill('Prova Schermo');
  await modulo.locator('[name=telefono]').fill('070 123456');
  await p.waitForTimeout(1700);
  await modulo.locator('button[type=submit]').click();
  await p.locator('[data-esito]:not([hidden])').first().waitFor({ timeout: 8000 });
  verifica('messaggio di conferma', (await p.locator('[data-esito]:not([hidden])').first().textContent()).includes('Richiesta ricevuta'));
  await p.locator('.metodo__testa').screenshot({ path: out + '/ui-modulo-ok.png' });

  // nessuna immagine rotta in home (dopo aver scorso tutta la pagina)
  await p.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 500) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 120)); } });
  await p.waitForLoadState('networkidle'); await p.waitForTimeout(600);
  const rotte = await p.evaluate(() => [...document.images].filter(i => i.complete && i.naturalWidth === 0 && i.offsetParent !== null).map(i => i.currentSrc.slice(-60)));
  verifica('nessuna immagine rotta in home', rotte.length === 0, rotte.join(', '));

  // niente cookie, niente archivi del browser, niente chiamate esterne
  const tracce = await p.evaluate(() => ({ cookie: document.cookie, locale: localStorage.length, sessione: sessionStorage.length }));
  verifica('nessun cookie e niente salvato nel browser', tracce.cookie === '' && tracce.locale === 0 && tracce.sessione === 0, JSON.stringify(tracce));
  verifica('nessuna chiamata a servizi esterni', richiesteEsterne.size === 0, [...richiesteEsterne].join(', '));
  verifica('cookie del contesto: zero', (await ctx.cookies()).length === 0);

  // prova caratteri (solo in locale): cambia i titoli
  await p.locator('.prova-caratteri summary').click();
  await p.locator('.prova-caratteri button[data-carattere=bodoni]').click();
  verifica('prova caratteri: Bodoni sui titoli', (await p.locator('h1').evaluate(e => getComputedStyle(e).fontFamily)).includes('Bodoni Moda'));
  await p.goto(B + '/contatti', { waitUntil: 'networkidle' });
  verifica('prova caratteri: la scelta resta cambiando pagina', (await p.locator('h1').evaluate(e => getComputedStyle(e).fontFamily)).includes('Bodoni Moda'));
  await p.locator('.prova-caratteri summary').click();
  await p.locator('.prova-caratteri button[data-carattere=""]').click();
  verifica('prova caratteri: ritorno a Playfair', (await p.locator('h1').evaluate(e => getComputedStyle(e).fontFamily)).includes('Playfair'));

  // filtri immobili (esempi, solo in locale)
  await p.goto(B + '/immobili', { waitUntil: 'networkidle' });
  const visibili = () => p.locator('[data-immobile]:not([hidden])').count();
  verifica('tre schede di esempio', await visibili() === 3);
  await p.selectOption('#filtro-contratto', 'affitto');
  verifica('filtro affitto: 1 scheda', await visibili() === 1 && (await p.locator('[data-conteggio]').textContent()) === '1 immobile');
  await p.selectOption('#filtro-contratto', ''); await p.fill('#filtro-mq', '100');
  verifica('filtro 100 m²: 1 scheda', await visibili() === 1);
  await p.fill('#filtro-mq', ''); await p.fill('#filtro-prezzo', '500');
  verifica('filtro prezzo 500: nessuna, con messaggio', await visibili() === 0 && await p.locator('[data-nessuno]').isVisible());
  await p.locator('.filtri__azzera').click(); await p.waitForTimeout(100);
  verifica('azzera i filtri', await visibili() === 3);
  await p.goto(B + '/immobili?contratto=vendita', { waitUntil: 'networkidle' });
  verifica('/immobili?contratto=vendita arriva filtrato', await visibili() === 2 && await p.inputValue('#filtro-contratto') === 'vendita');

  // lista immobili: consenso obbligatorio
  const lista = p.locator('#lista form[data-modulo]');
  await lista.locator('[name=email]').fill('prova@esempio.it');
  await lista.locator('button[type=submit]').click();
  verifica('lista senza consenso: errore', await lista.locator('[data-errore-di=consenso]:not([hidden])').count() === 1);
  await p.locator('#lista').screenshot({ path: out + '/ui-lista-errore.png' });

  // cambio lingua
  await p.goto(B + '/aste', { waitUntil: 'networkidle' });
  await p.locator('.lingue a[hreflang=en]').click(); await p.waitForLoadState('networkidle');
  verifica('cambio lingua da /aste porta a /en/auctions', new URL(p.url()).pathname === '/en/auctions' && await p.locator('html').getAttribute('lang') === 'en');
  await ctx.close();

  // ---------- telefono ----------
  const tel = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const t = await tel.newPage();
  await t.goto(B + '/', { waitUntil: 'networkidle' });
  await t.locator('.menu-telefono > summary').click();
  verifica('menu del telefono aperto', await t.locator('.menu-telefono .foglio').isVisible());
  await t.screenshot({ path: out + '/ui-menu-telefono.png' });
  await t.locator('.foglio a', { hasText: 'Aste giudiziarie' }).click(); await t.waitForLoadState('networkidle');
  verifica('dal menu del telefono si arriva ad /aste', new URL(t.url()).pathname === '/aste');
  await tel.close();

  // ---------- accessibilità (axe) ----------
  const axe = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
  for (const w of [1440, 390]) {
    const c = await b.newContext({ viewport: { width: w, height: 900 } }); const a = await c.newPage();
    for (const percorso of ['/', '/aste', '/ristrutturazioni', '/immobili', '/immobili/esempio-bilocale-cagliari', '/vendi-a-noi', '/chi-siamo', '/contatti', '/privacy', '/en', '/en/renovations', '/journal/come-funziona-un-asta-giudiziaria', '/progetti']) {
      await a.goto(B + percorso, { waitUntil: 'networkidle' });
      await a.evaluate(axe);
      const esito = await a.evaluate(async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice'] })).violations.map(v => v.id + ' (' + v.nodes.length + '): ' + v.nodes[0].html.slice(0, 90)));
      verifica(`axe ${w}px ${percorso}`, esito.length === 0, esito.join(' || '));
    }
    await c.close();
  }
  await b.close();
  console.log(falliti === 0 ? '\nTutto a posto.' : `\n${falliti} prove fallite.`);
  process.exitCode = falliti === 0 ? 0 : 1;
})();
