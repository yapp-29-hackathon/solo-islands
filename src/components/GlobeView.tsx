"use client";
/* eslint-disable react-hooks/refs -- 지구본 콜백에서 최신 onSelect를 ref로 읽음 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Globe, { type GlobeMethods } from "react-globe.gl";
import * as THREE from "three";
import { CHRISTMAS_ID, ISLANDS, SCENE_FADE_MS, islandColor, type Island } from "@/lib/islands";

export type IslandStat = { population: number; online: number };

type Props = {
  stats: Record<string, IslandStat>;
  myIslandId: string | null;
  focusId: string | null;
  autoRotate: boolean;
  /** 산타 썰매가 from 섬에서 to 섬까지 ms 동안 날아간다. from이 없으면 근처 바다에서 날아온다. */
  flight: { from: string | null; to: string; key: number; ms: number } | null;
  onSelect: (id: string) => void;
  /** 스크롤로 섬 가까이 확대했을 때 */
  onZoomInto: (id: string) => void;
  /** 섬 광장이 열려 있는지. 닫히면 확대돼 있던 지도를 다시 물린다. */
  inRoom: boolean;
};

const GLOBE_R = 100;
const HUB_RADIUS_DEG = 6;

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function rng(seed: number) {
  let x = seed % 2147483647 || 1;
  return () => {
    x = (x * 16807) % 2147483647;
    return (x - 1) / 2147483646;
  };
}

function mix(hex: string, to: string, t: number) {
  return new THREE.Color(hex).lerp(new THREE.Color(to), t);
}

const MIN_RADIUS_DEG = 2.5;
const MAX_RADIUS_DEG = 6.2;

/**
 * 주민 수에 비례하는 섬 반지름(도). 가장 붐비는 섬이 가장 크고, 나머지는 그 섬에 견준 넓이 비율로 줄어든다.
 * 주민이 아직 적을 때는 기준을 6명으로 잡아, 한두 명뿐인 섬이 처음부터 최대 크기가 되지 않게 한다.
 * 상한은 이웃 섬(가장 가까운 간격 약 17°)과 겹치지 않는 값이다.
 */
function radiusFor(pop: number, maxPop: number) {
  const t = Math.sqrt(Math.min(1, pop / Math.max(maxPop, 6)));
  return MIN_RADIUS_DEG + (MAX_RADIUS_DEG - MIN_RADIUS_DEG) * t;
}

/** 픽셀풍 얼음 바다 텍스처 (위쪽이 북극) */
function oceanTexture() {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 512;
  const g = c.getContext("2d")!;
  const grad = g.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, "#4a86cf");
  grad.addColorStop(0.3, "#22529e");
  grad.addColorStop(0.7, "#143d80");
  grad.addColorStop(1, "#0b2a60");
  g.fillStyle = grad;
  g.fillRect(0, 0, 1024, 512);
  const r = rng(42);
  g.fillStyle = "rgba(140,195,255,0.16)";
  for (let i = 0; i < 1400; i++) g.fillRect(Math.floor(r() * 1024), Math.floor(r() * 512), 6, 2);
  // 북극 얼음판: 위도 77도쯤까지 들쭉날쭉한 가장자리로 덮는다 (텍스처 맨 위가 북극)
  let edge = 34;
  const edges: number[] = [];
  for (let x = 0; x < 1024; x += 8) {
    edge = Math.max(26, Math.min(44, edge + (r() - 0.5) * 7));
    edges.push(edge);
  }
  edges.forEach((e, k) => {
    g.fillStyle = "#cfe6ff";
    g.fillRect(k * 8, 0, 8, Math.round(e) + 3);
    g.fillStyle = "#eef6ff";
    g.fillRect(k * 8, 0, 8, Math.round(e));
  });
  // 얼음 금
  g.fillStyle = "rgba(170,205,240,0.8)";
  for (let i = 0; i < 70; i++) g.fillRect(Math.floor(r() * 1024), Math.floor(r() * 24), 3 + Math.floor(r() * 10), 1);
  // 얼음판 가장자리 근처에 떠 있는 얼음 조각
  for (let i = 0; i < 160; i++) {
    const y = 40 + Math.floor(Math.pow(r(), 1.5) * 50);
    g.fillStyle = r() > 0.4 ? "rgba(235,245,255,0.8)" : "rgba(190,220,250,0.6)";
    g.fillRect(Math.floor(r() * 1024), y, 3 + Math.floor(r() * 10), 2 + Math.floor(r() * 3));
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  return tex;
}

/* ---------------- 로우폴리 섬 (모양은 +Z가 하늘 방향, 반지름 1 기준) ---------------- */

const lambert = (color: THREE.ColorRepresentation, emissive?: string, intensity = 0.7) =>
  new THREE.MeshLambertMaterial({
    color,
    flatShading: true,
    ...(emissive ? { emissive: new THREE.Color(emissive), emissiveIntensity: intensity } : {}),
  });

const M = {
  ice: lambert("#bfe2ff"),
  snow: lambert("#ffffff"),
  snow2: lambert("#e3f0ff"),
  leaf: lambert("#2f9460"),
  leaf2: lambert("#237a4c"),
  trunk: lambert("#7a4a2a"),
  wood: lambert("#a8623c"),
  window: lambert("#ffe08a", "#ffc93c", 1),
  gold: lambert("#ffd35a", "#ffb300", 0.9),
  red: lambert("#e0503f", "#c8402f", 0.35),
  green: lambert("#35a873"),
  smoke: lambert("#f5f8ff"),
  skin: lambert("#f6d2b0"),
  deerDark: lambert("#4a2a18"),
  antler: lambert("#c9a36a"),
};

const G = (() => {
  const up = (g: THREE.BufferGeometry, lift = 0) => {
    g.rotateX(Math.PI / 2);
    g.translate(0, 0, lift);
    return g;
  };
  return {
    cone: up(new THREE.ConeGeometry(1, 2, 6), 1),
    trunk: up(new THREE.CylinderGeometry(0.18, 0.22, 0.6, 5), 0.3),
    roof: up(new THREE.ConeGeometry(1, 1, 4), 0.5),
    box: new THREE.BoxGeometry(1, 1, 1).translate(0, 0, 0.5),
    star: new THREE.OctahedronGeometry(0.45),
    ball: new THREE.IcosahedronGeometry(1, 0),
    dome: new THREE.SphereGeometry(1, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2),
  };
})();

/** 섬의 윤곽과 지형. pts는 반지름 1 언저리의 윤곽, cliff는 절벽 높이 배수. */
type Form = {
  pts: THREE.Vector2[];
  /** 모서리를 둥글리지 않는다 (각진 섬) */
  sharp?: boolean;
  cliff?: number;
  /** 가장자리가 모래사장 */
  beach?: boolean;
  /** 가장자리에 놓는 바위 수 */
  rocks?: number;
  /** 옆에 혼자 떨어진 작은 섬 */
  islet?: boolean;
  /** 가운데 언덕 크기 배수 */
  hill?: number;
};

