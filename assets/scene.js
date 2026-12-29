// One request path, drawn along the x axis:
//   internet (x < 0) -> firewall wall (x = 0) -> load balancer (22) -> workloads (46)
// Scrolling moves the camera between the KEYS below, one per [data-cam] element.
// vendor/three.min.js is three 0.188.0 bundled with only the classes used here;
// using a new THREE.* class means re-bundling it.
import * as THREE from './vendor/three.min.js';

const DEEP = 0x1a3fa3;
const WHITE = new THREE.Color(0xffffff);
const AMBER = new THREE.Color(0xffb84d);
const HOT = new THREE.Color(0xffb84d).multiplyScalar(1.5); // over-bright so it survives the shading
const TILE = new THREE.Color(0x6f97f5);

const START = -62, LB = 22, END = 46;
const COLS = 15, ROWS = 11, PITCH = 1.6;
const LANES = [-10, 0, 10];

//            camera position     looking at
const KEYS = [
  [[-25, 9, 25], [-3, 0, 0]],     // hero
  [[-44, 3, 9], [-14, 0, 0]],     // in the stream
  [[-15, 5, 17], [0, 0, 0]],      // at the wall
  [[9, 11, 21], [24, 0, 0]],      // load balancer
  [[27, 13, 23], [46, 0, 0]],     // workloads
  [[-24, 1, 8], [0, 0, 0]],       // footer: facing the wall
].map(([p, l]) => ({ p: new THREE.Vector3(...p), l: new THREE.Vector3(...l) }));

const smooth = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
const rand = (a, b) => a + Math.random() * (b - a);

