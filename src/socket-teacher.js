'use strict';
/*
 * Öğretmen paneli socket olayları.
 *
 * Oyun akışı (grup/istasyon/tur), sınıf yönetimi (kilit, atma, katman),
 * takım modu, sıralama sahnesi, ölçme çıktıları ve Öğrenci Listesi yönetimi
 * burada toplanır. Sunucu istemciden gelen HER veriyi doğrular.
 */

const content = require('./content');
const measure = require('./measure');
const roster = require('./roster');
const S = require('./state');
const rounds = require('./rounds');
const reveal = require('./reveal');
const { state } = S;

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, Number(n) || 0));
const text = (s, max) => String(s == null ? '' : s).replace(/[<>]/g, '').trim().slice(0, max);

function wireTeacher(io, socket) {
  const push = () => rounds.emitAll();
  const on = (evt, fn) => socket.on('teacher:' + evt, (...a) => {
    try {
      fn(...a);
    } catch (e) {
      console.error('[öğretmen olayı hatası]', evt, e.message);
    }
  });

  /*
   * Grup/set seçimi — sınıf oturumu modelinin anahtarı: bu olaydan sonra
   * bekleyen tüm öğrenci ekranları kendiliğinden o grubun isim kartlarına
   * döner (yenileme gerekmez).
   */
  on('group', (d) => {
    const g = text(d && d.group, 4);
    if (!content.groups().includes(g)) return push();
    const degisti = state.game.group !== g;
    state.game.group = g;
    state.game.groupChosen = true;
    S.addLog(degisti || !state.game.groupChosen
      ? `Set seçildi: grup ${g} — isim kartları yayınlandı`
      : `Grup seçildi: ${g}`);
    if (degisti) {
      const disarida = S.offStagePlayers().length;
      if (disarida) S.addLog(`⚠ ${disarida} oyuncu farklı grupta kaldı (sahne dışı)`);
      // Bir oturum TEK gruba aittir: grup değişince eski grubun takımları
      // sahnede kalmasın diye takım modu kapatılır (öğretmen yeniden kurabilir).
      if (state.game.teamMode) {
        state.game.teamMode = false;
        for (const p of state.players.values()) p.teamId = null;
        state.teams.clear();
        S.addLog('Grup değişti — takım modu kapatıldı, takımlar dağıtıldı');
      }
    }
    push();
  });

  /** Öğrenciyi masaya geri çağırmadan lobiyi kapatır (kartlar gizlenir). */
  on('lobbyClose', () => {
    state.game.groupChosen = false;
    S.addLog('İsim kartları gizlendi — ekranlar bekleme durumuna döndü');
    push();
  });

  // ------------------------------------------------- öğrenci listesi yönetimi
  /** İsim kartını serbest bırakır: öğrenci yeniden seçilebilir hale gelir. */
  on('release', (d) => {
    const kod = roster.normKod(d && d.kod);
    const p = S.findByCode(kod);
    if (!p) return;
    if (p.socketId) io.to(p.socketId).emit('student:kicked', 'Öğretmenin girişini serbest bıraktı.');
    const team = S.teamOf(p);
    if (team) team.members = team.members.filter((m) => m !== p.sid);
    state.players.delete(p.sid);
    S.addLog(`${p.name} (${kod}) serbest bırakıldı — kart yeniden seçilebilir`);
    push();
  });

  on('listAdd', (d, ack) => {
    const c = roster.add({ isim: d && d.isim, grup: d && d.grup, kod: d && d.kod });
    if (c.ok) S.addLog(`Listeye eklendi: ${c.ogrenci.isim} (${c.ogrenci.kod})`);
    push();
    ack && ack(c);
  });

  /** Misafir: o oturumluk, M-01… kodlu, kalıcı listeye yazılmaz. */
  on('guestAdd', (d, ack) => {
    const c = roster.addGuest({ isim: d && d.isim, grup: state.game.group });
    if (c.ok) S.addLog(`Misafir eklendi: ${c.ogrenci.isim} (${c.ogrenci.kod})`);
    push();
    ack && ack(c);
  });

  on('listUpdate', (d, ack) => {
    const kod = roster.normKod(d && d.kod);
    const c = roster.update(kod, {
      isim: d && d.isim,
      grup: d && d.grup,
      aktif: d && d.aktif,
    });
    if (c.ok) {
      // Oyundaki oyuncunun adı/grubu da anında güncellenir.
      const p = S.findByCode(kod);
      if (p) {
        p.name = c.ogrenci.isim;
        p.grup = c.ogrenci.grup;
        const kayit = state.roster.get(kod);
        if (kayit) kayit.name = c.ogrenci.isim;
      }
      S.addLog(`Liste güncellendi: ${c.ogrenci.isim} (${kod})`);
    }
    push();
    ack && ack(c);
  });

  on('listRemove', (d, ack) => {
    const kod = roster.normKod(d && d.kod);
    const p = S.findByCode(kod);
    if (p) state.players.delete(p.sid);
    const c = roster.removeGuest(kod);
    if (c.ok) S.addLog(`Misafir kaydı silindi: ${kod}`);
    push();
    ack && ack(c);
  });

  /** Farklı gruptaki oyuncuyu AKTİF gruba taşır (sahneye alır). */
  on('moveToActive', (d) => {
    const p = state.players.get(text(d && d.sid, 40));
    if (!p) return;
    p.grup = state.game.group;
    const kayit = roster.get(p.code);
    if (kayit && !kayit.misafir) {
      S.addLog(`${p.name} bu oturumda aktif gruba alındı (kalıcı liste değişmedi)`);
    } else if (kayit) {
      kayit.grup = state.game.group;
      S.addLog(`${p.name} aktif gruba alındı`);
    }
    push();
  });

  on('station', (d) => rounds.startStation(clamp(d && d.index, 0, 2)));
  on('next', () => rounds.nextRound());
  on('endRound', () => rounds.endRound());
  on('pause', (d) => rounds.pause(!!(d && d.value)));
  on('reset', () => rounds.resetAll());
  on('lock', (d) => {
    state.game.locked = !!(d && d.value);
    S.addLog(state.game.locked ? 'Girişler kilitlendi 🔒' : 'Girişler açıldı');
    push();
  });
  on('nameLock', (d) => {
    state.game.nameLock = !!(d && d.value);
    push();
  });
  on('auto', (d) => {
    state.game.autoAdvance = !!(d && d.value);
    push();
  });
  on('hideRanking', (d) => {
    state.game.hideRanking = !!(d && d.value);
    S.addLog(state.game.hideRanking ? 'Sıralama gizlendi' : 'Sıralama tekrar açık');
    push();
  });

  on('cancel', (d) => rounds.cancelRound(text(d && d.key, 20) || undefined));

  on('adjust', (d) => {
    const delta = clamp(d && d.delta, -1000, 1000);
    const id = text(d && d.id, 40);
    const holder = state.game.teamMode ? state.teams.get(id) : state.players.get(id);
    if (!holder || !delta) return;
    holder.score += delta;
    S.addLog(`${holder.name}: elle puan düzeltmesi ${delta > 0 ? '+' : ''}${delta}`);
    push();
  });

  on('kick', (d) => {
    const p = state.players.get(text(d && d.sid, 40));
    if (!p) return;
    state.kicked.set(p.code, Date.now()); // kısa süre aynı KODLA giremez
    if (p.socketId) io.to(p.socketId).emit('student:kicked', 'Öğretmenin seni oyundan çıkardı.');
    const team = S.teamOf(p);
    if (team) team.members = team.members.filter((m) => m !== p.sid);
    state.players.delete(p.sid);
    S.addLog(`${p.name} oyundan çıkarıldı`);
    push();
  });

  on('rename', (d) => {
    const p = state.players.get(text(d && d.sid, 40));
    const name = S.norm(d && d.name);
    if (!p || name.length < 2) return;
    S.addLog(`${p.name} → ${name} (öğretmen değiştirdi)`);
    p.name = name;
    roster.update(p.code, { isim: name }); // kod aynı kalır, isim listede de düzelir
    const kayit = state.roster.get(p.code);
    if (kayit) kayit.name = name;
    push();
  });

  on('tier', (d) => {
    const p = state.players.get(text(d && d.sid, 40));
    if (!p) return;
    const t = text(d && d.tier, 4);
    p.tier = content.groups().includes(t) ? t : null;
    S.addLog(`${p.name} katmanı: ${p.tier || 'grup seviyesi'} (sonraki görevden itibaren)`);
    push();
  });

  on('teamMode', (d) => {
    const on2 = !!(d && d.value);
    state.game.teamMode = on2;
    state.game.teamSize = clamp((d && d.size) || 2, 2, 5);
    if (on2) {
      S.makeTeams(state.game.teamSize);
      joinTeamRooms(io);
      S.addLog(`Takım modu açıldı (${state.teams.size} takım)`);
    } else {
      for (const p of state.players.values()) p.teamId = null;
      state.teams.clear();
      S.addLog('Takım modu kapatıldı');
    }
    push();
  });

  on('shuffle', () => {
    if (!state.game.teamMode) return;
    S.makeTeams(state.game.teamSize);
    joinTeamRooms(io);
    S.addLog('Takımlar karıştırıldı');
    push();
  });

  on('moveMember', (d) => {
    if (S.movePlayerToTeam(text(d && d.sid, 40), text(d && d.teamId, 10))) {
      joinTeamRooms(io);
      push();
    }
  });

  on('renameTeam', (d) => {
    const t = state.teams.get(text(d && d.teamId, 10));
    const name = text(d && d.name, 24);
    if (t && name.length >= 2) {
      t.name = name;
      t.named = true;
      push();
    }
  });

  on('reveal', (d) => {
    const act = text(d && d.action, 10);
    if (act === 'start') reveal.start(clamp(d && d.seconds, 5, 30));
    else if (act === 'send') reveal.send({ scope: d && d.scope, nameMode: d && d.nameMode });
    else if (act === 'close') reveal.close();
  });

  on('finish', () => require('./reveal').finish(io));

  // --------------------------------------------------------------- ölçme
  /** Öğrenci Raporu ekranı — panelde bir öğrenciye tıklanınca istenir. */
  socket.on('teacher:report', (d, ack) => {
    const p = state.players.get(text(d && d.sid, 40));
    ack && ack(p ? measure.report(p) : null);
  });

  /** Önceki oturumun CSV'si içe aktarılır → raporda "değişim" satırı belirir. */
  socket.on('teacher:importPrev', (d, ack) => {
    const body = String((d && d.csv) || '');
    if (body.length < 20) return ack && ack({ error: 'Dosya boş görünüyor.' });
    if (body.length > 4e6) return ack && ack({ error: 'Dosya çok büyük (en fazla ~4 MB).' });
    const r = measure.importPrevious(body);
    push();
    ack && ack(r);
  });

  /** İçe aktarılan önceki oturum temizlenir. */
  socket.on('teacher:clearPrev', () => {
    state.measure.previous = null;
    S.addLog('Önceki oturum karşılaştırması kaldırıldı');
    push();
  });
}

function joinTeamRooms(io) {
  for (const p of state.players.values()) {
    const s = p.socketId && io.sockets.sockets.get(p.socketId);
    if (!s) continue;
    for (const room of [...s.rooms]) if (room.startsWith('team:')) s.leave(room);
    if (p.teamId) s.join('team:' + p.teamId);
  }
}


module.exports = { wireTeacher, joinTeamRooms };
