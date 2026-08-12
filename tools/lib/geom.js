'use strict';
/*
 * Küp geometrisi çekirdeği.
 *
 * Buradaki tüm "doğru cevap" ve "çeldirici" kararları hesapla verilir:
 *  - Bir açınımın küp oluşturup oluşturmadığı, küpü ızgara üzerinde YUVARLAYARAK
 *    (rolling cube) test edilir: 6 hücrenin altına gelen 6 küp yüzü birbirinden
 *    farklıysa açınım geçerlidir.
 *  - Bir küpün "önden/üstten/sağdan" görünen üçlüsünün gerçekten mümkün olup
 *    olmadığı, küpün 24 dönme durumunun tamamı denenerek doğrulanır.
 */

// ---------------------------------------------------------------- rastgelelik
// Deterministik PRNG (mulberry32) — içerik her üretimde aynı çıksın diye.
function makeRng(seed) {
  let a = seed >>> 0;
  const rnd = () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  rnd.int = (n) => Math.floor(rnd() * n);
  rnd.pick = (arr) => arr[rnd.int(arr.length)];
  rnd.shuffle = (arr) => {
    const a2 = arr.slice();
    for (let i = a2.length - 1; i > 0; i--) {
      const j = rnd.int(i + 1);
      [a2[i], a2[j]] = [a2[j], a2[i]];
    }
    return a2;
  };
  return rnd;
}

// ------------------------------------------------------------ küp yuvarlanışı
// Yönelim: {D,U,N,S,E,W} -> o yönde duran küp yüzünün kimliği.
const IDENTITY = { D: 'D', U: 'U', N: 'N', S: 'S', E: 'E', W: 'W' };

const ROLL = {
  // +x yönüne yuvarlanınca doğudaki yüz alta iner.
  E: (o) => ({ D: o.E, E: o.U, U: o.W, W: o.D, N: o.N, S: o.S }),
  W: (o) => ({ D: o.W, W: o.U, U: o.E, E: o.D, N: o.N, S: o.S }),
  N: (o) => ({ D: o.N, N: o.U, U: o.S, S: o.D, E: o.E, W: o.W }),
  S: (o) => ({ D: o.S, S: o.U, U: o.N, N: o.D, E: o.E, W: o.W }),
};

const STEP = { E: [1, 0], W: [-1, 0], N: [0, 1], S: [0, -1] };

const key = (x, y) => `${x},${y}`;

/**
 * Açınımı katlar.
 * @param cells [[x,y], ...] bitişik hücreler
 * @returns {ok, faceOf: Map "x,y" -> küp yüzü kimliği, reason}
 */
function foldNet(cells) {
  if (cells.length !== 6) return { ok: false, reason: 'hücre sayısı 6 değil' };
  const set = new Set(cells.map(([x, y]) => key(x, y)));
  if (set.size !== 6) return { ok: false, reason: 'tekrar eden hücre' };

  const faceOf = new Map();
  const start = cells[0];
  const queue = [{ pos: start, ori: IDENTITY }];
  faceOf.set(key(start[0], start[1]), IDENTITY.D);
  const seen = new Set([key(start[0], start[1])]);

  while (queue.length) {
    const { pos, ori } = queue.shift();
    for (const dir of ['E', 'W', 'N', 'S']) {
      const nx = pos[0] + STEP[dir][0];
      const ny = pos[1] + STEP[dir][1];
      const k = key(nx, ny);
      if (!set.has(k) || seen.has(k)) continue;
      const nori = ROLL[dir](ori);
      seen.add(k);
      faceOf.set(k, nori.D);
      queue.push({ pos: [nx, ny], ori: nori });
    }
  }

  if (seen.size !== 6) return { ok: false, reason: 'açınım bitişik değil' };
  const distinct = new Set(faceOf.values());
  if (distinct.size !== 6) return { ok: false, reason: 'yüzler üst üste biniyor' };
  return { ok: true, faceOf };
}

