/*
 * SINIF OTURUMU GİRİŞİ — öğrenci ekranı.
 *
 * İsim YAZILMAZ, grup SEÇİLMEZ. İki durum vardır:
 *   1) Öğretmen henüz set seçmedi → ortam animasyonlu, SAYAÇSIZ bekleme ekranı.
 *   2) Set seçildi → aynı bağlantıdan aktif grubun isim kartları düşer
 *      (yenileme gerekmez); öğrenci kendi adına dokunup girer.
 *
 * Sunucudan gelen pakette YALNIZ aktif grubun öğrencileri vardır — başka
 * grupların isimleri ya da sayısı bu ekrana hiç ulaşmaz.
 */
window.Lobi = (function () {
  'use strict';
  const el = Ciz.el;

  // ---------------------------------------------------------- ortam animasyonu
  /*
   * Süzülen küpler: düşük yoğunluk, yavaş hareket, CPU dostu.
   * prefers-reduced-motion açıksa hiç çizilmez (tek kare durur).
   */
  function Ambiyans(tuval) {
    const ctx = tuval.getContext('2d');
    const sakin = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let parcalar = [];
    let calisiyor = true;
    let raf = null;
    let en = 0;
    let boy = 0;

    function olcekle() {
      const o = Math.min(window.devicePixelRatio || 1, 2);
      en = tuval.clientWidth;
      boy = tuval.clientHeight;
      tuval.width = Math.round(en * o);
      tuval.height = Math.round(boy * o);
      ctx.setTransform(o, 0, 0, o, 0, 0);
    }

    function kur() {
      olcekle();
      // Ekran alanına göre az sayıda parça (en çok 26).
      const adet = Math.min(26, Math.round((en * boy) / 26000) + 8);
      parcalar = [];
      for (let i = 0; i < adet; i++) {
        parcalar.push({
          x: Math.random() * en,
          y: Math.random() * boy,
          b: 14 + Math.random() * 26, // boyut
          hiz: 0.10 + Math.random() * 0.22, // px/kare — yavaş
          don: Math.random() * Math.PI,
          donHiz: (Math.random() - 0.5) * 0.004,
          saydam: 0.10 + Math.random() * 0.16,
        });
      }
    }

    /** Basit izometrik küp taslağı — temaya uygun, sade çizgi. */
    function kup(p) {
      const y = p.b / 2;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.don);
      ctx.globalAlpha = p.saydam;
      ctx.strokeStyle = getComputedStyle(document.body).getPropertyValue('--vurgu2') || '#3f8ce8';
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      // üst yüz
      ctx.beginPath();
      ctx.moveTo(0, -y);
      ctx.lineTo(y, -y / 2);
      ctx.lineTo(0, 0);
      ctx.lineTo(-y, -y / 2);
      ctx.closePath();
      ctx.stroke();
      // yan yüzler
      ctx.beginPath();
      ctx.moveTo(-y, -y / 2);
      ctx.lineTo(-y, y / 2);
      ctx.lineTo(0, y);
      ctx.lineTo(0, 0);
      ctx.moveTo(0, y);
      ctx.lineTo(y, y / 2);
      ctx.lineTo(y, -y / 2);
      ctx.stroke();
      ctx.restore();
    }

    function kare() {
      if (!calisiyor) return;
      ctx.clearRect(0, 0, en, boy);
      for (const p of parcalar) {
        p.y -= p.hiz;
        p.don += p.donHiz;
        if (p.y < -p.b) {
          p.y = boy + p.b;
          p.x = Math.random() * en;
        }
        kup(p);
      }
      raf = requestAnimationFrame(kare);
    }

    const boyutDegisti = () => { kur(); if (sakin) tekKare(); };
    function tekKare() {
      ctx.clearRect(0, 0, en, boy);
      for (const p of parcalar) kup(p);
    }

    kur();
    if (sakin) tekKare();
    else raf = requestAnimationFrame(kare);
    window.addEventListener('resize', boyutDegisti);

    return {
      dur() {
        calisiyor = false;
        if (raf) cancelAnimationFrame(raf);
        window.removeEventListener('resize', boyutDegisti);
      },
    };
  }

  // ------------------------------------------------------------------- çizim
  let ambiyans = null;
  let sonImza = '';

  function ambiyansKur(kap) {
    if (ambiyans) return;
    const tuval = el('canvas', 'ambiyans');
    tuval.setAttribute('aria-hidden', 'true');
    kap.appendChild(tuval);
    // Tuval ölçüsü CSS'ten gelsin diye bir kare bekle.
    requestAnimationFrame(() => {
      if (tuval.isConnected) ambiyans = Ambiyans(tuval);
    });
  }

  function kapat() {
    if (ambiyans) ambiyans.dur();
    ambiyans = null;
    sonImza = '';
  }

  /**
   * @param kap    #ekranLobi
   * @param v      sunucudan gelen lobi paketi
   * @param sec    (kod) => void — isim kartına dokunulduğunda
   */
  function ciz(kap, v, sec) {
    const imza = [
      v.hazir, v.tema, v.kilit,
      (v.ogrenciler || []).map((o) => o.kod + (o.alinmis ? '1' : '0')).join(','),
    ].join('|');
    if (imza === sonImza) return; // gereksiz yeniden çizim yok
    sonImza = imza;

    kap.innerHTML = '';
    ambiyans = null;
    ambiyansKur(kap);
    if (v.tema) document.body.className = 'tema-' + v.tema;

    kap.appendChild(v.hazir ? kartlar(v, sec) : bekleme());
  }

  /** 1) Öğretmen henüz seçim yapmadı — sayaç YOK, yalnız sakin bir bekleyiş. */
  function bekleme() {
    const k = el('div', 'kart lobi-kart bekleyis');
    k.appendChild(el('div', 'bekleyis-ikon', '🧊'));
    k.appendChild(el('h1', null, 'Uzamsal Atölye'));
    k.appendChild(el('h2', 'bekleyis-baslik', 'Öğretmenini bekle'));
    k.appendChild(el('p', 'ipucu', 'Atölye birazdan açılacak. Ekranını açık tut — hazır olunca burası kendiliğinden değişecek.'));
    const noktalar = el('div', 'bekleyis-nokta');
    noktalar.append(el('i'), el('i'), el('i'));
    k.appendChild(noktalar);
    return k;
  }

  /** 2) Set seçildi — AKTİF grubun isim kartları. */
  function kartlar(v, sec) {
    const k = el('div', 'kart lobi-kart');
    k.appendChild(el('h1', null, '🧊 Uzamsal Atölye'));
    k.appendChild(el('h2', 'lobi-baslik', 'Adına dokun ve başla!'));

    const liste = v.ogrenciler || [];
    if (!liste.length) {
      k.appendChild(el('p', 'uyari', '⚠️ Bu atölye için henüz isim listesi yok. Öğretmenine söyle.'));
      return k;
    }

    const izgara = el('div', 'isim-izgara');
    liste.forEach((o) => {
      const kart = el('button', 'isim-kart' + (o.alinmis ? ' alinmis' : ''));
      kart.type = 'button';
      kart.disabled = !!o.alinmis;

      const balon = el('span', 'avatar', o.bas);
      balon.style.setProperty('--balon', renk(o.kod));
      kart.appendChild(balon);
      kart.appendChild(el('span', 'isim', o.isim));
      // Bilgi yalnız renk/solukluk ile verilmez: rozet metni de eklenir.
      kart.appendChild(el('span', 'kart-rozet', o.alinmis ? '🎮 oyunda' : (o.misafir ? '🎫 misafir' : 'hazır')));
      if (o.alinmis) kart.setAttribute('aria-disabled', 'true');

      kart.addEventListener('click', () => {
        if (o.alinmis) return;
        Ses.tik();
        kart.classList.add('seciliyor');
        sec(o.kod);
      });
      izgara.appendChild(kart);
    });
    k.appendChild(izgara);

    if (v.kilit) k.appendChild(el('p', 'ipucu', '🔒 Girişler kilitli — adın listede yoksa öğretmenine söyle.'));
    k.appendChild(el('p', 'ipucu', 'Adını göremiyorsan öğretmenine söyle.'));
    return k;
  }

  /** Koddan sabit bir avatar rengi (aynı öğrenci hep aynı renk). */
  const PALET = ['#ff7a45', '#3f8ce8', '#3fa96b', '#8a63d2', '#e8913f', '#2fa8a8', '#e8615a', '#5c8ae6'];
  function renk(kod) {
    let t = 0;
    for (let i = 0; i < kod.length; i++) t = (t * 31 + kod.charCodeAt(i)) % 997;
    return PALET[t % PALET.length];
  }

  function hata(kap, mesaj) {
    sonImza = ''; // sonraki pakette yeniden çizilsin
    const k = kap.querySelector('.lobi-kart');
    if (!k) return;
    let u = k.querySelector('.lobi-hata');
    if (!u) {
      u = el('p', 'uyari lobi-hata');
      k.appendChild(u);
    }
    u.textContent = '⚠️ ' + mesaj;
    k.querySelectorAll('.seciliyor').forEach((n) => n.classList.remove('seciliyor'));
  }

  return { ciz, kapat, hata };
})();
