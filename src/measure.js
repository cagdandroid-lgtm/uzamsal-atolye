'use strict';
/*
 * ÖLÇME VE VERİ STANDARDI (UYCEP Logic — tüm oyunlarda birebir aynı şema).
 *
 * Her cevap/görev için sunucu TEK bir olay satırı yazar. Sütun adları
 * ASLA değiştirilemez: oyunlar arası birleştirilebilirlik (ve akademik
 * analiz) buna bağlıdır.
 *
 *   zaman             ISO 8601 zaman damgası
 *   oyun              sabit: "uzamsal-atolye"
 *   set_veya_paket    bu oyunda İSTASYON kimliği (acinim / dondur / kopyala)
 *   grup              sınıfın oynadığı grup (e / i / c)
 *   ogrenci_kod       takma ad (E-07). Öğrencinin ADI kayda YAZILMAZ.
 *   gorev_id          data/spatial.json içindeki görev kimliği
 *   kategori          rapor dökümünün satır adı (ör. "Açınım → Küp")
 *   chc               görevin CHC etiketleri, "|" ile ayrık (ör. Gv|Gf)
 *   zorluk            görevin katmanı (e / i / c) — yalnız öğretmen tarafında
 *   sonuc             dogru | yanlis | atlandi
 *   sure_sn           cevaba kadar geçen süre (saniye, 1 ondalık)
 *   deneme            bu öğrencinin bu göreve kaçıncı denemesi (1'den başlar)
 *   ipucu_kullanildi  1/0 — bu oyunda ipucu görev ekranında sürekli açıktır,
 *                     bu yüzden "görevde ipucu vardı ve öğrenci gördü" demektir
 *
 * Veri BELLEKTE tutulur (Render diski kalıcı değildir); ders bitiminde
 * panelde "raporu indir" hatırlatması gösterilir.
 */

const content = require('./content');
const S = require('./state');
const { state } = S;

const OYUN = 'uzamsal-atolye';

/** Standart 12 sütun — sıra ve adlar sabittir. */
const COLUMNS = Object.freeze([
  'zaman', 'oyun', 'set_veya_paket', 'grup', 'ogrenci_kod', 'gorev_id',
  'kategori', 'chc', 'zorluk', 'sonuc', 'sure_sn', 'deneme', 'ipucu_kullanildi',
]);
/*
 * İsimli dışa aktarımda standart sütunların ARDINA eklenen alanlar.
 * Standart 12 sütunun adı ve sırası hiç değişmez; yalnız sona eklenir.
 */
const NAME_COLUMN = 'ogrenci_ad';
const GUEST_COLUMN = 'misafir';

const SONUC = { dogru: 'dogru', yanlis: 'yanlis', atlandi: 'atlandi' };

// ------------------------------------------------------------------- kayıt
/**
 * Bir görev sonucunu olay kaydına yazar.
 * @param {object} player  oyuncu kaydı
 * @param {object} info    {task, correct, timeout, elapsedMs}
 */
function logTask(player, info) {
  const task = info.task;
  if (!player || !task) return null;
  const code = S.codeOf(player);
  const key = code + '::' + task.id;
  const deneme = (state.measure.attempts.get(key) || 0) + 1;
  state.measure.attempts.set(key, deneme);

  const row = {
    zaman: new Date().toISOString(),
    oyun: OYUN,
    set_veya_paket: task.station || '',
    grup: state.game.group,
    ogrenci_kod: code,
    gorev_id: task.id,
    kategori: content.kategoriOf(task),
    chc: content.chcOf(task).join('|'),
    zorluk: task.tier || S.tierOf(player),
    sonuc: info.timeout ? SONUC.atlandi : info.correct ? SONUC.dogru : SONUC.yanlis,
    sure_sn: info.timeout ? '' : (Math.max(0, info.elapsedMs || 0) / 1000).toFixed(1),
    deneme,
    ipucu_kullanildi: task.hint ? 1 : 0,
  };
  state.measure.events.push(row);
  state.measure.dirty = true;
  return row;
}

// ------------------------------------------------------------- CSV üretimi
const cell = (v) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",;\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};

