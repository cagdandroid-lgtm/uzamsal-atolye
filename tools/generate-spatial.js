'use strict';
/*
 * data/spatial.json üreticisi.
 *
 *   npm run content
 *
 * Üretimden SONRA her görev, üreticiden bağımsız olarak yeniden doğrulanır:
 * açınımlar tekrar katlanır, görünüşler tekrar izdüşürülür, temas yüzleri
 * tekrar sayılır. Tek bir tutarsızlık bulunursa dosya YAZILMAZ.
 */

const fs = require('fs');
const path = require('path');
const G = require('./lib/geom');
const V = require('./lib/voxel');
const acinim = require('./gen-acinim');
const dondur = require('./gen-dondur');
const kopyala = require('./gen-kopyala');

const GROUPS = ['e', 'i', 'c'];
const SEEDS = { e: 20260812, i: 771103, c: 480915 };

const STAR_TASKS = {
  e: [
    { id: 'star-e-1', station: 'acinim', prompt: 'Bir küpün karşılıklı yüzleri hiç yan yana gelir mi? Bir cümleyle anlat.' },
    { id: 'star-e-2', station: 'kopyala', prompt: 'Yapıyı kurarken hangi sırayı izledin? Kısaca yaz.' },
  ],
  i: [
    { id: 'star-i-1', station: 'acinim', prompt: 'Bir açınımda karşılıklı yüzleri nasıl bulursun? Yönteminî bir cümleyle yaz.' },
    { id: 'star-i-2', station: 'dondur', prompt: 'Üstten ve önden görünüş aynı olan bir yapı çizilebilir mi? Neden?' },
    { id: 'star-i-3', station: 'kopyala', prompt: 'Aynı üstten görünüşü veren iki farklı yapı olabilir mi? Açıkla.' },
  ],
  c: [
    { id: 'star-c-1', station: 'acinim', prompt: 'Neden tam olarak 11 farklı küp açınımı var? Nasıl emin olabiliriz?' },
    { id: 'star-c-2', station: 'acinim', prompt: 'Bir açınımın küp oluşturmadığını katlamadan nasıl anlarsın?' },
    { id: 'star-c-3', station: 'dondur', prompt: 'n küplü bir yapıda görünen yüz sayısının formülünü yaz ve gerekçelendir.' },
    { id: 'star-c-4', station: 'kopyala', prompt: 'Üç görünüşü (üst-ön-sağ) verilen bir yapı her zaman tek midir? Stratejini yaz.' },
  ],
};

const STATIONS = [
  { id: 'acinim', name: 'Açınım Avcısı', emoji: '📦', desc: 'Açınımı katla, küpü bul.', chc: ['Gv', 'Gf'] },
  { id: 'dondur', name: 'Döndür Bakalım', emoji: '🔄', desc: 'Yapıya farklı yönlerden bak.', chc: ['Gv', 'Gs'] },
  { id: 'kopyala', name: 'Kopyala', emoji: '🧱', desc: 'Hedef yapının aynısını inşa et.', chc: ['Gv', 'Gsm'] },
];

/*
 * Görev türü → ölçme etiketleri.
 *   chc      : CHC geniş yetenek alanları (birincil önce). Öğrenciye ASLA gösterilmez;
 *              yalnız öğretmen paneli ve CSV olay kaydı için vardır.
 *   kategori : Öğrenci raporundaki "kategori bazlı doğruluk" dökümünün satır adı.
 * Her görev bu tablodan damgalanır (aşağıda stampMeta), ayrıca tablo dosyaya
 * `taskMeta` olarak yazılır ki sunucu tarafında yedek çözüm olarak kullanılabilsin.
 */
const TASK_META = {
  net2cube: { chc: ['Gv', 'Gf'], kategori: 'Açınım → Küp' },
  cube2net: { chc: ['Gv', 'Gf'], kategori: 'Küp → Açınım' },
  validity: { chc: ['Gv', 'Gf'], kategori: 'Geçerli Açınım' },
  view: { chc: ['Gv', 'Gs'], kategori: 'Görünüş Bulma' },
  hidden: { chc: ['Gv', 'Gq'], kategori: 'Gizli Yüz Sayma' },
  build: { chc: ['Gv', 'Gsm'], kategori: 'Yapı Kopyalama' },
  star: { chc: ['Gf', 'Gc'], kategori: 'Derinlik Görevi' },
};

/** Göreve chc/kategori damgası basar (ölçme standardı: her görev etiketlenir). */
function stampMeta(task, kind) {
  const m = TASK_META[kind || task.kind];
  assert(m, `${task.id}: bilinmeyen görev türü "${kind || task.kind}" — TASK_META eksik`);
  task.chc = m.chc.slice();
  task.kategori = m.kategori;
  return task;
}

// ------------------------------------------------------------- doğrulamalar
let checks = 0;
function assert(cond, msg) {
  checks++;
  if (!cond) throw new Error('DOĞRULAMA HATASI: ' + msg);
}

function symbolsOfNetPayload(net) {
  return G.symbolsFromNet(net.cells, net.faces.map((f) => f.s));
}
const asTriple = (cube) => ({ front: cube.front.s, top: cube.top.s, right: cube.right.s });

