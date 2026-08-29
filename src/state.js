'use strict';
/*
 * Tüm oyun durumu SUNUCUDA yaşar; istemci yalnız görüntüler.
 * Oyuncu sayısında üst sınır YOKTUR.
 */

const content = require('./content');
const roster = require('./roster');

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
    // Öğretmen henüz set/paket seçimi yapmadıysa öğrenci ekranı BEKLEME
    // ekranında kalır (sınıf oturumu modeli). Seçim yapılınca kendiliğinden
    // o grubun isim kartlarına döner.
    groupChosen: false,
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
  kicked: new Map(), // ogrenci kodu -> atılma zamanı
  lobbyCount: 0, // adını henüz seçmemiş açık ekran sayısı (panelde görünür)

  // Bu oturumda gerçekten katılmış olanlar. Oyuncu atılsa da burada kalır ki
  // kayıtlardaki kod bir isme çözülebilsin. İsim ↔ kod eşlemesi yalnız
  // öğretmen panelinde görünür.
  roster: new Map(), // kod -> {code, name, sid, misafir}

  // Ölçme ve veri standardı (bkz. src/measure.js). Veri BELLEKTE tutulur.
  measure: {
    events: [], // standart 12 sütunluk olay satırları
    attempts: new Map(), // "kod::gorev_id" -> deneme sayısı
    previous: null, // içe aktarılan önceki oturum özeti
    exportedAt: null,
    dirty: false,
  },
};

const KICK_COOLDOWN_MS = 3 * 60 * 1000;
let teamSeq = 0;

// -------------------------------------------------------- takma ad (kod)
/*
 * Kayıtlarda öğrencinin ADI değil KODU yazılır ve kod KALICI ana listeden
 * (data/ogrenciler.json) gelir — öğrenci her hafta her oyunda aynı kodu alır.
 * Oyun artık kod üretmez; yalnız listeden okur.
 */
const codeOf = (player) => player.code;

/** Kodu isme çözer (isimli CSV ve karne için). Ayrılan öğrenci de bulunur. */
function nameOfCode(code) {
  const o = roster.get(code);
  if (o) return o.isim;
  const r = state.roster.get(code);
  return r ? r.name : code;
}

const isGuest = (code) => {
  const o = roster.get(code);
  return !!(o && o.misafir);
};

/*
 * TEK GRUP OTURUMU: bir oyun oturumu TEK gruba aittir. Sahne, lobi ve tüm
 * sayaçlar yalnız AKTİF grubun oyuncularını sayar. Kilit açıkken farklı
 * gruptan giren öğrenci sahneye ve sayaca dahil edilmez; panelde
 * "farklı grup ⚠" işaretiyle ayrı listelenir.
 */
const onStage = (player) => player.grup === state.game.group;

/** Sahnedeki (aktif gruptaki) oyuncular. */
const stagePlayers = () => [...state.players.values()].filter(onStage);

/** Farklı gruptan girmiş oyuncular — sahne dışıdır. */
const offStagePlayers = () => [...state.players.values()].filter((p) => !onStage(p));

// ------------------------------------------------------------------ oyuncu
/** Oyuncu DAİMA kalıcı listedeki bir kayıttan üretilir (isim yazılmaz, seçilir). */
function newPlayer(sid, entry) {
  return {
    sid,
    code: entry.kod, // kalıcı listeden gelen takma ad (ör. E-07 / misafirde M-01)
    name: entry.isim,
    grup: entry.grup, // öğrencinin listedeki grubu (aktif gruptan farklı olabilir)
    misafir: !!entry.misafir,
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

const norm = (s) => String(s || '').trim().replace(/\s+/g, ' ').slice(0, 30);
const lower = (s) => norm(s).toLocaleLowerCase('tr');

/** Bir kodun oyundaki oyuncusu (isim kartının "alınmış" olup olmadığı). */
function findByCode(code) {
  for (const p of state.players.values()) if (p.code === code) return p;
  return null;
}

/** Atılan öğrenci kısa süre aynı KODLA geri giremez. */
function isKicked(code) {
  const t = state.kicked.get(code);
  if (!t) return false;
  if (Date.now() - t > KICK_COOLDOWN_MS) {
    state.kicked.delete(code);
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
  const list = stagePlayers().filter((p) => !p.left); // yalnız aktif grup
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
  if (!state.game.teamMode) return stagePlayers();
  // Takım kurulduktan SONRA katılan öğrenci henüz takımsızdır; kaybolmasın diye
  // sıralamada tek başına yer alır (öğretmen "🔀 Karıştır" ile takıma alır).
  return [...state.teams.values(), ...stagePlayers().filter((p) => !teamOf(p))];
}

function membersOf(holder) {
  // holder bir OYUNCU da olabilir (takım modunda henüz takıma girmemiş kişi).
  if (!state.game.teamMode || !Array.isArray(holder.members)) return [holder];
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
  findByCode,
  codeOf,
  nameOfCode,
  isGuest,
  onStage,
  stagePlayers,
  offStagePlayers,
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
