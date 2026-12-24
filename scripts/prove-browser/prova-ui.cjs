// Prove nel browser sul sito acceso (npm run dev): case, pianta, scheda, moduli,
// cambio lingua, menu del telefono, fotografie nitide, pagine chiuse bene, articoli del journal, accessibilità con axe a 1440 e 390 px.
// Uso: npm run prova:browser   (istruzioni in LEGGIMI.md)
const { chromium } = require('playwright');
const fs = require('fs');
const B = process.env.SITO || 'http://127.0.0.1:4321';
const out = __dirname + '/schermate';
fs.mkdirSync(out, { recursive: true });
let falliti = 0;
const verifica = (nome, ok, d = '') => { console.log((ok ? '  ok       ' : '  FALLITA  ') + nome + (ok ? '' : '  ' + d)); if (!ok) falliti++; };
const axe = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
(async () => {
  const b = await chromium.launch();
  // ---------- desktop ----------
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  const richiesteEsterne = new Set();
  p.on('request', r => { const h = new URL(r.url()).host; if (h !== new URL(B).host && !r.url().startsWith('data:')) richiesteEsterne.add(h); });
  await p.goto(B + '/', { waitUntil: 'networkidle' });

  // apertura: titolo sfumato, la casa finita con accanto la pianta e la prima casa in vendita
  await p.waitForTimeout(1800); // il tempo dell'ingresso: il testo sale, la casa si mette a fuoco
  verifica('home: titolo sfumato', (await p.locator('.eroe h1').evaluate(e => getComputedStyle(e).backgroundImage)).includes('linear-gradient'));
  verifica('home: accanto alla casa, la pianta e la prima casa in vendita', await p.locator('.frammento--pianta').getAttribute('href') === '#pianta' && await p.locator('.frammento--casa').getAttribute('href') === await p.locator('[data-immobile]').first().getAttribute('href'));
  await p.screenshot({ path: out + '/ui-apertura.png' });

  // intestazione: resta in cima scorrendo, con il velo bianco sfocato
  const velo = await p.locator('.intestazione').evaluate(e => getComputedStyle(e, '::before').backdropFilter);
  await p.evaluate(() => window.scrollTo(0, 400)); await p.waitForTimeout(300);
  verifica('intestazione: resta in cima, velata e sfocata', velo.includes('blur') && await p.locator('.intestazione').evaluate(e => e.getBoundingClientRect().top) === 0, velo);
  await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(300);

  // le case: tre schede in vendita, prezzo «da», seconda fotografia al passaggio
  verifica('home: tre case in vendita e una in affitto', await p.locator('.vetrina').first().locator('[data-immobile]').count() === 3 && await p.locator('[data-immobile]').count() === 4);
  verifica('home: prezzo «da» quando ci sono più soluzioni', (await p.locator('.scheda__prezzo').first().textContent()).startsWith('da 162.000'));
  await p.locator('[data-immobile]').first().hover(); await p.waitForTimeout(600);
  verifica('passando sulla casa si vede la seconda fotografia', await p.locator('.scheda__seconda').first().evaluate(e => getComputedStyle(e).opacity) === '1');

  // la pianta: da sola ripercorre i lavori, poi comanda chi guarda
  const fase = () => p.locator('[data-pianta] input:checked').getAttribute('value');
  const opacita = c => p.locator(c).evaluate(e => Number(getComputedStyle(e).opacity));
  verifica('pianta: si parte da «Prima»', (await fase()) === 'prima');
  await p.locator('.pianta__disegno').evaluate(e => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await p.waitForTimeout(5200);
  verifica('pianta: da sola arriva a «Dopo», due case arredate', (await fase()) === 'dopo' && await opacita('.p-arredi') === 1 && await opacita('.p-vecchi') === 0);
  await p.locator('[data-pianta] label', { hasText: 'Cantiere' }).click(); await p.waitForTimeout(1500);
  verifica('pianta: «Cantiere» mostra giallo e rosso', await p.locator('.p-vecchi path').evaluate(e => getComputedStyle(e).stroke) === 'rgb(240, 180, 0)' && await p.locator('.p-nuovi path').first().evaluate(e => getComputedStyle(e).stroke) === 'rgb(179, 32, 47)');
  await p.locator('[data-pianta]').screenshot({ path: out + '/ui-pianta.png' });

  // domande frequenti: se ne apre una alla volta
  await p.locator('.domanda summary').nth(0).click();
  await p.locator('.domanda summary').nth(1).click();
  verifica('domande: aperta solo l\'ultima scelta', await p.locator('.domanda[open]').count() === 1 && await p.locator('.domanda').nth(1).evaluate(e => e.open));

  // /founder non è collegato da nessuna parte e «chiavi in mano» non c'è più
  const collegamenti = await p.locator('a').evaluateAll(els => els.map(e => e.href).join(' '));
  const casa = await p.locator('body').innerText();
  verifica('nessun collegamento a /founder in home', !collegamenti.includes('founder'));
  verifica('niente «chiavi in mano» in home', !/chiavi in mano/i.test(casa));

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
  await p.locator('#richiamata').screenshot({ path: out + '/ui-modulo-ok.png' });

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

  // un solo carattere, senza segnaposto in vista fuori dagli esempi
  const caratteri = await p.evaluate(() => [...new Set([...document.querySelectorAll('body *')].map(e => getComputedStyle(e).fontFamily.split(',')[0].replace(/"/g, '')))]);
  verifica('tutta la home in Schibsted Grotesk', caratteri.length === 1 && caratteri[0] === 'Schibsted Grotesk Variable' && await p.evaluate(() => document.fonts.check('600 40px "Schibsted Grotesk Variable"')), caratteri.join(', '));
  for (const percorso of ['/chi-siamo', '/contatti', '/servizi', '/servizi/analisi-di-investimento', '/in-vendita', '/en/about', '/en/contact', '/founder']) {
    await p.goto(B + percorso, { waitUntil: 'networkidle' });
    const testo = await p.locator('body').innerText();
    verifica('nessun segnaposto in ' + percorso, !/\[[A-ZÀ-Ú]/.test(testo), (testo.match(/\[[A-ZÀ-Ú][^\]]*\]/) || [])[0]);
  }

  // elenchi e rimandi
  await p.goto(B + '/immobili', { waitUntil: 'networkidle' });
  verifica('/immobili rimanda a /in-vendita', new URL(p.url()).pathname === '/in-vendita' && await p.locator('[data-immobile]').count() === 3);
  verifica('la voce del menu è segnata', (await p.locator('.nav a[aria-current=page]').textContent()) === 'In vendita');

  // la scheda di una casa: scelta della soluzione, prezzo, messaggio già scritto
  await p.goto(B + '/immobili/esempio-due-case-centro', { waitUntil: 'networkidle' });
  const prezzo = () => p.locator('.prodotto__prezzo').textContent();
  const messaggio = () => p.locator('[data-messaggio]').inputValue();
  verifica('scheda: prezzo a partire da', (await prezzo()).startsWith('da 162.000'), await prezzo());
  await p.locator('.soluzione', { hasText: 'Trilocale' }).click();
  verifica('scheda: scegliendo il trilocale cambia il prezzo', (await prezzo()).startsWith('189.000'), await prezzo());
  verifica('scheda: il messaggio nomina la soluzione', (await messaggio()).includes('soluzione «Trilocale»'), await messaggio());
  await p.fill('[data-messaggio]', 'Lo scrivo io');
  await p.locator('.soluzione', { hasText: 'Bilocale' }).click();
  verifica('scheda: un messaggio scritto a mano non si tocca', (await messaggio()) === 'Lo scrivo io');
  await p.locator('.prodotto').screenshot({ path: out + '/ui-scheda.png' });
  const riquadro = await p.locator('.prodotto__scheda').evaluate(async e => { window.scrollTo({ top: 700, behavior: 'instant' }); await new Promise(r => setTimeout(r, 200)); return e.getBoundingClientRect().top; });
  verifica('scheda: prezzo e dati restano in vista scorrendo', riquadro > 0 && riquadro < 120, String(riquadro));

  // le fotografie si aprono a tutto schermo: frecce per passare dall'una all'altra, Esc per chiudere
  await p.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await p.locator('[data-apri-foto]').nth(1).click(); await p.waitForTimeout(700);
  const conto = () => p.locator('[data-visore-conto]').textContent();
  verifica('scheda: la seconda fotografia si apre a tutto schermo', await p.locator('[data-visore]').evaluate(e => e.open) && (await conto()).startsWith('2 /'), await conto());
  await p.keyboard.press('ArrowRight'); await p.waitForTimeout(900);
  await p.locator('[data-visore-va="-1"]').click(); await p.waitForTimeout(900);
  verifica('scheda: frecce della tastiera e a schermo cambiano fotografia', (await conto()).startsWith('2 /'), await conto());
  await p.locator('[data-visore]').screenshot({ path: out + '/ui-fotografie.png' });
  await p.evaluate(axe);
  const visore = await p.evaluate(async () => (await axe.run(document.querySelector('[data-visore]'), { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice'] })).violations.map(v => v.id + ': ' + v.nodes[0].html.slice(0, 90)));
  verifica('scheda: fotografie a tutto schermo accessibili (axe)', visore.length === 0, visore.join(' || '));
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  verifica('scheda: Esc chiude e il fuoco torna alla fotografia', !(await p.locator('[data-visore]').evaluate(e => e.open)) && await p.evaluate(() => document.activeElement?.getAttribute('data-apri-foto')) === '1');

  // /founder: fuori dai motori di ricerca, senza menu
  await p.goto(B + '/founder', { waitUntil: 'networkidle' });
  verifica('/founder: noindex e senza menu', (await p.locator('meta[name=robots]').getAttribute('content')).includes('noindex') && await p.locator('.intestazione').count() === 0);

  // lista immobili: consenso obbligatorio
  await p.goto(B + '/in-vendita', { waitUntil: 'networkidle' });
  const lista = p.locator('#lista form[data-modulo]');
  await lista.locator('[name=email]').fill('prova@esempio.it');
  await lista.locator('button[type=submit]').click();
  verifica('lista senza consenso: errore', await lista.locator('[data-errore-di=consenso]:not([hidden])').count() === 1);
  await p.locator('#lista').screenshot({ path: out + '/ui-lista-errore.png' });

  // cambio lingua
  await p.goto(B + '/servizi/aste-giudiziarie', { waitUntil: 'networkidle' });
  await p.locator('.nav__lingua').click(); await p.waitForLoadState('networkidle');
  verifica('cambio lingua dalle aste alla pagina inglese', new URL(p.url()).pathname === '/en/services/court-auctions' && await p.locator('html').getAttribute('lang') === 'en');
  await ctx.close();

  // ---------- telefono ----------
  const tel = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const t = await tel.newPage();
  await t.goto(B + '/', { waitUntil: 'networkidle' });
  await t.locator('.menu-telefono > summary').click();
  verifica('menu del telefono aperto', await t.locator('.menu-telefono .foglio').isVisible());
  await t.screenshot({ path: out + '/ui-menu-telefono.png' });
  await t.locator('.foglio a', { hasText: 'Servizi' }).click(); await t.waitForLoadState('networkidle');
  verifica('dal menu del telefono si arriva a /servizi', new URL(t.url()).pathname === '/servizi');
  await t.goto(B + '/immobili/esempio-due-case-centro', { waitUntil: 'networkidle' });
  verifica('telefono: prezzo e bottone restano in basso', await t.locator('.barra-prezzo').evaluate(e => Math.abs(e.getBoundingClientRect().bottom - innerHeight) < 2));
  for (const largo of [320, 390, 768, 1024, 1920]) {
    await t.setViewportSize({ width: largo, height: 844 });
    for (const percorso of ['/', '/in-vendita', '/immobili/esempio-due-case-centro', '/servizi', '/servizi/aste-giudiziarie', '/servizi/investimenti', '/vendi-a-noi', '/chi-siamo', '/contatti', '/progetti', '/founder', '/en']) {
      await t.goto(B + percorso);
      const fuori = await t.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (fuori > 0) verifica(`${largo}px ${percorso}: niente scorrimento di lato`, false, fuori + 'px');
    }
  }
  await tel.close();

  // ---------- fotografie nitide ----------
  // Ogni fotografia dichiara quanto è larga a schermo (sizes) e da lì il browser sceglie il file.
  // Qui si misura quanto serve davvero, contando che il riquadro la ritaglia per riempirsi
  // (object-fit: cover): dichiarata più stretta la fotografia esce sgranata, più larga pesa per niente.
  const nitide = await b.newContext(); const n = await nitide.newPage();
  const storte = [];
  for (const largo of [360, 390, 768, 1024, 1280, 1440, 1920]) {
    await n.setViewportSize({ width: largo, height: 900 });
    for (const percorso of ['/', '/in-vendita', '/in-affitto', '/immobili/esempio-due-case-centro', '/immobili/esempio-affitto-trilocale', '/servizi', '/servizi/aste-giudiziarie', '/chi-siamo', '/vendi-a-noi', '/progetti']) {
      await n.goto(B + percorso, { waitUntil: 'networkidle' });
      storte.push(...(await n.evaluate(() => {
        const metro = document.createElement('div'); metro.style.position = 'absolute'; document.body.append(metro);
        const pezzi = elenco => { const out = []; let aperte = 0, pezzo = ''; for (const c of elenco) { if (c === '(') aperte++; if (c === ')') aperte--; if (c === ',' && aperte === 0) { out.push(pezzo.trim()); pezzo = ''; } else pezzo += c; } out.push(pezzo.trim()); return out; };
        const sbagliate = [];
        for (const img of document.querySelectorAll('img[sizes]')) {
          const riquadro = img.getBoundingClientRect();
          if (img.closest('dialog') || riquadro.width < 2) continue;
          // in un <picture> vale la prima fonte adatta allo schermo, poi l'immagine stessa
          const fonti = img.parentElement.tagName === 'PICTURE' ? [...img.parentElement.querySelectorAll('source')] : [];
          const fonte = fonti.find(f => !f.media || matchMedia(f.media).matches) || img;
          let dichiarata = null;
          for (const pezzo of pezzi(fonte.getAttribute('sizes'))) {
            let fine = 0;
            if (pezzo.startsWith('(')) { let aperte = 0; for (fine = 0; fine < pezzo.length; fine++) { if (pezzo[fine] === '(') aperte++; if (pezzo[fine] === ')' && --aperte === 0) break; } fine++; }
            if (fine === 0 || matchMedia(pezzo.slice(0, fine)).matches) { metro.style.width = pezzo.slice(fine).trim(); dichiarata = metro.getBoundingClientRect().width; break; }
          }
          const forma = Number(fonte.getAttribute('width')) / Number(fonte.getAttribute('height'));
          const serve = getComputedStyle(img).objectFit === 'cover' ? Math.max(riquadro.width, riquadro.height * forma) : riquadro.width;
          const quanto = dichiarata / serve;
          if (!(quanto >= 0.9 && quanto <= 1.25)) sbagliate.push(`${innerWidth}px ${location.pathname} ${(img.className || img.closest('[class]').className).toString().slice(0, 28)}: dichiarata ${Math.round(dichiarata)}, servono ${Math.round(serve)}`);
        }
        metro.remove();
        return sbagliate;
      })));
    }
  }
  verifica('fotografie: la larghezza dichiarata è quella che serve, a 7 larghezze su 10 pagine', storte.length === 0, storte.length + ' sbagliate: ' + storte.slice(0, 6).join(' || '));
  await nitide.close();

  // ---------- pagine chiuse bene ----------
  // Uno <script> scritto in un file .astro dopo la chiusura del layout finisce dopo </html>:
  // il browser lo esegue lo stesso, ma la pagina non è più HTML valido. Va scritto dentro il layout.
  const aperte = [];
  for (const percorso of ['/', '/in-vendita', '/in-affitto', '/immobili/esempio-due-case-centro', '/servizi', '/servizi/aste-giudiziarie', '/chi-siamo', '/contatti', '/vendi-a-noi', '/progetti', '/progetti/esempio-frazionamento', '/journal', '/journal/come-funziona-un-asta-giudiziaria', '/privacy', '/cookie', '/grazie', '/founder', '/en', '/en/properties/esempio-due-case-centro']) {
    const html = await (await fetch(B + percorso)).text();
    if (!/<\/html>\s*$/.test(html)) aperte.push(percorso);
  }
  verifica('niente dopo la chiusura della pagina, su 19 pagine', aperte.length === 0, aperte.join(', '));

  // ---------- journal ----------
  // La nota «Bozza da rivedere» la scrive la pagina finché l'articolo ha «bozza: true»: nel testo
  // dell'articolo non ci deve essere, altrimenti resterebbe anche dopo la pubblicazione.
  // Il cambio di lingua porta all'articolo gemello (stessa «chiave»), e il gemello riporta qui.
  {
    const c = await b.newContext({ viewport: { width: 1280, height: 900 } }); const a = await c.newPage();
    const leggi = async (percorso) => {
      await a.goto(B + percorso, { waitUntil: 'networkidle' });
      return a.evaluate(() => {
        const testo = document.querySelector('.prosa').cloneNode(true);
        const note = testo.querySelectorAll('[data-nota-bozza]');
        note.forEach((n) => n.remove());
        const altra = (sigla) => { const l = document.querySelector(`link[rel=alternate][hreflang="${sigla}"]`); return l ? new URL(l.href).pathname : ''; };
        return { bozza: document.querySelectorAll('.etichetta-esempio').length > 0, note: note.length, nelTesto: /bozza da rivedere|draft to review/i.test(testo.textContent), it: altra('it'), en: altra('en') };
      });
    };
    await a.goto(B + '/journal', { waitUntil: 'networkidle' });
    const articoli = await a.locator('.articolo-riga').evaluateAll((righe) => righe.map((r) => new URL(r.href).pathname));
    const guasti = [];
    for (const percorso of articoli) {
      const qui = await leggi(percorso);
      if (qui.note !== (qui.bozza ? 1 : 0)) guasti.push(`${percorso}: ${qui.note} note per una pagina ${qui.bozza ? 'in bozza' : 'pubblicata'}`);
      if (qui.nelTesto) guasti.push(`${percorso}: la nota della bozza è scritta nel testo`);
      if (qui.en !== '/en/journal') {
        const la = await leggi(qui.en);
        if (la.it !== percorso) guasti.push(`${qui.en} non riporta a ${percorso}`);
        if (la.nelTesto) guasti.push(`${qui.en}: la nota della bozza è scritta nel testo`);
      }
    }
    verifica(`journal: nota della bozza fuori dal testo e articoli collegati nelle due lingue, su ${articoli.length} articoli`, articoli.length > 0 && guasti.length === 0, guasti.join(' || '));
    await c.close();
  }

  // ---------- accessibilità (axe) ----------
  for (const w of [1440, 390]) {
    const c = await b.newContext({ viewport: { width: w, height: 900 } }); const a = await c.newPage();
    for (const percorso of ['/', '/in-vendita', '/in-affitto', '/immobili/esempio-due-case-centro', '/servizi', '/servizi/aste-giudiziarie', '/servizi/investimenti', '/vendi-a-noi', '/chi-siamo', '/contatti', '/privacy', '/founder', '/en', '/en/services/investment-analysis', '/journal/come-funziona-un-asta-giudiziaria', '/progetti']) {
      await a.goto(B + percorso, { waitUntil: 'networkidle' });
      await a.waitForTimeout(1800); // a ingresso finito: a metà dissolvenza i contrasti non sono quelli veri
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
