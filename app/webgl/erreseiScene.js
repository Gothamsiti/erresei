// Scena esagoni in tempo reale. Dati esportati da esagoni_animazione.blend (render v6).
// Coordinate: i dati sono in spazio Blender (Z su); C li porta in spazio three (Y su).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { N8AOPass } from 'n8ao';

const C = new THREE.Matrix4().set(1,0,0,0, 0,0,1,0, 0,-1,0,0, 0,0,0,1);
const C3 = new THREE.Matrix3().setFromMatrix4(C);
const BG = 0.8963; // lineare = #f3f3f3

function m12(a, o = 0) { // 3x4 righe -> Matrix4 (Blender)
  return new THREE.Matrix4().set(a[o],a[o+1],a[o+2],a[o+3], a[o+4],a[o+5],a[o+6],a[o+7], a[o+8],a[o+9],a[o+10],a[o+11], 0,0,0,1);
}

async function bin(url, onp) {
  const r = await fetch(url); const total = +r.headers.get('content-length') || 0;
  if (!r.body || !onp) { const ab = await r.arrayBuffer(); return url.endsWith('.txt') ? b64(new Uint8Array(ab)) : ab; }
  const rd = r.body.getReader(); const parts = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onp(got, total); }
  const out = new Uint8Array(got); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return url.endsWith('.txt') ? b64(out) : out.buffer;
}
// i .b64.txt servivano solo per l'hosting degli artifact; qui i dati sono .bin in public/data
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
function matteMaterial(envMap, P) {
  const m = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(BG, BG, BG), roughness: .7, metalness: 0,
    specularIntensity: .7, sheen: P.sheen,
    envMap, envMapIntensity: P.matteEnv, alphaToCoverage: true });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', 'attribute float aAlpha; varying float vAlpha;\n#include <common>')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vAlpha = aAlpha;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', 'varying float vAlpha;\n#include <common>')
      .replace('#include <alphatest_fragment>', 'diffuseColor.a *= vAlpha; if (diffuseColor.a < .004) discard;\n#include <alphatest_fragment>');
  };
  return m;
}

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
varying vec3 vObj; varying vec3 vN; varying vec3 vW;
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
  vec3 fres = mix(vec3(1.), vec3(.6,.18,.24), facing);
  vec3 rad = ramp3(length(vObj - vec3(-.18,.22,0.)));
  vec3 base = rad * fres;
  float F = .03 + (fMax-.03)*pow(1.-nv,5.);       // IOR 1.52, specular .35
  float Fc = coat * (.04 + (fMax-.04)*pow(1.-nv,5.));
  if (pass < .5) {                                 // passata 1: trasmissione (moltiplica lo sfondo)
    vec3 T = pow(base, vec3(tPow * (backOn > .5 ? .5 : 1.))) * (1.-F) * (1.-Fc);
    gl_FragColor = vec4(mix(vec3(1.), T, isMain > .5 ? fade : 1.), 1.);
  } else {                                         // passata 2: emissione + riflessi
    vec3 R = envRot * reflect(-V, N);   // con la camera ruotata, i riflessi restano quelli dell'inquadratura originale
    vec3 e = env(envW,R)*kW + env(envFar,R)*kFar;
    if (isMain > .5) e += env(envNear, nearRot*R)*kNear;
    vec3 col = rad*emis + e*(F+Fc)*refl + vec3(haze);
    gl_FragColor = vec4(col * (isMain > .5 ? fade : 1.), 1.);
  }
}`;

export async function createScene(canvas, opts = {}) {
  const P = Object.assign({ shadowSoft: 6, k: 1, matteEnv: 1, worldK: 1, emis: .5, refl: .2, coat: .35, tPow: 2.7, aoRadius: 1.2, aoIntensity: 2.2, aoDist: .8, quality: 'Medium', halfRes: true, nShadow: 3, sheen: 0, pr: Math.min(2, devicePixelRatio || 1), backFaces: false, envFlip: 1, fMax: .4, haze: .004, kW: 1, kFarM: 1.8, kNearM: 1, envA: 1, envB: 1.4, envF0: 180, envF1: 200, aoA: 2.2, aoB: 1.6, orbit: 40, orbitEl: 0, orbitS0: 6, orbitS1: 92, orbitF0: 100, orbitF1: 170, zoomOut: .22, envRotMode: -1 }, opts);
  const base = opts.base || '/data/';
  const onp = opts.onProgress || (() => {});
  const [meta, lights] = await Promise.all([fetch(base + 'anim.json').then(r => r.json()), fetch(base + 'lights.json').then(r => r.json())]);
  let got = {}; const tot = () => onp(Object.values(got).reduce((a, b) => a + b, 0));
  const [animBuf, matteBuf, glassBuf] = await Promise.all([
    bin(base + 'anim' + (opts.binExt || '.bin'), g => { got.a = g; tot(); }), bin(base + 'tile_matte_l0' + (opts.binExt || '.bin'), g => { got.m = g; tot(); }), bin(base + 'tile_glass' + (opts.binExt || '.bin'), g => { got.g = g; tot(); })]);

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
  const MAXI = 1400;
  const matte = new THREE.InstancedMesh(gM, matteMaterial(envMatte, P), MAXI);
  const aAlpha = new THREE.InstancedBufferAttribute(new Float32Array(MAXI), 1); aAlpha.setUsage(THREE.DynamicDrawUsage);
  gM.setAttribute('aAlpha', aAlpha);
  matte.instanceMatrix.setUsage(THREE.DynamicDrawUsage); matte.frustumCulled = false; matte.count = 0;
  scene.add(matte);

  // ombre: prisma esagonale leggero, visibile solo alle camere delle ombre (layer 1)
  const pr = new THREE.CylinderGeometry(.95, .95, .3, 6, 1); pr.rotateX(Math.PI / 2); pr.rotateZ(Math.PI / 2); pr.translate(0, 0, .04);
  const caster = new THREE.InstancedMesh(pr, new THREE.MeshBasicMaterial(), MAXI);
  caster.instanceMatrix = matte.instanceMatrix; caster.castShadow = true; caster.frustumCulled = false; caster.layers.set(1); caster.count = 0;
  scene.add(caster);
  matte.receiveShadow = true;
  renderer.shadowMap.enabled = P.shadows !== false; renderer.shadowMap.type = THREE.VSMShadowMap; renderer.shadowMap.autoUpdate = true;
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
  const gEnvRot = { value: new THREE.Matrix3() }, gFade = { value: 1 }; let popS = 1;
  const gDepth = { value: null }, gRes = { value: new THREE.Vector2(1, 1) }, gUse = { value: 0 };
  const gScene = P.ao === false ? scene : new THREE.Scene();
  const gU = () => ({ tDepth: gDepth, dRes: gRes, useDepth: gUse, envW: { value: envW }, envFar: { value: envFar }, envNear: { value: envNear }, kW: { value: 1 }, kFar: { value: 1 }, kNear: { value: 1 },
    emis: { value: P.emis }, pass: { value: 0 }, isMain: { value: 0 }, refl: { value: P.refl }, coat: { value: P.coat }, tPow: { value: P.tPow }, bf: { value: 0 }, backOn: { value: P.backFaces ? 1 : 0 }, fMax: { value: P.fMax }, haze: { value: P.haze }, envFlip: { value: P.envFlip }, nearRot: { value: new THREE.Matrix3() }, envRot: gEnvRot, fade: gFade });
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

  let lens = 50, aspect = 16 / 9;
  function updateFov() {
    const hf = 2 * Math.atan(18 / lens);              // sensore 36 mm, adattamento orizzontale su 16:9
    const v169 = 2 * Math.atan(Math.tan(hf / 2) / (16 / 9));
    const v = aspect >= 16 / 9 ? 2 * Math.atan(Math.tan(hf / 2) / aspect) : v169;  // come object-fit: cover
    camera.fov = THREE.MathUtils.radToDeg(v); camera.aspect = aspect; camera.updateProjectionMatrix();
  }

  const tmpM = new Float32Array(MAXI * 16), tmpA = new Float32Array(MAXI), dep = new Float32Array(MAXI), ord = new Uint32Array(MAXI);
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
  function setFrame(f, tt = 0, w = 0) {
    f = Math.max(1, Math.min(NF, f)); if (f === curF && w === 0 && curW === 0) return; curF = f; curW = w;
    const k0 = Math.min(NF - 1, Math.floor(f) - 1), k1 = Math.min(NF - 1, k0 + 1), t = f - 1 - k0;
    lens = camAt(f, camM);
    readFrame(k0, FA); readFrame(k1, FB);
    for (let i = 0; i < FB.n; i++) slot[FB.id[i]] = i;
    let nm = 0; gl.length = 0;
    for (let i = 0; i < FA.n; i++) {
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
      if (FA.fl[i] === 0) {
        if (al <= .004 || nm >= MAXI) continue;
        tm.toArray(tmpM, nm * 16); tmpA[nm] = al; nm++;
      } else gl.push(tm.clone());
    }
    for (let i = 0; i < FB.n; i++) slot[FB.id[i]] = -1;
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
    {
      const e = camM.elements, cx = e[12], cy = e[13], cz = e[14];
      for (let i = 0; i < nm; i++) { const dx = tmpM[i * 16 + 12] - cx, dy = tmpM[i * 16 + 13] - cy, dz = tmpM[i * 16 + 14] - cz; dep[i] = dx * dx + dy * dy + dz * dz; ord[i] = i; }
      const o = ord.subarray(0, nm); o.sort((a, b) => dep[a] - dep[b]);
      const dst = matte.instanceMatrix.array;
      for (let r = 0; r < nm; r++) { const i = o[r]; dst.set(tmpM.subarray(i * 16, i * 16 + 16), r * 16); aAlpha.array[r] = tmpA[i]; }
    }
    matte.count = nm; caster.count = nm; fitShadows(nm); matte.instanceMatrix.needsUpdate = true; aAlpha.needsUpdate = true;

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
    if (popS !== 1) mainT.multiply(new THREE.Matrix4().makeScale(popS, popS, popS));
    if (idle) idleApply(mainT, I, tt, ctx, true);
    if (idle && I.x > 0) {   // rosso pieno: la camera deriva lentissima attorno alla tessera, i riflessi scorrono sul vetro
      ic.setFromMatrixPosition(mainT);
      const Rd = new THREE.Matrix4().makeRotationY(I.x * .035 * Math.sin(.27 * tt)).multiply(new THREE.Matrix4().makeRotationX(I.x * .02 * Math.sin(.19 * tt + 1.1)));
      camM.premultiply(new THREE.Matrix4().makeTranslation(-ic.x, -ic.y, -ic.z)).premultiply(Rd).premultiply(new THREE.Matrix4().makeTranslation(ic.x, ic.y, ic.z));
    }
    camera.matrix.copy(camM); camera.matrixWorld.copy(camM); camera.matrixWorldInverse.copy(camM).invert();

    // direzione mondo three -> locale tessera principale (orientamento three)
    const rb = new THREE.Matrix4().extractRotation(mainB);
    const nr = new THREE.Matrix4().copy(C).multiply(rb.clone().transpose()).multiply(C.clone().transpose());
    const kFar = fadeOf(farNames, f), kNear = fadeOf(nearNames, f);

    // ordina dal fondo
    const camPos = new THREE.Vector3().setFromMatrixPosition(camM);
    const items = gl.map(m => ({ m, d: new THREE.Vector3().setFromMatrixPosition(m).distanceToSquared(camPos), main: false }));
    items.push({ m: mainT, d: new THREE.Vector3().setFromMatrixPosition(mainT).distanceToSquared(camPos), main: true });
    items.sort((x, y) => y.d - x.d);
    for (const p of pool) for (const x of p.all) x.visible = false;
    let pi = 0;
    items.forEach((it, r) => {
      const p = it.main ? mainPair : pool[pi++]; if (!p) return;
      p.all.forEach((x, j) => { x.matrix.copy(it.m); x.matrixWorld.copy(it.m); x.visible = P.backFaces || j >= 2; x.renderOrder = 1000 + r * 4 + j; });
      for (const u of [p.u, p.uB, p.uBa, p.uBb]) { u.kW.value = P.kW; u.kFar.value = kFar * P.kFarM; u.kNear.value = kNear * P.kNearM; u.nearRot.value.setFromMatrix4(nr); }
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

  let dirty = true;
  function resize(w, h) {
    aspect = w / h; renderer.setSize(w, h, false); composer.setSize(w, h); if (ao) { ao.setSize(w * P.pr, h * P.pr); gDepth.value = ao.beautyRenderTarget.depthTexture; } gRes.value.set(w * P.pr, h * P.pr); updateFov(); dirty = true;
  }
  let aoFix = !!ao;
  function render(force) {
    if (!dirty && !force) return false; dirty = false; composer.render();
    // N8AO esce nero finché transparencyAware non cambia dopo il primo disegno: lo cambio una volta e ridisegno
    if (aoFix) { aoFix = false; ao.configuration.transparencyAware = true; composer.render(); ao.configuration.transparencyAware = false; composer.render(); }
    return true;
  }
  function tune(o) {
    Object.assign(P, o);
    for (const dl of dirLights) { dl.intensity = P.k * dl.userData.E; dl.shadow.radius = P.shadowSoft; }
    curF = -1;
    for (const pr_ of [mainPair, ...pool]) for (const u of [pr_.u, pr_.uB, pr_.uBa, pr_.uBb]) { u.emis.value = u === pr_.uBb ? 0 : P.emis; u.backOn.value = P.backFaces ? 1 : 0; u.refl.value = P.refl; u.tPow.value = P.tPow; u.coat.value = P.coat; u.fMax.value = P.fMax; u.haze.value = P.haze; }
    if (ao) { ao.configuration.aoRadius = P.aoRadius; ao.configuration.distanceFalloff = P.aoDist; }
    dirty = true;
  }
  function setPR(r) { P.pr = r; renderer.setPixelRatio(r); composer.setPixelRatio(r); const w = renderer.domElement.clientWidth, h = renderer.domElement.clientHeight; resize(w, h); }
  function setPop(sc, a) { popS = sc; gFade.value = a; curF = -1; dirty = true; }
  return { setPop, setPR, tune, dirLights, setFrame, resize, render, renderer, scene, gScene, composer, camera, P, ao, frames: NF, matte };
}

function fromHalf(h) {
  const s = (h & 0x8000) ? -1 : 1, e = (h >> 10) & 0x1f, f = h & 0x3ff;
  if (e === 0) return s * Math.pow(2, -14) * (f / 1024);
  if (e === 31) return f ? NaN : s * Infinity;
  return s * Math.pow(2, e - 15) * (1 + f / 1024);
}
