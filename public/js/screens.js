/* Sonuç sahnesi, sıralama gösterimi ve final ekranları. */
(function (global) {
  'use strict';
  const el = Ciz.el;

  function podyum(liste, baslik) {
    const kutu = el('div', 'podyum');
    if (baslik) kutu.appendChild(el('h3', null, baslik));
    // Gerilim için alttan üste doğru belirir.
    liste.slice().reverse().forEach((s, i) => {
      const satir = el('div', 'sira' + (s.me ? ' benim' : ''));
      satir.style.animationDelay = i * 0.28 + 's';
      const madalya = ['🥇', '🥈', '🥉'][s.pos - 1] || s.pos + '.';
      satir.appendChild(el('span', 'yer', madalya));
      satir.appendChild(el('span', null, s.name + (s.me ? ' (sen)' : '')));
      satir.appendChild(el('span', 'puan', s.score + ' p'));
      if (s.color) satir.style.borderColor = s.color;
      kutu.appendChild(satir);
    });
    return kutu;
  }

  /** Soru arası sonuç sahnesi: önce kişisel sonuç, sonra podyum. */
  function sonuc(kap, r) {
    kap.innerHTML = '';
    const bas = el('div', 'buyuk-mesaj');
    if (r.correct) {
      bas.appendChild(el('span', 'ikon', '🎉'));
      bas.appendChild(el('h2', null, 'Doğru!'));
      Ses.dogru();
      Efekt.konfeti(36);
    } else if (r.timeout) {
      bas.appendChild(el('span', 'ikon', '⏳'));
      bas.appendChild(el('h2', null, 'Süre doldu — bir dahakine yetişirsin!'));
      Ses.yanlis();
    } else {
      bas.appendChild(el('span', 'ikon', '💪'));
      bas.appendChild(el('h2', null, 'Bu sefer olmadı, devam!'));
      Ses.yanlis();
    }
    if (r.accuracy !== null && r.accuracy !== undefined && !r.correct && r.accuracy > 0) {
      bas.appendChild(el('p', 'ipucu', `Yapının %${r.accuracy}'i doğruydu.`));
    }
    const puan = el('div');
    puan.style.fontSize = '2rem';
    puan.style.fontWeight = '800';
    puan.textContent = '0';
    bas.appendChild(puan);
    bas.appendChild(el('p', 'ipucu', 'kazanılan puan'));
    kap.appendChild(bas);
    Efekt.sayacAnimasyonu(puan, r.points || 0);

    if (r.detail && r.points) {
      kap.appendChild(el('p', 'ipucu',
        `temel ${r.detail.base} + hız ${r.detail.speed}` +
        (r.detail.mult > 1 ? ` × seri ${r.detail.mult}` : '')));
    }
    if (r.streak > 1) {
      const seri = el('p', 'seri');
      const alev = el('span', 'alev', '🔥'.repeat(Math.min(5, r.streak)));
      alev.style.fontSize = Math.min(2.2, 1 + r.streak * 0.18) + 'rem';
      seri.append(alev, el('b', null, ` ${r.streak} doğru üst üste!`));
      kap.appendChild(seri);
    }

    const bilgi = el('div', 'kart');
    bilgi.style.marginTop = '12px';
    if (r.rankDelta > 0) bilgi.appendChild(el('p', null, `▲ ${r.rankDelta} sıra yükseldin!`));
    else if (r.rankDelta < 0) bilgi.appendChild(el('p', null, `▼ ${-r.rankDelta} sıra geriledin, toparlarız.`));
    bilgi.appendChild(el('p', null, `Sıran: ${r.rank}/${r.total}`));
    if (r.gapAbove !== null && r.gapAbove !== undefined && r.rank > 1) {
      bilgi.appendChild(el('p', null, `🏃 Öndeki oyuncuya ${r.gapAbove} puan!`));
    }
    kap.appendChild(bilgi);

    if (r.podium && r.podium.length) {
      setTimeout(() => kap.appendChild(podyum(r.podium, '🏆 İlk 5')), 900);
    }
  }

  /** Üç aşamalı sıralama gösterimi (öğrenci tarafı). */
  function sirala(kap, rev, gonder) {
    kap.innerHTML = '';
    if (rev.stage === 'wait' || rev.stage === 'confirm') {
      kap.appendChild(el('h2', null, '📊 Sıralamalar birazdan ekranına gelecek'));
      const geri = el('div', 'sayac');
      geri.style.fontSize = '2.4rem';
      kap.appendChild(geri);
      const tik = () => {
        const kalan = Math.max(0, Math.ceil((rev.endsAt - Date.now()) / 1000));
        geri.textContent = rev.stage === 'wait' ? kalan + ' sn' : 'Öğretmen bekleniyor…';
      };
      tik();
      const z = setInterval(tik, 250);
      kap.dataset.temizle = '1';
      kap._temizle = () => clearInterval(z);

      const d = el('button', 'btn ' + (rev.optedOut ? 'btn-yesil' : 'btn-gri'),
        rev.optedOut ? '👀 Yine de göster' : 'Sıralamamı görmek istemiyorum 🙈');
      d.style.fontSize = '1.05rem';
      d.style.padding = '16px 22px';
      d.addEventListener('click', () => gonder(!rev.optedOut));
      kap.appendChild(d);
      kap.appendChild(el('p', 'ipucu', 'Kimin çekildiğini kimse görmez.'));
      return;
    }

    const p = rev.payload;
    if (!p) return;
    if (p.optedOut) {
      kap.appendChild(el('h2', null, '🙈 Skorun hazır, istediğinde bakabilirsin'));
      const d = el('button', 'btn btn-mavi', '👀 Göster');
      d.addEventListener('click', () => gonder(false));
      kap.appendChild(d);
      return;
    }
    kap.appendChild(el('h2', null, '📊 Senin sıralaman'));
    const kart = el('div', 'kart');
    kart.appendChild(el('p', null, `Sıran: ${p.rank}/${p.total}`));
    kart.appendChild(el('p', null, `Puanın: ${p.score}`));
    if (p.gapAbove !== null && p.rank > 1) kart.appendChild(el('p', null, `Öndeki oyuncuya ${p.gapAbove} puan!`));
    if (p.streak) kart.appendChild(el('p', null, `En uzun serin: ${p.streak} 🔥`));
    kap.appendChild(kart);

    if (p.scope === 'full' && p.list) {
      const liste = el('div', 'podyum');
      liste.appendChild(el('h3', null, p.nameMode === 'hidden' ? '📋 Tam liste (isimler gizli)' : '📋 Tam liste'));
      p.list.forEach((s) => {
        const satir = el('div', 'sira' + (s.me ? ' benim' : ''));
        satir.style.animationDelay = '0s';
        satir.appendChild(el('span', 'yer', s.pos + '.'));
        satir.appendChild(el('span', null, s.name === null ? '— — —' : s.name + (s.me ? ' (sen)' : '')));
        satir.appendChild(el('span', 'puan', s.score + ' p'));
        liste.appendChild(satir);
      });
      kap.appendChild(liste);
    }
  }

  /** Final: ilk 3 sahnesi + herkese kişisel özet ve rozetler. */
  function final(kap, f) {
    kap.innerHTML = '';
    kap.appendChild(el('h2', null, '🏁 Atölye turu bitti!'));
    if (f.podium && f.podium.length) {
      const sahne = el('div');
      kap.appendChild(sahne);
      // 3 → 2 → 1 sırayla sahneye çıkar.
      f.podium.slice().reverse().forEach((s, i) => {
        setTimeout(() => {
          const satir = el('div', 'sira' + (s.me ? ' benim' : ''));
          satir.appendChild(el('span', 'yer', ['🥇', '🥈', '🥉'][s.pos - 1]));
          satir.appendChild(el('span', null, s.name));
          satir.appendChild(el('span', 'puan', s.score + ' p'));
          const k = el('div', 'podyum');
          k.appendChild(satir);
          sahne.appendChild(k);
          Ses.alkis();
          if (s.pos === 1) Efekt.konfeti(90);
        }, i * 1100);
      });
    }
    const gecikme = (f.podium ? f.podium.length : 0) * 1100 + 600;
    setTimeout(() => {
      const kart = el('div', 'kart');
      kart.appendChild(el('h3', null, '📋 Senin özetin'));
      if (f.teamName) kart.appendChild(el('p', null, 'Takımın: ' + f.teamName));
      kart.appendChild(el('p', null, `Sıran: ${f.rank}/${f.total}`));
      kart.appendChild(el('p', null, `Toplam puanın: ${f.score}`));
      kart.appendChild(el('p', null, `En uzun serin: ${f.bestStreak} 🔥`));
      kart.appendChild(el('p', null, `Doğru: ${f.correct}/${f.answered}` + (f.bonus ? ` · Bonus görev: ${f.bonus} ⭐` : '')));
      if (f.badges && f.badges.length) {
        kart.appendChild(el('h3', null, '🎖 Rozetlerin'));
        f.badges.forEach((b) => {
          const r = el('div', 'rozet');
          r.append(el('span', null, b.emoji), el('b', null, b.name), el('span', 'ipucu', ' · ' + b.note));
          kart.appendChild(r);
        });
      }
      kap.appendChild(kart);
    }, gecikme);
  }

  global.Ekran = { podyum, sonuc, sirala, final };
})(window);
