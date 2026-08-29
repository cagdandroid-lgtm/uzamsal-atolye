/*
 * Öğretmen paneli · Öğrenci Listesi yönetim ekranı (panelin EN SONUNDAKİ bölüm).
 *
 * Kaynak data/ogrenciler.json'dur. Öğretmen ekleme / düzenleme / pasifleştirme
 * yapar; değişiklik o oturumda anında geçerlidir, kalıcılık için "⬇ Listeyi
 * İndir" ile güncel dosya alınır. Liste grup ve aktif/pasif filtresiyle
 * süzülür, isim/kod arama kutusu vardır.
 *
 * MİSAFİR: M-01… kodlu, o oturumluk kayıt; indirilen listeye yazılmaz.
 * Bu dosya YALNIZ öğretmen panelinde yüklenir.
 */
window.PanelListe = (function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const el = (t, c, x) => {
    const n = document.createElement(t);
    if (c) n.className = c;
    if (x !== undefined) n.textContent = x;
    return n;
  };

  let socket = null;
  let D = null;

  const gonder = (evt, veri, ack) => socket.emit('teacher:' + evt, veri || {}, ack);

  function init(s) {
    socket = s;
    $('listeIndir').addEventListener('click', () => {
      window.location.href = '/teacher/ogrenciler.json';
    });
    ['lfGrup', 'lfDurum', 'lfArama'].forEach((id) =>
      $(id).addEventListener('input', () => D && tablo(D)));

    $('ogrenciEkle').addEventListener('click', () => {
      const isim = prompt('Yeni öğrencinin adı:');
      if (!isim) return;
      const grup = prompt('Grubu (e / i / c / p):', (D && D.game.group) || 'e');
      if (!grup) return;
      gonder('listAdd', { isim, grup }, (c) => {
        if (c && c.error) alert('⚠️ ' + c.error);
        else if (c && c.uyari) alert('ℹ️ ' + c.uyari + ' Kod: ' + c.ogrenci.kod);
        else if (c && c.ok) alert(`✅ ${c.ogrenci.isim} eklendi · kod ${c.ogrenci.kod}\n\nKalıcı olması için "⬇ Listeyi İndir" ile dosyayı güncelle.`);
      });
    });

    $('misafirEkle').addEventListener('click', () => {
      const grup = (D && D.game.group) || '—';
      const isim = prompt(`Misafirin adı (aktif gruba "${grup}" eklenecek):`);
      if (!isim) return;
      gonder('guestAdd', { isim }, (c) => {
        if (c && c.error) alert('⚠️ ' + c.error);
        else if (c && c.ok) alert(`🎫 ${c.ogrenci.isim} misafir olarak eklendi · kod ${c.ogrenci.kod}\n\nAdı şimdi öğrenci ekranındaki kartlar arasında.`);
      });
    });
  }

  // -------------------------------------------------------------------- çizim
  function ciz(d) {
    D = d;
    gruplariDoldur(d);
    tablo(d);
    const liste = d.ogrenciListesi || [];
    $('ozetListe').textContent =
      `${liste.filter((o) => !o.misafir).length} kayıtlı` +
      (liste.some((o) => o.misafir) ? ` · ${liste.filter((o) => o.misafir).length} misafir` : '');
  }

  function gruplariDoldur(d) {
    const sec = $('lfGrup');
    const gruplar = [...new Set((d.ogrenciListesi || []).map((o) => o.grup))].sort();
    if (sec.options.length === gruplar.length + 1) return; // değişmediyse dokunma
    const secili = sec.value;
    sec.innerHTML = '';
    const hepsi = el('option', null, 'Hepsi');
    hepsi.value = '';
    sec.appendChild(hepsi);
    gruplar.forEach((g) => {
      const o = el('option', null, 'Grup ' + g);
      o.value = g;
      sec.appendChild(o);
    });
    sec.value = secili;
  }

  function suz(d) {
    const g = $('lfGrup').value;
    const durum = $('lfDurum').value;
    const ara = $('lfArama').value.trim().toLocaleLowerCase('tr');
    return (d.ogrenciListesi || []).filter((o) => {
      if (g && o.grup !== g) return false;
      if (durum === 'aktif' && !o.aktif) return false;
      if (durum === 'pasif' && o.aktif) return false;
      if (durum === 'misafir' && !o.misafir) return false;
      if (ara) {
        const havuz = (o.isim + ' ' + o.kod).toLocaleLowerCase('tr');
        if (!havuz.includes(ara)) return false;
      }
      return true;
    });
  }

  function tablo(d) {
    const liste = suz(d);
    const govde = $('listeGovde');
    govde.innerHTML = '';
    $('lfSayim').textContent = `${liste.length} / ${(d.ogrenciListesi || []).length} kayıt`;

    if (!liste.length) {
      const tr = el('tr');
      const td = el('td', 'ipucu', 'Bu filtreyle eşleşen kayıt yok.');
      td.colSpan = 5;
      tr.appendChild(td);
      govde.appendChild(tr);
      return;
    }

    // Oyunda olan kodlar: satırda "şu an oyunda" göstergesi ve serbest bırakma.
    const oyunda = new Map();
    [...(d.players || []), ...(d.farkliGrup || [])].forEach((p) => oyunda.set(p.code, p));

    liste.forEach((o) => {
      const tr = el('tr');
      if (!o.aktif) tr.className = 'pasif-satir';

      const kod = el('td');
      kod.appendChild(el('b', null, o.kod));
      if (o.misafir) kod.appendChild(el('span', 'ipucu', ' 🎫'));
      tr.appendChild(kod);

      tr.appendChild(el('td', null, o.isim));
      tr.appendChild(el('td', null, o.grup));

      // Durum yalnız renkle değil, ikon + metinle verilir.
      const oy = oyunda.get(o.kod);
      const durum = el('td', null,
        (o.aktif ? '✅ aktif' : '⏸ pasif') +
        (o.misafir ? ' · misafir' : '') +
        (oy ? (oy.online ? ' · 🎮 oyunda' : ' · 🔴 çevrimdışı') : ''));
      tr.appendChild(durum);

      const islem = el('td');

      const duzenle = el('button', 'btn btn-gri btn-kucuk', '✏ düzenle');
      duzenle.addEventListener('click', () => {
        const isim = prompt('İsim:', o.isim);
        if (isim === null) return;
        const grup = prompt('Grup (e / i / c / p):', o.grup);
        if (grup === null) return;
        gonder('listUpdate', { kod: o.kod, isim, grup }, (c) => c && c.error && alert('⚠️ ' + c.error));
      });
      islem.appendChild(duzenle);

      const gecis = el('button', 'btn btn-gri btn-kucuk', o.aktif ? '⏸ pasifleştir' : '▶ aktifleştir');
      gecis.addEventListener('click', () => {
        if (o.aktif && !confirm(`${o.isim} pasifleştirilsin mi? Giriş kartlarında görünmez ama kaydı ve kodu korunur.`)) return;
        gonder('listUpdate', { kod: o.kod, aktif: !o.aktif });
      });
      islem.appendChild(gecis);

      if (oy) {
        const birak = el('button', 'btn btn-gri btn-kucuk', '🔓 serbest bırak');
        birak.title = 'İsim kartını yeniden seçilebilir yapar (yanlış isme dokunulduysa)';
        birak.addEventListener('click', () => {
          if (confirm(`${o.isim} oyundan çıkarılıp kartı serbest bırakılsın mı?`)) {
            gonder('release', { kod: o.kod });
          }
        });
        islem.appendChild(birak);
      }

      if (o.misafir) {
        const sil = el('button', 'btn btn-kirmizi btn-kucuk', '🗑 sil');
        sil.addEventListener('click', () => {
          if (confirm(`${o.isim} misafir kaydı silinsin mi?`)) gonder('listRemove', { kod: o.kod });
        });
        islem.appendChild(sil);
      }

      tr.appendChild(islem);
      govde.appendChild(tr);
    });
  }

  return { init, ciz };
})();
