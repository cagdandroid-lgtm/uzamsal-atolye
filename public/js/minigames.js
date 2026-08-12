/* Bekleme mini oyunları — tamamen istemcide çalışır, sunucuya yük bindirmez,
   asıl oyunun puanına HİÇBİR etkisi yoktur (yalnız kozmetik bekleme rekoru).
   Katalogdan seçilen üçlü: 4-Simon, 11-Hızlı işlem kartları, 12-Engelden atlama.
   (Balon patlatma, yıldız yakalama ve top sektirme istek üzerine elenmiştir;
    ayrıca asıl oyunun mekaniğine benzeyen labirent/piksel boyama da elenmiştir.) */
(function (global) {
  'use strict';

  const el = (t, c, x) => {
    const n = document.createElement(t);
    if (c) n.className = c;
    if (x !== undefined) n.textContent = x;
    return n;
  };
  const rekorAl = (k) => Number(localStorage.getItem('rekor-' + k) || 0);
  const rekorYaz = (k, v) => {
    if (v > rekorAl(k)) localStorage.setItem('rekor-' + k, v);
  };

  function baslik(kap, ad, altyazi) {
    kap.appendChild(el('h3', null, ad));
    kap.appendChild(el('p', 'ipucu', altyazi + ' · Puanı etkilemez, sırf keyif için.'));
  }

  // ------------------------------------------------ 1) Sinyal Kulesi (Simon)
  function sinyalKulesi(kap) {
    baslik(kap, '📡 Sinyal Kulesi', 'Kulenin gönderdiği sinyal dizisini aynı sırayla tekrarla');
    const skor = el('p', null, 'Dizi: 0  ·  Rekor: ' + rekorAl('simon'));
    kap.appendChild(skor);
    const izgara = el('div', 'pad-izgara');
    const padler = [
      { renk: '#e8615a', ikon: '▲', nota: 392 },
      { renk: '#3f8ce8', ikon: '●', nota: 523 },
      { renk: '#3fa96b', ikon: '■', nota: 659 },
      { renk: '#e8b13f', ikon: '◆', nota: 784 },
    ].map((p, i) => {
      const d = el('div', 'pad', p.ikon);
      d.style.background = p.renk;
      d.addEventListener('click', () => bas(i));
      izgara.appendChild(d);
      return { ...p, node: d };
    });
    kap.appendChild(izgara);

    let dizi = [];
    let adim = 0;
    let oynatiliyor = true;
    const zamanlar = [];
    const parlat = (i) =>
      new Promise((ok) => {
        padler[i].node.classList.add('parla');
        Ses.pop();
        zamanlar.push(setTimeout(() => {
          padler[i].node.classList.remove('parla');
          ok();
        }, 380));
      });

    async function goster() {
      oynatiliyor = true;
      for (const i of dizi) {
        await parlat(i);
        await new Promise((ok) => zamanlar.push(setTimeout(ok, 180)));
      }
      oynatiliyor = false;
      adim = 0;
    }
    function ekle() {
      dizi.push(Math.floor(Math.random() * 4));
      skor.textContent = `Dizi: ${dizi.length - 1}  ·  Rekor: ${rekorAl('simon')}`;
      goster();
    }
    function bas(i) {
      if (oynatiliyor) return;
      parlat(i);
      if (dizi[adim] === i) {
        adim++;
        if (adim === dizi.length) {
          rekorYaz('simon', dizi.length);
          zamanlar.push(setTimeout(ekle, 600));
        }
      } else {
        Ses.yanlis();
        dizi = [];
        skor.textContent = 'Yeniden başlıyoruz… · Rekor: ' + rekorAl('simon');
        zamanlar.push(setTimeout(ekle, 900));
      }
    }
    ekle();
    return () => zamanlar.forEach(clearTimeout);
  }

  // ------------------------------------------- 2) Hızlı işlem kartları
  function hizliHesap(kap) {
    baslik(kap, '⚡ Hızlı Hesap', 'Doğru sonucu seç, seriyi uzat');
    const skor = el('p', null, 'Seri: 0  ·  Rekor: ' + rekorAl('hesap'));
    kap.appendChild(skor);
    const soru = el('div', 'buyuk-mesaj');
    const metin = el('div', 'sayi');
    metin.style.fontSize = '2.4rem';
    metin.style.fontWeight = '800';
    soru.appendChild(metin);
    kap.appendChild(soru);
    const secim = el('div', 'secenekler');
    kap.appendChild(secim);

    let seri = 0;
    const zamanlar = [];
    function yeni() {
      const a = 2 + Math.floor(Math.random() * 9);
      const b = 2 + Math.floor(Math.random() * 9);
      const carp = Math.random() < 0.5;
      const dogru = carp ? a * b : a + b;
      metin.textContent = `${a} ${carp ? '×' : '+'} ${b} = ?`;
      const set = new Set([dogru]);
      while (set.size < 4) set.add(Math.max(1, dogru + (Math.floor(Math.random() * 11) - 5)));
      const liste = [...set].sort(() => Math.random() - 0.5);
      secim.innerHTML = '';
      liste.forEach((v) => {
        const b2 = el('div', 'secenek');
        b2.style.minHeight = '70px';
        b2.appendChild(el('div', 'sayi', String(v)));
        b2.addEventListener('click', () => {
          if (v === dogru) {
            seri++;
            rekorYaz('hesap', seri);
            Ses.pop();
          } else {
            seri = 0;
            Ses.yanlis();
          }
          skor.textContent = `Seri: ${seri}  ·  Rekor: ${rekorAl('hesap')}`;
          zamanlar.push(setTimeout(yeni, 220));
        });
        secim.appendChild(b2);
      });
    }
    yeni();
    return () => zamanlar.forEach(clearTimeout);
  }

  // ------------------------------------ 3) Engelden atlama koşusu (bloklar)
  function blokKosusu(kap) {
    baslik(kap, '🏃 Blok Koşusu', 'Dokun ya da boşluğa bas, blokların üstünden atla');
    const skor = el('p', null, 'Mesafe: 0  ·  Rekor: ' + rekorAl('kosu'));
    kap.appendChild(skor);
    const tuval = el('canvas', 'mini-tuval');
    tuval.width = 340;
    tuval.height = 340;
    kap.appendChild(tuval);
    const g = tuval.getContext('2d');

    const yer = 250;
    let y = yer;
    let vy = 0;
    let engeller = [{ x: 400, w: 22, h: 34 }];
    let mesafe = 0;
    let hiz = 3.1;
    let calisiyor = true;
    let raf = 0;

    function zipla() {
      if (y >= yer - 1) {
        vy = -9.4;
        Ses.tik();
      }
    }
    const tikla = (e) => {
      e.preventDefault();
      zipla();
    };
    const tus = (e) => {
      if (e.code === 'Space' || e.code === 'ArrowUp') zipla();
    };
    tuval.addEventListener('pointerdown', tikla);
    window.addEventListener('keydown', tus);

    function cerceve() {
      if (!calisiyor) return;
      raf = requestAnimationFrame(cerceve);
      vy += 0.55;
      y = Math.min(yer, y + vy);
      mesafe += hiz / 12;
      hiz = Math.min(6.5, 3.1 + mesafe / 120);

      engeller.forEach((o) => (o.x -= hiz));
      if (engeller[engeller.length - 1].x < 200) {
        engeller.push({ x: 340 + Math.random() * 160, w: 18 + Math.random() * 16, h: 26 + Math.random() * 22 });
      }
      engeller = engeller.filter((o) => o.x > -40);

      const kutu = { x: 60, y: y - 30, w: 26, h: 30 };
      for (const o of engeller) {
        if (kutu.x < o.x + o.w && kutu.x + kutu.w > o.x && kutu.y + kutu.h > yer - o.h) {
          rekorYaz('kosu', Math.floor(mesafe));
          Ses.yanlis();
          mesafe = 0;
          hiz = 3.1;
          engeller = [{ x: 400, w: 22, h: 34 }];
          break;
        }
      }
      skor.textContent = `Mesafe: ${Math.floor(mesafe)}  ·  Rekor: ${rekorAl('kosu')}`;

      const stil = getComputedStyle(document.body);
      g.clearRect(0, 0, 340, 340);
      g.fillStyle = stil.getPropertyValue('--zemin2') || '#fff';
      g.fillRect(0, 0, 340, 340);
      g.strokeStyle = stil.getPropertyValue('--cizgi') || '#ddd';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(0, yer);
      g.lineTo(340, yer);
      g.stroke();
      g.fillStyle = stil.getPropertyValue('--vurgu') || '#ff7a45';
      g.fillRect(kutu.x, kutu.y, kutu.w, kutu.h);
      g.fillStyle = stil.getPropertyValue('--vurgu2') || '#3f8ce8';
      engeller.forEach((o) => g.fillRect(o.x, yer - o.h, o.w, o.h));
      g.fillStyle = stil.getPropertyValue('--metin') || '#222';
      g.font = '600 14px Poppins, sans-serif';
      g.fillText('🧱', 8, 24);
    }
    cerceve();

    return () => {
      calisiyor = false;
      cancelAnimationFrame(raf);
      tuval.removeEventListener('pointerdown', tikla);
      window.removeEventListener('keydown', tus);
    };
  }

  const OYUNLAR = [sinyalKulesi, hizliHesap, blokKosusu];
  let durdur = null;

  /** Her bekleme anında rastgele biri açılır. */
  function baslat(kap) {
    kapat();
    kap.innerHTML = '';
    const secilen = OYUNLAR[Math.floor(Math.random() * OYUNLAR.length)];
    durdur = secilen(kap) || null;
  }
  function kapat() {
    if (durdur) durdur();
    durdur = null;
  }

  global.MiniOyun = { baslat, kapat };
})(window);
