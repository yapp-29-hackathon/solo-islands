"use client";
/* eslint-disable react-hooks/refs, react-hooks/purity, react-hooks/immutability, react-hooks/set-state-in-effect, @next/next/no-img-element -- 게임 루프가 ref로 매 프레임 위치를 읽고, 브라우저 전용 상태를 마운트 뒤에 채움 */

import { useEffect, useMemo, useRef, useState } from "react";
import Globe, { type GlobeMethods } from "react-globe.gl";
import * as THREE from "three";
import { CHRISTMAS_ID, ISLANDS, islandColor, type Island } from "@/lib/islands";

export type IslandStat = { population: number; online: number };

type Props = {
  stats: Record<string, IslandStat>;
  myIslandId: string | null;
  selectedId: string | null;
  focusId: string | null;
  autoRotate: boolean;
  onSelect: (id: string) => void;
};

type IslandFeature = {
  type: "Feature";
  properties: { id: string; color: string; mine: boolean };
  geometry: { type: "Polygon"; coordinates: number[][][] };
};

const toRad = (d: number) => (d * Math.PI) / 180;
const toDeg = (r: number) => (r * 180) / Math.PI;

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** 중심에서 반지름(각도)만큼 떨어진 울퉁불퉁한 섬 테두리 */
function blob(island: Island, radiusDeg: number): number[][] {
  const seed = hash(island.id);
  const lat1 = toRad(island.lat);
  const lng1 = toRad(island.lng);
  const pts: number[][] = [];
  const N = 48;
  for (let k = 0; k <= N; k++) {
    const t = (k % N) / N;
    const theta = t * Math.PI * 2;
    const wobble =
      1 +
      0.18 * Math.sin(theta * 3 + (seed % 7)) +
      0.1 * Math.sin(theta * 5 + (seed % 11)) +
      0.06 * Math.sin(theta * 9 + (seed % 5));
    const d = toRad(radiusDeg * wobble);
    const lat2 = Math.asin(
      Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(theta),
    );
    const lng2 =
      lng1 +
      Math.atan2(
        Math.sin(theta) * Math.sin(d) * Math.cos(lat1),
        Math.cos(d) - Math.sin(lat1) * Math.sin(lat2),
      );
    pts.push([toDeg(lng2), toDeg(lat2)]);
  }
  return pts;
}

/** 북극점을 덮는 크리스마스섬 (경도 -180~180을 한 바퀴 도는 띠) */
function polarCap(edgeLat: number): number[][] {
  const pts: number[][] = [];
  for (let lng = -180; lng <= 180; lng += 6) {
    const wobble = 0.9 * Math.sin(toRad(lng * 4)) + 0.5 * Math.sin(toRad(lng * 7 + 40));
    pts.push([lng, edgeLat + wobble]);
  }
  pts.push([180, 90], [-180, 90], pts[0]);
  return pts.reverse();
}

function mix(hex: string, to: string, t: number) {
  const a = new THREE.Color(hex);
  return "#" + a.lerp(new THREE.Color(to), t).getHexString();
}

function rng(seed: number) {
  let x = seed || 1;
  return () => {
    x = (x * 16807) % 2147483647;
    return (x - 1) / 2147483646;
  };
}

/** 픽셀풍 얼음 바다 텍스처 (위쪽이 북극) */
function oceanTexture() {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 512;
  const g = c.getContext("2d")!;
  const grad = g.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, "#3d74bf");
  grad.addColorStop(0.3, "#1d4b94");
  grad.addColorStop(0.7, "#123a7c");
  grad.addColorStop(1, "#0b2a60");
  g.fillStyle = grad;
  g.fillRect(0, 0, 1024, 512);
  const r = rng(42);
  g.fillStyle = "rgba(120,180,255,0.18)";
  for (let i = 0; i < 1400; i++) g.fillRect(Math.floor(r() * 1024), Math.floor(r() * 512), 6, 2);
  for (let i = 0; i < 170; i++) {
    const y = Math.floor(Math.pow(r(), 1.6) * 62);
    const w = 4 + Math.floor(r() * 14);
    const h = 2 + Math.floor(r() * 3);
    g.fillStyle = r() > 0.4 ? "rgba(235,245,255,0.75)" : "rgba(190,220,250,0.6)";
    g.fillRect(Math.floor(r() * 1024), y, w, h);
  }
  g.fillStyle = "rgba(240,248,255,0.95)";
  g.fillRect(0, 0, 1024, 10);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  return tex;
}

