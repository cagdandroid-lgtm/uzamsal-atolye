/* Ses (Web Audio ile üretilir) + kutlama animasyonları.
   Ses varsayılan AÇIK ama kısıktır; tek dokunuşla kapatılır, tercih hatırlanır. */
(function (global) {
  'use strict';

  const ANAHTAR = 'uzamsal-ses';
  let ctx = null;
  let acik = localStorage.getItem(ANAHTAR) !== 'kapali';

  function motor() {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function ton(freq, sure, tip, ses) {
    if (!acik) return;
    try {
      const c = motor();
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = tip || 'sine';
      o.frequency.value = freq;
      g.gain.value = 0;
      o.connect(g).connect(c.destination);
      const t = c.currentTime;
      const v = (ses === undefined ? 0.16 : ses) * 0.6; // düşük seviye
      g.gain.linearRampToValueAtTime(v, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + sure);
      o.start(t);
      o.stop(t + sure + 0.02);
    } catch (e) { /* ses yoksa oyun devam eder */ }
  }

  const dizi = (notalar, tip) =>
    notalar.forEach(([f, t, d], i) => setTimeout(() => ton(f, d || 0.16, tip), t));

  const Ses = {
    get acik() { return acik; },
    degistir() {
      acik = !acik;
      localStorage.setItem(ANAHTAR, acik ? 'acik' : 'kapali');
      if (acik) Ses.pop();
      return acik;
    },
    pop: () => ton(660, 0.1, 'sine'),
    katil: () => dizi([[523, 0], [784, 90]]),
    dogru: () => dizi([[659, 0], [880, 90], [1175, 190]]),
    yanlis: () => dizi([[300, 0, 0.2], [220, 120, 0.26]], 'triangle'),
    tur: () => dizi([[440, 0], [587, 80], [740, 170]]),
    tik: () => ton(520, 0.05, 'square', 0.09),
    alkis: () => dizi([[523, 0], [659, 110], [784, 220], [1047, 340, 0.4]]),
  };

  /** Konfeti — kısa, tek seferlik; sürekli dönen dekor yok. */
  function konfeti(adet) {
    const renkler = ['#ff7a45', '#ffd23f', '#3fa96b', '#3f8ce8', '#8a63d2', '#ef6b63'];
    const kap = document.createElement('div');
    kap.className = 'konfeti';
    const n = adet || 40;
    for (let i = 0; i < n; i++) {
      const p = document.createElement('i');
      p.style.left = Math.random() * 100 + 'vw';
      p.style.top = '-20px';
      p.style.background = renkler[i % renkler.length];
      p.style.animationDelay = Math.random() * 0.35 + 's';
      p.style.transform = `rotate(${Math.random() * 360}deg)`;
      kap.appendChild(p);
    }
    document.body.appendChild(kap);
    setTimeout(() => kap.remove(), 2400);
  }

  /** Sayaç animasyonu: puan yukarı sayarak artar. */
  function sayacAnimasyonu(node, hedef, sure) {
    const bas = 0;
    const t0 = performance.now();
    const d = sure || 700;
    function adim(t) {
      const k = Math.min(1, (t - t0) / d);
      const yumusak = 1 - Math.pow(1 - k, 3);
      node.textContent = Math.round(bas + (hedef - bas) * yumusak);
      if (k < 1) requestAnimationFrame(adim);
    }
    requestAnimationFrame(adim);
  }

  global.Ses = Ses;
  global.Efekt = { konfeti, sayacAnimasyonu };
})(window);
