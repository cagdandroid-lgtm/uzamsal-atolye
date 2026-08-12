/* Üç istasyonun görev ekranları.
   Cevap DAİMA sunucuda denetlenir; burada yalnız seçim toplanır. */
(function (global) {
  'use strict';

  const el = Ciz.el;
  const HARF = ['A', 'B', 'C', 'D'];

  /** Ortak: 4 seçenekli soru düzeni. */
  function secenekler(kap, task, ciz, onCevap) {
    const kutu = el('div', 'secenekler');
    task.options.forEach((o, i) => {
      const s = el('div', 'secenek');
      s.setAttribute('role', 'button');
      s.tabIndex = 0;
      s.appendChild(el('span', 'etiket', HARF[i]));
      s.appendChild(ciz(o));
      const sec = () => {
        if (kutu.dataset.kilit) return;
        kutu.dataset.kilit = '1';
        s.classList.add('secili');
        Ses.tik();
        onCevap({ option: i });
      };
      s.addEventListener('click', sec);
      s.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') sec();
      });
      kutu.appendChild(s);
    });
    kap.appendChild(kutu);
  }

  function basligiCiz(kap, task) {
    kap.appendChild(el('h2', null, task.prompt));
    if (task.hint) kap.appendChild(el('p', 'ipucu', '💡 ' + task.hint));
  }

  // ------------------------------------------------------------- inşa ekranı
  function insaEkrani(kap, task, onCevap, onTaslak) {
    const { box, mode } = task.build;
    const hedef = task.target;
    const konan = new Set();
    const anahtar = (x, y, z) => `${x},${y},${z}`;

    const yan = el('div', 'yan-yana');
    const solKutu = el('div', 'kart');
    solKutu.appendChild(el('h3', null, '🎯 Hedef'));
    const sagKutu = el('div', 'kart');
    sagKutu.appendChild(el('h3', null, '🧱 Senin yapın'));
    yan.append(solKutu, sagKutu);
    kap.appendChild(yan);

    if (mode === '2d') {
      solKutu.appendChild(hedefIzgarasi(hedef, box));
    } else {
      solKutu.appendChild(Ciz.yapi(hedef, box, { spin: 'yok', size: 34, renk: '#f0a24b' }));
      solKutu.appendChild(el('p', 'ipucu', 'Hedefi parmağınla çevirebilirsin.'));
    }

    let kat = 0;
    const katSecici = el('div', 'kat-secici');
    const izgaraKutu = el('div');
    const onizleme = el('div');
    sagKutu.append(katSecici, izgaraKutu, onizleme);

    function katDugmeleri() {
      katSecici.innerHTML = '';
      if (box.h < 2) return;
      for (let z = 0; z < box.h; z++) {
        const b = el('button', 'btn btn-kucuk ' + (z === kat ? 'btn-mavi' : 'btn-gri'), `Kat ${z + 1}`);
        b.addEventListener('click', () => {
          kat = z;
          ciz();
        });
        katSecici.appendChild(b);
      }
    }

    function ciz() {
      katDugmeleri();
      izgaraKutu.innerHTML = '';
      const izg = el('div', 'insa-izgara');
      izg.style.gridTemplateColumns = `repeat(${box.w}, 1fr)`;
      for (let y = box.d - 1; y >= 0; y--) {
        for (let x = 0; x < box.w; x++) {
          const k = anahtar(x, y, kat);
          const dolu = konan.has(k);
          const altDolu = kat === 0 || konan.has(anahtar(x, y, kat - 1));
          const h = el('div', 'hucre' + (dolu ? ' dolu' : '') + (altDolu && !dolu ? ' alt-dolu' : ''), dolu ? '■' : '');
          h.addEventListener('click', () => {
            if (dolu) {
              // üstündeki küp varsa önce o silinir
              for (let z = box.h - 1; z > kat; z--) konan.delete(anahtar(x, y, z));
              konan.delete(k);
            } else {
              if (!altDolu) return Ses.yanlis();
              konan.add(k);
            }
            Ses.tik();
            onTaslak && onTaslak({ cells: hucreler() });
            ciz();
          });
          izg.appendChild(h);
        }
      }
      izgaraKutu.appendChild(izg);
      izgaraKutu.appendChild(
        el('p', 'ipucu', `Yerleştirdiğin küp: ${konan.size} / ${task.build.cellCount}`)
      );
      onizleme.innerHTML = '';
      if (mode !== '2d' && konan.size) {
        onizleme.appendChild(Ciz.yapi(hucreler(), box, { spin: 'yok', size: 26, renk: '#4a9fe0' }));
      }
    }

    const hucreler = () => [...konan].map((s) => s.split(',').map(Number));
    ciz();

    const bitir = el('button', 'btn btn-yesil', '✅ Bitirdim');
    bitir.style.marginTop = '12px';
    bitir.addEventListener('click', () => {
      bitir.disabled = true;
      onCevap({ cells: hucreler() });
    });
    kap.appendChild(bitir);
    return { setTaslak: (cells) => {
      konan.clear();
      (cells || []).forEach((c) => konan.add(c.join(',')));
      ciz();
    } };
  }

  function hedefIzgarasi(cells, box) {
    const g = { cols: box.w, rows: box.d, grid: [] };
    for (let y = box.d - 1; y >= 0; y--) {
      const satir = [];
      for (let x = 0; x < box.w; x++) satir.push(cells.some((c) => c[0] === x && c[1] === y) ? 1 : 0);
      g.grid.push(satir);
    }
    return Ciz.izgara(g, 40);
  }

  // ------------------------------------------------------------------ dağıtıcı
  function ciz(kap, task, onCevap, onTaslak) {
    kap.innerHTML = '';
    basligiCiz(kap, task);

    if (task.kind === 'net2cube') {
      const s = el('div', 'kart');
      s.style.display = 'grid';
      s.style.placeItems = 'center';
      s.appendChild(Ciz.acinim(task.net, 44));
      kap.appendChild(s);
      secenekler(kap, task, (o) => Ciz.kup(o.cube, 58), onCevap);
    } else if (task.kind === 'cube2net') {
      const s = el('div', 'kart');
      s.appendChild(Ciz.kup(task.cube, 78));
      kap.appendChild(s);
      secenekler(kap, task, (o) => Ciz.acinim(o.net, 26), onCevap);
    } else if (task.kind === 'validity') {
      secenekler(kap, task, (o) => Ciz.acinim(o.net, 26), onCevap);
    } else if (task.kind === 'view') {
      const s = el('div', 'kart');
      s.appendChild(Ciz.yapi(task.structure.cells, task.structure.box, {
        spin: task.structure.spin, size: 38, renk: '#5aa9e6',
      }));
      kap.appendChild(s);
      secenekler(kap, task, (o) => Ciz.izgara(o, 24), onCevap);
    } else if (task.kind === 'hidden') {
      const s = el('div', 'kart');
      s.appendChild(Ciz.yapi(task.structure.cells, task.structure.box, {
        spin: task.structure.spin, size: 38, renk: '#7bb86f',
      }));
      kap.appendChild(s);
      secenekler(kap, task, (o) => el('div', 'sayi', String(o.value)), onCevap);
    } else if (task.kind === 'build') {
      return insaEkrani(kap, task, onCevap, onTaslak);
    }
    return null;
  }

  global.Istasyon = { ciz };
})(window);
