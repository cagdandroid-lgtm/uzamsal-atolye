'use strict';
/*
 * KALICI ÖĞRENCİ LİSTESİ — data/ogrenciler.json
 *
 * Bu dosya TÜM UYCEP Logic oyunlarında aynıdır: isim ↔ kod eşlemesi dönem
 * başında bir kez kurulur ve kodlar asla değişmez (araştırma verisinin
 * sürekliliği buna bağlıdır). Oyun, öğrenciyi bu listeden tanır; kayıtlara
 * daima listedeki KOD yazılır.
 *
 * Öğretmen panelden ekleme / düzenleme / pasifleştirme yapabilir. Değişiklik
 * o oturumda ANINDA geçerlidir ama diske yazılmaz (Render diski kalıcı
 * değildir); kalıcılık için "⬇ Listeyi İndir" düğmesi güncel JSON'u indirir,
 * öğretmen depoya koyup push'lar.
 *
 * MİSAFİR: Panelden anlık eklenen öğrenci M-01, M-02… kodunu alır, yalnız o
 * oturum yaşar, indirilen listeye YAZILMAZ ve araştırma (kodlu) CSV'sine
 * dahil EDİLMEZ.
 */

const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', 'data', 'ogrenciler.json');

const ACIKLAMA =
  'UYCEP Logic ortak öğrenci listesi. TÜM oyun depolarında data/ogrenciler.json ' +
  'olarak AYNI dosya bulunur. Kodlar dönem boyunca sabittir ve asla değiştirilmez ' +
  '(araştırma verisinin sürekliliği buna bağlıdır). Ayrılan öğrenci silinmez, ' +
  'aktif:false yapılır. Doğum tarihi, iletişim vb. kişisel bilgiler bu dosyaya ASLA yazılmaz.';

/** kod -> {kod, isim, grup, aktif, misafir} — sıra korunur. */
const students = new Map();
let meta = { guncelleme: bugun(), aciklama: ACIKLAMA };
let guestSeq = 0;

function bugun() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const norm = (s) => String(s == null ? '' : s).replace(/[<>]/g, '').trim().replace(/\s+/g, ' ').slice(0, 30);
const lower = (s) => norm(s).toLocaleLowerCase('tr');
const normKod = (s) => String(s == null ? '' : s).trim().toUpperCase().slice(0, 12);

// ------------------------------------------------------------------- yükleme
function load() {
  yuklendi = true;
  students.clear();
  guestSeq = 0;
  let ham;
  try {
    ham = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } catch (e) {
    console.warn('⚠️  data/ogrenciler.json okunamadı (%s) — boş listeyle başlanıyor.', e.message);
    ham = { ogrenciler: [] };
  }
  meta = {
    guncelleme: ham.guncelleme || bugun(),
    aciklama: ham._aciklama || ACIKLAMA,
  };
  for (const o of ham.ogrenciler || []) {
    const kod = normKod(o.kod);
    const isim = norm(o.isim);
    if (!kod || !isim) continue;
    students.set(kod, {
      kod,
      isim,
      grup: String(o.grup || '').trim().toLowerCase().slice(0, 2) || 'e',
      aktif: o.aktif !== false,
      misafir: false,
    });
  }
  console.log(`🧑‍🎓 Öğrenci listesi yüklendi: ${students.size} kayıt (${FILE})`);
  return students.size;
}

let yuklendi = false;
/** Liste ilk kullanımda kendiliğinden yüklenir (sunucu açılışını beklemez). */
function ensure() {
  if (!yuklendi) {
    yuklendi = true;
    load();
  }
  return students;
}

const all = () => [...ensure().values()];
const get = (kod) => ensure().get(normKod(kod)) || null;
const size = () => ensure().size;

/** Bir grubun öğrencileri (varsayılan: yalnız aktifler). */
function byGroup(grup, opt) {
  const g = String(grup || '').toLowerCase();
  const yalnizAktif = !opt || opt.aktif !== false;
  return all().filter((o) => o.grup === g && (!yalnizAktif || o.aktif));
}

