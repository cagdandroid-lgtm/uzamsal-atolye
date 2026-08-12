'use strict';
/*
 * Öğretmen girişi — çerez tabanlı basit şifre.
 * Şifre ASLA koda gömülmez; process.env.ADMIN_PASSWORD'dan okunur.
 *  - Yerelde (RENDER yok) tanımlı değilse varsayılan "uycep-local" kullanılır.
 *  - Render'da tanımlı değilse /teacher KAPALI kalır.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const LOCAL_DEFAULT = 'uycep-local';
const COOKIE = 'admin_auth';
const tokens = new Set();

/** Bağımlılıksız .env okuyucu. */
function loadDotEnv() {
  const file = path.join(__dirname, '..', '.env');
  if (!fs.existsSync(file)) return;
  for (const raw of fs.readFileSync(file, 'utf8').split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const i = line.indexOf('=');
    if (i < 0) continue;
    const k = line.slice(0, i).trim();
    const v = line.slice(i + 1).trim().replace(/^["']|["']$/g, '');
    if (!(k in process.env)) process.env[k] = v;
  }
}

function config() {
  loadDotEnv();
  const onRender = !!process.env.RENDER;
  const fromEnv = process.env.ADMIN_PASSWORD;
  if (fromEnv) return { password: fromEnv, enabled: true, onRender, source: 'ortam değişkeni' };
  if (onRender) return { password: null, enabled: false, onRender, source: 'tanımsız' };
  return { password: LOCAL_DEFAULT, enabled: true, onRender, source: 'yerel varsayılan' };
}

function banner(cfg) {
  if (!cfg.enabled) {
    console.log('\n' + '='.repeat(64));
    console.log('⚠️  ADMIN_PASSWORD TANIMLI DEĞİL — ÖĞRETMEN PANELİ KAPALI');
    console.log('    Render panelinde Environment sekmesinden ADMIN_PASSWORD ekle,');
    console.log('    sonra servisi yeniden başlat. /teacher o zamana kadar açılmaz.');
    console.log('='.repeat(64) + '\n');
  } else {
    console.log(`🔑 Öğretmen paneli şifresi: ${cfg.password}  (${cfg.source})`);
  }
}

const parseCookies = (header) =>
  String(header || '')
    .split(';')
    .reduce((acc, part) => {
      const i = part.indexOf('=');
      if (i > 0) acc[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
      return acc;
    }, {});

function make(cfg) {
  const issue = () => {
    const t = crypto.randomBytes(24).toString('hex');
    tokens.add(t);
    return t;
  };
  const valid = (t) => !!t && tokens.has(t);
  const reqIsTeacher = (req) => cfg.enabled && valid(parseCookies(req.headers.cookie)[COOKIE]);
  const socketIsTeacher = (socket) =>
    cfg.enabled && valid(parseCookies(socket.handshake.headers.cookie)[COOKIE]);
  const check = (pw) => cfg.enabled && typeof pw === 'string' && pw === cfg.password;
  return { cfg, issue, valid, reqIsTeacher, socketIsTeacher, check, COOKIE };
}

module.exports = { config, banner, make, parseCookies, COOKIE };
