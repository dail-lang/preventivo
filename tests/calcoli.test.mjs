import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CALCOLI, calcola, testoCalcolo, valoriIniziali } from '../js/calcoli.js';

const riga = (r, nome) => r.righe.find(x => x.nome.startsWith(nome));

test('massetto pronto: 20 mq da 4 cm = 1600 kg = 64 sacchi da 25 kg', () => {
  const r = calcola('massetto', { mq: '20', cm: '4' });
  assert.equal(r.manca.length, 0);
  assert.equal(r.righe[0].qta, 64);
  assert.equal(r.righe[0].um, 'sacchi da 25 kg');
  assert.equal(r.righe[0].nota, '1.600 kg');
  assert.match(r.dettaglio, /0,8 m³/);
});

test('la superficie accetta conti e virgole: 4,25*3,9', () => {
  const r = calcola('massetto', { mq: '4,25*3,9', cm: '5' });
  // 16,575 mq × 5 cm × 20 = 1657,5 kg → 67 sacchi
  assert.equal(r.righe[0].qta, 67);
});

test('le rese cambiate valgono: 18 kg/mq per cm e sacco da 30 kg', () => {
  const r = calcola('massetto', { mq: '20', cm: '4', kgmqcm: '18', sacco: '30' });
  assert.equal(r.righe[0].qta, 48); // 1440 kg / 30
});

test('dati mancanti: nessun risultato e l\'elenco di cosa manca', () => {
  const r = calcola('massetto', { mq: '', cm: '4' });
  assert.deepEqual(r.righe, []);
  assert.deepEqual(r.manca, ['Superficie']);
  assert.deepEqual(calcola('massetto', { mq: 'abc', cm: '0' }).manca, ['Superficie', 'Spessore']);
});

test('massetto tradizionale: cemento in sacchi e sabbia in m³', () => {
  const r = calcola('massetto-trad', { mq: '20', cm: '5' }); // 1 m³
  assert.equal(riga(r, 'Cemento').qta, 12); // 300 kg / 25
  assert.equal(riga(r, 'Sabbia').qta, 1);
  assert.equal(riga(r, 'Sabbia').um, 'm³');
});

test('calcestruzzo: 10 mq da 10 cm = 1 m³ → 12 sacchi, 0,4 sabbia, 0,8 ghiaia', () => {
  const r = calcola('calcestruzzo', { mq: '10', cm: '10' });
  assert.equal(riga(r, 'Cemento').qta, 12);
  assert.equal(riga(r, 'Sabbia').qta, 0.4);
  assert.equal(riga(r, 'Ghiaia').qta, 0.8);
});

test('massetto in betoniera: 1 sacco, 19 badilate di sabbia, 9 l d\'acqua per betonata', () => {
  const r = calcola('massetto-trad', { mq: '20', cm: '5' }); // 1 m³ → 12 sacchi
  assert.equal(r.betonata.n, 12);
  assert.deepEqual(r.betonata.righe.map(x => [x.nome, x.qta, x.um]), [['Cemento', 1, 'sacco da 25 kg'], ['Sabbia', 19, 'badilate'], ['Acqua', 9, 'litri circa']]);
  const r2 = calcola('massetto-trad', { mq: '20', cm: '5', sacchiBet: '2', badile: '5' });
  assert.equal(r2.betonata.n, 6);
  assert.deepEqual(r2.betonata.righe.map(x => x.qta), [2, 33, 18]);
});

test('calcestruzzo in betoniera: 7 badilate di sabbia e 15 di ghiaia per sacco', () => {
  const r = calcola('calcestruzzo', { mq: '10', cm: '10' });
  assert.equal(r.betonata.n, 12);
  assert.deepEqual(r.betonata.righe.map(x => [x.nome, x.qta]), [['Cemento', 1], ['Sabbia', 7], ['Ghiaia', 15], ['Acqua', 14]]);
  assert.equal(calcola('massetto', { mq: '20', cm: '4' }).betonata, undefined);
});

test('il testo per il fornitore dice anche come caricare la betoniera', () => {
  const t = testoCalcolo('massetto-trad', { mq: '20', cm: '5' });
  assert.match(t, /In betoniera: 12 betonate, ognuna con 1 sacco da 25 kg di cemento, 19 badilate di sabbia, 9 litri circa di acqua/);
});

