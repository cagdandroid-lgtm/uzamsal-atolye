'use strict';
/* Socket.io olay bağlantıları. Sunucu istemciden gelen HER veriyi doğrular. */

const crypto = require('crypto');
const content = require('./content');
const roster = require('./roster');
const S = require('./state');
const rounds = require('./rounds');
const reveal = require('./reveal');
const V = require('./views');
const { wireTeacher } = require('./socket-teacher');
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
      return; // öğretmen soketi lobiye girmez; "bekleyen ekran" sayacını bozmaz
    }
    wireStudent(io, socket);
  });
}

// ------------------------------------------------------------------- öğrenci
/*
 * SINIF OTURUMU MODELİ
 *   1) Ekran açılır → socket 'lobby' odasına girer, bekleme ekranı gösterilir.
 *   2) Öğretmen grubu seçince lobiye isim kartları düşer (yenileme gerekmez).
 *   3) Öğrenci kendi adına dokunur → 'student:pick' ile o KODA bağlanır.
 * Öğrenci hiçbir yerde isim YAZMAZ ve grup SEÇMEZ; kimlik daima kalıcı
 * listeden gelir, kayıtlara listedeki kod yazılır.
 */
function wireStudent(io, socket) {
  let sid = null;
  const me = () => (sid ? state.players.get(sid) : null);

  // Adını henüz seçmemiş her ekran lobide bekler.
  let lobide = true;
  socket.join('lobby');
  state.lobbyCount++;
  socket.emit('student:lobby', V.lobbyView());
  V.emitTeacher();

  const lobidenCik = () => {
    if (!lobide) return;
    lobide = false;
    socket.leave('lobby');
    state.lobbyCount = Math.max(0, state.lobbyCount - 1);
  };

  /** Oyuncuyu bu sokete bağlar (ilk seçim ve yeniden bağlanma ortak yolu). */
  function baglan(player, ack) {
    if (player.online && player.socketId && player.socketId !== socket.id) {
      io.to(player.socketId).emit('student:kicked', 'Aynı isimle başka bir cihazdan girildi.');
    }
    sid = player.sid;
    player.online = true;
    player.socketId = socket.id;
    lobidenCik();
    socket.join('students');
    if (player.teamId) socket.join('team:' + player.teamId);
    state.roster.set(player.code, {
      code: player.code, name: player.name, sid: player.sid, misafir: player.misafir,
    });
    ack && ack({
      ok: true, sid: player.sid, kod: player.code, name: player.name,
      ideas: S.TEAM_NAME_IDEAS, colors: S.TEAM_COLORS,
    });
    rounds.emitAll();
  }

  /** İsim kartına dokunma: öğrenci kendini kalıcı listeden seçer. */
  socket.on('student:pick', (data, ack) => {
    const kod = roster.normKod(data && data.kod);
    if (!state.game.groupChosen) return ack && ack({ error: 'Öğretmenin başlatmasını bekle.' });
    const kayit = roster.get(kod);
    // Sunucu istemciye güvenmez: kod, AKTİF grubun AKTİF öğrencisi olmalı.
    if (!kayit || !kayit.aktif || kayit.grup !== state.game.group) {
      return ack && ack({ error: 'Bu isim şu an listede değil, öğretmenine söyle.' });
    }
    if (S.isKicked(kod)) return ack && ack({ error: 'Şu an tekrar giremezsin, öğretmenine söyle.' });

    const varOlan = S.findByCode(kod);
    if (varOlan) {
      // Kart alınmışsa yalnız kendi cihazı geri dönebilir.
      if (varOlan.online) return ack && ack({ error: 'Bu isim şu an oyunda 🎮' });
      return baglan(varOlan, ack);
    }
    if (state.game.locked) return ack && ack({ error: 'Girişler şu an kapalı 🔒' });

    const yeniSid = crypto.randomBytes(12).toString('hex');
    const player = S.newPlayer(yeniSid, kayit);
    state.players.set(yeniSid, player);
    S.addLog(`${kayit.isim} (${kayit.kod}) katıldı${kayit.misafir ? ' · misafir' : ''}`);
    io.to('teacher').emit('teacher:sound', 'join');
    baglan(player, ack);
  });

  /** Kopan bağlantı: tarayıcıdaki oturum kimliğiyle sessizce geri dönülür. */
  socket.on('student:rejoin', (data, ack) => {
    const istenen = text(data && data.sid, 40);
    const player = istenen && state.players.get(istenen);
    if (!player) return ack && ack({ error: 'oturum yok' });
    baglan(player, ack);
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
    if (lobide) {
      lobide = false;
      state.lobbyCount = Math.max(0, state.lobbyCount - 1);
    }
    const p = me();
    if (!p) return V.emitTeacher();
    if (p.socketId === socket.id) {
      p.online = false;
      p.socketId = null;
      S.addLog(`${p.name} çevrimdışı 🔴`);
      rounds.emitAll();
    }
  });
}

module.exports = { attach };
