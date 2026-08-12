'use strict';
/* İstasyon 1 — Açınım Avcısı görevleri. */

const G = require('./lib/geom');
const { setFor } = require('./lib/symbols');

const { valid: VALID_NETS, invalid: INVALID_NETS } = G.classifyHexominoes();

// 1-4-1 ailesi (klasik haç benzeri açınımlar) küçük yaş için en okunaklı olanlar:
// dört hücrelik düz bir sıra + iki yanda birer hücre.
function isRowFamily(cells) {
  const rows = new Map();
  for (const [x, y] of cells) rows.set(y, (rows.get(y) || 0) + 1);
  return [...rows.values()].includes(4) && rows.size === 3;
}
const EASY_NETS = VALID_NETS.filter(isRowFamily);

function netPayload(cells, syms) {
  const n = G.normalize(cells);
  return {
    w: Math.max(...n.map((c) => c[0])) + 1,
    h: Math.max(...n.map((c) => c[1])) + 1,
    cells: n,
    faces: n.map((_, i) => syms[i]),
  };
}

/** Açınımdaki i. hücrenin sembolü -> küp yüz kimliği haritası. */
function cubeSymbols(cells, syms) {
  const n = G.normalize(cells);
  return G.symbolsFromNet(n, syms);
}

const tripleOf = (fs, o) => ({ front: fs[o.S], top: fs[o.U], right: fs[o.E] });
const tKey = (t) => `${t.front.s}|${t.top.s}|${t.right.s}`;
const possible = (fs, t) =>
  G.tripleIsPossible(mapGlyph(fs), { front: t.front.s, top: t.top.s, right: t.right.s });

function mapGlyph(fs) {
  const out = {};
  for (const k of Object.keys(fs)) out[k] = fs[k].s;
  return out;
}

/** Doğru üçlüye karşı, HİÇBİR dönmeyle elde edilemeyen çeldiriciler. */
function makeTripleDistractors(rng, fs, correct, howMany) {
  const all = Object.values(fs);
  const out = [];
  const seen = new Set([tKey(correct)]);
  const candidates = [
    { front: correct.top, top: correct.front, right: correct.right }, // aynalanmış
    { front: correct.front, top: correct.right, right: correct.top },
    { front: correct.right, top: correct.top, right: correct.front },
  ];
  for (let i = 0; i < 400 && out.length < howMany; i++) {
    let cand;
    if (i < candidates.length) cand = candidates[i];
    else {
      const [a, b, c] = rng.shuffle(all).slice(0, 3);
      cand = { front: a, top: b, right: c };
    }
    const k = tKey(cand);
    if (seen.has(k)) continue;
    if (new Set([cand.front.s, cand.top.s, cand.right.s]).size !== 3) continue;
    if (possible(fs, cand)) continue; // ← matematiksel doğrulama
    seen.add(k);
    out.push(cand);
  }
  if (out.length < howMany) throw new Error('çeldirici üretilemedi (küp)');
  return out;
}

function cubePayload(t) {
  return { front: t.front, top: t.top, right: t.right };
}

/** Açınım -> Küp görevi */
function taskNetToCube(rng, tier, id, netCells) {
  const syms = rng.shuffle(setFor(tier));
  const cells = G.transformNet(netCells, rng.int(8));
  const fs = cubeSymbols(cells, syms);
  const correct = tripleOf(fs, G.ORIENTATIONS[rng.int(24)]);
  if (!possible(fs, correct)) throw new Error('doğru cevap tutarsız');
  const wrong = makeTripleDistractors(rng, fs, correct, 3);
  const opts = rng.shuffle([{ t: correct, ok: true }, ...wrong.map((t) => ({ t, ok: false }))]);
  return {
    id,
    station: 'acinim',
    kind: 'net2cube',
    tier,
    timeLimit: tier[0] === 'e' ? 50 : tier[0] === 'i' ? 45 : 55,
    prompt: 'Bu açınım katlanınca hangi küp oluşur?',
    hint: 'Küplerde ön, üst ve sağ yüzler görünüyor.',
    net: netPayload(cells, syms),
    options: opts.map((o) => ({ type: 'cube', cube: cubePayload(o.t) })),
    answer: opts.findIndex((o) => o.ok),
    explain: 'Açınım katlandığında bu üç yüz aynı köşede buluşur.',
  };
}

