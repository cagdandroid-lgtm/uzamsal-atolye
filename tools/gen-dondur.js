'use strict';
/* İstasyon 2 — Döndür Bakalım görevleri (görünüş bulma + temas yüzü sayma). */

const V = require('./lib/voxel');

const VIEW_TR = { top: 'ÜSTTEN', front: 'ÖNDEN', right: 'SAĞDAN' };

const SHAPE = {
  e: { box: { w: 3, d: 3, h: 2 }, count: 5, spin: 'y' },
  i: { box: { w: 3, d: 3, h: 3 }, count: 7, spin: 'xy' },
  c: { box: { w: 4, d: 4, h: 3 }, count: 9, spin: 'xy' },
};

function viewTask(rng, tier, id) {
  const cfg = SHAPE[tier[0]];
  const cells = V.randomStructure(rng, { ...cfg.box, count: cfg.count });
  const view = rng.pick(['top', 'front', 'right']);
  const correct = V.project(cells, view, cfg.box);

  const options = [{ ...correct, ok: true }];
  const seen = new Set([V.gridKey(correct)]);

  // Önce "başka bir yönden bakış" çeldiricisi — en öğretici yanlış cevap.
  for (const other of ['top', 'front', 'right']) {
    if (other === view || options.length >= 4) continue;
    const p = V.project(cells, other, cfg.box);
    if (seen.has(V.gridKey(p))) continue;
    seen.add(V.gridKey(p));
    options.push({ ...p, ok: false });
  }
  // Kalanlar: doğru görünüşten 1-2 hücre farklı ızgaralar.
  for (let guard = 0; guard < 300 && options.length < 4; guard++) {
    const m = V.mutateGrid(rng, correct, rng() < 0.6 ? 1 : 2);
    if (!m || seen.has(V.gridKey(m))) continue;
    seen.add(V.gridKey(m));
    options.push({ ...m, ok: false });
  }
  if (options.length !== 4) throw new Error('görünüş çeldiricisi üretilemedi');

  const opts = rng.shuffle(options);
  return {
    id,
    station: 'dondur',
    kind: 'view',
    tier,
    timeLimit: tier[0] === 'e' ? 45 : 50,
    prompt: `Bu yapının ${VIEW_TR[view]} görünüşü hangisi?`,
    hint: 'Yapı yavaşça dönüyor; sürükleyerek de çevirebilirsin.',
    structure: { cells, box: cfg.box, spin: cfg.spin, view },
    options: opts.map((o) => ({ type: 'grid', cols: o.cols, rows: o.rows, grid: o.grid })),
    answer: opts.findIndex((o) => o.ok),
    explain: `${VIEW_TR[view]} bakınca üst üste gelen küpler tek kare gibi görünür.`,
  };
}

function hiddenTask(rng, tier, id) {
  const cfg = SHAPE[tier[0]];
  const cells = V.randomStructure(rng, { ...cfg.box, count: cfg.count });
  const hidden = V.hiddenFaceCount(cells);
  const set = new Set([hidden]);
  const wrong = [];
  const deltas = [2, -2, 4, -4, 6];
  for (const d of deltas) {
    if (wrong.length >= 3) break;
    const v = hidden + d;
    if (v <= 0 || set.has(v)) continue;
    set.add(v);
    wrong.push(v);
  }
  const opts = rng.shuffle([{ v: hidden, ok: true }, ...wrong.map((v) => ({ v, ok: false }))]);
  return {
    id,
    station: 'dondur',
    kind: 'hidden',
    tier,
    timeLimit: 60,
    prompt: 'Bu yapıda kaç küp yüzü birbirine yapışıktır (yani dışarıdan hiç görünmez)?',
    hint: 'Birbirine değen her küp çifti 2 yüz gizler.',
    structure: { cells, box: cfg.box, spin: cfg.spin },
    options: opts.map((o) => ({ type: 'number', value: o.v })),
    answer: opts.findIndex((o) => o.ok),
    explain: `Temas eden her küp çifti 2 yüz gizler; bu yapıda toplam ${hidden} yüz görünmez.`,
  };
}

function build(rng, tier) {
  const tasks = [];
  const id = (i) => `dondur-${tier}-${i + 1}`;
  const hiddenCount = tier[0] === 'c' ? 4 : 0;
  for (let i = 0; i < 12 - hiddenCount; i++) tasks.push(viewTask(rng, tier, id(i)));
  for (let i = 12 - hiddenCount; i < 12; i++) tasks.push(hiddenTask(rng, tier, id(i)));
  return tasks;
}

module.exports = { build };