/**
 * Oturumdaki TÜM öğrencilerin olay kayıtlarını tek CSV'de üretir.
 *
 *   kodlu  (araştırma) : tam olarak standart 12 sütun. MİSAFİR satırları
 *                        DIŞARIDA bırakılır — misafir araştırma setine
 *                        dahil edilmez.
 *   isimli (veli)      : aynı 12 sütun + `ogrenci_ad` + `misafir` (1/0);
 *                        misafirler de dosyada, işaretli olarak yer alır.
 */
function csv(mode) {
  const isimli = mode === 'isimli';
  const cols = isimli ? [...COLUMNS, NAME_COLUMN, GUEST_COLUMN] : COLUMNS;
  const lines = [cols.join(',')];
  for (const row of state.measure.events) {
    const misafir = S.isGuest(row.ogrenci_kod);
    if (misafir && !isimli) continue; // araştırma setine girmez
    const out = COLUMNS.map((c) => cell(row[c]));
    if (isimli) out.push(cell(S.nameOfCode(row.ogrenci_kod)), misafir ? 1 : 0);
    lines.push(out.join(','));
  }
  // BOM: Excel'in Türkçe karakterleri doğru açması için.
  return '﻿' + lines.join('\r\n') + '\r\n';
}

const pad2 = (n) => String(n).padStart(2, '0');

/** Dosya adı standardı: <oyun>_<grup>_<tarih>.csv */
function fileName(ek) {
  const d = new Date();
  const tarih = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  return `${OYUN}_${state.game.group}_${tarih}${ek || '.csv'}`;
}

// ------------------------------------------------------------- CSV okuma
/** Basit ama tırnak-duyarlı CSV ayrıştırıcı (önceki oturum dosyası için). */
function parseCsv(text) {
  const src = String(text || '').replace(/^﻿/, '');
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += ch;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (ch !== '\r') field += ch;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  if (!rows.length) return [];
  const head = rows.shift().map((h) => h.trim());
  return rows
    .filter((r) => r.length > 1)
    .map((r) => head.reduce((o, h, i) => ((o[h] = r[i] === undefined ? '' : r[i]), o), {}));
}

/**
 * Önceki oturumun CSV'sini içe aktarır; kod → özet eşlemesi tutulur.
 * Kodlu ve isimli dosyalar da çalışır (isimli dosyada ogrenci_ad da okunur).
 */
function importPrevious(text) {
  const rows = parseCsv(text);
  const eksik = COLUMNS.filter((c) => !(rows[0] && c in rows[0]));
  if (!rows.length) return { error: 'Dosyada satır bulunamadı.' };
  if (eksik.length) return { error: 'Standart sütunlar eksik: ' + eksik.join(', ') };

  const byCode = new Map();
  const byName = new Map();
  for (const r of rows) {
    const code = String(r.ogrenci_kod || '').trim();
    if (!code) continue;
    const acc = byCode.get(code) || blankSummary();
    tally(acc, r);
    byCode.set(code, acc);
    const ad = String(r[NAME_COLUMN] || '').trim();
    if (ad) byName.set(S.lower(ad), code);
  }
  state.measure.previous = { byCode, byName, rows: rows.length, at: Date.now() };
  S.addLog(`Önceki oturum CSV'si okundu (${rows.length} satır, ${byCode.size} öğrenci)`);
  return { ok: true, rows: rows.length, students: byCode.size };
}

const blankSummary = () => ({ total: 0, correct: 0, timeSum: 0, timeCount: 0, byCategory: new Map() });

function tally(acc, r) {
  acc.total++;
  const dogru = r.sonuc === SONUC.dogru;
  if (dogru) acc.correct++;
  const sn = Number(r.sure_sn);
  if (Number.isFinite(sn) && r.sure_sn !== '') { acc.timeSum += sn; acc.timeCount++; }
  const k = r.kategori || '—';
  const c = acc.byCategory.get(k) || { total: 0, correct: 0 };
  c.total++;
  if (dogru) c.correct++;
  acc.byCategory.set(k, c);
}

/** Önceki oturumda bu öğrenciye ait özet (koddan, yoksa isimden bulunur). */
function previousFor(player) {
  const prev = state.measure.previous;
  if (!prev) return null;
  const code = S.codeOf(player);
  let sum = prev.byCode.get(code);
  if (!sum) {
    const c = prev.byName.get(S.lower(player.name));
    if (c) sum = prev.byCode.get(c);
  }
  if (!sum) return null;
  return { accuracy: pct(sum.correct, sum.total), total: sum.total };
}

