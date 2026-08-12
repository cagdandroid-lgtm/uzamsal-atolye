'use strict';
/*
 * Yüz sembolleri. Renk körlüğü kuralı: bilgi ASLA yalnız renkle verilmez —
 * her yüzün ayırt edici bir GLİFİ ve ayrıca bir DOKU (pattern) kimliği vardır;
 * renk yalnız süstür.
 *
 * p/e : belirgin emoji desenleri (istek üzerine "belirgin desenler")
 * i   : tek renk zemin, yalnız geometrik glif — renk ipucu yok ("desensiz yüz eşleme")
 * c   : dolu/boş ikizler — ayırt etmesi zor, hâlâ şekil temelli
 */

const PATTERNS = ['nokta', 'cizgi', 'kare', 'capraz', 'dalga', 'bos'];

function make(glyphs, colors) {
  return glyphs.map((s, i) => ({ s, c: colors[i % colors.length], p: PATTERNS[i % 6] }));
}

const SETS = {
  e: make(
    ['🍎', '🌟', '🐸', '🚀', '🎈', '🐝'],
    ['#ffd9e0', '#fff3c4', '#d5f5dd', '#dbe7ff', '#ffe2cc', '#ece0ff']
  ),
  i: make(
    ['▲', '●', '■', '◆', '✚', '★'],
    ['#eef1f6', '#eef1f6', '#eef1f6', '#eef1f6', '#eef1f6', '#eef1f6']
  ),
  c: make(
    ['◆', '◇', '■', '□', '▲', '△'],
    ['#e9edf5', '#e9edf5', '#e9edf5', '#e9edf5', '#e9edf5', '#e9edf5']
  ),
};

const setFor = (tier) => SETS[tier[0]] || SETS.e;

module.exports = { SETS, setFor, PATTERNS };
