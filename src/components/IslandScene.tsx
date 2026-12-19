"use client";
/* eslint-disable react-hooks/refs, react-hooks/purity, react-hooks/immutability, react-hooks/set-state-in-effect, @next/next/no-img-element -- 게임 루프가 ref로 매 프레임 위치를 읽고, 브라우저 전용 상태를 마운트 뒤에 채움 */

import { useEffect, useMemo, useReducer, useRef, useState, type MutableRefObject } from "react";
import { CHRISTMAS_ID, ISLAND_BY_ID, islandColor } from "@/lib/islands";
import type { ChatMessage, MovePayload, PresenceUser } from "@/lib/world";
import { SPRITES, groundGrid, groundRects, type Sprite } from "./pixelArt";

/* ---------------- 픽셀 캐릭터 ---------------- */

const BODY_TOP = [
  "....RRRR....",
  "...RRRRRR.W.",
  "..RRRRRRRRW.",
  "..WWWWWWWW..",
  "..SSSSSSSS..",
  "..SKSSSSKS..",
  "..SSSSSSSS..",
  "...SSSSSS...",
  "..BBBBBBBB..",
  ".SBBBBBBBBS.",
  ".SBBGGGGBBS.",
  "..BBBBBBBB..",
];
const LEGS = [
  ["..LL....LL..", ".DDD....DDD."],
  ["...LL..LL...", "..DDD..DDD.."],
];
const NOEL_TOP = [
  "....HHHH....",
  "...HHHHHH.Y.",
  "..HHHHHHHHY.",
  "..WWWWWWWW..",
  ".YYSSSSSSYY.",
  ".YSKSSSSKSY.",
  ".YSSSSSSSSY.",
  ".YYSSSSSSYY.",
  "..RRWWWWRR..",
  ".SRRRRRRRRS.",
  ".SRRYYYYRRS.",
  "..RRRRRRRR..",
];

function spriteUrl(rows: string[], body: string, hat = "#c8402f") {
  const colors: Record<string, string> = {
    R: hat,
    W: "#fff4dc",
    S: "#f6d2b0",
    K: "#0b1230",
    B: body,
    G: "#e8b94a",
    L: "#2b2f4a",
    D: "#0b1230",
    H: "#2a8a5a",
    Y: "#e8b94a",
  };
  let rects = "";
  rows.forEach((row, y) =>
    [...row].forEach((c, x) => {
      if (colors[c]) rects += `<rect x="${x}" y="${y}" width="1" height="1" fill="${colors[c]}"/>`;
    }),
  );
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 14" shape-rendering="crispEdges">${rects}</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const spriteCache = new Map<string, string>();
function avatarSprite(color: string, frame: 0 | 1) {
  const k = `${color}-${frame}`;
  if (!spriteCache.has(k)) spriteCache.set(k, spriteUrl([...BODY_TOP, ...LEGS[frame]], color));
  return spriteCache.get(k)!;
}
const NOEL_SPRITE = spriteUrl([...NOEL_TOP, ...LEGS[0]], "#c8402f", "#2a8a5a");

/* ---------------- 섬 바닥 ---------------- */

// 아래쪽은 대화 입력창이 가리므로 섬은 화면 가운데보다 조금 아래까지만 둔다
const FLOOR = { cx: 0.5, cy: 0.6, rx: 0.45, ry: 0.245 };
/** 소품·노엘 자리는 처음 잡은 바닥(cy 0.64, ry 0.27) 기준이라 지금 바닥에 맞게 옮긴다 */
const fy = (y: number) => FLOOR.cy + (y - 0.64) * (FLOOR.ry / 0.27);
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

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}
function spawnFor(key: string) {
  const h = hash(key);
  return clampToFloor(0.3 + ((h % 100) / 100) * 0.4, 0.62 + (((h >> 7) % 100) / 100) * 0.2);
}

type Remote = { x: number; y: number; tx: number; ty: number; dir: 1 | -1; moving: boolean; seen: number };
type Bubble = { body: string; at: number };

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
  sendMove: (m: MovePayload) => void;
  onSwitch: (id: string) => void;
  onExit: () => void;
};