// ------------------------------------------------------- 24 dönme durumu
function orientations() {
  const out = [];
  const seen = new Set();
  const enc = (o) => `${o.D}${o.U}${o.N}${o.S}${o.E}${o.W}`;
  const stack = [IDENTITY];
  seen.add(enc(IDENTITY));
  out.push(IDENTITY);
  while (stack.length) {
    const o = stack.pop();
    for (const dir of ['E', 'N', 'W', 'S']) {
      const n = ROLL[dir](o);
      const e = enc(n);
      if (seen.has(e)) continue;
      seen.add(e);
      out.push(n);
      stack.push(n);
    }
  }
  return out;
}
const ORIENTATIONS = orientations();

const OPPOSITE = { D: 'U', U: 'D', N: 'S', S: 'N', E: 'W', W: 'E' };

/**
 * (ön, üst, sağ) üçlüsü bu küp için gerçekten mümkün mü?
 * @param faceSymbols {D:'🍎', U:'🌟', ...} yüz kimliği -> sembol
 * @param triple {front, top, right} semboller
 */
function tripleIsPossible(faceSymbols, triple) {
  return ORIENTATIONS.some(
    (o) =>
      faceSymbols[o.S] === triple.front &&
      faceSymbols[o.U] === triple.top &&
      faceSymbols[o.E] === triple.right
  );
}

/** Açınımdan küp yüz haritası: {D:'🍎',...} */
function symbolsFromNet(cells, symbols) {
  const f = foldNet(cells);
  if (!f.ok) return null;
  const map = {};
  cells.forEach(([x, y], i) => {
    map[f.faceOf.get(key(x, y))] = symbols[i];
  });
  return map;
}

// ------------------------------------------------------ heksomino üretimi
function normalize(cells) {
  const minX = Math.min(...cells.map((c) => c[0]));
  const minY = Math.min(...cells.map((c) => c[1]));
  return cells
    .map(([x, y]) => [x - minX, y - minY])
    .sort((a, b) => a[1] - b[1] || a[0] - b[0]);
}
const canon = (cells) => normalize(cells).map((c) => c.join(',')).join(' ');

const SYMS = [
  ([x, y]) => [x, y],
  ([x, y]) => [-x, y],
  ([x, y]) => [x, -y],
  ([x, y]) => [-x, -y],
  ([x, y]) => [y, x],
  ([x, y]) => [-y, x],
  ([x, y]) => [y, -x],
  ([x, y]) => [-y, -x],
];

function freeCanon(cells) {
  return SYMS.map((f) => canon(cells.map(f))).sort()[0];
}

/** Tüm serbest heksominolar (6 hücreli poliominolar) — 35 adet. */
function hexominoes() {
  let shapes = [[[0, 0]]];
  for (let size = 1; size < 6; size++) {
    const next = new Map();
    for (const s of shapes) {
      const set = new Set(s.map(([x, y]) => key(x, y)));
      for (const [x, y] of s) {
        for (const [dx, dy] of Object.values(STEP)) {
          const nx = x + dx;
          const ny = y + dy;
          if (set.has(key(nx, ny))) continue;
          const cand = s.concat([[nx, ny]]);
          next.set(canon(cand), normalize(cand));
        }
      }
    }
    shapes = [...next.values()];
  }
  const free = new Map();
  for (const s of shapes) free.set(freeCanon(s), s);
  return [...free.values()];
}

/** Küp oluşturan 11 açınım + oluşturmayan 24 açınım. */
function classifyHexominoes() {
  const valid = [];
  const invalid = [];
  for (const s of hexominoes()) (foldNet(s).ok ? valid : invalid).push(s);
  return { valid, invalid };
}

/** Bir açınımı 8 simetriden biriyle döndür/aynala (görsel çeşitlilik için). */
function transformNet(cells, symIndex) {
  return normalize(cells.map(SYMS[symIndex % 8]));
}

module.exports = {
  makeRng,
  foldNet,
  ORIENTATIONS,
  OPPOSITE,
  tripleIsPossible,
  symbolsFromNet,
  hexominoes,
  classifyHexominoes,
  transformNet,
  normalize,
  canon,
  freeCanon,
  key,
};
