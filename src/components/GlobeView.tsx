"use client";
/* eslint-disable react-hooks/refs -- 지구본 콜백에서 최신 onSelect를 ref로 읽음 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Globe, { type GlobeMethods } from "react-globe.gl";
import * as THREE from "three";
import { CHRISTMAS_ID, ISLANDS, islandColor, type Island } from "@/lib/islands";

export type IslandStat = { population: number; online: number };

type Props = {
  stats: Record<string, IslandStat>;
  myIslandId: string | null;
  focusId: string | null;
  autoRotate: boolean;
  /** 산타 썰매가 from 섬에서 to 섬까지 ms 동안 날아간다. from이 없으면 근처 바다에서 날아온다. */
  flight: { from: string | null; to: string; key: number; ms: number } | null;
  onSelect: (id: string) => void;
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
  for (let i = 0; i < 120; i++) {
    const y = Math.floor(Math.pow(r(), 1.6) * 50);
    g.fillStyle = r() > 0.4 ? "rgba(235,245,255,0.7)" : "rgba(190,220,250,0.55)";
    g.fillRect(Math.floor(r() * 1024), y, 4 + Math.floor(r() * 12), 2 + Math.floor(r() * 3));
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

function blobShape(seed: number, scale: number, wobble = 1) {
  const pts: THREE.Vector2[] = [];
  const N = 22;
  for (let k = 0; k < N; k++) {
    const t = (k / N) * Math.PI * 2;
    const w =
      1 +
      wobble * (0.15 * Math.sin(t * 3 + (seed % 7)) + 0.08 * Math.sin(t * 5 + (seed % 11)) + 0.05 * Math.sin(t * 8 + (seed % 5)));
    pts.push(new THREE.Vector2(Math.cos(t) * w * scale, Math.sin(t) * w * scale));
  }
  const shape = new THREE.Shape();
  shape.moveTo(pts[0].x, pts[0].y);
  shape.splineThru([...pts.slice(1), pts[0]]);
  return shape;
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

  // 층: 얼음 가장자리 → 절벽 → 눈 덮인 윗면 → 언덕
  const wob = hub ? 0.45 : 1;
  g.add(tier(blobShape(seed, 1.18, wob), 0.07, 0, hub ? M.ice : lambert(mix(color, "#ffffff", 0.45)), -0.06));
  g.add(tier(blobShape(seed, 0.95, wob), 0.13, 0.03, lambert(hub ? "#e0503f" : mix(color, "#0b1230", 0.12)), 0.02));
  g.add(tier(blobShape(seed, 0.86, wob), 0.05, 0.03, M.snow, 0.19));
  const top = 0.27;
  const hill = new THREE.Mesh(G.dome, M.snow2);
  const ha = r() * Math.PI * 2;
  hill.scale.set(0.34, 0.28, 0.16);
  hill.position.set(Math.cos(ha) * 0.34, Math.sin(ha) * 0.34, top - 0.02);
  g.add(hill);

  const place = (obj: THREE.Object3D, dist: number, angle: number, z = top) => {
    obj.position.set(Math.cos(angle) * dist, Math.sin(angle) * dist, z);
    g.add(obj);
  };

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
    for (let k = 0; k < cabins; k++) {
      const a = base + (k / cabins) * Math.PI * 2;
      place(makeCabin(0.2, a + Math.PI / 2), cabins === 1 ? 0.08 : 0.34, a);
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

export default function GlobeView({ stats, myIslandId, focusId, autoRotate, flight, onSelect }: Props) {
  const globeRef = useRef<GlobeMethods | undefined>(undefined);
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
    })).filter((d) => d.id === CHRISTMAS_ID || d.pop > 0);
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
    c.minDistance = 140;
    c.maxDistance = 600;
  }, [autoRotate]);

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
    // 대원(가장 짧은 길)을 따라가며, 가운데에서 가장 높이 뜬다
    const at = (t: number) =>
      a
        .clone()
        .applyAxisAngle(axis, angle * t)
        .multiplyScalar(GLOBE_R * (1.07 + 0.2 * Math.sin(Math.PI * t)));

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
      const fwd = (t < 0.98 ? at(t + 0.02).sub(p) : p.clone().sub(at(t - 0.02))).normalize();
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
    return makeIsland(o.island, o.pop, o.radiusDeg);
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
    el.className = "island-label" + (mine ? " mine" : "") + (id === CHRISTMAS_ID ? " hub" : "");
    el.innerHTML =
      `<span class="plate"><span class="nm">${island.emoji} ${island.name}</span>` +
      `<span class="num">${pop}<small>명</small></span></span>` +
      (online ? `<span class="ct"><b>● ${online}명 접속 중</b></span>` : "");
    el.setAttribute("aria-label", `${island.name}, 주민 ${pop}명${online ? `, ${online}명 접속 중` : ""}`);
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
    />
  );
}