/** Küp -> Açınım görevi */
function taskCubeToNet(rng, tier, id, netCells, allowInvalidDistractor) {
  const syms = rng.shuffle(setFor(tier));
  const cells = G.transformNet(netCells, rng.int(8));
  const fs = cubeSymbols(cells, syms);
  const shown = tripleOf(fs, G.ORIENTATIONS[rng.int(24)]);

  const options = [{ type: 'net', net: netPayload(cells, syms), ok: true }];
  const usedShapes = new Set([G.freeCanon(cells)]);

  // Çeldirici 1..n: bu üçlüyü ÜRETEMEYEN açınımlar (hepsi tek tek doğrulanır).
  for (let guard = 0; guard < 600 && options.length < (allowInvalidDistractor ? 3 : 4); guard++) {
    const useOther = rng() < 0.5;
    const base = useOther ? G.transformNet(rng.pick(VALID_NETS), rng.int(8)) : cells;
    const s2 = rng.shuffle(syms);
    const fs2 = cubeSymbols(base, s2);
    if (!fs2) continue;
    if (possible(fs2, shown)) continue; // ← ikinci doğru cevap olmasın
    const payload = netPayload(base, s2);
    const dup = options.some((o) => JSON.stringify(o.net) === JSON.stringify(payload));
    if (dup) continue;
    usedShapes.add(G.freeCanon(base));
    options.push({ type: 'net', net: payload, ok: false });
  }
  if (allowInvalidDistractor) {
    const bad = G.transformNet(rng.pick(INVALID_NETS), rng.int(8));
    options.push({ type: 'net', net: netPayload(bad, rng.shuffle(syms)), ok: false });
  }
  if (options.length !== 4) throw new Error('çeldirici üretilemedi (açınım)');

  const opts = rng.shuffle(options);
  return {
    id,
    station: 'acinim',
    kind: 'cube2net',
    tier,
    timeLimit: tier[0] === 'e' ? 50 : tier[0] === 'i' ? 50 : 60,
    prompt: 'Bu küpü oluşturan açınım hangisi?',
    hint: 'Küpte ön, üst ve sağ yüzler görünüyor.',
    cube: cubePayload(shown),
    options: opts.map((o) => ({ type: 'net', net: o.net })),
    answer: opts.findIndex((o) => o.ok),
    explain: 'Yalnız bu açınım katlanınca üç yüz gösterilen gibi buluşur.',
  };
}

/** "Bu açınım küp OLUŞTURMAZ" görevi (yalnız c). */
function taskValidity(rng, tier, id, forcedGoods) {
  const syms = setFor(tier);
  const bad = G.transformNet(rng.pick(INVALID_NETS), rng.int(8));
  const source = forcedGoods && forcedGoods.length === 3 ? forcedGoods : rng.shuffle(VALID_NETS).slice(0, 3);
  const goods = source.map((n) => G.transformNet(n, rng.int(8)));
  if (G.foldNet(bad).ok) throw new Error('geçersiz sanılan açınım aslında geçerli');
  for (const g of goods) if (!G.foldNet(g).ok) throw new Error('geçerli sanılan açınım geçersiz');
  const opts = rng.shuffle([
    { net: netPayload(bad, rng.shuffle(syms)), ok: true },
    ...goods.map((g) => ({ net: netPayload(g, rng.shuffle(syms)), ok: false })),
  ]);
  return {
    id,
    station: 'acinim',
    kind: 'validity',
    tier,
    timeLimit: 60,
    prompt: 'Bu açınımlardan hangisi katlanınca küp OLUŞTURMAZ?',
    hint: 'Katlarken iki yüzün üst üste bindiği açınımı ara.',
    options: opts.map((o) => ({ type: 'net', net: o.net })),
    answer: opts.findIndex((o) => o.ok),
    explain: 'Bu açınım katlandığında iki yüz aynı yere denk gelir, bir yüz de açıkta kalır.',
  };
}

function build(rng, tier) {
  const t = tier[0];
  const tasks = [];
  const id = (i) => `acinim-${tier}-${i + 1}`;
  if (t === 'e') {
    const pool = rng.shuffle(EASY_NETS.length >= 4 ? EASY_NETS : VALID_NETS);
    for (let i = 0; i < 8; i++) tasks.push(taskNetToCube(rng, tier, id(i), pool[i % pool.length]));
    for (let i = 8; i < 12; i++) tasks.push(taskCubeToNet(rng, tier, id(i), pool[i % pool.length], false));
  } else if (t === 'i') {
    const pool = rng.shuffle(VALID_NETS);
    for (let i = 0; i < 6; i++) tasks.push(taskNetToCube(rng, tier, id(i), pool[i % pool.length]));
    for (let i = 6; i < 12; i++) tasks.push(taskCubeToNet(rng, tier, id(i), pool[i % pool.length], false));
  } else {
    // c: 11 açınımın TAMAMI kullanılır + geçersiz açınım çeldiricileri.
    const pool = rng.shuffle(VALID_NETS);
    for (let i = 0; i < 4; i++) tasks.push(taskNetToCube(rng, tier, id(i), pool[i]));
    for (let i = 4; i < 8; i++) tasks.push(taskCubeToNet(rng, tier, id(i), pool[i], true));
    // Kalan 3 açınım (pool[8..10]) ilk geçerlilik görevinde sahneye çıkar:
    // böylece c katmanında 11 açınımın hepsi en az bir kez görülür.
    tasks.push(taskValidity(rng, tier, id(8), pool.slice(8, 11)));
    for (let i = 9; i < 12; i++) tasks.push(taskValidity(rng, tier, id(i)));
  }
  return tasks;
}

module.exports = { build, VALID_NETS, INVALID_NETS };