function verifyAcinim(t) {
  assert(t.options.length === 4, `${t.id}: 4 seçenek olmalı`);
  assert(t.answer >= 0 && t.answer < 4, `${t.id}: cevap indeksi geçersiz`);

  if (t.kind === 'net2cube') {
    const fs = symbolsOfNetPayload(t.net);
    assert(fs, `${t.id}: açınım katlanamıyor`);
    t.options.forEach((o, i) => {
      const ok = G.tripleIsPossible(fs, asTriple(o.cube));
      assert(ok === (i === t.answer), `${t.id}: ${i}. seçenek yanlış sınıflanmış`);
    });
  } else if (t.kind === 'cube2net') {
    const triple = asTriple(t.cube);
    t.options.forEach((o, i) => {
      const fs = symbolsOfNetPayload(o.net);
      const ok = !!fs && G.tripleIsPossible(fs, triple);
      assert(ok === (i === t.answer), `${t.id}: ${i}. seçenek yanlış sınıflanmış`);
    });
  } else if (t.kind === 'validity') {
    t.options.forEach((o, i) => {
      const folds = G.foldNet(o.net.cells).ok;
      assert(folds === (i !== t.answer), `${t.id}: ${i}. seçeneğin geçerliliği yanlış`);
    });
  } else {
    assert(false, `${t.id}: bilinmeyen tür ${t.kind}`);
  }
  for (const o of t.options) {
    if (o.net) assert(o.net.cells.length === 6, `${t.id}: açınım 6 hücre değil`);
  }
}

function verifyDondur(t) {
  assert(t.options.length === 4 && t.answer >= 0 && t.answer < 4, `${t.id}: seçenekler bozuk`);
  const { cells, box } = t.structure;
  for (const [x, y, z] of cells) {
    assert(x >= 0 && x < box.w && y >= 0 && y < box.d && z >= 0 && z < box.h, `${t.id}: küp kutu dışında`);
  }
  if (t.kind === 'view') {
    const p = V.project(cells, t.structure.view, box);
    const correct = t.options[t.answer];
    assert(V.gridKey(p) === V.gridKey(correct), `${t.id}: doğru görünüş uyuşmuyor`);
    const keys = t.options.map(V.gridKey);
    assert(new Set(keys).size === 4, `${t.id}: seçenekler birbirinin aynısı`);
  } else if (t.kind === 'hidden') {
    assert(t.options[t.answer].value === V.hiddenFaceCount(cells), `${t.id}: temas yüzü sayısı yanlış`);
    assert(new Set(t.options.map((o) => o.value)).size === 4, `${t.id}: sayılar tekrar ediyor`);
  }
}

function verifyKopyala(t) {
  const { box } = t.build;
  assert(t.target.length === t.build.cellCount, `${t.id}: küp sayısı uyuşmuyor`);
  const set = new Set(t.target.map((c) => c.join(',')));
  assert(set.size === t.target.length, `${t.id}: tekrar eden küp`);
  for (const [x, y, z] of t.target) {
    assert(x >= 0 && x < box.w && y >= 0 && y < box.d && z >= 0 && z < box.h, `${t.id}: küp kutu dışında`);
    assert(z === 0 || set.has([x, y, z - 1].join(',')), `${t.id}: havada duran küp`);
  }
}

// ------------------------------------------------------------------ üretim
function buildGroup(group) {
  const rng = G.makeRng(SEEDS[group]);
  const tasks = {
    acinim: acinim.build(rng, group),
    dondur: dondur.build(rng, group),
    kopyala: kopyala.build(rng, group),
  };
  for (const st of Object.keys(tasks)) {
    assert(tasks[st].length === 12, `${group}/${st}: 12 görev olmalı`);
    const ids = new Set(tasks[st].map((t) => t.id));
    assert(ids.size === 12, `${group}/${st}: görev kimlikleri tekrar ediyor`);
  }
  tasks.acinim.forEach(verifyAcinim);
  tasks.dondur.forEach(verifyDondur);
  tasks.kopyala.forEach(verifyKopyala);
  for (const st of Object.keys(tasks)) tasks[st].forEach((t) => stampMeta(t));
  const star = STAR_TASKS[group].map((t) => stampMeta({ ...t }, 'star'));
  return { grup: group, tasks, star };
}

function verifyNetCoverage(cTasks) {
  const seen = new Set();
  for (const t of cTasks) {
    const nets = [];
    if (t.net) nets.push(t.net);
    for (const o of t.options || []) if (o.net) nets.push(o.net);
    for (const n of nets) if (G.foldNet(n.cells).ok) seen.add(G.freeCanon(n.cells));
  }
  assert(seen.size === 11, `c katmanında 11 açınımın tamamı görünmeli (görünen: ${seen.size})`);
}

function main() {
  const out = {
    version: 1,
    olusturma: 'tools/generate-spatial.js (npm run content)',
    stations: STATIONS,
    // Ölçme etiketleri (CHC + rapor kategorisi) görev türü bazında.
    taskMeta: TASK_META,
    // Katman merdiveni: erken bitiren öğrenci bir üst katmandan içerik alır.
    ladder: { e: 'i', i: 'c', c: 'c' },
    groups: {},
  };
  for (const g of GROUPS) out.groups[g] = buildGroup(g);
  verifyNetCoverage(out.groups.c.tasks.acinim);

  const dir = path.join(__dirname, '..', 'data');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'spatial.json');
  fs.writeFileSync(file, JSON.stringify(out, null, 1));
  const size = (fs.statSync(file).size / 1024).toFixed(0);

  console.log('✅ data/spatial.json yazıldı (%s KB)', size);
  console.log('   Grup başına 12 görev × 3 istasyon × 3 grup = %d görev', GROUPS.length * 3 * 12);
  console.log('   %d bağımsız doğrulama geçti (katlama, izdüşüm, temas yüzü).', checks);
  console.log('   Geçerli açınım: %d / geçersiz çeldirici havuzu: %d', acinim.VALID_NETS.length, acinim.INVALID_NETS.length);
}

main();
