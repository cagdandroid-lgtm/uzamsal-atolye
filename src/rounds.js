'use strict';
/* Tur yaşam döngüsü: istasyon açma, görev dağıtma, cevap alma, sonuç sahnesi. */

const content = require('./content');
const scoring = require('./scoring');
const measure = require('./measure');
const S = require('./state');
const V = require('./views');
const { state } = S;

let io = null;
let roundTimer = null;
let autoTimer = null;
const setIo = (x) => {
  io = x;
  V.setIo(x);
};

const now = () => Date.now();
const roundKey = () => `${state.game.stationIndex}:${state.game.round}`;
const { stationId, roundTotal, emitAll, emitTo, studentView, teacherView } = V;

// ------------------------------------------------------------- istasyonlar
function startStation(index) {
  clearTimers();
  const g = state.game;
  g.stationIndex = Math.max(0, Math.min(g.order.length - 1, index));
  g.round = -1;
  g.paused = false;
  for (const p of S.stagePlayers()) {
    p.bonusDone = [];
    if (p.rankStart === null || p.rankStart === undefined) p.rankStart = S.rankOf(S.idOf(p)).rank;
  }
  S.addLog(`İstasyon açıldı: ${content.stationName(stationId())}`);
  startRound(0);
}

function startRound(index) {
  clearTimers();
  const g = state.game;
  if (g.stationIndex < 0) return;
  const total = roundTotal();
  if (index >= total) return finishStation();
  g.round = index;
  g.phase = 'task';
  g.paused = false;
  g.roundOpen = true;

  // Süre HERKES İÇİN AYNI: grup görevinin süresi kullanılır ki farklı katmanda
  // oynayan öğrenci süreden seviyesini çıkaramasın.
  const groupTask = content.getTask(g.group, stationId(), index);
  const seconds = groupTask ? groupTask.timeLimit : 45;
  g.deadline = now() + seconds * 1000;
  g.pauseRemaining = null;

  for (const t of state.teams.values()) {
    t.answered = false;
    t.draft = null;
  }
  // Görev YALNIZ aktif grubun oyuncularına dağıtılır (tek grup oturumu).
  for (const p of S.stagePlayers()) {
    const task = content.getTask(S.tierOf(p), stationId(), index);
    p.current = { task, roundKey: roundKey(), answered: false, startedAt: now() };
    p.lastResult = null;
    p.rankPrev = S.rankOf(S.idOf(p)).rank;
  }
  S.addLog(`Görev ${index + 1}/${total} başladı (${content.stationName(stationId())})`);
  roundTimer = setTimeout(endRound, seconds * 1000 + 250);
  emitAll();
}

function endRound() {
  clearTimers();
  const g = state.game;
  if (g.phase !== 'task') return;
  g.roundOpen = false;
  g.phase = 'between';
  // Cevaplamayanlar: seri sıfırlanır, sonuç kartı üretilir.
  for (const p of S.stagePlayers()) {
    if (p.current && !p.current.answered) {
      const holder = S.scoreHolder(p);
      holder.streak = 0;
      p.current.answered = true;
      // Ölçme: cevaplanmayan görev "atlandi" olarak kaydedilir.
      measure.logTask(p, { task: p.current.task, correct: false, timeout: true });
      p.lastResult = resultCard(p, { correct: false, points: 0, timeout: true });
    }
  }
  S.addLog('Görev bitti, sonuç sahnesi');
  emitAll();
  if (state.game.autoAdvance) {
    autoTimer = setTimeout(() => nextRound(), 6000);
  }
}

function nextRound() {
  if (state.game.stationIndex < 0) return;
  startRound(state.game.round + 1);
}

function finishStation() {
  const g = state.game;
  g.roundOpen = false;
  if (g.stationIndex + 1 < g.order.length) {
    g.phase = 'between';
    S.addLog('İstasyon tamamlandı — sıradaki istasyon öğretmenin komutunu bekliyor');
    emitAll();
  } else {
    require('./reveal').finish(io);
  }
}

