'use strict';
/*
 * Puanlama — DAİMA sunucuda.
 *   temel puan + hız bonusu + seri çarpanı
 */

const BASE = 100;
const SPEED_MAX = 100;
const BONUS_TASK = 40; // "tavansız yol" bonus görevi
const STREAK_STEP = 0.1;
const STREAK_CAP = 5;

/** @param remainingRatio 0..1 (kalan sürenin oranı) */
function speedBonus(remainingRatio) {
  const r = Math.max(0, Math.min(1, remainingRatio));
  return Math.round(SPEED_MAX * r);
}

function streakMultiplier(streak) {
  return 1 + STREAK_STEP * Math.min(Math.max(streak - 1, 0), STREAK_CAP);
}

/**
 * @param {boolean} correct
 * @param {number} accuracy 0..1 (inşa görevlerinde kısmi)
 * @param {number} remainingRatio
 * @param {number} streak  bu cevaptan SONRAKİ seri uzunluğu
 */
function award({ correct, accuracy, remainingRatio, streak }) {
  if (!correct && accuracy <= 0) return { points: 0, base: 0, speed: 0, mult: 1 };
  const acc = correct ? 1 : accuracy;
  const base = Math.round(BASE * acc);
  const speed = correct ? speedBonus(remainingRatio) : 0;
  const mult = correct ? streakMultiplier(streak) : 1;
  return { points: Math.round((base + speed) * mult), base, speed, mult: Number(mult.toFixed(2)) };
}

const bonusAward = () => BONUS_TASK;

module.exports = { award, bonusAward, streakMultiplier, speedBonus, BASE, SPEED_MAX };