export function start(canvas, motionBtn) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(DEEP);
  scene.fog = new THREE.Fog(DEEP, 28, 78);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 140);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x2a4fc0, 1.7));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(-20, 26, 18);
  scene.add(sun);

  const small = innerWidth < 860;
  const dummy = new THREE.Object3D();
  const colour = new THREE.Color();
  const instanced = (geo, mat, n) => {
    const m = new THREE.InstancedMesh(geo, mat, n);
    m.frustumCulled = false; // instances travel far from the mesh origin
    scene.add(m);
    return m;
  };

  /* ---- the wall ---- */
  const tiles = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const y = (r - (ROWS - 1) / 2) * PITCH, z = (c - (COLS - 1) / 2) * PITCH;
    tiles.push({ y, z, heat: 0, open: 0, delay: Math.hypot(y, z) * 0.07 + Math.random() * 0.25 });
  }
  const wall = instanced(new THREE.BoxGeometry(0.45, 1.42, 1.42),
    new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.05 }), tiles.length);
  const tileAt = (y, z) => {
    const r = Math.round(y / PITCH + (ROWS - 1) / 2), c = Math.round(z / PITCH + (COLS - 1) / 2);
    return tiles[r * COLS + c];
  };
  let wave = null; // ripple from a visitor's blocked request

  /* ---- traffic ---- */
  const N = small ? 170 : 340;
  const spawn = (p, x) => {
    p.x = x;
    p.y0 = rand(-7.4, 7.4);
    p.z0 = rand(-10.6, 10.6);
    p.v = rand(6, 11);
    p.lane = LANES[Math.random() * 3 | 0];
    p.bad = x < 0 && Math.random() < 0.24;
    return p;
  };
  const packets = Array.from({ length: N }, () => spawn({}, rand(START, END)));
  const flow = instanced(new THREE.BoxGeometry(1.1, 0.2, 0.2), new THREE.MeshBasicMaterial(), N);

  // Where a packet is, off-axis, at a given x.
  const offset = (p, x, out) => {
    if (x < 0) { const f = 1 - x / 60; out.set(x, p.y0 * f, p.z0 * f); }
    else if (x < LB) { const k = 1 - smooth(x / (LB - 2)) * 0.95; out.set(x, p.y0 * k, p.z0 * k); }
    else { const k = smooth((x - LB) / (END - LB - 5)); out.set(x, p.y0 * 0.05, p.z0 * 0.05 + p.lane * k); }
    return out;
  };

  /* ---- fragments of blocked requests ---- */
  const shards = Array.from({ length: 220 }, () => ({ life: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), s: 0 }));
  const shardMesh = instanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: AMBER }), shards.length);
  let nextShard = 0;
  const burst = (y, z, n, power) => {
    for (let i = 0; i < n; i++) {
      const s = shards[nextShard++ % shards.length];
      s.life = 1;
      s.s = rand(0.08, 0.2) * (power > 1 ? 1.7 : 1);
      s.p.set(-0.5, y, z);
      s.v.set(rand(-7, -1), rand(-3, 5), rand(-4, 4)).multiplyScalar(power);
    }
  };

  /* ---- load balancer ---- */
  const pale = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 });
  const rings = [2.1, 3.1, 4.1].map((radius, i) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.17, 12, 72, Math.PI * (1.72 - i * 0.22)), pale);
    const holder = new THREE.Group();
    holder.rotation.y = Math.PI / 2;
    holder.position.x = LB + (i - 1) * 0.8;
    holder.add(ring);
    scene.add(holder);
    return ring;
  });

  /* ---- workloads ---- */
  const pods = [];
  for (const z of LANES) for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) {
    pods.push({ x: END + 1.5 + a * 1.75, y: b * 1.75, z: z + c * 1.75, lane: z, hit: 0 });
  }
  const podMesh = instanced(new THREE.BoxGeometry(1.45, 1.45, 1.45),
    new THREE.MeshStandardMaterial({ roughness: 0.5 }), pods.length);

  /* ---- the visitor's own request ---- */
  const mine = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.75, 0.75), new THREE.MeshBasicMaterial());
  mine.visible = false;
  scene.add(mine);
  let shot = null;

  /* ---- simulation ---- */
  const X = new THREE.Vector3(1, 0, 0), a = new THREE.Vector3(), b = new THREE.Vector3();
  let clock = 0;

  function step(dt) {
    clock += dt;

    packets.forEach((p, i) => {
      p.x += p.v * dt * (p.x > LB ? 1.25 : 1);
      if (p.bad && p.x > -0.7) {
        const t = tileAt(p.y0, p.z0);
        if (t) t.heat = 1;
        burst(p.y0, p.z0, 4, 1);
        spawn(p, START);
      } else if (!p.bad && p.x > -2.6 && p.x < 0.8) {
        const t = tileAt(p.y0, p.z0);
        if (t) t.open = 1;
      } else if (p.x > END - 1) {
        const at = pods[LANES.indexOf(p.lane) * 27 + (Math.random() * 27 | 0)];
        at.hit = 1;
        spawn(p, START);
      }
      offset(p, p.x, a);
      offset(p, p.x + 0.2, b);
      dummy.position.copy(a);
      dummy.quaternion.setFromUnitVectors(X, b.sub(a).normalize());
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      flow.setMatrixAt(i, dummy.matrix);
      flow.setColorAt(i, p.bad ? AMBER : WHITE);
    });

    if (shot) {
      shot.x += 19 * dt;
      mine.position.set(shot.x, 0, 0);
      if (!shot.done && shot.x > -1.2) {
        shot.done = true;
        if (shot.bad) {
          burst(0, 0, 70, 2);
          wave = { t: 0 };
          mine.visible = false;
        }
        shot.resolve();
        if (shot.bad) shot = null;
      } else if (shot.x > LB) { mine.visible = false; shot = null; }
      if (shot && !shot.bad && shot.x > -4 && shot.x < 1.5) {
        for (const t of tiles) if (Math.hypot(t.y, t.z) < 1.7) t.open = 1;
      }
    }

    if (wave && (wave.t += dt) > 1.6) wave = null;
    dummy.quaternion.identity();
    tiles.forEach((t, i) => {
      t.heat = Math.max(0, t.heat - dt * 1.5);
      t.open = Math.max(0, t.open - dt * 2.4);
      let heat = t.heat;
      if (wave) {
        const d = Math.hypot(t.y, t.z) - wave.t * 13;
        heat = Math.max(heat, Math.exp(-d * d * 0.35) * (1 - wave.t / 1.6));
      }
      const grown = smooth((clock - 0.2 - t.delay) / 0.8);
      dummy.position.set(Math.sin(clock * 0.9 + t.y * 0.4 + t.z * 0.3) * 0.16 + heat * 1.3 - (1 - grown) * 9, t.y, t.z);
      dummy.scale.setScalar(Math.max(0.001, grown * (1 - smooth(t.open) * 0.72)));
      dummy.updateMatrix();
      wall.setMatrixAt(i, dummy.matrix);
      wall.setColorAt(i, colour.copy(TILE).lerp(HOT, smooth(heat * 2.2)));
    });

    shards.forEach((s, i) => {
      if (s.life > 0) {
        s.life -= dt * 0.9;
        s.v.y -= 9 * dt;
        s.p.addScaledVector(s.v, dt);
      }
      dummy.position.copy(s.p);
      dummy.rotation.set(s.life * 7, s.life * 5, 0);
      dummy.scale.setScalar(Math.max(0.0001, s.s * Math.min(1, Math.max(0, s.life) * 2)));
      dummy.updateMatrix();
      shardMesh.setMatrixAt(i, dummy.matrix);
    });

    dummy.rotation.set(0, 0, 0);
    pods.forEach((p, i) => {
      p.hit = Math.max(0, p.hit - dt * 2.2);
      dummy.position.set(p.x, p.y, p.z);
      dummy.scale.setScalar(1 + p.hit * 0.16);
      dummy.updateMatrix();
      podMesh.setMatrixAt(i, dummy.matrix);
      podMesh.setColorAt(i, colour.copy(TILE).lerp(WHITE, 0.25 + p.hit * 0.75));
    });

    rings.forEach((r, i) => { r.rotation.z += dt * [0.9, -0.6, 0.4][i]; });
    for (const m of [flow, wall, shardMesh, podMesh]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }

  /* ---- camera ---- */
  const stops = [...document.querySelectorAll('[data-cam]')];
  const solid = document.querySelector('.solid');
  const look = new THREE.Vector3(), wantP = new THREE.Vector3(), wantL = new THREE.Vector3();
  const pointer = { x: 0, y: 0 };
  let placed = false;

  // Fractional index of the stop nearest the middle of the viewport.
  function progress() {
    const mid = innerHeight / 2;
    const c = stops.map((s) => { const r = s.getBoundingClientRect(); return r.top + r.height / 2 - mid; });
    const last = stops.length - 1;
    if (solid.getBoundingClientRect().bottom < innerHeight && solid.getBoundingClientRect().top < 0) return last;
    for (let i = 0; i < last - 1; i++) if (c[i + 1] > 0) return i + smooth(Math.max(0, -c[i]) / (c[i + 1] - c[i]));
    return last - 1;
  }

  function aim(dt) {
    const t = calm ? Math.round(progress()) : progress();
    const i = Math.min(KEYS.length - 2, Math.floor(t)), f = t - i;
    wantP.lerpVectors(KEYS[i].p, KEYS[i + 1].p, f);
    wantL.lerpVectors(KEYS[i].l, KEYS[i + 1].l, f);
    if (!paused) { wantP.y += pointer.y * 1.4; wantP.z += pointer.x * 1.8; }
    const jump = !placed || calm || camera.position.distanceTo(wantP) > 45;
    const k = jump ? 1 : 1 - Math.exp(-dt * 5);
    camera.position.lerp(wantP, k);
    look.lerp(wantL, k);
    camera.lookAt(look);
    placed = true;
  }

  function resize() {
    const w = canvas.parentElement.clientWidth, h = canvas.parentElement.clientHeight;
    const narrow = w < 860;
    renderer.setPixelRatio(Math.min(devicePixelRatio, narrow ? 1.5 : 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = narrow ? 62 : 42;
    // Slide the picture away from the text: right on desktop, up on phones.
    if (narrow) camera.setViewOffset(w, h, 0, h * 0.2, w, h);
    else camera.setViewOffset(w, h, -w * 0.2, 0, w, h);
    camera.updateProjectionMatrix();
    wake();
  }

  /* ---- loop: runs only while the scene can be seen ---- */
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let paused = calm, frame = 0, last = 0;
  const visible = () => {
    const r = solid.getBoundingClientRect();
    return !document.hidden && (r.top > 0 || r.bottom < innerHeight);
  };
  function tick(now) {
    frame = 0;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    if (!paused || shot || wave || shards.some((s) => s.life > 0)) step(dt);
    aim(dt);
    renderer.render(scene, camera);
    const settling = camera.position.distanceTo(wantP) > 0.01;
    if (visible() && (!paused || shot || wave || settling)) frame = requestAnimationFrame(tick);
  }
  function wake() { if (!frame && visible()) { last = performance.now(); frame = requestAnimationFrame(tick); } }

  clock = calm ? 5 : 0; // skip the wall's assembly when motion is reduced
  step(0);
  resize();
  addEventListener('resize', resize);
  addEventListener('scroll', wake, { passive: true });
  document.addEventListener('visibilitychange', wake);
  if (matchMedia('(pointer: fine)').matches) {
    addEventListener('pointermove', (e) => {
      pointer.x = e.clientX / innerWidth * 2 - 1;
      pointer.y = e.clientY / innerHeight * 2 - 1;
    }, { passive: true });
  }

  if (!calm) {
    motionBtn.hidden = false;
    motionBtn.addEventListener('click', () => {
      paused = !paused;
      motionBtn.textContent = paused ? 'Play' : 'Pause';
      motionBtn.setAttribute('aria-label', paused ? 'Play motion' : 'Pause motion');
      wake();
    });
  }

  return {
    // Resolves when the request reaches the wall.
    fire(bad) {
      if (paused || !visible()) return Promise.resolve();
      shot?.resolve();
      return new Promise((resolve) => {
        shot = { x: -17, bad, resolve, done: false };
        mine.material.color.copy(bad ? AMBER : WHITE);
        mine.visible = true;
        wake();
      });
    },
  };
}
