// Calcoli di cantiere: quanto materiale comprare (sacchi, litri, pezzi).
// Le rese sono valori medi delle schede tecniche e si possono cambiare: ogni prodotto ha la sua.
import { num, fmtNum } from './calc.js';

const pos = x => { const n = num(x); return isFinite(n) && n > 0 ? n : 0; };
const su = n => Math.ceil(n - 1e-9);
const f = (n, d = 2) => fmtNum(n, d);
const sacchi = (nome, kg, sacco) => ({ nome, qta: su(kg / sacco), um: `sacchi da ${f(sacco)} kg`, nota: `${f(kg, 0)} kg` });

/* In betoniera, a occhio: quanti sacchi per betonata e quante badilate. Un badile medio di sabbia è circa 4,5 litri. */
const BET = [{ k: 'sacchiBet', l: 'Sacchi per betonata', um: '', def: '1' }, { k: 'badile', l: 'Badile di sabbia', um: 'litri', def: '4,5' }];
function betonata(v, m3, inerti) {
  const sacchiTot = su(m3 * v.cem / v.sacco), n = su(sacchiTot / v.sacchiBet), vol = v.sacchiBet * v.sacco / v.cem;
  const sb = v.sacchiBet === 1 ? 'sacco' : 'sacchi';
  return { n, righe: [{ nome: 'Cemento', qta: v.sacchiBet, um: `${sb} da ${f(v.sacco)} kg` },
    ...inerti.map(([nome, perM3]) => ({ nome, qta: Math.max(1, Math.round(vol * perM3 * 1000 / v.badile)), um: 'badilate' })),
    { nome: 'Acqua', qta: Math.round(vol * v.acqua), um: 'litri circa' }] };
}
/* Peso accanto ai metri cubi: sotto la tonnellata in kg, sopra in tonnellate (arrotondato a 10 kg). */
const tonda = kg => Math.round(kg / 10) * 10;
export const peso = kg => { const r = tonda(kg); return r < 1000 ? `${f(r, 0)} kg` : `${f(r / 1000, 1)} t (${f(r, 0)} kg)`; };
const pesoBreve = kg => { const r = tonda(kg); return r < 1000 ? `${f(r, 0)} kg` : `${f(r / 1000, 1)} t`; };
const m3Riga = (nome, m3, tm3) => ({ nome, qta: Math.round(m3 * 100) / 100, um: 'm³', peso: peso(m3 * tm3 * 1000) });
const PSAB = { k: 'psab', l: 'Peso sabbia', um: 't/m³', def: '1,5' };
const MQ = { k: 'mq', l: 'Superficie', um: 'mq', conti: true };
const SACCO = { k: 'sacco', l: 'Sacco', um: 'kg', def: '25' };

