"use client";
/* eslint-disable react-hooks/refs, react-hooks/purity, react-hooks/immutability, react-hooks/set-state-in-effect, @next/next/no-img-element -- 게임 루프가 ref로 매 프레임 위치를 읽고, 브라우저 전용 상태를 마운트 뒤에 채움 */

import { useEffect, useMemo, useReducer, useRef, useState, type MutableRefObject } from "react";
import { CHRISTMAS_ID, ISLAND_BY_ID, islandColor } from "@/lib/islands";
import type { ChatMessage, MovePayload, PresenceUser } from "@/lib/world";
import { TEAM, groundGrid, groundRects, landmarkSprite, type Sprite } from "./pixelArt";

/* ---------------- 섬 바닥 ---------------- */

// 아래쪽은 대화 입력창이 가리므로 섬은 화면 가운데보다 조금 아래까지만 둔다
const FLOOR = { cx: 0.5, cy: 0.6, rx: 0.45, ry: 0.245 };

/**
 * 위치(x·y)는 모든 기기가 같은 기준 바닥(FLOOR) 좌표로 주고받는다.
 * 세로로 긴 화면에서는 섬이 길쭉해지지 않도록 화면에 그릴 때만 세로를 줄인다.
 */
function viewFor(w: number, h: number) {
  const ry = Math.min(FLOOR.ry, FLOOR.rx * (w / h) * 0.56);
  return { cy: ry < FLOOR.ry ? 0.52 : FLOOR.cy, ry, k: ry / FLOOR.ry, aspect: w / h };
}
function clampToFloor(x: number, y: number) {
  const dx = (x - FLOOR.cx) / FLOOR.rx;
  const dy = (y - FLOOR.cy) / FLOOR.ry;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d <= 0.92) return { x, y };
  const k = 0.92 / d;
  return { x: FLOOR.cx + dx * k * FLOOR.rx, y: FLOOR.cy + dy * k * FLOOR.ry };
}

/** 오두막 안: 걸을 수 있는 네모 (기준 바닥 좌표) */
const ROOM = { x0: 0.16, x1: 0.84, y0: 0.5, y1: 0.86 };
const clampToRoom = (x: number, y: number) => ({
  x: Math.min(ROOM.x1, Math.max(ROOM.x0, x)),
  y: Math.min(ROOM.y1, Math.max(ROOM.y0, y)),
});

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}
function spawnFor(key: string) {
  const h = hash(key);
  return clampToFloor(0.3 + ((h % 100) / 100) * 0.4, 0.62 + (((h >> 7) % 100) / 100) * 0.2);
}

/** 지나갈 수 없는 자리 (기준 바닥 좌표의 타원) */
type Solid = { x: number; y: number; rx: number; ry: number };
const depthIn = (o: Solid, x: number, y: number) => ((x - o.x) / o.rx) ** 2 + ((y - o.y) / o.ry) ** 2;

type Remote = { x: number; y: number; tx: number; ty: number; dir: 1 | -1; moving: boolean; seen: number; jumpAt?: number; in?: boolean };
/** F로 할 수 있는 일. x·y는 기준 바닥 좌표 */
type Act = { x: number; y: number; label: string; run: () => void };
/** 이만큼(화면 픽셀) 안에 있는 가장 가까운 것 하나에 F가 닿는다 */
const ACT_PX = 130;
const JUMP_MS = 450;
const FORTUNES = [
  "올해 혼자인 건 내 탓이 아니라 이 눈 때문이다.",
  "오늘 밤 당신의 짝은 따뜻한 이불입니다.",
  "내년 크리스마스엔… 일단 올해부터 버텨 봅시다.",
  "행운의 아이템: 편의점 케이크 한 조각.",
  "누군가 당신을 생각하고 있어요. 아마 엄마.",
  "혼자 보는 캐럴은 음정 신경 안 써도 돼요.",
  "대피소 동지들이 당신 편입니다. 진짜로.",
  "산타도 1년에 하루만 일해요. 오늘은 쉬세요.",
  "길: 치킨. 흉: 커플 브이로그.",
  "솔로력 +10. 크리스마스 내성이 생겼습니다.",
];
const GIFTS = ["🧦 털양말이 나왔다!", "🍫 초콜릿 한 상자!", "🧸 곰인형이 안아 줬다", "📮 '잘 버텼어' 쪽지", "🍗 치킨 쿠폰!", "🎧 캐럴 없는 플레이리스트"];
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
type Bubble = { body: string; at: number; near?: boolean };
/** 이만큼(화면 픽셀) 안에 있으면 '가까이 있는 사람' */
const NEAR_PX = 170;

