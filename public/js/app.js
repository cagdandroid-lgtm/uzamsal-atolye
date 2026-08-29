/* Öğrenci istemcisi — tüm oyun durumu sunucudan gelir, burası yalnız gösterir. */
(function () {
  'use strict';
  const el = Ciz.el;
  const $ = (id) => document.getElementById(id);
  const EKRANLAR = ['Lobi', 'Bilgi', 'Gorev', 'Bekleme', 'Bonus', 'Sonuc', 'Sirala', 'Final', 'Takim'];

  const socket = io({ reconnectionDelayMax: 4000 });
  let sid = localStorage.getItem('uzamsal-sid') || '';
  let girdi = false; // adını seçip oyuna girdi mi
  let durum = null;
  let imzaOnceki = '';
  let sayacZaman = null;
  let saatFarki = 0;
  let insaKontrol = null;

  // ------------------------------------------------------------------ giriş
  /*
   * SINIF OTURUMU MODELİ: öğrenci isim yazmaz, grup seçmez.
   * Ekran açılınca sunucudan lobi paketi gelir (bekleme ya da isim kartları);
   * öğrenci kendi adına dokununca 'student:pick' ile o koda bağlanır.
   */
  socket.on('student:lobby', (v) => {
    if (girdi) return; // oyundaki öğrenciyi lobi paketleri etkilemez
    goster('Lobi');
    $('ustCubuk').hidden = true;
    Lobi.ciz($('ekranLobi'), v, sec);
  });

  function sec(kod) {
    socket.emit('student:pick', { kod }, (cevap) => {
      if (!cevap || cevap.error) {
        return Lobi.hata($('ekranLobi'), (cevap && cevap.error) || 'Bağlanamadım, tekrar dene.');
      }
      girildi(cevap);
    });
  }

  function girildi(cevap) {
    girdi = true;
    sid = cevap.sid;
    localStorage.setItem('uzamsal-sid', sid);
    localStorage.setItem('uzamsal-kod', cevap.kod);
    window.TAKIM_FIKIR = cevap.ideas;
    window.TAKIM_RENK = cevap.colors;
    Lobi.kapat();
    $('ustCubuk').hidden = false;
    Ses.katil();
  }

  /** Kopan bağlantı: oturum kimliğiyle sessizce kaldığı yerden devam eder. */
  function geriDon() {
    if (!sid) return;
    socket.emit('student:rejoin', { sid }, (cevap) => {
      if (cevap && cevap.ok) girildi(cevap);
      else {
        // Oturum sunucuda yok (sıfırlanmış olabilir) → lobiye dön.
        girdi = false;
        localStorage.removeItem('uzamsal-sid');
        sid = '';
      }
    });
  }
  geriDon();

  $('sesDugme').addEventListener('click', () => {
    $('sesDugme').textContent = Ses.degistir() ? '🔊' : '🔇';
  });
  $('sesDugme').textContent = Ses.acik ? '🔊' : '🔇';

  socket.on('student:kicked', (mesaj) => {
    localStorage.removeItem('uzamsal-sid');
    document.body.innerHTML = `<main class="kapak"><div class="kart"><h1>👋 Görüşürüz</h1><p>${mesaj}</p></div></main>`;
  });

  socket.on('connect', geriDon);

  socket.on('student:state', (v) => {
    durum = v;
    saatFarki = v.serverNow - Date.now();
    document.body.className = 'tema-' + (v.theme || 'e');
    ciz(v);
  });

  socket.on('team:draft', (d) => {
    if (insaKontrol && d.draft && d.draft.cells) insaKontrol.setTaslak(d.draft.cells);
  });

  // ----------------------------------------------------------------- çizim
  function goster(ad) {
    EKRANLAR.forEach((e) => {
      const n = $('ekran' + e);
      if (!n) return;
      if (n.hidden === false && e !== ad && n._temizle) {
        n._temizle();
        n._temizle = null;
      }
      n.hidden = e !== ad;
    });
    if (ad !== 'Bekleme') MiniOyun.kapat();
    if (ad !== 'Gorev') insaKontrol = null;
  }

  function ciz(v) {
    if (!girdi) return; // henüz adını seçmedi: lobi ekranı yönetiyor
    ustCubuk(v);
    const imza = [
      v.phase, v.paused, v.answered, v.sahneDisi,
      v.station && v.station.index, v.round && v.round.index,
      v.reveal && v.reveal.stage, v.reveal && v.reveal.optedOut,
      v.team && v.team.named, v.teamMode,
    ].join('|');
    // Aynı durum tekrar gelirse yeniden çizme: seçim, animasyon ve konfeti tekrarlanmasın.
    if (imza === imzaOnceki) return;
    imzaOnceki = imza;

    // Farklı gruptan girildiyse görev gelmez; öğretmen paneliden düzeltir.
    if (v.sahneDisi) {
      return bilgi('⏳', 'Şu an başka bir grup oynuyor',
        'Öğretmenin seni birazdan alacak. Ekranını açık tut.');
    }
    if (v.reveal) return goster('Sirala'), Ekran.sirala($('ekranSirala'), v.reveal, cekil);
    if (v.paused) return bilgi('⏸️', 'Öğretmeninizi dinleyin', 'Süreler donduruldu.');
    if (v.phase === 'final') return goster('Final'), Ekran.final($('ekranFinal'), v.final || {});
    if (v.teamMode && v.team && !v.team.named) return takimEkrani(v);

    if (v.phase === 'task') {
      if (v.task) {
        goster('Gorev');
        Ses.tur();
        insaKontrol = Istasyon.ciz($('ekranGorev'), v.task, cevapla, taslak);
      } else if (v.answered) {
        beklemeEkrani();
      } else {
        bilgi('⏳', 'Görev hazırlanıyor…', '');
      }
      return;
    }
    if (v.phase === 'between') {
      if (v.result) {
        goster('Sonuc');
        Ekran.sonuc($('ekranSonuc'), v.result);
      } else {
        bilgi('🚏', 'İstasyon tamamlandı', 'Öğretmenin sıradaki istasyonu açmasını bekliyoruz.');
      }
      return;
    }
    bilgi('🧊', 'Hoş geldin, ' + (v.me ? v.me.name : ''), 'Öğretmenin oyunu başlatmasını bekliyoruz.');
  }

  function ustCubuk(v) {
    $('ustCubuk').hidden = !v.me;
    $('rozetIstasyon').textContent = v.station
      ? `${v.station.emoji} ${v.station.name} · ${v.round ? v.round.index + 1 : '–'}/${v.round ? v.round.total : '–'}`
      : '🎯 Hazırlık';
    $('rozetPuan').textContent = '⭐ ' + (v.me ? v.me.score : 0);
    const seri = $('rozetSeri');
    seri.hidden = !(v.me && v.me.streak > 1);
    if (!seri.hidden) seri.textContent = '🔥'.repeat(Math.min(5, v.me.streak)) + ' ' + v.me.streak;
    sayacKur(v);
  }

  function sayacKur(v) {
    const n = $('sayac');
    if (sayacZaman) clearInterval(sayacZaman);
    if (v.phase !== 'task' || !v.deadline || v.answered || v.paused) {
      n.hidden = true;
      return;
    }
    n.hidden = false;
    const tik = () => {
      const kalan = Math.max(0, Math.ceil((v.deadline - (Date.now() + saatFarki)) / 1000));
      n.textContent = '⏱ ' + kalan;
      n.classList.toggle('az', kalan <= 10);
    };
    tik();
    sayacZaman = setInterval(tik, 250);
  }

  function bilgi(ikon, baslik, alt) {
    goster('Bilgi');
    const k = $('ekranBilgi');
    k.innerHTML = '';
    const kart = el('div', 'kart buyuk-mesaj');
    kart.appendChild(el('span', 'ikon', ikon));
    kart.appendChild(el('h2', null, baslik));
    if (alt) kart.appendChild(el('p', 'ipucu', alt));
    k.appendChild(kart);
  }

  // ---------------------------------------------------------------- cevap
  function cevapla(payload) {
    socket.emit('student:answer', payload);
  }
  function taslak(payload) {
    if (durum && durum.teamMode) socket.emit('student:draft', payload);
  }
  function cekil(deger) {
    socket.emit('student:optout', { value: deger });
  }

  // -------------------------------------------- bekleme + tavansız yol
  function beklemeEkrani() {
    goster('Bekleme');
    MiniOyun.baslat($('miniOyun'));
  }

  $('bonusDugme').addEventListener('click', () => {
    socket.emit('student:bonus', {}, (task) => {
      if (!task) {
        $('beklemeBaslik').textContent = '✅ Bu istasyondaki her şeyi bitirdin!';
        return;
      }
      goster('Bonus');
      const k = $('ekranBonus');
      k.innerHTML = '';
      const ust = el('div', 'kart');
      ust.appendChild(el('h3', null, '🧩 Ek görev'));
      ust.appendChild(el('p', 'ipucu', 'Doğru yaparsan ekstra puan kazanırsın; yanlış cevap seriyi bozmaz.'));
      k.appendChild(ust);
      const alan = el('div');
      k.appendChild(alan);
      Istasyon.ciz(alan, task, (payload) => {
        socket.emit('student:bonus:answer', payload, (sonuc) => {
          if (sonuc && sonuc.correct) {
            Ses.dogru();
            Efekt.konfeti(24);
          } else Ses.yanlis();
          beklemeEkrani();
        });
      });
      const geri = el('button', 'btn btn-gri btn-kucuk', '← Vazgeç');
      geri.addEventListener('click', beklemeEkrani);
      k.appendChild(geri);
    });
  });

  $('yildizDugme').addEventListener('click', () => {
    socket.emit('student:star', {}, (gorev) => {
      if (!gorev) return;
      goster('Bonus');
      const k = $('ekranBonus');
      k.innerHTML = '';
      const kart = el('div', 'kart');
      kart.appendChild(el('h3', null, '⭐ Derinlik görevi'));
      kart.appendChild(el('p', null, gorev.prompt));
      const alan = document.createElement('textarea');
      alan.rows = 4;
      alan.style.width = '100%';
      alan.style.borderRadius = '12px';
      alan.style.padding = '10px';
      kart.appendChild(alan);
      const gonder = el('button', 'btn btn-yesil', '📨 Gönder');
      gonder.addEventListener('click', () => {
        socket.emit('student:star:answer', { text: alan.value }, (c) => {
          if (c && c.ok) {
            Ses.dogru();
            beklemeEkrani();
          }
        });
      });
      const geri = el('button', 'btn btn-gri btn-kucuk', '← Vazgeç');
      geri.addEventListener('click', beklemeEkrani);
      kart.append(gonder, geri);
      k.appendChild(kart);
    });
  });

  // -------------------------------------------------------- takım hazırlığı
  function takimEkrani(v) {
    goster('Takim');
    const k = $('ekranTakim');
    k.innerHTML = '';
    const kart = el('div', 'kart');
    kart.appendChild(el('h2', null, '🤝 Takım hazırlığı'));
    kart.appendChild(el('p', null, 'Eşin: ' + v.team.members.filter((m) => !m.me).map((m) => m.name).join(', ')));
    kart.appendChild(el('p', 'ipucu', 'Birlikte karar verin — ilk onaylanan geçerli olur.'));

    const isim = document.createElement('input');
    isim.maxLength = 24;
    isim.placeholder = 'Takım adınız';
    isim.value = (window.TAKIM_FIKIR || [])[Math.floor(Math.random() * 8)] || 'Küp Kâşifleri';
    isim.style.cssText = 'width:100%;min-height:46px;border-radius:14px;padding:8px 12px;border:2px solid var(--cizgi)';
    kart.appendChild(isim);

    const oneri = el('div', 'kumanda');
    (window.TAKIM_FIKIR || []).slice(0, 6).forEach((f) => {
      const b = el('button', 'btn btn-gri btn-kucuk', f);
      b.addEventListener('click', () => {
        isim.value = f;
        Ses.tik();
      });
      oneri.appendChild(b);
    });
    kart.appendChild(oneri);

    let renkId = null;
    const renkler = el('div', 'kumanda');
    (window.TAKIM_RENK || []).forEach((c) => {
      const b = el('button', 'btn btn-kucuk', c.name);
      b.style.background = c.hex;
      b.addEventListener('click', () => {
        renkId = c.id;
        [...renkler.children].forEach((x) => (x.style.outline = ''));
        b.style.outline = '4px solid var(--metin)';
        Ses.tik();
      });
      renkler.appendChild(b);
    });
    kart.append(el('p', 'ipucu', 'Takım renginiz:'), renkler);

    const onay = el('button', 'btn btn-yesil', '✅ Hazırız!');
    onay.addEventListener('click', () => socket.emit('student:team', { name: isim.value, colorId: renkId }));
    kart.appendChild(onay);
    k.appendChild(kart);
  }
})();