/* campi: quello che scrivi ogni volta; rese: valori medi, modificabili, chiusi in «Rese e confezioni». */
export const CALCOLI = [
  { id: 'massetto', nome: 'Massetto pronto', desc: 'premiscelato sabbia e cemento, in sacchi', area: 'pavimento',
    campi: [MQ, { k: 'cm', l: 'Spessore', um: 'cm', def: '4' }],
    rese: [{ k: 'kgmqcm', l: 'Consumo per cm', um: 'kg/mq', def: '20' }, SACCO],
    fn: v => { const kg = v.mq * v.cm * v.kgmqcm; return { righe: [sacchi('Massetto pronto', kg, v.sacco)], dettaglio: `${f(v.mq * v.cm / 100, 2)} m³ di massetto` }; } },
  { id: 'massetto-trad', nome: 'Massetto tradizionale', desc: 'cemento e sabbia, impastato in cantiere', area: 'pavimento',
    campi: [MQ, { k: 'cm', l: 'Spessore', um: 'cm', def: '5' }],
    rese: [{ k: 'cem', l: 'Cemento per m³', um: 'kg', def: '300' }, { k: 'sab', l: 'Sabbia per m³', um: 'm³', def: '1' }, SACCO, ...BET, { k: 'acqua', l: 'Acqua per m³', um: 'litri', def: '110' }, PSAB],
    fn: v => { const m3 = v.mq * v.cm / 100; return { righe: [sacchi('Cemento', m3 * v.cem, v.sacco), m3Riga('Sabbia', m3 * v.sab, v.psab)], dettaglio: `${f(m3)} m³ di massetto, circa ${pesoBreve(m3 * 2000)} · impasto umido, non bagnato`, betonata: betonata(v, m3, [['Sabbia', v.sab]]) }; } },
  { id: 'autolivellante', nome: 'Autolivellante', desc: 'lisciatura del sottofondo', area: 'pavimento',
    campi: [MQ, { k: 'mm', l: 'Spessore', um: 'mm', def: '5' }],
    rese: [{ k: 'kgmqmm', l: 'Consumo per mm', um: 'kg/mq', def: '1,6' }, SACCO],
    fn: v => { const kg = v.mq * v.mm * v.kgmqmm; return { righe: [sacchi('Autolivellante', kg, v.sacco)], dettaglio: '' }; } },
  { id: 'calcestruzzo', nome: 'Calcestruzzo', desc: 'getto fatto in betoniera', area: 'pavimento',
    campi: [MQ, { k: 'cm', l: 'Spessore', um: 'cm', def: '10' }],
    rese: [{ k: 'cem', l: 'Cemento per m³', um: 'kg', def: '300' }, { k: 'sab', l: 'Sabbia per m³', um: 'm³', def: '0,4' }, { k: 'ghi', l: 'Ghiaia per m³', um: 'm³', def: '0,8' }, SACCO, ...BET, { k: 'acqua', l: 'Acqua per m³', um: 'litri', def: '170' }, PSAB, { k: 'pghi', l: 'Peso ghiaia', um: 't/m³', def: '1,6' }],
    fn: v => { const m3 = v.mq * v.cm / 100;
      return { righe: [sacchi('Cemento', m3 * v.cem, v.sacco), m3Riga('Sabbia', m3 * v.sab, v.psab), m3Riga('Ghiaia', m3 * v.ghi, v.pghi)],
        dettaglio: `${f(m3)} m³ di calcestruzzo, circa ${pesoBreve(m3 * 2400)}` + (m3 > 2 ? ' · oltre 2 m³ conviene farlo arrivare dalla centrale' : ''),
        betonata: betonata(v, m3, [['Sabbia', v.sab], ['Ghiaia', v.ghi]]) }; } },
  { id: 'intonaco', nome: 'Intonaco', desc: 'premiscelato in sacchi, togli porte e finestre', area: 'pareti',
    campi: [MQ, { k: 'cm', l: 'Spessore', um: 'cm', def: '1,5' }],
    rese: [{ k: 'kgmqcm', l: 'Consumo per cm', um: 'kg/mq', def: '14' }, SACCO],
    fn: v => { const kg = v.mq * v.cm * v.kgmqcm; return { righe: [sacchi('Intonaco', kg, v.sacco)], dettaglio: '' }; } },
  { id: 'rasatura', nome: 'Rasatura', desc: 'rasante su intonaco o cartongesso', area: 'pareti',
    campi: [MQ, { k: 'mm', l: 'Spessore totale', um: 'mm', def: '2' }],
    rese: [{ k: 'kgmqmm', l: 'Consumo per mm', um: 'kg/mq', def: '1,4' }, SACCO],
    fn: v => { const kg = v.mq * v.mm * v.kgmqmm; return { righe: [sacchi('Rasante', kg, v.sacco)], dettaglio: '' }; } },
  { id: 'pittura', nome: 'Pittura', desc: 'idropittura per pareti e soffitti', area: 'pareti+soffitto',
    campi: [MQ, { k: 'mani', l: 'Mani', um: '', def: '2' }],
    rese: [{ k: 'resa', l: 'Resa per mano', um: 'mq/l', def: '9' }, { k: 'secchio', l: 'Secchio', um: 'l', def: '14' }],
    fn: v => { const l = su(v.mq * v.mani / v.resa), s = su(l / v.secchio);
      return { righe: [{ nome: 'Idropittura', qta: l, um: 'litri', nota: `${s} ${s === 1 ? 'secchio' : 'secchi'} da ${f(v.secchio)} l` }], dettaglio: `${f(v.mq)} mq × ${f(v.mani)} mani` }; } },
  { id: 'piastrelle', nome: 'Piastrelle', desc: 'pavimento o rivestimento, a scatole', area: 'pavimento',
    campi: [MQ, { k: 'sfrido', l: 'Sfrido', um: '%', def: '10' }, { k: 'scatola', l: 'Mq per scatola', um: 'mq', def: '1,44' }],
    rese: [],
    fn: v => { const mq = v.mq * (1 + v.sfrido / 100), sc = su(mq / v.scatola);
      return { righe: [{ nome: 'Piastrelle', qta: sc, um: sc === 1 ? 'scatola' : 'scatole' }], dettaglio: `${f(sc * v.scatola)} mq in tutto (servono ${f(mq)} mq) · posa in diagonale: sfrido 15%` }; } },
  { id: 'colla', nome: 'Colla per piastrelle', desc: '3 kg/mq formati piccoli, 5-6 grandi formati', area: 'pavimento',
    campi: [MQ, { k: 'kgmq', l: 'Consumo', um: 'kg/mq', def: '4' }],
    rese: [SACCO],
    fn: v => { const kg = v.mq * v.kgmq; return { righe: [sacchi('Colla', kg, v.sacco)], dettaglio: '' }; } },
  { id: 'fughe', nome: 'Stucco per fughe', desc: 'dipende da formato, spessore e fuga', area: 'pavimento',
    campi: [MQ, { k: 'a', l: 'Piastrella lato A', um: 'cm', def: '30' }, { k: 'b', l: 'Piastrella lato B', um: 'cm', def: '60' }, { k: 'sp', l: 'Spessore piastrella', um: 'mm', def: '9' }, { k: 'fuga', l: 'Larghezza fuga', um: 'mm', def: '3' }],
    rese: [{ k: 'ps', l: 'Peso specifico', um: 'kg/dm³', def: '1,6' }, { k: 'conf', l: 'Confezione', um: 'kg', def: '5' }],
    fn: v => { const A = v.a * 10, B = v.b * 10, kgmq = (A + B) / (A * B) * v.sp * v.fuga * v.ps, kg = kgmq * v.mq;
      return { righe: [{ nome: 'Stucco per fughe', qta: su(kg / v.conf), um: `confezioni da ${f(v.conf)} kg` }], dettaglio: `${f(kg, 1)} kg (${f(kgmq, 3)} kg/mq)` }; } },
  { id: 'muratura', nome: 'Muratura', desc: 'mattoni o blocchi al mq, con giunto e sfrido', area: 'pareti',
    campi: [MQ, { k: 'l', l: 'Lunghezza blocco', um: 'cm', def: '25' }, { k: 'h', l: 'Altezza blocco', um: 'cm', def: '25' }],
    rese: [{ k: 'g', l: 'Giunto di malta', um: 'cm', def: '1' }, { k: 'sfrido', l: 'Sfrido', um: '%', def: '5' }],
    fn: v => { const pzmq = 10000 / ((v.l + v.g) * (v.h + v.g)), pz = su(v.mq * pzmq * (1 + v.sfrido / 100));
      return { righe: [{ nome: 'Blocchi', qta: pz, um: 'pezzi' }], dettaglio: `${f(pzmq, 1)} pezzi al mq` }; } },
  { id: 'cartongesso', nome: 'Cartongesso', desc: 'lastre per pareti, contropareti e soffitti', area: 'pareti',
    campi: [MQ, { k: 'lati', l: 'Lati da chiudere', um: '', def: '2' }],
    rese: [{ k: 'lastra', l: 'Lastra (120×300)', um: 'mq', def: '3,6' }, { k: 'sfrido', l: 'Sfrido', um: '%', def: '10' }],
    fn: v => { const mq = v.mq * v.lati * (1 + v.sfrido / 100);
      return { righe: [{ nome: 'Lastre', qta: su(mq / v.lastra), um: `lastre da ${f(v.lastra)} mq` }], dettaglio: `${f(mq)} mq di lastre · controparete o soffitto: 1 lato` }; } },
  { id: 'cappotto', nome: 'Cappotto', desc: 'pannelli, collante e rasante, tasselli, rete', area: 'pareti',
    campi: [MQ],
    rese: [{ k: 'pannello', l: 'Pannello (100×50)', um: 'mq', def: '0,5' }, { k: 'sfrido', l: 'Sfrido pannelli', um: '%', def: '5' }, { k: 'kgmq', l: 'Collante e rasante', um: 'kg/mq', def: '9' }, SACCO, { k: 'tass', l: 'Tasselli', um: 'al mq', def: '6' }, { k: 'rotolo', l: 'Rotolo di rete', um: 'mq', def: '50' }],
    fn: v => ({ righe: [
      { nome: 'Pannelli', qta: su(v.mq * (1 + v.sfrido / 100) / v.pannello), um: 'pezzi' },
      sacchi('Collante e rasante', v.mq * v.kgmq, v.sacco),
      { nome: 'Tasselli', qta: su(v.mq * v.tass), um: 'pezzi' },
      { nome: 'Rete', qta: su(v.mq * 1.1 / v.rotolo), um: `rotoli da ${f(v.rotolo)} mq` }], dettaglio: `${f(v.mq)} mq di facciata` }) }
];