type Props = {
  room: string;
  sessionKey: string;
  me: { nickname: string; islandId: string; residentId: string } | null;
  presence: PresenceUser[];
  messages: ChatMessage[];
  moveBus: MutableRefObject<((m: MovePayload) => void) | null>;
  noelName: string;
  noelBusy: boolean;
  onSend: (body: string) => void;
  /** 가까이 있는 사람(접속 키)에게만 말하기 */
  onSendNear: (body: string, keys: string[]) => void;
  sendMove: (m: MovePayload) => void;
  onSwitch: (id: string) => void;
  onExit: () => void;
  /** 이 섬에 지금까지 온 주민 수 (크리스마스섬은 전체) */
  population: number;
  /** 내가 고른 캐릭터 생김새 번호 (없으면 기본) */
  look: number | null;
  onLook: (seed: number) => void;
};

const BUBBLE_MS = 7000;
const SPEED_PX = 115;

export default function IslandScene({
  room,
  sessionKey,
  me,
  presence,
  messages,
  moveBus,
  noelName,
  noelBusy,
  onSend,
  onSendNear,
  sendMove,
  onSwitch,
  onExit,
  population,
  look,
  onLook,
}: Props) {
  const island = ISLAND_BY_ID[room];
  const isHub = room === CHRISTMAS_ID;
  const sceneRef = useRef<HTMLDivElement>(null);
  const wheelOut = useRef(0);
  const solidsRef = useRef<Solid[]>([]);
  const [dims, setDims] = useState({ w: 1600, h: 900 });
  useEffect(() => {
    const update = () => {
      const el = sceneRef.current;
      if (el) setDims({ w: el.clientWidth || 1, h: el.clientHeight || 1 });
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  const view = useMemo(() => viewFor(dims.w, dims.h), [dims]);
  const viewRef = useRef(view);
  viewRef.current = view;
  /** 기준 바닥 좌표의 y를 화면 비율로 */
  const sy = (y: number) => view.cy + (y - FLOOR.cy) * view.k;
  const inputRef = useRef<HTMLInputElement>(null);
  const [, tick] = useReducer((x: number) => (x + 1) % 1_000_000, 0);
  const [text, setText] = useState("");
  const [nearMode, setNearMode] = useState(false);

  const meState = useRef({ ...spawnFor(sessionKey), dir: 1 as 1 | -1, moving: false });
  const keys = useRef(new Set<string>());
  const target = useRef<{ x: number; y: number } | null>(null);
  const remotes = useRef(new Map<string, Remote>());
  const bubbles = useRef(new Map<string, Bubble>());
  const seenIds = useRef(new Set<string>());
  const enteredAt = useRef(0);
  const nearestRef = useRef<Act | null>(null);
  const jumpAt = useRef(0);
  /** 다음 프레임에 위치를 바로 보낸다 (점프 등) */
  const pending = useRef<{ jump?: boolean } | null>(null);
  const sitting = useRef(false);
  const actRef = useRef({ jump: () => {}, exit: () => {} });
  const pickingRef = useRef(false);
  // 오두막 안에 있는지. 다른 사람에게는 이동 정보(in)로 알린다.
  const [inside, setInside] = useState(false);
  const insideRef = useRef(false);
  const fit = (x: number, y: number) => (insideRef.current ? clampToRoom(x, y) : clampToFloor(x, y));
  const noelPos = { x: 0.61, y: 0.6 };
  // 캐릭터 고르기: 후보 여덟 가지를 보여 주고, 마음에 드는 게 없으면 다시 뽑는다
  const [picking, setPicking] = useState(false);
  const [cands, setCands] = useState<number[]>([]);
  const rollCands = () => setCands(Array.from({ length: 8 }, () => Math.floor(Math.random() * 100000)));
  pickingRef.current = picking;

  // 방이 바뀌면 초기화
  useEffect(() => {
    enteredAt.current = performance.now();
    remotes.current.clear();
    bubbles.current.clear();
    seenIds.current.clear();
    meState.current = { ...spawnFor(sessionKey + room), dir: 1, moving: false };
    target.current = null;
    sitting.current = false;
    insideRef.current = false;
    setInside(false);
    setPicking(false);
    // 섬지기 노엘은 크리스마스섬에만 있다
    if (isHub)
      bubbles.current.set(noelName, {
        body: "크리스마스섬에 온 걸 환영해! 여긴 모든 섬 사람이 모이는 곳이야. 나를 부르려면 '노엘'이라고 말해 줘.",
        at: performance.now() + 1500,
      });
  }, [room, sessionKey, isHub, noelName]);

  // 다른 사람 이동 수신
  useEffect(() => {
    moveBus.current = (m) => {
      if (m.room !== room || m.key === sessionKey) return;
      const t = performance.now();
      let r = remotes.current.get(m.key);
      if (r) Object.assign(r, { tx: m.x, ty: m.y, dir: m.dir, moving: m.moving, seen: t });
      else remotes.current.set(m.key, (r = { x: m.x, y: m.y, tx: m.x, ty: m.y, dir: m.dir, moving: m.moving, seen: t }));
      if (m.jump) r.jumpAt = t;
      // 문을 드나들면 화면을 가로질러 미끄러지지 않게 바로 옮긴다
      if (!!r.in !== !!m.in) Object.assign(r, { x: m.x, y: m.y, in: !!m.in });
    };
    return () => {
      moveBus.current = null;
    };
  }, [moveBus, room, sessionKey]);

  // 새 메시지 → 말풍선
  useEffect(() => {
    const now = performance.now();
    for (const m of messages) {
      if (seenIds.current.has(m.id)) continue;
      seenIds.current.add(m.id);
      if (now - enteredAt.current < 1500) continue; // 지난 대화는 말풍선 없이
      bubbles.current.set(m.nickname, { body: m.body, at: now, near: m.to !== undefined });
    }
  }, [messages]);

  // 키 입력
  useEffect(() => {
    // 한글 자판에서도 되도록 글자가 아니라 키 위치(code)로 본다
    const MOVE_KEYS: Record<string, string> = {
      KeyW: "up", ArrowUp: "up", KeyS: "down", ArrowDown: "down",
      KeyA: "left", ArrowLeft: "left", KeyD: "right", ArrowRight: "right",
    };
    const down = (e: KeyboardEvent) => {
      const typing = document.activeElement === inputRef.current;
      const k = MOVE_KEYS[e.code];
      if (!typing && e.key === "Enter") {
        e.preventDefault();
        inputRef.current?.focus();
        return;
      }
      if (typing) {
        if (e.key === "Escape") inputRef.current?.blur();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === "KeyF" || e.code === "Space" || e.key === "Escape") {
        // Space가 화면을 내리거나 눌러 둔 버튼을 다시 누르지 않게
        e.preventDefault();
        (document.activeElement as HTMLElement | null)?.blur?.();
        if (e.repeat) return;
        if (e.key === "Escape") {
          if (pickingRef.current) setPicking(false);
          else actRef.current.exit();
        } else if (pickingRef.current) return;
        else if (e.code === "KeyF") nearestRef.current?.run();
        else actRef.current.jump();
        return;
      }
      if (k) {
        e.preventDefault();
        keys.current.add(k);
        target.current = null;
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === "Meta") keys.current.clear(); // macOS는 Cmd를 누른 동안 keyup을 안 보냄
      else if (MOVE_KEYS[e.code]) keys.current.delete(MOVE_KEYS[e.code]);
    };
    const blur = () => keys.current.clear();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []);

  // 게임 루프
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let lastSent = 0;
    let lastBeat = 0;
    let lastRender = 0;
    let wasMoving = false;

    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const el = sceneRef.current;
      const W = el?.clientWidth || 1;
      // 세로는 화면에 그려지는 만큼만 움직이도록 맞춘다
      const H = (el?.clientHeight || 1) * viewRef.current.k;
      const s = meState.current;

      let vx = 0;
      let vy = 0;
      const k = keys.current;
      if (k.has("left")) vx -= 1;
      if (k.has("right")) vx += 1;
      if (k.has("up")) vy -= 1;
      if (k.has("down")) vy += 1;
      if (!vx && !vy && target.current) {
        const dxp = (target.current.x - s.x) * W;
        const dyp = (target.current.y - s.y) * H;
        const dist = Math.hypot(dxp, dyp);
        if (dist < 4) target.current = null;
        else {
          vx = dxp / dist;
          vy = dyp / dist;
        }
      }
      const moving = vx !== 0 || vy !== 0;
      if (moving && sitting.current) {
        sitting.current = false;
        if (me && bubbles.current.get(me.nickname)?.body.startsWith("🔥 불멍")) bubbles.current.delete(me.nickname);
      }
      if (moving) {
        const len = Math.hypot(vx, vy);
        const nx = s.x + ((vx / len) * SPEED_PX * dt) / W;
        const ny = s.y + ((vy / len) * SPEED_PX * dt) / H;
        // 밑동 안으로는 못 들어간다. 이미 안에 있으면(처음 선 자리 등) 빠져나오는 쪽으로만 움직인다.
        const free = (q: { x: number; y: number }) =>
          solidsRef.current.every((o) => {
            const d = depthIn(o, q.x, q.y);
            return d >= 1 || d >= depthIn(o, s.x, s.y);
          });
        let c = fit(nx, ny);
        if (!free(c)) {
          // 막히면 가로나 세로 한쪽으로만 미끄러진다
          const sideX = fit(nx, s.y);
          const sideY = fit(s.x, ny);
          if (vx && free(sideX)) c = sideX;
          else if (vy && free(sideY)) c = sideY;
          else {
            c = { x: s.x, y: s.y };
            target.current = null;
          }
        }
        s.x = c.x;
        s.y = c.y;
        if (vx) s.dir = vx > 0 ? 1 : -1;
      }
      s.moving = moving;

      if (me && (pending.current || (moving && now - lastSent > 100) || (wasMoving && !moving) || now - lastBeat > 2500)) {
        sendMove({
          key: sessionKey,
          room,
          x: s.x,
          y: s.y,
          dir: s.dir,
          moving,
          nickname: me.nickname,
          islandId: me.islandId,
          ...(pending.current?.jump && { jump: true }),
          ...(insideRef.current && { in: true }),
        });
        pending.current = null;
        lastSent = now;
        lastBeat = now;
      }
      wasMoving = moving;

      for (const r of remotes.current.values()) {
        const a = Math.min(1, dt * 10);
        r.x += (r.tx - r.x) * a;
        r.y += (r.ty - r.y) * a;
      }

      if (now - lastRender > 33) {
        lastRender = now;
        tick();
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [me, room, sessionKey, sendMove]);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("[data-ui]")) return;
    inputRef.current?.blur();
    // 클릭으로는 움직이지 않는다. 키보드가 없는 터치 화면만 눌러서 걷는다.
    if (e.pointerType !== "touch") return;
    const rect = sceneRef.current!.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = FLOOR.cy + ((e.clientY - rect.top) / rect.height - view.cy) / view.k;
    target.current = fit(x, y);
  };

  const now = performance.now();
  const walkFrame = (1 + (Math.floor(now / 300) % 2)) as 1 | 2;
  // 노엘·물범은 가끔 눈을 깜빡인다
  const idleFrame = (Math.floor(now / 180) % 22 === 0 ? 2 : Math.floor(now / 700) % 2) as 0 | 1 | 2;
  const bubbleFor = (name: string) => {
    const b = bubbles.current.get(name);
    if (!b || now < b.at - 1500 || now - Math.max(b.at, 0) > BUBBLE_MS) return null;
    if (now < b.at) return null;
    return b;
  };

  // 이 방에 있는 사람 (나 제외)
  const roomOthers = presence.filter((u) => u.room === room && u.key !== sessionKey);
  const isIn = (key: string) => !!remotes.current.get(key)?.in;
  // 오두막 안과 밖은 서로 보이지 않는다
  const others = roomOthers.filter((u) => isIn(u.key) === inside);
  const onlineCount = roomOthers.length + (me ? 1 : 0);
  const insideCount = roomOthers.filter((u) => isIn(u.key)).length + (inside ? 1 : 0);
  // 내 근처에 있는 사람들: 이 사람들끼리만 말할 수 있다
  const nearKeys = me
    ? others
        .filter((u) => {
          const p = remotes.current.get(u.key) ?? spawnFor(u.key + room);
          return Math.hypot((p.x - meState.current.x) * dims.w, (p.y - meState.current.y) * dims.h * view.k) < NEAR_PX;
        })
        .map((u) => u.key)
    : [];
  const nearOn = nearMode && nearKeys.length > 0;
  const mySeed = look ?? hash(sessionKey) % 9973;
  const myColor = me ? islandColor(ISLAND_BY_ID[me.islandId]) : "#94a3b8";

  type Actor = { key: string; x: number; y: number; dir: 1 | -1; moving: boolean; nickname: string; color: string; seed: number; mine?: boolean; noel?: boolean; jumpAt?: number };
  const actors: Actor[] = [
    ...(isHub && !inside
      ? [{ key: "noel", ...noelPos, dir: -1 as const, moving: false, nickname: noelName, color: "#c8402f", seed: 0, noel: true }]
      : []),
    ...others.map((u) => {
      const r = remotes.current.get(u.key);
      const p = r ?? { ...spawnFor(u.key + room), dir: 1 as const, moving: false };
      const isl = u.islandId ? ISLAND_BY_ID[u.islandId] : null;
      return {
        key: u.key,
        x: p.x,
        y: p.y,
        dir: p.dir,
        moving: p.moving,
        nickname: u.nickname,
        color: isl ? islandColor(isl) : "#94a3b8",
        seed: u.look ?? hash(u.key) % 9973,
        jumpAt: r?.jumpAt,
      };
    }),
  ];
  if (me) {
    const isl = ISLAND_BY_ID[me.islandId];
    actors.push({
      key: sessionKey,
      x: meState.current.x,
      y: meState.current.y,
      dir: meState.current.dir,
      moving: meState.current.moving,
      nickname: me.nickname,
      color: islandColor(isl),
      seed: mySeed,
      mine: true,
      jumpAt: jumpAt.current,
    });
  }
  actors.sort((a, b) => a.y - b.y);

  // F로 하는 일들
  const say = (body: string) => me && bubbles.current.set(me.nickname, { body, at: performance.now() });
  const callNoel = () => {
    setText((t) => (t.includes("노엘") ? t : `노엘, ${t}`));
    inputRef.current?.focus();
  };
  const sitByFire = () => {
    Object.assign(meState.current, { x: 0.235, y: 0.752, dir: 1 });
    keys.current.clear();
    target.current = null;
    sitting.current = true;
    pending.current = {};
    say("🔥 불멍 중… 따뜻하다");
  };
  const goInside = (v: boolean, pos: { x: number; y: number }) => {
    insideRef.current = v;
    setInside(v);
    Object.assign(meState.current, pos);
    keys.current.clear();
    target.current = null;
    sitting.current = false;
    pending.current = {};
  };
  const exitPos = useRef({ x: 0.5, y: 0.6 });
  const enterLodge = (x: number, y: number) => {
    exitPos.current = clampToFloor(x, y + 0.05);
    goInside(true, { x: 0.5, y: 0.82 });
  };
  const leaveLodge = () => goInside(false, exitPos.current);
  actRef.current.exit = () => insideRef.current && leaveLodge();
  actRef.current.jump = () => {
    if (!me || performance.now() - jumpAt.current < JUMP_MS) return;
    jumpAt.current = performance.now();
    pending.current = { jump: true };
  };

  // 소품: x·y는 발이 닿는 자리(기준 바닥 좌표), k는 크기 배수. 그림은 팀원 버전과 같은 것을 쓴다.
  type Prop = {
    s: Sprite;
    x: number;
    y: number;
    k?: number;
    /** 세로 화면에서는 줄여야 하는 큰 건물 */
    big?: boolean;
    glow?: "lamp" | "fire";
    /** 같은 자리의 다른 소품 위에 그릴 때 */
    lift?: number;
    /** 그림 칸 수만큼 위로 올린다 */
    dy?: number;
    kind?: "lodge" | "landmark";
    /** 지나갈 수 없는 밑동. w는 그림 너비 중 막는 비율, d는 그림 너비에 대한 앞뒤 깊이 */
    solid?: { w: number; d: number };
    act?: { label: string; run: () => void };
  };
  const landmark = landmarkSprite(room);
  const pines: [number, number, number][] = isHub
    ? [[0.1, 0.62, 1.3], [0.16, 0.51, 1.1], [0.36, 0.42, 0.95], [0.64, 0.42, 1], [0.9, 0.63, 1.3], [0.85, 0.5, 1.1], [0.14, 0.76, 1.2], [0.86, 0.76, 1.15]]
    : [[0.1, 0.62, 1.3], [0.17, 0.52, 1.1], [0.26, 0.44, 1], [0.9, 0.64, 1.3], [0.85, 0.5, 1.1], [0.7, 0.43, 1], [0.14, 0.76, 1.2], [0.87, 0.77, 1.1]];
  const common: Prop[] = [
    ...pines.map(([x, y, size], i): Prop => ({ s: TEAM.pine(i + 1 + (hash(room) % 5), size), x, y, solid: { w: 0.3, d: 0.2 } })),
    { s: TEAM.lamp(), x: 0.4, y: 0.66, glow: "lamp" },
    { s: TEAM.lamp(), x: 0.6, y: 0.66, glow: "lamp" },
    { s: TEAM.lamp(), x: 0.44, y: 0.81, glow: "lamp" },
    { s: TEAM.lamp(), x: 0.56, y: 0.81, glow: "lamp" },
    { s: TEAM.firePit(), x: 0.28, y: 0.745, glow: "fire", solid: { w: 0.9, d: 0.5 }, act: { label: "불 쬐기", run: sitByFire } },
    { s: TEAM.flame(Math.floor(now / 160)), x: 0.28, y: 0.745, lift: 3, dy: 5 },
    { s: TEAM.logSeat(), x: 0.235, y: 0.75 },
    { s: TEAM.logSeat(), x: 0.325, y: 0.752 },
    { s: TEAM.logSeat(), x: 0.28, y: 0.775 },
    { s: TEAM.bench(), x: 0.71, y: 0.71, solid: { w: 0.95, d: 0.3 } },
    { s: TEAM.bush(2), x: 0.2, y: 0.67 },
    { s: TEAM.bush(5), x: 0.8, y: 0.66 },
    { s: TEAM.candyCane(), x: 0.465, y: 0.835 },
    { s: TEAM.candyCane(), x: 0.535, y: 0.835 },
  ];
  // 오두막 안: 새 그림 없이 있는 소품으로 꾸민다
  const indoor: Prop[] = [
    { s: TEAM.lamp(), x: 0.3, y: 0.52, glow: "lamp" },
    { s: TEAM.lamp(), x: 0.7, y: 0.52, glow: "lamp" },
    { s: TEAM.firePit(), x: 0.5, y: 0.56, k: 1.5, glow: "fire", solid: { w: 0.9, d: 0.5 }, act: { label: "코코아 마시기", run: () => say("☕ 따뜻한 코코아 한 잔. 밖은 추워도 여긴 괜찮아.") } },
    { s: TEAM.flame(Math.floor(now / 160)), x: 0.5, y: 0.56, k: 1.5, lift: 3, dy: 7 },
    { s: TEAM.logSeat(), x: 0.42, y: 0.64 },
    { s: TEAM.logSeat(), x: 0.58, y: 0.64 },
    { s: TEAM.bigTree(), x: 0.78, y: 0.6, k: 0.55, solid: { w: 0.5, d: 0.22 } },
    { s: TEAM.gifts(), x: 0.71, y: 0.63, act: { label: "선물 열기", run: () => say(pick(GIFTS)) } },
    { s: TEAM.bench(), x: 0.26, y: 0.72, solid: { w: 0.95, d: 0.3 } },
  ];
  const props: Prop[] = inside
    ? indoor
    : isHub
    ? [
        ...common,
        { s: TEAM.bigTree(), x: 0.5, y: 0.57, k: 1.5, big: true, solid: { w: 0.5, d: 0.22 } },
        { s: TEAM.gifts(), x: 0.45, y: 0.585, act: { label: "선물 열기", run: () => say(pick(GIFTS)) } },
        { s: TEAM.gifts(), x: 0.555, y: 0.59, act: { label: "선물 열기", run: () => say(pick(GIFTS)) } },
        { s: TEAM.lodge(), x: 0.25, y: 0.53, k: 0.72, big: true, kind: "lodge", solid: { w: 0.92, d: 0.24 }, act: { label: "오두막 들어가기", run: () => enterLodge(0.25, 0.53) } },
        { s: TEAM.booth(), x: 0.77, y: 0.54, solid: { w: 0.92, d: 0.28 }, act: { label: "크리스마스 운세 뽑기", run: () => say(`🔮 ${pick(FORTUNES)}`) } },
        { s: TEAM.board(), x: 0.67, y: 0.5, solid: { w: 0.85, d: 0.18 } },
        { s: TEAM.snowman(), x: 0.68, y: 0.63, solid: { w: 0.8, d: 0.5 }, act: { label: "눈사람 쓰다듬기", run: () => say("⛄ 같이 대피해 줘서 고마워!") } },
        { s: TEAM.mailbox(), x: 0.36, y: 0.6, solid: { w: 0.6, d: 0.4 } },
      ]
    : [
        ...common,
        { s: TEAM.lodge(), x: 0.5, y: 0.52, k: 0.9, big: true, kind: "lodge", solid: { w: 0.92, d: 0.24 }, act: { label: "오두막 들어가기", run: () => enterLodge(0.5, 0.52) } },
        ...(landmark ? [{ s: landmark, x: 0.76, y: 0.59, k: 1.6, kind: "landmark", solid: { w: 0.8, d: 0.3 } } satisfies Prop] : []),
        { s: TEAM.snowman(), x: 0.63, y: 0.6, solid: { w: 0.8, d: 0.5 }, act: { label: "눈사람 쓰다듬기", run: () => say("⛄ 같이 대피해 줘서 고마워!") } },
        { s: TEAM.mailbox(), x: 0.38, y: 0.59, solid: { w: 0.6, d: 0.4 } },
        { s: TEAM.gifts(), x: 0.59, y: 0.55, act: { label: "선물 열기", run: () => say(pick(GIFTS)) } },
      ];
  const bigScale = view.k < 1 ? 0.66 : 1;
  // 건물·나무 밑동은 지나갈 수 없다. 그림 한 칸(--t)의 실제 크기로 밑동 타원을 기준 바닥 좌표에 잡는다.
  const tPx = Math.max(Math.min(dims.w / 100, (dims.h * 1.78) / 100) * 0.18, 1.5);
  const solids: Solid[] = props.flatMap((p) => {
    if (!p.solid) return [];
    const wPx = p.s.w * (p.k ?? 1) * (p.big ? bigScale : 1) * tPx;
    const rx = (wPx * p.solid.w) / 2 / dims.w + 0.008;
    const ry = (wPx * p.solid.d) / 2 / (dims.h * view.k) + 0.006;
    return [{ x: p.x, y: p.y - ry * 0.75, rx, ry }];
  });
  if (isHub && !inside) solids.push({ x: noelPos.x, y: noelPos.y - 0.008, rx: 0.022, ry: 0.016 });
  solidsRef.current = solids;

  // 가장 가까운 할 일 하나
  const acts: Act[] = [
    ...props.flatMap((p) => (p.act ? [{ x: p.x, y: p.y, ...p.act }] : [])),
    ...(isHub && !inside ? [{ ...noelPos, label: "노엘에게 말 걸기", run: callNoel }] : []),
    ...(inside ? [{ x: 0.5, y: ROOM.y1, label: "밖으로 나가기", run: leaveLodge }] : []),
  ];
  let nearest: Act | null = null;
  if (me) {
    let best = ACT_PX;
    for (const a of acts) {
      const d = Math.hypot((a.x - meState.current.x) * dims.w, (a.y - meState.current.y) * dims.h * view.k);
      if (d < best) [best, nearest] = [d, a];
    }
  }
  nearestRef.current = nearest;

  const grid = useMemo(() => groundGrid(view.aspect), [view.aspect]);
  const ground = useMemo(
    () => groundRects(hash(room) + 7, islandColor(island), { ...FLOOR, cy: view.cy, ry: view.ry }, grid),
    [room, island, view.cy, view.ry, grid],
  );

  const log = messages.slice(-6);
  const other = isHub ? me?.islandId : CHRISTMAS_ID;

  return (
    <div
      ref={sceneRef}
      className="scene"
      onPointerDown={onPointerDown}
      onWheel={(e) => {
        // 스크롤로 축소하면 지도로 나간다 (확대해서 들어온 것의 반대)
        if (e.deltaY <= 0) return void (wheelOut.current = 0);
        wheelOut.current += e.deltaY;
        if (wheelOut.current > 260) onExit();
      }}
    >
      {inside ? (
        <div className="scene-interior" aria-hidden>
          <div
            className="room"
            style={{
              top: `${sy(0.28) * 100}%`,
              bottom: `${(1 - sy(0.9)) * 100}%`,
              ["--rug" as string]: islandColor(island),
            }}
          >
            <div className="room-wall">
              <span className="room-window" />
              <span className="room-window" />
            </div>
            <div className="room-rug" />
            <div className="room-door" />
          </div>
        </div>
      ) : (
        <>
          <div className="scene-aurora" />
          <div className="scene-sea" />
          <svg
            className="scene-ground"
            viewBox={`0 0 ${grid.w} ${grid.h}`}
            preserveAspectRatio="none"
            shapeRendering="crispEdges"
            aria-hidden
            dangerouslySetInnerHTML={{ __html: ground }}
          />
          <div className="scene-snow" aria-hidden />
        </>
      )}
      <div key={String(inside)} className="scene-fade" aria-hidden />

      {props.map((p, i) => {
        const k = (p.k ?? 1) * (p.big ? bigScale : 1);
        return (
          <div
            key={i}
            className={`scene-prop ${p.glow ? `glow-${p.glow}` : ""} ${p.kind ? `prop-${p.kind}` : ""}`}
            style={{
              left: `${p.x * 100}%`,
              top: `${sy(p.y) * 100}%`,
              width: `calc(var(--t) * ${(p.s.w * k).toFixed(1)})`,
              zIndex: Math.round(p.y * 1000) + (p.lift ?? 0),
              marginTop: p.dy ? `calc(var(--t) * ${-p.dy})` : undefined,
              ["--k" as string]: k,
            }}
          >
            <img alt="" src={p.s.src} draggable={false} style={{ aspectRatio: `${p.s.w} / ${p.s.h}` }} />
            {p.kind === "lodge" && (
              <>
                <span className="lodge-sign">
                  {island.emoji} {island.name}
                </span>
                <span className="smoke" />
                <span className="smoke" />
                <span className="smoke" />
              </>
            )}
          </div>
        );
      })}

      {/* 눈밭을 어슬렁거리는 물범 */}
      {!inside && (
        <div className="scene-prop seal-walk" style={{ top: `${sy(0.8) * 100}%`, width: "calc(var(--t) * 24)", zIndex: 800 }}>
          <img alt="" src={TEAM.seal(idleFrame).src} draggable={false} />
        </div>
      )}

      {actors.map((a) => {
        const say = bubbleFor(a.nickname);
        return (
          <div
            key={a.key}
            className={`actor ${a.mine ? "mine" : ""}`}
            style={{
              left: `${a.x * 100}%`,
              top: `${sy(a.y) * 100}%`,
              zIndex: Math.round(a.y * 1000) + 1,
              translate: a.jumpAt && now - a.jumpAt < JUMP_MS ? `0 ${(-Math.sin((Math.PI * (now - a.jumpAt)) / JUMP_MS) * tPx * 12).toFixed(1)}px` : undefined,
            }}
            onPointerDown={
              a.noel
                ? (e) => {
                    e.stopPropagation();
                    callNoel();
                  }
                : undefined
            }
          >
            {say && <div className={`say ${a.noel ? "say-noel" : ""} ${say.near ? "say-near" : ""}`}>{say.near ? `🤫 ${say.body}` : say.body}</div>}
            {a.mine && nearOn && <div className="near-ring" aria-hidden />}
            {a.noel && noelBusy && <div className="say say-noel">…</div>}
            <img
              alt=""
              src={
                a.noel
                  ? TEAM.keeper(idleFrame).src
                  : TEAM.avatar(a.seed, a.color, a.moving ? walkFrame : 0).src
              }
              className={`sprite ${a.moving ? "walk" : ""} ${a.noel ? "sprite-noel" : ""}`}
              style={{ transform: `scaleX(${a.dir})` }}
              draggable={false}
            />
            <div className={`tag ${a.noel ? "tag-noel" : ""}`}>{a.noel ? "NOEL 섬지기" : a.nickname}</div>
            {a.mine && nearest && (
              <button data-ui type="button" className="interact-tip" onClick={nearest.run}>
                <b>F</b>
                {nearest.label}
              </button>
            )}
          </div>
        );
      })}

      {/* 위 막대 */}
      <div data-ui className="scene-top">
        <div className="scene-title">
          <span className="text-3xl">{island.emoji}</span>
          <div>
            <div className="title text-lg leading-tight sm:text-2xl">
              {island.name} {inside ? "오두막" : "대피소"}
            </div>
            <div className="whitespace-nowrap text-xs text-emerald-300">
              {inside ? (
                <>🏠 안에 {insideCount}명 · 섬 전체 {onlineCount}명</>
              ) : (
                <>
                  ● {onlineCount}명 접속 중 <span className="text-amber-200">· 누적 {population}명</span>
                </>
              )}
            </div>
          </div>
        </div>
        <div className="flex gap-2">
          {inside && (
            <button className="hud-btn" onClick={leaveLodge}>
              🚪 나가기 (Esc)
            </button>
          )}
          {me && (
            <button
              className="hud-btn"
              onClick={() => {
                if (!picking) rollCands();
                setPicking(!picking);
              }}
            >
              🧥 캐릭터
            </button>
          )}
          {other && (
            <button className="hud-btn" onClick={() => onSwitch(other)}>
              {ISLAND_BY_ID[other].emoji} {other === CHRISTMAS_ID ? "크리스마스섬" : "내 섬"}으로
            </button>
          )}
          <button className="hud-btn" onClick={onExit}>
            🌍 지도로
          </button>
        </div>
      </div>

      {picking && (
        <div data-ui className="look-picker" role="dialog" aria-label="캐릭터 고르기">
          <div className="look-title">🧥 캐릭터 고르기</div>
          <div className="look-grid">
            {cands.map((seed) => (
              <button
                key={seed}
                className={`look-opt ${seed === mySeed ? "on" : ""}`}
                aria-label="이 캐릭터로 바꾸기"
                onClick={() => {
                  onLook(seed);
                  setPicking(false);
                }}
              >
                <img alt="" src={TEAM.avatar(seed, myColor, 0).src} draggable={false} />
              </button>
            ))}
          </div>
          <div className="look-actions">
            <button className="hud-btn" onClick={rollCands}>
              🎲 다른 후보 보기
            </button>
            <button className="hud-btn" onClick={() => setPicking(false)}>
              닫기
            </button>
          </div>
          <p className="look-note">목도리 색은 내 섬의 색이에요.</p>
        </div>
      )}

      {/* 대화 기록 + 입력 */}
      <div data-ui className="scene-bottom">
        <div className="chatlog">
          {log.length === 0 ? (
            <div className="text-white/50">
              WASD·방향키로 움직이고, F로 상호작용, Space로 점프, Enter로 말해요. 다른 사람 가까이 가면 🤫 버튼으로 그 사람들끼리만 말할 수 있어요.
            </div>
          ) : (
            log.map((m) => (
              <div key={m.id} className={`truncate ${m.to ? "text-pink-200" : ""}`}>
                {m.to && "🤫 "}
                <b className={!m.resident_id && m.nickname === noelName ? "text-amber-300" : m.to ? "text-pink-300" : "text-sky-200"}>
                  {m.nickname}
                </b>
                : {m.body}
              </div>
            ))
          )}
        </div>
        {me ? (
          <form
            className={`chat-input ${nearOn ? "chat-near" : ""}`}
            onSubmit={(e) => {
              e.preventDefault();
              // 말하고 나면(빈 채로 Enter를 눌러도) 입력창에서 나와 바로 다시 움직일 수 있게 한다
              inputRef.current?.blur();
              if (!text.trim()) return;
              if (nearOn) onSendNear(text, nearKeys);
              else onSend(text);
              setText("");
            }}
          >
            {nearKeys.length > 0 && (
              <button
                type="button"
                className={`near-toggle ${nearOn ? "on" : ""}`}
                aria-pressed={nearOn}
                title="가까이 있는 사람들끼리만 말하기"
                onClick={() => setNearMode(!nearOn)}
              >
                🤫 {nearKeys.length + 1}명
              </button>
            )}
            <input
              ref={inputRef}
              value={text}
              onChange={(e) => setText(Array.from(e.target.value).slice(0, 120).join(""))}
              placeholder={
                nearOn
                  ? `가까이 있는 ${nearKeys.length + 1}명끼리만 말하기 (기록이 남지 않아요)`
                  : isHub
                    ? "Enter를 눌러 말하기 ('노엘'을 부르면 대답해요)"
                    : "Enter를 눌러 말하기"
              }
            />
            <button className="primary-btn !px-4 !py-2" disabled={!text.trim()}>
              말하기
            </button>
          </form>
        ) : (
          <div className="chat-input justify-center text-sm text-white/70">입국 신청을 하면 이야기할 수 있어요.</div>
        )}
      </div>
    </div>
  );
}
