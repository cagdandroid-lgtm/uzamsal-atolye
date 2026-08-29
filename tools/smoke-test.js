'use strict';
/*
 * Uçtan uca duman testi (sunucu ayrı bir terminalde çalışırken):
 *   PORT=3111 npm start
 *   node tools/smoke-test.js 3111
 *
 * 12 eşzamanlı öğrenci + öğretmen ile: katılım, görev dağıtımı, puanlama,
 * soru iptali, kopan bağlantı, sıralama akışı ve takım modu denenir.
 */

const http = require('http');
const { io } = require('socket.io-client');
const data = require('../data/spatial.json');
const liste = require('../data/ogrenciler.json');

const PORT = process.argv[2] || 3000;
const URL = `http://localhost:${PORT}`;
const GRUP = 'i';
// Sınıf oturumu modeli: öğrenci isim YAZMAZ, kalıcı listeden kendini seçer.
const KADRO = liste.ogrenciler.filter((o) => o.grup === GRUP && o.aktif !== false);
const OGRENCI = KADRO.length;

let hata = 0;
const kontrol = (ad, kosul) => {
  console.log((kosul ? '  ✅ ' : '  ❌ ') + ad);
  if (!kosul) hata++;
};
const bekle = (ms) => new Promise((r) => setTimeout(r, ms));

/** Öğretmen rotalarından düz metin/CSV çeker (çerez verilmezse yetki denenir). */
function metinAl(yol, cerez) {
  return new Promise((ok, hataFn) => {
    const istek = http.request(
      { port: PORT, path: yol, method: 'GET', headers: cerez ? { Cookie: cerez } : {} },
      (res) => {
        let govde = '';
        res.setEncoding('utf8');
        res.on('data', (c) => (govde += c));
        res.on('end', () => ok({
          status: res.statusCode,
          disposition: res.headers['content-disposition'],
          body: govde,
        }));
      }
    );
    istek.on('error', hataFn);
    istek.end();
  });
}

