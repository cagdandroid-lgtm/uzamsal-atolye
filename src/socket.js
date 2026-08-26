'use strict';
/* Socket.io olay bağlantıları. Sunucu istemciden gelen HER veriyi doğrular. */

const crypto = require('crypto');
const content = require('./content');
const measure = require('./measure');
const S = require('./state');
const rounds = require('./rounds');
const reveal = require('./reveal');
const { state } = S;

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, Number(n) || 0));
const text = (s, max) => String(s == null ? '' : s).replace(/[<>]/g, '').trim().slice(0, max);

function attach(io, auth) {
  rounds.setIo(io);

  io.on('connection', (socket) => {
    const isTeacher = auth.socketIsTeacher(socket);
    if (isTeacher) {
      socket.join('teacher');
      socket.emit('teacher:state', rounds.teacherView());
      wireTeacher(io, socket);
    }
    wireStudent(io, socket);
  });
}

// ------------------------------------------------------------------- öğrenci
function wireStudent(io, socket) {
  let sid = null;
  const me = () => (sid ? state.players.get(sid) : null);

  socket.on('student:join', (data, ack) => {
    const name = S.norm(data && data.name);
    const wanted = text(data && data.sid, 40);
    if (name.length < 2) return ack && ack({ error: 'İsim en az 2 harf olmalı.' });
    if (S.isKicked(name)) return ack && ack({ error: 'Şu an tekrar giremezsin, öğretmenine söyle.' });

    let player = (wanted && state.players.get(wanted)) || S.findByName(name);
    if (!player) {
      if (state.game.locked) return ack && ack({ error: 'Girişler şu an kapalı 🔒' });
      const existing = S.findByName(name);
      if (existing && existing.online) return ack && ack({ error: 'Bu isim kullanılıyor, başka bir isim dene.' });
      sid = crypto.randomBytes(12).toString('hex');
      player = S.newPlayer(sid, name);
      state.players.set(sid, player);
      // Ölçme: öğrenci ilk girişinde takma adına (E-07) bağlanır.
      S.assignCode(player);
      S.addLog(`${name} katıldı · kod ${player.code}`);
      io.to('teacher').emit('teacher:sound', 'join');
    } else {
      sid = player.sid;
      if (player.online && player.socketId && player.socketId !== socket.id) {
        io.to(player.socketId).emit('student:kicked', 'Aynı isimle başka bir cihazdan girildi.');
      }
      if (!state.game.nameLock) player.name = name;
      S.assignCode(player);
      S.touchRoster(player);
      S.addLog(`${player.name} geri döndü`);
    }
    player.online = true;
    player.socketId = socket.id;
    socket.join('students');
    if (player.teamId) socket.join('team:' + player.teamId);
    ack && ack({ ok: true, sid: player.sid, name: player.name, ideas: S.TEAM_NAME_IDEAS, colors: S.TEAM_COLORS });
    rounds.emitAll();
  });

  socket.on('student:answer', (data) => {
    const p = me();
    if (!p) return;
    const payload = {};
    if (data && Number.isInteger(data.option)) payload.option = clamp(data.option, 0, 3);
    if (data && Array.isArray(data.cells)) payload.cells = data.cells.slice(0, 200);
    rounds.submit(p, payload);
  });

  socket.on('student:bonus', (_d, ack) => {
    const p = me();
    if (!p) return ack && ack(null);
    ack && ack(rounds.bonusFor(p));
  });

  socket.on('student:bonus:answer', (data, ack) => {
    const p = me();
    if (!p) return ack && ack(null);
    const payload = {};
    if (data && Number.isInteger(data.option)) payload.option = clamp(data.option, 0, 3);
    if (data && Array.isArray(data.cells)) payload.cells = data.cells.slice(0, 200);
    ack && ack(rounds.submitBonus(p, payload));
  });

  socket.on('student:star', (_d, ack) => {
    const p = me();
    if (!p || state.game.stationIndex < 0) return ack && ack(null);
    const list = content.starTasks(S.tierOf(p), rounds.stationId());
    if (!list.length) return ack && ack(null);
    const t = list[(p.total || 0) % list.length];
    p.starCurrent = t;
    ack && ack({ prompt: t.prompt });
  });

  socket.on('student:star:answer', (data, ack) => {
    const p = me();
    if (!p || !p.starCurrent) return ack && ack(null);
    const body = text(data && data.text, 400);
    if (body.length < 3) return ack && ack({ error: 'Biraz daha yazar mısın?' });
    state.starAnswers.push({
      sid: p.sid, name: p.name, prompt: p.starCurrent.prompt, text: body, at: Date.now(),
    });
    S.addLog(`${p.name} yıldızlı göreve yanıt yazdı`);
    p.starCurrent = null;
    io.to('teacher').emit('teacher:state', rounds.teacherView());
    ack && ack({ ok: true });
  });

  socket.on('student:optout', (data) => {
    const p = me();
    if (p) reveal.optOut(p, !!(data && data.value));
  });

  socket.on('student:team', (data) => {
    const p = me();
    const t = p && S.teamOf(p);
    if (!t || t.named) return;
    const name = text(data && data.name, 24);
    const color = S.TEAM_COLORS.find((c) => c.id === (data && data.colorId));
    if (name.length >= 2) t.name = name;
    if (color) {
      t.color = color.hex;
      t.colorId = color.id;
    }
    t.named = true; // ilk onaylayan geçerlidir
    S.addLog(`Takım adı belirlendi: ${t.name}`);
    rounds.emitAll();
  });

  // Takım içi canlı paylaşım: birinin hamlesi eşinde anında görünür.
  socket.on('student:draft', (data) => {
    const p = me();
    const t = p && S.teamOf(p);
    if (!t) return;
    const draft = {};
    if (data && Number.isInteger(data.option)) draft.option = clamp(data.option, 0, 3);
    if (data && Array.isArray(data.cells)) draft.cells = data.cells.slice(0, 200);
    t.draft = draft;
    socket.to('team:' + t.id).emit('team:draft', { by: p.name, draft });
  });

  socket.on('disconnect', () => {
    const p = me();
    if (!p) return;
    if (p.socketId === socket.id) {
      p.online = false;
      p.socketId = null;
      S.addLog(`${p.name} çevrimdışı 🔴`);
      rounds.emitAll();
    }
  });
}

// ------------------------------------------------------------------ öğretmen
function wireTeacher(io, socket) {
  const push = () => rounds.emitAll();
  const on = (evt, fn) => socket.on('teacher:' + evt, (...a) => {
    try {
      fn(...a);
    } catch (e) {
      console.error('[öğretmen olayı hatası]', evt, e.message);
    }
  });

  on('group', (d) => {
    const g = text(d && d.group, 4);
    if (content.groups().includes(g)) {
      state.game.group = g;
      S.addLog(`Grup seçildi: ${g}`);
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
    state.kicked.set(S.lower(p.name), Date.now());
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
    S.touchRoster(p); // kod aynı kalır, eşleme tablosundaki isim güncellenir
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

module.exports = { attach };
