/* CSS 3D çizim katmanı — harici kütüphane YOK.
   Animasyonlarda yalnız transform değişir (GPU katmanı, 60fps). */
(function (global) {
  'use strict';

  function el(tag, cls, txt) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt !== undefined) n.textContent = txt;
    return n;
  }

  const FACE_ORDER = ['on', 'ust', 'sag', 'arka', 'alt', 'sol'];

  /** Küp açınımı (2B ızgara). net = {w,h,cells:[[x,y]],faces:[{s,c,p}]} */
  function acinim(net, cell) {
    const c = cell || 46;
    const kutu = el('div', 'acinim');
    kutu.style.gridTemplateColumns = `repeat(${net.w}, ${c}px)`;
    kutu.style.gridTemplateRows = `repeat(${net.h}, ${c}px)`;
    net.cells.forEach((pos, i) => {
      const f = net.faces[i];
      const h = el('div', 'hucre d-' + (f.p || 'bos'), f.s);
      h.style.background = f.c;
      h.style.gridColumn = pos[0] + 1;
      h.style.gridRow = net.h - pos[1]; // y yukarı → satır aşağıdan sayılır
      h.style.fontSize = Math.round(c * 0.55) + 'px';
      kutu.appendChild(h);
    });
    return kutu;
  }

  /** Tek küp: ön/üst/sağ yüzleri görünür (rotateX(-20) rotateY(-30)). */
  function kup(faces, size) {
    const s = size || 62;
    const sahne = el('div', 'sahne');
    sahne.style.height = Math.round(s * 1.75) + 'px';
    const k = el('div', 'kup');
    k.style.width = s + 'px';
    k.style.height = s + 'px';
    k.style.setProperty('--yari', s / 2 + 'px');
    const gorunen = { on: faces.front, ust: faces.top, sag: faces.right };
    FACE_ORDER.forEach((yon) => {
      const f = el('div', 'yuz ' + yon);
      const data = gorunen[yon];
      if (data) {
        f.textContent = data.s;
        f.style.background = data.c;
        f.classList.add('d-' + (data.p || 'bos'));
        f.style.fontSize = Math.round(s * 0.5) + 'px';
      } else {
        f.style.background = '#d9d9e2';
      }
      k.appendChild(f);
    });
    sahne.appendChild(k);
    return sahne;
  }

  /** Blok yapısı. cells=[[x,y,z]], box={w,d,h} */
  function yapi(cells, box, opts) {
    const o = opts || {};
    const s = o.size || 40;
    const sahne = el('div', 'sahne');
    const derinlik = Math.max(box.w, box.d, box.h);
    sahne.style.height = Math.round(s * (box.h + derinlik * 0.75) + 40) + 'px';
    sahne.style.perspective = Math.round(s * 26) + 'px';

    const doner = el('div', 'yapi');
    if (o.spin === 'xy') doner.classList.add('iki-eksen');
    if (o.spin === 'yok') doner.classList.add('durgun');
    if (o.spin === 'yok') doner.style.transform = 'rotateX(-18deg) rotateY(-28deg)';

    const merkez = el('div');
    merkez.style.transformStyle = 'preserve-3d';
    merkez.style.transform =
      `translate3d(${-((box.w - 1) * s) / 2}px, ${((box.h - 1) * s) / 2}px, ${((box.d - 1) * s) / 2}px)`;
    doner.appendChild(merkez);

    cells.forEach(([x, y, z]) => {
      const b = el('div', 'blok');
      b.style.width = s + 'px';
      b.style.height = s + 'px';
      b.style.setProperty('--yari', s / 2 + 'px');
      b.style.transform = `translate3d(${x * s}px, ${-z * s}px, ${-y * s}px)`;
      FACE_ORDER.forEach((yon) => {
        const f = el('div', 'yuz ' + yon);
        f.style.width = s + 'px';
        f.style.height = s + 'px';
        f.style.transform = {
          on: `translateZ(${s / 2}px)`,
          arka: `rotateY(180deg) translateZ(${s / 2}px)`,
          ust: `rotateX(90deg) translateZ(${s / 2}px)`,
          alt: `rotateX(-90deg) translateZ(${s / 2}px)`,
          sag: `rotateY(90deg) translateZ(${s / 2}px)`,
          sol: `rotateY(-90deg) translateZ(${s / 2}px)`,
        }[yon];
        b.appendChild(f);
      });
      if (o.renk) b.style.setProperty('--blok', o.renk);
      merkez.appendChild(b);
    });

    sahne.appendChild(doner);
    if (o.suruklenebilir !== false) surukle(sahne, doner);
    return sahne;
  }

  /** Parmakla/fareyle çevirme — animasyon durur, elle döndürülür. */
  function surukle(sahne, doner) {
    let aktif = false;
    let x0 = 0;
    let y0 = 0;
    let rx = -18;
    let ry = -28;
    sahne.style.cursor = 'grab';
    sahne.addEventListener('pointerdown', (e) => {
      aktif = true;
      x0 = e.clientX;
      y0 = e.clientY;
      doner.classList.add('elle');
      sahne.setPointerCapture(e.pointerId);
      sahne.style.cursor = 'grabbing';
    });
    sahne.addEventListener('pointermove', (e) => {
      if (!aktif) return;
      ry += (e.clientX - x0) * 0.5;
      rx -= (e.clientY - y0) * 0.35;
      rx = Math.max(-80, Math.min(80, rx));
      x0 = e.clientX;
      y0 = e.clientY;
      doner.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg)`;
    });
    const bitir = () => {
      aktif = false;
      sahne.style.cursor = 'grab';
    };
    sahne.addEventListener('pointerup', bitir);
    sahne.addEventListener('pointercancel', bitir);
  }

  /** Görünüş ızgarası (üstten/önden/sağdan seçenekleri). */
  function izgara(g, cell) {
    const c = cell || 26;
    const kutu = el('div', 'izgara');
    kutu.style.gridTemplateColumns = `repeat(${g.cols}, ${c}px)`;
    g.grid.forEach((satir) =>
      satir.forEach((v) => {
        const k = el('div', 'kutu' + (v ? ' dolu' : ''));
        kutu.appendChild(k);
      })
    );
    return kutu;
  }

  global.Ciz = { el, acinim, kup, yapi, izgara };
})(window);