export const calcoloDa = id => CALCOLI.find(c => c.id === id) || CALCOLI[0];
export const campiDi = c => [...c.campi, ...c.rese];

/** I valori di partenza di un calcolo (superficie vuota). */
export function valoriIniziali(id) {
  const o = {}; for (const k of campiDi(calcoloDa(id))) o[k.k] = k.def || ''; return o;
}

/** Risultato: righe da comprare, una riga di dettaglio e i campi che mancano (vuoti o zero). */
export function calcola(id, valori = {}) {
  const c = calcoloDa(id), v = {}, manca = [];
  for (const k of campiDi(c)) {
    const raw = valori[k.k] ?? k.def ?? '';
    v[k.k] = pos(raw);
    if (!v[k.k]) manca.push(k.l);
  }
  if (manca.length) return { righe: [], dettaglio: '', manca };
  return { ...c.fn(v), manca };
}

/** Il messaggio da mandare al fornitore. Vuoto se mancano dati. */
export function testoCalcolo(id, valori = {}) {
  const c = calcoloDa(id), r = calcola(id, valori);
  if (!r.righe.length) return '';
  const dati = c.campi.map(k => { const n = pos(valori[k.k] ?? k.def); return k.k === 'mq' ? `${f(n)} mq` : `${k.l.toLowerCase()} ${f(n)}${k.um ? ' ' + k.um : ''}`; }).join(', ');
  const bet = r.betonata ? `\nIn betoniera: ${r.betonata.n} ${r.betonata.n === 1 ? 'betonata' : 'betonate'}, ognuna con ${r.betonata.righe.map(x => `${f(x.qta)} ${x.um} di ${x.nome.toLowerCase()}`).join(', ')}` : '';
  return `${c.nome}: ${dati}\n` + r.righe.map(x => `• ${x.nome}: ${f(x.qta)} ${x.um}${x.peso ? `, circa ${x.peso}` : ''}${x.nota ? ` (${x.nota})` : ''}`).join('\n') + bet + '\n(quantità indicative, con rese medie)';
}