// ------------------------------------------------------------------ cevap
function submit(p, payload) {
  const g = state.game;
  if (g.phase !== 'task' || g.paused || !p.current || p.current.answered) return null;
  const holder = S.scoreHolder(p);
  if (g.teamMode && holder.answered) return null;

  const task = p.current.task;
  const { correct, accuracy } = content.checkAnswer(task, payload);
  const elapsed = now() - p.current.startedAt;
  const remainingRatio = Math.max(0, (g.deadline - now()) / (task.timeLimit * 1000));

  p.current.answered = true;
  p.total++;
  holder.total = (holder.total || 0) + (g.teamMode ? 1 : 0);
  if (correct) {
    p.correct++;
    holder.streak = (holder.streak || 0) + 1;
    holder.bestStreak = Math.max(holder.bestStreak || 0, holder.streak);
    if (p.fastestMs === null || elapsed < p.fastestMs) p.fastestMs = elapsed;
  } else {
    holder.streak = 0;
  }

  const a = scoring.award({ correct, accuracy, remainingRatio, streak: holder.streak });
  holder.score += a.points;
  const key = p.current.roundKey;
  holder.roundPoints.set(key, (holder.roundPoints.get(key) || 0) + a.points);
  if (g.teamMode) {
    holder.answered = true;
    if (correct) holder.correct = (holder.correct || 0) + 1;
  }

  // Ölçme: standart 12 sütunluk olay satırı (puanlamadan bağımsız).
  measure.logTask(p, { task, correct, elapsedMs: elapsed });

  p.lastResult = resultCard(p, { correct, points: a.points, accuracy, detail: a, elapsed });
  S.addLog(`${p.name}: ${correct ? 'doğru' : 'yanlış'} (+${a.points})`);

  if (g.teamMode) {
    for (const m of S.membersOf(holder)) {
      if (m.sid !== p.sid) {
        m.current.answered = true;
        m.lastResult = p.lastResult;
      }
      emitTo(m);
    }
  } else {
    emitTo(p);
  }
  V.emitTeacher();
  if (allAnswered()) endRound();
  return p.lastResult;
}

function resultCard(p, info) {
  const holder = S.scoreHolder(p);
  const id = S.idOf(p);
  const r = S.rankOf(id);
  const above = r.rank > 1 ? r.list[r.rank - 2] : null;
  return {
    correct: !!info.correct,
    timeout: !!info.timeout,
    points: info.points || 0,
    accuracy: info.accuracy === undefined ? null : Math.round((info.accuracy || 0) * 100),
    detail: info.detail || null,
    score: holder.score,
    streak: holder.streak,
    rank: r.rank,
    total: r.total,
    rankDelta: p.rankPrev ? p.rankPrev - r.rank : 0,
    gapAbove: above ? above.score - holder.score : null,
    // İlk 5 podyumu herkese gösterilir; tam liste asla öğrenciye gitmez.
    podium: state.game.hideRanking ? [] : r.list.slice(0, 5).map((e, i) => ({
      pos: i + 1,
      name: e.name,
      score: e.score,
      color: e.color,
      me: e.id === id,
    })),
  };
}

function allAnswered() {
  const online = S.stagePlayers().filter((p) => p.online);
  if (!online.length) return false;
  return online.every((p) => p.current && p.current.answered);
}

// ------------------------------------------------- tavansız yol / bonus görev
function bonusFor(p) {
  const g = state.game;
  if (g.stationIndex < 0) return null;
  const up = content.nextTier(S.tierOf(p));
  const st = stationId();
  const total = content.taskCount(up, st);
  for (let i = 0; i < total; i++) {
    const idx = (g.round + i + 1) % total;
    const tag = `${up}:${st}:${idx}`;
    if (p.bonusDone.includes(tag)) continue;
    p.bonusDone.push(tag);
    p.bonusCurrent = { task: content.getTask(up, st, idx), tag };
    p.bonusStartedAt = Date.now(); // ölçme: bonus görevin süresi de kaydedilir
    return content.publicTask(p.bonusCurrent.task);
  }
  return null;
}

