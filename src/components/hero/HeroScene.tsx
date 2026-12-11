"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as THREE from "three";
import { coverStyle } from "@/lib/cover-style";
import { Cover } from "../Cover";

export interface HeroBook {
  id: string;
  title: string;
  author: string;
}

interface Props {
  books: HeroBook[];
  /** 0 = loose cluster, 1 = shelved. Written by GSAP, read every frame. */
  progress: { current: number };
}

/* ------------------------------------------------------------ textures */

function fontFamily(varName: string, fallback: string) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
  return v || fallback;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const words = text.split(" ");
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const test = line ? line + " " + w : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

function tex(canvas: HTMLCanvasElement, renderer: THREE.WebGLRenderer) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}

/* One small noise tile, made once and laid over every cover as a pattern. Reading and
   rewriting each cover's pixels instead cost ~4 million random() calls on page load. */
let noiseTile: HTMLCanvasElement | null = null;
function grain(ctx: CanvasRenderingContext2D, w: number, h: number, amount = 10) {
  if (!noiseTile) {
    noiseTile = document.createElement("canvas");
    noiseTile.width = noiseTile.height = 96;
    const n = noiseTile.getContext("2d")!;
    const img = n.createImageData(96, 96);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 128 + (Math.random() - 0.5) * 255;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    n.putImageData(img, 0, 0);
  }
  ctx.save();
  ctx.globalCompositeOperation = "overlay";
  ctx.globalAlpha = Math.min(0.12, amount / 110);
  ctx.fillStyle = ctx.createPattern(noiseTile, "repeat")!;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

function drawCover(b: HeroBook, serif: string, sans: string) {
  const W = 512, H = 768;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const x = c.getContext("2d")!;
  const { palette: p, layout } = coverStyle(b.id);

  x.fillStyle = p.bg;
  x.fillRect(0, 0, W, H);
  const shade = x.createLinearGradient(0, 0, 70, 0);
  shade.addColorStop(0, "rgba(0,0,0,.28)");
  shade.addColorStop(1, "rgba(0,0,0,0)");
  x.fillStyle = shade;
  x.fillRect(0, 0, 70, H);
  x.fillStyle = "rgba(255,255,255,.07)";
  x.fillRect(36, 0, 2, H);

  const setSpacing = (px: number) => ("letterSpacing" in x ? ((x as unknown as { letterSpacing: string }).letterSpacing = px + "px") : null);

  if (layout === "classic") {
    x.strokeStyle = p.accent + "88";
    x.lineWidth = 2;
    x.strokeRect(62, 52, W - 104, H - 104);
    x.fillStyle = p.fg;
    x.textAlign = "center";
    x.font = `600 17px ${sans}`;
    setSpacing(4);
    x.fillText(b.author.toUpperCase(), W / 2 + 10, 130);
    setSpacing(0);
    x.font = `500 58px ${serif}`;
    const lines = wrap(x, b.title, W - 170);
    const top = H / 2 - ((lines.length - 1) * 64) / 2;
    lines.forEach((l, i) => x.fillText(l, W / 2 + 10, top + i * 64));
    x.fillStyle = p.accent;
    x.fillRect(W / 2 - 26, H - 140, 72, 5);
  } else if (layout === "band") {
    x.font = `500 56px ${serif}`;
    const lines = wrap(x, b.title, W - 150);
    const bandH = 90 + lines.length * 62;
    x.fillStyle = p.accent;
    x.fillRect(0, 250, W, bandH);
    x.fillStyle = p.bg;
    x.textAlign = "left";
    lines.forEach((l, i) => x.fillText(l, 76, 250 + 78 + i * 62));
    x.fillStyle = p.fg;
    x.font = `600 16px ${sans}`;
    setSpacing(4);
    x.fillText(b.author.toUpperCase(), 76, H - 70);
    setSpacing(0);
  } else {
    x.font = `500 62px ${serif}`;
    const lines = wrap(x, b.title, W - 150);
    x.fillStyle = p.fg;
    x.textAlign = "left";
    const base = H - 150 - (lines.length - 1) * 66;
    x.fillStyle = p.accent;
    x.fillRect(76, base - 110, 120, 3);
    x.fillStyle = p.fg;
    lines.forEach((l, i) => x.fillText(l, 76, base + i * 66));
    x.font = `600 16px ${sans}`;
    setSpacing(4);
    x.globalAlpha = 0.75;
    x.fillText(b.author.toUpperCase(), 76, H - 80);
    x.globalAlpha = 1;
    setSpacing(0);
  }
  grain(x, W, H, 9);
  return c;
}

function drawSpine(b: HeroBook, serif: string, sans: string, thickness: number) {
  const W = Math.round(120 * (thickness / 0.3)), H = 768;
  const c = document.createElement("canvas");
  c.width = Math.max(64, W);
  c.height = H;
  const x = c.getContext("2d")!;
  const { palette: p } = coverStyle(b.id);
  x.fillStyle = p.bg;
  x.fillRect(0, 0, c.width, H);
  const round = x.createLinearGradient(0, 0, c.width, 0);
  round.addColorStop(0, "rgba(0,0,0,.25)");
  round.addColorStop(0.35, "rgba(255,255,255,.06)");
  round.addColorStop(1, "rgba(0,0,0,.25)");
  x.fillStyle = round;
  x.fillRect(0, 0, c.width, H);
  x.fillStyle = p.accent;
  x.fillRect(0, 44, c.width, 3);
  x.fillRect(0, H - 47, c.width, 3);

  x.save();
  x.translate(c.width / 2, 80);
  x.rotate(Math.PI / 2);
  x.fillStyle = p.fg;
  x.textBaseline = "middle";
  const size = Math.min(40, c.width * 0.42);
  x.font = `500 ${size}px ${serif}`;
  let title = b.title;
  while (x.measureText(title).width > 470 && title.length > 4) title = title.slice(0, -2);
  if (title !== b.title) title = title.trimEnd() + "…";
  x.fillText(title, 0, 0);
  x.font = `600 ${Math.round(size * 0.42)}px ${sans}`;
  x.globalAlpha = 0.7;
  x.textAlign = "right";
  x.fillText(b.author.split(" ").slice(-1)[0].toUpperCase(), 600, 0);
  x.restore();
  grain(x, c.width, H, 8);
  return c;
}

function drawPages(horizontal: boolean) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const x = c.getContext("2d")!;
  x.fillStyle = "#f3ead7";
  x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 256; i += 2) {
    x.fillStyle = `rgba(120,100,70,${0.05 + Math.random() * 0.07})`;
    if (horizontal) x.fillRect(0, i, 256, 1);
    else x.fillRect(i, 0, 1, 256);
  }
  return c;
}

