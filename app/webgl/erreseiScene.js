// Scena esagoni in tempo reale. Dati esportati da esagoni_animazione.blend (render v6).
// Coordinate: i dati sono in spazio Blender (Z su); C li porta in spazio three (Y su).
import { gunzipMaybe, isPacked, unpackAnim } from './animPack.js';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { N8AOPass } from 'n8ao';

const C = new THREE.Matrix4().set(1,0,0,0, 0,0,1,0, 0,-1,0,0, 0,0,0,1);
const C3 = new THREE.Matrix3().setFromMatrix4(C);
const BG = 0.8963; // lineare = #f3f3f3

function m12(a, o = 0) { // 3x4 righe -> Matrix4 (Blender)
  return new THREE.Matrix4().set(a[o],a[o+1],a[o+2],a[o+3], a[o+4],a[o+5],a[o+6],a[o+7], a[o+8],a[o+9],a[o+10],a[o+11], 0,0,0,1);
}

async function bin(url, onp) {
  const r = await fetch(url); const total = +r.headers.get('content-length') || 0;
  if (!r.body || !onp) { const ab = await r.arrayBuffer(); return url.endsWith('.txt') ? b64(new Uint8Array(ab)) : gunzipMaybe(ab); }
  const rd = r.body.getReader(); const parts = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onp(got, total); }
  const out = new Uint8Array(got); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return url.endsWith('.txt') ? b64(out) : gunzipMaybe(out.buffer);
}
// i .b64.txt servivano solo per l'hosting degli artifact; qui i dati sono .bin.gz in public/data (scripts/pack-data.mjs, anim nel formato di animPack.js)
function b64(bytes) {
  const s = new TextDecoder().decode(bytes).trim();
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(s).buffer;
  const t = atob(s), u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u.buffer;
}

function geomFrom(buf) {
  const n = new Uint32Array(buf, 0, 1)[0];
  const pos = new Float32Array(buf, 4, n * 3), nor = new Float32Array(buf, 4 + n * 12, n * 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.computeBoundingSphere();
  return g;
}

// ---------- ambiente: luci di Blender come pannelli emissivi, cattura in cubo ----------
function emitterScene(lights, filter, opts) {
  const sc = new THREE.Scene();
  if (opts.world) {
    // Mondo per raggi non di camera: Z generata 0.3 -> 0.05 scuro, 0.6 -> 0.45 grigio
    const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false,
      uniforms: { k: { value: opts.worldK ?? 1 } },
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'uniform float k; varying vec3 d; void main(){ float z = normalize(d).y; float t = clamp((z-.3)/.3,0.,1.); vec3 c = mix(vec3(.05,.05,.055), vec3(.45), t); gl_FragColor = vec4(c*k,1.); }' });
    sc.add(new THREE.Mesh(new THREE.SphereGeometry(400, 64, 32), m));
  }
  const K = opts.k;
  for (const L of lights) {
    if (!filter(L)) continue;
    const e = opts.energy ? opts.energy(L) : L.energy;
    if (e <= 0) continue;
    let geo, area;
    if (L.type === 'SPOT' || L.type === 'POINT') { const r = opts.pointR || .45; geo = new THREE.SphereGeometry(r, 16, 8); area = 4 * Math.PI * r * r; }
    else if (L.shape === 'DISK' || L.shape === 'ELLIPSE') { const r = L.sx / 2; geo = new THREE.CircleGeometry(r, 32); area = Math.PI * r * r; }
    else { const sx = L.sx, sy = (L.shape === 'SQUARE') ? L.sx : L.sy; geo = new THREE.PlaneGeometry(sx, sy); area = sx * sy; }
    const rad = K * e / (Math.PI * area);
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(L.color[0] * rad, L.color[1] * rad, L.color[2] * rad), side: THREE.FrontSide });
    mat.toneMapped = false;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.matrixAutoUpdate = false;
    // le luci area di Blender emettono verso -Z locale; il piano three guarda +Z
    const M = m12(L.m);
    mesh.matrix.copy(C).multiply(M).multiply(new THREE.Matrix4().makeRotationY(Math.PI));
    sc.add(mesh);
  }
  return sc;
}

// ---------- materiale matte ----------
// U: uniformi del verde di sostenibilità (le tessere virano al verde allontanandosi dal rosso)
function matteMaterial(envMap, P, U) {
  const m = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(BG, BG, BG), roughness: .7, metalness: 0,
    specularIntensity: .7, sheen: P.sheen,
    envMap, envMapIntensity: P.matteEnv, alphaToCoverage: true });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', 'attribute float aAlpha; varying float vAlpha; varying float vGreen;\nuniform vec3 uMainP; uniform float uGR, uGR0, uGR1, uGreenW, uGlassW;\nfloat glassOf(float g, float d){ float a = d * .6; return smoothstep(a, a + .4, g); }\n#include <common>')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vAlpha = aAlpha * (1. - glassOf(uGlassW, distance(instanceMatrix[3].xyz, uMainP) / uGR));\n vGreen = uGreenW * smoothstep(uGR0, uGR1, distance(instanceMatrix[3].xyz, uMainP) / uGR);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', 'varying float vAlpha; varying float vGreen; uniform vec3 uGreen; uniform float uDither;\n#include <common>')
      .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb = mix(diffuseColor.rgb, uGreen, vGreen);')
      .replace('#include <alphatest_fragment>', 'diffuseColor.a *= vAlpha; if (diffuseColor.a < .004) discard;\n if (uDither > .5 && vAlpha < fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))))) discard;\n#include <alphatest_fragment>');
  };
  return m;
}

// ---------- vetro chiaro (sostenibilità): le tessere opache diventano vetro trasparente sullo sfondo ----------
// due passate come il vetro rosso (moltiplica lo sfondo, poi somma i riflessi): sono commutative, quindi niente ordinamento
const clearVS = `
attribute float aAlpha; uniform vec3 uMainP; uniform float uGR, uGR0, uGR1, uGlassW;
float glassOf(float g, float d){ float a = d * .6; return smoothstep(a, a + .4, g); }
varying vec3 vN; varying vec3 vW; varying float vA; varying float vG;
void main(){
  mat4 m = modelMatrix * instanceMatrix;
  vec4 w = m * vec4(position,1.);
  vW = w.xyz; vN = normalize(mat3(m) * normal); vA = aAlpha * glassOf(uGlassW, distance(instanceMatrix[3].xyz, uMainP) / uGR);
  vG = smoothstep(uGR0, uGR1, distance(instanceMatrix[3].xyz, uMainP) / uGR);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const clearFS = `