function islandForm(id: string, seed: number, hub: boolean): Form {
  const V = (x: number, y: number) => new THREE.Vector2(x, y);
  const wob = (t: number, w: number) =>
    1 + w * (0.15 * Math.sin(t * 3 + (seed % 7)) + 0.08 * Math.sin(t * 5 + (seed % 11)) + 0.05 * Math.sin(t * 8 + (seed % 5)));
  const polar = (f: (t: number, k: number) => number, N = 26) =>
    Array.from({ length: N }, (_, k) => {
      const t = (k / N) * Math.PI * 2;
      const r = f(t, k);
      return V(Math.cos(t) * r, Math.sin(t) * r);
    });
  switch (hub ? "" : id) {
    case "choeae": // 하트
      return {
        pts: Array.from({ length: 30 }, (_, k) => {
          const t = (k / 30) * Math.PI * 2;
          const x = 16 * Math.sin(t) ** 3;
          const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
          return V(x / 15, (y + 3) / 15);
        }),
      };
    case "kkadarop": // 뾰족뾰족 각진 섬
      return { pts: polar((_, k) => (k % 2 ? 0.86 : 1.12), 14), sharp: true, cliff: 1.4 };
    case "sseom": // 두 섬이 붙은 땅콩 모양
      return {
        pts: polar((t) => {
          const a = 0.8;
          const b = 0.86;
          return Math.sqrt(a * a * Math.cos(2 * t) + Math.sqrt(b ** 4 - a ** 4 * Math.sin(2 * t) ** 2)) * 1.0;
        }, 32),
      };
    case "bappeu": // 반듯한 네모 (도시 블록)
      return { pts: polar((t) => 1.05 * (Math.abs(Math.cos(t)) ** 4 + Math.abs(Math.sin(t)) ** 4) ** -0.25 * 0.88), cliff: 1.6 };
    case "doneops": // 동전처럼 동그란 다각형
      return { pts: polar(() => 0.98, 16), sharp: true, cliff: 0.8 };
    case "muindo": // 모래사장 두른 작은 섬
      return { pts: polar((t) => wob(t, 0.6) * 0.95), beach: true, cliff: 0.55 };
    case "sosim": // 바위가 많은 높은 섬
      return { pts: polar((t) => wob(t, 1.3) * 0.92), cliff: 1.8, rocks: 7 };
    case "baraman": // 한쪽으로 길게 뻗은 절벽 곶
      return { pts: polar((t) => wob(t, 0.8) * (0.9 + 0.28 * Math.cos(t))), cliff: 2.1, rocks: 4 };
    case "honja": // 길쭉한 섬과 혼자 떨어진 작은 섬
      return { pts: polar((t) => wob(t, 0.5) * (1 / Math.sqrt((Math.cos(t) / 1.15) ** 2 + (Math.sin(t) / 0.72) ** 2))), islet: true };
    case "gwichan": // 납작하게 퍼진 섬
      return { pts: polar((t) => wob(t, 0.5) * 1.02), cliff: 0.45 };
    case "moreu": // 종잡을 수 없는 모양
      return { pts: polar((t) => wob(t, 2.1) * 0.95, 30) };
    case "motij": {
      // 초승달
      const outer = Array.from({ length: 20 }, (_, k) => {
        const t = 0.75 + (k / 19) * (Math.PI * 2 - 1.5);
        return V(Math.cos(t) * 1.02, Math.sin(t) * 1.02);
      });
      const inner = Array.from({ length: 9 }, (_, k) => {
        const t = Math.PI + 1.05 - (k / 8) * 2.1;
        return V(1.1 + Math.cos(t) * 0.68, Math.sin(t) * 0.68);
      });
      return { pts: [...outer, ...inner] };
    }
    case "annaga": // 둥글고 언덕이 큰 섬
      return { pts: polar((t) => wob(t, 0.6)), hill: 1.7 };
    default:
      return { pts: polar((t) => wob(t, hub ? 0.45 : 1), 22) };
  }
}

function formShape(form: Form, scale: number) {
  const pts = form.pts.map((p) => p.clone().multiplyScalar(scale));
  const shape = new THREE.Shape();
  shape.moveTo(pts[0].x, pts[0].y);
  if (form.sharp) {
    for (const p of pts.slice(1)) shape.lineTo(p.x, p.y);
    shape.closePath();
  } else shape.splineThru([...pts.slice(1), pts[0]]);
  return shape;
}

/** 점이 섬 윤곽(배수 k) 안에 있는지 */
function insideForm(form: Form, k: number, x: number, y: number) {
  let inside = false;
  const p = form.pts;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const xi = p[i].x * k;
    const yi = p[i].y * k;
    const xj = p[j].x * k;
    const yj = p[j].y * k;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function tier(shape: THREE.Shape, depth: number, bevel: number, material: THREE.Material, z: number) {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 1,
    curveSegments: 5,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.z = z;
  return mesh;
}

function makeTree(scale: number, big = false) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(G.trunk, M.trunk);
  const c1 = new THREE.Mesh(G.cone, M.leaf2);
  c1.scale.set(0.95, 0.95, 0.75);
  c1.position.z = 0.35;
  const c2 = new THREE.Mesh(G.cone, M.leaf);
  c2.scale.set(0.72, 0.72, 0.6);
  c2.position.z = 1.05;
  const tip = new THREE.Mesh(G.cone, M.snow);
  tip.scale.set(0.36, 0.36, 0.32);
  tip.position.z = 1.62;
  g.add(trunk, c1, c2, tip);
  if (big) {
    const star = new THREE.Mesh(G.star, M.gold);
    star.position.z = 2.4;
    g.add(star);
    const r = rng(7);
    for (let i = 0; i < 12; i++) {
      const b = new THREE.Mesh(G.ball, i % 3 === 0 ? M.gold : i % 3 === 1 ? M.red : M.window);
      const a = r() * Math.PI * 2;
      const z = 0.5 + r() * 1.1;
      const rad = 0.88 - (z - 0.5) * 0.45;
      b.scale.setScalar(0.13);
      b.position.set(Math.cos(a) * rad, Math.sin(a) * rad, z);
      g.add(b);
    }
  }
  g.scale.setScalar(scale);
  return g;
}

