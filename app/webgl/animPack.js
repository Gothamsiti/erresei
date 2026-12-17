// Formato compatto di anim.bin (fotogrammi delle tessere esportati da Blender), senza perdite:
// lo spacchettamento restituisce gli stessi identici byte dell'anim.bin originale, letto poi da readFrame in erreseiScene.
//
// Originale: un record di 24 byte per tessera per fotogramma, in ordine di fotogramma:
//   id u16 · flag u8 · alpha u8 · posizione 3×u16 · rotazione 4×i16 · scala 3×f16
// Pacchetto ("ERA1" + u32 numero di record, poi una colonna per campo, i 16 bit divisi in piano basso e piano alto):
//   id: differenza dal record precedente dello stesso fotogramma
//   flag, alpha: differenza dal fotogramma precedente della stessa tessera
//   posizione, rotazione, scala: differenza della differenza (variazione di velocità) della stessa tessera
// I movimenti sono fluidi, quindi i valori sono quasi tutti vicini a zero e gzip li comprime molto (4,5 MB → ~0,5 MB).
// Tutta l'aritmetica è a 16 bit modulo 65536: pacchetto e spacchettamento la fanno nello stesso ordine.

const MAGIC = 0x31415245;   // "ERA1" little-endian
const REC = 24;
const N16 = 10;   // campi a 16 bit dopo id, flag e alpha: posizione 3, rotazione 4, scala 3

const zz = d => { d &= 0xffff; if (d > 32767) d -= 65536; return ((d << 1) ^ (d >> 15)) & 0xffff; };
const unzz = z => (z >>> 1) ^ -(z & 1);
const s16 = d => { d &= 0xffff; return d > 32767 ? d - 65536 : d; };

// offs: offsets in byte dei fotogrammi (anim.json), per sapere dove ricomincia il confronto degli id
export function packAnim(src, offs) {
  const dv = new DataView(src.buffer, src.byteOffset, src.byteLength), N = src.byteLength / REC;
  const out = new Uint8Array(8 + N * (2 + 1 + 1 + N16 * 2)), od = new DataView(out.buffer);
  od.setUint32(0, MAGIC, true); od.setUint32(4, N, true);
  const P = 8, idL = P, idH = idL + N, fl = idH + N, al = fl + N, f16 = al + N;
  const last = new Map();
  let r = 0;
  for (let k = 0; k + 1 < offs.length; k++) {
    let pid = 0;
    for (let o = offs[k]; o < offs[k + 1]; o += REC, r++) {
      const id = dv.getUint16(o, true), z = zz(id - pid); pid = id;
      out[idL + r] = z & 255; out[idH + r] = z >> 8;
      const v = [dv.getUint8(o + 2), dv.getUint8(o + 3)]; for (let c = 0; c < N16; c++) v.push(dv.getUint16(o + 4 + c * 2, true));
      const L = last.get(id), vel = new Array(N16).fill(0);
      out[fl + r] = L ? (v[0] - L.v[0]) & 255 : v[0];
      out[al + r] = L ? (v[1] - L.v[1]) & 255 : v[1];
      for (let c = 0; c < N16; c++) {
        let w;
        if (L) { const d = s16(v[2 + c] - L.v[2 + c]); vel[c] = d; w = zz(d - L.vel[c]); } else w = v[2 + c];
        out[f16 + c * 2 * N + r] = w & 255; out[f16 + (c * 2 + 1) * N + r] = w >> 8;
      }
      last.set(id, { v, vel });
    }
  }
  return out;
}

export function isPacked(buf) { return buf.byteLength >= 8 && new DataView(buf).getUint32(0, true) === MAGIC; }

export function unpackAnim(buf, offs) {
  const src = new Uint8Array(buf), N = new DataView(buf).getUint32(4, true);
  const out = new Uint8Array(N * REC), od = new DataView(out.buffer);
  const P = 8, idL = P, idH = idL + N, fl = idH + N, al = fl + N, f16 = al + N;
  // ultimo stato per id: flag, alpha, 10 valori a 16 bit, 10 velocità
  const seen = new Uint8Array(65536), lv = new Map();
  let r = 0;
  for (let k = 0; k + 1 < offs.length; k++) {
    let pid = 0;
    for (let o = offs[k]; o < offs[k + 1]; o += REC, r++) {
      const id = (pid + unzz(src[idL + r] | src[idH + r] << 8)) & 0xffff; pid = id;
      let S = lv.get(id); const had = seen[id] === 1;
      if (!S) { S = new Int32Array(2 + N16 * 2); lv.set(id, S); }
      S[0] = had ? (S[0] + src[fl + r]) & 255 : src[fl + r];
      S[1] = had ? (S[1] + src[al + r]) & 255 : src[al + r];
      for (let c = 0; c < N16; c++) {
        const w = src[f16 + c * 2 * N + r] | src[f16 + (c * 2 + 1) * N + r] << 8;
        if (had) { const d = s16(S[2 + N16 + c] + unzz(w)); S[2 + N16 + c] = d; S[2 + c] = (S[2 + c] + d) & 0xffff; }
        else { S[2 + c] = w; S[2 + N16 + c] = 0; }
      }
      seen[id] = 1;
      od.setUint16(o, id, true); out[o + 2] = S[0]; out[o + 3] = S[1];
      for (let c = 0; c < N16; c++) od.setUint16(o + 4 + c * 2, S[2 + c], true);
    }
  }
  return out.buffer;
}

// .gz scaricati così come sono (senza Content-Encoding): li apre il browser con DecompressionStream.
// Se un server li avesse già decompressi in transito, i byte non iniziano con la firma gzip e li uso come sono.
export async function gunzipMaybe(buf) {
  const u = new Uint8Array(buf);
  if (u.length < 2 || u[0] !== 0x1f || u[1] !== 0x8b) return buf;
  return new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