function drawGingham() {
  const S = 1024;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const x = c.getContext("2d")!;
  x.fillStyle = "#fffaea";
  x.fillRect(0, 0, S, S);
  const cell = 32;
  x.fillStyle = "rgba(242,201,76,.32)";
  for (let i = 0; i < S; i += cell * 2) {
    x.fillRect(i, 0, cell, S);
    x.fillRect(0, i, S, cell);
  }
  // soft radial fade so the cloth dissolves into the page
  x.globalCompositeOperation = "destination-in";
  const g = x.createRadialGradient(S / 2, S / 2, S * 0.12, S / 2, S / 2, S / 2);
  g.addColorStop(0, "rgba(0,0,0,1)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, S, S);
  return c;
}

/** A small, friendly bee: striped honey body, dark head, two glassy wings. Faces +z. */
function buildBee() {
  const root = new THREE.Group();
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 128;
  const x = c.getContext("2d")!;
  x.fillStyle = "#f2c94c";
  x.fillRect(0, 0, 64, 128);
  x.fillStyle = "#2f2e2b";
  [54, 76, 98].forEach((y) => x.fillRect(0, y, 64, 11));
  const stripes = new THREE.CanvasTexture(c);
  stripes.colorSpace = THREE.SRGBColorSpace;

  const bodyGeo = new THREE.SphereGeometry(1, 28, 20);
  const bodyMat = new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.45 });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.scale.set(0.12, 0.19, 0.115);
  body.rotation.x = Math.PI / 2;
  body.castShadow = true;
  root.add(body);

  const headGeo = new THREE.SphereGeometry(0.075, 20, 14);
  const headMat = new THREE.MeshStandardMaterial({ color: "#2f2e2b", roughness: 0.5 });
  const head = new THREE.Mesh(headGeo, headMat);
  head.position.set(0, 0.01, 0.2);
  head.castShadow = true;
  root.add(head);

  const wingGeo = new THREE.CircleGeometry(0.14, 24);
  const wingMat = new THREE.MeshStandardMaterial({
    color: "#ffffff",
    transparent: true,
    opacity: 0.72,
    roughness: 0.2,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const wing = (side: 1 | -1) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.02, 0.1, 0.03);
    const m = new THREE.Mesh(wingGeo, wingMat);
    m.scale.set(1, 0.55, 1);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = side * 0.35;
    m.position.set(side * 0.13, 0, -0.03);
    pivot.add(m);
    root.add(pivot);
    return pivot;
  };
  const wingL = wing(1);
  const wingR = wing(-1);

  return {
    root,
    wingL,
    wingR,
    dispose: () => [stripes, bodyGeo, bodyMat, headGeo, headMat, wingGeo, wingMat].forEach((d) => d.dispose()),
  };
}

