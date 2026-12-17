// Impacchetta i dati della scena per il deploy: data-src/ (originali da Blender) → public/data/*.gz
// - anim.bin: formato compatto ERA1 (app/webgl/animPack.js) + gzip; verificato byte per byte contro l'originale
// - tile_*.bin, anim.json, lights.json: solo gzip
// Uso: pnpm pack-data (da rilanciare quando cambiano i .bin esportati da Blender)
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { packAnim, unpackAnim } from '../app/webgl/animPack.js';

const SRC = new URL('../data-src/', import.meta.url), OUT = new URL('../public/data/', import.meta.url);
const kb = n => (n / 1024).toFixed(0) + ' KB';

const offs = JSON.parse(readFileSync(new URL('anim.json', SRC))).offs;
const anim = readFileSync(new URL('anim.bin', SRC));
const packed = gzipSync(packAnim(anim, offs), { level: 9 });
const u = gunzipSync(packed), back = new Uint8Array(unpackAnim(u.buffer.slice(u.byteOffset, u.byteOffset + u.length), offs));
if (back.length !== anim.length || !back.every((b, i) => b === anim[i])) throw new Error('anim: lo spacchettamento non restituisce i byte originali');
writeFileSync(new URL('anim.bin.gz', OUT), packed);
console.log(`anim.bin  ${kb(anim.length)} → ${kb(packed.length)} (verificato identico)`);

for (const f of ['tile_glass.bin', 'tile_matte_l0.bin', 'anim.json', 'lights.json']) {
    const b = readFileSync(new URL(f, SRC)), z = gzipSync(b, { level: 9 });
    writeFileSync(new URL(f + '.gz', OUT), z);
    console.log(`${f}  ${kb(b.length)} → ${kb(z.length)}`);
}
