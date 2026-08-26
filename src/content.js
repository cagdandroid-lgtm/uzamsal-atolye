'use strict';
/*
 * İçerik yükleme ve "öğrenciye gidecek paket"in temizlenmesi.
 *
 * ZORLUK GİZLİLİĞİ: publicTask() çıktısında tier/katman kodu, görev kimliği
 * (kimlikte katman harfi geçiyor), doğru cevap ve açıklama BULUNMAZ.
 * Öğrenci istemcisi tarayıcı konsolundan bile seviyesini göremez.
 */

const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', 'data', 'spatial.json');
const STATION_ORDER = ['acinim', 'dondur', 'kopyala'];

let data = null;

function load() {
  data = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  return data;
}
function db() {
  if (!data) load();
  return data;
}

const groups = () => Object.keys(db().groups);
const stations = () => db().stations;
const stationName = (id) => (stations().find((s) => s.id === id) || {}).name || id;
const nextTier = (tier) => db().ladder[tier] || tier;

function taskCount(tier, station) {
  const g = db().groups[tier];
  return g ? g.tasks[station].length : 0;
}

function getTask(tier, station, index) {
  const g = db().groups[tier] || db().groups.e;
  const list = g.tasks[station];
  if (!list || !list.length) return null;
  return list[index % list.length];
}

/*
 * Ölçme etiketleri. Görevin kendi damgası önce gelir; eksikse dosyadaki
 * taskMeta tablosuna, o da yoksa istasyonun etiketine düşülür.
 * CHC ve kategori bilgisi ÖĞRENCİYE HİÇ GİTMEZ (bkz. publicTask).
 */
function chcOf(task) {
  if (!task) return [];
  if (Array.isArray(task.chc) && task.chc.length) return task.chc;
  const m = (db().taskMeta || {})[task.kind];
  if (m && m.chc) return m.chc;
  const st = stations().find((x) => x.id === task.station);
  return (st && st.chc) || [];
}

function kategoriOf(task) {
  if (!task) return '';
  if (task.kategori) return task.kategori;
  const m = (db().taskMeta || {})[task.kind];
  if (m && m.kategori) return m.kategori;
  return stationName(task.station);
}

function starTasks(tier, station) {
  const g = db().groups[tier];
  if (!g) return [];
  return (g.star || []).filter((s) => s.station === station);
}

/** Öğrenci istemcisine gidecek güvenli paket. */
function publicTask(task) {
  if (!task) return null;
  const out = {
    kind: task.kind,
    station: task.station,
    stationName: stationName(task.station),
    prompt: task.prompt,
    hint: task.hint || '',
  };
  if (task.net) out.net = task.net;
  if (task.cube) out.cube = task.cube;
  if (task.structure) out.structure = task.structure;
  if (task.build) out.build = task.build;
  if (task.target) out.target = task.target; // hedef zaten ekranda görünür
  if (task.options) {
    out.options = task.options.map((o) => {
      const c = { type: o.type };
      if (o.net) c.net = o.net;
      if (o.cube) c.cube = o.cube;
      if (o.grid) {
        c.grid = o.grid;
        c.cols = o.cols;
        c.rows = o.rows;
      }
      if (o.value !== undefined) c.value = o.value;
      return c;
    });
  }
  return out;
}

/** Cevap denetimi DAİMA burada (sunucuda) yapılır. */
function checkAnswer(task, payload) {
  if (!task) return { correct: false, accuracy: 0 };
  if (task.kind === 'build') {
    const target = new Set(task.target.map((c) => c.join(',')));
    const given = Array.isArray(payload && payload.cells) ? payload.cells : [];
    const got = new Set(
      given
        .filter((c) => Array.isArray(c) && c.length === 3 && c.every((n) => Number.isInteger(n)))
        .map((c) => c.join(','))
    );
    let hit = 0;
    for (const k of got) if (target.has(k)) hit++;
    const wrong = got.size - hit;
    const accuracy = Math.max(0, (hit - wrong) / target.size);
    return { correct: hit === target.size && got.size === target.size, accuracy };
  }
  const idx = payload && payload.option;
  const correct = Number.isInteger(idx) && idx === task.answer;
  return { correct, accuracy: correct ? 1 : 0 };
}

module.exports = {
  load,
  db,
  groups,
  stations,
  stationName,
  nextTier,
  getTask,
  taskCount,
  starTasks,
  chcOf,
  kategoriOf,
  publicTask,
  checkAnswer,
  STATION_ORDER,
};
