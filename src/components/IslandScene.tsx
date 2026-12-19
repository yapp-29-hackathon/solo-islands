"use client";
/* eslint-disable react-hooks/refs, react-hooks/purity, react-hooks/immutability, react-hooks/set-state-in-effect, @next/next/no-img-element -- 게임 루프가 ref로 매 프레임 위치를 읽고, 브라우저 전용 상태를 마운트 뒤에 채움 */

import { memo, useEffect, useMemo, useReducer, useRef, useState, type MutableRefObject } from "react";
import { CHRISTMAS_ID, ISLAND_BY_ID, islandColor } from "@/lib/islands";
import { NPC_BY_ROOM, isNpcName } from "@/lib/npcs";
import { getWorld, type ChatMessage, type FxPayload, type MovePayload, type PresenceUser } from "@/lib/world";
import type { GuestbookEntry } from "@/lib/guestbook";
import Guestbook, { TREE_SLOTS } from "./Guestbook";
import { TEAM, groundGrid, groundRects, landmarkSprite, type Sprite } from "./pixelArt";
import LookPicker from "./LookPicker";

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
/** el부터 stop 바로 아래까지 중에 실제로 세로 스크롤되는 상자가 있는지 */
function scrollsInside(el: HTMLElement | null, stop: HTMLElement | null) {
  for (let n = el; n && n !== stop; n = n.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(n).overflowY) && n.scrollHeight > n.clientHeight) return true;
  }
  return false;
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
/** 받침이 있으면 a, 없으면 b (을/를) */
function josa(word: string, a: string, b: string) {
  const c = word.charCodeAt(word.length - 1);
  return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0 ? a : b;
}
function spawnFor(key: string) {
  const h = hash(key);
  return clampToFloor(0.3 + ((h % 100) / 100) * 0.4, 0.62 + (((h >> 7) % 100) / 100) * 0.2);
}

/** 지나갈 수 없는 자리 (기준 바닥 좌표의 타원) */
type Solid = { x: number; y: number; rx: number; ry: number };
const depthIn = (o: Solid, x: number, y: number) => ((x - o.x) / o.rx) ** 2 + ((y - o.y) / o.ry) ** 2;

type Remote = { x: number; y: number; tx: number; ty: number; dir: 1 | -1; moving: boolean; seen: number; jumpAt?: number; in?: boolean; roll?: number; sit?: number };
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
/** 크리스마스섬의 YAPP 친구들에게 인사하면 그 친구 머리 위에 뜨는 말 (내 화면에만 보인다) */
const YAPP_LINES = [
  "🐥 얍! 메리 솔로 크리스마스!",
  "💻 마감 전까지 커밋 한 번만 더!",
  "🎅 오늘 밤 산타는 노트북으로 일해요.",
  "🦌 솔로여도 같이 있으면 덜 추워요!",
];
type Bubble = { body: string; at: number; near?: boolean };
/** 숫자 1~4로 띄우는 감정 표현 */
const EMOTES = ["❤️", "😭", "😂", "🎄"];
const EMOTE_MS = 2200;
const SPLAT_MS = 1500;
const BALL_MS = 420;
/** Q를 누른 시간만큼 멀리 던진다: 살짝 누르면 가깝게, CHARGE_MS 이상 누르면 가장 멀리 (화면 픽셀) */
const THROW_MIN_PX = 110;
const THROW_MAX_PX = 560;
const CHARGE_MS = 1000;
/** 멀리 던질수록 오래 날아간다 */
const flightMs = (px: number) => Math.round(260 + px * 0.75);
/** 맞았을 때 튀는 눈 조각의 방향 (화면 픽셀) */
const BITS: [number, number][] = [[-22, -18], [20, -22], [-28, 2], [26, -2], [-12, -30], [12, -32]];
type Ball = { id: number; x: number; y: number; tx: number; ty: number; at: number; ms: number; hit: string | null };
/** 이만큼(화면 픽셀) 굴리면 눈덩이가 다 자란다 */
const ROLL_FULL_PX = 520;
/** 이보다 작으면 눈사람이 되지 않는다 */
const ROLL_MIN = 0.15;
/** 한 섬에 남는 눈사람 수. 넘치면 오래된 것부터 녹는다. */
const SNOWMAN_MAX = 12;
/** brokeAt: 눈덩이에 맞아 무너지기 시작한 시각 */
type Snowman = { id: string; room: string; x: number; y: number; size: number; nickname: string; at: number; brokeAt?: number };
/** 무너지는 데 걸리는 시간 */
const MELT_MS = 650;
/** 눈덩이가 눈사람을 맞혔을 때 hit에 쓰는 이름 */
const SM = "sm:";
/** 눈에 맞으면 이만큼 못 움직인다. 풀린 뒤 IMMUNE_MS 동안은 다시 멈추지 않는다(계속 맞혀 묶어 두는 괴롭힘 방지). */
const FREEZE_MS = 800;
const IMMUNE_MS = 2000;
// 모닥불(0.28, 0.745) 둘레 통나무 자리 넷: 왼쪽, 오른쪽, 앞, 뒤. dir은 앉았을 때 보는 쪽.
// 앉으면 자리 앞에서 몸을 down칸 내려 그린다: 엉덩이가 통나무·벤치 윗면에 닿고 다리는 앞으로 내려온다.
// (서 있을 때 발은 이름표 높이만큼 자리보다 위에 있다)
type Seat = { x: number; y: number; dir: 1 | -1; down: number };
const FIRE_SEATS: Seat[] = [
  { x: 0.235, y: 0.75, dir: 1, down: 3 },
  { x: 0.325, y: 0.752, dir: -1, down: 3 },
  { x: 0.28, y: 0.775, dir: 1, down: 3 },
  { x: 0.28, y: 0.72, dir: -1, down: 3 },
];
// 벤치(가로 36칸)에는 가운데에서 왼쪽·오른쪽으로 한 자리씩, 둘이 앉는다
const benchSeats = (x: number, y: number): Seat[] => [
  { x: x - 0.016, y, dir: 1, down: 5 },
  { x: x + 0.016, y, dir: -1, down: 5 },
];
const BENCH_OUT = { x: 0.71, y: 0.71 };
const BENCH_IN = { x: 0.26, y: 0.72 };
// 다른 사람이 자리에서 이만큼(화면 픽셀) 안에 있으면 찬 자리로 본다
const SEAT_PX = 10;
// 앉으면 띄우는 말. 일어나면(움직이면) 지운다.
const SIT_FIRE = "🔥 불멍 중… 따뜻하다";
const SIT_BENCH = "🪑 벤치에 앉아 쉬는 중…";
type SnowmanFx = Extract<FxPayload, { kind: "snowman" }>;
type BurstFx = Extract<FxPayload, { kind: "burst" }>;
/** 굴리던 눈덩이가 사람에 부딪혀 터진 자리 */
type Burst = { id: number; x: number; y: number; size: number; at: number };
const BURST_MS = 650;
/** 굴리는 눈덩이 지름 (칸 수) */
const rollCells = (size: number) => 4 + 10 * size;
/** 처음 광장에 들어왔을 때 조작법 카드를 한 번만 보여 준다 */
const GUIDE_KEY = "solo.guide.v1";
function pushSnowman(list: Snowman[], m: SnowmanFx): Snowman[] {
  const t = performance.now();
  const id = m.id ?? `${t}-${Math.random()}`;
  if (list.some((s) => s.id === id)) return list;
  const next = [...list, { id, room: m.room, x: m.x, y: m.y, size: m.size, nickname: m.nickname, at: t }];
  const here = next.filter((s) => s.room === m.room);
  return here.length > SNOWMAN_MAX ? next.filter((s) => s !== here[0]) : next;
}
/** 이만큼(화면 픽셀) 안에 있으면 '가까이 있는 사람' */
const NEAR_PX = 170;

