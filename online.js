/* online.js — oda sistemi + yarış modu (istemci tarafı)
 * Oyunun index.html'ine <script src="online.js"></script> olarak eklenir. Başka kütüphane gerekmez.
 *
 * Oyundan beklenen en az bağlantı (3 satır):
 *   Online.sunucu  = 'wss://SUNUCU-ADRESIN';                      // sunucunun adresi
 *   Online.kaynak  = () => ({ x: araba.position.x, v: hiz, s: skor, olu: carptiMi });
 *   Online.onBasla = () => yenidenBaslat();                        // geri sayım bitince oyunu sıfırdan başlat
 *
 * İsteğe bağlı:
 *   Online.bekliyor   -> true iken (lobi/geri sayım) oyun döngüsünde return et, araba çarpmasın
 *   Online.rakipler() -> diğer oyuncular: {id, ad, x, rel, canli, s}  (rel: bana göre ileride +, geride -)
 */
(() => {
  'use strict';
  const O = (window.Online = {
    sunucu: window.ONLINE_SUNUCU || (/^(localhost|127\.|192\.168\.)/.test(location.hostname) ? 'ws://' + location.hostname + ':8080' : ''),
    kaynak: null,          // () => ({ x, v, s, olu })
    onBasla: null,         // geri sayım bitince çağrılır
    onBitis: null,         // (sira) yarış bitince
    secim: { arac: 'scirocco', renk: '' }, // oyun burayı doldurur: seçilen araba ve renk
    bekliyor: false,       // lobi / geri sayım
    odada: false,          // bir odadayız (lobi, yarış veya sonuç)
    yarista: false,        // yarış sürüyor
    id: null, kod: null, host: false,
    oyuncular: new Map(),  // id -> { id, ad, x, d, gx, gd, s, canli }
    rakipler() {
      const benimD = this._d, r = [];
      for (const p of this.oyuncular.values()) if (p.id !== this.id) r.push({ id: p.id, ad: p.ad, x: p.gx, rel: p.gd - benimD, canli: p.canli, s: p.s, arac: p.arac, renk: p.renk });
      return r;
    },
    _d: 0,
  });

  let ws = null, yeniden = null;
  const $ = (t, a = {}, ...c) => { const e = document.createElement(t); Object.assign(e, a); e.append(...c); return e; };
  const kaydet = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
  const oku = k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };

  // ---------- Arayüz ----------
  const stil = $('style', { textContent: `
    #olBtn{position:fixed;right:12px;top:96px;z-index:15;font-size:15px;padding:6px 14px;border-radius:18px;border:2px solid #fff;background:rgba(0,0,0,.45);color:#fff}
    #olKatman{position:fixed;inset:0;z-index:30;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,.72);color:#fff;font-family:sans-serif}
    #olKutu{width:min(92vw,380px);background:#1b1f2a;border:2px solid #fff3;border-radius:14px;padding:18px;text-align:center}
    #olKutu h2{margin:0 0 12px;font-size:22px}
    #olKutu input{width:100%;box-sizing:border-box;font-size:20px;padding:10px;margin:6px 0;border-radius:8px;border:0;text-align:center}
    #olKutu button{width:100%;margin:6px 0;font-size:18px;padding:11px;border-radius:8px;border:0;background:#ffd400;color:#000;font-weight:bold}
    #olKutu button.ikinci{background:#3a4152;color:#fff}
    #olKutu .kod{font-size:44px;letter-spacing:8px;font-weight:bold;color:#ffd400;margin:4px 0}
    #olKutu .satir{display:flex;justify-content:space-between;padding:7px 10px;margin:4px 0;background:#2a3040;border-radius:8px;font-size:18px}
    #olKutu .hata{color:#ff7b7b;min-height:20px;font-size:15px}
    #olKutu .kucuk{opacity:.7;font-size:14px}
    #olSkor{position:fixed;top:44px;left:50%;transform:translateX(-50%);z-index:12;display:none;min-width:180px;background:rgba(0,0,0,.5);color:#fff;font:bold 15px sans-serif;border-radius:10px;padding:6px 10px;text-shadow:0 1px 3px #000}
    #olSkor div{display:flex;justify-content:space-between;gap:14px}
    #olSkor .olu{opacity:.45;text-decoration:line-through}
    #olSay{position:fixed;inset:0;z-index:31;display:none;align-items:center;justify-content:center;font:bold 140px sans-serif;color:#fff;text-shadow:0 4px 18px #000;pointer-events:none}
  ` });
  const btn = $('button', { id: 'olBtn', textContent: '🌐 Online', onclick: () => ac() });
  const katman = $('div', { id: 'olKatman' }, $('div', { id: 'olKutu' }));
  const kutu = katman.firstChild;
  const skor = $('div', { id: 'olSkor' });
  const say = $('div', { id: 'olSay' });
  document.head.append(stil);
  document.body.append(btn, katman, skor, say);

  let hataMesaji = '';
  function ac() { katman.style.display = 'flex'; O.bekliyor = O.odada ? O.bekliyor : true; ciz(); }
  function kapat() { katman.style.display = 'none'; if (!O.yarista && !O.odada) O.bekliyor = false; }

  function ciz(sonuc) {
    kutu.replaceChildren();
    const h = $('div', { className: 'hata', textContent: hataMesaji });
    if (!O.odada) {
      const ad = $('input', { placeholder: 'Adın', maxLength: 14, value: oku('olAd') });
      const kod = $('input', { placeholder: 'Oda kodu', maxLength: 4, style: 'text-transform:uppercase' });
      kutu.append($('h2', { textContent: '🏁 Online Yarış' }), ad,
        $('button', { textContent: 'Oda Kur', onclick: () => { kaydet('olAd', ad.value); gonder({ t: 'olustur', ad: ad.value, arac: O.secim.arac, renk: O.secim.renk }, true); } }),
        $('div', { className: 'kucuk', textContent: '— veya arkadaşının kodu ile —' }), kod,
        $('button', { className: 'ikinci', textContent: 'Odaya Katıl', onclick: () => { kaydet('olAd', ad.value); gonder({ t: 'katil', ad: ad.value, kod: kod.value, arac: O.secim.arac, renk: O.secim.renk }, true); } }),
        h, $('button', { className: 'ikinci', textContent: 'Kapat', onclick: kapat }));
      return;
    }
    kutu.append($('div', { className: 'kucuk', textContent: 'Oda kodu' }), $('div', { className: 'kod', textContent: O.kod }));
    if (sonuc) {
      kutu.append($('h2', { textContent: '🏆 Sonuç' }));
      sonuc.forEach((o, i) => kutu.append($('div', { className: 'satir' }, $('span', { textContent: (i === 0 ? '🥇 ' : i === 1 ? '🥈 ' : '🥉 ') + o.ad + (o.id === O.id ? ' (sen)' : '') }), $('b', { textContent: o.skor }))));
    } else {
      for (const p of O.oyuncular.values()) kutu.append($('div', { className: 'satir' }, $('span', { textContent: p.ad + (p.id === O.id ? ' (sen)' : '') }), $('span', { textContent: p.host ? '👑' : '' })));
    }
    if (O.host) kutu.append($('button', { textContent: sonuc ? 'Tekrar Yarış' : 'Yarışı Başlat', onclick: () => gonder({ t: 'baslat' }) }));
    else kutu.append($('div', { className: 'kucuk', textContent: 'Kurucunun başlatması bekleniyor…' }));
    kutu.append(h, $('button', { className: 'ikinci', textContent: 'Odadan Çık', onclick: cik }));
  }

  function skorCiz() {
    skor.replaceChildren();
    [...O.oyuncular.values()].sort((a, b) => b.s - a.s).forEach(p =>
      skor.append($('div', { className: p.canli ? '' : 'olu' }, $('span', { textContent: (p.id === O.id ? '▶ ' : '') + p.ad }), $('span', { textContent: Math.floor(p.s) }))));
  }

  // ---------- Bağlantı ----------
  function baglan(sonra) {
    if (!O.sunucu) { hataMesaji = 'Sunucu adresi ayarlı değil (Online.sunucu).'; ciz(); return; }
    if (ws && ws.readyState <= 1) { if (ws.readyState === 1) sonra && sonra(); else yeniden = sonra; return; }
    hataMesaji = 'Bağlanıyor…'; ciz();
    yeniden = sonra;
    ws = new WebSocket(O.sunucu);
    ws.onopen = () => { hataMesaji = ''; };
    ws.onmessage = e => gelen(JSON.parse(e.data));
    ws.onclose = () => {
      if (O.odada) { hataMesaji = 'Bağlantı koptu.'; sifirla(); }
      else if (hataMesaji === 'Bağlanıyor…') hataMesaji = 'Sunucuya bağlanılamadı (ücretsiz sunucu uyanıyor olabilir, 30-60 sn sonra tekrar dene).';
      ciz();
    };
  }
  function gonder(m, baglanGerekirse) {
    if (ws && ws.readyState === 1) return ws.send(JSON.stringify(m));
    if (baglanGerekirse) baglan(() => ws.send(JSON.stringify(m)));
  }
  function sifirla() {
    O.odada = O.yarista = O.bekliyor = O.host = false; O.kod = null; O.oyuncular.clear();
    skor.style.display = 'none'; say.style.display = 'none';
    if (O._tohum) { Math.random = O._tohum; O._tohum = null; }
  }
  O.aracGonder = () => gonder({ t: 'arac', arac: O.secim.arac, renk: O.secim.renk }); // lobide araba değişince
  function cik() { gonder({ t: 'cik' }); sifirla(); hataMesaji = ''; ciz(); }

  // ---------- Sunucu mesajları ----------
  function gelen(m) {
    switch (m.t) {
      case 'merhaba': O.id = m.id; if (yeniden) { const f = yeniden; yeniden = null; f(); } break;
      case 'hata': hataMesaji = m.mesaj; ciz(); break;
      case 'oda':
        O.odada = true; O.kod = m.kod; hataMesaji = '';
        for (const o of m.oyuncular) {
          if (!O.oyuncular.has(o.id)) O.oyuncular.set(o.id, { id: o.id, ad: o.ad, x: 0, d: 0, gx: 0, gd: 0, s: 0, canli: false });
          { const pl = O.oyuncular.get(o.id); pl.host = o.host; pl.arac = o.arac; pl.renk = o.renk; }
        }
        for (const id of [...O.oyuncular.keys()]) if (!m.oyuncular.some(o => o.id === id)) O.oyuncular.delete(id);
        O.host = !!(O.oyuncular.get(O.id) || {}).host;
        if (!O.yarista && !O._sayim) { O.bekliyor = true; if (katman.style.display === 'none' && !sonSonuc) katman.style.display = 'flex'; ciz(sonSonuc); }
        break;
      case 'basla': baslat(m); break;
      case 'durum': { const p = O.oyuncular.get(m.id); if (p) { p.x = m.x; p.d = m.d; p.s = m.s; p.v = m.v; if (!p._ilk) { p.gx = m.x; p.gd = m.d; p._ilk = 1; } } skorCiz(); break; }
      case 'oldu': { const p = O.oyuncular.get(m.id); if (p) { p.canli = false; p.s = m.s; } skorCiz(); break; }
      case 'ayrildi': { const p = O.oyuncular.get(m.id); if (p) p.canli = false; break; }
      case 'bitti': bitti(m.sira); break;
    }
  }

  let sonSonuc = null, gonderZ = 0, sonT = 0;
  function mulberry32(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  function baslat(m) {
    sonSonuc = null; O.bekliyor = true; O.yarista = false; O._sayim = true; O._d = 0;
    for (const p of O.oyuncular.values()) Object.assign(p, { x: 0, d: 0, gx: 0, gd: 0, s: 0, canli: true, _ilk: 0 });
    katman.style.display = 'none'; skor.style.display = 'none'; say.style.display = 'flex';
    const bitis = performance.now() + m.gecikme;
    const sayac = setInterval(() => {
      const kalan = Math.ceil((bitis - performance.now()) / 1000);
      if (kalan > 0) { say.textContent = kalan; return; }
      clearInterval(sayac);
      say.textContent = 'BAŞLA!'; setTimeout(() => (say.style.display = 'none'), 600);
      // herkes aynı tohumla başlasın: ilk trafik düzeni aynı olur
      if (!O._tohum) O._tohum = Math.random;
      Math.random = mulberry32(m.seed);
      O._sayim = false; O.bekliyor = false; O.yarista = true; O._olduGonderildi = false; sonT = performance.now();
      O.onBasla && O.onBasla();
      setTimeout(() => { if (O._tohum) Math.random = O._tohum; }, 300); // tohum sadece açılış düzeni için
      skor.style.display = 'block'; skorCiz();
    }, 100);
    say.textContent = Math.ceil(m.gecikme / 1000);
  }

  function bitti(sira) {
    O.yarista = false; O.bekliyor = true; sonSonuc = sira;
    skor.style.display = 'none';
    katman.style.display = 'flex'; ciz(sira);
    O.onBitis && O.onBitis(sira);
    const gizle = document.getElementById('bitti'); if (gizle) gizle.style.display = 'none';
  }

  // "Yeniden Başla" tek kişilik tekrar başlatır; online iken lobiye dönsün
  document.addEventListener('click', e => {
    if (O.odada && e.target.id === 'tekrar') { e.stopImmediatePropagation(); katman.style.display = 'flex'; ciz(sonSonuc); }
  }, true);

  // ---------- Yarış döngüsü ----------
  setInterval(() => { // 10 Hz durum gönderimi
    if (!O.yarista || !O.kaynak) return;
    const k = O.kaynak(), ben = O.oyuncular.get(O.id);
    if (!ben) return;
    ben.x = k.x; ben.s = k.s;
    if (k.olu) {
      if (!O._olduGonderildi) { O._olduGonderildi = true; ben.canli = false; gonder({ t: 'oldu', s: k.s }); skorCiz(); }
      return;
    }
    gonder({ t: 'durum', x: +k.x.toFixed(2), d: +O._d.toFixed(1), s: Math.floor(k.s), v: +k.v.toFixed(1) });
    skorCiz();
  }, 100);

  (function dongu(t) { // mesafeyi hızdan topla, rakipleri yumuşat
    const dt = Math.min((t - (dongu.son || t)) / 1000, 0.1); dongu.son = t;
    if (O.yarista && O.kaynak) {
      const k = O.kaynak(); if (!k.olu) O._d += k.v * dt;
      for (const p of O.oyuncular.values()) {
        if (p.id === O.id) continue;
        const a = Math.min(dt * 10, 1);
        p.gx += (p.x - p.gx) * a;
        if (p.canli && p.v) p.d += p.v * dt;         // iki paket arasında hızla ilerlet
        p.gd += (p.d - p.gd) * a;
      }
    }
    requestAnimationFrame(dongu);
  })(performance.now());
})();
