// Crea PDF di prova fatti dall'app stessa (stesso modello che mandi ai clienti), con dati inventati.
// Servono a provare che un preventivo dell'app si può reimportare dal suo PDF.
// Uso: node tests/genera-pdf-app.cjs   → tests/pdf-prova/app-*.pdf (e app-*.json con i dati di partenza)
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(__dirname, 'pdf-prova');
const fixtures = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures.json'), 'utf8'));
const base = { anno: 2026, stato: 'bozza', esempio: false, validita: 30, cantiere: '', tempi: '', pagamento: '', note: '', iva: 10, dettaglio: 'voci', sconto: { tipo: '%', valore: '' } };

const PROVE = {
  // Più sezioni su tre pagine, sconto, cantiere, tempi e note; cliente completo; una voce da conteggiare e una su due righe
  'app-sezioni': (() => {
    const p = JSON.parse(JSON.stringify(fixtures.appartamento));
    p.id = 'app-sezioni';
    p.cliente = { nome: 'Mario Rossi', indirizzo: 'Via Roma 1, Rimini (RN)', cfpiva: 'RSSMRA70A01H294X', telefono: '333 123 4567', email: 'mario@example.com' };
    p.pagamento = '30% alla firma, saldo a fine lavori.';
    p.sezioni[0].voci.push({ id: 'vdc', desc: 'Rimozione intonaco ammalorato dove serve', um: 'mq', qta: 'da conteggiare', prezzo: '22' });
    return p;
  })(),
  // Una sola sezione (senza titoli di sezione), voce a corpo senza quantità, sconto in euro, IVA 22%
  'app-una-sezione': {
    ...base, id: 'app-una-sezione', numero: 21, data: '2026-03-05', iva: 22, sconto: { tipo: '€', valore: '100' },
    oggetto: 'Rifacimento bagno al piano terra', cliente: { nome: 'Bar Esempio', indirizzo: 'Viale Dante 10, Riccione (RN)', cfpiva: '', telefono: '', email: '' },
    sezioni: [{ id: 's1', titolo: 'Bagno', voci: [
      { id: 'v1', desc: 'Demolizione rivestimenti e sanitari esistenti', um: 'a corpo', qta: '', prezzo: '650' },
      { id: 'v2', desc: 'Posa pavimento in gres 30×60', um: 'mq', qta: '6,5', prezzo: '35' },
      { id: 'v3', desc: 'Rivestimento a parete h 2,20', um: 'mq', qta: '1250', prezzo: '2' }
    ] }]
  },
  // Una voce sola, a corpo, descrizione lunga
  'app-una-voce': { ...JSON.parse(JSON.stringify(fixtures.acorpo)), id: 'app-una-voce' },
  // «Solo il totale»: le voci hanno la quantità ma non il prezzo
  'app-solo-totale': { ...JSON.parse(JSON.stringify(fixtures.totale)), id: 'app-solo-totale' }
};

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };

(async () => {
  const browser = await chromium.launch();
  for (const [nome, p] of Object.entries(PROVE)) {
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 } });
    const page = await ctx.newPage();
    await ctx.route('**/*', r => {
      const u = new URL(r.request().url());
      if (u.hostname !== 'app.test') return r.abort();
      const file = path.join(ROOT, u.pathname.replace(/^\/+/, '') || 'index.html');
      if (!fs.existsSync(file)) return r.fulfill({ status: 404, body: '' });
      return r.fulfill({ path: file, contentType: TYPES[path.extname(file)] || 'application/octet-stream' });
    });
    await page.addInitScript(seed => {
      window.NZ_TEST_SEED = seed;
      let pm;
      Object.defineProperty(window, 'pdfMake', { configurable: true, get() { return pm; }, set(v) { pm = v; const orig = v.createPdf.bind(v); v.createPdf = (dd, ...rest) => { window.__args = [dd, ...rest]; return orig(dd, ...rest); }; } });
    }, { user: { email: 'dail@outlook.it' }, preventivi: [p], listino: [], clienti: [] });
    await page.goto('https://app.test/index.html?test=1');
    await page.click(`[data-open="${p.id}"]`);
    await page.click('.ed-actions [data-act="preview"]');
    await page.waitForFunction(() => window.__args, null, { timeout: 30000 });
    const b64 = await page.evaluate(() => new Promise(res => window.pdfMake.createPdf(...window.__args).getBase64(res)));
    fs.writeFileSync(path.join(OUT, nome + '.pdf'), Buffer.from(b64, 'base64'));
    fs.writeFileSync(path.join(OUT, nome + '.json'), JSON.stringify(p, null, 1) + '\n');
    console.log('creato', nome + '.pdf');
    await ctx.close();
  }
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