function girisYap() {
  return new Promise((ok, hataFn) => {
    const govde = 'password=uycep-local';
    const istek = http.request(
      { port: PORT, path: '/teacher/login', method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': govde.length } },
      (res) => {
        const c = (res.headers['set-cookie'] || [])[0];
        c ? ok(c.split(';')[0]) : hataFn(new Error('çerez alınamadı'));
      }
    );
    istek.on('error', hataFn);
    istek.end(govde);
  });
}

async function main() {
  const cerez = await girisYap();
  const ogretmen = io(URL, { extraHeaders: { Cookie: cerez } });
  let ogretmenDurum = null;
  ogretmen.on('teacher:state', (d) => (ogretmenDurum = d));
  await bekle(400);
  kontrol('öğretmen paneline bağlanıldı', !!ogretmenDurum);

  // ------------------------------------------- sınıf oturumu modeli: giriş
  // 1) Öğretmen henüz set seçmedi → ekranlar SAYAÇSIZ bekleme durumunda.
  const ilkEkran = io(URL);
  let ilkLobi = null;
  ilkEkran.on('student:lobby', (v) => (ilkLobi = v));
  await bekle(400);
  kontrol('set seçilmeden ekran bekleme durumunda', ilkLobi && ilkLobi.hazir === false);
  kontrol('bekleme paketinde hiç isim yok', ilkLobi.ogrenciler.length === 0);
  kontrol('bekleme paketinde sayaç/süre alanı yok',
    !('endsAt' in ilkLobi) && !('sayac' in ilkLobi) && !('deadline' in ilkLobi));
  kontrol('panel bekleyen ekranı sayıyor', ogretmenDurum.lobiSayisi === 1);

  // 2) Öğretmen grubu seçer → bekleyen ekran KENDİLİĞİNDEN isim kartlarına döner.
  ogretmen.emit('teacher:group', { group: GRUP });
  await bekle(400);
  kontrol('grup seçilince bekleyen ekran yenilenmeden kartlara döndü',
    ilkLobi && ilkLobi.hazir === true && ilkLobi.ogrenciler.length === OGRENCI);
  kontrol('kartlarda baş harfli avatar bilgisi var',
    ilkLobi.ogrenciler.every((o) => o.bas && o.bas.length >= 1 && o.isim));
  // Yalnız AKTİF grubun aktif öğrencileri gelmeli; grup kodu bile gitmemeli.
  const gelenKodlar = new Set(ilkLobi.ogrenciler.map((o) => o.kod));
  const yabancilar = liste.ogrenciler.filter((o) => o.grup !== GRUP);
  kontrol('BAŞKA grupların isimleri/sayısı pakette YOK',
    yabancilar.every((o) => !gelenKodlar.has(o.kod)) &&
    gelenKodlar.size === OGRENCI &&
    !JSON.stringify(ilkLobi).includes('"grup"'));
  kontrol('pasif öğrenciler kartlarda görünmüyor',
    liste.ogrenciler.filter((o) => o.grup === GRUP && o.aktif === false)
      .every((o) => !gelenKodlar.has(o.kod)));
  ilkEkran.close();
  await bekle(200);

  // 3) Öğrenciler kendi adlarına dokunarak girer (isim yazmadan).
  const ogrenciler = [];
  for (const kayit of KADRO) {
    const s = io(URL);
    const o = { s, ad: kayit.isim, kod: kayit.kod, sid: null, durum: null, lobi: null };
    s.on('student:state', (v) => (o.durum = v));
    s.on('student:lobby', (v) => (o.lobi = v));
    await new Promise((ok) => s.emit('student:pick', { kod: kayit.kod }, (c) => {
      o.sid = c && c.sid;
      ok();
    }));
    ogrenciler.push(o);
  }
  await bekle(400);
  kontrol(`${OGRENCI} öğrenci isim kartından katıldı`, ogretmenDurum.players.length === OGRENCI);
  kontrol('kayıtlarda listedeki KALICI kod kullanıldı',
    ogretmenDurum.players.every((p) => KADRO.some((k) => k.kod === p.code)));

  // Alınan isim soluklaşır: kart "alinmis" işaretlenir ve yeniden seçilemez.
  const gozlemci = io(URL);
  let gozLobi = null;
  gozlemci.on('student:lobby', (v) => (gozLobi = v));
  await bekle(350);
  kontrol('alınan isimler kartlarda "oyunda" olarak işaretli',
    gozLobi && gozLobi.ogrenciler.every((o) => o.alinmis));
  const capraz = await new Promise((ok) => gozlemci.emit('student:pick', { kod: KADRO[0].kod }, ok));
  kontrol('alınmış isme başkası giremez', !!(capraz && capraz.error));
  const yabanci = liste.ogrenciler.find((o) => o.grup !== GRUP && o.aktif !== false);
  const yabanciCevap = await new Promise((ok) => gozlemci.emit('student:pick', { kod: yabanci.kod }, ok));
  kontrol('başka grubun kodu sunucuda reddedildi', !!(yabanciCevap && yabanciCevap.error));
  gozlemci.close();
  await bekle(200);

  // Bir öğrenciye kişiye özel üst katman atanır (üstün yetenekli yolu).
  ogretmen.emit('teacher:tier', { sid: ogrenciler[0].sid, tier: 'c' });
  await bekle(150);

  // ------------------------------------------------------ istasyon 1
  ogretmen.emit('teacher:station', { index: 0 });
  await bekle(400);
  const ilk = ogrenciler[1].durum;
  kontrol('görev dağıtıldı', !!(ilk && ilk.task));
  kontrol('öğrenci paketinde zorluk bilgisi YOK',
    !JSON.stringify(ilk.task).match(/"tier"|"answer"|"explain"|-c-|-e-|-i-/));
  kontrol('süre herkes için aynı', ogrenciler[0].durum.deadline === ogrenciler[1].durum.deadline);

  const dogruCevap = (grup, istasyon, tur) => data.groups[grup].tasks[istasyon][tur].answer;
  const cevap0 = dogruCevap(GRUP, 'acinim', 0);

  // İlk yarısı doğru, ikinci yarısı yanlış cevaplasın.
  ogrenciler.forEach((o, i) => {
    if (i === 0) return o.s.emit('student:answer', { option: dogruCevap('c', 'acinim', 0) });
    o.s.emit('student:answer', { option: i < 7 ? cevap0 : (cevap0 + 1) % 4 });
  });
  await bekle(600);
  const dogruOlan = ogretmenDurum.players.filter((p) => p.correct === 1);
  kontrol('doğru cevaplar puan kazandı', dogruOlan.length >= 7 && dogruOlan.every((p) => p.score > 0));
  kontrol('yanlış cevaplar puansız', ogretmenDurum.players.filter((p) => p.correct === 0).every((p) => p.score === 0));
  kontrol('herkes cevaplayınca sonuç sahnesine geçildi', ogretmenDurum.game.phase === 'between');
  kontrol('sonuç kartında podyum var', (ogrenciler[1].durum.result.podium || []).length > 0);
  kontrol('kişiye özel katman uygulandı', ogretmenDurum.players[0].effectiveTier === 'c');

  // --------------------------------------------------- soru iptali
  const oncekiToplam = ogretmenDurum.players.reduce((a, p) => a + p.score, 0);
  ogretmen.emit('teacher:cancel', {});
  await bekle(300);
  const sonraToplam = ogretmenDurum.players.reduce((a, p) => a + p.score, 0);
  kontrol('soru iptalinde tüm puanlar geri alındı', oncekiToplam > 0 && sonraToplam === 0);

  // ------------------------------------------------- sonraki görevler
  ogretmen.emit('teacher:next', {});
  await bekle(400);
  kontrol('sonraki göreve geçildi', ogretmenDurum.game.round === 1);
  const c1 = dogruCevap(GRUP, 'acinim', 1);
  ogrenciler.forEach((o, i) => i > 0 && o.s.emit('student:answer', { option: c1 }));
  await bekle(400);

  // --------------------------------------------- kopan bağlantı / dönüş
  const kacan = ogrenciler[3];
  const puanOnce = ogretmenDurum.players.find((p) => p.sid === kacan.sid).score;
  kacan.s.close();
  await bekle(400);
  kontrol('kopan öğrenci listeden silinmedi, çevrimdışı işaretlendi',
    ogretmenDurum.players.find((p) => p.sid === kacan.sid).online === false);
  const geri = io(URL);
  await new Promise((ok) => geri.emit('student:rejoin', { sid: kacan.sid }, ok));
  await bekle(300);
  const doncu = ogretmenDurum.players.find((p) => p.sid === kacan.sid);
  kontrol('geri dönen öğrenci puanını korudu', doncu.online === true && doncu.score === puanOnce);
  geri.close();

  // ------------------------------------------------- tavansız yol (bonus)
  const bonus = await new Promise((ok) => ogrenciler[1].s.emit('student:bonus', {}, ok));
  kontrol('erken bitirene üst katmandan bonus görev verildi', !!(bonus && bonus.prompt));
  kontrol('bonus paketinde de zorluk bilgisi yok', !JSON.stringify(bonus).match(/tier|answer|-c-/));

  // --------------------------------------------------- sıralama akışı
  ogretmen.emit('teacher:reveal', { action: 'start', seconds: 5 });
  await bekle(300);
  kontrol('öğrencide sıralama bekleme ekranı açıldı', ogrenciler[2].durum.reveal.stage === 'wait');
  ogrenciler[2].s.emit('student:optout', { value: true });
  await bekle(300);
  kontrol('çekilme kaydedildi', ogretmenDurum.reveal.optOut === 1);
  await bekle(5200);
  kontrol('süre bitince onay aşamasına geçildi (otomatik yayın YOK)',
    ogretmenDurum.reveal.stage === 'confirm' && ogrenciler[1].durum.reveal.stage === 'confirm');
  ogretmen.emit('teacher:reveal', { action: 'send', scope: 'full', nameMode: 'open' });
  await bekle(400);
  const gorunum = ogrenciler[1].durum.reveal.payload;
  kontrol('tam liste yayınlandı', gorunum && gorunum.list && gorunum.list.length > 0);
  kontrol('çekilen öğrencinin adı maskelendi', gorunum.list.some((s) => s.name === '🎭'));
  kontrol('çekilen öğrenci nötr ekran gördü', ogrenciler[2].durum.reveal.payload.optedOut === true);
  ogretmen.emit('teacher:reveal', { action: 'close' });
  await bekle(200);

  // ------------------------------------------------------- takım modu
  ogretmen.emit('teacher:teamMode', { value: true, size: 2 });
  await bekle(400);
  kontrol('takımlar kuruldu', ogretmenDurum.teams.length >= OGRENCI / 2 - 1);
  kontrol('öğrenci takım hazırlık ekranını gördü', !!ogrenciler[5].durum.team);
  ogrenciler[5].s.emit('student:team', { name: 'Küp Kâşifleri', colorId: 'mor' });
  await bekle(300);
  const takim = ogretmenDurum.teams.find((t) => t.members.includes(ogrenciler[5].sid));
  kontrol('takım adı ve rengi belirlendi', takim.name === 'Küp Kâşifleri');

  // Takım modunda puan takım adına yazılır
  ogretmen.emit('teacher:station', { index: 2 });
  await bekle(500);
  const es = ogrenciler.find((o) => o.durum.team && o.durum.team.id === takim.id && o.durum.task);
  if (es) {
    const hedef = es.durum.task.target;
    es.s.emit('student:answer', { cells: hedef });
    await bekle(500);
    const t2 = ogretmenDurum.teams.find((t) => t.id === takim.id);
    kontrol('takım puanı takım adına yazıldı', t2.score > 0);
    kontrol('eşin ekranı da cevaplanmış sayıldı',
      ogrenciler.filter((o) => o.durum.team && o.durum.team.id === takim.id)
        .every((o) => o.durum.answered || o.durum.phase !== 'task'));
  } else {
    kontrol('takım görev ekranı bulundu', false);
  }

  // -------------------------------------------------- ölçme ve veri standardı
  const STANDART = ['zaman', 'oyun', 'set_veya_paket', 'grup', 'ogrenci_kod', 'gorev_id',
    'kategori', 'chc', 'zorluk', 'sonuc', 'sure_sn', 'deneme', 'ipucu_kullanildi'];

  kontrol('her öğrenciye kalıcı listeden kod verildi',
    ogretmenDurum.players.every((p) => /^[EIC]-\d{2}$/.test(p.code || '')));
  kontrol('kodlar tekrarsız',
    new Set(ogretmenDurum.players.map((p) => p.code)).size === ogretmenDurum.players.length);
  kontrol('isim ↔ kod eşlemesi panelde var',
    Array.isArray(ogretmenDurum.roster) && ogretmenDurum.roster.length === ogretmenDurum.players.length);
  kontrol('öğrenci paketinde kod/eşleme SIZMIYOR',
    !JSON.stringify(ogrenciler[1].durum).match(/ogrenci_kod|roster|"code"/));
  kontrol('olay kaydı doldu', ogretmenDurum.measure.olay > 0);

  const csvKodlu = await metinAl('/teacher/rapor.csv?mod=kodlu', cerez);
  const basliklar = csvKodlu.body.replace(/^\uFEFF/, '').split('\r\n')[0].split(',');
  kontrol('CSV sütun adları standarda birebir uyuyor',
    JSON.stringify(basliklar) === JSON.stringify(STANDART));
  kontrol('CSV dosya adı standardı <oyun>_<grup>_<tarih>.csv',
    /filename="uzamsal-atolye_[eic]_\d{4}-\d{2}-\d{2}\.csv"/.test(csvKodlu.disposition || ''));
  const kodluSatir = csvKodlu.body.replace(/^\uFEFF/, '').split('\r\n')[1].split(',');
  kontrol('kodlu CSV isim değil KOD yazıyor',
    /^[EIC]-\d{2}$/.test(kodluSatir[4]) && !KADRO.some((k) => csvKodlu.body.includes(k.isim)));
  kontrol('kodlu CSV tüm öğrencileri tek dosyada topluyor',
    new Set(csvKodlu.body.split('\r\n').slice(1).filter(Boolean).map((r) => r.split(',')[4])).size > 1);
  kontrol('sonuc sütunu yalnız standart değerleri alıyor',
    csvKodlu.body.split('\r\n').slice(1).filter(Boolean)
      .every((r) => ['dogru', 'yanlis', 'atlandi'].includes(r.split(',')[9])));
  kontrol('chc etiketi kayda düştü',
    csvKodlu.body.split('\r\n').slice(1).filter(Boolean).every((r) => /Gv/.test(r.split(',')[7])));

  const csvIsimli = await metinAl('/teacher/rapor.csv?mod=isimli', cerez);
  const isimliBaslik = csvIsimli.body.replace(/^\uFEFF/, '').split('\r\n')[0].split(',');
  kontrol('isimli CSV standart 12 sütunu bozmadan isim ekliyor',
    JSON.stringify(isimliBaslik.slice(0, 13)) === JSON.stringify(STANDART) &&
    isimliBaslik[13] === 'ogrenci_ad' && isimliBaslik[14] === 'misafir' &&
    csvIsimli.body.includes(KADRO[0].isim));

  const rapor = await new Promise((ok) => ogretmen.emit('teacher:report', { sid: ogrenciler[1].sid }, ok));
  kontrol('öğrenci raporu üretildi', !!rapor && rapor.toplamGorev > 0);
  kontrol('raporda kategori bazlı döküm var', rapor.kategoriler.length > 0);
  kontrol('raporda ortalama süre ve seri var',
    rapor.ortalamaSure !== null && typeof rapor.enUzunSeri === 'number');

  const karne = await metinAl('/teacher/karne?sid=' + ogrenciler[1].sid, cerez);
  kontrol('tek öğrenci karnesi A4 yazdırılabilir',
    /@page[^}]*A4/.test(karne.body) && karne.body.includes('Öğrenci Karnesi'));
  const hepsi = await metinAl('/teacher/karneler', cerez);
  const sayfaSayisi = (hepsi.body.match(/class="sayfa"/g) || []).length;
  kontrol(`tüm karneler tek belgede (${sayfaSayisi} sayfa)`, sayfaSayisi === ogretmenDurum.players.length);

  const yetkisiz = await metinAl('/teacher/rapor.csv', null);
  kontrol('öğrenci CSV rotasına giremiyor', yetkisiz.status === 403);
  const yetkisizKarne = await metinAl('/teacher/karneler', null);
  kontrol('öğrenci karne rotasına giremiyor', yetkisizKarne.status === 403);

  // Önceki oturum CSV'si → "geçen oturuma göre değişim"
  const iceAktar = await new Promise((ok) =>
    ogretmen.emit('teacher:importPrev', { csv: csvIsimli.body }, ok));
  kontrol('önceki oturum CSV\'si içe aktarıldı', !!(iceAktar && iceAktar.ok));
  const rapor2 = await new Promise((ok) => ogretmen.emit('teacher:report', { sid: ogrenciler[1].sid }, ok));
  kontrol('raporda "geçen oturuma göre değişim" satırı belirdi', !!rapor2.onceki);

  // ---------------------------------------- misafir + öğrenci listesi yönetimi
  const misafir = await new Promise((ok) =>
    ogretmen.emit('teacher:guestAdd', { isim: 'Ziyaretçi Zeynep' }, ok));
  kontrol('misafir M-01 kodu aldı', !!(misafir && misafir.ok && misafir.ogrenci.kod === 'M-01'));

  // Lobide KALAN bir gözlemci: kart değişikliklerini canlı izler.
  const lobiGozcu = io(URL);
  let lobiSon = null;
  lobiGozcu.on('student:lobby', (v) => (lobiSon = v));

  const misafirEkran = io(URL);
  await bekle(350);
  kontrol('misafir isim kartları arasında göründü',
    lobiSon.ogrenciler.some((o) => o.kod === 'M-01' && o.misafir));
  await new Promise((ok) => misafirEkran.emit('student:pick', { kod: 'M-01' }, ok));
  await bekle(300);
  kontrol('misafir oyuna katıldı',
    ogretmenDurum.players.some((p) => p.code === 'M-01' && p.misafir));

  // Misafir bir görev cevaplasın ki CSV'de satırı olsun.
  ogretmen.emit('teacher:station', { index: 0 });
  await bekle(500);
  const mis = ogretmenDurum.players.find((p) => p.code === 'M-01');
  if (mis) {
    misafirEkran.emit('student:answer', { option: dogruCevap(GRUP, 'acinim', 0) });
    await bekle(400);
  }
  const csvM = await metinAl('/teacher/rapor.csv?mod=kodlu', cerez);
  const csvMi = await metinAl('/teacher/rapor.csv?mod=isimli', cerez);
  kontrol('misafir ARAŞTIRMA (kodlu) CSV\'sine girmiyor', !csvM.body.includes('M-01'));
  kontrol('misafir isimli CSV\'de "misafir" işaretiyle duruyor',
    csvMi.body.split('\r\n').some((r) => r.startsWith('2') && r.includes('M-01') && r.endsWith(',1')));

  const listeJson = await metinAl('/teacher/ogrenciler.json', cerez);
  const inen = JSON.parse(listeJson.body);
  kontrol('"Listeyi İndir" güncel listeyi veriyor',
    Array.isArray(inen.ogrenciler) && inen.ogrenciler.length === liste.ogrenciler.length);
  kontrol('indirilen listede MİSAFİR yok', !inen.ogrenciler.some((o) => o.kod === 'M-01'));
  kontrol('indirilen listede kodlar korundu',
    liste.ogrenciler.every((o) => inen.ogrenciler.some((x) => x.kod === o.kod && x.isim === o.isim)));

  // Pasifleştirme: kart listeden düşer ama kayıt ve kod korunur.
  const kurban = KADRO[KADRO.length - 1];
  await new Promise((ok) => ogretmen.emit('teacher:listUpdate', { kod: kurban.kod, aktif: false }, ok));
  await bekle(300);
  kontrol('pasifleştirilen öğrenci giriş kartlarından düştü',
    !lobiSon.ogrenciler.some((o) => o.kod === kurban.kod));
  const inen2 = JSON.parse((await metinAl('/teacher/ogrenciler.json', cerez)).body);
  kontrol('pasif öğrenci silinmedi, aktif:false oldu',
    inen2.ogrenciler.some((o) => o.kod === kurban.kod && o.aktif === false));
  await new Promise((ok) => ogretmen.emit('teacher:listUpdate', { kod: kurban.kod, aktif: true }, ok));

  // Serbest bırakma: kart yeniden seçilebilir olur.
  const birakilan = ogrenciler[2];
  ogretmen.emit('teacher:release', { kod: birakilan.kod });
  await bekle(350);
  kontrol('serbest bırakılan isim kartı yeniden seçilebilir',
    lobiSon.ogrenciler.some((o) => o.kod === birakilan.kod && !o.alinmis));
  misafirEkran.close();
  lobiGozcu.close();
  await bekle(200);

  // ------------------------------------------------- tek grup oturumu
  const baskaGrup = data.groups.e ? 'e' : 'c';
  ogretmen.emit('teacher:group', { group: baskaGrup });
  await bekle(400);
  kontrol('grup değişince eski oyuncular sahne DIŞINA alındı',
    ogretmenDurum.farkliGrup.length > 0 && ogretmenDurum.players.length === 0);
  kontrol('sayaçlar yalnız aktif grubu sayıyor', ogretmenDurum.leaderboard.length === 0);
  kontrol('grup değişince takımlar dağıtıldı',
    ogretmenDurum.game.teamMode === false && ogretmenDurum.teams.length === 0);
  const tasinacak = ogretmenDurum.farkliGrup[0];
  ogretmen.emit('teacher:moveToActive', { sid: tasinacak.sid });
  await bekle(300);
  kontrol('farklı gruptaki oyuncu aktif gruba taşınabiliyor',
    ogretmenDurum.players.some((p) => p.sid === tasinacak.sid));
  ogretmen.emit('teacher:group', { group: GRUP });
  await bekle(300);

  // ------------------------------------------------------------ kapanış
  const olayOnce = ogretmenDurum.measure.olay;
  ogretmen.emit('teacher:reset', {});
  await bekle(300);
  kontrol('sıfırlama tüm puanları temizledi', ogretmenDurum.players.every((p) => p.score === 0));
  kontrol('sıfırlama ölçüm kayıtlarını SİLMEDİ', ogretmenDurum.measure.olay === olayOnce);

  console.log(hata ? `\n❌ ${hata} kontrol başarısız` : '\n✅ Tüm kontroller geçti');
  ogrenciler.forEach((o) => o.s.close());
  ogretmen.close();
  process.exit(hata ? 1 : 0);
}

main().catch((e) => {
  console.error('test hatası:', e);
  process.exit(1);
});