/* 낮은 폴리곤 나무·선물 (모양은 +Z가 하늘 방향) */
const geo = (() => {
  const cone = new THREE.ConeGeometry(1, 2, 6);
  cone.rotateX(Math.PI / 2);
  cone.translate(0, 0, 1);
  const trunk = new THREE.CylinderGeometry(0.18, 0.22, 0.6, 5);
  trunk.rotateX(Math.PI / 2);
  trunk.translate(0, 0, 0.3);
  const box = new THREE.BoxGeometry(1, 1, 1);
  box.translate(0, 0, 0.5);
  const star = new THREE.OctahedronGeometry(0.45);
  const ball = new THREE.IcosahedronGeometry(0.16, 0);
  return { cone, trunk, box, star, ball };
})();
const mat = (() => {
  const m = (color: string) => new THREE.MeshLambertMaterial({ color, flatShading: true });
  return {
    leaf: m("#2f8f5b"),
    leaf2: m("#227548"),
    snow: m("#f4f9ff"),
    trunk: m("#7a4a2a"),
    gold: new THREE.MeshLambertMaterial({ color: "#ffd35a", emissive: "#ffb300", emissiveIntensity: 0.6, flatShading: true }),
    red: m("#d94a3a"),
    green: m("#2e9e6a"),
    ribbon: m("#ffd35a"),
  };
})();

function makeTree(scale: number, big = false) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(geo.trunk, mat.trunk);
  const c1 = new THREE.Mesh(geo.cone, mat.leaf2);
  c1.scale.set(0.95, 0.95, 0.75);
  c1.position.z = 0.35;
  const c2 = new THREE.Mesh(geo.cone, mat.leaf);
  c2.scale.set(0.7, 0.7, 0.6);
  c2.position.z = 1.05;
  const tip = new THREE.Mesh(geo.cone, mat.snow);
  tip.scale.set(0.32, 0.32, 0.3);
  tip.position.z = 1.65;
  g.add(trunk, c1, c2, tip);
  if (big) {
    const star = new THREE.Mesh(geo.star, mat.gold);
    star.position.z = 2.35;
    g.add(star);
    const r = rng(7);
    for (let i = 0; i < 10; i++) {
      const b = new THREE.Mesh(geo.ball, i % 2 ? mat.gold : mat.red);
      const a = r() * Math.PI * 2;
      const z = 0.5 + r() * 1.1;
      const rad = 0.85 - (z - 0.5) * 0.45;
      b.position.set(Math.cos(a) * rad, Math.sin(a) * rad, z);
      g.add(b);
    }
  }
  g.scale.setScalar(scale);
  return g;
}

function makeGift(scale: number, red: boolean) {
  const g = new THREE.Group();
  const b = new THREE.Mesh(geo.box, red ? mat.red : mat.green);
  const rib = new THREE.Mesh(geo.box, mat.ribbon);
  rib.scale.set(0.22, 1.04, 1.04);
  g.add(b, rib);
  g.scale.setScalar(scale);
  return g;
}

type Deco = { lat: number; lng: number; alt: number; kind: "tree" | "bigtree" | "gift"; scale: number; red?: boolean };

/** 중심에서 bearing·거리만큼 떨어진 점 */
function offset(lat: number, lng: number, bearing: number, distDeg: number) {
  const lat1 = toRad(lat);
  const lng1 = toRad(lng);
  const d = toRad(distDeg);
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(bearing));
  const lng2 =
    lng1 + Math.atan2(Math.sin(bearing) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2));
  return { lat: toDeg(lat2), lng: toDeg(lng2) };
}

function radiusFor(pop: number) {
  // 이웃 섬과 겹치지 않도록 상한을 둔다 (이웃 간격 약 14도, 굴곡 최대 1.34배)
  return 3 + Math.min(2.2, Math.sqrt(pop) * 0.55);
}