function makeCabin(scale: number, rot: number) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(G.box, M.wood);
  body.scale.set(1.2, 1, 0.75);
  const roof = new THREE.Mesh(G.roof, M.snow);
  roof.scale.set(1.05, 1.05, 0.7);
  roof.rotation.z = Math.PI / 4;
  roof.position.z = 0.75;
  const win = new THREE.Mesh(G.box, M.window);
  win.scale.set(0.35, 0.1, 0.32);
  win.position.set(0, -0.5, 0.22);
  const chimney = new THREE.Mesh(G.box, M.red);
  chimney.scale.set(0.2, 0.2, 0.5);
  chimney.position.set(0.3, 0.1, 0.85);
  const smoke = new THREE.Mesh(G.ball, M.smoke);
  smoke.scale.setScalar(0.16);
  smoke.position.set(0.34, 0.1, 1.6);
  g.add(body, roof, win, chimney, smoke);
  g.rotation.z = rot;
  g.scale.setScalar(scale);
  return g;
}

function makeGift(scale: number, red: boolean) {
  const g = new THREE.Group();
  const b = new THREE.Mesh(G.box, red ? M.red : M.green);
  const rib = new THREE.Mesh(G.box, M.gold);
  rib.scale.set(0.22, 1.04, 1.04);
  g.add(b, rib);
  g.scale.setScalar(scale);
  return g;
}

/* ---------------- 섬마다 다른 입체 조형물 ---------------- */

const LM_ROCK = lambert("#8b95a8");
const GHOST_MAT = new THREE.MeshLambertMaterial({ color: "#cfe0ff", transparent: true, opacity: 0.42, flatShading: true, depthWrite: false });

const LM = {
  slate: lambert("#5a6a8c"),
  pink: lambert("#f4a6c0"),
  pinkDark: lambert("#e58aa8"),
  quilt: lambert("#7d8fe0"),
  ivory: lambert("#fff4dc"),
  ink: lambert("#1b2340"),
  stage: lambert("#4a3585"),
  orange: lambert("#f08a2a"),
  sofa: lambert("#8b6fd6"),
  stone: lambert("#9aa3b5"),
  sky: lambert("#7dd3fc", "#7dd3fc", 0.6),
  hot: lambert("#f9a8d4", "#f9a8d4", 0.6),
};

