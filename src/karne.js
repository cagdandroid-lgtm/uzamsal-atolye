'use strict';
/*
 * Yazdırılabilir öğrenci karnesi (A4, sade, veli diline uygun).
 *
 *   /teacher/karne?sid=...   → tek öğrenci, tek sayfa
 *   /teacher/karneler        → sınıftaki HERKES, öğrenci başına bir A4 sayfa,
 *                              tek belge (veli toplantısı öncesi tek tık)
 *
 * Sayfa tarayıcıda açılır, "Yazdır / PDF olarak kaydet" ile çıktı alınır.
 * Öğrenci ekranında bu sayfaların hiçbiri görünmez; rota öğretmen çerezi ister.
 */

const measure = require('./measure');

const esc = (s) =>
  String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const KADEME_ADI = { e: 'Başlangıç', i: 'Gelişim', c: 'İleri', p: 'Hazırlık' };

const bugun = () =>
  new Date().toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });

// Veli diline uygun, jargonsuz kategori açıklamaları.
const KATEGORI_NOTU = {
  'Açınım → Küp': 'Açık kâğıdı zihninde katlayıp hangi kutunun oluştuğunu bulma',
  'Küp → Açınım': 'Bir kutuyu zihninde açıp hangi kâğıda dönüştüğünü bulma',
  'Geçerli Açınım': 'Bir kâğıdın kutuya katlanıp katlanamayacağını görme',
  'Görünüş Bulma': 'Bir yapıya üstten/önden/yandan bakınca ne görüneceğini kestirme',
  'Gizli Yüz Sayma': 'Görünmeyen yüzleri sayarak parça parça düşünme',
  'Yapı Kopyalama': 'Örnek yapıyı adım adım aynısıyla yeniden kurma',
};

const CSS = `
:root { --metin:#23252b; --soluk:#5c6070; --cizgi:#d8d2c8; --vurgu:#2f6df0; --yesil:#2e9e5b; --sari:#c98a00; }
* { box-sizing: border-box; }
body {
  font-family: Poppins, "Segoe UI", system-ui, sans-serif;
  color: var(--metin); background: #eceae6; margin: 0; font-size: 12pt; line-height: 1.5;
}
.arac-cubugu {
  position: sticky; top: 0; background: #fff; border-bottom: 1px solid var(--cizgi);
  padding: 10px 16px; display: flex; gap: 12px; align-items: center; flex-wrap: wrap;
}
.arac-cubugu button {
  min-height: 44px; padding: 8px 18px; border: none; border-radius: 12px;
  background: var(--vurgu); color: #fff; font: inherit; font-weight: 600; cursor: pointer;
}
.arac-cubugu .not { color: var(--soluk); font-size: .9rem; }

.sayfa {
  width: 210mm; min-height: 297mm; padding: 16mm 16mm 14mm;
  margin: 14px auto; background: #fff; box-shadow: 0 4px 16px rgba(0,0,0,.15);
  page-break-after: always; break-after: page; display: flex; flex-direction: column;
}
.sayfa:last-child { page-break-after: auto; break-after: auto; }

h1 { font-size: 19pt; margin: 0 0 2px; }
h2 { font-size: 13pt; margin: 16px 0 6px; padding-bottom: 4px; border-bottom: 2px solid var(--cizgi); }
.ustbilgi { display: flex; justify-content: space-between; align-items: flex-end; gap: 12px;
  border-bottom: 3px solid var(--metin); padding-bottom: 8px; }
.ustbilgi .sag { text-align: right; font-size: 10pt; color: var(--soluk); }

.kimlik { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 12px; }
.etiket { border: 1px solid var(--cizgi); border-radius: 999px; padding: 4px 12px; font-size: 10.5pt; }
.etiket b { font-weight: 700; }

.ozet { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-top: 12px; }
.kutu { border: 1px solid var(--cizgi); border-radius: 10px; padding: 10px; text-align: center; }
.kutu .buyuk { font-size: 22pt; font-weight: 800; line-height: 1.1; }
.kutu .alt { font-size: 9.5pt; color: var(--soluk); }

table { width: 100%; border-collapse: collapse; font-size: 10.5pt; }
th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--cizgi); vertical-align: top; }
th { color: var(--soluk); font-weight: 600; font-size: 9.5pt; text-transform: uppercase; letter-spacing: .04em; }
td.sag, th.sag { text-align: right; white-space: nowrap; }
.aciklama { color: var(--soluk); font-size: 9.5pt; display: block; }

/* Bilgi yalnız renkle verilmez: çubuğun yanında sayı ve etiket de durur. */
.cubuk { height: 9px; border-radius: 999px; background: #e6e2dc; overflow: hidden; margin-top: 4px; }
.cubuk i { display: block; height: 100%; background: var(--yesil); }

.rozetler { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 6px; }
.rozet { border: 1px solid var(--cizgi); border-radius: 10px; padding: 5px 10px; font-size: 10.5pt; }
.degisim { margin-top: 8px; padding: 8px 12px; border-radius: 10px; background: #f5f2ec;
  border: 1px solid var(--cizgi); font-size: 10.5pt; }
.altbilgi { margin-top: auto; padding-top: 10px; border-top: 1px solid var(--cizgi);
  color: var(--soluk); font-size: 9pt; display: flex; justify-content: space-between; }
.bos { color: var(--soluk); font-style: italic; }

@page { size: A4; margin: 10mm; }
@media print {
  body { background: #fff; }
  .arac-cubugu { display: none; }
  .sayfa { width: auto; min-height: 0; margin: 0; padding: 0; box-shadow: none; }
}
`;

