// Oda sistemli çok oyunculu sunucu (Node.js + ws)
// Çalıştır: npm install && npm start   (varsayılan port 8080, Render/Railway PORT'u kendisi verir)
const http = require('http');
const { WebSocketServer } = require('ws');

const MAX_OYUNCU = 3;
const rooms = new Map(); // kod -> { kod, host, oyuncular: Map(id -> oyuncu), durum, seed }
let sayac = 1;

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
  res.end('Araba oyunu sunucusu çalışıyor. Oda sayısı: ' + rooms.size);
});
const wss = new WebSocketServer({ server });

const HARFLER = 'ABCDEFGHJKLMNPRSTUVYZ'; // karışan harfler (I, O, Q, W, X) yok
function odaKodu() {
  for (;;) {
    let k = '';
    for (let i = 0; i < 4; i++) k += HARFLER[Math.floor(Math.random() * HARFLER.length)];
    if (!rooms.has(k)) return k;
  }
}
const temizArac = s => (/^[a-z0-9_-]{1,24}$/i.test(String(s)) ? String(s) : 'scirocco');
const temizRenk = s => (/^#[0-9a-f]{6}$/i.test(String(s)) ? String(s) : '');
const gonder = (ws, obj) => { if (ws.readyState === 1) ws.send(JSON.stringify(obj)); };
const odayaYay = (oda, obj, haric) => {
  const s = JSON.stringify(obj);
  for (const o of oda.oyuncular.values()) if (o.ws !== haric && o.ws.readyState === 1) o.ws.send(s);
};
const liste = oda => [...oda.oyuncular.values()].map(o => ({ id: o.id, ad: o.ad, host: o.id === oda.host, arac: o.arac, renk: o.renk }));

function odaDurumuYay(oda) {
  odayaYay(oda, { t: 'oda', kod: oda.kod, durum: oda.durum, oyuncular: liste(oda) });
}

function sonucKontrol(oda) {
  if (oda.durum !== 'oyun') return;
  const hepsiOldu = [...oda.oyuncular.values()].every(o => !o.canli);
  if (!hepsiOldu) return;
  oda.durum = 'bekle';
  const sira = [...oda.oyuncular.values()]
    .sort((a, b) => b.skor - a.skor)
    .map(o => ({ id: o.id, ad: o.ad, skor: Math.floor(o.skor) }));
  odayaYay(oda, { t: 'bitti', sira });
  odaDurumuYay(oda);
}

function odadanCik(ws) {
  const oda = rooms.get(ws.kod);
  if (!oda) return;
  oda.oyuncular.delete(ws.id);
  if (oda.oyuncular.size === 0) { rooms.delete(oda.kod); ws.kod = null; return; }
  if (oda.host === ws.id) oda.host = oda.oyuncular.keys().next().value; // host düştüyse sıradaki devralır
  odayaYay(oda, { t: 'ayrildi', id: ws.id });
  odaDurumuYay(oda);
  sonucKontrol(oda);
  ws.kod = null;
}

wss.on('connection', ws => {
  ws.id = String(sayac++);
  ws.kod = null;
  ws.isAlive = true;
  ws.on('pong', () => (ws.isAlive = true));
  gonder(ws, { t: 'merhaba', id: ws.id });

  ws.on('message', raw => {
    if (raw.length > 2048) return;
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    const oda = rooms.get(ws.kod);

    switch (m.t) {
      case 'olustur': {
        if (oda) return;
        const kod = odaKodu();
        const yeni = { kod, host: ws.id, oyuncular: new Map(), durum: 'bekle', seed: 0 };
        rooms.set(kod, yeni);
        ws.kod = kod;
        yeni.oyuncular.set(ws.id, { id: ws.id, ws, ad: String(m.ad || 'Oyuncu').slice(0, 14), skor: 0, canli: false, arac: temizArac(m.arac), renk: temizRenk(m.renk) });
        odaDurumuYay(yeni);
        break;
      }
      case 'katil': {
        if (oda) return;
        const kod = String(m.kod || '').toUpperCase().trim();
        const hedef = rooms.get(kod);
        if (!hedef) return gonder(ws, { t: 'hata', mesaj: 'Oda bulunamadı: ' + kod });
        if (hedef.durum === 'oyun') return gonder(ws, { t: 'hata', mesaj: 'Bu odada yarış başladı, bitmesini bekle.' });
        if (hedef.oyuncular.size >= MAX_OYUNCU) return gonder(ws, { t: 'hata', mesaj: 'Oda dolu (en fazla ' + MAX_OYUNCU + ' kişi).' });
        ws.kod = kod;
        hedef.oyuncular.set(ws.id, { id: ws.id, ws, ad: String(m.ad || 'Oyuncu').slice(0, 14), skor: 0, canli: false, arac: temizArac(m.arac), renk: temizRenk(m.renk) });
        odaDurumuYay(hedef);
        break;
      }
      case 'baslat': {
        if (!oda || oda.host !== ws.id || oda.durum === 'oyun') return;
        if (oda.oyuncular.size < 2) return gonder(ws, { t: 'hata', mesaj: 'Başlamak için en az 2 kişi gerekli.' });
        oda.durum = 'oyun';
        oda.seed = (Math.random() * 2 ** 31) >>> 0;
        for (const o of oda.oyuncular.values()) { o.skor = 0; o.canli = true; }
        // herkes aynı anda başlasın diye 3 sn geri sayım; başlangıç zamanı sunucudan gelir
        odayaYay(oda, { t: 'basla', seed: oda.seed, gecikme: 3000, oyuncular: liste(oda) });
        odaDurumuYay(oda);
        break;
      }
      case 'durum': { // ~10 Hz: { x, d, s, v }
        if (!oda || oda.durum !== 'oyun') return;
        const o = oda.oyuncular.get(ws.id);
        if (!o || !o.canli) return;
        o.skor = Number(m.s) || 0;
        odayaYay(oda, { t: 'durum', id: ws.id, x: m.x, d: m.d, s: m.s, v: m.v }, ws);
        break;
      }
      case 'oldu': {
        if (!oda || oda.durum !== 'oyun') return;
        const o = oda.oyuncular.get(ws.id);
        if (!o || !o.canli) return;
        o.canli = false;
        o.skor = Number(m.s) || o.skor;
        odayaYay(oda, { t: 'oldu', id: ws.id, s: Math.floor(o.skor) }, ws);
        sonucKontrol(oda);
        break;
      }
      case 'arac': { // lobide araba/renk değişti
        if (!oda || oda.durum === 'oyun') return;
        const o = oda.oyuncular.get(ws.id);
        if (!o) return;
        o.arac = temizArac(m.arac); o.renk = temizRenk(m.renk);
        odaDurumuYay(oda);
        break;
      }
      case 'cik': odadanCik(ws); break;
    }
  });

  ws.on('close', () => odadanCik(ws));
});

// ölü bağlantıları temizle (mobil bağlantılar sessizce kopabilir)
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, 15000);

const PORT = process.env.PORT || 8080;
server.listen(PORT, () => console.log('Sunucu hazır: port ' + PORT));
