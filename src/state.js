'use strict';
/*
 * Tüm oyun durumu SUNUCUDA yaşar; istemci yalnız görüntüler.
 * Oyuncu sayısında üst sınır YOKTUR.
 */

const content = require('./content');

const TEAM_COLORS = [
  { id: 'kirmizi', name: 'Kiremit', hex: '#e8615a' },
  { id: 'mavi', name: 'Okyanus', hex: '#3f8ce8' },
  { id: 'yesil', name: 'Çimen', hex: '#3fa96b' },
  { id: 'mor', name: 'Menekşe', hex: '#8a63d2' },
  { id: 'turuncu', name: 'Kabak', hex: '#e8913f' },
  { id: 'turkuaz', name: 'Deniz', hex: '#2fa8a8' },
];

const TEAM_NAME_IDEAS = [
  'Küp Kâşifleri', 'Döner Kuleler', 'Blok Ustaları', 'Uzay Mimarları',
  'Katlama Timi', 'Izgara Kaşifleri', 'Prizma Panteri', 'Açınım Avcıları',
];

const state = {
  game: {
    group: 'e',
    order: content.STATION_ORDER.slice(),
    stationIndex: -1, // -1 = henüz istasyon açılmadı
    round: -1,
    phase: 'lobby', // lobby | task | between | final
    paused: false,
    locked: false,
    teamMode: false,
    teamSize: 2,
    hideRanking: false,
    deadline: null,
    pauseRemaining: null,
    roundOpen: false,
  },
  players: new Map(), // sid -> player
  teams: new Map(), // teamId -> team
  reveal: null, // {stage, seconds, endsAt, optOut:Set, scope, nameMode, sent}
  starAnswers: [], // {name, prompt, text, at}
  log: [],
  kicked: new Map(), // isim(küçük harf) -> zaman damgası

  // İsim ↔ kod eşlemesi: YALNIZ öğretmen panelinde yaşar. Oyuncu atılsa da
  // burada kalır ki kayıtlardaki kod bir isme çözülebilsin.
  roster: new Map(), // kod -> {code, name, sid}

  // Ölçme ve veri standardı (bkz. src/measure.js). Veri BELLEKTE tutulur.
  measure: {
    events: [], // standart 12 sütunluk olay satırları
    attempts: new Map(), // "kod::gorev_id" -> deneme sayısı
    previous: null, // içe aktarılan önceki oturum özeti
    exportedAt: null,
    dirty: false,
    seq: 0,
  },
};

const KICK_COOLDOWN_MS = 3 * 60 * 1000;
let teamSeq = 0;

// -------------------------------------------------------- takma ad (kod)
/*
 * Kayıtlarda öğrencinin ADI değil KODU yazılır (ör. E-07). Kod ilk girişte
 * verilir ve oturum boyunca değişmez; isim değişse de kod aynı kalır.
 * Türkçe 'i' → 'İ' sorununu doğurmasın diye harf tablodan seçilir.
 */
const CODE_LETTER = { e: 'E', i: 'I', c: 'C', p: 'P' };

function assignCode(player) {
  if (player.code) return player.code;
  const harf = CODE_LETTER[state.game.group] || 'X';
  const n = ++state.measure.seq;
  player.code = `${harf}-${String(n).padStart(2, '0')}`;
  state.roster.set(player.code, { code: player.code, name: player.name, sid: player.sid });
  return player.code;
}

const codeOf = (player) => player.code || assignCode(player);

/** Kodu isme çözer (isimli CSV ve karne için). Atılan öğrenci de bulunur. */
function nameOfCode(code) {
  const r = state.roster.get(code);
  return r ? r.name : code;
}

/** İsim değişince eşleme tablosu da güncellenir. */
function touchRoster(player) {
  if (!player.code) return;
  const r = state.roster.get(player.code);
  if (r) { r.name = player.name; r.sid = player.sid; }
}

// ------------------------------------------------------------------ oyuncu
function newPlayer(sid, name) {
  return {
    sid,
    name,
    code: null, // takma ad (E-07) — ilk girişte atanır
    socketId: null,
    online: false,
    score: 0,
    streak: 0,
    bestStreak: 0,
    correct: 0,
    total: 0,
    fastestMs: null,
    tier: null, // null = grup seviyesi (öğretmen kişiye özel atayabilir)
    teamId: null,
    current: null, // {task, roundKey, answered, startedAt}
    bonusDone: [],
    roundPoints: new Map(), // roundKey -> puan (soru iptalinde geri alınır)
    rankPrev: null,
    rankStart: null,
    badges: [],
    joinedAt: Date.now(),
  };
}

