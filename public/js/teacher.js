/* Öğretmen paneli. Tüm kararlar sunucuya iletilir; panel yalnız kumanda eder. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const socket = io();
  let D = null;

  const gonder = (evt, veri) => socket.emit('teacher:' + evt, veri || {});
  const el = (t, c, x) => {
    const n = document.createElement(t);
    if (c) n.className = c;
    if (x !== undefined) n.textContent = x;
    return n;
  };

  // ------------------------------------------------------------- kumandalar
  $('lobiKapat').addEventListener('click', () => {
    if (confirm('İsim kartları gizlenecek; bekleyen ekranlar bekleme durumuna döner. Onaylıyor musun?')) {
      gonder('lobbyClose');
    }
  });
  $('devam').addEventListener('click', () => gonder('pause', { value: false }));
  $('duraklat').addEventListener('click', () => gonder('pause', { value: true }));
  $('sonraki').addEventListener('click', () => gonder('next'));
  $('bitirTur').addEventListener('click', () => gonder('endRound'));
  $('iptal').addEventListener('click', () => {
    if (confirm('Bu sorudan dağıtılan TÜM puanlar herkesten geri alınacak. Onaylıyor musun?')) gonder('cancel');
  });
  $('sifirla').addEventListener('click', () => {
    if (confirm('Oyun sıfırlanacak: tüm puanlar ve seriler silinir.\nÖlçüm kayıtları (CSV) KORUNUR. Emin misin?')) gonder('reset');
  });
  $('kilit').addEventListener('change', (e) => gonder('lock', { value: e.target.checked }));
  $('isimKilit').addEventListener('change', (e) => gonder('nameLock', { value: e.target.checked }));
  $('gizle').addEventListener('change', (e) => gonder('hideRanking', { value: e.target.checked }));
  $('oto').addEventListener('change', (e) => gonder('auto', { value: e.target.checked }));
  $('takimModu').addEventListener('change', (e) =>
    gonder('teamMode', { value: e.target.checked, size: Number($('takimBoyut').value) }));
  $('karistir').addEventListener('click', () => gonder('shuffle'));

  document.querySelectorAll('#siralamaKumanda .sure').forEach((b) =>
    b.addEventListener('click', () => gonder('reveal', { action: 'start', seconds: Number(b.dataset.s) })));
  $('gonder').addEventListener('click', () =>
    gonder('reveal', { action: 'send', scope: $('kapsam').value, nameMode: $('isimModu').value }));
  $('kapatSira').addEventListener('click', () => gonder('reveal', { action: 'close' }));

  // Klavye kısayolları (yazı alanındayken devre dışı).
  document.addEventListener('keydown', (e) => {
    if (/input|textarea|select/i.test(e.target.tagName)) return;
    const g = D && D.game;
    if (e.code === 'Space') {
      e.preventDefault();
      gonder('pause', { value: !(g && g.paused) });
    } else if (e.key === 'n' || e.key === 'N') gonder('next');
    else if (['1', '2', '3'].includes(e.key)) gonder('station', { index: Number(e.key) - 1 });
    else if (e.key === 's' || e.key === 'S') gonder('reveal', { action: 'start', seconds: 10 });
    else if (e.key === 'Enter' && D && D.reveal && D.reveal.stage !== 'wait') $('gonder').click();
    else if (e.key === 'Escape') gonder('reveal', { action: 'close' });
  });

  // Ölçme/rapor ve öğrenci listesi bölümleri ayrı modüllerde.
  PanelRapor.init(socket);
  PanelListe.init(socket);

  socket.on('teacher:state', (d) => {
    D = d;
    ciz(d);
  });
  socket.on('teacher:sound', () => { /* katılım sesi öğretmende sessizdir */ });

  // ------------------------------------------------------------------ çizim
  function ciz(d) {
    const g = d.game;
    gruplar(d);
    $('kilit').checked = !!g.locked;
    $('isimKilit').checked = !!g.nameLock;
    $('gizle').checked = !!g.hideRanking;
    $('oto').checked = !!g.autoAdvance;
    $('takimModu').checked = !!g.teamMode;

    const durum = g.phase === 'lobby' ? '⏹ Hazırlık'
      : g.paused ? '⏸ Duraklatıldı'
      : g.phase === 'task' ? `▶ ${g.stationName} · görev ${g.round + 1}/${g.roundTotal}`
      : g.phase === 'between' ? '⏱ Sonuç sahnesi'
      : '🏁 Final';
    $('durumRozet').textContent = durum;
    // Sayaçlar YALNIZ aktif grubun oyuncularını sayar (tek grup oturumu).
    $('sayimRozet').textContent = `👥 ${d.players.filter((p) => p.online).length}/${d.players.length}`;
    $('lobiRozet').textContent = `🚪 ${d.lobiSayisi || 0} bekleyen`;
    $('lobiRozet').title = 'Adını henüz seçmemiş açık öğrenci ekranı';

    istasyonlar(d);
    siralama(d);
    skorTablosu(d);
    ogrenciler(d);
    farkliGrup(d);
    takimlar(d);
    liste($('yildizlar'), d.starAnswers.slice().reverse().map((s) => `⭐ ${s.name}: ${s.prompt} → “${s.text}”`));
    liste($('gunluk'), d.log.slice().reverse().map((l) => `${new Date(l.at).toLocaleTimeString('tr')} · ${l.text}`));
    PanelRapor.ciz(d);
    PanelListe.ciz(d);
    ozetler(d, durum);
  }

  /* Grup/set seçimi: seçim yapılana kadar öğrenci ekranları bekleme modunda. */
  function gruplar(d) {
    const k = $('grupKumanda');
    k.innerHTML = '';
    d.groups.forEach((x) => {
      const aktif = d.game.groupChosen && d.game.group === x;
      const b = el('button', 'btn ' + (aktif ? 'btn-yesil' : 'btn-gri'),
        `${aktif ? '✅ ' : ''}Grup ${x}${aktif ? ' (yayında)' : ''}`);
      b.addEventListener('click', () => {
        if (d.game.groupChosen && d.game.group !== x &&
            !confirm(`Set "${x}" grubuna geçirilecek.\nSahnedeki farklı gruptaki oyuncular sahne dışı kalır. Onaylıyor musun?`)) return;
        gonder('group', { group: x });
      });
      k.appendChild(b);
    });
    const rozet = $('lobiDurum');
    rozet.textContent = d.game.groupChosen
      ? `📣 Grup ${d.game.group} kartları yayında`
      : '⏳ Kartlar gizli — öğrenciler bekleme ekranında';
    $('lobiKapat').hidden = !d.game.groupChosen;
  }

  /** Bölüm başlıklarındaki tek satırlık özetler (kapalıyken de bilgi verir). */
  function ozetler(d, durum) {
    const g = d.game;
    $('ozetAkis').textContent = (g.groupChosen ? `grup ${g.group}` : 'set seçilmedi') +
      ' · ' + durum.replace(/^[^ ]+ /, '');
    $('ozetDurum').textContent = `${d.players.length} oyuncu` +
      (d.farkliGrup.length ? ` · ⚠ ${d.farkliGrup.length} farklı grup` : '');
    $('ozetSirala').textContent = d.reveal ? 'açık' : (g.hideRanking ? 'gizli 🙈' : 'kapalı');
    $('ozetTakim').textContent = g.teamMode ? `${d.teams.length} takım` : 'kapalı';
    $('ozetOlcme').textContent = `${d.measure.olay} kayıt` +
      (d.measure.hatirlat ? ' · 📥 indir!' : '');
    $('ozetAyar').textContent = [
      g.locked ? '🔒 kilitli' : '', g.hideRanking ? '🙈 sıralama gizli' : '',
    ].filter(Boolean).join(' · ') || 'varsayılan';

    // Ders bitince raporlar bölümü kendiliğinden açılır (hatırlatma görünsün).
    if (d.measure.hatirlat) $('bolumOlcme').open = true;
  }

  /** Farklı gruptan girenler: sahne dışı, ayrı listede. */
  function farkliGrup(d) {
    const kutu = $('farkliGrupKutu');
    const t = $('farkliGrup');
    kutu.hidden = !d.farkliGrup.length;
    t.innerHTML = '';
    d.farkliGrup.forEach((p) => {
      const tr = el('tr');
      tr.appendChild(el('td', null, (p.online ? '🟢' : '🔴') + ' ⚠'));
      tr.appendChild(el('td', null, p.code));
      tr.appendChild(el('td', null, `${p.name} · grup ${p.grup}`));
      const islem = el('td');
      const tasi = el('button', 'btn btn-mavi btn-kucuk', '➡ aktif gruba taşı');
      tasi.addEventListener('click', () => gonder('moveToActive', { sid: p.sid }));
      const cikar = el('button', 'btn btn-kirmizi btn-kucuk', '⛔ çıkar');
      cikar.addEventListener('click', () => {
        if (confirm(`${p.name} oyundan çıkarılsın mı?`)) gonder('kick', { sid: p.sid });
      });
      islem.append(tasi, cikar);
      tr.appendChild(islem);
      t.appendChild(tr);
    });
  }

  function istasyonlar(d) {
    const k = $('istasyonlar');
    k.innerHTML = '';
    d.game.order.forEach((id, i) => {
      const st = d.stations.find((s) => s.id === id) || { name: id, emoji: '🎯' };
      const aktif = d.game.stationIndex === i;
      const b = el('button', 'btn ' + (aktif ? 'btn-yesil' : 'btn-gri'),
        `${st.emoji} ${i + 1}. ${st.name}${aktif ? ' (açık)' : ''}`);
      b.addEventListener('click', () => {
        if (aktif && !confirm('Bu istasyon baştan başlatılacak. Onaylıyor musun?')) return;
        gonder('station', { index: i });
      });
      k.appendChild(b);
    });
  }

  function siralama(d) {
    const r = d.reveal;
    const onay = $('siralamaOnay');
    if (!r) {
      $('siralamaDurum').textContent = 'Sıralama ekranı kapalı.';
      onay.hidden = true;
      return;
    }
    if (r.stage === 'wait') {
      const kalan = Math.max(0, Math.ceil((r.endsAt - Date.now()) / 1000));
      $('siralamaDurum').textContent = `⏳ Çekilme süresi: ${kalan} sn · şu ana kadar çekilen: ${r.optOut}`;
      onay.hidden = true;
      setTimeout(() => D && siralama(D), 500);
    } else if (r.stage === 'confirm') {
      $('siralamaDurum').textContent = `✅ Süre doldu. ${r.optOut} öğrenci sıralamasını görmek istemedi. Gönder'e basmadan yayınlanmaz.`;
      onay.hidden = false;
    } else {
      $('siralamaDurum').textContent = `📤 Sıralama yayınlandı (${r.scope === 'full' ? 'tam liste' : 'kişisel'}, ${r.nameMode === 'hidden' ? 'isimler gizli' : 'isimler açık'}).`;
      onay.hidden = false;
    }
  }

  function skorTablosu(d) {
    const t = $('skorTablosu');
    t.innerHTML = '';
    d.leaderboard.forEach((e, i) => {
      const tr = el('tr');
      tr.appendChild(el('td', null, i + 1 + '.'));
      const ad = el('td', null, (e.online ? '🟢 ' : '🔴 ') + e.name);
      if (e.color) ad.style.borderLeft = '5px solid ' + e.color;
      tr.appendChild(ad);
      tr.appendChild(el('td', null, e.score + ' p'));
      const dz = el('td');
      const eksi = el('button', 'btn btn-gri btn-kucuk', '−5');
      const arti = el('button', 'btn btn-gri btn-kucuk', '+5');
      eksi.addEventListener('click', () => gonder('adjust', { id: e.id, delta: -5 }));
      arti.addEventListener('click', () => gonder('adjust', { id: e.id, delta: 5 }));
      dz.append(eksi, arti);
      tr.appendChild(dz);
      t.appendChild(tr);
    });
  }

  function ogrenciler(d) {
    const t = $('ogrenciler');
    t.innerHTML = '';
    d.players.forEach((p) => {
      const tr = el('tr');
      const durum = el('td');
      // Bilgi renkle DEĞİL, nokta + metinle verilir (tek bir gösterge yeter).
      durum.innerHTML = p.online
        ? '<span class="durum-nokta acik"></span> çevrimiçi'
        : '<span class="durum-nokta kapali"></span> çevrimdışı';
      if (p.misafir) durum.append(' 🎫');
      tr.appendChild(durum);
      const kod = el('td');
      kod.appendChild(el('b', null, p.code || '—'));
      kod.title = 'Kayıtlarda bu kod yazılır; isim yalnız bu panelde görünür.';
      tr.appendChild(kod);
      tr.appendChild(el('td', null, p.name + (p.answered ? ' ✅' : '')));
      tr.appendChild(el('td', null, String(p.score)));
      tr.appendChild(el('td', null, `${p.correct}/${p.total}`));

      const katman = el('td');
      const sec = el('select', 'kucuk-secim');
      const varsayilan = el('option', null, 'Grup (' + d.game.group + ')');
      varsayilan.value = '';
      sec.appendChild(varsayilan);
      d.groups.forEach((x) => {
        const o = el('option', null, 'Katman ' + x);
        o.value = x;
        sec.appendChild(o);
      });
      sec.value = p.tier || '';
      sec.title = 'Sonraki görevden itibaren geçerli olur';
      sec.addEventListener('change', () => gonder('tier', { sid: p.sid, tier: sec.value }));
      katman.appendChild(sec);
      tr.appendChild(katman);

      const islem = el('td');
      const rapor = el('button', 'btn btn-mavi btn-kucuk', '📄 rapor');
      rapor.title = 'Öğrenci raporu: doğruluk, kategori dökümü, süre, karne';
      rapor.addEventListener('click', () => PanelRapor.rapor(p.sid));
      const puan = el('button', 'btn btn-gri btn-kucuk', '± puan');
      puan.addEventListener('click', () => {
        const v = prompt(`${p.name} için puan düzeltmesi (örn. 20 veya -15):`, '0');
        const n = Number(v);
        if (n) gonder('adjust', { id: p.teamId && d.game.teamMode ? p.teamId : p.sid, delta: n });
      });
      const ad = el('button', 'btn btn-gri btn-kucuk', '✏ isim');
      ad.addEventListener('click', () => {
        const v = prompt('Yeni isim:', p.name);
        if (v) gonder('rename', { sid: p.sid, name: v });
      });
      const at = el('button', 'btn btn-kirmizi btn-kucuk', '⛔ at');
      at.addEventListener('click', () => {
        if (confirm(`${p.name} oyundan çıkarılsın mı? (kısa süre aynı isimle giremez)`)) {
          gonder('kick', { sid: p.sid });
        }
      });
      islem.append(rapor, puan, ad, at);
      tr.appendChild(islem);
      t.appendChild(tr);
    });
  }

  function takimlar(d) {
    const k = $('takimlar');
    k.innerHTML = '';
    if (!d.game.teamMode) {
      k.appendChild(el('p', 'ipucu', 'Takım modu kapalı. Açtığında sunucu öğrencileri otomatik eşleştirir.'));
      return;
    }
    d.teams.forEach((t) => {
      const kutu = el('div', 'rozet');
      kutu.style.borderLeft = '6px solid ' + t.color;
      kutu.style.margin = '4px 6px 4px 0';
      kutu.appendChild(el('b', null, t.name));
      kutu.appendChild(el('span', null, ` · ${t.score} p · `));
      t.members.forEach((sid) => {
        const p = d.players.find((x) => x.sid === sid);
        if (!p) return;
        const etiket = el('span', null, p.name + ' ');
        const tasi = el('select', 'kucuk-secim');
        d.teams.forEach((t2) => {
          const o = el('option', null, t2.name);
          o.value = t2.id;
          tasi.appendChild(o);
        });
        tasi.value = t.id;
        tasi.addEventListener('change', () => gonder('moveMember', { sid, teamId: tasi.value }));
        kutu.append(etiket, tasi);
      });
      const yeniAd = el('button', 'btn btn-gri btn-kucuk', '✏');
      yeniAd.title = 'Takım adını değiştir';
      yeniAd.addEventListener('click', () => {
        const v = prompt('Takım adı:', t.name);
        if (v) gonder('renameTeam', { teamId: t.id, name: v });
      });
      kutu.appendChild(yeniAd);
      k.appendChild(kutu);
    });
  }

  function liste(kap, satirlar) {
    kap.innerHTML = '';
    satirlar.forEach((s) => kap.appendChild(el('div', null, s)));
  }
})();
