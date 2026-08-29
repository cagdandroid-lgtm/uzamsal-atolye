'use strict';
/*
 * İstemcilere gidecek görünüm paketleri ve yayınlar.
 *
 * ZORLUK GİZLİLİĞİ: studentView() içinde katman/tier alanı YOKTUR; süre bile
 * herkes için ortaktır (bkz. rounds.startRound), böylece bir öğrenci ne kendi
 * ne de arkadaşının zorluk seviyesini hiçbir ekrandan ya da ağ paketinden
 * çıkaramaz. Katman bilgisi yalnız teacherView()'da yaşar.
 */

const content = require('./content');
const measure = require('./measure');
const roster = require('./roster');
const S = require('./state');
const { state } = S;

let io = null;
const setIo = (x) => (io = x);
const now = () => Date.now();

const stationId = () => state.game.order[state.game.stationIndex];
const roundTotal = () => content.taskCount(state.game.group, stationId() || 'acinim');

function emitAll() {
  if (!io) return;
  for (const p of state.players.values()) {
    if (p.socketId) io.to(p.socketId).emit('student:state', studentView(p));
  }
  emitLobby();
  io.to('teacher').emit('teacher:state', teacherView());
}

/** Henüz adını seçmemiş ekranlar: bekleme ya da isim kartları. */
function emitLobby() {
  if (io) io.to('lobby').emit('student:lobby', lobbyView());
}

/*
 * SINIF OTURUMU MODELİ — giriş görünümü.
 *
 * Öğretmen set/paket (grup) seçimini yapmadıysa `hazir:false` gider ve
 * öğrenci ekranı ortam animasyonlu, SAYAÇSIZ bir bekleme ekranında kalır.
 * Seçim yapıldığı an aynı bağlantıdan `hazir:true` gelir ve ekran
 * kendiliğinden AKTİF grubun isim kartlarına döner.
 *
 * GİZLİLİK: Pakette YALNIZ aktif grubun aktif öğrencileri bulunur — başka
 * grupların isimleri ya da sayısı hiçbir aşamada öğrenciye gitmez. Grup
 * kodu da gönderilmez; yalnız görsel tema gider.
 */
function lobbyView() {
  const g = state.game;
  if (!g.groupChosen) {
    return { hazir: false, tema: null, kilit: g.locked, ogrenciler: [] };
  }
  const liste = roster.byGroup(g.group).map((o) => {
    const oyuncu = S.findByCode(o.kod);
    return {
      kod: o.kod,
      isim: o.isim,
      bas: basHarf(o.isim),
      misafir: !!o.misafir,
      alinmis: !!oyuncu, // "🎮 oyunda" rozeti + soluk kart
    };
  });
  return { hazir: true, tema: g.group, kilit: g.locked, ogrenciler: liste };
}

/** Avatar balonunun baş harfi (Türkçe büyük harf kuralıyla). */
function basHarf(isim) {
  const s = String(isim || '').trim();
  return s ? s[0].toLocaleUpperCase('tr') : '?';
}

function emitTo(player) {
  if (io && player.socketId) io.to(player.socketId).emit('student:state', studentView(player));
}

function emitTeacher() {
  if (io) io.to('teacher').emit('teacher:state', teacherView());
}