const BUBBLE_MS = 7000;
const SPEED_PX = 230;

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
  sendMove,
  onSwitch,
  onExit,
}: Props) {
  const island = ISLAND_BY_ID[room];
  const isHub = room === CHRISTMAS_ID;
  const sceneRef = useRef<HTMLDivElement>(null);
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

  const meState = useRef({ ...spawnFor(sessionKey), dir: 1 as 1 | -1, moving: false });
  const keys = useRef(new Set<string>());
  const target = useRef<{ x: number; y: number } | null>(null);
  const remotes = useRef(new Map<string, Remote>());
  const bubbles = useRef(new Map<string, Bubble>());
  const seenIds = useRef(new Set<string>());
  const enteredAt = useRef(0);
  const noelPos = isHub ? { x: 0.6, y: fy(0.55) } : { x: 0.36, y: fy(0.53) };

  // 방이 바뀌면 초기화
  useEffect(() => {
    enteredAt.current = performance.now();
    remotes.current.clear();
    bubbles.current.clear();
    seenIds.current.clear();
    meState.current = { ...spawnFor(sessionKey + room), dir: 1, moving: false };
    target.current = null;
    bubbles.current.set(noelName, {
      body: isHub
        ? "크리스마스섬에 온 걸 환영해! 여긴 모든 섬 사람이 모이는 곳이야. 나를 부르려면 '노엘'이라고 말해 줘."
        : `${island.name} 대피소에 온 걸 환영해! 같은 섬 친구들한테 인사해 봐. 나를 부르려면 '노엘'!`,
      at: performance.now() + 1500,
    });
  }, [room, sessionKey, isHub, island.name, noelName]);

  // 다른 사람 이동 수신
  useEffect(() => {
    moveBus.current = (m) => {
      if (m.room !== room || m.key === sessionKey) return;
      const r = remotes.current.get(m.key);
      if (r) Object.assign(r, { tx: m.x, ty: m.y, dir: m.dir, moving: m.moving, seen: performance.now() });
      else
        remotes.current.set(m.key, { x: m.x, y: m.y, tx: m.x, ty: m.y, dir: m.dir, moving: m.moving, seen: performance.now() });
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
      bubbles.current.set(m.nickname, { body: m.body, at: now });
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
      if (moving) {
        const len = Math.hypot(vx, vy);
        const nx = s.x + ((vx / len) * SPEED_PX * dt) / W;
        const ny = s.y + ((vy / len) * SPEED_PX * dt) / H;
        const c = clampToFloor(nx, ny);
        s.x = c.x;
        s.y = c.y;
        if (vx) s.dir = vx > 0 ? 1 : -1;
      }
      s.moving = moving;

      if (me && ((moving && now - lastSent > 100) || (wasMoving && !moving) || now - lastBeat > 2500)) {
        sendMove({
          key: sessionKey,
          room,
          x: s.x,
          y: s.y,
          dir: s.dir,
          moving,
          nickname: me.nickname,
          islandId: me.islandId,
        });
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
    const rect = sceneRef.current!.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = FLOOR.cy + ((e.clientY - rect.top) / rect.height - view.cy) / view.k;
    target.current = clampToFloor(x, y);
    inputRef.current?.blur();
  };

  const now = performance.now();
  const frame = (Math.floor(now / 180) % 2) as 0 | 1;
  const bubbleFor = (name: string) => {
    const b = bubbles.current.get(name);
    if (!b || now < b.at - 1500 || now - Math.max(b.at, 0) > BUBBLE_MS) return null;
    if (now < b.at) return null;
    return b.body;
  };

  // 이 방에 있는 사람 (나 제외)
  const others = useMemo(
    () => presence.filter((u) => u.room === room && u.key !== sessionKey),
    [presence, room, sessionKey],
  );
  const onlineCount = others.length + (me ? 1 : 0);

  type Actor = { key: string; x: number; y: number; dir: 1 | -1; moving: boolean; nickname: string; color: string; mine?: boolean; noel?: boolean };
  const actors: Actor[] = [
    { key: "noel", ...noelPos, dir: -1, moving: false, nickname: noelName, color: "#c8402f", noel: true },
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
      mine: true,
    });
  }
  actors.sort((a, b) => a.y - b.y);

  // 소품: x·y는 발이 닿는 자리(화면 비율), w는 너비(화면 단위 --u의 배수)
  type Prop = { s: Sprite; x: number; y: number; w: number; glow?: "lamp" | "fire" };
  const fire = SPRITES.fire[frame];
  const props: Prop[] = isHub
    ? [
        { s: SPRITES.bigTree, x: 0.5, y: 0.54, w: 15 },
        { s: SPRITES.giftRed, x: 0.44, y: 0.555, w: 3 },
        { s: SPRITES.giftBlue, x: 0.555, y: 0.56, w: 2.6 },
        { s: SPRITES.giftRed, x: 0.53, y: 0.575, w: 2.2 },
        { s: SPRITES.cabin, x: 0.25, y: 0.53, w: 15 },
        { s: SPRITES.cabin, x: 0.76, y: 0.52, w: 13 },
        { s: SPRITES.tree, x: 0.13, y: 0.63, w: 6 },
        { s: SPRITES.tree, x: 0.36, y: 0.44, w: 5 },
        { s: SPRITES.tree, x: 0.64, y: 0.44, w: 5.4 },
        { s: SPRITES.tree, x: 0.88, y: 0.64, w: 6.4 },
        { s: SPRITES.tree, x: 0.17, y: 0.76, w: 6.6 },
        { s: SPRITES.tree, x: 0.84, y: 0.77, w: 6 },
        { s: SPRITES.lamp, x: 0.39, y: 0.63, w: 2.4, glow: "lamp" },
        { s: SPRITES.lamp, x: 0.61, y: 0.63, w: 2.4, glow: "lamp" },
        { s: SPRITES.lamp, x: 0.43, y: 0.86, w: 2.4, glow: "lamp" },
        { s: SPRITES.lamp, x: 0.57, y: 0.86, w: 2.4, glow: "lamp" },
        { s: SPRITES.snowman, x: 0.7, y: 0.66, w: 4.2 },
        { s: fire, x: 0.3, y: 0.78, w: 4.6, glow: "fire" },
      ]
    : [
        { s: SPRITES.cabin, x: 0.5, y: 0.5, w: 16 },
        { s: SPRITES.tree, x: 0.31, y: 0.45, w: 5.4 },
        { s: SPRITES.tree, x: 0.69, y: 0.45, w: 5 },
        { s: SPRITES.tree, x: 0.2, y: 0.54, w: 6 },
        { s: SPRITES.tree, x: 0.81, y: 0.55, w: 6.2 },
        { s: SPRITES.tree, x: 0.12, y: 0.66, w: 6.6 },
        { s: SPRITES.tree, x: 0.89, y: 0.67, w: 6 },
        { s: SPRITES.tree, x: 0.18, y: 0.78, w: 6.4 },
        { s: SPRITES.lamp, x: 0.4, y: 0.62, w: 2.4, glow: "lamp" },
        { s: SPRITES.lamp, x: 0.6, y: 0.62, w: 2.4, glow: "lamp" },
        { s: SPRITES.lamp, x: 0.43, y: 0.86, w: 2.4, glow: "lamp" },
        { s: SPRITES.lamp, x: 0.57, y: 0.86, w: 2.4, glow: "lamp" },
        { s: SPRITES.snowman, x: 0.74, y: 0.74, w: 4.2 },
        { s: SPRITES.giftRed, x: 0.57, y: 0.52, w: 2.4 },
        { s: fire, x: 0.3, y: 0.76, w: 4.6, glow: "fire" },
      ];
  // 섬마다 모양이 조금씩 다른 바닥 그림
  const grid = useMemo(() => groundGrid(view.aspect), [view.aspect]);
  const ground = useMemo(
    () => groundRects(hash(room) + 7, islandColor(island), { ...FLOOR, cy: view.cy, ry: view.ry }, grid),
    [room, island, view.cy, view.ry, grid],
  );

  const log = messages.slice(-6);
  const other = isHub ? me?.islandId : CHRISTMAS_ID;

  return (
    <div ref={sceneRef} className="scene" onPointerDown={onPointerDown}>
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

      {/* 섬 팻말 */}
      {!isHub && (
        <div className="scene-sign" style={{ left: "66%", top: `${sy(fy(0.53)) * 100}%`, zIndex: Math.round(fy(0.53) * 1000) }}>
          <span>{island.emoji}</span>
          {island.name}
        </div>
      )}

      {props.map((p, i) => (
        <div
          key={i}
          className={`scene-prop ${p.glow ? `glow-${p.glow}` : ""}`}
          style={{
            left: `${p.x * 100}%`,
            top: `${sy(fy(p.y)) * 100}%`,
            width: `calc(var(--u) * ${p.w})`,
            zIndex: Math.round(fy(p.y) * 1000),
          }}
        >
          <img alt="" src={p.s.src} draggable={false} style={{ aspectRatio: `${p.s.w} / ${p.s.h}` }} />
        </div>
      ))}

      {actors.map((a) => {
        const say = bubbleFor(a.nickname);
        return (
          <div
            key={a.key}
            className={`actor ${a.mine ? "mine" : ""}`}
            style={{ left: `${a.x * 100}%`, top: `${sy(a.y) * 100}%`, zIndex: Math.round(a.y * 1000) + 1 }}
            onPointerDown={
              a.noel
                ? (e) => {
                    e.stopPropagation();
                    setText((t) => (t.includes("노엘") ? t : `노엘, ${t}`));
                    inputRef.current?.focus();
                  }
                : undefined
            }
          >
            {say && <div className={`say ${a.noel ? "say-noel" : ""}`}>{say}</div>}
            {a.noel && noelBusy && <div className="say say-noel">…</div>}
            <img
              alt=""
              src={a.noel ? NOEL_SPRITE : avatarSprite(a.color, a.moving ? frame : 0)}
              className={`sprite ${a.moving ? "walk" : ""}`}
              style={{ transform: `scaleX(${a.dir})` }}
              draggable={false}
            />
            <div className={`tag ${a.noel ? "tag-noel" : ""}`}>{a.noel ? "NOEL 섬지기" : a.nickname}</div>
          </div>
        );
      })}

      {/* 위 막대 */}
      <div data-ui className="scene-top">
        <div className="scene-title">
          <span className="text-3xl">{island.emoji}</span>
          <div>
            <div className="title text-lg leading-tight sm:text-2xl">{island.name} 대피소</div>
            <div className="text-xs text-emerald-300">● {onlineCount}명 접속 중</div>
          </div>
        </div>
        <div className="flex gap-2">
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

      {/* 대화 기록 + 입력 */}
      <div data-ui className="scene-bottom">
        <div className="chatlog">
          {log.length === 0 ? (
            <div className="text-white/50">WASD·방향키로 움직이고, Enter로 말해요.</div>
          ) : (
            log.map((m) => (
              <div key={m.id} className="truncate">
                <b className={!m.resident_id && m.nickname === noelName ? "text-amber-300" : "text-sky-200"}>
                  {m.nickname}
                </b>
                : {m.body}
              </div>
            ))
          )}
        </div>
        {me ? (
          <form
            className="chat-input"
            onSubmit={(e) => {
              e.preventDefault();
              if (!text.trim()) return;
              onSend(text);
              setText("");
            }}
          >
            <input
              ref={inputRef}
              value={text}
              onChange={(e) => setText(Array.from(e.target.value).slice(0, 120).join(""))}
              placeholder="Enter를 눌러 말하기 ('노엘'을 부르면 대답해요)"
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
