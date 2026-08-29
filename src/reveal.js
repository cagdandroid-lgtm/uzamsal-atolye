'use strict';
/*
 * Üç aşamalı sıralama gösterimi (HAZIRLIK → ONAY → GÖSTERİM),
 * final podyumu ve rozetler.
 *
 * Kural: sıralama ASLA kendiliğinden yayınlanmaz; öğretmen onaylar.
 * Çekilen (opt-out) öğrencinin kim olduğu diğer öğrencilere hiçbir
 * şekilde sızmaz; tam listede adı 🎭 ile maskelenir, sırası korunur.
 */

const S = require('./state');
const V = require('./views');
const { state } = S;

let timer = null;

// ------------------------------------------------------------- 1) HAZIRLIK
function start(seconds) {
  stopTimer();
  const secs = [5, 10, 20, 30].includes(seconds) ? seconds : 10;
  state.reveal = {
    stage: 'wait',
    seconds: secs,
    endsAt: Date.now() + secs * 1000,
    optOut: new Set(),
    scope: 'self',
    nameMode: 'open',
    payloads: new Map(),
  };
  S.addLog(`Sıralama hazırlık ekranı açıldı (${secs} sn)`);
  V.emitAll();
  timer = setTimeout(() => {
    if (!state.reveal) return;
    state.reveal.stage = 'confirm'; // öğretmenin onayını bekler
    S.addLog(`Çekilme süresi doldu — ${state.reveal.optOut.size} öğrenci çekildi`);
    V.emitAll();
  }, secs * 1000 + 100);
}

function optOut(player, value) {
  if (!state.reveal) return;
  if (value) state.reveal.optOut.add(player.sid);
  else state.reveal.optOut.delete(player.sid);
  V.emitTo(player);
  V.emitAll();
}

// -------------------------------------------------------- 3) GÖSTERİM (onay)
function send({ scope, nameMode }) {
  if (!state.reveal) return;
  const r = state.reveal;
  r.scope = scope === 'full' ? 'full' : 'self';
  r.nameMode = nameMode === 'hidden' ? 'hidden' : 'open';
  r.stage = 'show';
  r.payloads = new Map();

  const lb = S.leaderboard();
  for (const p of S.stagePlayers()) {
    const id = S.idOf(p);
    const idx = lb.findIndex((e) => e.id === id);
    const above = idx > 0 ? lb[idx - 1] : null;
    const holder = S.scoreHolder(p);
    const out = {
      optedOut: r.optOut.has(p.sid),
      scope: r.scope,
      nameMode: r.nameMode,
      rank: idx + 1,
      total: lb.length,
      score: holder.score,
      streak: holder.bestStreak,
      gapAbove: above ? above.score - holder.score : null,
    };
    if (r.scope === 'full') {
      out.list = lb.map((e, i) => ({
        pos: i + 1,
        score: e.score,
        me: e.id === id,
        name: nameFor(e, id, r),
      }));
    }
    r.payloads.set(p.sid, out);
  }
  S.addLog(`Sıralama yayınlandı (${r.scope === 'full' ? 'tam liste' : 'kişisel'}, ${r.nameMode === 'hidden' ? 'isimler gizli' : 'isimler açık'})`);
  V.emitAll();
}

function nameFor(entry, meId, r) {
  if (entry.id === meId) return entry.name; // kendi satırı daima isimli
  if (r.nameMode === 'hidden') return null; // anonim: yalnız sıra + puan
  const owner = S.stagePlayers().find((p) => S.idOf(p) === entry.id);
  const masked = owner ? r.optOut.has(owner.sid) : false;
  return masked ? '🎭' : entry.name;
}

function close() {
  stopTimer();
  state.reveal = null;
  V.emitAll();
}

function stopTimer() {
  if (timer) clearTimeout(timer);
  timer = null;
}

// ------------------------------------------------------------------ rozetler
function computeBadges() {
  const players = S.stagePlayers(); // rozetler yalnız aktif grup içinde yarışır
  const best = (list, pick, better) =>
    list.reduce((a, b) => (a === null || better(pick(b), pick(a)) ? b : a), null);
  const gt = (x, y) => x > y;
  const lt = (x, y) => x < y;

  const awards = [];
  const fastest = best(players.filter((p) => p.fastestMs !== null), (p) => p.fastestMs, lt);
  if (fastest) awards.push([fastest, '🚀', 'En Hızlı Parmak', 'En hızlı doğru cevap']);

  const streak = best(players.filter((p) => p.bestStreak > 0), (p) => p.bestStreak, gt);
  if (streak) awards.push([streak, '🔥', 'Seri Ustası', `${streak.bestStreak} doğru üst üste`]);

  const climb = best(
    players.filter((p) => p.rankStart !== null && p.rankStart !== undefined),
    (p) => p.rankStart - S.rankOf(S.idOf(p)).rank,
    gt
  );
  if (climb && climb.rankStart - S.rankOf(S.idOf(climb)).rank > 0) {
    awards.push([climb, '📈', 'Yükseliş Yıldızı', 'En çok sıra kazanan']);
  }

  const sharp = best(players.filter((p) => p.total >= 3), (p) => p.correct / p.total, gt);
  if (sharp) {
    awards.push([sharp, '🎯', 'Keskin Nişancı', `%${Math.round((sharp.correct / sharp.total) * 100)} doğruluk`]);
  }

  for (const p of players) p.badges = [];
  for (const [p, emoji, name, note] of awards) p.badges.push({ emoji, name, note });
  // Derinlik görevlerine yanıt veren herkese onur rozeti.
  for (const a of state.starAnswers) {
    const p = state.players.get(a.sid);
    if (p && !p.badges.some((b) => b.emoji === '⭐')) {
      p.badges.push({ emoji: '⭐', name: 'Derin Düşünür', note: 'Yıldızlı görevi yanıtladı' });
    }
  }
  return awards;
}

// ------------------------------------------------------------ final podyumu
function finish(io) {
  const g = state.game;
  computeBadges();
  const lb = S.leaderboard();
  g.phase = 'final';
  g.roundOpen = false;
  for (const p of S.stagePlayers()) {
    const id = S.idOf(p);
    const idx = lb.findIndex((e) => e.id === id);
    const holder = S.scoreHolder(p);
    p.finalCard = {
      podium: g.hideRanking ? [] : lb.slice(0, 3).map((e, i) => ({
        pos: i + 1, name: e.name, score: e.score, color: e.color, me: e.id === id,
      })),
      rank: idx + 1,
      total: lb.length,
      score: holder.score,
      bestStreak: holder.bestStreak,
      correct: p.correct,
      answered: p.total,
      bonus: p.bonusCorrect || 0,
      badges: p.badges,
      teamName: S.teamOf(p) ? S.teamOf(p).name : null,
    };
  }
  S.addLog('Atölye turu tamamlandı — final podyumu');
  V.emitAll();
}

module.exports = { start, optOut, send, close, finish, computeBadges };