type V3 = [number, number, number];
/** 섬 한가운데에 세우는 테마 조형물. 섬 반지름을 1로 본 크기이고 위는 +Z. */
function makeLandmark(id: string) {
  const g = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, s: V3, p: V3, rot?: V3) => {
    const m = new THREE.Mesh(geo, mat);
    m.scale.set(...s);
    m.position.set(...p);
    if (rot) m.rotation.set(...rot);
    g.add(m);
  };
  switch (id) {
    case "muindo": // 야자수와 구조 깃발
      add(G.box, M.trunk, [0.05, 0.05, 0.36], [0, 0, 0]);
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2;
        add(G.box, M.leaf, [0.26, 0.08, 0.03], [Math.cos(a) * 0.11, Math.sin(a) * 0.11, 0.34], [0, 0.35, a]);
      }
      add(G.box, LM.ink, [0.02, 0.02, 0.3], [0.2, 0.05, 0]);
      add(G.box, M.red, [0.12, 0.02, 0.08], [0.26, 0.05, 0.22]);
      break;
    case "bappeu": // 불 켜진 사무실 빌딩
      add(G.box, LM.slate, [0.2, 0.2, 0.52], [0, 0, 0]);
      add(G.box, M.snow, [0.22, 0.22, 0.03], [0, 0, 0.52]);
      for (const z of [0.1, 0.22, 0.34, 0.44]) {
        add(G.box, M.window, [0.21, 0.13, 0.05], [0, 0, z]);
        add(G.box, M.window, [0.13, 0.21, 0.05], [0, 0, z]);
      }
      add(G.box, M.red, [0.02, 0.02, 0.1], [0, 0, 0.55]);
      break;
    case "doneops": // 돼지 저금통
      add(G.ball, LM.pink, [0.2, 0.15, 0.14], [0, 0, 0.19]);
      add(G.ball, LM.pinkDark, [0.06, 0.07, 0.06], [0.2, 0, 0.19]);
      for (const x of [-0.1, 0.1]) for (const y of [-0.07, 0.07]) add(G.box, LM.pinkDark, [0.05, 0.05, 0.08], [x, y, 0]);
      add(G.box, LM.ink, [0.1, 0.02, 0.02], [0, 0, 0.32]);
      // 귀는 크게, 눈·콧구멍·꼬리를 달아 돼지로 읽히게 한다
      add(G.cone, LM.pinkDark, [0.06, 0.06, 0.07], [0.09, 0.09, 0.3]);
      add(G.cone, LM.pinkDark, [0.06, 0.06, 0.07], [0.09, -0.09, 0.3]);
      for (const y of [-0.07, 0.07]) add(G.ball, LM.ink, [0.02, 0.02, 0.02], [0.17, y, 0.26]);
      for (const y of [-0.025, 0.025]) add(G.ball, LM.ink, [0.012, 0.012, 0.012], [0.255, y, 0.19]);
      add(G.ball, LM.pinkDark, [0.03, 0.03, 0.03], [-0.21, 0, 0.23]);
      break;
    case "annaga": // 이불 덮인 침대
      add(G.box, M.wood, [0.42, 0.24, 0.07], [0, 0, 0.03]);
      add(G.box, M.wood, [0.04, 0.24, 0.22], [-0.2, 0, 0.03]);
      add(G.box, M.snow, [0.1, 0.16, 0.05], [-0.12, 0, 0.1]);
      add(G.box, LM.quilt, [0.27, 0.25, 0.09], [0.07, 0, 0.1]);
      add(G.ball, LM.quilt, [0.11, 0.1, 0.07], [0.05, 0, 0.19]);
      break;
    case "sosim": // 덤불 뒤에 숨은 눈
      add(G.ball, M.leaf2, [0.2, 0.18, 0.17], [0, 0, 0.12]);
      add(G.ball, M.leaf, [0.13, 0.13, 0.12], [0.1, 0.08, 0.1]);
      add(G.ball, M.snow, [0.12, 0.11, 0.05], [0, 0, 0.27]);
      for (const y of [-0.06, 0.06]) {
        add(G.ball, M.snow, [0.035, 0.035, 0.035], [0.18, y, 0.16]);
        add(G.ball, LM.ink, [0.018, 0.018, 0.018], [0.21, y, 0.16]);
      }
      break;
    case "kkadarop": // 조건표 게시판
      for (const y of [-0.12, 0.12]) add(G.box, M.trunk, [0.03, 0.03, 0.4], [0, y, 0]);
      add(G.box, LM.ivory, [0.03, 0.32, 0.26], [0, 0, 0.14]);
      for (const [z, ok] of [[0.33, false], [0.27, false], [0.21, false], [0.16, true]] as [number, boolean][]) {
        add(G.box, ok ? M.green : M.red, [0.035, 0.04, 0.035], [0.003, -0.1, z]);
        add(G.box, LM.stone, [0.035, 0.15, 0.015], [0.003, 0.03, z + 0.01]);
      }
      break;
    case "motij": // 편지 쌓인 우체통
      add(G.box, M.trunk, [0.04, 0.04, 0.22], [0, 0, 0]);
      add(G.box, M.red, [0.2, 0.13, 0.13], [0, 0, 0.22]);
      add(G.box, M.snow, [0.21, 0.14, 0.02], [0, 0, 0.35]);
      add(G.box, LM.ivory, [0.1, 0.07, 0.02], [0.17, 0.1, 0.0], [0, 0, 0.5]);
      add(G.box, LM.ivory, [0.1, 0.07, 0.02], [0.12, -0.14, 0.0], [0, 0, -0.4]);
      add(G.ball, LM.hot, [0.03, 0.03, 0.03], [0.11, 0, 0.3]);
      break;
    case "baraman": // 등대
      add(G.trunk, M.snow, [0.75, 0.75, 0.3], [0, 0, 0]);
      add(G.trunk, M.red, [0.62, 0.62, 0.28], [0, 0, 0.18]);
      add(G.trunk, M.snow, [0.5, 0.5, 0.26], [0, 0, 0.34]);
      add(G.ball, M.window, [0.07, 0.07, 0.07], [0, 0, 0.55]);
      add(G.cone, M.red, [0.1, 0.1, 0.05], [0, 0, 0.6]);
      break;
    case "sseom": // 한쪽으로 기운 시소
      add(G.roof, M.trunk, [0.08, 0.08, 0.1], [0, 0, 0]);
      add(G.box, M.wood, [0.56, 0.08, 0.03], [0, 0, 0.1], [0, 0.28, 0]);
      add(G.ball, LM.hot, [0.06, 0.06, 0.06], [-0.24, 0, 0.26]);
      add(G.ball, LM.stone, [0.05, 0.05, 0.05], [0.24, 0, 0.1]);
      break;
    case "choeae": // 무대와 응원봉
      add(G.box, LM.stage, [0.42, 0.3, 0.07], [0, 0, 0]);
      add(G.box, LM.ink, [0.42, 0.03, 0.3], [0, 0.14, 0.07]);
      add(G.star, M.gold, [0.16, 0.05, 0.16], [0, 0.11, 0.24]);
      [LM.hot, LM.sky, M.gold].forEach((mat, k) => {
        add(G.ball, mat, [0.035, 0.035, 0.035], [-0.15 + k * 0.15, 0.13, 0.4]);
        add(G.box, M.snow, [0.015, 0.015, 0.1], [-0.15 + k * 0.15, -0.2, 0]);
        add(G.ball, mat, [0.03, 0.03, 0.04], [-0.15 + k * 0.15, -0.2, 0.12]);
      });
      break;
    case "honja": // 혼자 치는 텐트
      add(G.roof, LM.orange, [0.24, 0.24, 0.26], [0, 0, 0], [0, 0, Math.PI / 4]);
      add(G.box, M.deerDark, [0.02, 0.1, 0.14], [0.165, 0, 0]);
      add(G.box, M.snow, [0.06, 0.06, 0.03], [0.02, 0.02, 0.24]);
      add(G.box, LM.sky, [0.07, 0.07, 0.06], [0.3, 0.12, 0]);
      break;
    case "gwichan": // 일어나기 귀찮은 소파
      add(G.box, LM.sofa, [0.4, 0.18, 0.09], [0, 0, 0]);
      add(G.box, LM.sofa, [0.4, 0.06, 0.2], [0, 0.1, 0]);
      for (const x of [-0.2, 0.2]) add(G.box, LM.sofa, [0.06, 0.2, 0.15], [x, 0, 0]);
      add(G.box, M.green, [0.24, 0.1, 0.05], [-0.02, -0.01, 0.09]);
      add(G.ball, M.skin, [0.05, 0.05, 0.05], [0.14, -0.01, 0.14]);
      break;
    case "moreu": // 물음표 동상
      add(G.box, LM.stone, [0.2, 0.2, 0.08], [0, 0, 0]);
      add(G.box, M.gold, [0.05, 0.05, 0.05], [0, 0, 0.12]);
      add(G.box, M.gold, [0.05, 0.05, 0.1], [0, 0, 0.2]);
      add(G.box, M.gold, [0.05, 0.1, 0.05], [0, 0.03, 0.29]);
      add(G.box, M.gold, [0.05, 0.05, 0.12], [0, 0.07, 0.3]);
      add(G.box, M.gold, [0.05, 0.19, 0.05], [0, 0, 0.42]);
      add(G.box, M.gold, [0.05, 0.05, 0.08], [0, -0.07, 0.36]);
      break;
    default:
      return null;
  }
  return g;
}

/** 세로로 긴 화면(휴대폰)에서는 지구본이 화면 폭을 넘지 않도록 더 멀리서 본다 */
function portraitZoom() {
  const aspect = window.innerWidth / window.innerHeight;
  return aspect >= 1 ? 1 : Math.min(2.2, 1 / aspect ** 0.9);
}

/** 산타 썰매. 앞(+X)에 순록 두 마리, 뒷자리 승객 옷은 가는 섬의 색. 위는 +Z. */
function makeSleigh(passengerMat: THREE.Material) {
  const g = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, s: [number, number, number], p: [number, number, number]) => {
    const m = new THREE.Mesh(geo, mat);
    m.scale.set(...s);
    m.position.set(...p);
    g.add(m);
  };
  // 썰매 몸통, 앞 가림판, 등받이, 금테, 날
  add(G.box, M.red, [1.6, 0.8, 0.35], [0, 0, 0.2]);
  add(G.box, M.red, [0.18, 0.8, 0.55], [0.86, 0, 0.3]);
  add(G.box, M.red, [0.15, 0.8, 0.62], [-0.8, 0, 0.3]);
  add(G.box, M.gold, [1.72, 0.86, 0.06], [0, 0, 0.52]);
  for (const y of [-0.34, 0.34]) {
    add(G.box, M.gold, [2.05, 0.07, 0.06], [0.05, y, 0]);
    add(G.box, M.gold, [0.06, 0.06, 0.2], [-0.5, y, 0.04]);
    add(G.box, M.gold, [0.06, 0.06, 0.2], [0.5, y, 0.04]);
  }
  // 선물 자루, 승객, 산타
  add(G.ball, M.wood, [0.3, 0.3, 0.36], [-0.5, 0, 0.78]);
  add(G.box, passengerMat, [0.34, 0.42, 0.38], [-0.05, 0, 0.5]);
  add(G.ball, M.skin, [0.19, 0.19, 0.19], [-0.05, 0, 1.04]);
  add(G.box, M.red, [0.38, 0.48, 0.44], [0.42, 0, 0.5]);
  add(G.ball, M.skin, [0.2, 0.2, 0.2], [0.42, 0, 1.1]);
  add(G.ball, M.snow, [0.14, 0.17, 0.13], [0.54, 0, 1.0]);
  add(G.cone, M.red, [0.2, 0.2, 0.17], [0.42, 0, 1.2]);
  add(G.ball, M.snow, [0.07, 0.07, 0.07], [0.42, 0, 1.56]);
  // 순록 두 마리와 고삐
  for (const y of [-0.28, 0.28]) {
    add(G.box, M.trunk, [0.7, 0.26, 0.28], [1.95, y, 0.3]);
    for (const x of [1.7, 2.2]) for (const d of [-0.08, 0.08]) add(G.box, M.deerDark, [0.07, 0.07, 0.32], [x, y + d, 0]);
    add(G.box, M.trunk, [0.16, 0.18, 0.36], [2.24, y, 0.5]);
    add(G.box, M.trunk, [0.3, 0.2, 0.2], [2.38, y, 0.8]);
    for (const d of [-0.07, 0.07]) add(G.box, M.antler, [0.04, 0.04, 0.26], [2.3, y + d, 1.0]);
    add(G.ball, y > 0 ? M.red : M.deerDark, [0.06, 0.06, 0.06], [2.55, y, 0.88]);
    add(G.box, M.gold, [0.85, 0.03, 0.03], [1.28, y, 0.52]);
  }
  return g;
}