/** Aynı grupta aynı isim var mı (uyarı için; engel değil). */
function nameClash(isim, grup, hariçKod) {
  const n = lower(isim);
  return all().some((o) => o.kod !== hariçKod && o.grup === grup && lower(o.isim) === n);
}

// ------------------------------------------------------- oturum içi düzenleme
function nextCode(grup) {
  const harf = { e: 'E', i: 'I', c: 'C', p: 'P' }[grup] || 'X';
  let n = 0;
  for (const o of ensure().values()) {
    const m = new RegExp('^' + harf + '-(\\d+)$').exec(o.kod);
    if (m) n = Math.max(n, Number(m[1]));
  }
  return `${harf}-${String(n + 1).padStart(2, '0')}`;
}

/** Yeni öğrenci ekler (kalıcı listeye — indirilebilir). */
function add({ isim, grup, kod }) {
  const ad = norm(isim);
  const g = String(grup || '').toLowerCase().slice(0, 2);
  if (ad.length < 2) return { error: 'İsim en az 2 harf olmalı.' };
  if (!g) return { error: 'Grup seçilmeli.' };
  const yeniKod = normKod(kod) || nextCode(g);
  if (ensure().has(yeniKod)) return { error: `${yeniKod} kodu zaten kullanılıyor.` };
  const kayit = { kod: yeniKod, isim: ad, grup: g, aktif: true, misafir: false };
  students.set(yeniKod, kayit);
  return { ok: true, ogrenci: kayit, uyari: nameClash(ad, g, yeniKod) ? 'Bu grupta aynı isim zaten var.' : null };
}

/** Misafir: o oturumluk, M-01… kodlu, kalıcı listeye yazılmaz. */
function addGuest({ isim, grup }) {
  const ad = norm(isim);
  if (ad.length < 2) return { error: 'İsim en az 2 harf olmalı.' };
  ensure();
  const kod = 'M-' + String(++guestSeq).padStart(2, '0');
  const kayit = { kod, isim: ad, grup: String(grup || '').toLowerCase(), aktif: true, misafir: true };
  students.set(kod, kayit);
  return { ok: true, ogrenci: kayit };
}

function update(kod, alanlar) {
  const o = get(kod);
  if (!o) return { error: 'Öğrenci bulunamadı.' };
  if (alanlar.isim !== undefined) {
    const ad = norm(alanlar.isim);
    if (ad.length < 2) return { error: 'İsim en az 2 harf olmalı.' };
    o.isim = ad;
  }
  if (alanlar.grup !== undefined) {
    const g = String(alanlar.grup).toLowerCase().slice(0, 2);
    if (g) o.grup = g;
  }
  if (alanlar.aktif !== undefined) o.aktif = !!alanlar.aktif;
  return { ok: true, ogrenci: o };
}

/** Misafir kaydını oturumdan tümüyle siler (kalıcı öğrenci silinmez, pasifleşir). */
function removeGuest(kod) {
  const o = get(kod);
  if (!o) return { error: 'Kayıt bulunamadı.' };
  if (!o.misafir) return { error: 'Kalıcı öğrenci silinemez; "pasif" yapabilirsin.' };
  students.delete(o.kod);
  return { ok: true };
}

// ------------------------------------------------------------ dışa aktarma
/** İndirilecek data/ogrenciler.json içeriği — MİSAFİRLER HARİÇ. */
function toJson() {
  return JSON.stringify(
    {
      _aciklama: meta.aciklama,
      guncelleme: bugun(),
      ogrenciler: all()
        .filter((o) => !o.misafir)
        .map((o) => ({ kod: o.kod, isim: o.isim, grup: o.grup, aktif: o.aktif })),
    },
    null,
    2
  ) + '\n';
}

/** Panelde gösterilecek liste (filtreler öğretmen tarafında uygulanır). */
function panelList() {
  return all().map((o) => ({ ...o }));
}

module.exports = {
  FILE, load, all, get, size, byGroup, panelList,
  add, addGuest, update, removeGuest, nextCode, nameClash, toJson, norm, lower, normKod,
};
