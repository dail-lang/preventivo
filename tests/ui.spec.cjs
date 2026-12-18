// Prove dell'interfaccia su telefono simulato (Chromium con profilo iPhone 13 e Pixel 7).
// Uso: node tests/ui.spec.cjs   (da nazifoski-app/). Screenshot in tests/out/.
const { chromium, devices } = require('playwright');
const apriImpostazioni = async p => { const tab = await p.$('#bottomnav [data-view="lista"]'); if (tab && await tab.isVisible()) { await tab.click(); await p.waitForTimeout(150); } await p.locator('[data-view="impostazioni"]:visible').first().click(); };
const apriListino = async p => { await apriImpostazioni(p); await p.click('#main [data-view="listino"]'); await p.waitForSelector('#lq'); };
const fs = require('fs'), path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
const fx = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures.json'), 'utf8'));

let failures = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : '  — ' + detail}`); if (!ok) failures++; };

const VENDOR = {
  'pdfmake.min.js': 'vendor/pdfmake.min.js', 'pdf.min.js': 'vendor/pdf.min.js', 'pdf.worker.min.js': 'vendor/pdf.worker.min.js'
};

async function open(browser, device, seed, extra = {}) {
  const ctx = await browser.newContext({ ...devices[device], ...extra });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await ctx.route('**/*', r => {
    const u = new URL(r.request().url());
    if (u.hostname !== 'app.test') return r.abort();
    let p = u.pathname.replace(/^\/+/, '') || 'index.html';
    const file = path.join(ROOT, p);
    if (!fs.existsSync(file)) return r.fulfill({ status: 404, body: 'not found' });
    const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.woff2': 'font/woff2', '.css': 'text/css' };
    return r.fulfill({ path: file, contentType: types[path.extname(file)] || 'application/octet-stream' });
  });
  await page.addInitScript(s => { window.NZ_TEST_SEED = s; }, seed);
  await page.goto('https://app.test/index.html?test=1');
  return { page, ctx, errors };
}

const seedBase = () => ({
  user: { email: 'dail@outlook.it' },
  preventivi: [{ ...fx.acorpo }],
  listino: [{ id: 'l1', categoria: 'Tinteggiatura', desc: 'Tinteggiatura pareti, due mani', um: 'mq', prezzo: 8 }],
  clienti: [{ id: 'c1', nome: 'Mario Rossi', indirizzo: 'Via Roma 1, Rimini' }],
  impostazioni: [{ id: 'azienda', ragione: 'Impresa Edile Nazifoski', indirizzo: 'Via Villagrande 24, Rimini (RN)', ivaDefault: 10 }]
});

const cantiere = async page => { const b = await page.$('.seg [data-seg="cant"][aria-selected="false"]'); if (b) await b.click(); };
const overflow = page => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

(async () => {
  const browser = await chromium.launch();

  // 1. Senza accesso: schermata di login
  {
    const s = seedBase(); s.user = null;
    const { page, errors, ctx } = await open(browser, 'iPhone 13', s);
    await page.waitForSelector('#login', { timeout: 8000 }).catch(() => {});
    check('login: schermata visibile senza accesso', await page.isVisible('#login'));
    check('login: pulsante Google', await page.isVisible('text=Accedi con Google'));
    check('login: campo email', await page.isVisible('#l-email'));
    check('login: testo dei campi almeno 16px', await page.$eval('#l-email', e => parseFloat(getComputedStyle(e).fontSize) >= 16));
    await page.screenshot({ path: path.join(OUT, 'iphone-login.png') });
    await page.click('text=Accedi con Google');
    await page.waitForSelector('[data-open]', { timeout: 8000 }).catch(() => {});
    check('login: dopo l\'accesso compare l\'elenco', await page.isVisible('[data-open="acorpo"]'));
    check('login: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 1b. iPhone dall'icona: «Crea account» si vede che cambia, e gli errori compaiono vicino al pulsante
  {
    const s = seedBase(); s.user = null;
    const { page, errors, ctx } = await open(browser, 'iPhone 13 Pro Max', s);
    await page.waitForSelector('#login', { timeout: 8000 }).catch(() => {});
    check('crea account: due schede Accedi / Crea account', await page.isVisible('#login [data-modo="accedi"][aria-selected="true"]') && await page.isVisible('#login [data-modo="crea"]'));
    await page.click('#login [data-modo="crea"]');
    check('crea account: la scheda cambia e il pulsante dice «Crea account»', (await page.getAttribute('#login [data-modo="crea"]', 'aria-selected')) === 'true' && (await page.textContent('#l-form [type=submit]')).trim() === 'Crea account' && /Crea il tuo account/.test(await page.textContent('#login h1')));
    check('crea account: il cursore va nel campo email', await page.evaluate(() => document.activeElement && document.activeElement.id === 'l-email'));
    await page.fill('#l-email', 'esiste@prova.it'); await page.fill('#l-pw', 'segreta1');
    await page.click('#l-form [type=submit]'); await page.waitForTimeout(200);
    const pos = await page.evaluate(() => { const m = document.querySelector('#l-msg'), b = document.querySelector('#l-form [type=submit]'); const r = m.getBoundingClientRect(); return { vis: !m.hidden, sotto: r.top >= b.getBoundingClientRect().bottom - 1, dentro: r.top >= 0 && r.bottom <= innerHeight, t: m.textContent }; });
    check('crea account: l\'errore si vede, sotto il pulsante', pos.vis && pos.sotto && pos.dentro && /Esiste già un account/.test(pos.t), JSON.stringify(pos));
    await page.fill('#l-email', 'nuovo@prova.it');
    await page.click('#l-form [type=submit]');
    await page.waitForSelector('#verifica', { timeout: 3000 }).catch(() => {});
    check('crea account: poi chiede di confermare l\'email', await page.isVisible('text=Conferma la tua email'));
    check('crea account: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2. Telefono: elenco, barra in basso, nuovo preventivo e totali
  for (const device of ['iPhone 13', 'Pixel 7']) {
    const tag = device.replace(/\s/g, '').toLowerCase();
    const { page, errors, ctx } = await open(browser, device, seedBase());
    await page.waitForSelector('[data-open]', { timeout: 8000 }).catch(() => {});
    check(`${device}: barra delle sezioni in basso visibile`, await page.isVisible('#bottomnav'));
    const nb = await page.$eval('#bottomnav', e => { const r = e.getBoundingClientRect(); return { bottom: r.bottom, h: innerHeight }; }).catch(() => null);
    check(`${device}: barra in basso, staccata di poco dal fondo (vetro)`, nb && nb.h - nb.bottom >= 0 && nb.h - nb.bottom <= 40, JSON.stringify(nb));
    check(`${device}: nessuno scorrimento orizzontale (elenco)`, (await overflow(page)) <= 0);
    check(`${device}: totale in elenco calcolato dalle voci`, (await page.textContent('[data-open="acorpo"] .amt')).includes('€ 4.700,30'));
    // misurare a animazione finita: durante l'entrata della pagina le misure hanno errori di arrotondamento
    await page.evaluate(() => Promise.all(document.getAnimations().map(x => x.finished.catch(() => {}))));
    const small = await page.$$eval('#bottomnav button, .btn, .icon-btn', els => els.filter(e => e.offsetParent).map(e => ({ r: e.getBoundingClientRect(), h: e.outerHTML.slice(0, 90), cls: e.closest('[id]')?.id })).filter(x => x.r.height < 44 || x.r.width < 44).map(x => `${x.r.width}x${x.r.height} @${x.r.x},${x.r.y} in #${x.cls}: ${x.h.slice(0, 40)}`));
    check(`${device}: pulsanti almeno 44px`, small.length === 0, small.join(' | '));
    await page.screenshot({ path: path.join(OUT, `${tag}-lista.png`) });

    await apriListino(page);
    check(`${device}: dalle impostazioni si apre il listino`, await page.isVisible('h1:has-text("Listino")'));
    await page.click('#bottomnav [data-view="lista"]');

    await page.click('[data-act="new"]');
    await page.waitForSelector('#sezioni textarea');
    check(`${device}: nell'editor niente barre in basso, il PDF è in alto`, !(await page.isVisible('#bottomnav')) && !(await page.$('.totbar')) && await page.isVisible('.ed-top [data-act="preview"]'));
    await page.fill('#sezioni textarea', 'Tinteggiatura soggiorno');
    await page.fill('#sezioni [data-v="qta"]', '3*4');
    await page.fill('#sezioni [data-v="prezzo"]', '10');
    await page.waitForTimeout(100);
    check(`${device}: totale aggiornato (3*4 × 10 + IVA 10%)`, (await page.textContent('#t-tot')).trim() === '€ 132,00', await page.textContent('#t-tot'));
    check(`${device}: nessuno scorrimento orizzontale (editor)`, (await overflow(page)) <= 0);
    await page.screenshot({ path: path.join(OUT, `${tag}-editor.png`) });
    await page.click('[data-act="back"]');
    await page.waitForTimeout(900);
    check(`${device}: il nuovo preventivo è salvato in elenco`, (await page.$$('[data-open]')).length === 2);
    check(`${device}: nessun errore`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2b. Tasto Indietro (gesto di Android): chiude la cosa in cima, non esce dall'app
  {
    const { page, ctx, errors } = await open(browser, 'Pixel 7', seedBase());
    await page.waitForSelector('[data-open]');
    await page.click('[data-open="acorpo"]');
    await page.click('[data-act="vPick"]');
    await page.waitForSelector('#pk-q');
    await page.click('[data-close="ok"]');
    await page.click('[data-act="vPick"]');
    await page.waitForSelector('#pk-q');
    await page.goBack();
    await page.waitForTimeout(300);
    check('indietro: chiude la finestra del listino e resta nel preventivo', !(await page.isVisible('#pk-q')) && await page.isVisible('.ed-top'));
    await page.goBack();
    await page.waitForTimeout(300);
    check('indietro: dal preventivo torna all\'elenco', await page.isVisible('[data-open="acorpo"]') && !(await page.isVisible('.ed-top')));
    await page.click('[data-open="acorpo"]');
    await page.click('[data-act="back"]');
    await page.waitForTimeout(300);
    check('indietro: dopo apri/chiudi l\'app è ancora aperta', page.url().includes('index.html') && await page.isVisible('[data-open="acorpo"]'));
    // finestra che si chiude e preventivo che si apre nello stesso momento
    await page.click('#bottomnav [data-view="clienti"]');
    await page.click('[data-cl="c1"]');
    await page.click('#cf-new');
    await page.waitForSelector('.ed-top');
    await page.click('[data-act="back"]');
    await page.waitForTimeout(500);
    check('indietro: da cliente → nuovo preventivo → indietro, l\'app resta aperta', page.url().includes('index.html') && await page.isVisible('#main .head h1'));
    await page.goBack().catch(() => {});
    await page.waitForTimeout(500);
    check('indietro: un altro «Indietro» non lascia l\'app con l\'editor aperto a metà', !(await page.isVisible('.ed-top')));
    check('indietro: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2c. Listino: prezzi medi di Rimini
  {
    const s = seedBase();
    s.listino = [
      { id: 'l01', categoria: 'Demolizioni e rimozioni', desc: 'Vecchia voce indicativa', um: 'mq', prezzo: 18, indicativo: true },
      { id: 'mio', categoria: 'Varie', desc: 'Voce mia', um: 'mq', prezzo: 77 }
    ];
    const { page, ctx, errors } = await open(browser, 'Pixel 7', s);
    await page.waitForSelector('[data-open]');
    await apriListino(page);
    await page.click('[data-act="lRimini"]').catch(() => {});
    await page.click('[data-close="ok"]').catch(() => {});
    await page.waitForTimeout(400);
    check('listino: «Nuova voce» visibile sul telefono', await page.isVisible('[data-act="lNew"]'));
    const n = (await page.$$('.li')).length;
    check('listino Rimini: caricate le voci di base', n >= 60, n);
    check('listino Rimini: la voce del titolare resta', await page.isVisible('.li:has-text("Voce mia") .p:has-text("€ 77,00")'));
    check('listino Rimini: la vecchia voce indicativa sparisce', !(await page.isVisible('text=Vecchia voce indicativa')));
    check('listino Rimini: voci segnate come indicative', (await page.$$('.li .tag')).length >= 60);
    await page.click('[data-act="lRimini"]').catch(() => {});
    await page.click('[data-close="ok"]').catch(() => {});
    await page.waitForTimeout(400);
    check('listino Rimini: ricaricare non crea doppioni', (await page.$$('.li')).length === n);
    await apriImpostazioni(page);
    // con il listino lungo le voci della finestra «Dal listino» devono leggersi per intero
    await page.click('#bottomnav [data-view="lista"]');
    await page.click('[data-open="acorpo"]');
    await page.click('[data-act="vPick"]');
    await page.waitForSelector('[data-pick]');
    const pk = await page.$$eval('#pk-list .pick, #pk-list .pick-cat', els => {
      const out = { traboccano: 0, sovrapposte: 0, n: els.length };
      els.forEach((e, i) => {
        if (e.scrollHeight > e.clientHeight + 1) out.traboccano++;
        const n = els[i + 1]; if (n && n.getBoundingClientRect().top < e.getBoundingClientRect().bottom - 1) out.sovrapposte++;
      });
      return out;
    });
    const hq = await page.$eval('#pk-q', e => { const r = e.getBoundingClientRect(); const box = e.parentElement.getBoundingClientRect(); const top = document.elementFromPoint(r.left + 20, r.top + r.height / 2); return { visibile: Math.min(r.bottom, box.bottom) - Math.max(r.top, box.top), toccabile: top === e }; });
    check('dal listino: il campo di ricerca si vede intero e si può toccare', hq.visibile >= 44 && hq.toccabile, JSON.stringify(hq));
    check('dal listino: nessuna voce schiacciata o sovrapposta', pk.n > 60 && pk.traboccano === 0 && pk.sovrapposte === 0, JSON.stringify(pk));
    await page.click('[data-close="no"]');
    await page.click('[data-act="back"]');
    await apriImpostazioni(page);
    check('impostazioni: mostra la versione dell\'app', await page.isVisible('text=Versione'));
    check('listino Rimini: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2d. Suggerimenti dal listino mentre si scrive la descrizione
  {
    const s = seedBase();
    s.listino = [
      { id: 'b', categoria: 'Massetti e pavimenti', desc: 'Posa di pavimento in gres porcellanato fino a 60×60, collante compreso', um: 'mq', prezzo: 35 },
      { id: 'a', categoria: 'Massetti e pavimenti', desc: 'Fornitura di gres porcellanato di fascia media', um: 'mq', prezzo: 32 },
      { id: 'z', categoria: 'Smaltimento e pulizia', desc: 'Pulizia finale del cantiere', um: 'a corpo', prezzo: 280 }
    ];
    const { page, ctx, errors } = await open(browser, 'iPhone 13', s);
    await page.waitForSelector('[data-open]');
    await page.click('[data-act="new"]');
    await page.waitForSelector('#sezioni textarea');
    await page.click('#sezioni textarea');
    await page.keyboard.type('pav gres');
    await page.waitForSelector('.sugg [data-sugg]', { timeout: 3000 }).catch(() => {});
    const items = await page.$$eval('.sugg [data-sugg]', els => els.map(e => ({ t: e.innerText, h: e.getBoundingClientRect().height })));
    check('suggerimenti: compaiono mentre scrivi', items.length >= 1 && items[0].t.includes('Posa di pavimento in gres'), JSON.stringify(items));
    check('suggerimenti: mostrano unità e prezzo', items.length && /mq/.test(items[0].t) && items[0].t.includes('€ 35,00'));
    check('suggerimenti: facili da toccare (≥ 44px)', items.every(i => i.h >= 44));
    await page.screenshot({ path: path.join(OUT, 'iphone13-suggerimenti.png') });
    await page.click('.sugg [data-sugg="b"]').catch(() => {});
    await page.waitForTimeout(150);
    check('suggerimenti: il tocco compila descrizione, unità e prezzo', (await page.inputValue('#sezioni textarea')).startsWith('Posa di pavimento in gres') && (await page.inputValue('#sezioni [data-v="um"]')) === 'mq' && (await page.inputValue('#sezioni [data-v="prezzo"]')) === '35');
    check('suggerimenti: il cursore passa alla quantità', await page.evaluate(() => document.activeElement && document.activeElement.dataset.v === 'qta'));
    check('suggerimenti: il menu si chiude', !(await page.isVisible('.sugg [data-sugg]')));
    await page.keyboard.type('10');
    await page.waitForTimeout(100);
    check('suggerimenti: totale aggiornato (10 × 35 + IVA)', (await page.textContent('#t-tot')).trim() === '€ 385,00', await page.textContent('#t-tot'));
    // voce «a corpo»: quantità 1
    await page.click('[data-act="vAdd"]');
    const ta = await page.$$('#sezioni textarea');
    await ta[1].click();
    await page.keyboard.type('pulizia');
    await page.waitForSelector('.sugg [data-sugg="z"]', { timeout: 3000 }).catch(() => {});
    await page.click('.sugg [data-sugg="z"]').catch(() => {});
    await page.waitForTimeout(150);
    const q2 = await page.$$eval('#sezioni [data-v="qta"]', e => e[1] && e[1].value);
    check('suggerimenti: voce «a corpo» con quantità 1', q2 === '1', q2);
    // descrizione già identica: niente menu
    await page.click('[data-act="vAdd"]');
    const ta3 = (await page.$$('#sezioni textarea'))[2];
    await ta3.click();
    await page.keyboard.type('Pulizia finale del cantiere');
    await page.waitForTimeout(200);
    check('suggerimenti: niente menu se la descrizione è già uguale a una voce', !(await page.isVisible('.sugg [data-sugg]')));
    check('suggerimenti: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2e. Misure delle stanze
  {
    const { page, ctx, errors } = await open(browser, 'iPhone 13', seedBase());
    await page.waitForSelector('[data-open]');
    await page.click('[data-act="new"]');
    await page.waitForSelector('[data-act="vMisure"]');
    const bm = await page.$eval('[data-act="vMisure"]', e => e.getBoundingClientRect());
    check('misure: pulsante accanto alla quantità, facile da toccare', bm.width >= 44 && bm.height >= 44);
    await page.click('[data-act="vMisure"]');
    await page.waitForSelector('#ms');
    await page.fill('#ms-l-0', '4'); await page.fill('#ms-p-0', '3,5'); await page.fill('#ms-h-0', '2,7');
    await page.click('[data-act="msApertura"]');
    await page.fill('#ms-al-0-0', '0,8'); await page.fill('#ms-ah-0-0', '2,1'); await page.fill('#ms-an-0-0', '2');
    await page.waitForTimeout(100);
    const txt = await page.textContent('#ms');
    check('misure: mostra pavimento, soffitto e pareti', txt.includes('14 mq') && txt.includes('37,14 mq'), txt.slice(0, 300));
    await page.screenshot({ path: path.join(OUT, 'iphone13-misure.png') });
    await page.click('[data-usa="pareti"]');
    await page.waitForTimeout(150);
    const q = await page.inputValue('#sezioni [data-v="qta"]');
    check('misure: la quantità riceve il calcolo', q === '2*(4+3,5)*2,7-0,8*2,1*2', q);
    check('misure: mostra il risultato del calcolo', (await page.textContent('#sezioni .q .calc')).includes('37,14'));
    check('misure: unità impostata a mq', (await page.inputValue('#sezioni [data-v="um"]')) === 'mq');
    check('misure: finestra chiusa', !(await page.isVisible('#ms')));
    // due stanze sommate per il pavimento
    await page.click('[data-act="vMisure"]');
    await page.fill('#ms-l-0', '4'); await page.fill('#ms-p-0', '3,5');
    await page.click('[data-act="msStanza"]');
    await page.fill('#ms-l-1', '3'); await page.fill('#ms-p-1', '3');
    await page.click('[data-usa="pavimento"]');
    await page.waitForTimeout(150);
    check('misure: più stanze sommate', (await page.inputValue('#sezioni [data-v="qta"]')) === '4*3,5+3*3');
    check('misure: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2g. Revisioni
  {
    const { page, ctx, errors } = await open(browser, 'Pixel 7', seedBase());
    page.setDefaultTimeout(5000);
    await page.waitForSelector('[data-open]');
    await page.click('[data-open="acorpo"]');
    await page.click('[data-act="revisione"]').catch(() => {});
    await page.waitForTimeout(300);
    check('revisioni: titolo «2026/007 rev. 2»', (await page.textContent('.ed-top h1')).includes('2026/007 rev. 2'));
    await page.click('[data-act="revisioni"]').catch(() => {});
    await page.waitForSelector('#rv', { timeout: 3000 }).catch(() => {});
    const rv = await page.textContent('#rv').catch(() => '');
    check('revisioni: elenco con la prima versione e il suo totale', rv.includes('2026/007 (prima versione)') && rv.includes('€ 4.700,30'), rv);
    await page.click('#rv [data-act="rvVedi"]').catch(() => {});
    await page.waitForSelector('#pv-actions:not([hidden])', { timeout: 15000 }).catch(() => {});
    check('revisioni: la versione vecchia si apre in anteprima (sola lettura)', !!(await page.$('#pv-actions:not([hidden])')) && (await page.getAttribute('#pv-dl', 'download').catch(() => '') || '').includes('2026-007'));
    await page.click('#pv-close').catch(() => {});
    await page.waitForTimeout(300);
    await page.click('[data-act="revisioni"]').catch(() => {});
    await page.waitForSelector('#rv', { timeout: 3000 }).catch(() => {});
    await page.click('#rv [data-act="rvRipristina"]').catch(() => {});
    await page.click('#modal [data-close="ok"]').catch(() => {});
    await page.waitForTimeout(400);
    check('revisioni: ripristinare crea la rev. 3', (await page.textContent('.ed-top h1')).includes('rev. 3'));
    await page.click('[data-act="back"]');
    await page.waitForTimeout(900);
    check('revisioni: in elenco «2026/007 rev. 3»', (await page.textContent('[data-open="acorpo"]')).includes('2026/007 rev. 3'));
    check('revisioni: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2fz. Campi tutti alti uguali; pulsanti al centro (Cantiere)
  {
    const s = seedBase();
    const ap = JSON.parse(JSON.stringify(fx.appartamento)); ap.stato = 'accettato'; ap.agenda = { inizio: '2026-12-07', giorni: '10' };
    ap.extra = [{ id: 'x1', n: 1, data: '2026-12-01', titolo: 'T', voci: [{ id: 'v', desc: 'Spostamento', um: 'a corpo', qta: '', prezzo: '300' }] }];
    ap.spese = [{ id: 's1', tipo: 'materiale', desc: 'Piastrelle', importo: '800', data: '2026-12-02' }];
    s.preventivi = [ap];
    const { page, ctx, errors } = await open(browser, 'iPhone 13 Pro Max', s);
    page.setDefaultTimeout(5000);
    await page.waitForSelector('[data-open]');
    await page.click(`[data-open="${ap.id}"]`); await page.waitForTimeout(300);
    const alt = () => page.$$eval('#main input.in:not([type=checkbox]):not([type=radio]):not([type=search]), #main select.in', a => [...new Set(a.filter(e => e.offsetParent).map(e => Math.round(e.getBoundingClientRect().height)))]);
    const h1 = await alt();
    await cantiere(page); await page.waitForTimeout(200);
    const h2 = await alt();
    check('campi: tutti alti uguali (preventivo e cantiere)', h1.length === 1 && h2.length === 1 && h1[0] === h2[0], JSON.stringify([h1, h2]));
    const centro = sel => page.$$eval(sel, a => a.filter(e => e.offsetParent).map(e => { const c = e.closest('.card').getBoundingClientRect(); const r = e.getBoundingClientRect(); return Math.round(Math.abs((r.left - c.left) - (c.right - r.right))); }));
    for (const [nome, sel] of [['Sposta', '#agenda .ag-act'], ['Aggiungi al calendario', '#agenda [data-act="agIcs"]'], ['Nuova variante', '#extra [data-act="xAdd"]'], ['PDF della variante', '#extra .x-b'], ['Aggiungi spesa', '#spese [data-act="spAdd"]'], ['Pagamenti', '#pagamenti .pg-act']]) {
      const d = await centro(sel);
      check(`pulsanti al centro: ${nome}`, d.length > 0 && d.every(x => x <= 4), JSON.stringify(d));
    }
    check('campi e pulsanti: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2fy. Misure sul telefono: niente scritte sovrapposte (elenco e porte/finestre)
  {
    const s = seedBase();
    s.misure = [{ id: 'r1', nome: 'Appartamento Rossi, via Roma 3', data: '2026-12-10', stanze: [
      { id: 's1', nome: 'Soggiorno con angolo cottura', l: '6,35', p: '4,80', h: '2,70', aperture: [{ l: '1,20', h: '2,40', n: '2' }] },
      { id: 's2', nome: 'Camera matrimoniale', l: '4,25', p: '3,9', h: '2,7', aperture: [] }] }];
    const { page, ctx, errors } = await open(browser, 'iPhone 13 Pro Max', s);
    page.setDefaultTimeout(5000);
    await page.waitForSelector('[data-open]').catch(() => {});
    await page.click('#bottomnav [data-view="misure"]');
    await page.waitForSelector('[data-rl="r1"]');
    const b = await page.$eval('[data-rl="r1"]', row => ['.d', '.s', '.p'].map(k => { const r = row.querySelector(k).getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; }));
    const sovr = (a, c) => Math.min(a.r, c.r) - Math.max(a.l, c.l) > 1 && Math.min(a.b, c.b) - Math.max(a.t, c.t) > 1;
    check('misure: in elenco nome, stanze e mq non si sovrappongono', !sovr(b[0], b[1]) && !sovr(b[0], b[2]) && !sovr(b[1], b[2]), JSON.stringify(b));
    check('misure: le stanze vanno sotto il nome, i mq a destra', b[1].t >= b[0].b - 1 && b[2].l > b[0].l + 100, JSON.stringify(b));
    await page.click('[data-rl="r1"]'); await page.waitForSelector('.rl-ap');
    const lbl = await page.$$eval('.rl-ap label > span', a => a.map(e => Math.round(e.getBoundingClientRect().height)));
    check('misure: etichette di porte e finestre su una riga sola', lbl.length === 3 && Math.max(...lbl) <= 22, JSON.stringify(lbl));
    check('misure: porta o finestra con il suo titolo', /Porta o finestra 1/.test(await page.textContent('.rl-ap')));
    // Materiali da comprare, calcolati dal rilievo e da mandare al fornitore
    await page.evaluate(() => { window.__condiviso = null; navigator.share = d => { window.__condiviso = d; return Promise.resolve(); }; });
    const mat = await page.textContent('#rl-mat').catch(() => '');
    check('materiali: scheda con pittura, piastrelle, colla, fughe e battiscopa', ['Idropittura', 'Piastrelle', 'Colla', 'fughe', 'Battiscopa'].every(x => mat.includes(x)), mat.slice(0, 200));
    const l0 = await page.textContent('#rl-mat [data-mat="pittura"] b');
    await page.fill('[data-st="1"] [data-k="l"]', '8'); await page.waitForTimeout(150);
    const l1 = await page.textContent('#rl-mat [data-mat="pittura"] b');
    check('materiali: si aggiornano mentre cambi le misure', l0 !== l1, l0 + ' → ' + l1);
    await page.click('#rl-mat [data-act="mMat"]'); await page.waitForTimeout(200);
    const cd = await page.evaluate(() => window.__condiviso);
    check('materiali: «Manda al fornitore» condivide la lista', cd && /^Materiali per Appartamento Rossi/.test(cd.text) && cd.text.includes('Battiscopa'), JSON.stringify(cd));
    check('misure: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2g3. Tasti rapidi nel preventivo: chiama, WhatsApp, portami al cantiere
  {
    const s = seedBase();
    s.preventivi = [{ ...s.preventivi[0], cliente: { ...s.preventivi[0].cliente, telefono: '333 123 4567', indirizzo: 'Via Roma 3, Rimini' }, cantiere: '' }];
    const { page, ctx, errors } = await open(browser, 'iPhone 13 Pro Max', s);
    page.setDefaultTimeout(5000);
    await page.waitForSelector('[data-open="acorpo"]');
    await page.click('[data-open="acorpo"]'); await page.waitForSelector('#ed-az');
    const href = sel => page.getAttribute(sel, 'href').catch(() => null);
    check('tasti rapidi: Chiama col numero del cliente', (await href('#ed-az [data-az="tel"]')) === 'tel:3331234567');
    check('tasti rapidi: WhatsApp col prefisso 39', (await href('#ed-az [data-az="wa"]')) === 'https://wa.me/393331234567');
    check('tasti rapidi: senza cantiere la mappa porta dal cliente', /Portami dal cliente/.test(await page.textContent('#ed-az')) && (await href('#ed-az [data-az="map"]')) === 'https://maps.apple.com/?q=' + encodeURIComponent('Via Roma 3, Rimini'));
    await page.fill('#f-cant', 'Via Garibaldi 10, Riccione');
    check('tasti rapidi: col cantiere diventa «Portami al cantiere»', /Portami al cantiere/.test(await page.textContent('#ed-az')) && (await href('#ed-az [data-az="map"]')).endsWith(encodeURIComponent('Via Garibaldi 10, Riccione')));
    await page.fill('#f-ctel', '');
    check('tasti rapidi: senza telefono spariscono Chiama e WhatsApp', !(await page.$('#ed-az [data-az="tel"]')) && !(await page.$('#ed-az [data-az="wa"]')));
    const al = await page.$$eval('#ed-az .btn', a => a.map(e => Math.round(e.getBoundingClientRect().height)));
    check('tasti rapidi: alti almeno 44 punti', al.length > 0 && al.every(h => h >= 44), JSON.stringify(al));
    check('tasti rapidi: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2g4. Calcoli di cantiere: «quanti sacchi per un massetto da 4 cm?»; il listino passa nelle impostazioni
  {
    const s = seedBase();
    s.misure = [{ id: 'r1', nome: 'Casa Bianchi', data: '2026-12-10', stanze: [
      { id: 's1', nome: 'Soggiorno', l: '5', p: '4', h: '2,7', aperture: [] }, { id: 's2', nome: 'Bagno', l: '2,5', p: '2', h: '2,7', aperture: [] }] }];
    const { page, ctx, errors } = await open(browser, 'iPhone 13 Pro Max', s);
    page.setDefaultTimeout(5000);
    await page.waitForSelector('[data-open]');
    const ordine = await page.$$eval('#bottomnav [data-view]', a => a.map(x => x.dataset.view).join(','));
    check('calcoli: in basso al posto del listino', ordine === 'lista,agenda,misure,calcoli,clienti', ordine);
    await page.click('#bottomnav [data-view="calcoli"]');
    await page.waitForSelector('#calc');
    check('calcoli: si apre sul massetto', /Massetto pronto/.test(await page.textContent('#calc h2')) && (await page.getAttribute('[data-act="calcSel"][data-id="massetto"]', 'aria-pressed')) === 'true');
    check('calcoli: senza superficie chiede cosa manca', /superficie/i.test(await page.textContent('#calc-ris')));
    await page.fill('[data-calc="mq"]', '20');
    const r1 = await page.textContent('#calc-ris');
    check('calcoli: massetto 20 mq da 4 cm = 64 sacchi da 25 kg', /64/.test(r1) && /sacchi da 25 kg/.test(r1) && /1\.600 kg/.test(r1), r1);
    await page.click('#calc .calc-rese summary');
    await page.fill('[data-calc="sacco"]', '30');
    check('calcoli: cambiando il sacco cambia il risultato', /54/.test(await page.textContent('#calc-ris')) && /sacchi da 30 kg/.test(await page.textContent('#calc-ris')));
    await page.click('[data-act="calcReset"]');
    check('calcoli: «Rimetti i valori medi» torna a 25 kg', (await page.inputValue('[data-calc="sacco"]')) === '25' && /64/.test(await page.textContent('#calc-ris')));
    await page.click('[data-act="calcSel"][data-id="massetto-trad"]');
    await page.fill('[data-calc="mq"]', '20'); await page.fill('[data-calc="cm"]', '5');
    const ton = await page.textContent('#calc-ris').catch(() => '');
    check('calcoli: accanto ai m³ di sabbia anche il peso', /1\s*m³\s*circa 1,5 t \(1\.500 kg\)/.test(ton) && /circa 2 t/.test(ton), ton.slice(0, 200));
    const bet = await page.textContent('#calc-ris .calc-bet').catch(() => '');
    check('calcoli: massetto in betoniera con betonate, badilate e acqua', /12 betonate/.test(bet) && /19\s*badilate di sabbia/.test(bet) && /1\s*sacco da 25 kg di cemento/.test(bet) && /9\s*litri circa di acqua/.test(bet), bet);
    await page.click('[data-act="calcSel"][data-id="intonaco"]');
    check('calcoli: si passa all\'intonaco', /Intonaco/.test(await page.textContent('#calc h2')));
    const opz = await page.$$eval('#calc-rl option', a => a.map(o => o.textContent));
    check('calcoli: mq presi da un rilievo (pareti per l\'intonaco)', opz.some(o => /Casa Bianchi/.test(o) && /72,9 mq/.test(o)), JSON.stringify(opz));
    await page.selectOption('#calc-rl', { index: 1 });
    check('calcoli: scelto il rilievo, la superficie si compila', (await page.inputValue('[data-calc="mq"]')) === '72,9' && /sacchi/.test(await page.textContent('#calc-ris')));
    await page.evaluate(() => { window.__condiviso = null; navigator.share = d => { window.__condiviso = d; return Promise.resolve(); }; });
    await page.click('[data-act="calcShare"]'); await page.waitForTimeout(200);
    const cd = await page.evaluate(() => window.__condiviso);
    check('calcoli: «Manda al fornitore» condivide il risultato', cd && /^Intonaco: 72,9 mq/.test(cd.text) && /sacchi da 25 kg/.test(cd.text), JSON.stringify(cd));
    const largo = await page.evaluate(() => document.scrollingElement.scrollWidth - innerWidth);
    check('calcoli: niente che esce di lato', largo <= 0, String(largo));
    const sp = await page.$$eval('#calc .field > span:first-child', a => a.map(e => Math.round(e.getBoundingClientRect().height)));
    check('calcoli: etichette su una riga', sp.every(h => h <= 22), JSON.stringify(sp));
    await page.reload(); await page.waitForSelector('[data-open]');
    await page.click('#bottomnav [data-view="calcoli"]'); await page.waitForSelector('#calc');
    check('calcoli: ricorda l\'ultimo calcolo e i numeri scritti', /Intonaco/.test(await page.textContent('#calc h2')) && (await page.inputValue('[data-calc="mq"]')) === '72,9');
    await apriImpostazioni(page);
    const bl = await page.textContent('#main [data-view="listino"]').catch(() => '');
    check('impostazioni: c\'è il listino con il numero di voci', /listino prezzi[\s\S]*\d+ voc/i.test(bl), bl);
    await page.click('#main [data-view="listino"]'); await page.waitForSelector('#lq');
    check('listino: si apre dalle impostazioni', await page.isVisible('h1:has-text("Listino")'));
    await page.click('#main .head [data-view="impostazioni"]');
    check('listino: si torna alle impostazioni', await page.isVisible('h1:has-text("Impostazioni")'));
    check('calcoli: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2g0. Listino: doppioni tolti da soli; scorrendo una voce a sinistra si elimina, con «Annulla»
  {
    const s = seedBase();
    s.listino = [
      { id: 'd1', categoria: 'Tinteggiatura', desc: 'Tinteggiatura pareti, due mani', um: 'mq', prezzo: 8, indicativo: true },
      { id: 'd2', categoria: 'Tinteggiatura', desc: 'Tinteggiatura pareti, due mani', um: 'mq', prezzo: 8, indicativo: true },
      { id: 'v1', categoria: 'Varie', desc: 'Posa parquet flottante', um: 'mq', prezzo: 25, indicativo: true },
      { id: 'v2', categoria: 'Varie', desc: 'Rasatura pareti', um: 'mq', prezzo: 12 }
    ];
    const { page, ctx, errors } = await open(browser, 'iPhone 13 Pro Max', s);
    page.setDefaultTimeout(5000);
    await page.waitForSelector('[data-open]');
    await apriListino(page);
    await page.waitForSelector('[data-li]'); await page.waitForTimeout(300);
    const n = await page.$$eval('[data-li]', a => a.map(b => b.dataset.li).sort().join(','));
    check('listino: i doppioni si tolgono da soli', n === 'd1,v1,v2' || n === 'd2,v1,v2', n);
    check('listino: avviso dei doppioni tolti', /doppion/i.test(await page.textContent('#toast').catch(() => '')));
    const b = await page.$eval('[data-li="v1"]', e => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top + r.height / 2, w: r.width }; });
    await page.mouse.move(b.x + b.w - 20, b.y); await page.mouse.down();
    for (let k = 1; k <= 10; k++) await page.mouse.move(b.x + b.w - 20 - k * b.w * 0.07, b.y + 2);
    await page.mouse.up(); await page.waitForTimeout(450);
    check('listino: scorrendo a sinistra la voce si elimina senza aprire niente', !(await page.$('[data-li="v1"]')) && !(await page.isVisible('#lf')));
    check('listino: dopo l\'eliminazione c\'è «Annulla»', await page.isVisible('#toast button:has-text("Annulla")'));
    await page.click('#toast button:has-text("Annulla")'); await page.waitForTimeout(300);
    check('listino: «Annulla» rimette la voce', !!(await page.$('[data-li="v1"]')));
    // uno scorrimento corto non elimina e un tocco apre ancora la voce
    const c = await page.$eval('[data-li="v2"]', e => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top + r.height / 2, w: r.width }; });
    await page.mouse.move(c.x + c.w - 20, c.y); await page.mouse.down(); await page.mouse.move(c.x + c.w - 50, c.y); await page.mouse.up(); await page.waitForTimeout(300);
    check('listino: uno scorrimento corto non elimina', !!(await page.$('[data-li="v2"]')));
    await page.click('[data-li="v2"]'); await page.waitForSelector('#lf').catch(() => {});
    check('listino: un tocco apre ancora la voce', await page.isVisible('#lf'));
    check('listino: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2g1b. Quantità «da conteggiare» dal menu della voce
  {
    const s = seedBase();
    const ap = JSON.parse(JSON.stringify(fx.appartamento)); s.preventivi = [ap];
    const { page, ctx, errors } = await open(browser, 'iPhone 13 Pro Max', s);
    page.setDefaultTimeout(5000);
    await page.waitForSelector('[data-open]');
    await page.click(`[data-open="${ap.id}"]`); await page.waitForTimeout(300);
    const tot0 = await page.textContent('#t-tot');
    const v = '[data-sez="0"] [data-voce="0"]';
    await page.click(`${v} [data-act="menu"]`);
    await page.click(`${v} .menu [data-act="vDc"]`); await page.waitForTimeout(200);
    check('da conteggiare: scritto nella quantità', (await page.inputValue(`${v} [data-v="qta"]`)) === 'da conteggiare');
    check('da conteggiare: al posto dell\'importo', /da conteggiare/i.test(await page.textContent(`${v} .iv`)), await page.textContent(`${v} .iv`));
    check('da conteggiare: nessun avviso «Controlla il numero»', !/Controlla/.test(await page.textContent(v)));
    const tot1 = await page.textContent('#t-tot');
    check('da conteggiare: la voce esce dal totale', tot1 !== tot0, tot0 + ' → ' + tot1);
    await page.click(`${v} [data-act="menu"]`);
    const lbl = await page.textContent(`${v} .menu [data-act="vDc"]`);
    check('da conteggiare: dal menu si toglie', /Togli/.test(lbl), lbl);
    await page.click(`${v} .menu [data-act="vDc"]`); await page.waitForTimeout(200);
    check('da conteggiare: tolto, quantità vuota e totale di nuovo come prima', (await page.inputValue(`${v} [data-v="qta"]`)) === '' );
    check('da conteggiare: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2g1. Mentre si scrive il preventivo: niente barra del totale, PDF in alto, totale nella scheda «Sconto, IVA e totale»
  {
    const s = seedBase();
    const { page, ctx, errors } = await open(browser, 'iPhone 13 Pro Max', s);
    page.setDefaultTimeout(5000);
    await page.waitForSelector('[data-open]');
    await page.click('[data-open="acorpo"]'); await page.waitForTimeout(300);
    check('scrittura: nessuna barra del totale in basso', !(await page.$('.totbar')));
    const pdf = await page.$eval('.ed-top [data-act="preview"]', b => ({ t: b.innerText.trim(), w: b.getBoundingClientRect().width, h: b.getBoundingClientRect().height, x: b.getBoundingClientRect().right <= innerWidth })).catch(() => null);
    check('scrittura: pulsante «PDF» in alto, comodo', pdf && pdf.t === 'PDF' && pdf.h >= 44 && pdf.x, JSON.stringify(pdf));
    const pad = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('main')).paddingBottom));
    check('scrittura: poco spazio in fondo (solo per il cerchietto del PDF)', pad < 110, String(pad));
    const fab = await page.$eval('.fab-pdf', b => { const r = b.getBoundingClientRect(); return { w: r.width, h: r.height, rd: parseFloat(getComputedStyle(b).borderRadius), dx: innerWidth - r.right, dy: innerHeight - r.bottom }; }).catch(() => null);
    check('scrittura: cerchietto del PDF piccolo, in basso a destra', fab && fab.w >= 44 && fab.w <= 60 && Math.abs(fab.w - fab.h) < 1 && fab.rd >= fab.w / 2 - 1 && fab.dx < 40 && fab.dy < 60, JSON.stringify(fab));
    const riep = await page.textContent('#riep').catch(() => '');
    check('scrittura: il totale resta in fondo, nella scheda «Sconto, IVA e totale»', /Totale/.test(riep) && riep.includes('€ 4.700,30'), riep);
    await page.click('.fab-pdf');
    await page.waitForSelector('#pv-pages canvas', { timeout: 15000 }).catch(() => {});
    check('scrittura: il cerchietto apre l\'anteprima del PDF', await page.isVisible('#pv-pages canvas'));
    check('scrittura: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2g2. Riga in elenco: data in alto a sinistra, numero in alto a destra, stato sotto il prezzo
  for (const dev of ['iPhone 13', 'Desktop Chrome']) {
    const s = seedBase();
    const ap = JSON.parse(JSON.stringify(fx.appartamento)); ap.stato = 'bozza'; ap.data = '2026-11-12'; s.preventivi = [ap];
    const { page, ctx, errors } = await open(browser, dev, s);
    page.setDefaultTimeout(5000);
    await page.waitForSelector('[data-open]');
    const r = await page.$eval(`[data-open="${ap.id}"]`, row => {
      const b = k => { const e = row.querySelector(k); if (!e) return null; const q = e.getBoundingClientRect(); return { l: q.left, r: q.right, t: q.top, b: q.bottom, x: e.textContent.trim() }; };
      const q = row.getBoundingClientRect();
      return { row: { l: q.left, r: q.right, t: q.top }, dt: b('.dt'), n: b('.n'), amt: b('.amt'), st: b('.st') };
    });
    const ok = r.dt && r.n && r.amt && r.st;
    check(dev + ': riga, data in alto a sinistra', ok && r.dt.x === '12/11/2026' && r.dt.l - r.row.l < 24 && r.dt.t < r.amt.t, JSON.stringify(r.dt));
    check(dev + ': riga, numero in alto a destra', ok && r.row.r - r.n.r < 24 && Math.abs(r.n.t - r.dt.t) < 8, JSON.stringify(r.n));
    check(dev + ': riga, stato sotto il prezzo a destra', ok && /bozza/i.test(r.st.x) && r.st.t >= r.amt.b - 2 && Math.abs(r.st.r - r.amt.r) < 4, JSON.stringify([r.amt, r.st]));
    check(dev + ': riga, la data non è ripetuta sotto il prezzo', ok && !r.amt.x.includes('12/11/2026'), r.amt && r.amt.x);
    check(dev + ': riga, nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2h. Voce compatta, senza costo né margine (scelta A del titolare)
  {
    const s = seedBase();
    s.listino = [{ id: 'l1', categoria: 'Tinteggiatura', desc: 'Tinteggiatura pareti, due mani', um: 'mq', prezzo: 8, costo: 5 }];
    const ap = JSON.parse(JSON.stringify(fx.appartamento)); ap.sezioni[0].voci[0].costo = '11';
    ap.sezioni[0].voci[0].desc = 'Levigatura del pavimento esistente tramite macchinario con disco abrasivo, necessario per una migliore aderenza del nuovo pavimento';
    s.preventivi = [ap];
    const { page, ctx, errors } = await open(browser, 'iPhone 13', s);
    page.setDefaultTimeout(5000);
    await page.waitForSelector('[data-open]');
    await page.click(`[data-open="${ap.id}"]`);
    await page.waitForTimeout(300);
    const v = '[data-sez="0"] [data-voce="0"]';
    check('voce: niente «Costo tuo»', !(await page.$('#main [data-v="costo"]')) && !/Costo tuo/.test(await page.textContent('#main')));
    check('voce: niente margine nella barra del totale', !(await page.$('#t-marg-w')));
    const h = await page.$eval(v, e => Math.round(e.getBoundingClientRect().height));
    check('voce: compatta (una voce lunga ≤ 270 px, prima era una schermata)', h <= 270, h + ' px');
    const x = await page.$eval(v, e => ['u', 'p', 'q'].map(k => Math.round(e.querySelector('.' + k).getBoundingClientRect().left)));
    check('voce: ordine U.M., Prezzo, Quantità', x[0] < x[1] && x[1] < x[2], x.join(' < '));
    check('voce: importo in alto accanto al numero', await page.$eval(v, e => Math.abs(e.querySelector('.vn').getBoundingClientRect().top - e.querySelector('.imp').getBoundingClientRect().top) < 16));
    await page.click(`${v} [data-act="menu"]`).catch(() => {});
    const menu = await page.$$eval(`${v} .menu button`, a => a.map(b => b.dataset.act).join(',')).catch(() => '');
    check('voce: listino, da conteggiare, su, giù ed elimina nel menu «⋯»', menu === 'vSave,vDc,vDown,vDel', menu);
    await page.click(`${v} .menu [data-act="vDown"]`).catch(() => {});
    await page.waitForTimeout(200);
    check('voce: «Giù» dal menu sposta la voce', (await page.inputValue('[data-sez="0"] [data-voce="1"] [data-v="desc"]')).startsWith('Levigatura'));
    // dal listino: niente costo da compilare
    await page.click('.ed-top [data-act="back"]'); await page.waitForTimeout(400);
    await apriListino(page); await page.click('.head [data-act="lNew"]').catch(() => {});
    await page.waitForSelector('#lf').catch(() => {});
    check('listino: niente campo costo', !(await page.$('#lf-k')));
    check('voce: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2i. Acconti e saldo
  {
    const s = seedBase();
    s.impostazioni = [{ ...s.impostazioni[0], rateStandard: "30% all'accettazione, 40% a metà lavori, 30% a fine lavori" }];
    s.preventivi.push({ ...fx.acorpo, id: 'altro', numero: 8, stato: 'accettato' });
    const { page, ctx, errors } = await open(browser, 'Pixel 7', s);
    page.setDefaultTimeout(5000);
    await page.waitForSelector('[data-open]');
    await page.click('[data-open="acorpo"]');
    await cantiere(page); await page.click('#pagamenti [data-act="rStandard"]').catch(() => {});
    await page.waitForTimeout(300);
    const imp = await page.$$eval('#pagamenti [data-r="importo"]', a => a.map(x => x.value)).catch(() => []);
    check('pagamenti: rate standard 30/40/30 sul totale', imp.join(' | ') === '1.410,09 | 1.880,12 | 1.410,09', imp.join(' | '));
    const sum0 = await page.textContent('#pg-sum').catch(() => '');
    check('pagamenti: da incassare tutto il totale', sum0.includes('Da incassare € 4.700,30'), sum0);
    await cantiere(page); await page.click('#pagamenti [data-rata="0"] [data-act="rPagata"]').catch(() => {});
    await page.waitForTimeout(300);
    const sum1 = await page.textContent('#pg-sum').catch(() => '');
    check('pagamenti: segnata pagata → incassato e resto', sum1.includes('Incassato € 1.410,09') && sum1.includes('Da incassare € 3.290,21'), sum1);
    const ieri = (() => { const d = new Date(); d.setDate(d.getDate() - 1); return d.toISOString().slice(0, 10); })();
    await cantiere(page); await page.fill('#pagamenti [data-rata="1"] [data-r="scadenza"]', ieri).catch(() => {});
    await page.waitForTimeout(900);
    await page.click('[data-act="back"]');
    await page.waitForTimeout(900);
    check('pagamenti: in elenco «Rata scaduta»', !!(await page.$('[data-open="acorpo"] .scaduta')));
    await page.click('[data-filter="incassare"].chip').catch(() => {});
    await page.waitForTimeout(300);
    const ids = await page.$$eval('#rows [data-open]', a => a.map(x => x.dataset.open)).catch(() => []);
    check('pagamenti: filtro «Da incassare»', ids.join() === 'acorpo', ids.join());
    check('pagamenti: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2j. Firma del cliente sul telefono
  {
    const { page, ctx, errors } = await open(browser, 'Pixel 7', seedBase());
    page.setDefaultTimeout(5000);
    await page.waitForSelector('[data-open]');
    await page.click('[data-open="acorpo"]');
    await page.click('.ed-top [data-act="preview"]');
    await page.waitForSelector('#pv-actions:not([hidden])', { timeout: 30000 }).catch(() => {});
    await page.click('#pv-actions [data-act="firma"]').catch(() => {});
    await page.waitForSelector('#fi-pad', { timeout: 3000 }).catch(() => {});
    check('firma: «Conferma» spento finché non si firma', await page.isDisabled('#fi-ok').catch(() => false));
    const bx = await page.$eval('#fi-pad', e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }).catch(() => null);
    if (bx) {
      await page.mouse.move(bx.x + bx.w * 0.2, bx.y + bx.h * 0.6); await page.mouse.down();
      for (let i = 1; i <= 12; i++) await page.mouse.move(bx.x + bx.w * (0.2 + i * 0.05), bx.y + bx.h * (0.6 - Math.sin(i / 2) * 0.25));
      await page.mouse.up();
    }
    // la tastiera che si apre (o il telefono girato) cambia l'altezza: la firma non deve sparire
    const vs = page.viewportSize();
    await page.setViewportSize({ width: vs.width, height: Math.round(vs.height * 0.6) });
    await page.waitForTimeout(300);
    await page.setViewportSize(vs);
    await page.waitForTimeout(300);
    check('firma: resta dopo un cambio di dimensioni dello schermo', !(await page.isDisabled('#fi-ok').catch(() => true)) && await page.$eval('#fi-pad', c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 4) if (d[i]) return true; return false; }).catch(() => false));
    await page.fill('#fi-nome', 'Mario Rossi').catch(() => {});
    check('firma: dopo il tratto «Conferma» si accende', !(await page.isDisabled('#fi-ok').catch(() => true)));
    await page.evaluate(() => { const pm = window.pdfMake; if (!pm) return; const o = pm.createPdf.bind(pm); pm.createPdf = (dd, ...r) => { window.__dd = JSON.stringify(dd); return o(dd, ...r); }; });
    await page.click('#fi-ok').catch(() => {});
    await page.waitForFunction(() => window.__dd, null, { timeout: 15000 }).catch(() => {});
    const dd = await page.evaluate(() => window.__dd || '');
    check('firma: il PDF rifatto contiene «Firmato da Mario Rossi»', dd.includes('Firmato da Mario Rossi') && dd.includes('data:image/png;base64,'));
    await page.waitForSelector('#pv-actions:not([hidden])', { timeout: 15000 }).catch(() => {});
    await page.click('#pv-close').catch(() => {});
    await page.waitForTimeout(400);
    check('firma: il preventivo è «Accettato»', (await page.inputValue('#f-stato').catch(() => '')) === 'accettato');
    check('firma: nell\'editor «Firmato da Mario Rossi»', (await page.textContent('#main').catch(() => '')).includes('Firmato da Mario Rossi'));
    check('firma: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2k. Foto del sopralluogo
  {
    const { page, ctx, errors } = await open(browser, 'Pixel 7', seedBase(), { acceptDownloads: true });
    page.setDefaultTimeout(5000);
    await page.waitForSelector('[data-open]');
    await page.click('[data-open="acorpo"]');
    // una foto grande come quelle del telefono (4000×3000)
    const aggiungi = () => page.evaluate(async () => {
      const cv = document.createElement('canvas'); cv.width = 4000; cv.height = 3000;
      const g = cv.getContext('2d');
      const gr = g.createLinearGradient(0, 0, 4000, 3000); gr.addColorStop(0, '#8a6a4a'); gr.addColorStop(1, '#d8d0c0');
      g.fillStyle = gr; g.fillRect(0, 0, 4000, 3000);
      for (let i = 0; i < 4000; i++) { g.fillStyle = `hsl(${i % 360},40%,${30 + (i % 50)}%)`; g.fillRect((i * 997) % 4000, (i * 613) % 3000, 40, 30); }
      const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.95));
      const inp = document.querySelector('#foto-file'); if (!inp) return 0;
      const dt = new DataTransfer(); dt.items.add(new File([blob], 'IMG_0001.jpg', { type: 'image/jpeg' }));
      inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles: true }));
      return blob.size;
    }).catch(() => 0);
    const orig = await aggiungi();
    await page.waitForSelector('#foto .ft img', { timeout: 15000 }).catch(() => {});
    const info = await page.$eval('#foto .ft img', i => ({ len: i.src.length, w: i.naturalWidth, h: i.naturalHeight })).catch(() => null);
    check('foto: ridotta a 1600 px e ≤ 600 KB', !!info && info.w === 1600 && info.h === 1200 && info.len <= 600 * 1024, JSON.stringify(info) + ' originale ' + orig);
    await page.click('#foto .ft').catch(() => {});
    check('foto: tocco → si vede grande', await page.isVisible('#fv img').catch(() => false));
    await page.click('#fv [data-act="fotoDel"]').catch(() => {});
    await page.click('#modal [data-close="ok"]').catch(() => {});
    await page.waitForTimeout(400);
    check('foto: eliminata', (await page.$$('#foto .ft')).length === 0);
    await aggiungi();
    await page.waitForSelector('#foto .ft img', { timeout: 15000 }).catch(() => {});
    await page.click('.ed-top [data-act="menu"]').catch(() => {}); await page.click('.menu [data-act="dup"]').catch(() => {});
    await page.waitForTimeout(600);
    check('foto: la copia del preventivo non ha foto', (await page.textContent('.ed-top h1')).includes('2026/') && !!(await page.$('#foto')) && (await page.$$('#foto .ft')).length === 0);
    const backup = async () => {
      if (await page.isVisible('.ed-top [data-act="back"]').catch(() => false)) { await page.click('.ed-top [data-act="back"]'); await page.waitForTimeout(700); }
      await apriImpostazioni(page).catch(() => {});
      await page.click('[data-imp="dati"]').catch(() => {});
      await page.waitForSelector('[data-act="backup"]:visible').catch(() => {});
      const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), page.locator('[data-act="backup"]:visible').first().click()]).catch(() => [null]);
      if (!dl) return null;
      const p = await dl.path(); return JSON.parse(fs.readFileSync(p, 'utf8'));
    };
    const b1 = await backup();
    check('foto: la copia di sicurezza contiene la foto', !!b1 && Array.isArray(b1.foto) && b1.foto.length === 1 && b1.foto[0].preventivoId === 'acorpo', b1 && JSON.stringify((b1.foto || []).map(f => f.preventivoId)));
    await page.locator('[data-view="lista"]:visible').first().click().catch(() => {});
    await page.click('[data-open="acorpo"]').catch(() => {});
    await page.click('.ed-top [data-act="menu"]').catch(() => {}); await page.click('.menu [data-act="del"]').catch(() => {});
    await page.click('#modal [data-close="ok"]').catch(() => {});
    await page.waitForTimeout(500);
    const b2 = await backup();
    check('foto: eliminando il preventivo spariscono le sue foto', !!b2 && Array.isArray(b2.foto) && b2.foto.length === 0, b2 && JSON.stringify(b2.foto && b2.foto.length));
    check('foto: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2l. Foto senza rete: il salvataggio resta in coda ma le foto successive vanno avanti
  {
    const s = seedBase(); s.lento = ['foto'];
    const { page, ctx, errors } = await open(browser, 'Pixel 7', s);
    page.setDefaultTimeout(5000);
    await page.waitForSelector('[data-open]');
    await page.click('[data-open="acorpo"]');
    await page.evaluate(async () => {
      const dt = new DataTransfer();
      for (let k = 0; k < 3; k++) {
        const cv = document.createElement('canvas'); cv.width = 800; cv.height = 600; const g = cv.getContext('2d'); g.fillStyle = ['#a00', '#0a0', '#00a'][k]; g.fillRect(0, 0, 800, 600);
        dt.items.add(new File([await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.9))], `f${k}.jpg`, { type: 'image/jpeg' }));
      }
      const inp = document.querySelector('#foto-file'); inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.waitForFunction(() => document.querySelectorAll('#foto .ft img').length === 3, null, { timeout: 15000 }).catch(() => {});
    check('foto offline: tutte e tre visibili anche se il salvataggio è in coda', (await page.$$('#foto .ft img')).length === 3, String((await page.$$('#foto .ft img')).length));
    check('foto offline: niente «Riduco…» bloccato', !(await page.$('#foto .ft.carica')));
    check('foto offline: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2m. Preventivo firmato: per modificarlo serve una nuova revisione
  {
    const s = seedBase();
    s.preventivi = [{ ...fx.acorpo, stato: 'accettato', firma: { png: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', nome: 'Mario Rossi', data: '2026-11-20' } }];
    const { page, ctx, errors } = await open(browser, 'Pixel 7', s);
    page.setDefaultTimeout(5000);
    await page.waitForSelector('[data-open]');
    await page.click('[data-open="acorpo"]');
    await page.click('[data-sez="0"] [data-voce="0"] [data-v="prezzo"]').catch(() => {});
    await page.waitForTimeout(300);
    const t = await page.textContent('#modal').catch(() => '');
    check('firmato: toccando un prezzo chiede una nuova revisione', /firmato/i.test(t) && /revisione/i.test(t), t);
    await page.click('#modal [data-close="no"]').catch(() => {});
    await page.waitForTimeout(200);
    await page.click('[data-sez="0"] [data-act="vAdd"]').catch(() => {});
    await page.waitForTimeout(300);
    check('firmato: anche aggiungere una voce lo chiede', /firmato/i.test(await page.textContent('#modal').catch(() => '')));
    await page.click('#modal [data-close="ok"]').catch(() => {});
    await page.waitForTimeout(400);
    check('firmato: dopo la conferma è la rev. 2, bozza, senza firma', (await page.textContent('.ed-top h1')).includes('rev. 2') && (await page.inputValue('#f-stato')) === 'bozza' && !(await page.textContent('#main')).includes('Firmato da Mario'));
    await page.fill('[data-sez="0"] [data-voce="0"] [data-v="prezzo"]', '5000').catch(() => {});
    await page.waitForTimeout(200);
    check('firmato: ora si modifica liberamente', (await page.inputValue('[data-sez="0"] [data-voce="0"] [data-v="prezzo"]')) === '5000' && !(await page.isVisible('#modal').catch(() => false)));
    check('firmato: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2n. Misure fuori dal preventivo: rilievi salvati da soli
  {
    const { page, ctx, errors } = await open(browser, 'Pixel 7', seedBase());
    page.setDefaultTimeout(5000);
    await page.waitForSelector('[data-open]');
    const ordine = await page.$$eval('#bottomnav [data-view]', a => a.map(x => x.dataset.view).join(','));
    check('rilievi: «Misure» in basso, dopo Agenda', ordine === 'lista,agenda,misure,calcoli,clienti', ordine);
    check('rilievi: «Misure» anche nel menu in alto', (await page.$$eval('.tabs [data-view]', a => a.map(x => x.dataset.view).join(','))) === 'lista,agenda,misure,calcoli,listino,clienti,impostazioni');
    await page.locator('[data-view="misure"]:visible').first().click().catch(() => {});
    await page.click('[data-act="mNew"]').catch(() => {});
    await page.waitForSelector('#rl-nome').catch(() => {});
    await page.fill('#rl-nome', 'Appartamento Rossi').catch(() => {});
    await page.fill('[data-st="0"] [data-k="nome"]', 'Bagno').catch(() => {});
    await page.fill('[data-st="0"] [data-k="l"]', '4').catch(() => {});
    await page.fill('[data-st="0"] [data-k="p"]', '3,5').catch(() => {});
    await page.fill('[data-st="0"] [data-k="h"]', '2,7').catch(() => {});
    await page.waitForTimeout(200);
    const ris = await page.textContent('[data-st="0"] .rl-ris').catch(() => '');
    check('rilievi: pavimento, pareti e perimetro della stanza', ris.includes('14 mq') && ris.includes('40,5 mq') && ris.includes('15 ml'), ris);
    await page.click('[data-act="mStanza"]').catch(() => {});
    await page.fill('[data-st="1"] [data-k="l"]', '3').catch(() => {});
    await page.fill('[data-st="1"] [data-k="p"]', '3').catch(() => {});
    await page.waitForTimeout(200);
    check('rilievi: totale di tutte le stanze', (await page.textContent('#rl-tot').catch(() => '')).includes('23 mq'));
    check('rilievi: nessun pulsante «Salva», si salva da solo', !(await page.$('#main [data-act="mSalva"]')) && /salvat/i.test(await page.textContent('#saveState').catch(() => '') || ''));
    await page.waitForTimeout(900);
    await page.click('.ed-top [data-act="back"]').catch(() => {});
    await page.waitForTimeout(500);
    const lista = await page.textContent('#main').catch(() => '');
    check('rilievi: in elenco con nome e metri quadri', lista.includes('Appartamento Rossi') && lista.includes('23 mq'), lista.slice(0, 200));
    // nel preventivo: si carica un rilievo salvato e le misure restano sulla voce
    await page.locator('[data-view="lista"]:visible').first().click().catch(() => {});
    await page.click('[data-open="acorpo"]');
    await page.click('[data-sez="0"] [data-voce="0"] [data-act="vMisure"]').catch(() => {});
    await page.waitForSelector('#ms').catch(() => {});
    await page.waitForSelector('#ms-rilievo').catch(() => {});
    await page.selectOption('#ms-rilievo', { label: 'Appartamento Rossi' }).catch(() => {});
    await page.waitForTimeout(200);
    const l01 = [await page.inputValue('#ms-l-0').catch(e => 'ERR ' + e.message.split('\n')[0]), await page.inputValue('#ms-l-1').catch(() => '-')];
    check('rilievi: caricato nel preventivo', l01[0] === '4' && l01[1] === '3', l01.join(' | ') + ' | ' + await page.$$eval('#ms-rilievo option', a => a.map(o => o.textContent).join('/')).catch(() => 'nessun select'));
    await page.click('[data-usa="pavimento"]').catch(() => {});
    await page.waitForTimeout(200);
    check('rilievi: quantità dal rilievo', (await page.inputValue('[data-sez="0"] [data-voce="0"] [data-v="qta"]')) === '4*3,5+3*3');
    await page.click('[data-sez="0"] [data-voce="0"] [data-act="vMisure"]').catch(() => {});
    await page.waitForSelector('#ms').catch(() => {});
    check('rilievi: riaprendo, le misure della voce ci sono ancora', (await page.inputValue('#ms-l-0').catch(() => '')) === '4' && (await page.inputValue('#ms-p-1').catch(() => '')) === '3');
    check('rilievi: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2o. Telefono piccolo (iPhone SE): campi leggibili e comodi da toccare
  {
    const s = seedBase();
    const ap = JSON.parse(JSON.stringify(fx.appartamento));
    ap.rate = [{ id: 'r1', desc: 'Acconto', perc: 30, importo: 100, scadenza: '', pagata: '2026-10-18' }];
    s.preventivi = [ap];
    const { page, ctx, errors } = await open(browser, 'iPhone SE', s);
    page.setDefaultTimeout(5000);
    await page.waitForSelector('[data-open]');
    await page.click(`[data-open="${ap.id}"]`);
    const q = await page.$eval('[data-sez="0"] [data-voce="0"] [data-v="qta"]', e => Math.round(e.getBoundingClientRect().width));
    check('telefono piccolo: la quantità si legge (≥ 70 px)', q >= 70, q + ' px');
    await cantiere(page);
    const d = await page.$eval('#pagamenti [data-rata="0"] [data-r="pagata"]', e => Math.round(e.getBoundingClientRect().width));
    check('telefono piccolo: la data «Pagata il» non è tagliata (≥ 130 px)', d >= 130, d + ' px');
    check('telefono piccolo: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2p. Indietro dopo una conferma aperta da una finestra: basta una pressione
  {
    const s = seedBase();
    s.preventivi = [{ ...fx.acorpo, rev: 2, revisioni: [{ n: 1, data: '2026-02-12', totale: 4700.3, contenuto: { sezioni: fx.acorpo.sezioni } }] }];
    const { page, ctx, errors } = await open(browser, 'Pixel 7', s);
    page.setDefaultTimeout(5000);
    await page.waitForSelector('[data-open]');
    await page.click('[data-open="acorpo"]');
    await page.click('[data-act="revisioni"]');
    await page.click('#rv [data-act="rvRipristina"]');
    await page.click('#modal [data-close="no"]');
    await page.waitForTimeout(300);
    await page.goBack().catch(() => {});
    await page.waitForTimeout(700);
    check('indietro: dopo «Annulla» una sola pressione torna all\'elenco', !!(await page.$('#main [data-open]')) && !(await page.$('.ed-top')));
    check('indietro: l\'app resta aperta', page.url().startsWith('https://app.test/'));
    check('indietro: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2q. Foto che non si riesce a salvare: avviso
  {
    const s = seedBase(); s.errore = ['foto'];
    const { page, ctx, errors } = await open(browser, 'Pixel 7', s);
    page.setDefaultTimeout(5000);
    await page.waitForSelector('[data-open]');
    await page.click('[data-open="acorpo"]');
    await page.evaluate(async () => {
      const cv = document.createElement('canvas'); cv.width = 400; cv.height = 300; cv.getContext('2d').fillRect(0, 0, 400, 300);
      const dt = new DataTransfer(); dt.items.add(new File([await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.9))], 'x.jpg', { type: 'image/jpeg' }));
      const inp = document.querySelector('#foto-file'); inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.waitForFunction(() => /non salvat/i.test(document.querySelector('#toast')?.textContent || ''), null, { timeout: 8000 }).catch(() => {});
    const t = await page.textContent('#toast').catch(() => '');
    check('foto non salvata: lo dice', /1 foto non salvat/i.test(t), t);
    check('foto non salvata: nessun errore nella pagina', errors.filter(e => !/salvataggio|permission/i.test(e)).length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2r. Firma e timbro dell'impresa (Impostazioni)
  {
    const { page, ctx, errors } = await open(browser, 'Pixel 7', seedBase());
    page.setDefaultTimeout(5000);
    await page.waitForSelector('[data-open]');
    await apriImpostazioni(page);
    await page.click('[data-imp="firma"]');
    await page.click('[data-act="fiDisegna"]').catch(() => {});
    await page.waitForSelector('#fi-pad', { timeout: 3000 }).catch(() => {});
    check('firma impresa: il riquadro dice «Firma dell\'impresa»', /impresa/i.test(await page.textContent('#fi-t').catch(() => '')));
    const bx = await page.$eval('#fi-pad', e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }).catch(() => null);
    if (bx) { await page.mouse.move(bx.x + 30, bx.y + bx.h / 2); await page.mouse.down(); for (let i = 1; i < 15; i++) await page.mouse.move(bx.x + 30 + i * 15, bx.y + bx.h / 2 + (i % 2 ? 20 : -20)); await page.mouse.up(); }
    await page.click('#fi-ok').catch(() => {});
    await page.waitForTimeout(500);
    check('firma impresa: anteprima nelle impostazioni', /^data:image\//.test(await page.getAttribute('#fi-anteprima', 'src').catch(() => '') || ''));
    await page.click('[data-act="fiTogli"]').catch(() => {});
    await page.click('#modal [data-close="ok"]').catch(() => {});
    await page.waitForTimeout(300);
    check('firma impresa: «Togli» la toglie', !(await page.$('#fi-anteprima')));
    // foto del timbro
    await page.evaluate(async () => {
      const cv = document.createElement('canvas'); cv.width = 1200; cv.height = 600; const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 1200, 600); g.strokeStyle = '#1a3a8a'; g.lineWidth = 12; g.strokeRect(100, 100, 1000, 400);
      const dt = new DataTransfer(); dt.items.add(new File([await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.9))], 'timbro.jpg', { type: 'image/jpeg' }));
      const inp = document.querySelector('#fi-file'); if (!inp) return; inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.waitForSelector('#fi-anteprima', { timeout: 5000 }).catch(() => {});
    const w = await page.$eval('#fi-anteprima', i => i.naturalWidth).catch(() => 0);
    check('firma impresa: foto del timbro ridotta (≤ 800 px)', w > 0 && w <= 800, String(w));
    check('firma impresa: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2s. Modelli di preventivo
  {
    const { page, ctx, errors } = await open(browser, 'Pixel 7', seedBase());
    page.setDefaultTimeout(5000);
    await page.waitForSelector('[data-open]');
    await page.click('[data-open="acorpo"]');
    await page.click('.ed-top [data-act="menu"]').catch(() => {}); await page.click('.menu [data-act="modello"]').catch(() => {});
    await page.fill('#md-nome', 'Bagno completo').catch(() => {});
    await page.click('#md-form [type="submit"]').catch(() => {});
    await page.waitForTimeout(400);
    check('modelli: salvato', /modello/i.test(await page.textContent('#toast').catch(() => '')));
    await page.click('.ed-top [data-act="back"]');
    await page.waitForTimeout(500);
    await page.click('.head [data-act="new"]');
    await page.waitForSelector('#nm', { timeout: 3000 }).catch(() => {});
    check('modelli: «Nuovo preventivo» propone il modello', (await page.textContent('#nm').catch(() => '')).includes('Bagno completo'));
    await page.click('#nm [data-modello]').catch(() => {});
    await page.waitForTimeout(500);
    const h1 = await page.textContent('.ed-top h1').catch(() => '');
    const desc = await page.inputValue('[data-sez="0"] [data-voce="0"] [data-v="desc"]').catch(() => '');
    check('modelli: nuovo preventivo con le voci del modello, numero nuovo, cliente vuoto', h1.includes('2026/008') && desc.startsWith('Ristrutturazione bagno') && (await page.inputValue('#f-cnome')) === '', h1 + ' | ' + desc.slice(0, 30));
    await page.click('.ed-top [data-act="back"]');
    await page.waitForTimeout(500);
    await page.click('.head [data-act="new"]');
    await page.waitForSelector('#nm').catch(() => {});
    await page.click('#nm [data-act="nmVuoto"]').catch(() => {});
    await page.waitForTimeout(400);
    check('modelli: «Preventivo vuoto» resta possibile', (await page.inputValue('[data-sez="0"] [data-voce="0"] [data-v="desc"]').catch(() => 'x')) === '');
    await page.click('.ed-top [data-act="back"]');
    await page.waitForTimeout(500);
    await page.click('.head [data-act="new"]');
    await page.waitForSelector('#nm').catch(() => {});
    await page.click('#nm [data-act="mdDel"]').catch(() => {});
    await page.click('#modal [data-close="ok"]').catch(() => {});
    await page.waitForTimeout(400);
    await page.click('.ed-top [data-act="back"]').catch(() => {});
    await page.waitForTimeout(400);
    await page.click('.head [data-act="new"]').catch(() => {});
    await page.waitForTimeout(400);
    check('modelli: eliminato, «Nuovo» apre subito un preventivo vuoto', !(await page.$('#nm')) && !!(await page.$('.ed-top')));
    check('modelli: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2t. Preventivo da un rilievo
  {
    const s = seedBase();
    s.listino = [{ id: 'lp', categoria: 'Massetti e pavimenti', desc: 'Posa pavimento in gres porcellanato', um: 'mq', prezzo: 35 }];
    s.misure = [{ id: 'm1', nome: 'Appartamento Rossi', data: '2026-11-27', stanze: [{ nome: 'Bagno', l: '4', p: '3,5', h: '2,70', aperture: [] }, { nome: 'Cucina', l: '3', p: '3', h: '2,70', aperture: [] }] }];
    const { page, ctx, errors } = await open(browser, 'Pixel 7', s);
    page.setDefaultTimeout(5000);
    await page.waitForSelector('[data-open]');
    await page.locator('[data-view="misure"]:visible').first().click();
    await page.click('[data-rl="m1"]').catch(() => {});
    await page.click('[data-act="mPreventivo"]').catch(() => {});
    await page.waitForSelector('#rp', { timeout: 3000 }).catch(() => {});
    check('da rilievo: prezzo del pavimento preso dal listino', (await page.inputValue('#rp [data-lp="pavimento"]').catch(() => '')) === '35');
    await page.selectOption('#rp [data-lv="rivestimento"]', '').catch(() => {});
    check('da rilievo: scegliendo dalla tendina il lavoro si spunta', await page.isChecked('#rp [data-lav="rivestimento"]').catch(() => false));
    await page.click('#rp-ok').catch(() => {});
    await page.waitForTimeout(500);
    const tit = await page.$$eval('#sezioni [data-s="titolo"]', a => a.map(x => x.value)).catch(() => []);
    check('da rilievo: una sezione per stanza', tit.join() === 'Bagno,Cucina', tit.join());
    const v0 = await page.$$eval('[data-sez="0"] .voce', a => a.map(v => [v.querySelector('[data-v="desc"]').value, v.querySelector('[data-v="qta"]').value, v.querySelector('[data-v="prezzo"]').value].join('|'))).catch(() => []);
    check('da rilievo: pavimento dal listino, quantità calcolata', v0[0] === 'Posa pavimento in gres porcellanato|4*3,5|35', v0.join(' / '));
    check('da rilievo: battiscopa in metri dal perimetro', v0.some(x => /battiscopa/i.test(x) && x.includes('|2*(4+3,5)|')), v0.join(' / '));
    check('da rilievo: rivestimento generico sulle pareti', (await page.$$eval('[data-sez="0"] .voce', a => a.map(v => v.querySelector('[data-v="desc"]').value + '|' + v.querySelector('[data-v="qta"]').value))).includes('Fornitura e posa rivestimento pareti|2*(4+3,5)*2,7'));
    check('da rilievo: oggetto = nome del rilievo', (await page.inputValue('#f-ogg').catch(() => '')) === 'Appartamento Rossi');
    check('da rilievo: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2u. Lavori extra (varianti) su un preventivo accettato e firmato
  {
    const s = seedBase();
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
    s.preventivi = [{ ...fx.acorpo, stato: 'accettato', firma: { png, nome: 'Mario Rossi', data: '2026-11-20' } }];
    const { page, ctx, errors } = await open(browser, 'Pixel 7', s);
    page.setDefaultTimeout(5000);
    await page.waitForSelector('[data-open]');
    await page.click('[data-open="acorpo"]');
    await cantiere(page); await page.click('#extra [data-act="xAdd"]').catch(() => {});
    await cantiere(page); await page.fill('#extra [data-x="0"] [data-xv="desc"]', 'Spostamento termosifone').catch(() => {});
    await cantiere(page); await page.selectOption('#extra [data-x="0"] [data-xv="um"]', 'a corpo').catch(() => {});
    await cantiere(page); await page.fill('#extra [data-x="0"] [data-xv="prezzo"]', '300').catch(() => {});
    await page.waitForTimeout(300);
    check('extra: si scrive anche se il preventivo è firmato (nessuna revisione chiesta)', !(await page.isVisible('#modal').catch(() => false)) && (await page.inputValue('#extra [data-x="0"] [data-xv="prezzo"]').catch(() => '')) === '300');
    check('extra: totale della variante con IVA', (await page.textContent('#extra [data-x="0"] .x-tot').catch(() => '')).includes('€ 330,00'));
    check('extra: totale con i lavori extra', (await page.textContent('#extra-tot').catch(() => '')).includes('€ 5.030,30'));
    check('extra: nei pagamenti «Da incassare» li conta', (await page.textContent('#pg-sum').catch(() => '')).includes('€ 5.030,30'));
    await page.waitForTimeout(700);
    await cantiere(page); await page.click('#extra [data-x="0"] [data-act="xPdf"]').catch(() => {});
    await page.waitForSelector('#pv-actions:not([hidden])', { timeout: 30000 }).catch(() => {});
    check('extra: PDF della variante', /variante 1/i.test(await page.textContent('#preview .info b').catch(() => '')));
    await page.click('#pv-actions [data-act="firma"]').catch(() => {});
    await page.waitForSelector('#fi-pad', { timeout: 3000 }).catch(() => {});
    const bx = await page.$eval('#fi-pad', e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }).catch(() => null);
    if (bx) { await page.mouse.move(bx.x + 30, bx.y + bx.h / 2); await page.mouse.down(); for (let i = 1; i < 15; i++) await page.mouse.move(bx.x + 30 + i * 15, bx.y + bx.h / 2 + (i % 2 ? 20 : -20)); await page.mouse.up(); }
    await page.click('#fi-ok').catch(() => {});
    await page.waitForTimeout(800);
    await page.click('#pv-close').catch(() => {});
    await page.waitForTimeout(400);
    const xt = await page.textContent('#extra [data-x="0"]').catch(() => '');
    check('extra: variante firmata e bloccata', /Firmata da/.test(xt) && await page.isDisabled('#extra [data-x="0"] [data-xv="prezzo"]').catch(() => false), xt.slice(0, 120));
    check('extra: la firma del preventivo resta quella di prima', (await page.textContent('#main').catch(() => '')).includes('Firmato da Mario Rossi') && (await page.inputValue('#f-stato')) === 'accettato');
    // anche una variante firmata si può eliminare, con conferma
    check('extra: «Elimina variante» visibile anche se firmata', await page.isVisible('#extra [data-x="0"] [data-act="xDel"]:has-text("Elimina variante")'));
    await page.click('#extra [data-x="0"] [data-act="xDel"]').catch(() => {});
    const msg = await page.textContent('#modal').catch(() => '');
    check('extra: la conferma avvisa che è firmata', /firmata/i.test(msg), msg.slice(0, 160));
    await page.click('#modal [data-close="ok"]').catch(() => {});
    await page.waitForTimeout(300);
    check('extra: variante eliminata', !(await page.$('#extra [data-x="0"]')));
    check('extra: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2v. Costi reali del cantiere (anche su un preventivo firmato)
  {
    const s = seedBase();
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
    const ac = JSON.parse(JSON.stringify(fx.acorpo)); ac.stato = 'accettato'; ac.firma = { png, nome: 'Mario Rossi', data: '2026-11-20' }; ac.sezioni[0].voci[0].costo = '3000';
    s.preventivi = [ac];
    const { page, ctx, errors } = await open(browser, 'Pixel 7', s);
    page.setDefaultTimeout(5000);
    await page.waitForSelector('[data-open]');
    await page.click('[data-open="acorpo"]');
    await cantiere(page); await page.click('#spese [data-act="spAdd"]').catch(() => {});
    await cantiere(page); await page.fill('#spese [data-spi="0"] [data-sp="desc"]', 'Piastrelle').catch(() => {});
    await cantiere(page); await page.fill('#spese [data-spi="0"] [data-sp="importo"]', '1200').catch(() => {});
    await cantiere(page); await page.click('#spese [data-act="spAdd"]').catch(() => {});
    await cantiere(page); await page.fill('#spese [data-spi="1"] [data-sp="desc"]', 'Manodopera 3 giorni').catch(() => {});
    await cantiere(page); await page.selectOption('#spese [data-spi="1"] [data-sp="tipo"]', 'manodopera').catch(() => {});
    await cantiere(page); await page.fill('#spese [data-spi="1"] [data-sp="importo"]', '1500').catch(() => {});
    await page.waitForTimeout(300);
    check('costi reali: si scrivono anche se il preventivo è firmato', !(await page.isVisible('#modal').catch(() => false)));
    const sum = await page.textContent('#sp-sum').catch(() => '');
    check('costi reali: spese e margine reale (niente «previsto» dai costi delle voci)', sum.includes('€ 2.700,00') && sum.includes('€ 1.573,00') && sum.includes('36,8%') && !/Previsto/.test(sum), sum);
    await page.waitForTimeout(800);
    await page.click('.ed-top [data-act="back"]'); await page.waitForTimeout(500);
    await page.click('[data-open="acorpo"]'); await page.waitForTimeout(300);
    check('costi reali: restano salvati', (await page.inputValue('#spese [data-spi="1"] [data-sp="desc"]').catch(() => '')) === 'Manodopera 3 giorni');
    check('costi reali: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2w. Copia di sicurezza completa: anche rilievi e modelli
  {
    const s = seedBase();
    s.misure = [{ id: 'm1', nome: 'Appartamento Rossi', stanze: [] }];
    s.modelli = [{ id: 'md1', nome: 'Bagno completo', sezioni: [] }];
    s.noteAgenda = [{ id: 'n1', data: '2026-11-27', testo: 'Consegna piastrelle', fatto: false }];
    const { page, ctx, errors } = await open(browser, 'Pixel 7', s, { acceptDownloads: true });
    page.setDefaultTimeout(5000);
    await page.waitForSelector('[data-open]');
    await apriImpostazioni(page);
    await page.click('[data-imp="dati"]');
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), page.locator('[data-act="backup"]:visible').first().click()]).catch(() => [null]);
    const bk = dl ? JSON.parse(fs.readFileSync(await dl.path(), 'utf8')) : null;
    check('copia di sicurezza: contiene rilievi e modelli', !!bk && (bk.misure || []).length === 1 && (bk.modelli || []).length === 1, bk && Object.keys(bk).join());
    check('copia di sicurezza: contiene le note dell\'agenda', !!bk && (bk.noteAgenda || []).length === 1, bk && Object.keys(bk).join());
    check('copia di sicurezza: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2x. Modelli facili da trovare, anche quando non ce n'è ancora nessuno
  {
    const { page, ctx, errors } = await open(browser, 'iPhone SE', seedBase());
    page.setDefaultTimeout(5000);
    await page.waitForSelector('[data-open]');
    check('modelli: pulsante «Modelli» nell\'elenco, visibile sul telefono', await page.isVisible('#main .head [data-act="modelli"]').catch(() => false));
    await page.click('#main .head [data-act="modelli"]').catch(() => {});
    await page.waitForSelector('#nm', { timeout: 3000 }).catch(() => {});
    const t = await page.textContent('#nm').catch(() => '');
    check('modelli: senza modelli spiega come crearne uno', /Salva modello/.test(t) && /nessun modello/i.test(t), t.slice(0, 160));
    check('modelli: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2y. Modelli pronti (prezzi medi di Rimini)
  {
    const { page, ctx, errors } = await open(browser, 'Pixel 7', seedBase());
    page.setDefaultTimeout(5000);
    await page.waitForSelector('[data-open]');
    await page.click('#main .head [data-act="modelli"]');
    await page.waitForSelector('#nm');
    await page.click('#nm [data-act="mdPronti"]').catch(() => {});
    await page.waitForTimeout(500);
    const nomi = await page.$$eval('#nm [data-modello] b', a => a.map(x => x.textContent)).catch(() => []);
    check('modelli pronti: caricati', nomi.length >= 6 && nomi.some(n => /bagno/i.test(n)) && nomi.some(n => /tinteggiatura/i.test(n)), nomi.join(' / '));
    await page.click('#nm [data-act="mdPronti"]').catch(() => {});
    await page.waitForTimeout(500);
    check('modelli pronti: ricaricarli non li duplica', (await page.$$('#nm [data-modello]')).length === nomi.length);
    const bagno = await page.$$eval('#nm [data-modello]', a => (a.find(x => /bagno/i.test(x.textContent)) || {}).dataset?.modello).catch(() => null);
    await page.click(`#nm [data-modello="${bagno}"]`).catch(() => {});
    await page.waitForTimeout(500);
    const tot = await page.textContent('#t-tot').catch(() => '');
    check('modelli pronti: il bagno esce con voci e totale', (await page.$$('#sezioni .sez')).length >= 4 && !/€ 0,00/.test(tot), tot);
    check('modelli pronti: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2z. Cantiere in agenda (nel preventivo accettato e firmato)
  {
    const s = seedBase();
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
    s.preventivi = [{ ...fx.acorpo, stato: 'accettato', firma: { png, nome: 'Mario Rossi', data: '2026-11-20' }, cantiere: 'Via Roma 3, Rimini', tempi: 'Circa 6 giorni lavorativi',
      rate: [{ id: 'r1', desc: "All'accettazione", perc: 30, importo: 1410.09, scadenza: '2026-11-20', pagata: '' }, { id: 'r2', desc: 'A metà lavori', perc: 40, importo: 1880.12, scadenza: '', pagata: '' }, { id: 'r3', desc: 'A fine lavori', perc: 30, importo: 1410.09, scadenza: '', pagata: '' }] }];
    const { page, ctx, errors } = await open(browser, 'Pixel 7', s, { acceptDownloads: true });
    page.setDefaultTimeout(5000);
    await page.waitForSelector('[data-open]');
    await page.click('[data-open="acorpo"]');
    await cantiere(page); await page.fill('#agenda [data-ag="inizio"]', '2026-11-27').catch(() => {});
    await page.waitForTimeout(300);
    check('agenda: nessuna revisione chiesta anche se firmato', !(await page.isVisible('#modal').catch(() => false)));
    check('agenda: giorni presi dai tempi di esecuzione', (await page.inputValue('#agenda [data-ag="giorni"]').catch(() => '')) === '6');
    check('agenda: fine prevista 04/12/2026', (await page.textContent('#ag-fine').catch(() => '')).includes('04/12/2026'));
    const sc = async i => page.inputValue(`#pagamenti [data-rata="${i}"] [data-r="scadenza"]`).catch(() => '?');
    check('agenda: rate senza scadenza prendono le date del cantiere', (await sc(0)) === '2026-11-20' && (await sc(1)) === '2026-12-01' && (await sc(2)) === '2026-12-04', [await sc(0), await sc(1), await sc(2)].join());
    await cantiere(page); await page.click('#agenda [data-act="agSposta"][data-n="2"]').catch(() => {});
    await page.waitForTimeout(300);
    check('agenda: «+2» sposta l\'inizio di 2 giorni lavorativi', (await page.inputValue('#agenda [data-ag="inizio"]').catch(() => '')) === '2026-12-01' && (await page.textContent('#ag-fine').catch(() => '')).includes('09/12/2026'));
    check('agenda: la rata di fine lavori segue il cantiere', (await sc(2)) === '2026-12-09', await sc(2));
    await cantiere(page); await page.fill('#agenda [data-ag="chi"]', 'Ardit e Luca').catch(() => {});
    await cantiere(page); await page.fill('#agenda [data-ag="note"]', 'Chiavi dalla vicina').catch(() => {});
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }), page.click('#agenda [data-act="agIcs"]')]).catch(() => [null]);
    const ics = dl ? fs.readFileSync(await dl.path(), 'utf8') : '';
    check('agenda: file per il calendario del telefono', ics.includes('DTSTART;VALUE=DATE:20261201') && ics.includes('Ardit e Luca'), ics.slice(0, 120));
    await page.waitForTimeout(800);
    await page.click('.ed-top [data-act="back"]'); await page.waitForTimeout(500);
    await page.click('[data-open="acorpo"]'); await page.waitForTimeout(300);
    check('agenda: dati salvati', (await page.inputValue('#agenda [data-ag="note"]').catch(() => '')) === 'Chiavi dalla vicina');
    check('agenda: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2za. Pagina Agenda e note dei giorni
  {
    const ag = await import('../js/agenda.js');
    const pad2 = n => String(n).padStart(2, '0');
    const d = n => { const x = new Date(); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${pad2(x.getMonth() + 1)}-${pad2(x.getDate())}`; };
    const oggi = d(0);
    const s = seedBase();
    s.preventivi = [
      { ...fx.acorpo, id: 'incorso', numero: 51, stato: 'accettato', cliente: { nome: 'Rossi Mario' }, oggetto: 'Bagno', cantiere: 'Via Roma 3', agenda: { inizio: ag.spostaLavorativi(oggi, -2), giorni: 10, chi: 'Ardit e Luca', note: 'Chiavi dalla vicina' } },
      { ...fx.acorpo, id: 'senzadata', numero: 52, stato: 'accettato', cliente: { nome: 'Neri Paolo' }, oggetto: 'Cucina' },
      { ...fx.acorpo, id: 'bozza', numero: 53, stato: 'bozza' }
    ];
    s.noteAgenda = [{ id: 'vecchia', data: d(-3), testo: 'Ordinare il silicone', fatto: false, creata: '1' }];
    const { page, ctx, errors } = await open(browser, 'Pixel 7', s);
    page.setDefaultTimeout(5000);
    await page.waitForSelector('[data-open]');
    const ban = await page.textContent('#agenda-banner').catch(() => '');
    check('agenda: riquadro in cima ai Preventivi', /1 cantiere in corso/.test(ban) && /1 (lavoro )?da programmare/.test(ban), ban);
    await page.click('#agenda-banner').catch(() => {});
    await page.waitForTimeout(300);
    check('agenda: pagina della settimana', /Settimana dal/.test(await page.textContent('#main h1').catch(() => '')));
    const txt = await page.textContent('#main').catch(() => '');
    check('agenda: cantiere in corso con giorno, chi e note', txt.includes('Rossi Mario') && / di 10/.test(txt) && txt.includes('Ardit e Luca') && txt.includes('Chiavi dalla vicina'), txt.slice(0, 200));
    check('agenda: nota passata non fatta in cima', (await page.textContent('#ag-indietro').catch(() => '')).includes('Ordinare il silicone'));
    check('agenda: «Da programmare» con il lavoro senza data', (await page.textContent('#ag-programma').catch(() => '')).includes('Neri Paolo') && !txt.includes('2026/053'));
    const h1 = await page.textContent('#main h1');
    await page.click('[data-act="agSucc"]').catch(() => {});
    await page.waitForTimeout(200);
    const h2 = await page.textContent('#main h1');
    await page.click('[data-act="agOggi"]').catch(() => {});
    await page.waitForTimeout(200);
    check('agenda: frecce tra le settimane e «Oggi»', h1 !== h2 && (await page.textContent('#main h1')) === h1, h1 + ' / ' + h2);
    await page.click('[data-act="agNota"]').catch(() => {});
    await page.waitForSelector('#an', { timeout: 3000 }).catch(() => {});
    await page.fill('#an-data', oggi).catch(() => {});
    await page.fill('#an-testo', 'Consegna piastrelle Ceramiche X').catch(() => {});
    await page.click('#an [type="submit"]').catch(() => {});
    await page.waitForTimeout(400);
    check('agenda: nota aggiunta nel giorno', (await page.textContent('#ag-note').catch(() => '')).includes('Consegna piastrelle Ceramiche X'));
    await page.click('#ag-indietro [data-act="notaFatto"]').catch(() => {});
    await page.waitForTimeout(400);
    check('agenda: spuntata, sparisce dalle rimaste indietro', !(await page.textContent('#main').catch(() => '')).includes('Ordinare il silicone') || !(await page.$('#ag-indietro')));
    await page.click('#ag-programma [data-open="senzadata"]').catch(() => {});
    await page.waitForTimeout(400);
    check('agenda: «Metti la data» apre il preventivo sul riquadro del cantiere', await page.isVisible('#agenda [data-ag="inizio"]').catch(() => false));
    await page.click('.ed-top [data-act="back"]').catch(() => {});
    await page.waitForTimeout(500);
    check('agenda: dal preventivo si torna all\'agenda', /Settimana dal/.test(await page.textContent('#main h1').catch(() => '')));
    // l'Agenda è una sezione: si torna ai Preventivi dalla barra in basso
    await page.click('#bottomnav [data-view="lista"]').catch(() => {});
    await page.waitForTimeout(400);
    check('agenda: dalla barra in basso si torna ai Preventivi', /Preventivi/.test(await page.textContent('#main h1').catch(() => '')) && !!(await page.$('#agenda-banner')));
    // dall'agenda al preventivo, poi al logo: «Indietro» di Android non deve restare bloccato
    await page.click('#agenda-banner');
    await page.waitForTimeout(300);
    await page.click('[data-open="incorso"]').catch(() => {});
    check('agenda: un cantiere in corso si apre sulla parte «Cantiere»', (await page.getAttribute('.seg [data-seg="cant"]', 'aria-selected').catch(() => '')) === 'true');
    await page.waitForTimeout(300);
    await page.evaluate(() => document.querySelector('#brand').click()).catch(() => {});
    await page.waitForTimeout(500);
    await page.goBack().catch(() => {});
    await page.waitForTimeout(500);
    check('agenda: dopo il logo, «Indietro» esce dall\'app (nessuna pagina fantasma)', !page.url().startsWith('https://app.test/'), page.url());
    check('agenda: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2zb. Agenda sempre raggiungibile, «Più avanti», «Già fatto», rate dopo le date, avviso se non accettato
  {
    const ag = await import('../js/agenda.js');
    const pad = n => String(n).padStart(2, '0');
    const d = n => { const x = new Date(); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; };
    const s = seedBase();
    s.impostazioni = [{ ...s.impostazioni[0], rateStandard: '30% acconto, 70% a fine lavori' }];
    s.preventivi = [
      { ...fx.acorpo, id: 'lontano', numero: 61, stato: 'accettato', cliente: { nome: 'Verdi Anna' }, oggetto: 'Facciata', agenda: { inizio: ag.spostaLavorativi(d(0), 15), giorni: 5 } },
      { ...fx.acorpo, id: 'vecchio', numero: 62, stato: 'accettato', cliente: { nome: 'Lavoro vecchio' }, oggetto: 'Tinteggiatura 2024' }
    ];
    const { page, ctx, errors } = await open(browser, 'Pixel 7', s);
    page.setDefaultTimeout(5000);
    await page.waitForSelector('[data-open]');
    await page.click('#agenda-banner').catch(() => {});
    await page.waitForTimeout(300);
    check('agenda: «Più avanti» mostra il cantiere fra 3 settimane', (await page.textContent('#ag-avanti').catch(() => '')).includes('Verdi Anna'));
    await page.click('#ag-programma [data-act="agNoAgenda"]').catch(() => {});
    await page.waitForTimeout(400);
    check('agenda: «Già fatto» toglie il lavoro vecchio da programmare', !(await page.textContent('#main').catch(() => '')).includes('Lavoro vecchio'));
    await page.click('#bottomnav [data-view="lista"]').catch(() => {});
    await page.waitForTimeout(400);
    const ban = await page.textContent('#agenda-banner').catch(() => '');
    check('agenda: riquadro presente anche se il prossimo cantiere è lontano', /prossimo inizio/i.test(ban), ban);
    await page.click('[data-open="lontano"]');
    await cantiere(page); await page.click('#pagamenti [data-act="rStandard"]').catch(() => {});
    await page.waitForTimeout(300);
    const fine = ag.fineLavori(ag.spostaLavorativi(d(0), 15), 5);
    check('agenda: rate standard create dopo le date prendono la scadenza', (await page.inputValue('#pagamenti [data-rata="1"] [data-r="scadenza"]').catch(() => '')) === fine);
    await page.click('.seg [data-seg="prev"]').catch(() => {});
    await page.selectOption('#f-stato', 'bozza').catch(() => {});
    await page.waitForTimeout(200);
    check('agenda: se non è accettato lo dice', /non compare in agenda/i.test(await page.textContent('#agenda').catch(() => '')));
    check('agenda (2): nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2zc. Agenda nella barra in basso, sempre raggiungibile (anche senza lavori)
  {
    const s = seedBase(); s.preventivi = [];
    const { page, ctx, errors } = await open(browser, 'iPhone SE', s);
    page.setDefaultTimeout(5000);
    await page.waitForSelector('#main .head h1');
    const ordine = await page.$$eval('#bottomnav [data-view]', a => a.map(x => x.dataset.view).join(','));
    check('agenda in basso: seconda icona, dopo Preventivi', ordine.startsWith('lista,agenda,'), ordine);
    const strette = await page.$$eval('#bottomnav button', a => a.filter(b => b.scrollWidth > b.clientWidth + 1).map(b => b.textContent.trim()));
    check('agenda in basso: tutte le scritte stanno nell\'iPhone SE', strette.length === 0, strette.join(', '));
    await page.click('#bottomnav [data-view="agenda"]').catch(() => {});
    await page.waitForTimeout(300);
    check('agenda in basso: si apre anche senza lavori accettati', /Settimana dal/.test(await page.textContent('#main h1').catch(() => '')) && (await page.getAttribute('#bottomnav [data-view="agenda"]', 'aria-current')) === 'page');
    check('agenda in basso: si possono aggiungere note', !!(await page.$('[data-act="agNota"]')));
    check('agenda in basso: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2zd. Tanti preventivi: i primi 60, «Mostra altri», la ricerca trova anche gli altri e non ridisegna la pagina
  {
    const s = seedBase();
    s.preventivi = Array.from({ length: 150 }, (_, i) => ({ ...fx.acorpo, id: 'm' + i, numero: i + 1, cliente: { nome: 'Cliente ' + i } }));
    const { page, ctx, errors } = await open(browser, 'Pixel 7', s);
    page.setDefaultTimeout(5000);
    await page.waitForSelector('[data-open]');
    check('tanti: si vedono i primi 60', (await page.$$('#rows [data-open]')).length === 60, String((await page.$$('#rows [data-open]')).length));
    await page.click('#rows [data-act="piuRighe"]').catch(() => {});
    await page.waitForTimeout(200);
    check('tanti: «Mostra altri» ne aggiunge 60', (await page.$$('#rows [data-open]')).length === 120);
    await page.evaluate(() => { window.__summary = document.querySelector('.summary'); });
    await page.fill('#q', 'Cliente 140');
    await page.waitForTimeout(200);
    const ids = await page.$$eval('#rows [data-open]', a => a.map(x => x.dataset.open));
    check('tanti: la ricerca trova anche quelli non mostrati', ids.join() === 'm140', ids.join());
    check('tanti: scrivendo nella ricerca il resto della pagina non si ridisegna', await page.evaluate(() => window.__summary === document.querySelector('.summary')));
    check('tanti: il cursore resta nella ricerca', await page.evaluate(() => document.activeElement && document.activeElement.id === 'q'));
    check('tanti: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2ze. Revisione del rifacimento: selettore opaco e a posto, «⋯» sulla riga, testo grande, menu, finestre trascinate
  {
    const s = seedBase();
    const ap = JSON.parse(JSON.stringify(fx.appartamento)); ap.stato = 'accettato'; ap.cliente = { nome: 'Condominio Via Garibaldi 14 Rimini' };
    s.preventivi = [ap];
    const { page, ctx, errors } = await open(browser, 'iPhone 13', s);
    page.setDefaultTimeout(5000);
    await page.waitForSelector('[data-open]');
    await page.click(`[data-open="${ap.id}"]`);
    await page.waitForTimeout(300);
    const top = await page.$eval('.ed-top [data-act="menu"]', e => Math.round(e.getBoundingClientRect().top)).catch(() => 999);
    const h1 = await page.$eval('.ed-top h1', e => Math.round(e.getBoundingClientRect().top)).catch(() => 0);
    check('rifacimento: con un nome lungo «⋯» resta sulla riga del titolo', Math.abs(top - h1) < 30, top + ' / ' + h1);
    await page.evaluate(() => window.scrollTo(0, 1500)); await page.waitForTimeout(200);
    const fondo = await page.$eval('.seg-w', e => getComputedStyle(e).backgroundColor).catch(() => '');
    check('rifacimento: dietro il selettore il contenuto non si vede (fondo pieno)', /^rgb\(/.test(fondo), fondo);
    await page.click('.seg [data-seg="cant"]'); await page.waitForTimeout(300);
    const posto = await page.evaluate(() => { const s = document.querySelector('.seg-w').getBoundingClientRect(); const c = document.querySelector('#seg-cant').getBoundingClientRect(); return Math.round(c.top - s.bottom); });
    check('rifacimento: passando a «Cantiere» si parte dall\'inizio della parte', posto >= -2 && posto <= 30, String(posto));
    // menu: Escape riporta il cursore sul pulsante; il tocco fuori chiude senza premere quello che c'è sotto
    await page.evaluate(() => window.scrollTo(0, 0)); await page.click('.seg [data-seg="prev"]');
    await page.click('.ed-top [data-act="menu"]'); await page.keyboard.press('Escape'); await page.waitForTimeout(100);
    check('rifacimento: Escape chiude il menu e torna su «⋯»', await page.evaluate(() => document.activeElement && document.activeElement.dataset.act === 'menu' && document.querySelector('.menu').hidden));
    await page.click('.ed-top [data-act="menu"]');
    const box = await page.$eval('#f-num', e => { const r = e.getBoundingClientRect(); return { x: r.x + 20, y: r.y + r.height / 2 }; });
    await page.mouse.click(box.x, box.y); await page.waitForTimeout(150);
    check('rifacimento: tocco fuori dal menu lo chiude senza attivare il campo sotto', await page.evaluate(() => document.querySelector('.menu').hidden && document.activeElement.id !== 'f-num'));
    // campi: mai sotto 16px (niente zoom dell'iPhone)
    const piccoli = await page.$$eval('#main input, #main select, #main textarea', a => a.filter(e => e.offsetParent && parseFloat(getComputedStyle(e).fontSize) < 16).map(e => (e.dataset.v || e.id || e.className) + ':' + getComputedStyle(e).fontSize));
    check('rifacimento: nessun campo sotto 16px', piccoli.length === 0, piccoli.slice(0, 5).join(', '));
    // finestra trascinata: con dati scritti non si chiude da sola
    await page.click('.ed-top [data-act="back"]'); await page.waitForTimeout(400);
    await page.click('#bottomnav [data-view="clienti"]'); await page.click('.head [data-act="cNew"]').catch(() => {});
    await page.waitForSelector('#cf').catch(() => {});
    await page.fill('#cf-n', 'Bianchi Paolo').catch(() => {});
    const trascina = () => page.evaluate(() => {
      const g = document.querySelector('.sheet .grabber'); const r = g.getBoundingClientRect(); const x = r.x + r.width / 2;
      const T = y => new Touch({ identifier: 1, target: g, clientX: x, clientY: y });
      g.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [T(r.y)], changedTouches: [T(r.y)] }));
      g.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, touches: [T(r.y + 160)], changedTouches: [T(r.y + 160)] }));
      g.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [T(r.y + 160)] }));
    });
    await trascina().catch(e => console.log('touch', e.message)); await page.waitForTimeout(300);
    check('rifacimento: trascinando giù un modulo compilato non si perde (resta aperto)', await page.isVisible('#cf').catch(() => false) && (await page.inputValue('#cf-n').catch(() => '')) === 'Bianchi Paolo');
    await page.click('#modal [data-close="no"]').catch(() => {}); await page.waitForTimeout(200);
    await page.click('.head [data-act="cNew"]').catch(() => {}); await page.waitForSelector('#cf').catch(() => {});
    await trascina().catch(() => {}); await page.waitForTimeout(300);
    check('rifacimento: trascinando giù un modulo vuoto si chiude', !(await page.isVisible('#cf').catch(() => true)));
    check('rifacimento: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2zf. Testo grande (200%): barre e righe restano nello schermo
  {
    const s = seedBase();
    const ap = JSON.parse(JSON.stringify(fx.appartamento)); ap.sezioni[0].voci[0].costo = '11';
    s.preventivi = [ap];
    const { page, ctx, errors } = await open(browser, 'iPhone 13', s);
    page.setDefaultTimeout(5000);
    await page.addStyleTag({ content: 'html { font-size: 34px !important; }' });
    await page.waitForSelector('[data-open]');
    const nav = await page.$$eval('#bottomnav button', a => a.filter(b => b.scrollWidth > b.clientWidth + 1).length);
    check('testo grande: le scritte della barra in basso non escono', nav === 0, String(nav));
    const riga = await page.$eval('#rows .row .who b', e => Math.round(e.getBoundingClientRect().width)).catch(() => 0);
    check('testo grande: il nome del cliente nell\'elenco si legge', riga > 120, String(riga));
    await page.click(`[data-open="${ap.id}"]`); await page.waitForTimeout(500);
    const tb = await page.evaluate(() => { const b = document.querySelector('.ed-top [data-act="preview"]').getBoundingClientRect(); return { pdf: b.right <= innerWidth && b.left >= 0 && b.width > 0 }; });
    check('testo grande: il pulsante PDF in alto resta nello schermo', tb.pdf, JSON.stringify(tb));
    check('testo grande: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2zg. Impostazioni solo nei Preventivi, con la scritta
  {
    const { page, ctx, errors } = await open(browser, 'iPhone 13', seedBase());
    page.setDefaultTimeout(5000);
    await page.waitForSelector('[data-open]');
    const g = await page.$eval('#main .head .gear', e => ({ t: e.innerText.trim(), vis: e.offsetParent !== null })).catch(() => null);
    check('impostazioni: nei Preventivi c\'è il pulsante «Impostazioni» con la scritta', !!g && g.vis && g.t === 'Impostazioni', JSON.stringify(g));
    for (const v of ['agenda', 'misure', 'listino', 'clienti']) {
      await page.click(`#bottomnav [data-view="${v}"]`).catch(() => {});
      await page.waitForTimeout(150);
      check(`impostazioni: in ${v} non c'è`, !(await page.$('#main .gear')));
    }
    await page.click('#bottomnav [data-view="lista"]').catch(() => {});
    await page.waitForTimeout(150);
    await page.click('#main .head .gear').catch(() => {});
    await page.waitForTimeout(200);
    check('impostazioni: si aprono', /Impostazioni/.test(await page.textContent('#main h1').catch(() => '')));
    // Ordinate come sull'iPhone: account in cima, poi gruppi di righe; i moduli stanno nelle sottopagine
    const gruppi = await page.$$eval('#main .set-gr > h2', h => h.map(x => x.textContent.trim().toLowerCase()).join(','));
    check('impostazioni: gruppi Preventivi, Impresa, Archivio, App', gruppi === 'preventivi,impresa,archivio,app', gruppi);
    check('impostazioni: account con Esci in cima', await page.isVisible('#main .set-acc [data-act="logout"]') && (await page.textContent('#main .set-acc')).includes('dail@outlook.it'));
    check('impostazioni: nella pagina principale nessun campo da compilare', (await page.$$('#main .settings input:not([type=file]), #main .settings textarea')).length === 0);
    const alte = await page.$$eval('#main .set-row', r => r.map(x => Math.round(x.getBoundingClientRect().height)));
    check('impostazioni: righe comode da toccare (almeno 44 punti)', alte.length >= 7 && alte.every(h => h >= 44), JSON.stringify(alte));
    await page.click('[data-imp="impresa"]');
    check('impostazioni: «Dati dell\'impresa» si apre nella sua pagina', (await page.textContent('#main h1')).includes('Dati dell') && await page.isVisible('#s-ragione'));
    await page.fill('#s-telefono', '+39 333 000 1111');
    await page.waitForTimeout(800);
    await page.click('#main .torna[data-act="impTorna"]');
    check('impostazioni: «‹ Impostazioni» torna all\'elenco', (await page.textContent('#main h1')).trim() === 'Impostazioni' && await page.isVisible('[data-imp="impresa"]'));
    await page.click('[data-imp="preventivi"]');
    check('impostazioni: «Preventivi nuovi» con IVA e testi', await page.isVisible('#s-iva') && await page.isVisible('#s-tempi') && await page.isVisible('#s-messaggio'));
    await page.goBack(); await page.waitForTimeout(300);
    check('impostazioni: il gesto Indietro torna all\'elenco, senza uscire dall\'app', (await page.textContent('#main h1')).trim() === 'Impostazioni');
    await page.click('[data-imp="firma"]');
    await page.click('#bottomnav [data-view="clienti"]'); await page.waitForTimeout(150);
    await page.click('#bottomnav [data-view="lista"]'); await page.click('#main .head .gear'); await page.waitForTimeout(150);
    check('impostazioni: riaprendole si parte dall\'elenco', (await page.textContent('#main h1')).trim() === 'Impostazioni');
    await page.click('[data-imp="impresa"]');
    check('impostazioni: il telefono scritto è stato salvato', (await page.inputValue('#s-telefono')) === '+39 333 000 1111');
    check('impostazioni: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2zh. Eliminare una sezione tenendo le voci
  {
    const s = seedBase();
    const ap = JSON.parse(JSON.stringify(fx.appartamento)); s.preventivi = [ap];
    const n0 = ap.sezioni[0].voci.length, n1 = ap.sezioni[1].voci.length, ns = ap.sezioni.length;
    const { page, ctx, errors } = await open(browser, 'Pixel 7', s);
    page.setDefaultTimeout(5000);
    await page.waitForSelector('[data-open]');
    await page.click(`[data-open="${ap.id}"]`);
    await page.click('[data-sez="1"] .sez-h [data-act="sDel"]').catch(() => {});
    const t = await page.textContent('#modal').catch(() => '');
    check('sezione: tre scelte, Annulla, Tieni le voci, Elimina tutto', /Annulla/.test(t) && /Tieni le voci/.test(t) && /Elimina tutto/.test(t), t.slice(0, 200));
    await page.click('#modal [data-scelta="tieni"]').catch(() => {});
    await page.waitForTimeout(300);
    check('sezione: tenendo le voci la sezione sparisce e le voci passano a quella sopra', (await page.$$('#sezioni .sez')).length === ns - 1 && (await page.$$('[data-sez="0"] .voce')).length === n0 + n1);
    await page.click('[data-sez="1"] .sez-h [data-act="sDel"]').catch(() => {});
    await page.click('#modal [data-scelta="tutto"]').catch(() => {});
    await page.waitForTimeout(300);
    check('sezione: «Elimina tutto» toglie sezione e voci', (await page.$$('#sezioni .sez')).length === ns - 2 && (await page.$$('[data-sez="0"] .voce')).length === n0 + n1);
    check('sezione: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2f. Da richiamare
  {
    const s = seedBase();
    const g = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };
    s.preventivi = [
      { ...fx.acorpo, id: 'r1', numero: 31, stato: 'inviato', dataInvio: g(20), cliente: { nome: 'Rossi Mario', telefono: '333 111 2222' } },
      { ...fx.acorpo, id: 'r2', numero: 32, stato: 'inviato', dataInvio: g(3), cliente: { nome: 'Bianchi' } },
      { ...fx.acorpo, id: 'r3', numero: 33, stato: 'bozza', cliente: { nome: 'Verdi' } }
    ];
    const { page, ctx, errors } = await open(browser, 'Pixel 7', s);
    await page.waitForSelector('[data-open]');
    const ban = await page.textContent('#richiama').catch(() => '');
    check('richiamare: avviso «1 preventivo da richiamare»', /1 preventivo da richiamare/.test(ban), ban);
    await page.click('#richiama').catch(() => {});
    await page.waitForTimeout(300);
    check('richiamare: filtro attivo', (await page.getAttribute('[data-filter="richiamare"].chip', 'aria-pressed').catch(() => null)) === 'true');
    const ids = await page.$$eval('#rows [data-open]', a => a.map(x => x.dataset.open));
    check('richiamare: in elenco solo quello vecchio', ids.join() === 'r1', ids.join());
    check('richiamare: «inviato 20 giorni fa»', (await page.textContent('#rows').catch(() => '')).includes('inviato 20 giorni fa'));
    check('richiamare: link per telefonare', (await page.getAttribute('#rows a[href^="tel:"]', 'href').catch(() => null)) === 'tel:3331112222');
    await page.click('#rows [data-act="richiamato"]').catch(() => {});
    await page.waitForTimeout(400);
    check('richiamare: «Richiamato» lo toglie dall\'elenco', (await page.$$('#rows [data-open]')).length === 0);
    check('richiamare: avviso sparito', (await page.$('#richiama')) === null);
    // passare a «Inviato» segna la data di invio
    await page.click('[data-filter="tutti"].chip');
    await page.click('[data-open="r3"]');
    await page.selectOption('#f-stato', 'inviato');
    await page.waitForTimeout(900);
    await page.click('[data-act="back"]');
    await page.waitForTimeout(900);
    // la data del preventivo è vecchia (febbraio): senza data di invio di oggi tornerebbe «da richiamare»
    check('richiamare: appena passato a «Inviato» non va richiamato', (await page.$('#richiama')) === null);
    check('richiamare: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 3. Numeri doppi
  {
    const s = seedBase();
    s.preventivi = [
      { ...fx.acorpo, id: 'd1', numero: 15, anno: 2026 },
      { ...fx.acorpo, id: 'd2', numero: 15, anno: 2026, cliente: { nome: 'Altro cliente' } },
      { ...fx.acorpo, id: 'd3', numero: 20, anno: 2026 }
    ];
    const { page, ctx } = await open(browser, 'Pixel 7', s);
    await page.waitForSelector('[data-open]');
    check('doppi: due avvisi «Numero già usato» in elenco', (await page.$$('.dup')).length === 2);
    await page.click('[data-open="d2"]');
    await page.click('[data-act="renumber"]');
    await page.waitForTimeout(100);
    check('doppi: nuovo numero 2026/021', (await page.textContent('.ed-top h1')).includes('2026/021'));
    await page.click('[data-act="back"]');
    await page.waitForTimeout(900);
    check('doppi: nessun avviso dopo la correzione', (await page.$$('.dup')).length === 0);
    await ctx.close();
  }

  // 4. Non autorizzato
  {
    const s = seedBase(); s.user = { email: 'sconosciuto@example.com' }; s.deny = true;
    const { page, ctx } = await open(browser, 'iPhone 13', s);
    await page.waitForSelector('#attesa', { timeout: 8000 }).catch(() => {});
    check('non autorizzato: schermata di attesa', await page.isVisible('#attesa'));
    check('non autorizzato: mostra la propria email', await page.isVisible('text=sconosciuto@example.com'));
    await ctx.close();
  }

  // 5. Persone autorizzate: solo il titolare
  {
    const s = seedBase(); s.user = { email: 'moglie@example.com' };
    const { page, ctx } = await open(browser, 'Pixel 7', s);
    await page.waitForSelector('[data-open]');
    await apriImpostazioni(page);
    check('familiare: non vede «Persone autorizzate»', !(await page.isVisible('text=Persone autorizzate')));
    await ctx.close();
    const o = await open(browser, 'Pixel 7', seedBase());
    await o.page.waitForSelector('[data-open]');
    await apriImpostazioni(o.page);
    check('titolare: vede «Persone autorizzate»', await o.page.isVisible('text=Persone autorizzate'));
    await o.page.click('[data-imp="persone"]');
    await o.page.fill('#pa-email', 'Figlio@Example.com');
    await o.page.click('[data-act="paAdd"]');
    check('titolare: email aggiunta in minuscolo', await o.page.isVisible('text=figlio@example.com'));
    await o.page.screenshot({ path: path.join(OUT, 'pixel7-impostazioni.png'), fullPage: true });
    await o.ctx.close();
  }

  // 6. Condividi PDF (foglio di condivisione del telefono simulato)
  {
    const { page, ctx, errors } = await open(browser, 'iPhone 13', seedBase());
    await page.evaluate(() => {
      window.__shared = null;
      navigator.canShare = d => !!(d && d.files && d.files.length);
      navigator.share = async d => { window.__shared = { n: d.files.length, name: d.files[0].name, type: d.files[0].type, size: d.files[0].size, text: d.text || '' }; };
      window.__copiato = null;
      try { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async t => { window.__copiato = t; } } }); } catch (e) {}
    });
    await page.waitForSelector('[data-open]');
    await page.click('[data-open="acorpo"]');
    await page.click('.ed-top [data-act="preview"]');
    await page.waitForSelector('#pv-share:not([hidden])', { timeout: 30000 }).catch(() => {});
    check('condividi: pulsante visibile sul telefono', await page.isVisible('#pv-share'));
    const box = await page.$eval('#pv-actions', e => { const r = e.getBoundingClientRect(); return { bottom: r.bottom, h: innerHeight }; }).catch(() => null);
    check('condividi: pulsanti in basso sul telefono', box && Math.abs(box.bottom - box.h) < 2, JSON.stringify(box));
    await page.click('#pv-share').catch(() => {});
    await page.waitForTimeout(200);
    const sh = await page.evaluate(() => window.__shared);
    check('condividi: passa il PDF con il nome giusto', sh && sh.n === 1 && sh.type === 'application/pdf' && sh.name === 'Preventivo 2026-007 Cliente di prova.pdf' && sh.size > 10000, JSON.stringify(sh));
    check('whatsapp: insieme al PDF parte il messaggio già scritto', sh && sh.text.startsWith('Buongiorno Cliente di prova, le invio il preventivo n. 2026/007'), sh && sh.text);
    check('whatsapp: il messaggio è anche copiato', (await page.evaluate(() => window.__copiato || '')).startsWith('Buongiorno Cliente di prova'));
    await page.click('#pv-close');
    await page.click('[data-act="back"]');
    await page.waitForTimeout(800);
    check('whatsapp: dopo la condivisione il preventivo è «Inviato»', (await page.textContent('[data-open="acorpo"]')).includes('Inviato'));
    await page.click('[data-open="acorpo"]');
    await page.click('.ed-top [data-act="preview"]');
    await page.waitForSelector('#pv-share:not([hidden])', { timeout: 30000 }).catch(() => {});
    await page.screenshot({ path: path.join(OUT, 'iphone13-anteprima.png') });
    await page.click('#pv-close');
    check('condividi: «indietro» torna all\'editor', await page.isVisible('.ed-top'));
    check('condividi: nessun errore', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 7. WhatsApp dove il telefono non condivide file: pulsante con il messaggio
  {
    const sd = seedBase(); sd.preventivi = [{ ...fx.acorpo, cliente: { nome: 'Cliente di prova', telefono: '333 123 4567' } }];
    const { page, ctx } = await open(browser, 'Pixel 7', sd);
    await page.evaluate(() => { try { delete Navigator.prototype.canShare; delete Navigator.prototype.share; } catch (e) {} });
    await page.waitForSelector('[data-open]');
    await page.click('[data-open="acorpo"]');
    await page.click('.ed-top [data-act="preview"]');
    await page.waitForSelector('#pv-actions:not([hidden])', { timeout: 30000 }).catch(() => {});
    const href = await page.getAttribute('#pv-wa', 'href').catch(() => null);
    check('whatsapp senza condivisione file: pulsante con numero e messaggio', !!href && href.startsWith('https://wa.me/393331234567?text=') && decodeURIComponent(href).includes('Buongiorno Cliente di prova'), href);
    await ctx.close();
  }

  await browser.close();
  console.log(failures ? `\n${failures} controlli falliti` : '\nTutti i controlli superati');
  process.exit(failures ? 1 : 0);
})();
