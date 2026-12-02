import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { numStr, nuovaRevisione, ripristinaRevisione, calc } from '../js/calc.js';
import { buildDoc, fileName } from '../js/pdf.js';

const fx = JSON.parse(readFileSync(new URL('./fixtures.json', import.meta.url)));
const base = () => ({ ...structuredClone(fx.acorpo), stato: 'inviato', dataInvio: '2026-11-01', richiamato: '2026-11-20', firma: { png: 'x', nome: 'Mario', data: '2026-11-02' } });

test('numStr: «rev. N» solo dalla seconda revisione', () => {
  assert.equal(numStr({ anno: 2026, numero: 14 }), '2026/014');
  assert.equal(numStr({ anno: 2026, numero: 14, rev: 1 }), '2026/014');
  assert.equal(numStr({ anno: 2026, numero: 14, rev: 2 }), '2026/014 rev. 2');
});

test('nuovaRevisione: salva la versione, rev+1, torna bozza, toglie firma e date di invio', () => {
  const p = base();
  const tot = calc(p).totale;
  const q = nuovaRevisione(p, '2026-11-26');
  assert.equal(q.rev, 2);
  assert.equal(q.stato, 'bozza');
  assert.equal(q.data, '2026-11-26');
  assert.equal(q.firma, undefined);
  assert.equal(q.dataInvio, undefined);
  assert.equal(q.richiamato, undefined);
  assert.equal(q.revisioni.length, 1);
  assert.equal(q.revisioni[0].n, 1);
  assert.equal(q.revisioni[0].totale, tot);
  assert.equal(q.revisioni[0].data, fx.acorpo.data);
  assert.deepEqual(q.revisioni[0].contenuto.sezioni, p.sezioni);
  assert.equal(q.revisioni[0].contenuto.revisioni, undefined, 'niente revisioni dentro le revisioni');
  assert.equal(q.id, p.id); assert.equal(q.numero, p.numero);
  // il preventivo di partenza non cambia
  assert.equal(p.rev, undefined); assert.ok(p.firma);
  // modificare la nuova non tocca la copia salvata
  q.sezioni[0].voci[0].prezzo = '1';
  assert.notEqual(q.revisioni[0].contenuto.sezioni[0].voci[0].prezzo, '1');
});