type Props = {
  room: string;
  sessionKey: string;
  me: { nickname: string; islandId: string; residentId: string } | null;
  presence: PresenceUser[];
  messages: ChatMessage[];
  moveBus: MutableRefObject<((m: MovePayload) => void) | null>;
  fxBus: MutableRefObject<((m: FxPayload) => void) | null>;
  sendFx: (m: FxPayload) => void;
  /** 이 섬의 섬지기(NPC)가 대답을 만드는 중 */
  npcBusy: boolean;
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
const SPEED_PX = 165;

/**
 * 소품 하나. 그림이 바뀌지 않는 소품은 광장이 1초에 30번 다시 그려질 때 건너뛴다(memo).
 * 불꽃·섬지기처럼 프레임이 바뀌는 소품은 src가 바뀌어 그때만 다시 그린다.
 */
const PropView = memo(function PropView({
  src,
  sw,
  sh,
  x,
  top,
  k,
  z,
  dy,
  glow,
  kind,
  label,
  hung,
  say,
}: {
  src: string;
  sw: number;
  sh: number;
  x: number;
  top: number;
  k: number;
  z: number;
  dy?: number;
  glow?: "lamp" | "fire";
  kind?: "lodge" | "landmark" | "tree";
  label?: string;
  hung?: GuestbookEntry[];
  /** 소품 머리 위에 띄우는 말풍선 */
  say?: string;
}) {
  return (
    <div
      className={`scene-prop ${glow ? `glow-${glow}` : ""} ${kind ? `prop-${kind}` : ""}`}
      style={{
        left: `${x * 100}%`,
        top: `${top * 100}%`,
        width: `calc(var(--t) * ${(sw * k).toFixed(1)})`,
        zIndex: z,
        marginTop: dy ? `calc(var(--t) * ${-dy})` : undefined,
        ["--k" as string]: k,
      }}
    >
      <img alt="" src={src} draggable={false} style={{ aspectRatio: `${sw} / ${sh}` }} />
      {say && (
        <div className="say" style={{ left: "50%", translate: "-50% 0" }}>
          {say}
        </div>
      )}
      {kind === "lodge" && (
        <>
          <span className="lodge-sign">
            {label}
          </span>
          <span className="smoke" />
          <span className="smoke" />
          <span className="smoke" />
        </>
      )}
      {kind === "tree" && hung && hung.length > 0 && (
        <>
          {/* 걸린 방명록 하나가 오너먼트 하나. 색은 쓴 사람이 사는 섬의 색 */}
          {hung.map((e, j) => {
            const from = ISLAND_BY_ID[e.from_island];
            return (
              <span
                key={e.id}
                className="tree-orn"
                aria-hidden
                style={{
                  left: `${TREE_SLOTS[j].x}%`,
                  top: `${TREE_SLOTS[j].y}%`,
                  ["--n" as string]: from ? islandColor(from) : "#fde68a",
                  animationDelay: `${(j % 6) * -0.45}s`,
                }}
              />
            );
          })}
          <span className="tree-count">🎄 방명록 {hung.length}</span>
        </>
      )}
    </div>
  );
});

export default function IslandScene({
  room,
  sessionKey,
  me,
  presence,
  messages,
  moveBus,
  fxBus,
  sendFx,
  npcBusy,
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
  /** 섬마다 한 명씩 사는 섬지기. 크리스마스섬은 노엘이다. */
  const npc = NPC_BY_ROOM[room];
  const sceneRef = useRef<HTMLDivElement>(null);
  const wheelOut = useRef(0);
  const wheelAt = useRef(0);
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
  // 감정 표현·눈싸움: 누가 언제 무엇을 했는지만 들고 있다가 그릴 때 시간으로 걸러 낸다
  const emotes = useRef(new Map<string, { e: number; at: number }>());
  const splats = useRef(new Map<string, number>());
  const balls = useRef<Ball[]>([]);
  const lastFx = useRef(0);
  /** Q를 누르기 시작한 시각 (힘 모으는 중이 아니면 null) */
  const charging = useRef<number | null>(null);
  // 눈사람: 굴리는 동안 걸은 거리, 세워 둔 눈사람들(이 화면에만 있고 새로고침하면 사라진다)
  const rolling = useRef<{ dist: number } | null>(null);
  const snowmen = useRef<Snowman[]>([]);
  const bursts = useRef<Burst[]>([]);
  /** 눈에 맞아 멈춘 시각 */
  const frozenAt = useRef(-1e9);
  const isFrozen = (t: number) => t >= frozenAt.current && t - frozenAt.current < FREEZE_MS;
  // 조작법 카드: 처음 한 번 뜨고, 위 ❓ 버튼으로 다시 연다
  const [guide, setGuide] = useState(() => {
    try {
      return !localStorage.getItem(GUIDE_KEY);
    } catch {
      return false;
    }
  });
  const guideRef = useRef(guide);
  guideRef.current = guide;
  const closeGuide = () => {
    setGuide(false);
    try {
      localStorage.setItem(GUIDE_KEY, "1");
    } catch {}
  };
  const actRef = useRef<{
    chargeStart: () => void;
    throwSnow: () => void;
    emote: (e: number) => void;
    toggleNear: () => void;
    rollStart: () => void;
    rollEnd: () => void;
    rollHit: () => void;
    closeGuide: () => void;
    jump: () => void;
    exit: () => void;
  }>({
    chargeStart: () => {},
    throwSnow: () => {},
    emote: () => {},
    toggleNear: () => {},
    rollStart: () => {},
    rollEnd: () => {},
    rollHit: () => {},
    closeGuide: () => {},
    jump: () => {},
    exit: () => {},
  });
  const remotes = useRef(new Map<string, Remote>());
  const bubbles = useRef(new Map<string, Bubble>());
  const seenIds = useRef(new Set<string>());
  const enteredAt = useRef(0);
  // 크리스마스섬은 큰 트리 옆, 다른 섬은 대피소 앞마당에 서 있다
  const npcPos = isHub ? { x: 0.61, y: 0.6 } : { x: 0.45, y: 0.625 };
  const nearestRef = useRef<Act | null>(null);
  const jumpAt = useRef(0);
  /** 다음 프레임에 위치를 바로 보낸다 (점프 등) */
  const pending = useRef<{ jump?: boolean } | null>(null);
  /** 방금 인사한 YAPP 친구(0~2)와 그 친구가 한 말 */
  const yappSay = useRef<{ i: number; body: string; at: number } | null>(null);
  const sitting = useRef(false);
  /** 앉아 있을 때 몸을 내려 그리는 칸 수 (자리마다 다르다) */
  const sitDown = useRef(0);
  const pickingRef = useRef(false);
  // 오두막 안에 있는지. 다른 사람에게는 이동 정보(in)로 알린다.
  const [inside, setInside] = useState(false);
  const insideRef = useRef(false);
  const fit = (x: number, y: number) => (insideRef.current ? clampToRoom(x, y) : clampToFloor(x, y));
  // 캐릭터 고르기: 후보 여덟 가지를 보여 주고, 마음에 드는 게 없으면 다시 뽑는다
  const [picking, setPicking] = useState(false);
  pickingRef.current = picking;
  // 방명록 트리를 펼쳐 둔 동안은 걷기·단축키를 멈춘다
  const [boardOpen, setBoardOpen] = useState(false);
  const boardRef = useRef(false);
  boardRef.current = boardOpen;
  // 이 섬 트리에 걸린 방명록: 섬 화면의 트리에도 오너먼트로 달아 둔다 (새로 걸리면 바로 붙는다)
  const [hung, setHung] = useState<GuestbookEntry[]>([]);
  useEffect(() => {
    const world = getWorld();
    let alive = true;
    world
      .loadGuestbook(room)
      .then((list) => alive && setHung(list.slice(0, TREE_SLOTS.length)))
      .catch(() => {});
    const off = world.onGuestbook((e) => {
      if (e.island_id !== room) return;
      setHung((prev) => (prev.some((p) => p.id === e.id) ? prev : [e, ...prev].slice(0, TREE_SLOTS.length)));
    });
    return () => {
      alive = false;
      off();
      setHung([]);
    };
  }, [room]);
  const openBoard = () => {
    keys.current.clear();
    target.current = null;
    setPicking(false);
    setBoardOpen(true);
  };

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
    setBoardOpen(false);
    // 섬에 들어오면 섬지기가 먼저 인사한다
    if (npc) bubbles.current.set(npc.name, { body: npc.greet, at: performance.now() + 1500 });
  }, [room, sessionKey, npc]);

  // 다른 사람 이동 수신
  useEffect(() => {
    moveBus.current = (m) => {
      if (m.room !== room || m.key === sessionKey) return;
      const t = performance.now();
      let r = remotes.current.get(m.key);
      if (r) Object.assign(r, { tx: m.x, ty: m.y, dir: m.dir, moving: m.moving, seen: t });
      else remotes.current.set(m.key, (r = { x: m.x, y: m.y, tx: m.x, ty: m.y, dir: m.dir, moving: m.moving, seen: t }));
      if (m.jump) r.jumpAt = t;
      r.roll = typeof m.roll === "number" && Number.isFinite(m.roll) ? Math.min(1, Math.max(0, m.roll)) : undefined;
      r.sit = typeof m.sit === "number" && Number.isFinite(m.sit) ? Math.min(8, Math.max(0, m.sit)) : undefined;
      // 문을 드나들면 화면을 가로질러 미끄러지지 않게 바로 옮긴다
      if (!!r.in !== !!m.in) Object.assign(r, { x: m.x, y: m.y, in: !!m.in });
    };
    return () => {
      moveBus.current = null;
    };
  }, [moveBus, room, sessionKey]);

  /** 눈덩이를 날리고, 날아가는 시간이 지나면 맞은 사람에게 눈 범벅을 남긴다 */
  function launch(m: Extract<FxPayload, { kind: "snow" }>) {
    const t = performance.now();
    const ms = m.ms ?? BALL_MS;
    balls.current.push({ id: t + Math.random(), x: m.x, y: m.y, tx: m.tx, ty: m.ty, at: t, ms, hit: m.hit });
    if (!m.hit) return;
    if (m.hit.startsWith(SM)) return breakSnowman(m.hit.slice(SM.length), t + ms);
    if (m.hit === sessionKey) freezeMe(t + ms);
    splats.current.set(m.hit, t + ms);
    if (npc && m.hit === `npc-${room}`) bubbles.current.set(npc.name, { body: "앗, 차가워! ❄️", at: t + ms });
  }
  const launchRef = useRef(launch);
  launchRef.current = launch;

  /** 세운 눈사람이 눈덩이에 맞아 무너진다 */
  function breakSnowman(id: string, at: number) {
    const sm = snowmen.current.find((x) => x.id === id);
    if (sm && sm.brokeAt === undefined) sm.brokeAt = at;
  }
  /** 내가 눈에 맞으면 잠깐 멈춘다. 막 풀린 참이면 다시 멈추지 않는다. */
  function freezeMe(at: number) {
    if (at - frozenAt.current >= FREEZE_MS + IMMUNE_MS) frozenAt.current = at;
  }

  /** 굴리던 눈덩이가 부딪혀 터진다. 맞은 사람은 눈 범벅이 된다. */
  function pop(m: BurstFx) {
    const t = performance.now();
    bursts.current.push({ id: t + Math.random(), x: m.x, y: m.y, size: m.size, at: t });
    const r = remotes.current.get(m.key);
    if (r) r.roll = undefined;
    if (!m.hit) return;
    if (m.hit.startsWith(SM)) return breakSnowman(m.hit.slice(SM.length), t);
    if (m.hit === sessionKey) freezeMe(t);
    splats.current.set(m.hit, t);
    if (npc && m.hit === `npc-${room}`) bubbles.current.set(npc.name, { body: "으악, 눈덩이다! ❄️", at: t });
  }
  const popRef = useRef(pop);
  popRef.current = pop;

  // 다른 사람의 감정 표현·눈덩이 수신
  useEffect(() => {
    fxBus.current = (m) => {
      if (m.room !== room || m.key === sessionKey) return;
      if (m.kind === "emote") emotes.current.set(m.key, { e: m.emote, at: performance.now() });
      else if (m.kind === "snowman") snowmen.current = pushSnowman(snowmen.current, m);
      // 눈덩이는 오두막 안과 밖 사이로는 오가지 않는다
      else if (!!remotes.current.get(m.key)?.in !== insideRef.current) return;
      else if (m.kind === "snow") launchRef.current(m);
      else popRef.current(m);
    };
    return () => {
      fxBus.current = null;
    };
  }, [fxBus, room, sessionKey]);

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
      // 방명록 트리가 열려 있으면 그 창이 키를 받는다 (Esc로 닫기도 그 창이 처리)
      if (boardRef.current) return;
      // 조작법 카드는 아무 키나 누르면 닫힌다. Enter·Space·Esc는 닫기만 한다.
      if (guideRef.current) {
        actRef.current.closeGuide();
        if (e.key === "Enter" || e.code === "Space" || e.key === "Escape") {
          e.preventDefault();
          return;
        }
      }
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
      if (e.code === "KeyQ") {
        // 누르고 있는 동안 힘을 모으고, 떼면 던진다
        if (!e.repeat) actRef.current.chargeStart();
        return;
      }
      if (e.code === "KeyC") {
        actRef.current.toggleNear();
        return;
      }
      if (e.code === "KeyE") {
        if (!e.repeat) actRef.current.rollStart();
        return;
      }
      const digit = /^Digit([1-4])$/.exec(e.code);
      if (digit) {
        actRef.current.emote(Number(digit[1]) - 1);
        return;
      }
      if (k) {
        e.preventDefault();
        keys.current.add(k);
        target.current = null;
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "KeyE") actRef.current.rollEnd();
      else if (e.code === "KeyQ") actRef.current.throwSnow();
      else if (e.key === "Meta") keys.current.clear(); // macOS는 Cmd를 누른 동안 keyup을 안 보냄
      else if (MOVE_KEYS[e.code]) keys.current.delete(MOVE_KEYS[e.code]);
    };
    const blur = () => {
      keys.current.clear();
      rolling.current = null;
      charging.current = null;
    };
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
      // 눈에 맞으면 잠깐 얼어서 못 움직인다 (누르고 있던 키는 풀리면 이어진다)
      if (isFrozen(now)) {
        vx = 0;
        vy = 0;
      }
      const moving = vx !== 0 || vy !== 0;
      if (moving && sitting.current) {
        sitting.current = false;
        const said = me && bubbles.current.get(me.nickname)?.body;
        if (me && (said === SIT_FIRE || said === SIT_BENCH)) bubbles.current.delete(me.nickname);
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
        // 눈덩이를 굴리는 중이면 실제로 걸은 만큼 커진다
        if (rolling.current) rolling.current.dist += Math.hypot((c.x - s.x) * W, (c.y - s.y) * H);
        s.x = c.x;
        s.y = c.y;
        if (vx) s.dir = vx > 0 ? 1 : -1;
        // 굴리던 눈덩이가 사람에 닿으면 터진다
        if (rolling.current) actRef.current.rollHit();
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
          ...(rolling.current && { roll: Math.min(1, rolling.current.dist / ROLL_FULL_PX) }),
          ...(sitting.current && { sit: sitDown.current }),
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
  const walkFrame = (1 + (Math.floor(now / 210) % 2)) as 1 | 2;
  // 노엘·물범은 가끔 눈을 깜빡인다
  const idleFrame = (Math.floor(now / 180) % 22 === 0 ? 2 : Math.floor(now / 700) % 2) as 0 | 1 | 2;
  /** 눈덩이에 막 맞은 사람인지 (맞은 뒤 SPLAT_MS 동안) */
  const hitNow = (key: string) => {
    const at = splats.current.get(key);
    return at !== undefined && now >= at && now - at < SPLAT_MS;
  };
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
  // 굴리는 눈덩이는 내 발 앞에 있다
  // 세워 둔 눈사람 중 아직 서 있는 것 (눈덩이 과녁). half는 맞는 너비의 절반(화면 픽셀).
  const standingSnowmen = () =>
    inside
      ? []
      : snowmen.current
          .filter((m) => m.room === room && m.brokeAt === undefined)
          .map((m) => ({ key: `${SM}${m.id}`, x: m.x, y: m.y, half: ((TEAM.snowman().w * (0.6 + 0.8 * m.size) * tPx) / 2) * 0.7 }));
  const ballAt = () => {
    const s = meState.current;
    return fit(s.x + (s.dir * 24) / dims.w, s.y + 0.002);
  };
  const mySeed = look ?? hash(sessionKey) % 9973;

  type Actor = { key: string; x: number; y: number; dir: 1 | -1; moving: boolean; nickname: string; color: string; seed: number; mine?: boolean; npc?: boolean; jumpAt?: number; roll?: number; sit?: number };
  const actors: Actor[] = [
    ...(npc && !inside
      ? [{ key: `npc-${room}`, ...npcPos, dir: -1 as const, moving: false, nickname: npc.name, color: "#c8402f", seed: 0, npc: true }]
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
        roll: r?.roll,
        sit: r?.sit,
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
      roll: rolling.current ? Math.min(1, rolling.current.dist / ROLL_FULL_PX) : undefined,
      sit: sitting.current ? sitDown.current : undefined,
    });
  }
  actors.sort((a, b) => a.y - b.y);

  // F로 하는 일들
  const say = (body: string) => me && bubbles.current.set(me.nickname, { body, at: performance.now() });
  // 섬지기를 부르거나 누르면 이름을 넣어 말을 걸 준비를 한다
  const callNpc = () => {
    if (!npc) return;
    setText((t) => (npc.call.test(t) ? t : `${npc.name}, ${t}`));
    inputRef.current?.focus();
  };
  // 자리 중 남이 없는 곳에서 가장 가까운 데 앉는다. 다 차 있으면 못 앉는다.
  const sitAt = (seats: Seat[], body: string) => {
    const taken = (seat: { x: number; y: number }) =>
      others.some((u) => {
        const r = remotes.current.get(u.key);
        return !!r && Math.hypot((r.tx - seat.x) * dims.w, (r.ty - seat.y) * dims.h * view.k) < SEAT_PX;
      });
    const s = meState.current;
    const free = seats.filter((seat) => !taken(seat)).sort(
      (a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y),
    );
    if (!free.length) {
      say("자리가 다 찼어요… 조금 기다려 볼까요?");
      return;
    }
    const seat = free[0];
    Object.assign(s, { x: seat.x, y: seat.y + 0.002, dir: seat.dir });
    sitDown.current = seat.down;
    keys.current.clear();
    target.current = null;
    sitting.current = true;
    pending.current = {};
    say(body);
  };
  const sitByFire = () => sitAt(FIRE_SEATS, SIT_FIRE);
  const goInside = (v: boolean, pos: { x: number; y: number }) => {
    insideRef.current = v;
    setInside(v);
    Object.assign(meState.current, pos);
    keys.current.clear();
    target.current = null;
    sitting.current = false;
    rolling.current = null;
    charging.current = null;
    pending.current = {};
  };
  const exitPos = useRef({ x: 0.5, y: 0.6 });
  const enterLodge = (x: number, y: number) => {
    exitPos.current = clampToFloor(x, y + 0.05);
    goInside(true, { x: 0.5, y: 0.82 });
  };
  const leaveLodge = () => goInside(false, exitPos.current);
  // 눈덩이: 보는 방향으로 날아가 그 줄에 있는 가장 가까운 사람(섬지기 포함)을 맞힌다. 맞았는지는 던진 쪽이 정해 알린다.
  // 오두막 안에서는 던지지 않는다.
  actRef.current = {
    chargeStart: () => {
      if (!me) return;
      if (insideRef.current) {
        bubbles.current.set(me.nickname, { body: "오두막 안에서는 눈을 던질 수 없어요 🏠", at: performance.now() });
        return;
      }
      if (charging.current === null && performance.now() - lastFx.current >= 550) charging.current = performance.now();
    },
    throwSnow: () => {
      const start = charging.current;
      charging.current = null;
      const t = performance.now();
      if (!me || start === null || insideRef.current) return;
      lastFx.current = t;
      const power = Math.min(1, (t - start) / CHARGE_MS);
      const reach = THROW_MIN_PX + (THROW_MAX_PX - THROW_MIN_PX) * power;
      const s = meState.current;
      const H = dims.h * view.k;
      // 사람·섬지기와 세워 둔 눈사람 중 그 줄에서 가장 가까운 것을 맞힌다
      let hit: { key: string; x: number; y: number } | null = null;
      for (const a of [...actors.filter((x) => !x.mine), ...standingSnowmen()]) {
        const dx = (a.x - s.x) * dims.w * s.dir;
        const dy = Math.abs((a.y - s.y) * H);
        if (dx > 8 && dx < reach && dy < 30 && (!hit || dx < (hit.x - s.x) * dims.w * s.dir)) hit = a;
      }
      const tx = hit ? hit.x : Math.min(0.98, Math.max(0.02, s.x + (s.dir * reach) / dims.w));
      const m: FxPayload = {
        kind: "snow",
        key: sessionKey,
        room,
        x: s.x,
        y: s.y,
        tx,
        ty: hit ? hit.y : s.y,
        hit: hit ? hit.key : null,
        ms: flightMs(Math.abs(tx - s.x) * dims.w),
      };
      launch(m);
      sendFx(m);
    },
    emote: (e: number) => {
      const t = performance.now();
      if (!me || t - lastFx.current < 400) return;
      lastFx.current = t;
      emotes.current.set(sessionKey, { e, at: t });
      sendFx({ kind: "emote", key: sessionKey, room, emote: e });
    },
    // 가까이 있는 사람이 있을 때만 켜고 끈다
    toggleNear: () => {
      if (nearKeys.length > 0) setNearMode(!nearOn);
    },
    // 눈사람은 바깥에서만 만든다
    rollStart: () => {
      if (!me || rolling.current || insideRef.current) return;
      rolling.current = { dist: 0 };
      pending.current = {};
    },
    // 굴리던 눈덩이를 그 자리에 세운다. 너무 작으면 눈사람이 되지 않는다.
    rollEnd: () => {
      const r = rolling.current;
      rolling.current = null;
      if (!me || !r) return;
      pending.current = {};
      const size = Math.min(1, r.dist / ROLL_FULL_PX);
      if (size < ROLL_MIN) {
        bubbles.current.set(me.nickname, { body: "눈이 모자라요… E를 누른 채 더 걸어 봐요 ⛄", at: performance.now() });
        return;
      }
      const p = ballAt();
      const id = `${sessionKey.slice(0, 8)}-${Math.random().toString(36).slice(2, 10)}`;
      const m: SnowmanFx = { kind: "snowman", key: sessionKey, room, x: p.x, y: p.y, size, nickname: me.nickname, id };
      snowmen.current = pushSnowman(snowmen.current, m);
      sendFx(m);
    },
    // 굴리던 눈덩이가 사람이나 섬지기에 닿으면 그 자리에서 터지고, 맞은 사람은 눈 범벅이 된다
    rollHit: () => {
      const r = rolling.current;
      if (!me || !r) return;
      const size = Math.min(1, r.dist / ROLL_FULL_PX);
      if (size < ROLL_MIN) return;
      const p = ballAt();
      const H = dims.h * view.k;
      const reach = (rollCells(size) / 2 + 7) * tPx;
      const hit =
        actors.find((a) => !a.mine && Math.abs((a.x - p.x) * dims.w) < reach && Math.abs((a.y - p.y) * H) < 18) ??
        standingSnowmen().find((m) => Math.abs((m.x - p.x) * dims.w) < reach + m.half && Math.abs((m.y - p.y) * H) < 18);
      if (!hit) return;
      rolling.current = null;
      pending.current = {};
      const m: BurstFx = { kind: "burst", key: sessionKey, room, x: p.x, y: p.y, size, hit: hit.key };
      pop(m);
      sendFx(m);
      bubbles.current.set(me.nickname, { body: "앗, 눈덩이가 부서졌어요! 💥", at: performance.now() });
    },
    closeGuide,
    exit: () => insideRef.current && leaveLodge(),
    jump: () => {
      if (!me || performance.now() - jumpAt.current < JUMP_MS || isFrozen(performance.now())) return;
      jumpAt.current = performance.now();
      pending.current = { jump: true };
    },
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
    kind?: "lodge" | "landmark" | "tree";
    /** 지나갈 수 없는 밑동. w는 그림 너비 중 막는 비율, d는 그림 너비에 대한 앞뒤 깊이 */
    solid?: { w: number; d: number };
    act?: { label: string; run: () => void };
    /** 소품 머리 위에 띄우는 말풍선 */
    say?: string;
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
    ...FIRE_SEATS.map((seat): Prop => ({ s: TEAM.logSeat(), x: seat.x, y: seat.y })),
    { s: TEAM.bench(), ...BENCH_OUT, solid: { w: 0.95, d: 0.3 }, act: { label: "벤치에 앉기", run: () => sitAt(benchSeats(BENCH_OUT.x, BENCH_OUT.y), SIT_BENCH) } },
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
    { s: TEAM.bench(), ...BENCH_IN, solid: { w: 0.95, d: 0.3 }, act: { label: "벤치에 앉기", run: () => sitAt(benchSeats(BENCH_IN.x, BENCH_IN.y), SIT_BENCH) } },
  ];
  const props: Prop[] = inside
    ? indoor
    : isHub
    ? [
        ...common,
        { s: TEAM.bigTree(), x: 0.5, y: 0.57, k: 1.5, big: true, kind: "tree", solid: { w: 0.5, d: 0.22 }, act: { label: "트리에 방명록 남기기", run: openBoard } },
        { s: TEAM.gifts(), x: 0.45, y: 0.585, act: { label: "선물 열기", run: () => say(pick(GIFTS)) } },
        { s: TEAM.gifts(), x: 0.555, y: 0.59, act: { label: "선물 열기", run: () => say(pick(GIFTS)) } },
        { s: TEAM.lodge(), x: 0.25, y: 0.53, k: 0.72, big: true, kind: "lodge", solid: { w: 0.92, d: 0.24 }, act: { label: "오두막 들어가기", run: () => enterLodge(0.25, 0.53) } },
        { s: TEAM.booth(), x: 0.77, y: 0.54, solid: { w: 0.92, d: 0.28 }, act: { label: "크리스마스 운세 뽑기", run: () => say(`🔮 ${pick(FORTUNES)}`) } },
        { s: TEAM.board(), x: 0.67, y: 0.5, solid: { w: 0.85, d: 0.18 } },
        { s: TEAM.snowman(), x: 0.68, y: 0.63, solid: { w: 0.8, d: 0.5 }, act: { label: "눈사람 쓰다듬기", run: () => say("⛄ 같이 대피해 줘서 고마워!") } },
        { s: TEAM.mailbox(), x: 0.36, y: 0.6, solid: { w: 0.6, d: 0.4 } },
        // YAPP 얍커톤 캐릭터 셋이 노트북을 들고 서 있다
        ...([0, 1, 2] as const).map((i): Prop => ({
          s: TEAM.yapp(i),
          x: 0.44 + i * 0.06,
          y: i === 1 ? 0.7 : 0.69,
          // 셋이 번갈아 살짝 들썩인다
          dy: Math.floor(now / 400 + i) % 2,
          say: yappSay.current?.i === i && now - yappSay.current.at < BUBBLE_MS ? yappSay.current.body : undefined,
          act: { label: "YAPP 친구들에게 인사하기", run: () => void (yappSay.current = { i, body: pick(YAPP_LINES), at: performance.now() }) },
        })),
      ]
    : [
        ...common,
        { s: TEAM.lodge(), x: 0.5, y: 0.52, k: 0.9, big: true, kind: "lodge", solid: { w: 0.92, d: 0.24 }, act: { label: "오두막 들어가기", run: () => enterLodge(0.5, 0.52) } },
        ...(landmark ? [{ s: landmark, x: 0.76, y: 0.59, k: 1.6, kind: "landmark", solid: { w: 0.8, d: 0.3 } } satisfies Prop] : []),
        { s: TEAM.snowman(), x: 0.63, y: 0.6, solid: { w: 0.8, d: 0.5 }, act: { label: "눈사람 쓰다듬기", run: () => say("⛄ 같이 대피해 줘서 고마워!") } },
        { s: TEAM.mailbox(), x: 0.38, y: 0.59, solid: { w: 0.6, d: 0.4 } },
        { s: TEAM.bigTree(), x: 0.3, y: 0.57, k: 1, kind: "tree", solid: { w: 0.5, d: 0.22 }, act: { label: "트리에 방명록 남기기", run: openBoard } },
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
  if (npc && !inside) solids.push({ x: npcPos.x, y: npcPos.y - 0.008, rx: 0.022, ry: 0.016 });
  solidsRef.current = solids;

  // 가장 가까운 할 일 하나
  const acts: Act[] = [
    ...props.flatMap((p) => (p.act ? [{ x: p.x, y: p.y, ...p.act }] : [])),
    ...(npc && !inside ? [{ ...npcPos, label: `${npc.name}에게 말 걸기`, run: callNpc }] : []),
    // 섬 아래 다리 끝에서는 지도로 나가 다른 섬을 고를 수 있다 (기준점을 바닥 밖에 둬서 다리 근처에서만 뜬다)
    ...(inside ? [{ x: 0.5, y: ROOM.y1, label: "밖으로 나가기", run: leaveLodge }] : [{ x: 0.5, y: 0.9, label: "다리 건너 다른 섬 가기", run: onExit }]),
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
        // 스크롤로 축소하면 지도로 나간다 (확대해서 들어온 것의 반대).
        // 한 번에 이어서 굴린 양만 센다: 잠깐(250ms) 멈췄다 굴리면 처음부터 다시 센다.
        // 창·대화 목록처럼 스크롤되는 곳 위에서 굴린 것은 세지 않는다.
        const gap = e.timeStamp - wheelAt.current;
        wheelAt.current = e.timeStamp;
        if (e.deltaY <= 0 || gap > 250) wheelOut.current = 0;
        if (e.deltaY <= 0) return;
        const el = e.target as HTMLElement;
        if (boardOpen || picking || guide || el.closest("[data-ui], .guestbook") || scrollsInside(el, sceneRef.current)) {
          wheelOut.current = 0;
          return;
        }
        wheelOut.current += e.deltaY;
        if (wheelOut.current > 400) onExit();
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
          <PropView
            key={i}
            src={p.s.src}
            sw={p.s.w}
            sh={p.s.h}
            x={p.x}
            top={sy(p.y)}
            k={k}
            z={Math.round(p.y * 1000) + (p.lift ?? 0)}
            dy={p.dy}
            glow={p.glow}
            kind={p.kind}
            label={p.kind === "lodge" ? `${island.emoji} ${island.name}` : undefined}
            hung={p.kind === "tree" ? hung : undefined}
            say={p.say}
          />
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
              // 위치는 transform으로 옮겨 레이아웃을 다시 계산하지 않고 GPU 합성으로 움직인다.
              // 점프하면 잠깐 뜨고, 앉아 있으면 자리 윗면까지 내려가 걸터앉는다. 픽셀아트가 번지지 않게 정수 px로.
              transform: `translate3d(${Math.round(a.x * dims.w)}px, ${Math.round(
                sy(a.y) * dims.h -
                  (a.jumpAt && now - a.jumpAt < JUMP_MS ? Math.sin((Math.PI * (now - a.jumpAt)) / JUMP_MS) * tPx * 12 : 0) +
                  (a.sit ?? 0) * tPx,
              )}px, 0) translate(-50%, -100%)`,
              zIndex: Math.round(a.y * 1000) + 1,
            }}
            onPointerDown={
              a.npc && npc
                ? (e) => {
                    // 섬지기를 누르면 이름을 불러 말을 걸 준비를 한다
                    e.stopPropagation();
                    callNpc();
                  }
                : undefined
            }
          >
            {say && <div className={`say ${a.npc ? "say-noel" : ""} ${say.near ? "say-near" : ""}`}>{say.near ? `🤫 ${say.body}` : say.body}</div>}
            {a.mine && nearOn && <div className="near-ring" aria-hidden />}
            {(() => {
              const em = emotes.current.get(a.key);
              return em && now - em.at < EMOTE_MS ? (
                <div className="emote" aria-hidden>
                  {EMOTES[em.e]}
                </div>
              ) : null;
            })()}
            {hitNow(a.key) && (
              <>
                <div className="splat" aria-hidden />
                <div className="snow-bits" aria-hidden>
                  {BITS.map(([dx, dy], i) => (
                    <i key={i} style={{ ["--dx" as string]: `${dx}px`, ["--dy" as string]: `${dy}px` }} />
                  ))}
                </div>
                <div className="pow" aria-hidden>
                  퍽!
                </div>
              </>
            )}
            {a.mine && charging.current !== null && (
              <div className="charge" aria-hidden>
                <i style={{ width: `${Math.min(1, (now - charging.current) / CHARGE_MS) * 100}%` }} />
              </div>
            )}
            {a.npc && npcBusy && <div className="say say-noel">…</div>}
            <img
              alt=""
              src={
                a.npc
                  ? isHub
                    ? TEAM.keeper(idleFrame).src
                    : TEAM.npc(room, idleFrame).src
                  : TEAM.avatar(a.seed, a.moving ? walkFrame : 0).src
              }
              className={`sprite ${a.moving ? "walk" : ""} ${a.npc ? (isHub ? "sprite-noel" : "sprite-npc") : ""} ${hitNow(a.key) ? "frozen" : ""} ${a.sit !== undefined ? "sit" : ""}`}
              style={{ transform: `scaleX(${a.dir})` }}
              draggable={false}
            />
            {a.sit !== undefined && (
              <div className="sit-feet" aria-hidden>
                <i />
                <i />
              </div>
            )}
            <div className={`tag ${a.npc ? "tag-noel" : ""}`}>
              {/* 이름 앞 점은 그 사람이 사는 섬의 색 */}
              {!a.npc && <span className="tag-dot" style={{ background: a.color }} aria-hidden />}
              {a.npc && npc ? (isHub ? npc.title : `${npc.name} · ${npc.title}`) : a.nickname}
            </div>
            {a.mine && nearest && (
              <button data-ui type="button" className="interact-tip" onClick={nearest.run}>
                <b>F</b>
                {nearest.label}
              </button>
            )}
          </div>
        );
      })}

      {/* 날아가는 눈덩이 */}
      {(balls.current = balls.current.filter((b) => now - b.at < b.ms)).map((b) => {
        const f = Math.min(1, (now - b.at) / b.ms);
        return (
          <div
            key={b.id}
            className="snowball"
            aria-hidden
            style={{
              left: `${(b.x + (b.tx - b.x) * f) * 100}%`,
              top: `calc(${sy(b.y + (b.ty - b.y) * f) * 100}% - ${34 + Math.sin(Math.PI * f) * 34 * (b.ms / BALL_MS)}px)`,
              zIndex: 1500,
            }}
          />
        );
      })}

      {/* 세워 둔 눈사람 */}
      {(snowmen.current = snowmen.current.filter((m) => m.brokeAt === undefined || now - m.brokeAt < MELT_MS))
        .filter((m) => m.room === room && !inside)
        .map((m) => {
          const s = TEAM.snowman();
          const k = 0.6 + 0.8 * m.size;
          const melting = m.brokeAt !== undefined && now >= m.brokeAt;
          return (
            <div
              key={m.id}
              className={`scene-prop made-snowman ${melting ? "melting" : ""}`}
              style={{
                left: `${m.x * 100}%`,
                top: `${sy(m.y) * 100}%`,
                width: `calc(var(--t) * ${(s.w * k).toFixed(1)})`,
                zIndex: Math.round(m.y * 1000),
              }}
            >
              <img alt="" src={s.src} draggable={false} style={{ aspectRatio: `${s.w} / ${s.h}` }} />
              {now - m.at < 6000 && !melting && <span className="sm-tag">{m.nickname}님의 눈사람</span>}
              {melting && (
                <>
                  <div className="snow-bits" aria-hidden>
                    {BITS.map(([dx, dy], i) => (
                      <i key={i} style={{ ["--dx" as string]: `${dx * 1.6}px`, ["--dy" as string]: `${dy * 1.2}px` }} />
                    ))}
                  </div>
                  <div className="pow" aria-hidden>
                    와르르!
                  </div>
                </>
              )}
            </div>
          );
        })}

      {/* 굴리는 중인 눈덩이: 굴리는 사람의 발 앞에 있고, 다른 사람에게도 보인다 */}
      {actors.map((a) => {
        if (a.roll === undefined) return null;
        const p = a.mine ? ballAt() : clampToFloor(a.x + (a.dir * 24) / dims.w, a.y + 0.002);
        return (
          <div
            key={`roll-${a.key}`}
            className="rollball"
            aria-hidden
            style={{
              left: `${p.x * 100}%`,
              top: `${sy(p.y) * 100}%`,
              width: `calc(var(--t) * ${rollCells(a.roll).toFixed(1)})`,
              zIndex: Math.round(p.y * 1000) + 2,
            }}
          />
        );
      })}

      {/* 부딪혀 터진 눈덩이 */}
      {(bursts.current = bursts.current.filter((b) => now - b.at < BURST_MS)).map((b) => {
        const k = 1.4 + b.size * 2;
        return (
          <div key={b.id} className="burst" aria-hidden style={{ left: `${b.x * 100}%`, top: `${sy(b.y) * 100}%`, zIndex: 1500 }}>
            <div className="snow-bits">
              {[...BITS, ...BITS.map(([dx, dy]): [number, number] => [dx * 0.6, dy * 0.4 + 8])].map(([dx, dy], i) => (
                <i key={i} style={{ ["--dx" as string]: `${(dx * k).toFixed(0)}px`, ["--dy" as string]: `${(dy * k).toFixed(0)}px` }} />
              ))}
            </div>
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
            <div className="whitespace-nowrap text-sm font-bold text-emerald-300 sm:text-base">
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
              onClick={() => setPicking(!picking)}
            >
              🧥 캐릭터
            </button>
          )}
          {me && (
            <button
              className="hud-btn"
              aria-label="조작법 보기"
              title="조작법 보기"
              onClick={() => {
                setPicking(false);
                setGuide(true);
              }}
            >
              ❓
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
        <LookPicker
          look={mySeed}
          onSave={(next) => {
            onLook(next);
            setPicking(false);
          }}
          onClose={() => setPicking(false)}
        />
      )}

      {boardOpen && <Guestbook key={room} islandId={room} me={me} onClose={() => setBoardOpen(false)} />}

      {guide && me && !boardOpen && !picking && (
        <div data-ui className="look-picker guide-card" role="dialog" aria-label="조작법">
          <div className="look-title">🎮 광장에서 할 수 있는 것</div>
          <ul className="guide-list">
            <li><span><kbd>WASD</kbd><kbd>방향키</kbd></span>걷기</li>
            <li><span><kbd>Enter</kbd></span>말하기 (머리 위 말풍선)</li>
            <li><span><kbd>F</kbd></span>가까운 것과 놀기: 섬지기에게 말 걸기, 불 쬐기, 오두막, 방명록 트리</li>
            <li><span><kbd>Space</kbd></span>점프</li>
            <li><span><kbd>Q</kbd></span>꾹 눌렀다 떼면 눈덩이 (오래 누를수록 멀리). 맞은 사람은 잠깐 얼고, 눈사람은 무너져요. 오두막 안에서는 못 던져요</li>
            <li><span><kbd>E</kbd></span>누른 채 걸으면 눈덩이가 커지고, 떼면 눈사람. 사람에 부딪히면 퍽!</li>
            <li><span><kbd>C</kbd></span>가까이 있는 사람끼리만 대화</li>
            <li><span><kbd>1</kbd>~<kbd>4</kbd></span>감정 표현 ❤️ 😭 😂 🎄</li>
          </ul>
          <p className="look-note">휴대폰은 화면을 눌러 걷고, 아래 버튼으로 같은 걸 할 수 있어요. 위 ❓ 버튼으로 다시 볼 수 있어요.</p>
          <div className="look-actions">
            <button className="hud-btn ml-auto" onClick={closeGuide}>
              알겠어요!
            </button>
          </div>
        </div>
      )}

      {/* 대화 기록 + 입력 */}
      <div data-ui className="scene-bottom">
        <div className="chatlog">
          {log.length === 0 ? (
            <div className="text-white/50">
              WASD·방향키로 움직이고(휴대폰은 화면을 눌러서), Enter로 말해요. F 상호작용 · Space 점프 · Q 눈덩이(오래 누를수록 멀리) · E를 누른 채 걸으면 눈사람(사람에 부딪히면 퍽!) · 1~4 감정 표현. 다른 사람 가까이 가면 🤫 버튼이나 C 키로 그 사람들끼리만 말할 수 있어요.
            </div>
          ) : (
            log.map((m) => (
              <div key={m.id} className={`truncate ${m.to ? "text-pink-200" : ""}`}>
                {m.to && "🤫 "}
                <b className={!m.resident_id && isNpcName(m.nickname) ? "text-amber-300" : m.to ? "text-pink-300" : "text-sky-200"}>
                  {m.nickname}
                </b>
                : {m.body}
              </div>
            ))
          )}
        </div>
        {/* 몸짓 버튼은 입력창 바로 위 */}
        {me && (
          <div className="fx-bar">
            {!inside && (
              <>
                <button
                  type="button"
                  // 누르고 있다가 떼면 던진다. 오래 누를수록 멀리 간다.
                  onPointerDown={() => actRef.current.chargeStart()}
                  onPointerUp={() => actRef.current.throwSnow()}
                  onPointerCancel={() => (charging.current = null)}
                  title="눈덩이 던지기 (Q를 누르고 있다가 떼기, 오래 누를수록 멀리)"
                >
                  ❄️ <small>Q</small>
                </button>
                <button
                  type="button"
                  className={rolling.current ? "on" : ""}
                  onClick={() => (rolling.current ? actRef.current.rollEnd() : actRef.current.rollStart())}
                  title="눈사람 만들기 (E를 누른 채 걷다가 떼기)"
                >
                  {rolling.current ? "⛄ 여기에 세우기" : <>⛄ <small>E</small></>}
                </button>
              </>
            )}
            {EMOTES.map((em, i) => (
              <button key={em} type="button" onClick={() => actRef.current.emote(i)} title={`감정 표현 (${i + 1})`}>
                {em} <small>{i + 1}</small>
              </button>
            ))}
          </div>
        )}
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
                title="가까이 있는 사람들끼리만 말하기 (C)"
                onClick={() => setNearMode(!nearOn)}
              >
                🤫 {nearKeys.length + 1}명 <small>C</small>
              </button>
            )}
            <input
              ref={inputRef}
              value={text}
              // 브라우저 자동완성·비밀번호 관리자가 저장된 아이디를 대화칸에 채우지 않게 한다
              type="text"
              name="solo-chat-message"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              data-1p-ignore
              data-lpignore="true"
              data-bwignore
              data-form-type="other"
              onChange={(e) => setText(Array.from(e.target.value).slice(0, 120).join(""))}
              placeholder={
                nearOn
                  ? `가까이 있는 ${nearKeys.length + 1}명끼리만 말하기 (기록이 남지 않아요)`
                  : npc
                    ? `Enter를 눌러 말하기 ('${npc.name}'${josa(npc.name, "을", "를")} 부르면 대답해요)`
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
