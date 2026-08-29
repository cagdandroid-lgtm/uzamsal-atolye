'use strict';
/* UYCEP Logic — Uzamsal Atölye sunucusu. */

const path = require('path');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const authLib = require('./src/auth');
const content = require('./src/content');
const socketLayer = require('./src/socket');
const measure = require('./src/measure');
const karne = require('./src/karne');
const roster = require('./src/roster');
const S = require('./src/state');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { pingInterval: 10000, pingTimeout: 20000 });

const cfg = authLib.config();
const auth = authLib.make(cfg);

app.use(express.urlencoded({ extended: false }));

// teacher.html / teacher.js'e doğrudan erişim engellenir.
app.use((req, res, next) => {
  if (/^\/(teacher\.html|js\/teacher(-[a-z]+)?\.js)/.test(req.path) && !auth.reqIsTeacher(req)) {
    return res.status(403).send(loginPage('Bu sayfaya doğrudan giremezsin.'));
  }
  next();
});

// DİKKAT: extensions:['html'] KULLANILMAZ — yoksa /teacher isteği statik katmanda
// teacher.html'e çözülür ve şifre kontrolü atlanır.
app.use(express.static(path.join(__dirname, 'public')));

app.get('/teacher', (req, res) => {
  if (!cfg.enabled) return res.status(503).send(closedPage());
  if (auth.reqIsTeacher(req)) return res.sendFile(path.join(__dirname, 'public', 'teacher.html'));
  res.send(loginPage(''));
});

app.post('/teacher/login', (req, res) => {
  if (!cfg.enabled) return res.status(503).send(closedPage());
  if (!auth.check(req.body && req.body.password)) {
    return res.status(401).send(loginPage('Şifre yanlış, tekrar dene.'));
  }
  res.setHeader(
    'Set-Cookie',
    `${authLib.COOKIE}=${auth.issue()}; Path=/; HttpOnly; SameSite=Lax; Max-Age=43200`
  );
  res.redirect('/teacher');
});

// -------------------------------------------------- ölçme çıktıları (öğretmen)
/*
 * Veri BELLEKTE tutulur (Render diski kalıcı değildir) — bu rotalar o anki
 * oturumun kaydını üretir. Hepsi öğretmen çerezi ister; öğrenci erişemez.
 */
const teacherOnly = (req, res, next) =>
  auth.reqIsTeacher(req) ? next() : res.status(403).send(loginPage('Bu sayfa yalnız öğretmene açıktır.'));

/** Oturumdaki TÜM öğrenciler tek CSV dosyasında. */
app.get('/teacher/rapor.csv', teacherOnly, (req, res) => {
  const mod = req.query.mod === 'isimli' ? 'isimli' : 'kodlu';
  const ad = measure.fileName(mod === 'isimli' ? '_isimli.csv' : '.csv');
  measure.markExported(mod);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${ad}"`);
  res.send(measure.csv(mod));
});

/** Tek öğrencinin A4 veli karnesi. */
app.get('/teacher/karne', teacherOnly, (req, res) => {
  const p = S.state.players.get(String(req.query.sid || ''));
  if (!p) return res.status(404).send(karne.shell('Karne', '<section class="sayfa"><p>Öğrenci bulunamadı.</p></section>'));
  res.send(karne.tek(p, { mode: req.query.mod }));
});

/** Tüm karneler: öğrenci başına bir A4 sayfa, tek yazdırılabilir belge. */
app.get('/teacher/karneler', teacherOnly, (req, res) => {
  res.send(karne.toplu({ mode: req.query.mod }));
});

/*
 * "⬇ Listeyi İndir" — paneldeki güncel öğrenci listesi.
 * Oturum içi düzenlemeler belleğe yazılır; kalıcılık için öğretmen bu dosyayı
 * indirip depodaki data/ogrenciler.json'un üzerine koyar ve push'lar.
 * MİSAFİRLER bu dosyaya YAZILMAZ (yalnız o oturum yaşarlar).
 */
app.get('/teacher/ogrenciler.json', teacherOnly, (_req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="ogrenciler.json"');
  res.send(roster.toJson());
});

app.get('/saglik', (_req, res) => res.json({ ok: true, oyun: 'uzamsal-atolye' }));

socketLayer.attach(io, auth);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  content.load();
  roster.load();
  console.log(`\n🧊 Uzamsal Atölye çalışıyor:  http://localhost:${PORT}`);
  console.log(`👩‍🏫 Öğretmen paneli:          http://localhost:${PORT}/teacher`);
  authLib.banner(cfg);
});

// ------------------------------------------------------------- küçük sayfalar
const shell = (title, body) => `<!doctype html><html lang="tr"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<link rel="stylesheet" href="/style.css"></head>
<body class="kapak"><main class="kart">${body}</main></body></html>`;

const loginPage = (err) =>
  shell(
    'Öğretmen Girişi · Uzamsal Atölye',
    `<h1>👩‍🏫 Öğretmen Girişi</h1>
   ${err ? `<p class="uyari">⚠️ ${err}</p>` : ''}
   <form method="post" action="/teacher/login" class="giris-form">
     <label for="pw">Şifre</label>
     <input id="pw" name="password" type="password" autofocus required>
     <button class="btn btn-yesil" type="submit">▶ Giriş</button>
   </form>
   <p class="ipucu">Öğrenci misin? <a href="/">Oyuna katıl</a></p>`
  );

const closedPage = () =>
  shell(
    'Panel kapalı',
    `<h1>🔒 Öğretmen paneli kapalı</h1>
   <p>Sunucuda <code>ADMIN_PASSWORD</code> tanımlı değil. Render panelinde
   <b>Environment</b> sekmesinden ekleyip servisi yeniden başlat.</p>`
  );