/* ------------------------------------------------------------ poses */

const SCATTER: [number, number, number, number, number, number][] = [
  // x, y, z, rotX, rotY, rotZ
  [-1.55, 0.95, 0.2, 0.18, 0.55, -0.22],
  [0.15, 1.35, -0.9, -0.1, -0.35, 0.12],
  [1.6, 0.55, 0.3, 0.12, -0.75, 0.28],
  [-0.55, -0.35, 1.05, -0.22, 0.25, 0.06],
  [0.95, -0.85, 0.6, 0.3, -0.2, -0.32],
  [-1.9, -1.0, -0.6, -0.12, 0.85, 0.4],
  [2.25, 1.75, -1.4, 0.2, -1.1, -0.1],
  [-0.05, 0.3, -1.9, 0.05, 0.1, -0.5],
  [2.05, -1.55, -0.8, -0.25, -0.5, 0.18],
];

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/* ------------------------------------------------------------ capability check */

let canRender3D: boolean | null = null;
/** WebGL available, and the visitor hasn't asked to save data. Cached after the first check. */
function supports3D() {
  if (canRender3D !== null) return canRender3D;
  try {
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    const c = document.createElement("canvas");
    canRender3D = !conn?.saveData && !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    canRender3D = false;
  }
  return canRender3D;
}
const noopSubscribe = () => () => {};