test('accanto ai metri cubi anche il peso in kg o tonnellate', () => {
  const m = calcola('massetto-trad', { mq: '20', cm: '5' });
  assert.equal(riga(m, 'Sabbia').peso, '1,5 t (1.500 kg)');
  assert.match(m.dettaglio, /^1 m³ di massetto, circa 2 t/);
  const c = calcola('calcestruzzo', { mq: '10', cm: '10' });
  assert.equal(riga(c, 'Sabbia').peso, '600 kg');
  assert.equal(riga(c, 'Ghiaia').peso, '1,3 t (1.280 kg)');
  assert.match(c.dettaglio, /^1 m³ di calcestruzzo, circa 2,4 t/);
  assert.equal(riga(calcola('massetto-trad', { mq: '20', cm: '5', psab: '1,7' }), 'Sabbia').peso, '1,7 t (1.700 kg)');
  assert.match(testoCalcolo('massetto-trad', { mq: '20', cm: '5' }), /• Sabbia: 1 m³, circa 1,5 t \(1\.500 kg\)/);
});

test('autolivellante, intonaco, rasatura, colla', () => {
  assert.equal(calcola('autolivellante', { mq: '30', mm: '5' }).righe[0].qta, 10); // 240 kg
  assert.equal(calcola('intonaco', { mq: '50', cm: '1,5' }).righe[0].qta, 42); // 1050 kg
  assert.equal(calcola('rasatura', { mq: '50', mm: '2' }).righe[0].qta, 6); // 140 kg
  assert.equal(calcola('colla', { mq: '30', kgmq: '4' }).righe[0].qta, 5); // 120 kg
});

test('fughe: formula del produttore ((A+B)/(A·B))·spessore·fuga·1,6', () => {
  // 30×60 cm, 9 mm, fuga 3 mm: (900/180000)·9·3·1,6 = 0,216 kg/mq → 40 mq = 8,64 kg → 2 confezioni da 5 kg
  const r = calcola('fughe', { mq: '40', a: '30', b: '60', sp: '9', fuga: '3' });
  assert.equal(r.righe[0].qta, 2);
  assert.match(r.dettaglio, /8,6 kg/);
});

test('piastrelle: sfrido e scatole', () => {
  const r = calcola('piastrelle', { mq: '20', sfrido: '10', scatola: '1,44' });
  assert.equal(r.righe[0].qta, 16); // 22 mq / 1,44 = 15,3 → 16
  assert.match(r.dettaglio, /23,04 mq/);
});

test('pittura: litri e secchi', () => {
  const r = calcola('pittura', { mq: '100', mani: '2' }); // 22,2 l
  assert.equal(riga(r, 'Idropittura').qta, 23);
  assert.equal(riga(r, 'Idropittura').um, 'litri');
  assert.match(riga(r, 'Idropittura').nota, /2 secchi da 14 l/);
});

test('muratura: pezzi al mq col giunto e lo sfrido', () => {
  // 25×25 con giunto 1 cm = 14,79 pz/mq; 10 mq + 5% = 155,3 → 156
  assert.equal(calcola('muratura', { mq: '10', l: '25', h: '25' }).righe[0].qta, 156);
});

test('cartongesso: lastre per due lati', () => {
  // 20 mq × 2 lati × 1,10 / 3,6 = 12,2 → 13 lastre
  assert.equal(calcola('cartongesso', { mq: '20', lati: '2' }).righe[0].qta, 13);
});

test('cappotto: pannelli, collante e rasante, tasselli, rete', () => {
  const r = calcola('cappotto', { mq: '100' });
  assert.equal(riga(r, 'Pannelli').qta, 210); // 100 × 1,05 / 0,5
  assert.equal(riga(r, 'Collante').qta, 36); // 100 × 9 / 25
  assert.equal(riga(r, 'Tasselli').qta, 600);
  assert.equal(riga(r, 'Rete').qta, 3); // 110 mq / 50
});

test('ogni calcolo funziona con i suoi valori iniziali e una superficie', () => {
  for (const c of CALCOLI) {
    const v = { ...valoriIniziali(c.id), mq: '12' };
    const r = calcola(c.id, v);
    assert.equal(r.manca.length, 0, c.id + ' manca ' + r.manca);
    assert.ok(r.righe.length > 0 && r.righe.every(x => isFinite(x.qta) && x.qta > 0), c.id);
  }
});

test('testo da mandare al fornitore', () => {
  const t = testoCalcolo('massetto', { mq: '20', cm: '4' });
  assert.match(t, /^Massetto pronto: 20 mq, spessore 4 cm/);
  assert.match(t, /• Massetto pronto: 64 sacchi da 25 kg/);
  assert.match(t, /indicativ/);
  assert.equal(testoCalcolo('massetto', { mq: '' }), '');
});