function makeIsland(island: Island, pop: number, radiusDeg: number) {
  const hub = island.id === CHRISTMAS_ID;
  const seed = hash(island.id);
  const r = rng(seed);
  const color = islandColor(island);
  const g = new THREE.Group();

  // 층: 얼음(모래) 가장자리 → 절벽 → 눈 덮인 윗면 → 언덕. 윤곽과 절벽 높이는 섬마다 다르다.
  const form = islandForm(island.id, seed, hub);
  const cliff = 0.13 * (form.cliff ?? 1);
  const rim = hub ? M.ice : form.beach ? lambert("#f3dc9a") : lambert(mix(color, "#ffffff", 0.45));
  g.add(tier(formShape(form, 1.18), 0.07, 0, rim, -0.06));
  g.add(tier(formShape(form, 0.95), cliff, 0.03, lambert(hub ? "#e0503f" : mix(color, "#0b1230", 0.12)), 0.02));
  const snowZ = 0.06 + cliff;
  g.add(tier(formShape(form, 0.86), 0.05, 0.03, M.snow, snowZ));
  const top = snowZ + 0.08;
  const hill = new THREE.Mesh(G.dome, M.snow2);
  const ha = r() * Math.PI * 2;
  const hk = form.hill ?? 1;
  hill.scale.set(0.34 * hk, 0.28 * hk, 0.16 * hk);
  const hd = insideForm(form, 0.7, Math.cos(ha) * 0.34, Math.sin(ha) * 0.34) ? 0.34 : 0.1;
  hill.position.set(Math.cos(ha) * hd, Math.sin(ha) * hd, top - 0.02);
  g.add(hill);

  // 윤곽 밖(초승달의 파인 곳 등)에 놓이지 않도록 안쪽으로 당긴다
  const place = (obj: THREE.Object3D, dist: number, angle: number, z = top) => {
    let d = dist;
    while (d > 0.05 && !insideForm(form, 0.8, Math.cos(angle) * d, Math.sin(angle) * d)) d *= 0.8;
    obj.position.set(Math.cos(angle) * d, Math.sin(angle) * d, z);
    g.add(obj);
  };

  // 가장자리 바위
  for (let k = 0; k < (form.rocks ?? 0); k++) {
    const p = form.pts[Math.floor((k / (form.rocks ?? 1)) * form.pts.length + r() * 2) % form.pts.length];
    const rock = new THREE.Mesh(G.ball, LM_ROCK);
    rock.scale.set(0.09 + r() * 0.06, 0.08 + r() * 0.05, 0.07 + r() * 0.06);
    rock.position.set(p.x * 1.08, p.y * 1.08, 0.02);
    g.add(rock);
  }
  // 혼자 떨어진 작은 섬
  if (form.islet) {
    const islet = new THREE.Group();
    const small = { pts: form.pts.map((p) => p.clone().multiplyScalar(0.24)) } as Form;
    islet.add(tier(formShape(small, 1.1), 0.05, 0, rim, -0.06));
    islet.add(tier(formShape(small, 0.9), 0.1, 0.02, lambert(mix(color, "#0b1230", 0.12)), 0.0));
    const t = makeTree(0.1);
    t.position.z = 0.12;
    islet.add(t);
    islet.position.set(1.32, -0.62, 0);
    g.add(islet);
  }

  if (hub) {
    place(makeTree(0.36, true), 0, 0);
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      // 전구 줄
      const bulb = new THREE.Mesh(G.ball, k % 2 ? M.gold : M.red);
      bulb.scale.setScalar(0.035);
      place(bulb, 0.42, a, top + 0.05);
      if (k % 2 === 0) place(makeTree(0.14 + r() * 0.04), 0.62 + r() * 0.08, a + 0.3);
      else if (k % 4 === 1) place(makeCabin(0.14, a), 0.6, a + 0.2);
      else place(makeGift(0.1, k % 3 === 0), 0.32, a);
    }
  } else {
    // 오두막은 주민 셋마다 하나씩, 나무는 주민 수만큼 늘어난다
    const cabins = Math.min(1 + Math.floor(pop / 3), 4);
    const trees = Math.min(2 + pop, 9);
    const base = r() * Math.PI * 2;
    // 한가운데는 섬의 테마 조형물, 오두막은 그 둘레에 선다
    const landmark = makeLandmark(island.id);
    if (landmark) {
      landmark.scale.setScalar(1.25);
      landmark.rotation.z = base;
      place(landmark, 0, 0);
    }
    for (let k = 0; k < cabins; k++) {
      const a = base + 0.9 + (k / cabins) * Math.PI * 2;
      place(makeCabin(0.17, a + Math.PI / 2), 0.4, a);
    }
    for (let k = 0; k < trees; k++) {
      const a = base + 0.5 + (k / trees) * Math.PI * 2 + (r() - 0.5) * 0.3;
      place(makeTree(0.15 + r() * 0.06), 0.5 + r() * 0.16, a);
    }
    if (pop >= 2) place(makeGift(0.07, r() > 0.5), 0.22, base + 1.2);
  }

  const units = GLOBE_R * Math.sin((radiusDeg * Math.PI) / 180);
  g.scale.setScalar(units);
  return g;
}