test('nuovaRevisione: al massimo 10 versioni, si toglie la più vecchia', () => {
  let p = base();
  for (let i = 0; i < 12; i++) p = nuovaRevisione(p, '2026-11-26');
  assert.equal(p.rev, 13);
  assert.equal(p.revisioni.length, 10);
  assert.deepEqual(p.revisioni.map(r => r.n), [3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
});

test('ripristinaRevisione: la versione scelta torna, quella attuale viene salvata', () => {
  let p = base();
  p = nuovaRevisione(p, '2026-11-20');
  p.sezioni[0].voci[0].prezzo = '999';
  p.oggetto = 'Oggetto cambiato';
  const r = ripristinaRevisione(p, 1, '2026-11-26');
  assert.equal(r.rev, 3);
  assert.equal(r.oggetto, fx.acorpo.oggetto);
  assert.equal(r.sezioni[0].voci[0].prezzo, fx.acorpo.sezioni[0].voci[0].prezzo);
  assert.deepEqual(r.revisioni.map(x => x.n), [1, 2]);
  assert.equal(r.revisioni[1].contenuto.oggetto, 'Oggetto cambiato');
  assert.equal(r.stato, 'bozza');
  assert.equal(r.data, '2026-11-26');
  assert.equal(ripristinaRevisione(p, 9, '2026-11-26'), null);
});

test('PDF: numero con «rev. 2» e nome file con rev', () => {
  const p = { ...base(), rev: 2 };
  assert.ok(JSON.stringify(buildDoc(p, { ragione: 'X' }, null)).includes('2026/007 rev. 2'));
  assert.match(fileName(p), /2026-007 rev2/);
  assert.doesNotMatch(fileName({ ...p, rev: 1 }), /rev\d/);
});

test('PDF: firma del cliente nello spazio «Per accettazione»', () => {
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  const p = { ...base(), firma: { png, nome: 'Mario Rossi', data: '2026-11-26' } };
  const s = JSON.stringify(buildDoc(p, { ragione: 'X', firma: false }, null));
  assert.ok(s.includes('PER ACCETTAZIONE'), 'firme visibili anche se spente nelle impostazioni');
  assert.ok(s.includes('Firmato da Mario Rossi il 26/11/2026'));
  assert.ok(s.includes(png));
  const senza = JSON.stringify(buildDoc({ ...base(), firma: undefined }, { ragione: 'X', firma: false }, null));
  assert.ok(!senza.includes('PER ACCETTAZIONE') && !senza.includes('Firmato da'));
});

test('revisione di un preventivo firmato: la versione firmata conserva la firma, il ripristino no', () => {
  const p = base();
  const q = nuovaRevisione(p, '2026-11-26');
  assert.equal(q.firma, undefined);
  assert.deepEqual(q.revisioni[0].contenuto.firma, p.firma);
  const r = ripristinaRevisione(q, 1, '2026-11-27');
  assert.equal(r.firma, undefined, 'la firma non torna sulla versione attuale');
  assert.equal(r.stato, 'bozza');
});

test('PDF: firma e timbro dell\'impresa nello spazio «Per l\'impresa», solo quando ci sono le firme', () => {
  const img = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==';
  const p = { ...base(), firma: undefined };
  const con = JSON.stringify(buildDoc(p, { ragione: 'X', firma: true, firmaImpresa: img }, null));
  assert.ok(con.includes(img), 'immagine nel PDF');
  assert.ok(con.indexOf(img) < con.indexOf('PER ACCETTAZIONE'), 'sta nella colonna dell\'impresa');
  const senza = JSON.stringify(buildDoc(p, { ragione: 'X', firma: false, firmaImpresa: img }, null));
  assert.ok(!senza.includes(img), 'niente firme, niente timbro');
});

import { nuovaVariante, totaleExtra, documentoVariante, statoPagamenti } from '../js/calc.js';
test('varianti: numerate, totale con IVA del preventivo, nei pagamenti', () => {
  const p = { ...base(), extra: [] };
  let n = 0; const id = () => 'id' + (++n);
  const v1 = nuovaVariante(p, '2026-11-27', id);
  assert.equal(v1.n, 1); assert.equal(v1.data, '2026-11-27'); assert.equal(v1.voci.length, 1);
  v1.voci[0] = { id: 'a', desc: 'Spostamento termosifone', um: 'a corpo', qta: '', prezzo: '300' };
  p.extra.push(v1);
  const v2 = nuovaVariante(p, '2026-11-28', id); assert.equal(v2.n, 2);
  v2.voci[0] = { id: 'b', desc: 'Presa in più', um: 'cad', qta: '2', prezzo: '50' };
  p.extra.push(v2);
  assert.equal(totaleExtra(p), 440, '(300 + 100) + IVA 10%');
  assert.equal(totaleExtra({ ...base() }), 0);
  const st = statoPagamenti({ ...p, rate: [] }, '2026-11-27');
  assert.equal(st.daIncassare, 4700.3 + 440);
});
test('varianti: PDF «Variante n. 1 al preventivo», con la firma della variante', () => {
  const p = { ...base(), extra: [{ id: 'x', n: 1, data: '2026-11-27', titolo: 'Spostamento termosifone', voci: [{ id: 'a', desc: 'Spostamento termosifone bagno', um: 'a corpo', qta: '', prezzo: '300' }], firma: { png: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', nome: 'Mario', data: '2026-11-27' } }] };
  const d = documentoVariante(p, 0);
  const s = JSON.stringify(buildDoc(d, { ragione: 'X' }, null));
  assert.ok(s.includes('Variante n. 1 al preventivo n. 2026/007'), 'titolo');
  assert.ok(s.includes('Spostamento termosifone bagno'));
  assert.ok(s.includes('Firmato da Mario'), 'la firma è quella della variante');
  assert.ok(!s.includes('Ristrutturazione bagno comprensiva'), 'non ripete le voci del preventivo');
  assert.match(fileName(d), /2026-007 variante 1/);
});

import { consuntivo } from '../js/calc.js';
test('costi reali: margine vero sul ricavo senza IVA (anche varianti), confronto col previsto, mai nel PDF', () => {
  const p = { ...base(), stato: 'accettato' };
  p.sezioni[0].voci[0].costo = '3000';
  p.extra = [{ id: 'x', n: 1, voci: [{ id: 'a', desc: 'Extra', um: 'a corpo', qta: '', prezzo: '227' }] }];
  p.spese = [
    { id: 's1', data: '2026-11-20', desc: 'Piastrelle', tipo: 'materiali', importo: 1200 },
    { id: 's2', data: '2026-11-21', desc: 'Manodopera 3 giorni', tipo: 'manodopera', importo: 1500 },
    { id: 's3', data: '2026-11-22', desc: 'Noleggio', tipo: 'altro', importo: '' }
  ];
  const c = consuntivo(p);
  assert.equal(c.ricavo, 4500, '4273 + 227, senza IVA');
  assert.equal(c.costi, 2700);
  assert.deepEqual(c.perTipo, { materiali: 1200, manodopera: 1500, altro: 0 });
  assert.equal(c.margine, 1800);
  assert.equal(c.perc, 40);
  assert.equal(c.previsto.margine, 1273);
  assert.equal(consuntivo({ ...base() }).previsto, null);
  assert.ok(!JSON.stringify(buildDoc(p, { ragione: 'X' }, null)).includes('Piastrelle'));
});

test('PDF: voce senza quantità con la cifra solo in «Importo»; niente «Riepilogo lavori»', () => {
  const p = { ...base(), sezioni: [
    { id: 's1', titolo: 'Demolizioni', voci: [{ id: 'a', desc: 'Smontaggio caldaia vecchia', um: 'a corpo', qta: '', prezzo: '500' }, { id: 'b', desc: 'Demolizione pavimento', um: 'mq', qta: '10', prezzo: '16' }] },
    { id: 's2', titolo: 'Impianti', voci: [{ id: 'c', desc: 'Sistemazione scarichi', um: 'mq', qta: '', prezzo: '300' }] }
  ] };
  const dd = buildDoc(p, { ragione: 'X' }, null);
  const righe = []; (function giro(n) { if (Array.isArray(n)) { if (n.some(c => c && c.text === 'Smontaggio caldaia vecchia' || c && c.text === 'Sistemazione scarichi' || c && c.text === 'Demolizione pavimento')) righe.push(n); n.forEach(giro); } else if (n && typeof n === 'object') Object.values(n).forEach(giro); })(dd.content);
  const riga = d => righe.find(r => r.some(c => c.text === d)).map(c => c.text);
  const r1 = riga('Smontaggio caldaia vecchia'), r2 = riga('Sistemazione scarichi'), r3 = riga('Demolizione pavimento');
  assert.equal(r1[r1.length - 2], '', 'prezzo vuoto');
  assert.equal(r1[r1.length - 1], '€ 500,00', 'cifra in importo');
  assert.equal(r2[r2.length - 2], ''); assert.equal(r2[r2.length - 1], '€ 300,00');
  assert.equal(r3[r3.length - 2], '€ 16,00', 'con la quantità il prezzo resta');
  assert.ok(!JSON.stringify(dd).includes('RIEPILOGO LAVORI'));
});

test('PDF: «Firmato da… il» sotto la firma; le due firme sulla stessa linea', () => {
  const png = 'data:image/png;base64,iVBORw0KGgo=';
  const p = { ...base(), firma: { png, nome: 'Mario Rossi', data: '2026-11-26' } };
  const dd = buildDoc(p, { ragione: 'Impresa X', firma: true, firmaImpresa: png }, null);
  const firme = dd.content.find(b => b && b.columns && JSON.stringify(b).includes('PER ACCETTAZIONE'));
  const [imp, cli] = firme.columns;
  const testi = col => col.stack.map(x => (x.text !== undefined ? String(x.text) : x.table ? 'RIQUADRO' : '?'));
  const ti = testi(imp), tc = testi(cli);
  assert.ok(tc.indexOf('Firmato da Mario Rossi il 26/11/2026') > tc.indexOf('RIQUADRO'), 'la scritta viene dopo il riquadro della firma: ' + tc);
  assert.ok(ti.indexOf('Impresa X') > ti.indexOf('RIQUADRO'), 'anche per l\'impresa: ' + ti);
  const alt = col => col.stack.find(x => x.table).table.heights;
  assert.deepEqual(alt(imp), alt(cli), 'riquadri della stessa altezza');
  // anche senza firme (spazi vuoti) stessa struttura
  const vuoto = buildDoc({ ...base(), firma: undefined }, { ragione: 'Impresa X', firma: true }, null).content.find(b => b && b.columns && JSON.stringify(b).includes('PER ACCETTAZIONE'));
  assert.deepEqual(alt(vuoto.columns[0]), alt(imp)); assert.deepEqual(alt(vuoto.columns[1]), alt(imp));
});

test('PDF: stesso spazio sopra il logo e sotto il piè di pagina; titoli sezione grigio logo', () => {
  const dd = buildDoc(structuredClone(fx.appartamento), { ragione: 'X' }, null);
  const D = 36;
  assert.equal(dd.header(2).margin[1], D, 'logo delle pagine seguenti a ' + D + ' pt dal bordo');
  assert.equal(dd.pageMargins[1] + (dd.content[0].margin || [0, 0])[1], D, 'logo della prima pagina a ' + D + ' pt dal bordo');
  assert.equal(dd.footerDaSotto, D, 'scritta del piè di pagina a ' + D + ' pt dal bordo in basso');
  assert.ok(JSON.stringify(dd.content).includes('"fillColor":"#CFCDCD"'), 'titolo sezione del grigio del logo');
});

test('PDF: voce «da conteggiare» con prezzo, quantità «Da conteggiare», importo vuoto e nota sotto il totale', () => {
  const p = { ...base(), sezioni: [{ id: 's1', titolo: 'Pavimenti', voci: [{ id: 'a', desc: 'Massetto', um: 'mq', qta: 'da conteggiare', prezzo: '25' }, { id: 'b', desc: 'Posa', um: 'mq', qta: '10', prezzo: '30' }] }] };
  const dd = buildDoc(p, { ragione: 'X' }, null);
  const righe = []; (function giro(n) { if (Array.isArray(n)) { if (n.some(c => c && c.text === 'Massetto')) righe.push(n); n.forEach(giro); } else if (n && typeof n === 'object') Object.values(n).forEach(giro); })(dd.content);
  const r = righe[0].map(c => c.text);
  assert.ok(r.includes('Da conteggiare'), r);
  assert.equal(r[r.length - 2], '€ 25,00 /mq', 'prezzo unitario con U.M.');
  assert.equal(r[r.length - 1], '', 'importo vuoto');
  assert.ok(JSON.stringify(dd.content).includes('a consuntivo'), 'nota per le voci da conteggiare');
  const senza = buildDoc({ ...base() }, { ragione: 'X' }, null);
  assert.ok(!JSON.stringify(senza.content).includes('a consuntivo'));
});
