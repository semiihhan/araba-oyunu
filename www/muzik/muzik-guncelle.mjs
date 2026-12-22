// muzik/ klasorundeki sarkilari tarayip liste.json yazar
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const d = path.dirname(fileURLToPath(import.meta.url));
const l = fs.readdirSync(d).filter((f) => /\.(mp3|ogg|wav|m4a|aac|flac|opus)$/i.test(f)).sort((a, b) => a.localeCompare(b, 'tr'));
fs.writeFileSync(path.join(d, 'liste.json'), JSON.stringify(l, null, 2));
console.log(l.length + ' sarki bulundu:\n' + l.map((x) => ' - ' + x).join('\n'));