function shell(title, body) {
  return `<!doctype html><html lang="tr"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><style>${CSS}</style></head><body>
<div class="arac-cubugu">
  <button onclick="window.print()">🖨 Yazdır / PDF kaydet</button>
  <span class="not">Yazdırma penceresinde <b>“Hedef: PDF olarak kaydet”</b> seçilebilir. Bu sayfa yalnız öğretmende açılır.</span>
</div>
${body}
</body></html>`;
}

const yuzdeMetni = (v) => (v === null || v === undefined ? '—' : '%' + v);

function kategoriSatiri(k) {
  const not = KATEGORI_NOTU[k.ad];
  return `<tr>
    <td><b>${esc(k.ad)}</b>${not ? `<span class="aciklama">${esc(not)}</span>` : ''}
      <div class="cubuk"><i style="width:${k.yuzde || 0}%"></i></div></td>
    <td class="sag">${k.correct} / ${k.total}</td>
    <td class="sag"><b>${yuzdeMetni(k.yuzde)}</b></td>
  </tr>`;
}

/** Tek öğrencinin A4 sayfası. */
function sayfa(r, opt) {
  const isimli = !opt || opt.mode !== 'kodlu';
  const baslik = isimli ? r.ad : r.kod;
  const kademe = KADEME_ADI[r.kademe] || r.kademe;

  const kategoriler = r.kategoriler.length
    ? `<table>
        <thead><tr><th>Çalışılan beceri</th><th class="sag">Doğru</th><th class="sag">Oran</th></tr></thead>
        <tbody>${r.kategoriler.map(kategoriSatiri).join('')}</tbody>
       </table>`
    : '<p class="bos">Bu oturumda kayda geçen görev yok.</p>';

  const rozetler = r.rozetler.length
    ? `<div class="rozetler">${r.rozetler
        .map((b) => `<span class="rozet">${esc(b.emoji)} <b>${esc(b.name)}</b> · ${esc(b.note)}</span>`)
        .join('')}</div>`
    : '<p class="bos">Bu oturumda onur rozeti verilmedi.</p>';

  const yildiz = r.yildizYanitlari.length
    ? `<h2>⭐ Kendi cümleleriyle</h2>` +
      r.yildizYanitlari
        .map((y) => `<p><span class="aciklama">${esc(y.prompt)}</span>“${esc(y.text)}”</p>`)
        .join('')
    : '';

  const degisim = r.onceki
    ? `<div class="degisim">📈 <b>Geçen oturuma göre değişim:</b> geçen oturum ${yuzdeMetni(r.onceki.yuzde)}
       (${r.onceki.toplam} görev) → bu oturum ${yuzdeMetni(r.yuzde)}
       ${r.onceki.fark === null ? '' : `· fark <b>${r.onceki.fark > 0 ? '+' : ''}${r.onceki.fark} puan</b>`}</div>`
    : '';

  return `<section class="sayfa">
  <div class="ustbilgi">
    <div>
      <h1>🧊 Uzamsal Atölye — Öğrenci Karnesi</h1>
      <div class="aciklama">UYCEP Logic · küp açınımları, yapı görünüşleri ve yapı kopyalama çalışması</div>
    </div>
    <div class="sag">${esc(bugun())}</div>
  </div>

  <div class="kimlik">
    <span class="etiket">Öğrenci: <b>${esc(baslik)}</b></span>
    <span class="etiket">Kod: <b>${esc(r.kod)}</b></span>
    <span class="etiket">Kademe: <b>${esc(kademe)}</b></span>
    ${r.takim ? `<span class="etiket">Takım: <b>${esc(r.takim)}</b></span>` : ''}
  </div>

  <div class="ozet">
    <div class="kutu"><div class="buyuk">${yuzdeMetni(r.yuzde)}</div><div class="alt">genel doğruluk</div></div>
    <div class="kutu"><div class="buyuk">${r.dogru}/${r.toplamGorev}</div><div class="alt">doğru görev</div></div>
    <div class="kutu"><div class="buyuk">${r.ortalamaSure === null ? '—' : r.ortalamaSure + ' sn'}</div><div class="alt">ortalama süre</div></div>
    <div class="kutu"><div class="buyuk">${r.enUzunSeri}</div><div class="alt">en uzun doğru serisi</div></div>
  </div>
  ${degisim}

  <h2>Beceri dökümü</h2>
  ${kategoriler}

  <h2>Onur rozetleri</h2>
  ${rozetler}
  ${yildiz}

  <div class="altbilgi">
    <span>Grup ${esc(r.grup)} · Atlanan görev: ${r.atlanan} · Yanlış: ${r.yanlis}${r.bonusDogru ? ` · Ek görev doğru: ${r.bonusDogru}` : ''}</span>
    <span>Bu karne sınıf içi çalışmanın özetidir; bir sınav sonucu değildir.</span>
  </div>
</section>`;
}

/** Tek öğrenci karnesi. */
function tek(player, opt) {
  const r = measure.report(player);
  if (!r) return shell('Karne', '<section class="sayfa"><p>Öğrenci bulunamadı.</p></section>');
  const ad = (!opt || opt.mode !== 'kodlu') ? r.ad : r.kod;
  return shell(`Karne · ${ad}`, sayfa(r, opt));
}

/** Sınıftaki HERKES: öğrenci başına bir A4 sayfa, tek belge. */
function toplu(opt) {
  const list = measure.allReports();
  if (!list.length) {
    return shell('Tüm karneler', '<section class="sayfa"><p>Henüz kayıtlı öğrenci yok.</p></section>');
  }
  return shell(`Tüm karneler (${list.length} öğrenci)`, list.map((r) => sayfa(r, opt)).join('\n'));
}

module.exports = { tek, toplu, sayfa, shell };