function submitBonus(p, payload) {
  if (!p.bonusCurrent) return null;
  const { correct } = content.checkAnswer(p.bonusCurrent.task, payload);
  const holder = S.scoreHolder(p);
  // Ölçme: tavansız yol görevleri de aynı şemayla kaydedilir; "zorluk"
  // sütununda üst katman görünür, deneme sayacı kendiliğinden artar.
  measure.logTask(p, {
    task: p.bonusCurrent.task,
    correct,
    elapsedMs: p.bonusStartedAt ? Date.now() - p.bonusStartedAt : 0,
  });
  let points = 0;
  if (correct) {
    points = scoring.bonusAward();
    holder.score += points;
    const key = 'bonus:' + p.bonusCurrent.tag;
    holder.roundPoints.set(key, (holder.roundPoints.get(key) || 0) + points);
    p.bonusCorrect = (p.bonusCorrect || 0) + 1;
    S.addLog(`${p.name}: bonus görev doğru (+${points})`);
  }
  p.bonusCurrent = null;
  V.emitTeacher();
  return { correct, points };
}

// ------------------------------------------------------------ öğretmen işleri
function pause(v) {
  const g = state.game;
  if (v && !g.paused) {
    g.paused = true;
    g.pauseRemaining = Math.max(0, g.deadline - now());
    clearTimers();
    S.addLog('Oyun duraklatıldı');
  } else if (!v && g.paused) {
    g.paused = false;
    if (g.phase === 'task') {
      g.deadline = now() + (g.pauseRemaining || 0);
      roundTimer = setTimeout(endRound, (g.pauseRemaining || 0) + 250);
    }
    g.pauseRemaining = null;
    S.addLog('Oyun devam ediyor');
  }
  emitAll();
}

/** Soruyu iptal et: o turda dağıtılan TÜM puanlar geri alınır. */
function cancelRound(key) {
  const k = key || roundKey();
  let removed = 0;
  for (const h of [...state.players.values(), ...state.teams.values()]) {
    const pts = h.roundPoints.get(k);
    if (pts) {
      h.score -= pts;
      removed += pts;
      h.roundPoints.delete(k);
    }
  }
  S.addLog(`Soru iptal edildi (${k}); ${removed} puan geri alındı`);
  emitAll();
  return removed;
}

function resetAll() {
  clearTimers();
  const g = state.game;
  g.stationIndex = -1;
  g.round = -1;
  g.phase = 'lobby';
  g.paused = false;
  g.roundOpen = false;
  g.deadline = null;
  state.reveal = null;
  state.starAnswers.length = 0;
  for (const p of state.players.values()) { // sahne dışı olanlar da temizlenir
    Object.assign(p, {
      score: 0, streak: 0, bestStreak: 0, correct: 0, total: 0,
      fastestMs: null, current: null, lastResult: null, finalCard: null,
      bonusDone: [], bonusCurrent: null, bonusStartedAt: null, bonusCorrect: 0,
      rankPrev: null, badges: [],
    });
    p.roundPoints = new Map();
  }
  for (const t of state.teams.values()) {
    Object.assign(t, { score: 0, streak: 0, bestStreak: 0, correct: 0, total: 0, answered: false });
    t.roundPoints = new Map();
  }
  // DİKKAT: ölçme kayıtları (state.measure.events) sıfırlanmaz — ders boyunca
  // toplanan veri korunur, yalnız oyun durumu başa döner.
  S.addLog('Oyun sıfırlandı (ölçüm kayıtları korundu)');
  emitAll();
}

function clearTimers() {
  if (roundTimer) clearTimeout(roundTimer);
  if (autoTimer) clearTimeout(autoTimer);
  roundTimer = autoTimer = null;
}

module.exports = {
  setIo, emitAll, emitTo, studentView, teacherView, roundTotal, stationId, roundKey,
  startStation, startRound, endRound, nextRound, submit, bonusFor, submitBonus,
  pause, cancelRound, resetAll, clearTimers,
};