uniform samplerCube envW; uniform samplerCube envFar; uniform sampler2D tDepth; uniform vec2 dRes;
uniform float useDepth, pass, uGlassW, kFar, tint, refl; uniform vec3 uGreen, clr;
varying vec3 vN; varying vec3 vW; varying float vA; varying float vG;
void main(){
  if (useDepth > .5 && gl_FragCoord.z > texture2D(tDepth, gl_FragCoord.xy / dRes).r + 1e-7) discard;
  vec3 N = normalize(vN); vec3 V = normalize(cameraPosition - vW);
  if (!gl_FrontFacing) N = -N;
  float nv = clamp(abs(dot(N,V)),0.,1.);
  float F = .04 + .46*pow(1.-nv,5.);
  float a = vA;
  vec3 c = mix(clr, uGreen, vG);
  if (pass < .5) {
    vec3 T = mix(vec3(1.), c, tint + .45*(1.-nv)) * (1.-F);
    gl_FragColor = vec4(mix(vec3(1.), T, a), 1.);
  } else {
    vec3 R = reflect(-V, N);
    vec3 e = textureCube(envW, R).rgb + textureCube(envFar, R).rgb * kFar;
    gl_FragColor = vec4((e*F*refl + c*.03*(1.-nv)) * a, 1.);
  }
}`;

// ---------- sfondo: quad a tutto schermo dietro alle tessere ----------
// sfumature lente di bianchi e grigi chiari (macchie morbide che derivano, con il dominio leggermente deformato);
const natVS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, .99999, 1.); }';
const natFS = `
uniform float t, asp;
varying vec2 vUv;
float blob(vec2 p, vec2 c, float r){ vec2 d = p - c; return exp(-dot(d, d) / (r * r)); }
void main(){
  vec2 p = vUv; p.x *= asp;
  p += .07 * vec2(sin(p.y * 3.1 + t * .13), sin(p.x * 2.7 - t * .11));
  vec3 col = vec3(.880, .884, .892);                                                              // #e0e1e3
  col = mix(col, vec3(.780, .788, .808), blob(p, vec2(asp * (.82 + .12 * cos(t * .06 + 1.)), .28 + .16 * sin(t * .08)), .55));        // grigio freddo
  col = mix(col, vec3(.835, .824, .806), .95 * blob(p, vec2(asp * (.12 + .10 * cos(t * .05 + 3.)), .18 + .12 * sin(t * .06)), .5));    // grigio caldo
  col = mix(col, vec3(1.), .95 * blob(p, vec2(asp * (.28 + .16 * sin(t * .07)), .74 + .13 * cos(t * .05)), .6));                      // bianco
  col = mix(col, vec3(.985, .985, .98), .9 * blob(p, vec2(asp * (.58 + .2 * sin(t * .045 + 2.)), .52 + .2 * cos(t * .055 + .5)), .42)); // bianco caldo
  col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233)) + t) * 43758.5453) - .5) / 255.;   // grana contro il banding
  col = pow(col, vec3(2.2));                                                                       // sRGB -> lineare
  gl_FragColor = vec4(col, 1.);
}`;

// ---------- materiale vetro (replica del nodo Vetro_Bordeaux_Satinato) ----------
const glassVS = `
varying vec3 vObj; varying vec3 vN; varying vec3 vW;
void main(){
  vObj = position;
  vec4 w = modelMatrix * vec4(position,1.);
  vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const glassFS = `
uniform samplerCube envW; uniform samplerCube envFar; uniform samplerCube envNear;
uniform sampler2D tDepth; uniform vec2 dRes; uniform float useDepth;
uniform float bf, backOn, kW, kFar, kNear, emis, pass, isMain, refl, coat, tPow, envFlip, fMax, haze;
uniform mat3 nearRot; uniform mat3 envRot; uniform float fade;
uniform float gw;   // sostenibilità: il vetro bordeaux vira al verde
uniform float vis;  // peso della tessera nella dissolvenza bianco -> rosso
varying vec3 vObj; varying vec3 vN; varying vec3 vW;
vec3 ramp3g(float t){
  vec3 a=vec3(.10,.60,.16), b=vec3(.02,.26,.05), c=vec3(.003,.06,.01);
  return t<.6 ? mix(a,b,clamp(t/.6,0.,1.)) : mix(b,c,clamp((t-.6)/.4,0.,1.));
}
vec3 ramp3(float t){
  vec3 a=vec3(.72,.04,.11), b=vec3(.3,.006,.03), c=vec3(.06,0.,.006);
  return t<.6 ? mix(a,b,clamp(t/.6,0.,1.)) : mix(b,c,clamp((t-.6)/.4,0.,1.));
}
vec3 env(samplerCube s, vec3 d){ return textureCube(s, vec3(envFlip*d.x, d.y, d.z)).rgb; }
void main(){
  if (useDepth > .5 && gl_FragCoord.z > texture2D(tDepth, gl_FragCoord.xy / dRes).r + 1e-7) discard;   // coperto da un esagono opaco
  vec3 N = normalize(vN); vec3 V = normalize(cameraPosition - vW);
  if (!gl_FrontFacing) N = -N;
  float nv = clamp(abs(dot(N,V)),0.,1.);
  float facing = sqrt(1.-nv);                     // Layer Weight, blend .25
  vec3 fres = mix(vec3(1.), mix(vec3(.6,.18,.24), vec3(.22,.62,.30), gw), facing);
  float rr = length(vObj - vec3(-.18,.22,0.));
  vec3 rad = mix(ramp3(rr), ramp3g(rr), gw);
  vec3 base = rad * fres;
  float F = .03 + (fMax-.03)*pow(1.-nv,5.);       // IOR 1.52, specular .35
  float Fc = coat * (.04 + (fMax-.04)*pow(1.-nv,5.));
  if (pass < .5) {                                 // passata 1: trasmissione (moltiplica lo sfondo)
    vec3 T = pow(base, vec3(tPow * (backOn > .5 ? .5 : 1.))) * (1.-F) * (1.-Fc);
    gl_FragColor = vec4(mix(vec3(1.), T, (isMain > .5 ? fade : 1.) * vis), 1.);
  } else {                                         // passata 2: emissione + riflessi
    vec3 R = envRot * reflect(-V, N);   // con la camera ruotata, i riflessi restano quelli dell'inquadratura originale
    vec3 e = env(envW,R)*kW + env(envFar,R)*kFar;
    if (isMain > .5) e += env(envNear, nearRot*R)*kNear;
    e = mix(e, vec3(dot(e, vec3(.2126,.7152,.0722))) * vec3(.85,1.,.9), gw);   // in verde i riflessi rosati delle luci diventano neutri
    vec3 col = rad*emis + e*(F+Fc)*refl + vec3(haze);
    gl_FragColor = vec4(col * (isMain > .5 ? fade : 1.) * vis, 1.);
  }
}`;

export async function createScene(canvas, opts = {}) {
  const P = Object.assign({ shadowSoft: 6, k: 1, matteEnv: 1, worldK: 1, emis: .5, refl: .2, coat: .35, tPow: 2.7, aoRadius: 1.2, aoIntensity: 2.2, aoDist: .8, quality: 'Medium', halfRes: true, nShadow: 3, sheen: 0, pr: Math.min(2, devicePixelRatio || 1), backFaces: false, envFlip: 1, fMax: .4, haze: .004, kW: 1, kFarM: 1.8, kNearM: 1, envA: 1, envB: 1.4, envF0: 180, envF1: 200, aoA: 2.2, aoB: 1.6, orbit: 40, orbitEl: 0, orbitS0: 6, orbitS1: 92, orbitF0: 100, orbitF1: 170, zoomOut: .22, envRotMode: -1,
    introStagger: true, introF: 92, introDur: .3, introGamma: .5, introOff: .6, leaves: true, leafN: 180, leafF: [262, 278, 286, 290], leafR: 1.55, leafPitch: 7, leafSize: .34, leafSpeed: .45, leafFar: 2.2, sphereRefl: .35, sphereReflF: [30, 45, 145, 160], ao: false, cull: true, horizonCos: -.2, horizonF0: 40, horizonF1: 154, smaa: true, smaaThreshold: .025, smaaMaxDPR: 1.5, shadowEvery: 3, bgSpeed: 1.6, bgFps: 30, clearGlass: false, glF0: 204, glF1: 282, glEnd: 332, spinSpeed: .35, spinF0: 284.5, spinF1: 291, clearTint: .25, clearRefl: .7, clearColor: '#f4f7f6', tileGreen: false, xfade: true, xfOn: 291, xfOff: 288, xfDur: 1.4, xfSpan: .4, xfF0: 285, xfF1: 345, greenF0: 204, greenF1: 282, greenF2: 284.5, greenF3: 291, green: '#b4dc94', greenR0: .04, greenR1: .5, greenRefF: 284 }, opts);
  const base = opts.base || '/data/';
  const onp = opts.onProgress || (() => {});
  const [meta, lights] = await Promise.all([fetch(base + 'anim.json.gz').then(r => r.arrayBuffer()).then(gunzipMaybe).then(b => JSON.parse(new TextDecoder().decode(b))), fetch(base + 'lights.json.gz').then(r => r.arrayBuffer()).then(gunzipMaybe).then(b => JSON.parse(new TextDecoder().decode(b)))]);
  let got = {}; const tot = () => onp(Object.values(got).reduce((a, b) => a + b, 0));
  const [animPk, matteBuf, glassBuf] = await Promise.all([
    bin(base + 'anim' + (opts.binExt || '.bin.gz'), g => { got.a = g; tot(); }), bin(base + 'tile_matte_l0' + (opts.binExt || '.bin.gz'), g => { got.m = g; tot(); }), bin(base + 'tile_glass' + (opts.binExt || '.bin.gz'), g => { got.g = g; tot(); })]);
  const animBuf = isPacked(animPk) ? unpackAnim(animPk, meta.offs) : animPk;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false });
  renderer.setPixelRatio(P.pr);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setClearColor(new THREE.Color().setRGB(BG, BG, BG, THREE.LinearSRGBColorSpace), 1);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color().setRGB(BG, BG, BG, THREE.LinearSRGBColorSpace);
  const camera = new THREE.PerspectiveCamera(30, 16 / 9, .05, 200);
  camera.matrixAutoUpdate = false;

  // ambienti
  const pm = new THREE.PMREMGenerator(renderer);
  const isSolo = L => L.solo_vetro;
  const energyAt = (name, f) => meta.lights[name] ? meta.lights[name][Math.max(0, Math.min(386, Math.round(f) - 1))] : null;
  const matteEnvScene = emitterScene(lights, L => !isSolo(L) && L.space === 'world', { k: P.k, world: true, worldK: P.worldK });
  // per le matte: solo il mondo come luce ambiente; le luci arrivano come direzionali con ombre morbide
  const envMatte = pm.fromScene(emitterScene([], () => false, { k: P.k, world: true, worldK: P.worldK }), 0, .1, 1000).texture;
  function cube(sc, size = 256) {
    const rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const cc = new THREE.CubeCamera(.05, 1000, rt); cc.update(renderer, sc); return rt.texture;
  }
  const envW = cube(matteEnvScene, 512);
  // energie a piena intensità (frame 100), poi scalate nel tempo
  const eFull = L => energyAt(L.name, 100) ?? L.energy;
  const envFar = cube(emitterScene(lights, L => isSolo(L) && L.space === 'world', { k: P.k, energy: eFull }), 256);
  const envNear = cube(emitterScene(lights, L => L.space === 'main', { k: P.k, energy: eFull, pointR: .1 }), 256);
  const fadeOf = (names, f) => { let a = 0, b = 0; for (const n of names) { a += energyAt(n, f) || 0; b += energyAt(n, 100) || 0; } return b ? a / b : 0; };
  const farNames = lights.filter(L => isSolo(L) && L.space === 'world').map(L => L.name);
  const nearNames = lights.filter(L => L.space === 'main').map(L => L.name);

  // tessere matte
  const gM = geomFrom(matteBuf), gG = geomFrom(glassBuf);
  gM.computeBoundingBox(); const gMhalf = (gM.boundingBox.max.x - gM.boundingBox.min.x) / 2;
  // preloader 2D: i 6 spigoli della tessera rossa (vertice più lontano dall'asse, ripetuto ogni 60°) sulle due facce
  const hexC = (() => { const pa = gG.attributes.position; let r = 0, t = 0, z0 = 1e9, z1 = -1e9; for (let i = 0; i < pa.count; i++) { const x = pa.getX(i), y = pa.getY(i), d = x * x + y * y; if (d > r) { r = d; t = Math.atan2(y, x); } z0 = Math.min(z0, pa.getZ(i)); z1 = Math.max(z1, pa.getZ(i)); } r = Math.sqrt(r); return [z0, z1].map(z => Array.from({ length: 6 }, (_, k) => new THREE.Vector3(r * Math.cos(t + k * Math.PI / 3), r * Math.sin(t + k * Math.PI / 3), z))); })();
  const mainPose = new THREE.Matrix4();
  const MAXI = 1400;
  const UG = { uMainP: { value: new THREE.Vector3() }, uGR: { value: 1 }, uGR0: { value: P.greenR0 }, uGR1: { value: P.greenR1 }, uGreenW: { value: 0 }, uGlassW: { value: 0 }, uDither: { value: 0 }, uGreen: { value: new THREE.Color(P.green) } };
  const matte = new THREE.InstancedMesh(gM, matteMaterial(envMatte, P, UG), MAXI);
  const aAlpha = new THREE.InstancedBufferAttribute(new Float32Array(MAXI), 1); aAlpha.setUsage(THREE.DynamicDrawUsage);
  gM.setAttribute('aAlpha', aAlpha);
  matte.instanceMatrix.setUsage(THREE.DynamicDrawUsage); matte.frustumCulled = false; matte.count = 0;
  scene.add(matte);

  // sostenibilità: foglioline bianche (materiale delle tessere) a spirale attorno alla colonna di esagoni
  // foglia "a cuscino": sezione a lente chiusa attorno, piega centrale a V (nervatura), punta e base appuntite, senza gambo
  function leafGeom(w, q, fold, bend, curl) {
    const NS = 28, NA = 20, pos = [], idx = [];   // NS lungo la foglia, NA attorno alla sezione
    for (let r = 0; r <= NS; r++) {
      const s = r / NS, y = s - .5, sq = Math.pow(s, q);
      const W = w * Math.pow(Math.sin(Math.PI * sq), .8), T = .035 * Math.pow(W / w, .6);
      for (let c = 0; c < NA; c++) {
        const ph = c / NA * 2 * Math.PI, x = W * Math.cos(ph), sn = Math.sin(ph);
        const mid = fold * Math.sqrt(x * x + 4e-4) - curl * y * y;               // piega a V + incurvatura longitudinale
        const vein = sn > 0 ? -.016 * Math.exp(-(x * x) / 4e-4) * (W / w) : 0;  // solco della nervatura sopra
        pos.push(x + bend * y * y, y, mid + T * sn + vein);
      }
    }
    for (let r = 0; r < NS; r++) for (let c = 0; c < NA; c++) { const a = r * NA + c, b = r * NA + (c + 1) % NA, d = a + NA, e = b + NA; idx.push(a, b, d, b, e, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
  }
  const leafVar = [[.25, .8, .24, 0, .12], [.19, .85, .28, .03, .18], [.31, .75, .2, 0, .08], [.23, .8, .26, .09, .2]];   // w, q, piega, storta, curva
  const leafMat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(BG, BG, BG), roughness: .7, metalness: 0, specularIntensity: .7, sheen: P.sheen, envMap: envMatte, envMapIntensity: P.matteEnv, side: THREE.DoubleSide, transparent: true });
  leafMat.onBeforeCompile = (sh) => {   // opacità per foglia (attributo d'istanza)
    sh.vertexShader = sh.vertexShader.replace('#include <common>', 'attribute float aLA; varying float vLA;\n#include <common>').replace('#include <begin_vertex>', '#include <begin_vertex>\n vLA = aLA;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', 'varying float vLA;\n#include <common>').replace('#include <alphatest_fragment>', 'diffuseColor.a *= vLA; if (diffuseColor.a < .004) discard;\n#include <alphatest_fragment>');
  };
  const hash = i => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const leafV = new Uint8Array(P.leafN), leafJ = new Uint16Array(P.leafN), leafCnt = leafVar.map(() => 0);
  for (let i = 0; i < P.leafN; i++) { leafV[i] = Math.floor(hash(i + 37) * leafVar.length); leafJ[i] = leafCnt[leafV[i]]++; }
  const leaves = leafVar.map((v, k) => {
    const g = leafGeom(...v), A = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, leafCnt[k])), 1); A.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aLA', A);
    const m = new THREE.InstancedMesh(g, leafMat, Math.max(1, leafCnt[k])); m.userData.aLA = A;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.count = 0; m.visible = false; scene.add(m); return m;
  });
  const lfM = new THREE.Matrix4(), lfC = new THREE.Vector3(), lfA = new THREE.Vector3(), lfE1 = new THREE.Vector3(), lfE2 = new THREE.Vector3(), lfR = new THREE.Vector3(), lfT = new THREE.Vector3(), lfX = new THREE.Vector3(), lfP = new THREE.Vector3(), lfQ = new THREE.Quaternion();
  let leafPh = 0, leafT = null, leafIn = null;
  function setLeafIn(v) { if (v !== leafIn) { leafIn = v; curF = -1; dirty = true; } }
  function leavesApply(f, tt, n) {
    // entrata: dallo scroll (setLeafIn) se impostata, altrimenti dai fotogrammi; uscita sempre dai fotogrammi, prima del rosso
    const lin = leafIn ?? sstep(P.leafF[0], P.leafF[1], f);
    const lw = P.leaves ? lin * (1 - sstep(P.leafF[2], P.leafF[3], f)) : 0;
    if (leafT !== null && !xfRM.matches) leafPh += Math.max(0, Math.min(.1, tt - leafT)) * P.leafSpeed;
    leafT = tt;
    const on = lw > 0 && n > 1; for (const m of leaves) { m.visible = on; m.count = 0; } if (!on) return;
    // asse della colonna: Z locale delle tessere (come la rotazione), estensione dalle proiezioni dei centri
    lfC.set(0, 0, 0); for (let i = 0; i < n; i++) lfC.x += tmpM[i * 16 + 12], lfC.y += tmpM[i * 16 + 13], lfC.z += tmpM[i * 16 + 14]; lfC.divideScalar(n);
    lfA.set(tmpM[8], tmpM[9], tmpM[10]); const hexR = gMhalf * Math.hypot(tmpM[0], tmpM[1], tmpM[2]); lfA.normalize();
    let lo = 1e9, hi = -1e9; for (let i = 0; i < n; i++) { const v = (tmpM[i * 16 + 12] - lfC.x) * lfA.x + (tmpM[i * 16 + 13] - lfC.y) * lfA.y + (tmpM[i * 16 + 14] - lfC.z) * lfA.z; lo = Math.min(lo, v); hi = Math.max(hi, v); }
    lfE1.set(0, 1, 0).cross(lfA); if (lfE1.lengthSq() < 1e-4) lfE1.set(1, 0, 0).cross(lfA); lfE1.normalize(); lfE2.crossVectors(lfA, lfE1);
    const R = hexR * P.leafR, len = hi - lo, turns = len / (hexR * P.leafPitch), sz = hexR * P.leafSize, N = P.leafN;
    for (let i = 0; i < N; i++) {
      const strand = i % 2, u = (Math.floor(i / 2) + hash(i) * .6) / (N / 2), h = hash(i + 91);
      const a = sstep(u * .55, u * .55 + .45, lw), k = 1 - a, sc = .75 + .35 * h;   // appaiono una dopo l'altra lungo la colonna
      const far = P.leafFar * k * k * (3 - 2 * k);                                     // e arrivano da lontano, avvicinandosi all'asse
      const ang = 2 * Math.PI * turns * u + strand * Math.PI + leafPh + h * .5;
      const c = Math.cos(ang), sn = Math.sin(ang);
      lfR.copy(lfE1).multiplyScalar(c).addScaledVector(lfE2, sn);                 // radiale
      lfP.copy(lfC).addScaledVector(lfA, lo + u * len).addScaledVector(lfR, R * (1 + .12 * (h - .5) + far));
      lfT.copy(lfE1).multiplyScalar(-sn).addScaledVector(lfE2, c).multiplyScalar(2 * Math.PI * R * turns / len).add(lfA).normalize();   // tangente all'elica
      lfT.applyAxisAngle(lfR, .5 + .35 * Math.sin(tt * 1.3 + i * 1.7));           // fruscio
      lfX.crossVectors(lfT, lfR).normalize(); const Z = lfR.clone().crossVectors(lfX, lfT);
      lfM.makeBasis(lfX, lfT, Z); lfQ.setFromRotationMatrix(lfM);
      lfM.compose(lfP, lfQ, lfX.setScalar(sz * sc * 1.6));
      const m = leaves[leafV[i]]; m.setMatrixAt(leafJ[i], lfM); m.userData.aLA.array[leafJ[i]] = a;
    }
    leaves.forEach((m, k) => { m.count = leafCnt[k]; m.instanceMatrix.needsUpdate = true; m.userData.aLA.needsUpdate = true; });
    leafMat.envMapIntensity = matte.material.envMapIntensity;
  }

  // ombre: prisma esagonale leggero, visibile solo alle camere delle ombre (layer 1)
  const pr = new THREE.CylinderGeometry(.95, .95, .3, 6, 1); pr.rotateX(Math.PI / 2); pr.rotateZ(Math.PI / 2); pr.translate(0, 0, .04);
  const caster = new THREE.InstancedMesh(pr, new THREE.MeshBasicMaterial(), MAXI);
  caster.instanceMatrix = matte.instanceMatrix; caster.castShadow = true; caster.frustumCulled = false; caster.layers.set(1); caster.count = 0;
  scene.add(caster);
  matte.receiveShadow = true;
  // con VSM three disegna nella mappa d'ombra anche chi riceve ombra (e il caster sul layer 1 non passa il filtro della camera principale):
  // le ombre le fanno le tessere stesse. Nel passaggio delle ombre disegno anche quelle fuori quadro (in coda al buffer)
  let matteDrawN = 0, matteShadowN = 0;
  matte.onBeforeShadow = () => { matte.count = matteShadowN; };
  matte.onAfterShadow = () => { matte.count = matteDrawN; };
  renderer.shadowMap.enabled = P.shadows !== false; renderer.shadowMap.type = THREE.VSMShadowMap; renderer.shadowMap.autoUpdate = false;   // aggiornate in setFrame, solo quando serve
  const dirLights = [];
  for (const L of lights) {
    if (L.solo_vetro || L.space !== 'world') continue;
    const M = C.clone().multiply(m12(L.m));
    const pos = new THREE.Vector3().setFromMatrixPosition(M);
    const d2 = pos.lengthSq();
    let E;
    if (L.type === 'SPOT' || L.type === 'POINT') E = L.energy / (4 * Math.PI * d2);
    else {
      const n = new THREE.Vector3(0, 0, -1).applyMatrix3(new THREE.Matrix3().setFromMatrix4(M)).normalize();
      E = L.energy * Math.max(0, n.dot(pos.clone().normalize().negate())) / (Math.PI * d2);
    }
    const dl = new THREE.DirectionalLight(new THREE.Color(...L.color), P.k * E);
    dl.userData.dir = pos.clone().normalize();
    dl.castShadow = renderer.shadowMap.enabled;
    const big = Math.max(L.sx || 0, L.sy || 0);
    dl.shadow.mapSize.set(P.shadowSize || 1024, P.shadowSize || 1024);
    dl.shadow.radius = P.shadowSoft * (1 + big / 6); dl.shadow.blurSamples = 16; dl.shadow.bias = -.0005;
    dl.shadow.camera.layers.set(1);
    dl.userData.E = E; scene.add(dl); scene.add(dl.target); dirLights.push(dl);
  }
  dirLights.slice().sort((a, b) => b.userData.E - a.userData.E).forEach((dl, i) => { dl.castShadow = renderer.shadowMap.enabled && i < P.nShadow; });
  const bs = new THREE.Sphere(), bb = new THREE.Box3();
  function fitShadows(n) {
    bb.makeEmpty(); const v = new THREE.Vector3(), e = matte.instanceMatrix.array;
    for (let i = 0; i < n; i++) bb.expandByPoint(v.set(e[i * 16 + 12], e[i * 16 + 13], e[i * 16 + 14]));
    if (bb.isEmpty()) return; bb.getBoundingSphere(bs); const R = bs.radius + 1.5;
    for (const dl of dirLights) {
      dl.position.copy(bs.center).addScaledVector(dl.userData.dir, R * 2); dl.target.position.copy(bs.center);
      const c = dl.shadow.camera; c.left = -R; c.right = R; c.top = R; c.bottom = -R; c.near = .1; c.far = R * 4; c.updateProjectionMatrix();
      dl.updateMatrixWorld(); dl.target.updateMatrixWorld();
    }
  }

  // vetro: due passate per tessera (moltiplica, poi somma), ordinate dal fondo
  const gEnvRot = { value: new THREE.Matrix3() }, gFade = { value: 1 }, gGreen = { value: 0 }; let popS = 1;
  const gDepth = { value: null }, gRes = { value: new THREE.Vector2(1, 1) }, gUse = { value: 0 };
  const gScene = P.ao === false ? scene : new THREE.Scene();
  const gU = () => ({ tDepth: gDepth, dRes: gRes, useDepth: gUse, envW: { value: envW }, envFar: { value: envFar }, envNear: { value: envNear }, kW: { value: 1 }, kFar: { value: 1 }, kNear: { value: 1 },
    emis: { value: P.emis }, pass: { value: 0 }, isMain: { value: 0 }, refl: { value: P.refl }, coat: { value: P.coat }, tPow: { value: P.tPow }, bf: { value: 0 }, backOn: { value: P.backFaces ? 1 : 0 }, fMax: { value: P.fMax }, haze: { value: P.haze }, envFlip: { value: P.envFlip }, nearRot: { value: new THREE.Matrix3() }, envRot: gEnvRot, fade: gFade, gw: gGreen, vis: { value: 1 } });
  const pool = [];
  function glassPair(main) {
    const u = gU(); u.isMain.value = main ? 1 : 0;
    const mA = new THREE.ShaderMaterial({ uniforms: u, vertexShader: glassVS, fragmentShader: glassFS, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendEquation: THREE.AddEquation });
    const uB = Object.assign({}, u, { pass: { value: 1 } });
    const mB = new THREE.ShaderMaterial({ uniforms: uB, vertexShader: glassVS, fragmentShader: glassFS, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation });
    const uBa = Object.assign({}, u, { bf: { value: 1 } }), uBb = Object.assign({}, uB, { emis: { value: 0 } });
    const mBa = mA.clone(); mBa.uniforms = uBa; mBa.side = THREE.BackSide;
    const mBb = mB.clone(); mBb.uniforms = uBb; mBb.side = THREE.BackSide;
    const a = new THREE.Mesh(gG, mA), b = new THREE.Mesh(gG, mB), ba = new THREE.Mesh(gG, mBa), bb2 = new THREE.Mesh(gG, mBb);
    for (const x of [ba, bb2, a, b]) { x.matrixAutoUpdate = false; x.frustumCulled = false; x.visible = false; gScene.add(x); }
    return { a, b, ba, bb: bb2, u, uB, uBa, uBb, all: [ba, bb2, a, b] };
  }
  const mainPair = glassPair(true);
  for (let i = 0; i < 64; i++) pool.push(glassPair(false));
  for (const p of pool) { const g0 = { value: 0 }; for (const u of [p.u, p.uB, p.uBa, p.uBb]) u.gw = g0; }   // il verde è solo della tessera principale
  const clearU = (pass) => Object.assign({}, UG, { tDepth: gDepth, dRes: gRes, useDepth: gUse, envW: { value: envW }, envFar: { value: envFar }, kFar: gClearKFar,
    pass: { value: pass }, tint: { value: P.clearTint }, refl: { value: P.clearRefl }, clr: { value: new THREE.Color(P.clearColor) } });
  const gClearKFar = { value: 1 };
  const clearMesh = (pass) => {
    const m = new THREE.ShaderMaterial({ uniforms: clearU(pass), vertexShader: clearVS, fragmentShader: clearFS, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: pass ? THREE.OneFactor : THREE.ZeroFactor, blendDst: pass ? THREE.OneFactor : THREE.SrcColorFactor, blendEquation: THREE.AddEquation });
    const x = new THREE.InstancedMesh(gM, m, MAXI);
    x.instanceMatrix = matte.instanceMatrix; x.frustumCulled = false; x.count = 0; x.visible = false; x.renderOrder = 900 + pass;
    gScene.add(x); return x;
  };
  const clearA = clearMesh(0), clearB = clearMesh(1);

  // decodifica fotogrammi
  const NF = meta.offs.length - 1, dv = new DataView(animBuf), STR = 24;
  const lastSeen = new Int32Array(meta.nids);
  function readFrame(k, out) { // k 0-based
    const o0 = meta.offs[k], o1 = meta.offs[k + 1], b = meta.bounds[k];
    const n = (o1 - o0) / STR; out.n = n;
    for (let i = 0; i < n; i++) {
      const o = o0 + i * STR, j = i * 12;
      out.id[i] = dv.getUint16(o, true); out.fl[i] = dv.getUint8(o + 2); out.al[i] = dv.getUint8(o + 3) / 255;
      for (let c = 0; c < 3; c++) out.v[j + c] = b[c] + dv.getUint16(o + 4 + c * 2, true) / 65535 * (b[c + 3] - b[c]);
      for (let c = 0; c < 4; c++) out.v[j + 3 + c] = dv.getInt16(o + 10 + c * 2, true) / 32767;
      for (let c = 0; c < 3; c++) out.v[j + 7 + c] = fromHalf(dv.getUint16(o + 18 + c * 2, true));
    }
  }
  const mkF = () => ({ n: 0, id: new Uint16Array(MAXI), fl: new Uint8Array(MAXI), al: new Float32Array(MAXI), v: new Float32Array(MAXI * 12) });
  const FA = mkF(), FB = mkF();
  const slot = new Int32Array(meta.nids).fill(-1);
  const tp = new THREE.Vector3(), tq = new THREE.Quaternion(), tq2 = new THREE.Quaternion(), ts = new THREE.Vector3(), tm = new THREE.Matrix4();

  function camAt(f, dst) {
    const k0 = Math.max(0, Math.min(NF - 1, Math.floor(f) - 1)), k1 = Math.min(NF - 1, k0 + 1), t = Math.max(0, Math.min(1, f - 1 - k0));
    const A = C.clone().multiply(m12(meta.cam[k0])), B = C.clone().multiply(m12(meta.cam[k1]));
    const pa = new THREE.Vector3(), qa = new THREE.Quaternion(), sa = new THREE.Vector3(), pb = new THREE.Vector3(), qb = new THREE.Quaternion(), sb = new THREE.Vector3();
    A.decompose(pa, qa, sa); B.decompose(pb, qb, sb);
    dst.compose(pa.lerp(pb, t), qa.slerp(qb, t), new THREE.Vector3(1, 1, 1));
    return meta.cam[k0][12] * (1 - t) + meta.cam[k1][12] * t;
  }
  function mainAt(f, dst) {
    const k0 = Math.max(0, Math.min(NF - 1, Math.floor(f) - 1)), k1 = Math.min(NF - 1, k0 + 1), t = Math.max(0, Math.min(1, f - 1 - k0));
    const A = m12(meta.main[k0]), B = m12(meta.main[k1]);
    const pa = new THREE.Vector3(), qa = new THREE.Quaternion(), sa = new THREE.Vector3(), pb = new THREE.Vector3(), qb = new THREE.Quaternion(), sb = new THREE.Vector3();
    A.decompose(pa, qa, sa); B.decompose(pb, qb, sb);
    dst.compose(pa.lerp(pb, t), qa.slerp(qb, t), sa.lerp(sb, t));   // spazio Blender
    return qa;
  }

  // verde: la distanza di riferimento è quella della tessera opaca più lontana dal rosso nella sosta della diagonale
  {
    const mb = new THREE.Matrix4(); readFrame(Math.round(P.greenRefF) - 1, FA); mainAt(P.greenRefF, mb); const mp = new THREE.Vector3().setFromMatrixPosition(mb); let r = 0;
    for (let i = 0; i < FA.n; i++) if (FA.fl[i] === 0 && FA.al[i] > .004) r = Math.max(r, mp.distanceTo(tp.set(FA.v[i * 12], FA.v[i * 12 + 1], FA.v[i * 12 + 2])));
    UG.uGR.value = r || 1;
  }

  // dissolvenza bianco -> rosso (fotogrammi 292-331): in Blender ogni tessera opaca viene sostituita da una di vetro,
  // nella stessa posizione e rotazione (spessore x2 perché la geometria del vetro è più sottile). Qui le abbino una volta sola
  // e, superata la soglia, le scambio con una dissolvenza a tempo che parte dal centro, indipendente dallo scroll
  const g2m = new Int32Array(meta.nids).fill(-1), m2g = new Int32Array(meta.nids).fill(-1);
  {
    const q = new THREE.Vector3();
    for (let k = 0; k < NF; k++) {
      readFrame(k, FA); let any = false;
      for (let i = 0; i < FA.n; i++) if (FA.fl[i] !== 0 && g2m[FA.id[i]] < 0) { any = true; break; }
      if (!any) continue;
      for (let i = 0; i < FA.n; i++) {
        if (FA.fl[i] === 0 || g2m[FA.id[i]] >= 0) continue;
        tp.set(FA.v[i * 12], FA.v[i * 12 + 1], FA.v[i * 12 + 2]);
        for (let j = 0; j < FA.n; j++) {
          if (FA.fl[j] !== 0 || m2g[FA.id[j]] >= 0) continue;
          if (tp.distanceToSquared(q.set(FA.v[j * 12], FA.v[j * 12 + 1], FA.v[j * 12 + 2])) < 1e-6) { g2m[FA.id[i]] = FA.id[j]; m2g[FA.id[j]] = FA.id[i]; break; }
        }
      }
    }
  }
  const SG = new THREE.Matrix4().makeScale(1, 1, 2), SM = new THREE.Matrix4().makeScale(1, 1, .5);
  const xfRM = matchMedia('(prefers-reduced-motion: reduce)');
  let xf = 0, xfTarget = 0, xfT = null;
  const xm = new Map(), xg = new Map(), glW = [];

  // sfondo sfumato
  const natU = { t: { value: 0 }, asp: { value: 16 / 9 } };
  const nat = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: natU, vertexShader: natVS, fragmentShader: natFS, depthTest: false, depthWrite: false }));
  nat.frustumCulled = false; nat.renderOrder = -1; scene.add(nat);
  // il vetro chiaro non torna opaco: resta finché Blender non sostituisce le tessere con il vetro rosso (fotogrammi 292-331)
  const glassAt = f => P.clearGlass && f < P.glEnd ? sstep(P.glF0, P.glF1, f) : 0;
  // rotazione delle tessere sul proprio asse (quello della fila, Z locale). Le tessere sono scalate in modo non uniforme,
  // quindi l'esagono NON si ripete ogni 60°: la fase avanza solo a sosta piena e fuori l'angolo rientra a 0 (orientamento di Blender)
  const SIX = Math.PI / 3; let spinPh = 0, spinT = null, spinW = 0;
  const sMp = new THREE.Vector3(), sAx = new THREE.Vector3(), sR = new THREE.Matrix4(), sP = new THREE.Vector3(), sMb = new THREE.Matrix4();
  function spinApply(f, tt, sw) {
    const g = glassAt(f);
    if (spinT !== null && sw > .999) spinPh += Math.max(0, Math.min(.1, tt - spinT)) * P.spinSpeed;
    spinT = tt;
    if (g <= 0 && sw <= 0) return;
    mainAt(f, sMb); sMp.setFromMatrixPosition(sMb.premultiply(C));
    const R = UG.uGR.value, e = tm.elements;
    for (let i = 0; i < matteN; i++) {
      tm.fromArray(tmpM, i * 16);
      sP.set(e[12], e[13], e[14]);
      const d = sP.distanceTo(sMp) / R, a0 = d * .6;
      const gi = sstep(a0, a0 + .4, g);                              // stessa soglia di glassOf negli shader
      let th = (spinPh + d * 2 * SIX) % (2 * Math.PI); if (th > Math.PI) th -= 2 * Math.PI;   // in (-180°, 180°]: a sosta piena il salto di 360° non si vede
      const ang = gi * Math.PI + th * sw;                                                       // passaggio a vetro: mezzo giro (simmetrico anche per tessere allungate)
      if (!ang) continue;
      sAx.set(e[8], e[9], e[10]).normalize();
      tm.setPosition(0, 0, 0).premultiply(sR.makeRotationAxis(sAx, ang)).setPosition(sP);
      tm.toArray(tmpM, i * 16);
    }
  }
  let matteN = 0;
  function natSet(f) {
    const gv = sstep(P.greenF0, P.greenF1, f) * (1 - sstep(P.greenF2, P.greenF3, f));
    gGreen.value = gv; UG.uGreenW.value = P.tileGreen ? gv : 0;   // il verde va al vetro; le tessere opache restano bianche
    const g = glassAt(f); UG.uGlassW.value = g; clearA.visible = clearB.visible = g > 0;
  }

  let lens = 50, aspect = 16 / 9, shF = -1, shN = -1, shTick = 0;
  function updateFov() {
    const hf = 2 * Math.atan(18 / lens);              // sensore 36 mm, adattamento orizzontale su 16:9
    const v169 = 2 * Math.atan(Math.tan(hf / 2) / (16 / 9));
    const v = aspect >= 16 / 9 ? 2 * Math.atan(Math.tan(hf / 2) / aspect) : v169;  // come object-fit: cover
    camera.fov = THREE.MathUtils.radToDeg(v); camera.aspect = aspect; camera.updateProjectionMatrix();
  }

  const tmpM = new Float32Array(MAXI * 16), tmpA = new Float32Array(MAXI), dep = new Float32Array(MAXI), ord = new Uint32Array(MAXI);
  const vk = new Uint8Array(MAXI), cFr = new THREE.Frustum(), cPM = new THREE.Matrix4(), cSp = new THREE.Sphere();   // taglio delle tessere invisibili
  const camM = new THREE.Matrix4(), mainB = new THREE.Matrix4(), tmp3 = new THREE.Matrix3();
  const gl = []; // lista vetri del fotogramma
  let curF = -1, curW = 0;
  const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const bump = (a, b, c, d, x) => sstep(a, b, x) * (1 - sstep(c, d, x));
  const UP = new THREE.Vector3(0, 1, 0), iv = new THREE.Vector3(), ia = new THREE.Vector3(), ir = new THREE.Matrix4(), ic = new THREE.Vector3();
  // animazioni di sosta: t in secondi, w (0-1) quanto sono attive. Agiscono sulle matrici mondo (three) già interpolate
  function idleOf(f, w) {
    return { s: w * bump(56, 84, 104, 128, f), r: w * bump(150, 176, 194, 222, f), d: w * bump(246, 274, 296, 320, f), x: w * sstep(352, 380, f) };
  }
  function idleApply(m, I, t, ctx, isMain) {
    const e = m.elements; iv.set(e[12], e[13], e[14]);
    const pos = iv.clone(); let ang = 0; ia.set(e[0], e[1], e[2]).normalize();   // le tessere oscillano attorno al loro asse locale X (si inclinano lungo la fila)
    if (I.s > 0) {   // sfera: onda sinuosa radiale che la percorre
      const d = pos.clone().sub(ctx.c), r = d.length() || 1; d.divideScalar(r);
      const wv = Math.sin(3.1 * d.x + 1.7 * d.y - 1.35 * t) * .6 + Math.sin(2.4 * d.y - 2.2 * d.z + .9 * t) * .4;
      pos.addScaledVector(d, I.s * .032 * r * wv);
    }
    if (I.r > 0 || I.d > 0) {
      const ph = (iv.dot(ctx.ax) - ctx.s0) * ctx.k - 1.1 * t;
      if (I.r > 0) { pos.addScaledVector(UP, I.r * ctx.tr * .14 * Math.sin(ph)); ang += I.r * .05 * Math.cos(ph); }   // fila: onda verticale ±3°
      if (I.d > 0) ang += I.d * .05 * Math.sin(ph * .8);                                              // diagonale: elica ±2,5°
    }
    if (ang) { ir.makeRotationAxis(ia, ang); m.setPosition(0, 0, 0).premultiply(ir); }
    if (isMain && I.x > 0) {   // rosso pieno: deriva lentissima della tessera, i riflessi scorrono
      m.setPosition(0, 0, 0);
      ir.makeRotationAxis(UP, I.x * .03 * Math.sin(.31 * t)); m.premultiply(ir);
      ir.makeRotationX(I.x * .016 * Math.sin(.23 * t + 1.3)); m.premultiply(ir);
    }
    m.setPosition(pos);
  }
  // apertura a stagger: posizioni finali della sfera (fotogramma introF), ordinate per distanza dalla tessera rossa.
  // Ogni tessera arriva in linea retta lungo la propria normale da introOff più fuori, crescendo, con un ritardo proporzionale alla distanza
  let IM = null, ID = null, IN = 0;
  function introBuild() {
    const F = mkF(); readFrame(P.introF - 1, F);
    const mb = new THREE.Matrix4(); mainAt(P.introF, mb); const mp = new THREE.Vector3().setFromMatrixPosition(mb.premultiply(C));
    const ms = [], ds = [];
    for (let i = 0; i < F.n; i++) {
      if (F.fl[i] !== 0 || F.al[i] <= .004) continue;
      const a = F.v, o = i * 12;
      tm.compose(tp.set(a[o], a[o + 1], a[o + 2]), tq.set(a[o + 3], a[o + 4], a[o + 5], a[o + 6]).normalize(), ts.set(a[o + 7], a[o + 8], a[o + 9])).premultiply(C);
      ms.push(tm.toArray()); ds.push(tp.setFromMatrixPosition(tm).distanceTo(mp));
    }
    const ord_ = ds.map((_, i) => i).sort((x, y) => ds[x] - ds[y]), dMax = ds[ord_[ord_.length - 1]] || 1;
    IN = ord_.length; IM = new Float32Array(IN * 16); ID = new Float32Array(IN);
    ord_.forEach((k, r) => { IM.set(ms[k], r * 16); ID[r] = ds[k] / dMax; });
  }
  function introFill(f) {
    if (!IM) introBuild();
    const q = Math.max(0, Math.min(1, (f - 1) / (P.introF - 1)));
    const p = 1 - Math.sqrt(1 - q);              // l'apertura porta i fotogrammi con power2.out: qui torno al tempo, così lo stagger è regolare
    const D = P.introDur;
    let n = 0;
    for (let r = 0; r < IN && n < MAXI; r++) {
      const g0 = Math.pow(ID[0], P.introGamma), u = (p - (Math.pow(ID[r], P.introGamma) - g0) / (1 - g0) * (1 - D)) / D;   // la più vicina parte subito   // radice: l'onda si distende sulle tessere vicine, quelle inquadrate
      if (u <= 0) break;                           // ordinate per distanza: le successive non sono ancora partite
      const v = Math.min(1, u), e = 1 - Math.pow(1 - v, 3), sc = .15 + .85 * e, o = r * 16, d = n * 16;
      const zx = IM[o + 8], zy = IM[o + 9], zz = IM[o + 10], zl = Math.hypot(zx, zy, zz) || 1, off = P.introOff * (1 - e) / zl;
      for (let c = 0; c < 12; c++) tmpM[d + c] = IM[o + c] * sc;
      tmpM[d + 12] = IM[o + 12] + zx * off; tmpM[d + 13] = IM[o + 13] + zy * off; tmpM[d + 14] = IM[o + 14] + zz * off; tmpM[d + 15] = 1;
      tmpA[n] = 1; n++;
    }
    return n;
  }
  function setFrame(f, tt = 0, w = 0) {
    f = Math.max(1, Math.min(NF, f));
    const xr = P.xfade && f >= P.xfF0 && f <= P.xfF1;
    if (xr) { if (f >= P.xfOn) xfTarget = 1; else if (f <= P.xfOff) xfTarget = 0; } else xfTarget = f > P.xfF1 ? 1 : 0;
    const xdt = xfT === null ? 0 : Math.max(0, Math.min(.1, tt - xfT)); xfT = tt;
    if (xf !== xfTarget) {
      const st = xfRM.matches || !xr ? 1 : xdt / P.xfDur;
      xf = xfTarget > xf ? Math.min(xfTarget, xf + st) : Math.max(xfTarget, xf - st);
    } else if (f === curF && w === 0 && curW === 0) return;
    curF = f; curW = w;
    const k0 = Math.min(NF - 1, Math.floor(f) - 1), k1 = Math.min(NF - 1, k0 + 1), t = f - 1 - k0;
    lens = camAt(f, camM);
    readFrame(k0, FA); readFrame(k1, FB);
    for (let i = 0; i < FB.n; i++) slot[FB.id[i]] = i;
    let nm = 0; gl.length = 0; glW.length = 0;
    if (xr) { xm.clear(); xg.clear(); }
    const intro = P.introStagger && f < P.introF;   // apertura: la sfera si compone per distanza dal rosso, non con il volo di Blender
    for (let i = 0; i < (intro ? 0 : FA.n); i++) {
      const j = slot[FA.id[i]], a = FA.v, o = i * 12;
      let al = FA.al[i];
      tp.set(a[o], a[o + 1], a[o + 2]); tq.set(a[o + 3], a[o + 4], a[o + 5], a[o + 6]); ts.set(a[o + 7], a[o + 8], a[o + 9]);
      if (j >= 0 && t > 0) {
        const b = FB.v, p = j * 12;
        tp.lerp(new THREE.Vector3(b[p], b[p + 1], b[p + 2]), t);
        tq2.set(b[p + 3], b[p + 4], b[p + 5], b[p + 6]); tq.slerp(tq2, t);
        ts.lerp(new THREE.Vector3(b[p + 7], b[p + 8], b[p + 9]), t);
        al = al + (FB.al[j] - al) * t;
      }
      tq.normalize();
      tm.compose(tp, tq, ts).premultiply(C);
      if (xr) { (FA.fl[i] === 0 ? xm : xg).set(FA.id[i], tm.clone()); continue; }   // nella dissolvenza l'alpha di Blender non conta
      if (FA.fl[i] === 0) {
        if (al <= .004 || nm >= MAXI) continue;
        tm.toArray(tmpM, nm * 16); tmpA[nm] = al; nm++;
      } else { gl.push(tm.clone()); glW.push(1); }
    }
    for (let i = 0; i < FB.n; i++) slot[FB.id[i]] = -1;
    if (intro) nm = introFill(f);
    if (xr) {   // ogni coppia opaco/vetro: bianca con peso 1-c, rossa con peso c; c sale a onda dal centro verso le estremità
      mainAt(f, sMb); sMp.setFromMatrixPosition(sMb.premultiply(C));
      const R = UG.uGR.value;
      const put = (M, G) => {
        // xfSpan: frazione della diagonale su cui corre l'onda (la parte inquadrata), oltre arriva per ultima
        const d = Math.min(1, sMp.distanceTo(tp.setFromMatrixPosition(M || G)) / R / P.xfSpan), a0 = d * .65, c = sstep(a0, a0 + .35, xf);
        if (M && 1 - c > .004 && nm < MAXI) { M.toArray(tmpM, nm * 16); tmpA[nm] = 1 - c; nm++; }
        if (G && c > .001) { gl.push(G); glW.push(c); }
      };
      // se c'è il vetro, la tessera bianca segue lui (in Blender l'opaca che svanisce può spostarsi): restano sovrapposte
      for (const [mid, M] of xm) { const gid = m2g[mid], G = gid >= 0 ? xg.get(gid) : undefined; put(G ? G.clone().multiply(SM) : M, G || M.clone().multiply(SG)); }
      for (const [gid, G] of xg) { const mid = g2m[gid]; if (mid >= 0 && xm.has(mid)) continue; put(mid >= 0 ? G.clone().multiply(SM) : null, G); }
    }
    UG.uDither.value = xr && xf > 0 && xf < 1 ? 1 : 0;
    const I = idleOf(f, w), idle = I.s + I.r + I.d + I.x > 0;
    let ctx = null;
    if (idle) {
      ctx = { c: new THREE.Vector3(), ax: new THREE.Vector3(), s0: 0, k: 1, tr: 1 };
      for (let i = 0; i < nm; i++) ctx.c.x += tmpM[i * 16 + 12], ctx.c.y += tmpM[i * 16 + 13], ctx.c.z += tmpM[i * 16 + 14];
      if (nm) ctx.c.divideScalar(nm);
      if (nm) { tm.fromArray(tmpM, 0); ctx.ax.set(tm.elements[8], tm.elements[9], tm.elements[10]).normalize(); ctx.tr = ic.set(tm.elements[0], tm.elements[1], tm.elements[2]).length(); }
      let lo = 1e9, hi = -1e9;
      for (let i = 0; i < nm; i++) { const v = tmpM[i * 16 + 12] * ctx.ax.x + tmpM[i * 16 + 13] * ctx.ax.y + tmpM[i * 16 + 14] * ctx.ax.z; lo = Math.min(lo, v); hi = Math.max(hi, v); }
      ctx.s0 = lo; ctx.k = 2 * Math.PI * 1.4 / Math.max(1e-3, hi - lo);
      for (let i = 0; i < nm; i++) { tm.fromArray(tmpM, i * 16); idleApply(tm, I, tt, ctx, false); tm.toArray(tmpM, i * 16); }
      for (const g of gl) idleApply(g, I, tt, ctx, false);
    }
    matteN = nm; spinW = I.d * (1 - sstep(P.spinF0, P.spinF1, f)); spinApply(f, tt, spinW); leavesApply(f, tt, nm);   // la rotazione rientra prima che arrivi il vetro rosso

    const ph = Math.max(0, Math.min(1, (f - P.envF0) / (P.envF1 - P.envF0)));
    matte.material.envMapIntensity = P.envA + (P.envB - P.envA) * ph;
    if (ao) ao.configuration.intensity = P.aoA + (P.aoB - P.aoA) * ph;
    updateFov();
    const qMain = mainAt(f, mainB);
    const mainT = C.clone().multiply(mainB);
    // apertura: il rosso compare frontale, poi la camera arretra e gira di 40° mentre la sfera si compone; verso la fila torna su Blender
    const env = sstep(P.orbitS0, P.orbitS1, f) * (1 - sstep(P.orbitF0, P.orbitF1, f));
    const orb = THREE.MathUtils.degToRad(P.orbit) * env;
    if (env > 0) {
      ic.setFromMatrixPosition(mainT);
      const cp = new THREE.Vector3().setFromMatrixPosition(camM).sub(ic).multiplyScalar(1 + P.zoomOut * env).add(ic);
      camM.setPosition(cp);
      const Ro = new THREE.Matrix4().makeRotationY(orb).multiply(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(1, 0, 0).applyAxisAngle(UP, 0), -THREE.MathUtils.degToRad(P.orbitEl) * env));
      camM.premultiply(new THREE.Matrix4().makeTranslation(-ic.x, -ic.y, -ic.z)).premultiply(Ro).premultiply(new THREE.Matrix4().makeTranslation(ic.x, ic.y, ic.z));
      if (P.envRotMode === 0) gEnvRot.value.identity(); else { gEnvRot.value.setFromMatrix4(Ro); if (P.envRotMode === 1) gEnvRot.value.transpose(); }
    } else gEnvRot.value.identity();
    mainPose.copy(mainT);
    if (popS !== 1) mainT.multiply(new THREE.Matrix4().makeScale(popS, popS, popS));
    if (idle) idleApply(mainT, I, tt, ctx, true);
    if (spinW > 0) {   // anche la tessera principale (verde in sostenibilità) gira sul proprio asse, in fase con le vicine
      let th = spinPh % (2 * Math.PI); if (th > Math.PI) th -= 2 * Math.PI;
      const me = mainT.elements; sP.set(me[12], me[13], me[14]); sAx.set(me[8], me[9], me[10]).normalize();
      mainT.setPosition(0, 0, 0).premultiply(sR.makeRotationAxis(sAx, th * spinW)).setPosition(sP);
    }
    natSet(f); UG.uMainP.value.setFromMatrixPosition(mainT);
    if (idle && I.x > 0) {   // rosso pieno: la camera deriva lentissima attorno alla tessera, i riflessi scorrono sul vetro
      ic.setFromMatrixPosition(mainT);
      const Rd = new THREE.Matrix4().makeRotationY(I.x * .035 * Math.sin(.27 * tt)).multiply(new THREE.Matrix4().makeRotationX(I.x * .02 * Math.sin(.19 * tt + 1.1)));
      camM.premultiply(new THREE.Matrix4().makeTranslation(-ic.x, -ic.y, -ic.z)).premultiply(Rd).premultiply(new THREE.Matrix4().makeTranslation(ic.x, ic.y, ic.z));
    }
    camera.matrix.copy(camM); camera.matrixWorld.copy(camM); camera.matrixWorldInverse.copy(camM).invert();
    // tessere opache, dalla più vicina: prima quelle inquadrate (disegnate), poi quelle che servono solo a fare ombra:
    // fuori quadro e, sulla sfera (horizonF0-F1), oltre l'orizzonte (faccia girata dalla parte opposta alla camera)
    let nv = 0, nc = 0;
    {
      const e = camM.elements, cx = e[12], cy = e[13], cz = e[14], cull = P.cull !== false;
      const hor = cull && f >= P.horizonF0 && f <= P.horizonF1;
      cFr.setFromProjectionMatrix(cPM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      for (let i = 0; i < nm; i++) {
        const o = i * 16, x = tmpM[o + 12], y = tmpM[o + 13], z = tmpM[o + 14], dx = x - cx, dy = y - cy, dz = z - cz;
        dep[i] = dx * dx + dy * dy + dz * dz;
        if (hor) {   // coseno fra la faccia (Z locale) e la direzione verso la camera
          const zl = Math.hypot(tmpM[o + 8], tmpM[o + 9], tmpM[o + 10]) * Math.sqrt(dep[i]) || 1;
          if (-(tmpM[o + 8] * dx + tmpM[o + 9] * dy + tmpM[o + 10] * dz) / zl < P.horizonCos) { vk[i] = 2; ord[nc++] = i; continue; }
        }
        if (cull) {
          cSp.center.copy(gM.boundingSphere.center).applyMatrix4(tm.fromArray(tmpM, o));   // il centro della geometria non è l'origine della tessera
          cSp.radius = gM.boundingSphere.radius * Math.max(Math.hypot(tmpM[o], tmpM[o + 1], tmpM[o + 2]), Math.hypot(tmpM[o + 4], tmpM[o + 5], tmpM[o + 6]), Math.hypot(tmpM[o + 8], tmpM[o + 9], tmpM[o + 10])) * 1.1;
          vk[i] = cFr.intersectsSphere(cSp) ? 0 : 1;
        } else vk[i] = 0;
        ord[nc++] = i;
      }
      const o = ord.subarray(0, nc); o.sort((a, b) => vk[a] - vk[b] || dep[a] - dep[b]);
      const dst = matte.instanceMatrix.array;
      for (let r = 0; r < nc; r++) { const i = o[r]; if (!vk[i]) nv++; dst.set(tmpM.subarray(i * 16, i * 16 + 16), r * 16); aAlpha.array[r] = tmpA[i]; }
    }
    matte.count = matteDrawN = nv; matteShadowN = nc; caster.count = nc; clearA.count = clearB.count = nv; matte.instanceMatrix.needsUpdate = true; aAlpha.needsUpdate = true;
    // ombre (3 mappe VSM sfocate, la parte più cara): si ridisegnano quando le tessere si spostano con lo scroll o cambiano di numero;
    // con le sole onde di sosta, che le muovono appena, una volta ogni shadowEvery fotogrammi. Inquadratura e mappa si aggiornano insieme
    shTick++;
    if (f !== shF || nm !== shN || shTick % P.shadowEvery === 0) { fitShadows(nc); renderer.shadowMap.needsUpdate = true; shF = f; shN = nm; }

    // direzione mondo three -> locale tessera principale (orientamento three)
    const rb = new THREE.Matrix4().extractRotation(mainB);
    const nr = new THREE.Matrix4().copy(C).multiply(rb.clone().transpose()).multiply(C.clone().transpose());
    const kFar = fadeOf(farNames, f), kNear = fadeOf(nearNames, f);
    gClearKFar.value = kFar * P.kFarM;

    // ordina dal fondo
    const camPos = new THREE.Vector3().setFromMatrixPosition(camM);
    const items = gl.map((m, k) => ({ m, d: new THREE.Vector3().setFromMatrixPosition(m).distanceToSquared(camPos), main: false, w: glW[k] }));
    items.push({ m: mainT, d: new THREE.Vector3().setFromMatrixPosition(mainT).distanceToSquared(camPos), main: true });
    items.sort((x, y) => y.d - x.d);
    for (const p of pool) for (const x of p.all) x.visible = false;
    let pi = 0;
    items.forEach((it, r) => {
      const p = it.main ? mainPair : pool[pi++]; if (!p) return;
      p.all.forEach((x, j) => { x.matrix.copy(it.m); x.matrixWorld.copy(it.m); x.visible = P.backFaces || j >= 2; x.renderOrder = 1000 + r * 4 + j; });
      p.u.vis.value = it.main ? 1 : it.w;
      const rf = it.main ? P.refl * (1 - (1 - P.sphereRefl) * bump(P.sphereReflF[0], P.sphereReflF[1], P.sphereReflF[2], P.sphereReflF[3], f)) : P.refl;
      for (const u of [p.u, p.uB, p.uBa, p.uBb]) { u.refl.value = rf; u.kW.value = P.kW; u.kFar.value = kFar * P.kFarM; u.kNear.value = kNear * P.kNearM; u.nearRot.value.setFromMatrix4(nr); }
    });
    dirty = true;
  }

  // post: AO morbido + uscita sRGB
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
  let ao = null;
  if (P.ao === false) composer.addPass(new RenderPass(scene, camera));
  else {
    ao = new N8AOPass(scene, camera, 1, 1);
    ao.configuration.aoRadius = P.aoRadius; ao.configuration.distanceFalloff = P.aoDist; ao.configuration.intensity = P.aoIntensity;
    ao.configuration.color = new THREE.Color(0, 0, 0); ao.configuration.gammaCorrection = false;
    ao.configuration.transparencyAware = false;
    ao.configuration.halfRes = !!P.halfRes; ao.setQualityMode(P.quality);
    composer.addPass(ao);   // N8AO disegna da sé la scena opaca: niente RenderPass doppio
    // il vetro va sopra l'AO, una sola volta, rispettando la profondità degli opachi
    const gp = new RenderPass(gScene, camera); gp.clear = false; composer.addPass(gp);
    gDepth.value = ao.beautyRenderTarget.depthTexture; gUse.value = 1;
  }
  composer.addPass(new OutputPass());
  // antialias: N8AO disegna le tessere opache senza MSAA (con l'MSAA la profondità mediata sugli spigoli sporca l'AO), quindi SMAA sull'immagine finita
  if (P.smaa) {
    const smaa = new SMAAPass();
    smaa._materialEdges.defines.SMAA_THRESHOLD = String(P.smaaThreshold);   // bordi chiari su fondo chiaro: la soglia di default (0.1) li salta
    smaa.enabled = (window.devicePixelRatio || 1) < P.smaaMaxDPR;   // a densità 2 la scalettatura si vede poco e lo SMAA costa il 15-20%
    composer.addPass(smaa);
  }

  let dirty = true;
  function resize(w, h) {
    aspect = w / h; renderer.setSize(w, h, false); composer.setSize(w, h); if (ao) { ao.setSize(w * P.pr, h * P.pr); gDepth.value = ao.beautyRenderTarget.depthTexture; } gRes.value.set(w * P.pr, h * P.pr); updateFov(); natU.asp.value = aspect; dirty = true;
  }
  let aoFix = !!ao;
  const bgRM = matchMedia('(prefers-reduced-motion: reduce)'); let bgLast = 0;
  function render(force) {
    if (P.bgSpeed && !bgRM.matches) {   // lo sfondo si muove sempre: se il resto è fermo basta ridisegnare a bgFps
      const now = performance.now();
      if (dirty || force || now - bgLast >= 1000 / P.bgFps - 1) { natU.t.value = now / 1000 * P.bgSpeed; dirty = true; bgLast = now; }
    }
    if (!dirty && !force) return false; dirty = false; composer.render();
    // N8AO esce nero finché transparencyAware non cambia dopo il primo disegno: lo cambio una volta e ridisegno
    if (aoFix) { aoFix = false; ao.configuration.transparencyAware = true; composer.render(); ao.configuration.transparencyAware = false; composer.render(); }
    return true;
  }
  function tune(o) {
    Object.assign(P, o);
    shF = -1;   // ombre da rifare con i nuovi parametri
    for (const dl of dirLights) { dl.intensity = P.k * dl.userData.E; dl.shadow.radius = P.shadowSoft; }
    curF = -1;
    for (const pr_ of [mainPair, ...pool]) for (const u of [pr_.u, pr_.uB, pr_.uBa, pr_.uBb]) { u.emis.value = u === pr_.uBb ? 0 : P.emis; u.backOn.value = P.backFaces ? 1 : 0; u.refl.value = P.refl; u.tPow.value = P.tPow; u.coat.value = P.coat; u.fMax.value = P.fMax; u.haze.value = P.haze; }
    if (ao) { ao.configuration.aoRadius = P.aoRadius; ao.configuration.distanceFalloff = P.aoDist; }
    dirty = true;
  }
  function setPR(r) { P.pr = r; renderer.setPixelRatio(r); composer.setPixelRatio(r); const w = renderer.domElement.clientWidth, h = renderer.domElement.clientHeight; resize(w, h); }
  function setPop(sc, a) { popS = sc; gFade.value = a; curF = -1; dirty = true; }
  // contorno a schermo (px CSS) della tessera rossa a scala piena, per far coincidere il preloader 2D: la faccia più grande in proiezione
  function mainOutline() {
    const el = renderer.domElement, w = el.clientWidth, h = el.clientHeight;
    const fs = hexC.map(face => face.map(v => { const q = v.clone().applyMatrix4(mainPose).project(camera); return [(q.x + 1) / 2 * w, (1 - q.y) / 2 * h]; }));
    const area = pts => Math.abs(pts.reduce((a, p, i) => { const n = pts[(i + 1) % 6]; return a + p[0] * n[1] - n[0] * p[1]; }, 0));
    return area(fs[0]) > area(fs[1]) ? fs[0] : fs[1];
  }
  return { mainOutline, setLeafIn, setPop, setPR, tune, dirLights, setFrame, resize, render, renderer, scene, gScene, composer, camera, P, ao, frames: NF, matte };
}

function fromHalf(h) {
  const s = (h & 0x8000) ? -1 : 1, e = (h >> 10) & 0x1f, f = h & 0x3ff;
  if (e === 0) return s * Math.pow(2, -14) * (f / 1024);
  if (e === 31) return f ? NaN : s * Infinity;
  return s * Math.pow(2, e - 15) * (1 + f / 1024);
}