export default function GlobeView({ stats, myIslandId, selectedId, focusId, autoRotate, onSelect }: Props) {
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

  const visible = useMemo(
    () => ISLANDS.filter((i) => i.id === CHRISTMAS_ID || (stats[i.id]?.population ?? 0) > 0),
    [stats],
  );

  const features: IslandFeature[] = useMemo(
    () =>
      visible.map((i) => ({
        type: "Feature",
        properties: { id: i.id, color: islandColor(i), mine: i.id === myIslandId },
        geometry: {
          type: "Polygon",
          coordinates: [
            i.id === CHRISTMAS_ID ? polarCap(84) : blob(i, radiusFor(stats[i.id]?.population ?? 0)),
          ],
        },
      })),
    [visible, stats, myIslandId],
  );

  const decos: Deco[] = useMemo(() => {
    const out: Deco[] = [];
    for (const i of visible) {
      if (i.id === CHRISTMAS_ID) {
        out.push({ lat: 90, lng: 0, alt: 0.02, kind: "bigtree", scale: 3 });
        for (let k = 0; k < 10; k++)
          out.push({ lat: 87.2, lng: k * 36, alt: 0.02, kind: k % 3 === 0 ? "gift" : "tree", scale: k % 3 === 0 ? 0.7 : 0.8, red: k % 2 === 0 });
        continue;
      }
      const pop = stats[i.id]?.population ?? 0;
      const rad = radiusFor(pop);
      const n = Math.min(2 + Math.floor(pop / 2), 9);
      const r = rng(hash(i.id));
      for (let k = 0; k < n; k++) {
        const p = offset(i.lat, i.lng, r() * Math.PI * 2, rad * (0.15 + r() * 0.5));
        out.push({ ...p, alt: 0.015, kind: "tree", scale: 0.8 + r() * 0.45 });
      }
      if (pop >= 3) {
        const p = offset(i.lat, i.lng, r() * Math.PI * 2, rad * 0.3);
        out.push({ ...p, alt: 0.015, kind: "gift", scale: 0.6, red: r() > 0.5 });
      }
    }
    return out;
  }, [visible, stats]);

  const labels = useMemo(
    () =>
      visible.map((i) => ({
        id: i.id,
        lat: i.id === CHRISTMAS_ID ? 90 : i.lat,
        lng: i.lng,
        island: i,
        stat: stats[i.id] ?? { population: 0, online: 0 },
      })),
    [visible, stats],
  );

  const rings = useMemo(
    () =>
      visible
        .filter((i) => (stats[i.id]?.online ?? 0) > 0)
        .map((i) => ({ lat: i.id === CHRISTMAS_ID ? 90 : i.lat, lng: i.lng, color: islandColor(i) })),
    [visible, stats],
  );

  // 처음 시점: 북극을 비스듬히 내려다보기
  useEffect(() => {
    const g = globeRef.current;
    if (!g) return;
    g.pointOfView({ lat: 48, lng: -30, altitude: 1.9 }, 0);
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
    if (i.id === CHRISTMAS_ID) g.pointOfView({ lat: 64, lng: g.pointOfView().lng, altitude: 1.6 }, 1200);
    else g.pointOfView({ lat: i.lat - 6, lng: i.lng, altitude: 1.45 }, 1200);
  }, [focusId]);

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
      polygonsData={features}
      polygonGeoJsonGeometry="geometry"
      polygonCapColor={(f) => {
        const p = (f as IslandFeature).properties;
        return p.id === CHRISTMAS_ID ? "#f8fbff" : mix(p.color, "#ffffff", 0.55);
      }}
      polygonSideColor={(f) => {
        const p = (f as IslandFeature).properties;
        return p.id === CHRISTMAS_ID ? "#9cc3ef" : mix(p.color, "#0b1230", 0.15);
      }}
      polygonStrokeColor={() => false as unknown as string}
      polygonAltitude={(f) => {
        const p = (f as IslandFeature).properties;
        if (p.id === selectedId) return 0.03;
        return p.id === CHRISTMAS_ID ? 0.02 : 0.015;
      }}
      polygonsTransitionDuration={600}
      onPolygonClick={(f) => onSelectRef.current((f as IslandFeature).properties.id)}
      objectsData={decos}
      objectLat="lat"
      objectLng="lng"
      objectAltitude={(d) => (d as Deco).alt}
      objectThreeObject={(d) => {
        const o = d as Deco;
        if (o.kind === "gift") return makeGift(o.scale, !!o.red);
        return makeTree(o.scale, o.kind === "bigtree");
      }}
      htmlElementsData={labels}
      htmlLat="lat"
      htmlLng="lng"
      htmlAltitude={(d) => ((d as { id: string }).id === CHRISTMAS_ID ? 0.075 : 0.04)}
      htmlElement={(d) => {
        const { island, stat, id } = d as (typeof labels)[number];
        const el = document.createElement("button");
        el.className = "island-label" + (id === myIslandId ? " mine" : "") + (id === CHRISTMAS_ID ? " hub" : "");
        el.innerHTML = `<span class="em">${island.emoji}</span><span class="nm">${island.name}</span><span class="ct">주민 ${stat.population}${
          stat.online ? ` · <b>${stat.online}명 접속</b>` : ""
        }</span>`;
        el.style.pointerEvents = "auto";
        el.onclick = (e) => {
          e.stopPropagation();
          onSelectRef.current(id);
        };
        return el;
      }}
      ringsData={rings}
      ringColor={(r: object) => {
        const c = (r as (typeof rings)[number]).color;
        return (t: number) => `${c}${Math.round((1 - t) * 255).toString(16).padStart(2, "0")}`;
      }}
      ringMaxRadius={5}
      ringPropagationSpeed={2.5}
      ringRepeatPeriod={1400}
    />
  );
}
