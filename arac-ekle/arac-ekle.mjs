// Kullanim:  node arac-ekle/arac-ekle.mjs "C:/indirilenler/araba.glb" [--ad "Audi R8"] [--donus 180] [--oran 0.25] [--trafik]
// Yapar: zemini/kamerayi/isigi siler, kucultur (simplify+doku+draco), modeller/ klasorune koyar, araclar.json'a ekler.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplify, prune, draco, textureCompress, unpartition, getBounds, dedup } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import draco3d from 'draco3dgltf';
import sharp from 'sharp';
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';

process.on('unhandledRejection', (e) => { console.log('HATA: ' + (e && e.message || e)); process.exit(1); });
const kok = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const a = process.argv.slice(2);
const girdi = a.find((x) => !x.startsWith('--') && !(a[a.indexOf(x) - 1] || '').startsWith('--') || a.indexOf(x) === 0);
const opt = (n, v) => { const i = a.indexOf('--' + n); return i < 0 ? v : (a[i + 1] && !a[i + 1].startsWith('--') ? a[i + 1] : true); };
if (!girdi || !fs.existsSync(girdi)) { console.log('Dosya bulunamadi. Ornek:\n  node arac-ekle/arac-ekle.mjs "C:/Users/ben/Downloads/araba.glb"'); process.exit(1); }
let kaynak = girdi;
if (/\.fbx$/i.test(girdi)) {
  const { execFileSync } = await import('child_process');
  const out = path.join(kok, 'modeller', '_gecici'); 
  try { execFileSync('npx', ['--yes', 'fbx2gltf', '-i', girdi, '-o', out, '--binary'], { stdio: 'inherit', shell: true }); kaynak = out + '.glb'; }
  catch (e) { console.log('FBX cevrilemedi. FBX yerine .glb indirmeyi dene (Sketchfab > Download > glTF/GLB).'); process.exit(1); }
}
const ad = opt('ad', path.basename(girdi).replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
let id = String(ad).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'araba';
const oran = Number(opt('oran', 0.25));

await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'draco3d.encoder': await draco3d.createEncoderModule(), 'draco3d.decoder': await draco3d.createDecoderModule() });
const doc = await io.read(kaynak);
const root = doc.getRoot();
const mb = (p) => (fs.statSync(p).size / 1048576).toFixed(1);
console.log('Okundu:', mb(kaynak), 'MB');

// 1) kamera/isik sil
for (const n of root.listNodes()) { if (n.getCamera()) n.setCamera(null); if (n.getExtension('KHR_lights_punctual')) n.setExtension('KHR_lights_punctual', null); }
// 2) zemin/arka plan levhasi sil: cok yassi ve cok genis, ya da adi zemin gibi
const tumKutu = getBounds(doc.getRoot().listScenes()[0]);
const gen = (b) => [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]];
let silinen = [];
for (const n of root.listNodes()) {
  if (!n.getMesh()) continue;
  const b = getBounds(n), s = gen(b), yatay = Math.max(s[0], s[2]);
  const adi = (n.getName() || '').toLowerCase();
  if (/^(plane|floor|ground|zemin|shadow|backdrop|background|studio)/.test(adi) || (s[1] < yatay * 0.02 && yatay > 0)) {
    // arabanin kendisinden de cok buyukse sil
    const digerleri = root.listNodes().filter((x) => x !== n && x.getMesh());
    let mx = 0; for (const d of digerleri) { const t = gen(getBounds(d)); mx = Math.max(mx, t[0], t[2]); }
    if (yatay > mx * 1.2 || /^(floor|ground|zemin|backdrop|background|studio)/.test(adi)) { silinen.push(n.getName()); n.dispose(); }
  }
}
if (silinen.length) console.log('Zemin/levha silindi:', silinen.join(', '));

