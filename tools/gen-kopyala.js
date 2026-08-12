'use strict';
/* İstasyon 3 — Kopyala görevleri (hedef dizilimi ızgarada yeniden inşa et). */

const V = require('./lib/voxel');

const SHAPE = {
  e: { box: { w: 4, d: 4, h: 1 }, count: 6, mode: '2d' },
  i: { box: { w: 3, d: 3, h: 2 }, count: 7, mode: 'iso' },
  c: { box: { w: 3, d: 3, h: 3 }, count: 9, mode: 'iso' },
};

function build(rng, tier) {
  const cfg = SHAPE[tier[0]];
  const tasks = [];
  const seen = new Set();
  for (let i = 0; i < 12; i++) {
    let cells;
    for (let guard = 0; guard < 200; guard++) {
      cells = V.randomStructure(rng, { ...cfg.box, count: cfg.count });
      const k = JSON.stringify(cells);
      if (!seen.has(k)) {
        seen.add(k);
        break;
      }
    }
    tasks.push({
      id: `kopyala-${tier}-${i + 1}`,
      station: 'kopyala',
      kind: 'build',
      tier,
      timeLimit: cfg.mode === '2d' ? 60 : cfg.box.h === 2 ? 75 : 90,
      prompt:
        cfg.mode === '2d'
          ? 'Soldaki hedefin AYNISINI sağdaki ızgaraya tıklayarak yap.'
          : 'Soldaki yapının AYNISINI sağdaki katlarda inşa et.',
      hint:
        cfg.mode === '2d'
          ? 'Dolu kareye tekrar tıklarsan silinir.'
          : 'Kat seçiciyle katlar arasında geçiş yap; bir küp ancak altı doluysa durabilir.',
      build: { box: cfg.box, mode: cfg.mode, cellCount: cells.length },
      target: cells,
      answer: null,
      explain: 'Hedefin her küpü doğru yerde olmalı.',
    });
  }
  return tasks;
}

module.exports = { build };