const pct = (a, b) => (b ? Math.round((a / b) * 100) : null);

// -------------------------------------------------------- öğrenci raporu
/**
 * Panelde ve karnede kullanılan tek öğrenci özeti.
 * Kaynak DAİMA olay kaydıdır — puanlamadan bağımsızdır.
 */
function report(player) {
  if (!player) return null;
  const code = S.codeOf(player);
  const rows = state.measure.events.filter((r) => r.ogrenci_kod === code);
  const acc = blankSummary();
  const stations = new Map();
  const tiers = new Set();
  for (const r of rows) {
    tally(acc, r);
    if (r.zorluk) tiers.add(r.zorluk);
    const st = stations.get(r.set_veya_paket) || { total: 0, correct: 0 };
    st.total++;
    if (r.sonuc === SONUC.dogru) st.correct++;
    stations.set(r.set_veya_paket, st);
  }

  const kategoriler = [...acc.byCategory.entries()]
    .map(([ad, v]) => ({ ad, total: v.total, correct: v.correct, yuzde: pct(v.correct, v.total) }))
    .sort((a, b) => b.total - a.total || a.ad.localeCompare(b.ad, 'tr'));

  const istasyonlar = [...stations.entries()].map(([id, v]) => ({
    id,
    ad: content.stationName(id),
    total: v.total,
    correct: v.correct,
    yuzde: pct(v.correct, v.total),
  }));

  const prev = previousFor(player);
  const yuzde = pct(acc.correct, acc.total);
  return {
    sid: player.sid,
    kod: code,
    ad: player.name,
    misafir: !!player.misafir,
    online: !!player.online,
    grup: state.game.group,
    kademe: S.tierOf(player),
    kisiselKatman: player.tier || null,
    puan: S.scoreHolder(player).score,
    takim: S.teamOf(player) ? S.teamOf(player).name : null,
    toplamGorev: acc.total,
    dogru: acc.correct,
    yanlis: rows.filter((r) => r.sonuc === SONUC.yanlis).length,
    atlanan: rows.filter((r) => r.sonuc === SONUC.atlandi).length,
    yuzde,
    ortalamaSure: acc.timeCount ? Number((acc.timeSum / acc.timeCount).toFixed(1)) : null,
    enUzunSeri: player.bestStreak || 0,
    bonusDogru: player.bonusCorrect || 0,
    rozetler: player.badges || [],
    kategoriler,
    istasyonlar,
    yildizYanitlari: state.starAnswers
      .filter((a) => a.sid === player.sid)
      .map((a) => ({ prompt: a.prompt, text: a.text })),
    onceki: prev ? { yuzde: prev.accuracy, toplam: prev.total, fark: yuzde === null || prev.accuracy === null ? null : yuzde - prev.accuracy } : null,
  };
}

/** Sınıftaki tüm öğrencilerin raporu (sıralamaya göre). */
function allReports() {
  return [...state.players.values()]
    .sort((a, b) => a.name.localeCompare(b.name, 'tr'))
    .map(report);
}

/** İsim ↔ kod eşleme tablosu (yalnız öğretmen panelinde görünür). */
function roster() {
  return [...state.roster.values()].map((r) => ({
    kod: r.code,
    ad: r.name,
    misafir: !!r.misafir,
    aktif: state.players.has(r.sid),
  }));
}

function summary() {
  const misafir = [...state.roster.values()].filter((r) => r.misafir).length;
  return {
    olay: state.measure.events.length,
    ogrenci: state.roster.size,
    misafir,
    indirildi: state.measure.exportedAt,
    hatirlat: state.measure.dirty && state.measure.events.length > 0 && state.game.phase === 'final',
    oncekiOturum: state.measure.previous
      ? { satir: state.measure.previous.rows, ogrenci: state.measure.previous.byCode.size }
      : null,
    dosyaAdi: fileName(),
  };
}

function markExported(mode) {
  state.measure.exportedAt = Date.now();
  state.measure.dirty = false;
  S.addLog(`CSV indirildi (${mode === 'isimli' ? 'isimli' : 'kodlu'}, ${state.measure.events.length} satır)`);
}

module.exports = {
  OYUN, COLUMNS, NAME_COLUMN, GUEST_COLUMN, SONUC,
  logTask, csv, fileName, parseCsv, importPrevious, previousFor,
  report, allReports, roster, summary, markExported,
};