// 3) olcum ve uyarilar
const kb = getBounds(doc.getRoot().listScenes()[0]);
const s = gen(kb);
const uzunEksen = s[0] > s[2] ? 'X' : 'Z';
const merkez = [(kb.min[0] + kb.max[0]) / 2, (kb.min[2] + kb.max[2]) / 2];
const genislikEksen = uzunEksen === 'X' ? 2 : 0;
const yan = kb.min[genislikEksen] - merkez[uzunEksen === 'X' ? 1 : 0];
const tamYarim = (uzunEksen === 'X' ? (kb.min[2] > -0.05 * s[2] || kb.max[2] < 0.05 * s[2]) : (kb.min[0] > -0.05 * s[0] || kb.max[0] < 0.05 * s[0]));
console.log(`Boyut: ${s.map((v) => v.toFixed(2)).join(' x ')}  (uzun eksen: ${uzunEksen})`);
if (tamYarim) console.log('UYARI: model merkezin sadece bir tarafinda duruyor; yari cizilmis olabilir (ayna uygulanmamis). Oyunda yarim gorunurse modeli Blender\'da Mirror uygulayip tekrar indir.');

// 4) kucult
await doc.transform(
  prune(), dedup(), weld(),
  simplify({ simplifier: MeshoptSimplifier, ratio: oran, error: 0.01, lockBorder: true }),
  textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024] }),
  prune(), unpartition(), draco());
fs.mkdirSync(path.join(kok, 'modeller'), { recursive: true });
let dosya = path.join(kok, 'modeller', id + '.glb');
await io.write(dosya, doc);
if (kaynak !== girdi) fs.rmSync(kaynak, { force: true });
console.log(`Kucultuldu: ${mb(girdi)} MB -> ${mb(dosya)} MB  (${dosya})`);

// 5) araclar.json
const jf = path.join(kok, 'araclar.json');
let liste;
if (fs.existsSync(jf)) {
  const ham = fs.readFileSync(jf, 'utf8');
  try { liste = JSON.parse(ham); }
  catch (e) {
    // sık yapılan hata: yeni araba satırı listenin dışına yazılmış. Onarmayı dene.
    fs.writeFileSync(jf + '.bozuk-yedek', ham);
    const onarim = ham.replace(/\}\s*\]\s*,\s*(\{[^\[\]]*\})\s*$/, '},\n$1\n]');
    try { liste = JSON.parse(onarim); console.log('araclar.json bozuktu, otomatik onarildi (yedek: araclar.json.bozuk-yedek).'); }
    catch (e2) { console.log('HATA: araclar.json bozuk ve onarilamadi: ' + e.message + '\nDosyayi VS Code\'da ac, kirmizi cizgili yeri duzelt. Model dosyasi yine de modeller/ icine yazildi.'); process.exit(1); }
  }
} else liste = [{ id: 'scirocco', ad: 'VW Scirocco', trafik: true }];
liste.forEach((x) => { x.id = String(x.id).trim(); });
const eski = liste.find((x) => x.id !== id && (String(x.ad).toLowerCase() === String(ad).toLowerCase() || path.basename(x.dosya || '') === path.basename(girdi)));
if (eski) { fs.renameSync(dosya, path.join(kok, 'modeller', eski.id + '.glb')); id = eski.id; dosya = path.join(kok, 'modeller', id + '.glb'); }
const donusVar = opt('donus', null);
const donus = donusVar !== null && donusVar !== true ? Number(donusVar) : (uzunEksen === 'X' ? -90 : 180);
const kayit = { id, ad, dosya: 'modeller/' + id + '.glb', donus, trafik: !!opt('trafik', false) };
const i = liste.findIndex((x) => x.id === id);
if (i >= 0) { kayit.kokpit = liste[i].kokpit; kayit.direksiyon = liste[i].direksiyon; if (donusVar === null) kayit.donus = liste[i].donus ?? donus; if (opt('trafik', null) === null) kayit.trafik = liste[i].trafik; liste[i] = kayit; } else liste.push(kayit);
if (!kayit.kokpit) delete kayit.kokpit; if (!kayit.direksiyon) delete kayit.direksiyon;
fs.writeFileSync(jf, JSON.stringify(liste, null, 2));
console.log(`\nEklendi: "${ad}" (id: ${id}, donus: ${kayit.donus}).`);
console.log('Siradaki: oyunu ac, ARAC SEC ekraninda arabayi bul.');
console.log(' - Araba ters/yan bakiyorsa araclar.json icinde "donus" degerini 0, 90, 180 veya -90 yap.');
console.log(' - Trafikte de cikmasini istersen "trafik": true yap.');
console.log(' - Ic gorunus (kokpit) icin: "kokpit": {"x":-0.35,"y":0.95,"z":0.1} ekle (OKU.txt\'te anlatiliyor).');
