// Prove della modalità «solo su questo telefono» (nessuna configurazione Firebase): dati nel dispositivo.
// Uso: node tests/locale.spec.cjs   (da nazifoski-app/)
const { chromium, devices } = require('playwright');
const apriImpostazioni = async p => { const tab = await p.$('#bottomnav [data-view="lista"]'); if (tab && await tab.isVisible()) { await tab.click(); await p.waitForTimeout(150); } await p.locator('[data-view="impostazioni"]:visible').first().click(); };
const apriListino = async p => { await apriImpostazioni(p); await p.click('#main [data-view="listino"]'); await p.waitForSelector('#lq'); };
const http = require('http'), fs = require('fs'), path = require('path');

const ROOT = path.resolve(__dirname, '..');
let failures = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : '  — ' + detail}`); if (!ok) failures++; };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.woff2': 'font/woff2' };
function serve() {
  return new Promise(res => {
    const srv = http.createServer((req, rsp) => {
      const p = new URL(req.url, 'http://x').pathname.replace(/^\/+/, '') || 'index.html';
      // questa prova è la modalità senza Firebase, qualunque sia la configurazione pubblicata
      if (p === 'firebase-config.js') { rsp.writeHead(200, { 'content-type': 'text/javascript' }); return rsp.end('export const firebaseConfig = null;'); }
      const file = path.join(ROOT, p);
      if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { rsp.writeHead(404); return rsp.end(); }
      rsp.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
      fs.createReadStream(file).pipe(rsp);
    }).listen(0, '127.0.0.1', () => res(srv));
  });
}

(async () => {
  const srv = await serve();
  const base = `http://127.0.0.1:${srv.address().port}/`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block', acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message));

  await page.goto(base);
  await page.waitForSelector('#main .head h1', { timeout: 10000 }).catch(() => {});
  check('senza Firebase: si apre direttamente, senza accesso', await page.isVisible('h1:has-text("Preventivi")') && !(await page.isVisible('#login')) && !(await page.isVisible('#setup')));
  check('senza Firebase: dice che i dati sono solo su questo telefono', await page.isVisible('text=solo su questo telefono'));

  // crea un preventivo
  await page.click('[data-act="new"]');
  await page.fill('#f-cnome', 'Cliente sul telefono');
  await page.fill('#sezioni textarea', 'Rasatura');
  await page.fill('#sezioni [data-v="qta"]', '20');
  await page.fill('#sezioni [data-v="prezzo"]', '16');
  await page.waitForTimeout(900);
  await page.click('[data-act="back"]');
  await page.waitForTimeout(300);

  // importa il listino dal file
  await apriImpostazioni(page);
  check('impostazioni: niente «Persone autorizzate» né «Esci»', !(await page.isVisible('text=Persone autorizzate')) && !(await page.isVisible('[data-act="logout"]')));
  const dati = { formato: 'nazifoski-dati', preventivi: [], clienti: [], listino: [{ id: 'l01', categoria: 'Tinteggiatura', desc: 'Tinteggiatura due mani', um: 'mq', prezzo: 8 }], azienda: { ragione: 'Impresa Edile Nazifoski', firma: true } };
  await page.setInputFiles('#imp-file', { name: 'nazifoski-dati.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(dati)) });
  await page.waitForTimeout(500);

  // ricarica: i dati restano
  await page.reload();
  await page.waitForSelector('[data-open]', { timeout: 10000 }).catch(() => {});
  check('dopo la riapertura il preventivo c\'è ancora', await page.isVisible('text=Cliente sul telefono'));
  check('dopo la riapertura il totale è giusto (20 × 16 + IVA 10%)', (await page.textContent('.row .amt').catch(() => '')).includes('€ 352,00'));
  await apriListino(page);
  check('dopo la riapertura il listino importato c\'è', await page.isVisible('text=Tinteggiatura due mani'));
  await apriImpostazioni(page);
  await page.click('[data-imp="firma"]');
  check('le impostazioni importate restano (firme)', await page.isChecked('#s-firma'));

  // copia di sicurezza (in questa modalità il pulsante è in cima alle impostazioni)
  await apriImpostazioni(page);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }).catch(() => null), page.click('[data-act="backup"]').catch(() => {})]);
  let backup = null;
  if (dl) { const f = path.join(__dirname, 'out', 'backup.json'); fs.mkdirSync(path.dirname(f), { recursive: true }); await dl.saveAs(f); backup = JSON.parse(fs.readFileSync(f, 'utf8')); }
  check('copia di sicurezza: file scaricato', !!backup);
  check('copia di sicurezza: contiene preventivo, listino e impostazioni', backup && backup.preventivi.length === 1 && backup.listino.length === 1 && backup.azienda && backup.azienda.firma === true);
  check('copia di sicurezza: nome con la data', dl && /^nazifoski-dati-\d{4}-\d{2}-\d{2}\.json$/.test(dl.suggestedFilename()), dl && dl.suggestedFilename());

  // foto: nel telefono, lette solo per il preventivo aperto (non tutte in memoria all'avvio)
  const fo = await page.evaluate(async () => {
    const m = await import('/js/store.js');
    let st = await m.localStore();
    await st.save('foto', 'fa', { preventivoId: 'pA', creata: '1', dataURL: 'data:image/jpeg;base64,AAAA' });
    await st.save('foto', 'fb', { preventivoId: 'pA', creata: '2', dataURL: 'data:image/jpeg;base64,BBBB' });
    await st.save('foto', 'fc', { preventivoId: 'pB', creata: '3', dataURL: 'data:image/jpeg;base64,CCCC' });
    st = await m.localStore();
    const out = { memoria: st.inMemoria ? st.inMemoria('foto') : -1 };
    out.pA = await new Promise(res => { const u = st.subscribeWhere('foto', 'preventivoId', 'pA', l => { res(l.map(x => x.id).sort().join()); }); });
    out.pB = (await st.idsWhere('foto', 'preventivoId', 'pB')).join();
    out.tutte = (await st.all('foto')).length;
    out.export = st.exportAllAsync ? (await st.exportAllAsync()).foto.length : -1;
    const visti = [];
    st.subscribeWhere('foto', 'preventivoId', 'pA', l => visti.push(l.length));
    await st.remove('foto', 'fa');
    await new Promise(r => setTimeout(r, 100));
    out.dopo = visti.join();
    out.dopoRiapertura = (await (await m.localStore()).idsWhere('foto', 'preventivoId', 'pA')).join();
    return out;
  });
  check('foto in locale: non caricate tutte all\'avvio', fo.memoria === 0, JSON.stringify(fo));
  check('foto in locale: si leggono quelle del preventivo aperto', fo.pA === 'fa,fb' && fo.pB === 'fc', JSON.stringify(fo));
  check('foto in locale: copia di sicurezza e trasferimento le includono', fo.tutte === 3 && fo.export === 3, JSON.stringify(fo));
  check('foto in locale: eliminare aggiorna subito e resta eliminata', fo.dopo.endsWith('1') && fo.dopoRiapertura === 'fb', JSON.stringify(fo));

  check('nessun errore', errors.length === 0, errors.join(' | '));

  // dati salvati dalla versione precedente dell'app (archivio versione 1): l'aggiornamento non perde niente
  {
    const c2 = await browser.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
    const p2 = await c2.newPage(); const err2 = []; p2.on('pageerror', e => err2.push(e.message));
    await p2.goto(base + 'manifest.webmanifest');
    await p2.evaluate(() => new Promise((res, rej) => {
      const r = indexedDB.open('nazifoski-locale', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('docs', { keyPath: 'path' });
      r.onsuccess = () => {
        const db = r.result; const t = db.transaction('docs', 'readwrite'); const s = t.objectStore('docs');
        s.put({ path: 'preventivi/v1', coll: 'preventivi', id: 'v1', data: { anno: 2026, numero: 41, data: '2026-11-20', stato: 'bozza', cliente: { nome: 'Cliente della versione vecchia' }, sezioni: [{ id: 's', titolo: '', voci: [{ id: 'v', desc: 'Rasatura', um: 'mq', qta: '10', prezzo: '10' }] }], iva: 10 } });
        s.put({ path: 'foto/old1', coll: 'foto', id: 'old1', data: { preventivoId: 'v1', creata: '2026-11-20', dataURL: 'data:image/jpeg;base64,AAAA' } });
        s.put({ path: 'impostazioni/azienda', coll: 'impostazioni', id: 'azienda', data: { ragione: 'Impresa Edile Nazifoski', firma: true } });
        t.oncomplete = () => { db.close(); res(); }; t.onerror = () => rej(t.error);
      };
      r.onerror = () => rej(r.error);
    }));
    await p2.goto(base);
    await p2.waitForSelector('[data-open]', { timeout: 10000 }).catch(() => {});
    check('aggiornamento archivio: i preventivi di prima ci sono', await p2.isVisible('text=Cliente della versione vecchia'));
    const vecchie = await p2.evaluate(async () => { const m = await import('/js/store.js'); const st = await m.localStore(); return (await st.idsWhere('foto', 'preventivoId', 'v1')).join(); }).catch(e => 'ERR ' + e.message);
    check('aggiornamento archivio: le foto di prima si ritrovano', vecchie === 'old1', vecchie);
    const riscritta = await p2.evaluate(() => new Promise(res => { const r = indexedDB.open('nazifoski-locale'); r.onsuccess = () => { const g = r.result.transaction('docs').objectStore('docs').get('foto/old1'); g.onsuccess = () => { res('pid' in g.result); r.result.close(); }; }; }));
    check('aggiornamento archivio: le foto non vengono riscritte (telefono quasi pieno)', riscritta === false);
    check('aggiornamento archivio: nessun errore', err2.length === 0, err2.join(' | '));
    await c2.close();
  }

  // archivio della versione intermedia (v2, già pubblicata per un'ora): passa alla v3 senza perdere niente
  {
    const c4 = await browser.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
    const p4 = await c4.newPage(); const err4 = []; p4.on('pageerror', e => err4.push(e.message));
    await p4.goto(base + 'manifest.webmanifest');
    await p4.evaluate(() => new Promise((res, rej) => {
      const r = indexedDB.open('nazifoski-locale', 2);
      r.onupgradeneeded = () => { const s = r.result.createObjectStore('docs', { keyPath: 'path' }); s.createIndex('coll', 'coll'); s.createIndex('pid', 'pid'); };
      r.onsuccess = () => {
        const db = r.result; const t = db.transaction('docs', 'readwrite'); const s = t.objectStore('docs');
        s.put({ path: 'preventivi/w2', coll: 'preventivi', id: 'w2', data: { anno: 2026, numero: 42, data: '2026-11-27', stato: 'bozza', cliente: { nome: 'Cliente della versione intermedia' }, sezioni: [], iva: 10 } });
        s.put({ path: 'foto/w2a', coll: 'foto', id: 'w2a', pid: 'w2', data: { preventivoId: 'w2', creata: '1', dataURL: 'data:image/jpeg;base64,AAAA' } });
        s.put({ path: 'modelli/md', coll: 'modelli', id: 'md', data: { nome: 'Bagno', sezioni: [] } });
        t.oncomplete = () => { db.close(); res(); }; t.onerror = () => rej(t.error);
      };
    }));
    await p4.goto(base);
    await p4.waitForSelector('[data-open]', { timeout: 10000 }).catch(() => {});
    check('archivio v2 → v3: i preventivi ci sono', await p4.isVisible('text=Cliente della versione intermedia'));
    const r4 = await p4.evaluate(async () => { const m = await import('/js/store.js'); const st = await m.localStore(); return [(await st.idsWhere('foto', 'preventivoId', 'w2')).join(), (await st.ids('modelli')).join()].join('|'); }).catch(e => 'ERR ' + e.message);
    check('archivio v2 → v3: foto e modelli ci sono', r4 === 'w2a|md', r4);
    check('archivio v2 → v3: nessun errore', err4.length === 0, err4.join(' | '));
    await c4.close();
  }

  // una finestra vecchia dell'app ancora aperta blocca l'aggiornamento: messaggio giusto, poi l'app parte da sola
  {
    const c3 = await browser.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
    const vecchia = await c3.newPage();
    await vecchia.goto(base + 'manifest.webmanifest');
    await vecchia.evaluate(() => new Promise(res => { const r = indexedDB.open('nazifoski-locale', 1); r.onupgradeneeded = () => r.result.createObjectStore('docs', { keyPath: 'path' }); r.onsuccess = () => { window.__db = r.result; res(); }; }));
    const nuova = await c3.newPage(); const err3 = []; nuova.on('pageerror', e => err3.push(e.message));
    await nuova.goto(base);
    await nuova.waitForTimeout(1500);
    const txt = await nuova.textContent('body').catch(() => '');
    check('finestra vecchia aperta: dice di chiudere le altre finestre', /chiudi/i.test(txt) && !/connessione/i.test(txt), txt.replace(/\s+/g, ' ').slice(0, 160));
    await vecchia.evaluate(() => window.__db.close());
    await nuova.waitForSelector('#main .head h1', { timeout: 8000 }).catch(() => {});
    check('finestra vecchia chiusa: l\'app parte da sola', await nuova.isVisible('h1:has-text("Preventivi")').catch(() => false));
    await c3.close();
  }
  await browser.close(); srv.close();
  console.log(failures ? `\n${failures} controlli falliti` : '\nTutti i controlli superati');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