type IslandDatum = { id: string; lat: number; lng: number; island: Island; pop: number; radiusDeg: number };
type LabelDatum = IslandDatum & { online: number; mine: boolean };

/** 이보다 가까이 확대하면 그 섬에 들어간다 (고도, 지구 반지름 = 1) */
const ZOOM_ENTER_ALTITUDE = 0.33;

export default function GlobeView({ stats, myIslandId, focusId, autoRotate, flight, onSelect, onZoomInto, inRoom }: Props) {
  const globeRef = useRef<GlobeMethods | undefined>(undefined);
  /** 광장(섬 화면)이 지구본을 다 가리고 있는 동안은 그리지 않는다 */
  const hiddenRef = useRef(false);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  useEffect(() => {
    const update = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  const material = useMemo(
    () =>
      new THREE.MeshPhongMaterial({
        map: oceanTexture(),
        emissive: new THREE.Color("#0a1f44"),
        emissiveIntensity: 0.35,
        shininess: 12,
      }),
    [],
  );

  // 주민 수가 바뀔 때만 섬을 다시 만든다 (접속자 수 변화로는 다시 만들지 않음)
  const popKey = ISLANDS.map((i) => stats[i.id]?.population ?? 0).join(",");
  const islandsData: IslandDatum[] = useMemo(() => {
    const pops = popKey.split(",").map(Number);
    const maxPop = Math.max(0, ...ISLANDS.map((i, idx) => (i.id === CHRISTMAS_ID ? 0 : pops[idx])));
    return ISLANDS.map((i, idx) => ({
      id: i.id,
      lat: i.lat,
      lng: i.lng,
      island: i,
      pop: pops[idx],
      radiusDeg: i.id === CHRISTMAS_ID ? HUB_RADIUS_DEG : radiusFor(pops[idx], maxPop),
    }));
  }, [popKey]);

  const onlineKey = ISLANDS.map((i) => stats[i.id]?.online ?? 0).join(",");
  const labels: LabelDatum[] = useMemo(() => {
    const online = onlineKey.split(",").map(Number);
    const idx = Object.fromEntries(ISLANDS.map((i, k) => [i.id, k]));
    return islandsData.map((d) => ({ ...d, online: online[idx[d.id]], mine: d.id === myIslandId }));
  }, [islandsData, onlineKey, myIslandId]);

  const rings = useMemo(
    () => labels.filter((l) => l.online > 0).map((l) => ({ lat: l.lat, lng: l.lng, color: islandColor(l.island) })),
    [labels],
  );

  // 크리스마스섬에서 주민이 사는 섬마다 이어지는 썰매 길
  const arcs = useMemo(
    () =>
      islandsData
        .filter((d) => d.id !== CHRISTMAS_ID && d.pop > 0)
        .map((d) => ({ startLat: 90, startLng: d.lng, endLat: d.lat, endLng: d.lng, color: islandColor(d.island) })),
    [islandsData],
  );
  const arcColor = useCallback((a: object) => ["rgba(255,236,170,0.85)", (a as { color: string }).color], []);
  const [reduced] = useState(() => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  // 북극 하늘의 오로라와 바다에 떠다니는 빙산
  useEffect(() => {
    const g = globeRef.current;
    if (!g) return;
    const scene = g.scene();
    const group = new THREE.Group();
    const V = (lat: number, lng: number, alt: number) => {
      const c = g.getCoords(lat, lng, alt);
      return new THREE.Vector3(c.x, c.y, c.z);
    };

    // 오로라: 위쪽으로 갈수록 투명해지는 빛의 커튼이 천천히 일렁인다
    const N = 80;
    const ribbons = [
      { lat: 70, from: -175, span: 200, c: ["#58f5b0", "#3bd6ff"], phase: 0 },
      { lat: 73.5, from: 15, span: 170, c: ["#b88bff", "#ff8fd0"], phase: 2.1 },
      { lat: 67, from: 120, span: 130, c: ["#7dffb3", "#58c7ff"], phase: 4.2 },
    ].map((rb) => {
      const pos = new Float32Array((N + 1) * 2 * 3);
      const col = new Float32Array((N + 1) * 2 * 3);
      const c0 = new THREE.Color(rb.c[0]);
      const c1 = new THREE.Color(rb.c[1]);
      for (let i = 0; i <= N; i++) {
        const f = i / N;
        const c = c0.clone().lerp(c1, f).multiplyScalar(Math.sin(Math.PI * f) * 0.95);
        col.set([c.r, c.g, c.b], i * 6);
        col.set([0, 0, 0], i * 6 + 3);
      }
      const idx: number[] = [];
      for (let i = 0; i < N; i++) {
        const a = i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
      geo.setIndex(idx);
      const mat = new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.6,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      group.add(mesh);
      return { rb, geo, pos, mat };
    });
    const drawAurora = (time: number) => {
      for (const { rb, geo, pos } of ribbons) {
        for (let i = 0; i <= N; i++) {
          const f = i / N;
          const lng = rb.from + rb.span * f;
          const lat = rb.lat + 2.4 * Math.sin(f * 9 + time * 0.0006 + rb.phase);
          const h = 0.06 + 0.015 * Math.sin(f * 5 + time * 0.0009);
          const b = V(lat, lng, h);
          const t = V(lat + 1.2, lng, h + 0.15 + 0.035 * Math.sin(f * 7 + time * 0.0011 + rb.phase));
          pos.set([b.x, b.y, b.z], i * 6);
          pos.set([t.x, t.y, t.z], i * 6 + 3);
        }
        geo.attributes.position.needsUpdate = true;
      }
    };

    // 빙산: 섬과 겹치지 않는 바다에 흩어 둔다
    const r = rng(7);
    const near = (lat: number, lng: number) =>
      ISLANDS.some((i) => {
        const rad = Math.PI / 180;
        const cos =
          Math.sin(i.lat * rad) * Math.sin(lat * rad) + Math.cos(i.lat * rad) * Math.cos(lat * rad) * Math.cos((i.lng - lng) * rad);
        return Math.acos(Math.min(1, cos)) / rad < (i.id === CHRISTMAS_ID ? 14 : 11);
      });
    const bergs: { m: THREE.Group; base: THREE.Vector3; up: THREE.Vector3; ph: number }[] = [];
    for (let k = 0, tries = 0; k < 26 && tries < 400; tries++) {
      const lat = 30 + r() * 45;
      const lng = -180 + r() * 360;
      if (near(lat, lng)) continue;
      k++;
      const m = new THREE.Group();
      const body = new THREE.Mesh(G.ball, M.snow);
      body.scale.set(1, 0.8, 0.55);
      const foot = new THREE.Mesh(G.ball, M.ice);
      foot.scale.set(1.25, 1.05, 0.25);
      foot.position.z = -0.2;
      m.add(foot, body);
      m.scale.setScalar(0.7 + r() * 0.9);
      const up = V(lat, lng, 0).normalize();
      const base = V(lat, lng, 0.002);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), up);
      m.rotateZ(r() * Math.PI * 2);
      m.position.copy(base);
      group.add(m);
      bergs.push({ m, base, up, ph: r() * 6 });
    }

    scene.add(group);
    drawAurora(0);
    let raf = 0;
    if (!reduced) {
      const loop = (time: number) => {
        raf = requestAnimationFrame(loop);
        if (hiddenRef.current) return;
        drawAurora(time);
        for (const b of bergs) b.m.position.copy(b.base).addScaledVector(b.up, 0.12 * Math.sin(time * 0.0012 + b.ph));
      };
      raf = requestAnimationFrame(loop);
    }
    return () => {
      cancelAnimationFrame(raf);
      scene.remove(group);
      for (const { geo, mat } of ribbons) {
        geo.dispose();
        mat.dispose();
      }
    };
  }, [reduced]);

  // 처음 시점: 북극을 비스듬히 내려다보기
  useEffect(() => {
    globeRef.current?.pointOfView({ lat: 76, lng: -110, altitude: 1.35 * portraitZoom() }, 0);
  }, []);

  useEffect(() => {
    const g = globeRef.current;
    if (!g) return;
    const c = g.controls();
    c.autoRotate = autoRotate;
    c.autoRotateSpeed = 0.35;
    c.enablePan = false;
    c.minDistance = 122;
    c.maxDistance = 600;
  }, [autoRotate]);

  // 스크롤로 섬 가까이 확대하면 그 섬에 들어간다. 경계를 넘어 들어올 때 한 번만 알린다.
  const onZoomRef = useRef(onZoomInto);
  onZoomRef.current = onZoomInto;
  const visibleRef = useRef<IslandDatum[]>([]);
  visibleRef.current = islandsData;
  const flightRef = useRef(flight);
  flightRef.current = flight;
  useEffect(() => {
    const g = globeRef.current;
    if (!g) return;
    const c = g.controls();
    let near = false;
    const onChange = () => {
      const pov = g.pointOfView();
      if (pov.altitude > ZOOM_ENTER_ALTITUDE + 0.08) near = false;
      if (near || flightRef.current || pov.altitude > ZOOM_ENTER_ALTITUDE) return;
      const rad = Math.PI / 180;
      // 화면 가운데에서 가장 가까운 섬 (섬을 눌러 다가가면 시점이 섬보다 조금 남쪽이라 넉넉히 잡는다)
      let hit: IslandDatum | null = null;
      let best = 18;
      for (const d of visibleRef.current) {
        const cos =
          Math.sin(d.lat * rad) * Math.sin(pov.lat * rad) +
          Math.cos(d.lat * rad) * Math.cos(pov.lat * rad) * Math.cos((d.lng - pov.lng) * rad);
        const deg = Math.acos(Math.min(1, Math.max(-1, cos))) / rad;
        if (deg < best) {
          best = deg;
          hit = d;
        }
      }
      if (!hit) return;
      near = true;
      onZoomRef.current(hit.id);
    };
    c.addEventListener("change", onChange);
    return () => c.removeEventListener("change", onChange);
  }, []);

  // 확대해서 들어갔던 광장에서 나오면 섬이 한눈에 보이는 거리로 물러난다
  useEffect(() => {
    const g = globeRef.current;
    if (!g) return;
    if (inRoom) {
      // 광장이 다 나타난 뒤(.scene 페이드 0.45초)에 멈춰야 비쳐 보이는 동안 화면이 굳지 않는다
      const t = setTimeout(() => {
        hiddenRef.current = true;
        g.pauseAnimation();
      }, SCENE_FADE_MS);
      return () => clearTimeout(t);
    }
    hiddenRef.current = false;
    g.resumeAnimation();
    const pov = g.pointOfView();
    if (pov.altitude < 0.6) g.pointOfView({ ...pov, lat: pov.lat - 8, altitude: 0.95 * portraitZoom() }, 700);
  }, [inRoom]);

  useEffect(() => {
    const g = globeRef.current;
    if (!g || !focusId) return;
    const i = ISLANDS.find((x) => x.id === focusId);
    if (!i) return;
    if (i.id === CHRISTMAS_ID) g.pointOfView({ lat: 66, lng: g.pointOfView().lng, altitude: 1.2 * portraitZoom() }, 1200);
    else g.pointOfView({ lat: i.lat - 14, lng: i.lng, altitude: 0.95 * portraitZoom() }, 1200);
  }, [focusId]);

  // 산타 썰매가 지구본 위를 날아 섬까지 데려다준다
  useEffect(() => {
    const g = globeRef.current;
    if (!g || !flight) return;
    const to = ISLANDS.find((x) => x.id === flight.to);
    if (!to) return;
    const arrive = () => {
      if (to.id === CHRISTMAS_ID) g.pointOfView({ lat: 66, lng: g.pointOfView().lng, altitude: 1.2 * portraitZoom() }, 0);
      else g.pointOfView({ lat: to.lat - 14, lng: to.lng, altitude: 0.95 * portraitZoom() }, 0);
    };
    // '동작 줄이기'를 켠 사용자(짧은 시간으로 넘어옴)에게는 썰매·따라가는 카메라 없이 도착 시점만 맞춘다
    if (flight.ms < 1000) {
      arrive();
      return;
    }
    const from = ISLANDS.find((x) => x.id === flight.from);
    const unit = (lat: number, lng: number) => {
      const c = g.getCoords(lat, lng, 0);
      return new THREE.Vector3(c.x, c.y, c.z).normalize();
    };
    const b = unit(to.lat, to.lng);
    const a = from && from.id !== to.id ? unit(from.lat, from.lng) : unit(to.lat - 30, to.lng - 35);
    const angle = a.angleTo(b);
    const axis = new THREE.Vector3().crossVectors(a, b).normalize();
    // 대원(가장 짧은 길)을 따라간다. 앞쪽 40% 즈음 가장 높이 떴다가 길게 미끄러져 내려와
    // 끝에서는 수평으로 내려앉는다(sin²이라 끝 기울기가 0). 가까운 섬일수록 낮게 난다.
    const peak = Math.min(0.2, 0.06 + 0.3 * angle);
    const at = (t: number) =>
      a
        .clone()
        .applyAxisAngle(axis, angle * t)
        .multiplyScalar(GLOBE_R * (1.07 + peak * Math.sin(Math.PI * Math.max(0, t) ** 0.7) ** 2));

    const passengerMat = lambert(islandColor(to));
    const sleigh = makeSleigh(passengerMat);
    sleigh.scale.setScalar(GLOBE_R * 0.06);
    const sparks = Array.from({ length: 14 }, (_, k) => {
      const m = new THREE.Mesh(G.ball, k % 3 ? M.gold : M.snow);
      m.visible = false;
      return m;
    });
    const scene = g.scene();
    scene.add(sleigh, ...sparks);

    // 카메라는 썰매 옆·뒤에서 비스듬히 따라간다. 지구본 카메라는 늘 중심을 보므로,
    // 썰매에서 옆으로 CHASE_DEG만큼 떨어진 곳 위에 두면 썰매가 입체로(옆모습이) 보인다.
    const CHASE_DEG = (17 * Math.PI) / 180;
    const ease = (raw: number) => (raw < 0.5 ? 2 * raw * raw : 1 - (-2 * raw + 2) ** 2 / 2);
    const frame = (t: number) => {
      const p = at(t);
      const up = p.clone().normalize();
      const step = t < 0.98 ? at(t + 0.02).sub(p) : p.clone().sub(at(t - 0.02));
      // 오르내리는 기울기는 30%만 따라가서, 내려올 때 썰매 머리가 땅으로 꽂히지 않게 한다
      const fwd = step.addScaledVector(up, -0.7 * step.dot(up)).normalize();
      const left = new THREE.Vector3().crossVectors(up, fwd).normalize();
      return { p, up, fwd, left };
    };
    // 남쪽(화면 아래)에서 올려다보도록 옆 방향을 고른다
    const side = frame(0.5).left.y < 0 ? 1 : -1;
    const chase = (t: number) => {
      const { up, fwd, left } = frame(t);
      const dir = up
        .clone()
        .multiplyScalar(Math.cos(CHASE_DEG))
        .addScaledVector(left, side * Math.sin(CHASE_DEG) * 0.85)
        .addScaledVector(fwd, -Math.sin(CHASE_DEG) * 0.5)
        .normalize();
      const geo = g.toGeoCoords(dir.multiplyScalar(GLOBE_R));
      return { lat: geo.lat, lng: geo.lng, altitude: 1.05 * portraitZoom() };
    };
    const FOLLOW_FROM = 0.22;
    g.pointOfView(chase(ease(FOLLOW_FROM)), flight.ms * FOLLOW_FROM);

    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const raw = Math.min(1, (now - start) / flight.ms);
      const t = ease(raw);
      const { p, up, fwd, left } = frame(t);
      const top = new THREE.Vector3().crossVectors(fwd, left);
      sleigh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(fwd, left, top));
      sleigh.position.copy(p).addScaledVector(up, Math.sin(now / 130) * 0.5);
      if (raw >= FOLLOW_FROM) g.pointOfView(chase(t), 0);
      sparks.forEach((m, k) => {
        const tk = t - (k + 1) * 0.014;
        m.visible = tk > 0 && raw < 1;
        if (!m.visible) return;
        m.position.copy(at(tk)).addScaledVector(up, Math.sin(now / 90 + k * 1.7) * 0.9);
        m.scale.setScalar(GLOBE_R * 0.012 * (1 - k / sparks.length));
      });
      if (raw < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      scene.remove(sleigh, ...sparks);
      // 대피소에서 지도로 돌아왔을 때 도착한 섬이 보이도록 시점을 맞춰 둔다
      arrive();
      passengerMat.dispose();
    };
  }, [flight]);

  const makeObject = useCallback((d: object) => {
    const o = d as IslandDatum;
    const g = makeIsland(o.island, o.pop, o.radiusDeg);
    // 아직 아무도 없는 섬은 안개 낀 실루엣으로 보여 준다
    if (o.id !== CHRISTMAS_ID && o.pop === 0)
      g.traverse((m) => {
        if (m instanceof THREE.Mesh) m.material = GHOST_MAT;
      });
    return g;
  }, []);
  const onObjectClick = useCallback((d: object) => onSelectRef.current((d as IslandDatum).id), []);
  // 이름표는 섬 크기에 맞춰 띄운다 (큰 섬일수록 나무·오두막이 높다)
  const labelAltitude = useCallback((d: object) => {
    const o = d as IslandDatum;
    return o.id === CHRISTMAS_ID ? 0.2 : 0.03 + o.radiusDeg * 0.011;
  }, []);
  const makeLabel = useCallback((d: object) => {
    const { island, pop, online, id, mine } = d as LabelDatum;
    const el = document.createElement("button");
    const ghost = id !== CHRISTMAS_ID && pop === 0;
    el.className = "island-label" + (mine ? " mine" : "") + (id === CHRISTMAS_ID ? " hub" : "") + (ghost ? " ghost" : "");
    el.innerHTML = ghost
      ? `<span class="plate"><span class="nm">${island.emoji} ${island.name}</span><span class="num empty">아직 아무도 없어요</span></span>`
      : `<span class="plate"><span class="nm">${island.emoji} ${island.name}</span>` +
        `<span class="num"><small class="acc">누적</small>${pop}<small>명</small></span></span>` +
        (online ? `<span class="ct"><b>● ${online}명 접속 중</b></span>` : "");
    el.setAttribute(
      "aria-label",
      ghost ? `${island.name}, 아직 아무도 없어요` : `${island.name}, 누적 주민 ${pop}명${online ? `, ${online}명 접속 중` : ""}`,
    );
    el.style.pointerEvents = "auto";
    el.onclick = (e) => {
      e.stopPropagation();
      onSelectRef.current(id);
    };
    return el;
  }, []);
  const ringColor = useCallback((r: object) => {
    const c = (r as { color: string }).color;
    return (t: number) => `${c}${Math.round((1 - t) * 255).toString(16).padStart(2, "0")}`;
  }, []);

  return (
    <Globe
      ref={globeRef}
      width={size.w}
      height={size.h}
      backgroundColor="rgba(0,0,0,0)"
      globeMaterial={material}
      showAtmosphere
      atmosphereColor="#a5d8ff"
      atmosphereAltitude={0.22}
      objectsData={islandsData}
      objectLat="lat"
      objectLng="lng"
      objectAltitude={0}
      objectFacesSurfaces
      objectThreeObject={makeObject}
      onObjectClick={onObjectClick}
      htmlElementsData={labels}
      htmlLat="lat"
      htmlLng="lng"
      htmlAltitude={labelAltitude}
      htmlElement={makeLabel}
      ringsData={rings}
      ringColor={ringColor}
      ringMaxRadius={7}
      ringPropagationSpeed={2.5}
      ringRepeatPeriod={1400}
      arcsData={arcs}
      arcColor={arcColor}
      arcAltitude={0.04}
      arcStroke={0.35}
      arcDashLength={0.05}
      arcDashGap={0.035}
      arcDashAnimateTime={reduced ? 0 : 6000}
      arcsTransitionDuration={0}
    />
  );
}
