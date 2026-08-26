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
  io.to('teacher').emit('teacher:state', teacherView());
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
    players: [...state.players.values()].map((p) => ({
      sid: p.sid,
      name: p.name,
      code: S.codeOf(p), // takma ad — isim↔kod eşlemesi yalnız burada görünür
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
    })),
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
  };
}

module.exports = { setIo, emitAll, emitTo, emitTeacher, studentView, teacherView, stationId, roundTotal };