function studentView(p) {
  const g = state.game;
  const team = S.teamOf(p);
  const holder = S.scoreHolder(p);
  const st = g.stationIndex >= 0 ? content.stations().find((s) => s.id === stationId()) : null;
  const v = {
    phase: g.phase,
    paused: g.paused,
    locked: g.locked,
    // Tek grup oturumu: farklı gruptan giren öğrenci sahneye dahil değildir;
    // ekranında sakin bir "öğretmenini bekle" mesajı görür (suçlayıcı değil).
    sahneDisi: !S.onStage(p),
    teamMode: g.teamMode,
    hideRanking: g.hideRanking,
    theme: g.group, // yalnız sınıfın ortak paleti — kişisel katmanı ele vermez
    me: {
      name: p.name,
      score: holder.score,
      streak: holder.streak,
      bestStreak: holder.bestStreak,
    },
    station: st
      ? { index: g.stationIndex, total: g.order.length, id: st.id, name: st.name, emoji: st.emoji }
      : null,
    round: g.round >= 0 ? { index: g.round, total: roundTotal() } : null,
    task: null,
    deadline: null,
    serverNow: now(),
    answered: false,
    result: null,
    team: team
      ? {
          id: team.id,
          name: team.name,
          color: team.color,
          named: team.named,
          members: team.members
            .map((sid) => {
              const m = state.players.get(sid);
              return m ? { name: m.name, online: m.online, me: m.sid === p.sid } : null;
            })
            .filter(Boolean),
        }
      : null,
  };
  if (g.phase === 'task' && p.current) {
    v.answered = !!p.current.answered;
    v.deadline = g.deadline;
    v.task = v.answered ? null : content.publicTask(p.current.task);
  }
  if (g.phase === 'between') v.result = p.lastResult || null;
  if (g.phase === 'final') v.final = p.finalCard || null;
  if (state.reveal) v.reveal = revealViewFor(p);
  return v;
}

function revealViewFor(p) {
  const r = state.reveal;
  if (!r) return null;
  const base = { stage: r.stage, endsAt: r.endsAt, optedOut: r.optOut.has(p.sid) };
  if (r.stage === 'show') base.payload = r.payloads.get(p.sid) || null;
  return base;
}

const oyuncuOzet = (p) => ({
  sid: p.sid,
  name: p.name,
  code: S.codeOf(p), // takma ad — isim↔kod eşlemesi yalnız burada görünür
  grup: p.grup,
  misafir: !!p.misafir,
  online: p.online,
  score: p.score,
  streak: p.streak,
  bestStreak: p.bestStreak,
  correct: p.correct,
  total: p.total,
  tier: p.tier,
  effectiveTier: S.tierOf(p),
  teamId: p.teamId,
  answered: !!(p.current && p.current.answered),
});

function teacherView() {
  const g = state.game;
  return {
    game: {
      ...g,
      stationName: g.stationIndex >= 0 ? content.stationName(stationId()) : null,
      roundTotal: roundTotal(),
      serverNow: now(),
    },
    groups: content.groups(),
    stations: content.stations(),
    // Sahnedeki oyuncular = AKTİF grup. Farklı gruptan girenler ayrı listede.
    players: S.stagePlayers().map(oyuncuOzet),
    farkliGrup: S.offStagePlayers().map(oyuncuOzet),
    teams: [...state.teams.values()].map((t) => ({
      id: t.id, name: t.name, color: t.color, score: t.score,
      members: t.members, answered: t.answered,
    })),
    leaderboard: S.leaderboard(),
    reveal: state.reveal
      ? {
          stage: state.reveal.stage,
          seconds: state.reveal.seconds,
          endsAt: state.reveal.endsAt,
          optOut: state.reveal.optOut.size,
          scope: state.reveal.scope,
          nameMode: state.reveal.nameMode,
        }
      : null,
    starAnswers: state.starAnswers.slice(-40),
    log: state.log.slice(-40),
    // Ölçme özeti: olay sayısı, indirme durumu, ders sonu hatırlatması.
    measure: measure.summary(),
    roster: measure.roster(),
    // Öğrenci Listesi yönetim ekranı (kalıcı liste + misafirler).
    ogrenciListesi: roster.panelList(),
    // Lobide o an isim kartı bekleyen ekran sayısı.
    lobiSayisi: state.lobbyCount,
  };
}

module.exports = {
  setIo, emitAll, emitTo, emitTeacher, emitLobby,
  studentView, teacherView, lobbyView, basHarf, stationId, roundTotal,
};
