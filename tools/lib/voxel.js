'use strict';
/*
 * Blok (voksel) yapıları ve izdüşümleri.
 * Eksen sözleşmesi:  x = sağa, y = derinlik (uzaklaşan yön), z = yukarı.
 *  - üstten görünüm : sütun = x (sol→sağ), satır = y (uzak→yakın)
 *  - önden görünüm  : sütun = x (sol→sağ), satır = z (yukarı→aşağı)
 *  - sağdan görünüm : sütun = y (sol→sağ), satır = z (yukarı→aşağı)
 */

const k3 = (x, y, z) => `${x},${y},${z}`;

/** Yerçekimine uyan (altı boşta durmayan) bağlantılı yapı üret. */
function randomStructure(rng, { w, d, h, count }) {
  for (let attempt = 0; attempt < 500; attempt++) {
    const set = new Set();
    const cells = [];
    const add = (x, y, z) => {
      set.add(k3(x, y, z));
      cells.push([x, y, z]);
    };
    add(rng.int(w), rng.int(d), 0);
    let guard = 0;
    while (cells.length < count && guard++ < 400) {
      const [bx, by, bz] = cells[rng.int(cells.length)];
      const dir = rng.pick([
        [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1],
      ]);
      const x = bx + dir[0];
      const y = by + dir[1];
      const z = bz + dir[2];
      if (x < 0 || y < 0 || z < 0 || x >= w || y >= d || z >= h) continue;
      if (set.has(k3(x, y, z))) continue;
      if (z > 0 && !set.has(k3(x, y, z - 1))) continue; // havada durmasın
      add(x, y, z);
    }
    if (cells.length === count) return cells.sort(cmpCell);
  }
  throw new Error('yapı üretilemedi');
}

const cmpCell = (a, b) => a[2] - b[2] || a[1] - b[1] || a[0] - b[0];

/** Yapının izdüşümü: {w,h,grid:[[0/1,...],...]} */
function project(cells, view, box) {
  const { w, d, h } = box;
  let cols;
  let rows;
  let at;
  if (view === 'top') {
    cols = w; rows = d;
    at = ([x, y]) => [x, d - 1 - y];
  } else if (view === 'front') {
    cols = w; rows = h;
    at = ([x, , z]) => [x, h - 1 - z];
  } else {
    cols = d; rows = h;
    at = ([, y, z]) => [y, h - 1 - z];
  }
  const grid = Array.from({ length: rows }, () => new Array(cols).fill(0));
  for (const c of cells) {
    const [col, row] = at(c);
    grid[row][col] = 1;
  }
  return trim({ cols, rows, grid });
}

/** Boş kenar satır/sütunları at — görünüm ızgarası sıkı olsun. */
function trim(p) {
  let { grid } = p;
  while (grid.length && grid[0].every((v) => !v)) grid = grid.slice(1);
  while (grid.length && grid[grid.length - 1].every((v) => !v)) grid = grid.slice(0, -1);
  const colFilled = (i) => grid.some((r) => r[i]);
  let left = 0;
  let right = grid[0].length - 1;
  while (left < right && !colFilled(left)) left++;
  while (right > left && !colFilled(right)) right--;
  grid = grid.map((r) => r.slice(left, right + 1));
  return { cols: grid[0].length, rows: grid.length, grid };
}

const gridKey = (p) => p.grid.map((r) => r.join('')).join('/');

/** Izgarayı n hücre değiştirerek çeldirici üret. */
function mutateGrid(rng, p, flips) {
  for (let attempt = 0; attempt < 200; attempt++) {
    const grid = p.grid.map((r) => r.slice());
    for (let i = 0; i < flips; i++) {
      const r = rng.int(grid.length);
      const c = rng.int(grid[0].length);
      grid[r][c] = grid[r][c] ? 0 : 1;
    }
    if (!grid.some((r) => r.some((v) => v))) continue;
    const out = trim({ cols: grid[0].length, rows: grid.length, grid });
    if (gridKey(out) !== gridKey(p)) return out;
  }
  return null;
}

/** Birbirine yapışık (görünmez) yüz sayısı = 2 × temas eden küp çifti. */
function hiddenFaceCount(cells) {
  const set = new Set(cells.map((c) => k3(...c)));
  let contacts = 0;
  for (const [x, y, z] of cells) {
    if (set.has(k3(x + 1, y, z))) contacts++;
    if (set.has(k3(x, y + 1, z))) contacts++;
    if (set.has(k3(x, y, z + 1))) contacts++;
  }
  return contacts * 2;
}

function boundingBox(cells) {
  const m = (i, f) => f(...cells.map((c) => c[i]));
  return {
    w: m(0, Math.max) + 1,
    d: m(1, Math.max) + 1,
    h: m(2, Math.max) + 1,
  };
}

module.exports = { randomStructure, project, mutateGrid, hiddenFaceCount, gridKey, boundingBox, cmpCell, k3 };
