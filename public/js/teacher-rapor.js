/*
 * Öğretmen paneli · ölçme ve raporlar bölümü.
 *   - CSV dışa aktarım (kodlu / isimli), tüm öğrenciler tek dosyada
 *   - Ders sonu "raporu indir" hatırlatması
 *   - Öğrenci Raporu ekranı (tek modal)
 *   - A4 veli karnesi ve "Tüm Karneleri İndir"
 *   - Önceki oturum CSV'si → "geçen oturuma göre değişim"
 *
 * Bu dosya YALNIZ öğretmen panelinde yüklenir; öğrenci istemcisi görmez.
 */
window.PanelRapor = (function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const el = (t, c, x) => {
    const n = document.createElement(t);
    if (c) n.className = c;
    if (x !== undefined) n.textContent = x;
    return n;
  };
  const yuzde = (v) => (v === null || v === undefined ? '—' : '%' + v);

  let socket = null;
  let acikSid = null;

  // ------------------------------------------------------------------ kurulum
  function init(s) {
    socket = s;

    $('csvIndir').addEventListener('click', () => {
      window.location.href = '/teacher/rapor.csv?mod=' + encodeURIComponent($('csvMod').value);
    });
    $('karnelerIndir').addEventListener('click', () => {
      window.open('/teacher/karneler?mod=' + encodeURIComponent($('csvMod').value), '_blank', 'noopener');
    });

    $('oncekiCsv').addEventListener('change', (e) => {
      const dosya = e.target.files && e.target.files[0];
      if (!dosya) return;
      const okuyucu = new FileReader();
      okuyucu.onload = () => {
        socket.emit('teacher:importPrev', { csv: String(okuyucu.result || '') }, (c) => {
          if (!c || c.error) alert('Dosya okunamadı: ' + ((c && c.error) || 'bilinmeyen hata'));
          else if (acikSid) rapor(acikSid); // açık rapor tazelensin
        });
      };
      okuyucu.readAsText(dosya, 'utf-8');
      e.target.value = '';
    });
    $('oncekiSil').addEventListener('click', () => {
      socket.emit('teacher:clearPrev');
      if (acikSid) setTimeout(() => rapor(acikSid), 150);
    });

    $('raporKapat').addEventListener('click', kapat);
    $('raporOrtu').addEventListener('click', (e) => {
      if (e.target === $('raporOrtu')) kapat();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !$('raporOrtu').hidden) {
        e.stopPropagation();
        kapat();
      }
    }, true);
  }

  // ------------------------------------------------------ ölçme kartı çizimi
  function ciz(d) {
    const m = (d && d.measure) || { olay: 0, ogrenci: 0 };
    $('olayRozet').textContent = `🧾 ${m.olay} kayıt · ${m.ogrenci} öğrenci`;
    $('dosyaRozet').textContent = '📄 ' + (m.dosyaAdi || '—');

    const uyari = $('indirHatirlatma');
    if (m.hatirlat) {
      uyari.hidden = false;
      uyari.className = 'uyari';
      uyari.innerHTML =
        '📥 <b>Ders bitti — raporu indirmeyi unutma!</b> Veriler bellekte tutulur; ' +
        'sunucu yeniden başlarsa bu oturumun kaydı kaybolur.';
    } else if (m.indirildi) {
      uyari.hidden = false;
      uyari.className = 'rozet';
      uyari.textContent =
        '✅ Son indirme: ' + new Date(m.indirildi).toLocaleTimeString('tr') +
        ' · sonraki kayıtlar için yeniden indir.';
    } else {
      uyari.hidden = true;
      uyari.className = 'uyari';
    }

    const onceki = m.oncekiOturum;
    $('oncekiSil').hidden = !onceki;
    $('oncekiDurum').textContent = onceki
      ? `✅ Önceki oturum yüklü: ${onceki.satir} satır, ${onceki.ogrenci} öğrenci. Raporda “değişim” satırı görünüyor.`
      : 'Yüklenirse öğrenci raporunda “geçen oturuma göre değişim” satırı görünür.';

    if (acikSid) rapor(acikSid, true); // açık modal canlı kalsın
  }

  // ------------------------------------------------------- Öğrenci Raporu
  function rapor(sid, sessiz) {
    socket.emit('teacher:report', { sid }, (r) => {
      if (!r) {
        if (!sessiz) alert('Bu öğrencinin kaydı bulunamadı.');
        return;
      }
      acikSid = sid;
      $('raporBaslik').textContent = `📄 ${r.ad}  ·  ${r.kod}`;
      $('karneBag').href = '/teacher/karne?sid=' + encodeURIComponent(sid);
      govde(r);
      $('raporOrtu').hidden = false;
    });
  }

  function kapat() {
    acikSid = null;
    $('raporOrtu').hidden = true;
  }

  function govde(r) {
    const k = $('raporGovde');
    k.innerHTML = '';

    const kimlik = el('div', 'kumanda');
    kimlik.append(
      rozet('Kod', r.kod),
      rozet('Grup', r.grup),
      rozet('Kademe', r.kademe + (r.kisiselKatman ? ' (kişiye özel)' : '')),
      rozet('Puan', r.puan + ' p'),
      rozet(r.online ? 'Durum' : 'Durum', r.online ? '🟢 çevrimiçi' : '🔴 çevrimdışı')
    );
    if (r.takim) kimlik.append(rozet('Takım', r.takim));
    k.appendChild(kimlik);

    const ozet = el('div', 'ozet-izgara');
    ozet.append(
      kutu(yuzde(r.yuzde), 'genel doğruluk'),
      kutu(`${r.dogru}/${r.toplamGorev}`, 'doğru görev'),
      kutu(r.ortalamaSure === null ? '—' : r.ortalamaSure + ' sn', 'ortalama süre'),
      kutu(String(r.enUzunSeri), 'en uzun seri')
    );
    k.appendChild(ozet);

    if (r.onceki) {
      const fark = r.onceki.fark;
      const ok = fark === null ? '·' : fark > 0 ? '▲' : fark < 0 ? '▼' : '=';
      k.appendChild(
        el('p', 'degisim-satir',
          `📈 Geçen oturuma göre değişim: ${yuzde(r.onceki.yuzde)} → ${yuzde(r.yuzde)}  ${ok} ` +
          (fark === null ? '' : `${fark > 0 ? '+' : ''}${fark} puan`) +
          `  (geçen oturumda ${r.onceki.toplam} görev)`)
      );
    }

    k.appendChild(el('h3', null, 'Kategori bazlı doğruluk'));
    if (!r.kategoriler.length) {
      k.appendChild(el('p', 'ipucu', 'Bu öğrenci için henüz kayda geçen görev yok.'));
    } else {
      const tab = el('table', 'liste');
      const th = el('thead');
      const tr = el('tr');
      ['Kategori', 'Doğru', 'Oran', ''].forEach((h) => tr.appendChild(el('th', null, h)));
      th.appendChild(tr);
      tab.appendChild(th);
      const tb = el('tbody');
      r.kategoriler.forEach((c) => {
        const s = el('tr');
        s.appendChild(el('td', null, c.ad));
        s.appendChild(el('td', null, `${c.correct}/${c.total}`));
        s.appendChild(el('td', null, yuzde(c.yuzde)));
        const cub = el('td');
        const dis = el('div', 'oran-cubuk');
        const ic = el('i');
        ic.style.width = (c.yuzde || 0) + '%';
        dis.appendChild(ic);
        cub.appendChild(dis);
        s.appendChild(cub);
        tb.appendChild(s);
      });
      tab.appendChild(tb);
      k.appendChild(tab);
    }

    if (r.istasyonlar.length) {
      k.appendChild(el('h3', null, 'İstasyon dökümü'));
      const sat = el('div', 'kumanda');
      r.istasyonlar.forEach((i) => sat.appendChild(rozet(i.ad, `${i.correct}/${i.total} · ${yuzde(i.yuzde)}`)));
      k.appendChild(sat);
    }

    k.appendChild(el('h3', null, 'Rozetler ve ek görevler'));
    const alt = el('div', 'kumanda');
    if (r.rozetler.length) r.rozetler.forEach((b) => alt.appendChild(rozet(b.emoji + ' ' + b.name, b.note)));
    else alt.appendChild(el('span', 'ipucu', 'Henüz rozet yok.'));
    if (r.bonusDogru) alt.appendChild(rozet('🧩 Ek görev', r.bonusDogru + ' doğru'));
    if (r.atlanan) alt.appendChild(rozet('⏭ Atlanan', String(r.atlanan)));
    k.appendChild(alt);

    if (r.yildizYanitlari.length) {
      k.appendChild(el('h3', null, '⭐ Derinlik görevi yanıtları'));
      r.yildizYanitlari.forEach((y) => {
        const p = el('p');
        p.appendChild(el('span', 'ipucu', y.prompt + ' '));
        p.appendChild(el('b', null, '“' + y.text + '”'));
        k.appendChild(p);
      });
    }
  }

  function rozet(baslik, deger) {
    const r = el('span', 'rozet');
    r.append(el('span', 'ipucu', baslik + ': '), el('b', null, String(deger)));
    return r;
  }

  function kutu(buyuk, alt) {
    const k = el('div', 'ozet-kutu');
    k.append(el('div', 'buyuk', buyuk), el('div', 'ipucu', alt));
    return k;
  }

  return { init, ciz, rapor, kapat };
})();