/** Static, tappable fan of covers used when 3D isn't available. */
function Fallback({ books }: { books: HeroBook[] }) {
  const five = books.slice(0, 5);
  return (
    <div className="absolute inset-0 flex items-center justify-center lg:justify-end lg:pr-[8%]">
      <div className="relative h-[70%] w-[min(80%,520px)]">
        {five.map((b, i) => (
          <Link
            key={b.id}
            href={`/books/${b.id}`}
            className="absolute bottom-0 left-1/2 w-[30%] origin-bottom transition-transform duration-500 hover:-translate-y-3"
            style={{ transform: `translateX(${(i - 2) * 62 - 50}%) rotate(${(i - 2) * 7}deg)`, zIndex: 5 - Math.abs(i - 2) }}
          >
            <Cover id={b.id} title={b.title} author={b.author} size="sm" />
          </Link>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ component */

export default function HeroScene(props: Props) {
  const ok = useSyncExternalStore(noopSubscribe, supports3D, () => true);
  return ok ? <Scene {...props} /> : <Fallback books={props.books} />;
}

function Scene({ books, progress }: Props) {
  const mount = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    const el = mount.current;
    if (!el) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const phone = window.matchMedia("(max-width: 767px), (pointer: coarse)").matches;
    let disposed = false;
    let raf = 0;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: phone ? "low-power" : "high-performance" });
    // The canvas covers the whole window, so every extra pixel is paid for each frame. Upscaled laptop screens
    // (125–150% Windows scaling) render at 1x; true retina screens at 1.5x so cover text stays crisp.
    const dpr = window.devicePixelRatio || 1;
    let pixelRatio = phone ? Math.min(dpr, 1.25) : dpr >= 2 ? 1.5 : 1;
    renderer.setPixelRatio(pixelRatio);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap; // softened via shadow.radius; much cheaper than PCFSoft
    renderer.shadowMap.autoUpdate = false; // re-rendered every other frame in the loop
    el.appendChild(renderer.domElement);
    renderer.domElement.style.opacity = "0";
    renderer.domElement.style.transition = "opacity 1.2s ease";

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100);
    camera.position.set(0, 0.4, 15);

    // Morning window light from the upper left, like the mood board photography.
    scene.add(new THREE.HemisphereLight("#fffbea", "#e9d9a8", 1.6));
    const key = new THREE.DirectionalLight("#fff0c8", 2.6);
    key.position.set(-5, 8, 7);
    key.castShadow = true;
    key.shadow.mapSize.set(phone ? 512 : 1024, phone ? 512 : 1024);
    key.shadow.camera.left = -8;
    key.shadow.camera.right = 8;
    key.shadow.camera.top = 8;
    key.shadow.camera.bottom = -8;
    key.shadow.radius = 6;
    key.shadow.bias = -0.0005;
    scene.add(key);
    const rim = new THREE.DirectionalLight("#ffe2a8", 0.9);
    rim.position.set(-6, 2, -4);
    scene.add(rim);

    // Yellow gingham tablecloth that fades out at the edges.
    const ginghamTex = tex(drawGingham(), renderer);
    ginghamTex.wrapS = ginghamTex.wrapT = THREE.ClampToEdgeWrapping;
    const floorMat = new THREE.MeshStandardMaterial({ map: ginghamTex, transparent: true, roughness: 0.95, depthWrite: false });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -2.6;
    floor.receiveShadow = true;
    scene.add(floor);

    const rig = new THREE.Group(); // pointer parallax
    const group = new THREE.Group(); // layout / scroll
    rig.add(group);
    scene.add(rig);

    const bee = buildBee();
    group.add(bee.root);
    const beePos = new THREE.Vector3();
    const beeAhead = new THREE.Vector3();

    const serif = fontFamily("--font-playfair", "Georgia, serif");
    const sans = fontFamily("--font-inter", "system-ui, sans-serif");
    const pagesV = tex(drawPages(false), renderer);
    const pagesH = tex(drawPages(true), renderer);

    type Item = {
      mesh: THREE.Mesh;
      id: string;
      scatter: { p: THREE.Vector3; r: THREE.Euler };
      shelf: { p: THREE.Vector3; r: THREE.Euler };
      phase: number;
      lift: number;
      h: number;
    };
    const items: Item[] = [];
    const disposables: { dispose: () => void }[] = [pagesV, pagesH];

    let ready = false; // nothing is drawn until every book is built and its shaders compiled
    const build = async () => {
      const list = books.slice(0, SCATTER.length);
      const dims = list.map((b, i) => {
        const h = 1.9 + ((i * 37) % 5) * 0.07;
        const w = h * 0.66;
        const d = 0.2 + ((i * 53) % 7) * 0.035;
        return { w, h, d };
      });
      const gap = 0.025;
      const shelfWidth = dims.reduce((s, d) => s + d.d + gap, 0);
      let cursor = -shelfWidth / 2;

      for (const [i, b] of list.entries()) {
        await nextFrame(); // one book per frame keeps each frame short
        if (disposed) return;
        const { w, h, d } = dims[i];
        const geo = new THREE.BoxGeometry(w, h, d);
        const cover = tex(drawCover(b, serif, sans), renderer);
        const spine = tex(drawSpine(b, serif, sans, d), renderer);
        const { palette } = coverStyle(b.id);
        const mat = (map?: THREE.Texture, color?: string) =>
          new THREE.MeshStandardMaterial({ map, color: color ?? "#ffffff", roughness: 0.62, metalness: 0 });
        const mats = [mat(pagesV), mat(spine), mat(pagesH), mat(pagesH), mat(cover), mat(undefined, palette.bg)];
        const mesh = new THREE.Mesh(geo, mats);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);
        disposables.push(geo, cover, spine, ...mats);
        renderer.initTexture(cover); // upload now, not all at once on the first render
        renderer.initTexture(spine);

        const s = SCATTER[i];
        const lean = i === list.length - 1 ? 0.2 : 0;
        const shelfX = cursor + d / 2 + (lean ? 0.18 : 0);
        cursor += d + gap;
        items.push({
          mesh,
          id: b.id,
          scatter: { p: new THREE.Vector3(s[0], s[1], s[2]), r: new THREE.Euler(s[3], s[4], s[5]) },
          shelf: { p: new THREE.Vector3(shelfX, -1.2 + h / 2, 0), r: new THREE.Euler(0, Math.PI / 2, -lean) },
          phase: i * 1.7,
          lift: 0,
          h,
        });
      }
      // Compile every shader before the first frame (in parallel where the GPU driver allows).
      await renderer.compileAsync(scene, camera).catch(() => undefined);
    };

    // Wait for webfonts so the canvas covers use Playfair & Inter.
    Promise.all([document.fonts.load(`500 40px ${serif}`), document.fonts.load(`600 16px ${sans}`)])
      .catch(() => null)
      .then(() => (disposed ? undefined : build()))
      .then(() => {
        if (disposed) return;
        ready = true;
        clock.start(); // the intro animation starts when the books first appear
        renderer.domElement.style.opacity = "1";
      });

    /* --------------------------------------------- sizing */
    let layoutX = 0;
    let layoutY = 0;
    let baseScale = 1;
    const resize = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = "100%";
      renderer.domElement.style.height = "100%";
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      // Visible half-extents of the z=0 plane, so the cluster is placed in screen terms.
      const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z;
      const halfW = halfH * camera.aspect;
      // Same test as Tailwind's `lg:` (window width incl. scrollbar), so the 3D layout and the CSS layout always agree.
      const desktop = window.matchMedia("(min-width: 1024px)").matches;
      if (desktop) {
        // Keep the cluster in the free space right of the headline column (~560px of copy + gutter),
        // centred there, and shrink it on narrower laptops so it never overlaps the text.
        const pxPerUnit = w / 2 / halfW;
        const textRight = Math.min(Math.max(w * 0.48, 600), 680); // headline is ~570px wide at 1024px
        const freePx = w - textRight - 24;
        layoutX = (textRight + freePx / 2 - w / 2) / pxPerUnit;
        layoutY = -0.1;
        baseScale = Math.max(0.42, Math.min(0.82, halfH / 3.9, freePx / pxPerUnit / 6.6)); // cluster spans ~6.6 units incl. perspective
      } else {
        // Own box above the copy: centre the cluster and fit it to the box.
        layoutX = 0;
        layoutY = 0.2;
        baseScale = Math.max(0.35, Math.min(0.85, halfW / 4.4, halfH / 3.3));
      }
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);

    /* --------------------------------------------- pointer */
    const pointer = new THREE.Vector2(0, 0);
    const ndc = new THREE.Vector2(9, 9);
    const ray = new THREE.Raycaster();
    let hovered: Item | null = null;
    let pointerMoved = false;
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ndc.copy(pointer);
      pointerMoved = true;
    };
    const onLeave = () => {
      ndc.set(9, 9);
      pointer.set(0, 0);
      pointerMoved = true;
    };
    const onClick = () => {
      if (hovered) router.push(`/books/${hovered.id}`);
    };
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    el.addEventListener("click", onClick);

    /* --------------------------------------------- loop */
    const clock = new THREE.Clock(false);
    const tmpQ1 = new THREE.Quaternion();
    const tmpQ2 = new THREE.Quaternion();
    const tmpE = new THREE.Euler();
    // Reused every frame: no allocations in the render loop (avoids GC hitches while scrolling).
    const tmpPos = new THREE.Vector3();
    const perch = new THREE.Vector3();
    const perchAhead = new THREE.Vector3();
    const beeTarget = new THREE.Vector3();
    const PERCH_OFFSET = new THREE.Vector3(0.3, 0, 0.6);
    let meshes: THREE.Object3D[] = [];
    // Frame pacing + adaptive quality.
    const FRAME = 1000 / 60;
    const IDLE_FRAME = 1000 / 30; // when only the gentle float is moving, half the frames look the same
    let frameNo = 0;
    let lastP = -1;
    let lastFrame = 0;
    let slowFrames = 0;
    let sampled = 0;
    let degraded = false;
    let visible = true;
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(el);

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (!ready || !visible || document.hidden) return; // not built yet, off-screen or background tab: no GPU work
      // Cap at 60 fps: 120 Hz screens would otherwise render twice as much for no visible gain.
      const dt = now - lastFrame;
      if (dt < FRAME - 2) return;
      const t0 = clock.getElapsedTime();
      const busy =
        t0 < 2.2 || // intro
        Math.abs(progress.current - lastP) > 1e-4 || // scrolling
        pointerMoved ||
        hovered !== null ||
        items.some((it) => it.lift > 0.01) ||
        Math.abs(pointer.x * 0.22 - rig.rotation.y) > 0.002 ||
        Math.abs(-pointer.y * 0.12 - rig.rotation.x) > 0.002;
      if (!busy && dt < IDLE_FRAME - 2) return;
      lastFrame = now;
      lastP = progress.current;
      frameNo++;
      // If this device can't keep up (most of 90 frames > 24 ms), drop resolution and shadows once.
      if (!degraded && busy && items.length && dt < 200) {
        sampled++;
        if (dt > 24) slowFrames++;
        if (sampled === 90) {
          if (slowFrames > 45) {
            degraded = true;
            pixelRatio = 1;
            renderer.setPixelRatio(1);
            renderer.shadowMap.enabled = false;
            floorMat.needsUpdate = true;
            resize();
          }
          sampled = 0;
          slowFrames = 0;
        }
      }
      const t = clock.getElapsedTime();
      const intro = reduced ? 1 : clamp01((t - 0.15) / 1.6);
      const p = reduced ? 0 : easeInOut(clamp01((progress.current - 0.12) / 0.5));
      const float = 1 - p;

      rig.rotation.y += (pointer.x * 0.22 - rig.rotation.y) * 0.05;
      rig.rotation.x += (-pointer.y * 0.12 - rig.rotation.x) * 0.05;

      group.position.x = THREE.MathUtils.lerp(layoutX, 0, p);
      group.position.y = THREE.MathUtils.lerp(layoutY, -0.35, p);
      const s = baseScale * THREE.MathUtils.lerp(1, 1.5, p);
      group.scale.setScalar(s);
      floor.position.y = group.position.y + (-1.2 - 0.001) * s - (1 - p) * 1.4;
      floor.position.x = group.position.x;
      floor.scale.setScalar(s);
      floorMat.opacity = 0.45 + p * 0.55;

      // Bee: lazy figure-of-eight around the cluster, then lands on the middle spine once shelved.
      const ft = t * 0.55;
      const fly = (u: number, out: THREE.Vector3) =>
        out.set(Math.sin(u) * 2.3, 0.9 + Math.sin(u * 2) * 0.7 + Math.sin(u * 5.3) * 0.08, Math.cos(u) * 1.9 + 0.6);
      fly(ft, beePos);
      fly(ft + 0.05, beeAhead);
      const mid = items[Math.floor(items.length / 2)];
      if (mid) {
        perch.copy(mid.shelf.p);
        perch.y += mid.h / 2 + 0.09;
        perch.z += 0.04;
        beePos.lerp(perch, p);
        beeAhead.lerp(perchAhead.copy(perch).add(PERCH_OFFSET), p);
      }
      bee.root.position.copy(beePos);
      bee.root.lookAt(group.localToWorld(beeTarget.copy(beeAhead)));
      bee.root.visible = items.length > 0 && intro > 0.6;
      const flap = Math.sin(t * (p > 0.95 ? 6 : 48)) * (p > 0.95 ? 0.25 : 0.9);
      bee.wingL.rotation.z = 0.5 + flap;
      bee.wingR.rotation.z = -0.5 - flap;

      // Hit-test only when the pointer moved (or books are still settling under it).
      if (pointerMoved || hovered) {
        pointerMoved = false;
        if (meshes.length !== items.length) meshes = items.map((i) => i.mesh);
        let hit: Item | null = null;
        if (ndc.x <= 1) {
          ray.setFromCamera(ndc, camera);
          const hits = ray.intersectObjects(meshes, false);
          hit = hits.length ? (items.find((i) => i.mesh === hits[0].object) ?? null) : null;
        }
        if (hit !== hovered) {
          hovered = hit;
          el.style.cursor = hit ? "pointer" : "";
        }
      }

      items.forEach((it, i) => {
        const k = easeInOut(clamp01(intro * 1.3 - i * 0.05));
        it.lift += ((hovered === it ? 1 : 0) - it.lift) * 0.12;

        const pos = tmpPos.copy(it.scatter.p).lerp(it.shelf.p, p);
        pos.y += Math.sin(t * 0.8 + it.phase) * 0.09 * float + (1 - k) * -2.4;
        pos.y += it.lift * (0.18 + p * 0.12);
        pos.z += it.lift * 0.35 * float;
        it.mesh.position.copy(pos);

        tmpE.set(
          it.scatter.r.x + Math.sin(t * 0.5 + it.phase) * 0.06,
          it.scatter.r.y + Math.cos(t * 0.4 + it.phase) * 0.08 - it.lift * 0.3,
          it.scatter.r.z,
        );
        tmpQ1.setFromEuler(tmpE);
        tmpQ2.setFromEuler(it.shelf.r);
        it.mesh.quaternion.copy(tmpQ1).slerp(tmpQ2, p);
        it.mesh.scale.setScalar(0.6 + 0.4 * k);
      });

      if (renderer.shadowMap.enabled && (frameNo % 2 === 0 || frameNo < 3)) renderer.shadowMap.needsUpdate = true;
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
      el.removeEventListener("click", onClick);
      disposables.forEach((d) => d.dispose());
      bee.dispose();
      floor.geometry.dispose();
      floorMat.dispose();
      ginghamTex.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [books, progress, router]);

  return <div ref={mount} className="absolute inset-0" />;
}