const norm = (s) => String(s || '').trim().replace(/\s+/g, ' ').slice(0, 20);
const lower = (s) => norm(s).toLocaleLowerCase('tr');

function findByName(name) {
  const n = lower(name);
  for (const p of state.players.values()) if (lower(p.name) === n) return p;
  return null;
}

function isKicked(name) {
  const t = state.kicked.get(lower(name));
  if (!t) return false;
  if (Date.now() - t > KICK_COOLDOWN_MS) {
    state.kicked.delete(lower(name));
    return false;
  }
  return true;
}

function tierOf(player) {
  return player.tier || state.game.group;
}

// -------------------------------------------------------------------- takım
function teamOf(player) {
  return player.teamId ? state.teams.get(player.teamId) : null;
}

function makeTeams(size) {
  state.teams.clear();
  teamSeq = 0;
  const list = [...state.players.values()].filter((p) => !p.left);
  const shuffled = list.sort(() => Math.random() - 0.5);
  const n = Math.max(2, size | 0);
  for (let i = 0; i < shuffled.length; i += n) {
    const members = shuffled.slice(i, i + n);
    // Tek kalan öğrenci son takıma katılır (kimse yalnız kalmasın).
    if (members.length === 1 && state.teams.size) {
      const last = [...state.teams.values()].pop();
      last.members.push(members[0].sid);
      members[0].teamId = last.id;
      continue;
    }
    const team = newTeam();
    for (const m of members) {
      m.teamId = team.id;
      team.members.push(m.sid);
    }
  }
  return [...state.teams.values()];
}

function newTeam() {
  const id = 't' + ++teamSeq;
  const color = TEAM_COLORS[(teamSeq - 1) % TEAM_COLORS.length];
  const team = {
    id,
    name: 'Takım ' + teamSeq,
    color: color.hex,
    colorId: color.id,
    named: false,
    members: [],
    score: 0,
    streak: 0,
    bestStreak: 0,
    correct: 0,
    total: 0,
    roundPoints: new Map(),
    answered: false,
    draft: null,
  };
  state.teams.set(id, team);
  return team;
}

function movePlayerToTeam(sid, teamId) {
  const p = state.players.get(sid);
  if (!p) return false;
  const old = teamOf(p);
  if (old) old.members = old.members.filter((m) => m !== sid);
  const t = state.teams.get(teamId);
  if (!t) return false;
  t.members.push(sid);
  p.teamId = teamId;
  return true;
}

// -------------------------------------------------------------- puan sahibi
/** Puanın yazılacağı kayıt: takım modunda takım, aksi halde oyuncu. */
function scoreHolder(player) {
  return state.game.teamMode ? teamOf(player) || player : player;
}

/** Sıralamada kullanılan kimlik: takım modunda takım kimliği, aksi halde oturum kimliği. */
function idOf(player) {
  const h = scoreHolder(player);
  return h.id || h.sid;
}

function holders() {
  return state.game.teamMode ? [...state.teams.values()] : [...state.players.values()];
}

function membersOf(holder) {
  if (!state.game.teamMode) return [holder];
  return holder.members.map((sid) => state.players.get(sid)).filter(Boolean);
}

// --------------------------------------------------------------- sıralama
function leaderboard() {
  return holders()
    .map((h) => ({
      id: h.sid || h.id,
      name: h.name,
      score: h.score,
      color: h.color || null,
      online: state.game.teamMode
        ? membersOf(h).some((m) => m.online)
        : h.online,
      streak: h.streak,
    }))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'tr'));
}

function rankOf(id) {
  const lb = leaderboard();
  const i = lb.findIndex((e) => e.id === id);
  return { rank: i + 1, total: lb.length, entry: lb[i] || null, list: lb };
}

function addLog(text) {
  const line = { at: Date.now(), text };
  state.log.push(line);
  if (state.log.length > 300) state.log.shift();
  console.log('[oyun]', text);
  return line;
}

module.exports = {
  state,
  newPlayer,
  norm,
  lower,
  findByName,
  assignCode,
  codeOf,
  nameOfCode,
  touchRoster,
  isKicked,
  tierOf,
  teamOf,
  makeTeams,
  newTeam,
  movePlayerToTeam,
  scoreHolder,
  idOf,
  holders,
  membersOf,
  leaderboard,
  rankOf,
  addLog,
  TEAM_COLORS,
  TEAM_NAME_IDEAS,
  KICK_COOLDOWN_MS,
};
