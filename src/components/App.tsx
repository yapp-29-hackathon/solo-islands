"use client";
/* eslint-disable react-hooks/refs, react-hooks/purity, react-hooks/immutability, react-hooks/set-state-in-effect, @next/next/no-img-element -- 게임 루프가 ref로 매 프레임 위치를 읽고, 브라우저 전용 상태를 마운트 뒤에 채움 */

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { calledNpc } from "@/lib/npcs";
import { CHRISTMAS_ID, GROUPS, ISLANDS, ISLAND_BY_ID, SCENE_FADE_MS, SOLO_ISLANDS, islandColor } from "@/lib/islands";
import {
  cleanLook,
  cleanText,
  clip,
  newId,
  getSessionKey,
  getWorld,
  randomNickname,
  type ChatMessage,
  type FxPayload,
  type MovePayload,
  type PresenceUser,
  type Resident,
} from "@/lib/world";
import type { IslandStat } from "./GlobeView";
import Guestbook from "./Guestbook";
import IslandScene from "./IslandScene";
import { TEAM, landmarkSprite, sleighSprite } from "./pixelArt";

const GlobeView = dynamic(() => import("./GlobeView"), { ssr: false });

type Me = {
  residentId: string;
  islandId: string;
  nickname: string;
  comment: string;
  reason: string;
  no: number;
  issuedAt: string;
};

type Phase = "intro" | "loading" | "card" | "map";

/** 산타 썰매가 지구본 위를 날아 섬에 닿기까지 걸리는 시간 */
const FLIGHT_MS = 2600;
const ME_KEY = "solo.me.v1";
const LOOK_KEY = "solo-islands:look";

function NoelBox({ text, className = "" }: { text: string; className?: string }) {
  const [shown, setShown] = useState("");
  useEffect(() => {
    setShown("");
    let i = 0;
    const t = setInterval(() => {
      i++;
      setShown(text.slice(0, i));
      if (i >= text.length) clearInterval(t);
    }, 28);
    return () => clearInterval(t);
  }, [text]);
  return (
    <div className={`noel-box ${className}`}>
      <img className="noel-face" src="/img/noel-face.jpg" alt="섬지기 노엘" />
      <div className="min-w-0 flex-1">
        <div className="noel-name">NOEL</div>
        <p className="noel-text">
          {shown}
          <span className="caret">▌</span>
        </p>
      </div>
    </div>
  );
}

export default function App() {
  const world = useMemo(() => (typeof window === "undefined" ? null : getWorld()), []);
  const [phase, setPhase] = useState<Phase>("intro");
  const [me, setMe] = useState<Me | null>(null);
  const [residents, setResidents] = useState<Resident[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const seenResidents = useRef(new Set<string>());
  const npcBusyRef = useRef(false);
  const [presence, setPresence] = useState<PresenceUser[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  /** 지도에서 펼쳐 본 섬의 방명록 트리. 들어갈 수 없는 섬에도 방명록은 남길 수 있다. */
  const [boardId, setBoardId] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [room, setRoom] = useState<string | null>(null);
  // 대피소에 들어갈 때: 지구본에서 썰매가 날아가는 동안은 방을 열지 않고, 도착하면 연다
  const [flight, setFlight] = useState<{ from: string | null; to: string; key: number; ms: number } | null>(null);
  useEffect(() => {
    if (!flight) return;
    const t = setTimeout(() => {
      setRoom(flight.to);
      // 지도로 돌아왔을 때 다른 섬을 누르면 시점이 다시 맞춰지도록, 지금 보는 섬을 기록해 둔다
      setFocusId(flight.to);
      setFlight(null);
    }, flight.ms);
    return () => clearTimeout(t);
  }, [flight]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const [npcBusy, setNpcBusy] = useState(false);
  /** 직접 고른 캐릭터 생김새. null이면 접속 키로 정해진 기본 생김새 */
  const [look, setLook] = useState<number | null>(null);
  const sessionKey = useRef<string>("");
  const roomRef = useRef<string | null>(null);
  const moveBus = useRef<((m: MovePayload) => void) | null>(null);
  const fxBus = useRef<((m: FxPayload) => void) | null>(null);
  roomRef.current = room;

  // 저장된 주민증 불러오기 + 주민 목록
  useEffect(() => {
    setMounted(true);
    if (!world) return;
    sessionKey.current = getSessionKey();
    const savedLook = cleanLook(Number(localStorage.getItem(LOOK_KEY) ?? NaN));
    if (savedLook !== undefined) setLook(savedLook);
    try {
      const saved = JSON.parse(localStorage.getItem(ME_KEY) ?? "null") as Me | null;
      if (saved && ISLAND_BY_ID[saved.islandId] && saved.residentId && saved.nickname) {
        setMe(saved);
        setPhase("map");
      } else if (saved) localStorage.removeItem(ME_KEY);
    } catch {
      localStorage.removeItem(ME_KEY);
    }
    Promise.all([world.loadResidents(), world.loadCounts()])
      .then(([list, c]) => {
        for (const r of list) seenResidents.current.add(r.id);
        setResidents(list);
        // 개발 중 화면 확인용: ?demo 를 붙이면 모든 섬에 가짜 주민 수를 채운다 (운영 빌드에서는 동작하지 않음)
        if (process.env.NODE_ENV !== "production" && new URLSearchParams(location.search).has("demo")) {
          const fake: Record<string, number> = {};
          SOLO_ISLANDS.forEach((i, k) => (fake[i.id] = 1 + ((k * 7) % 13)));
          setCounts(fake);
        } else setCounts(c);
      })
      .catch(() => setError("섬 정보를 불러오지 못했어요. 새로고침해 주세요."));
  }, [world]);

  // 오류 안내는 잠깐만 보여 주기
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 4000);
    return () => clearTimeout(t);
  }, [error]);

  const addResidentLocal = useCallback((r: Resident) => {
    if (seenResidents.current.has(r.id)) return;
    seenResidents.current.add(r.id);
    setResidents((prev) => [r, ...prev].slice(0, 300));
    setCounts((prev) => ({ ...prev, [r.island_id]: (prev[r.island_id] ?? 0) + 1 }));
  }, []);

  // 실시간 연결
  useEffect(() => {
    if (!world) return;
    const off = world.connect(
      { key: sessionKey.current || getSessionKey(), nickname: "구경꾼", islandId: null, room: null },
      {
        onResident: addResidentLocal,
        onMessage: (raw) => {
          let m = raw;
          if (m.room !== roomRef.current) return;
          // 가까이 대화는 받는 사람에 내가 있을 때만 보인다. 남이 보낸 값이라 모양과 길이를 다시 맞춘다.
          if (m.to !== undefined) {
            if (!Array.isArray(m.to) || !m.to.includes(sessionKey.current)) return;
            m = { ...m, body: clip(cleanText(String(m.body ?? "")), 200), to: m.to.filter((k) => typeof k === "string") };
            if (!m.body) return;
          }
          setMessages((prev) => (prev.some((p) => p.id === m.id) ? prev : [...prev, m].slice(-200)));
        },
        onPresence: setPresence,
        onMove: (m) => moveBus.current?.(m),
        onFx: (m) => fxBus.current?.(m),
      },
    );
    return off;
  }, [world, addResidentLocal]);

  useEffect(() => {
    if (!world) return;
    world.updatePresence({
      key: sessionKey.current || getSessionKey(),
      nickname: me?.nickname ?? "구경꾼",
      islandId: me?.islandId ?? null,
      room,
      ...(look === null ? {} : { look }),
    });
  }, [world, me, room, look]);

  // 방에 들어가면 지난 대화 불러오기
  useEffect(() => {
    if (!world || !room) return;
    let alive = true;
    setMessages([]);
    world
      .loadMessages(room)
      .then((past) => {
        if (!alive) return;
        // 불러오는 사이 실시간으로 받은 말은 지우지 않고 뒤에 붙인다
        setMessages((live) => {
          const ids = new Set(past.map((m) => m.id));
          return [...past, ...live.filter((m) => m.room === room && !ids.has(m.id))];
        });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [world, room]);

  const stats = useMemo(() => {
    const s: Record<string, IslandStat> = {};
    for (const i of ISLANDS) s[i.id] = { population: 0, online: 0 };
    let total = 0;
    for (const [id, n] of Object.entries(counts)) {
      if (s[id] && id !== CHRISTMAS_ID) s[id].population = n;
      total += n;
    }
    s[CHRISTMAS_ID].population = total;
    for (const u of presence) {
      const where = u.room ?? u.islandId;
      if (where && s[where]) s[where].online++;
    }
    return s;
  }, [counts, presence]);

  const onlineTotal = presence.length;
  const population = stats[CHRISTMAS_ID].population;

  const assign = useCallback(
    async (chips: string[], text: string) => {
      if (!world) return;
      setError(null);
      setPhase("loading");
      try {
        const res = await fetch("/api/assign", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ chips, text }),
        });
        const out = (await res.json()) as { islandId: string; comment: string; flagged: boolean };
        if (!res.ok || !ISLAND_BY_ID[out.islandId]) throw new Error("assign failed");
        const nickname = randomNickname();
        const reason = text.trim() || chips.join(" · ");
        const saved = await world.addResident({
          island_id: out.islandId,
          nickname,
          reason: out.flagged ? null : clip(reason, 200) || null,
          comment: clip(out.comment, 200),
          flagged: out.flagged,
        });
        addResidentLocal(saved);
        const no = (counts[out.islandId] ?? 0) + 1;
        const mine: Me = {
          residentId: saved.id,
          islandId: out.islandId,
          nickname,
          comment: out.comment,
          reason,
          no,
          issuedAt: new Date().toISOString(),
        };
        localStorage.setItem(ME_KEY, JSON.stringify(mine));
        setMe(mine);
        // 썰매 연출을 조금 보여 주기
        await new Promise((r) => setTimeout(r, 900));
        setPhase("card");
      } catch {
        setError("썰매가 눈에 빠졌어요. 다시 시도해 주세요.");
        setPhase("intro");
      }
    },
    [world, counts, addResidentLocal],
  );

  /** 지도에서 섬을 누른 시각. 바로 이어서 한 번 더 누르면(더블클릭) 안내 카드를 건너뛰고 이동한다. */
  const lastPick = useRef(0);
  const enterRoom = (id: string) => {
    // 날아가는 중이거나 이미 그 대피소에 있으면 다시 출발하지 않는다 (가려진 버튼이 키보드로 눌리는 경우)
    if (flight || room === id) return;
    // 출발지: 지금 있던 대피소 → 없으면 산타가 사는 크리스마스섬 → 크리스마스섬으로 갈 땐 내 섬
    const from = room ?? (id === CHRISTMAS_ID ? (me?.islandId ?? null) : CHRISTMAS_ID);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setRoom(null);
    setSelectedId(null);
    setFlight({ from: from === id ? null : from, to: id, key: Date.now(), ms: reduced ? 300 : FLIGHT_MS });
  };

  /** 가까이 있는 사람들에게만 말한다. DB에 남기지 않고 실시간으로만 보낸다. */
  const sendNear = (body: string, keys: string[]) => {
    if (!world || !me || !room) return;
    const text = clip(cleanText(body.trim()), 200);
    if (!text || keys.length === 0) return;
    const m: ChatMessage = {
      id: newId(),
      room,
      resident_id: me.residentId,
      nickname: me.nickname,
      island_id: me.islandId,
      body: text,
      created_at: new Date().toISOString(),
      to: [sessionKey.current || getSessionKey(), ...keys],
    };
    world.say(m);
    setMessages((prev) => [...prev, m].slice(-200));
  };

  const send = async (body: string) => {
    if (!world || !me || !room) return;
    const text = clip(cleanText(body.trim()), 200);
    if (!text) return;
    let saved: ChatMessage;
    try {
      saved = await world.sendMessage({
        room,
        resident_id: me.residentId,
        nickname: me.nickname,
        island_id: me.islandId,
        body: text,
      });
    } catch {
      setError("메시지를 보내지 못했어요.");
      return;
    }
    setMessages((prev) => (prev.some((p) => p.id === saved.id) ? prev : [...prev, saved]));

    // 섬마다 사는 섬지기(NPC)를 부르면 AI가 그 섬 말투로 대답한다 (실패해도 내 말은 이미 보내졌으니 조용히 넘어감)
    const npc = calledNpc(room, text);
    if (!npc || npcBusyRef.current) return;
    npcBusyRef.current = true;
    setNpcBusy(true);
    try {
      const lines = [...messages.slice(-10), saved].map((m) => ({ nickname: m.nickname, body: m.body }));
      const res = await fetch("/api/npc", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ room, lines }),
      });
      if (!res.ok) return;
      const out = (await res.json()) as { reply?: string };
      if (!out.reply) return;
      const reply: ChatMessage = {
        id: newId(),
        room,
        resident_id: null,
        nickname: npc.name,
        island_id: null,
        body: clip(out.reply, 200),
        created_at: new Date().toISOString(),
      };
      world.say(reply);
      if (roomRef.current === reply.room) setMessages((prev) => [...prev, reply]);
    } catch {
    } finally {
      npcBusyRef.current = false;
      setNpcBusy(false);
    }
  };

  const restart = () => {
    localStorage.removeItem(ME_KEY);
    setMe(null);
    setRoom(null);
    setSelectedId(null);
    setPhase("intro");
  };

  // 바깥 눈은 광장이 다 나타난 뒤에 내린다 (페이드 중에는 비쳐 보이므로)
  const [snowHidden, setSnowHidden] = useState(false);
  useEffect(() => {
    if (!room) return setSnowHidden(false);
    const t = setTimeout(() => setSnowHidden(true), SCENE_FADE_MS);
    return () => clearTimeout(t);
  }, [room]);

  if (!mounted) return <main className="h-dvh w-full bg-polar" />;

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-polar text-white">
      {/* 광장은 배경이 불투명해서 다 나타난 뒤엔 바깥 눈이 안 보인다 */}
      {!snowHidden && <Snow />}
      <div className="absolute inset-0">
        <GlobeView
          stats={stats}
          myIslandId={me?.islandId ?? null}
          focusId={focusId}
          autoRotate={!selectedId && !room && !flight && phase === "map"}
          flight={flight}
          inRoom={!!room}
          onZoomInto={(id) => {
            if (phase !== "map" || room || flight) return;
            // 들어갈 수 있는 섬(크리스마스섬·내 섬)은 바로 열고, 아니면 안내 카드를 보여 준다
            if (me && (id === CHRISTMAS_ID || id === me.islandId)) {
              setSelectedId(null);
              setFocusId(id);
              setRoom(id);
            } else {
              setSelectedId(id);
              setFocusId(id);
            }
          }}
          onSelect={(id) => {
            if (phase !== "map" || flight) return;
            lastPick.current = Date.now();
            setSelectedId(id);
            setFocusId(id);
          }}
        />
      </div>

      {/* 상단 정보 */}
      <header className="pointer-events-none absolute left-0 right-0 top-0 z-10 flex items-start justify-between gap-3 p-4 sm:p-6">
        <div className="pointer-events-auto shrink-0">
          <h1 className="title whitespace-nowrap text-lg sm:text-3xl">
            🎄 크리스마스 <span className="text-sky-200">솔로 제도</span>
          </h1>
          <p className="mt-1 whitespace-nowrap text-sm text-sky-100/90 sm:text-base">
            누적 주민 {population}명 · 지금 {onlineTotal}명 접속 중
          </p>
          {me && (
            <div className="lv-badge mt-2">
              <span className="lv">LV.1</span> {me.nickname}
              <span className="who">{ISLAND_BY_ID[me.islandId].name} 주민</span>
            </div>
          )}
          {phase === "map" && !room && (
            <TopBoard
              stats={stats}
              onPick={(id) => {
                setSelectedId(id);
                setFocusId(id);
              }}
            />
          )}
        </div>
        {phase === "map" && (
          <div className="pointer-events-auto flex flex-wrap justify-end gap-2">
            <button className="hud-btn" onClick={() => enterRoom(CHRISTMAS_ID)}>
              🎄 크리스마스섬
            </button>
            {me && (
              <button className="hud-btn" onClick={() => enterRoom(me.islandId)}>
                {ISLAND_BY_ID[me.islandId].emoji} 내 섬
              </button>
            )}
            {me ? (
              <button className="hud-btn" onClick={() => setPhase("card")}>
                🪪 주민증
              </button>
            ) : (
              <button className="hud-btn hud-primary" onClick={() => setPhase("intro")}>
                입국 신청
              </button>
            )}
          </div>
        )}
      </header>

      {error && (
        <div className="absolute left-1/2 top-20 z-40 -translate-x-1/2 bg-rose-500/90 px-4 py-2 text-sm shadow-lg">
          {error}
        </div>
      )}

      {phase === "intro" && (
        <Intro
          onSubmit={assign}
          onBrowse={() => setPhase("map")}
          population={population}
        />
      )}
      {phase === "loading" && <Loading />}
      {phase === "card" && me && (
        <IdCard
          me={me}
          onGo={() => {
            setPhase("map");
            setFocusId(me.islandId);
            setSelectedId(me.islandId);
          }}
          onRestart={restart}
        />
      )}

      {phase === "map" && selectedId && !room && (
        <IslandPanel
          id={selectedId}
          stat={stats[selectedId]}
          residents={residents}
          me={me}
          pickedAt={lastPick}
          onClose={() => setSelectedId(null)}
          onEnter={() => enterRoom(selectedId)}
          onBoard={() => setBoardId(selectedId)}
          onApply={() => {
            setSelectedId(null);
            setPhase("intro");
          }}
        />
      )}

      {phase === "map" && boardId && !room && (
        <Guestbook
          key={boardId}
          islandId={boardId}
          me={me ? { nickname: me.nickname, islandId: me.islandId, residentId: me.residentId } : null}
          onClose={() => setBoardId(null)}
        />
      )}

      {phase === "map" && room && world && (
        <IslandScene
          room={room}
          sessionKey={sessionKey.current || getSessionKey()}
          me={me ? { nickname: me.nickname, islandId: me.islandId, residentId: me.residentId } : null}
          presence={presence}
          messages={messages}
          moveBus={moveBus}
          fxBus={fxBus}
          sendFx={world.sendFx}
          population={stats[room]?.population ?? 0}
          look={look}
          onLook={(seed) => {
            setLook(seed);
            localStorage.setItem(LOOK_KEY, String(seed));
          }}
          npcBusy={npcBusy}
          onSend={send}
          onSendNear={sendNear}
          sendMove={world.sendMove}
          onSwitch={(id) => enterRoom(id)}
          onExit={() => setRoom(null)}
        />
      )}

      {phase === "map" && !room && !flight && !selectedId && <Ticker residents={residents} />}

      {flight && <Flight key={flight.key} islandId={flight.to} />}

      {world?.mode === "local" && (
        <div className="absolute bottom-2 left-2 z-10 bg-black/40 px-2 py-1 text-[10px] text-white/60">
          로컬 모드 (같은 브라우저 탭끼리만 연결)
        </div>
      )}
    </main>
  );
}

/* ---------------- 입국 신청 ---------------- */

function Intro({
  onSubmit,
  onBrowse,
  population,
}: {
  onSubmit: (chips: string[], text: string) => void;
  onBrowse: () => void;
  population: number;
}) {
  const [chips, setChips] = useState<string[]>([]);
  const [text, setText] = useState("");
  const toggle = (c: string) => setChips((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]));
  const ready = chips.length > 0 || text.trim().length > 0;

  return (
    <div className="overlay intro">
      <div className="intro-art" aria-hidden />
      <div className="intro-col">
        <span className="alert-badge">🚨 전국에 커플주의보 발령</span>
        <h1 className="intro-title">크리스마스 솔로 제도</h1>
        <NoelBox
          className="mt-4"
          text="안녕, 나는 북극의 섬지기 노엘이야. 올해도 혼자인 이유를 들려주면, 같은 이유를 가진 솔로들의 섬으로 안내할게!"
        />
        <p className="mt-3 text-sm text-white/75">
          지금까지 <b className="text-amber-300">{population}명</b>이 북극의 섬으로 대피했어요. 섬에 가면 같은 섬
          사람들과 이야기할 수 있어요.
        </p>

        <p className="mt-5 text-xs font-semibold tracking-[0.2em] text-amber-300">입국 신청서 · 왜 혼자야?</p>
        <div className="intro-chips mt-2 flex flex-wrap gap-2">
          {SOLO_ISLANDS.map((i) => (
            <button
              key={i.id}
              type="button"
              onClick={() => toggle(i.chip!)}
              className={`chip ${chips.includes(i.chip!) ? "chip-on" : ""}`}
            >
              {i.chip}
            </button>
          ))}
        </div>

        <label className="mt-4 block text-sm font-semibold text-white/80">직접 쓰기 (선택)</label>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value.slice(0, 200))}
          placeholder="예) 회사-집-회사-집… 마지막 설렘이 언제였는지 기억이 안 나요"
          rows={2}
          className="mt-2 w-full resize-none border-2 border-white/25 bg-[#0b1230]/70 p-3 text-base outline-none placeholder:text-white/40 focus:border-amber-300"
        />
        <div className="mt-1 text-right text-xs text-white/40">{text.length}/200</div>

        <button disabled={!ready} onClick={() => onSubmit(chips, text)} className="primary-btn mt-3 w-full">
          💌 노엘에게 사연 남기기
        </button>
        <button onClick={onBrowse} className="mt-3 w-full text-sm text-white/60 underline-offset-4 hover:underline">
          먼저 지도만 구경할래요
        </button>
      </div>
    </div>
  );
}

/* ---------------- 지도: 붐비는 섬 순위와 실시간 소식 ---------------- */

function TopBoard({ stats, onPick }: { stats: Record<string, IslandStat>; onPick: (id: string) => void }) {
  const top = SOLO_ISLANDS.map((i) => ({ island: i, pop: stats[i.id]?.population ?? 0 }))
    .filter((x) => x.pop > 0)
    .sort((a, b) => b.pop - a.pop)
    .slice(0, 3);
  if (top.length === 0) return null;
  return (
    <div className="top-board">
      <div className="top-board-title">🔥 붐비는 섬 TOP {top.length}</div>
      {top.map((x, k) => (
        <button key={x.island.id} className="top-row" onClick={() => onPick(x.island.id)}>
          <span className="rank">{k + 1}</span>
          <span className="name">
            {x.island.emoji} {x.island.name}
          </span>
          <b>누적 {x.pop}명</b>
        </button>
      ))}
    </div>
  );
}

function ago(iso: string, now: number) {
  const sec = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 1000));
  if (sec < 60) return "방금";
  if (sec < 3600) return `${Math.floor(sec / 60)}분 전`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}시간 전`;
  return `${Math.floor(sec / 86400)}일 전`;
}

/** 최근에 도착한 주민 소식을 한 줄씩 돌려 보여 준다. 새 주민이 오면 바로 그 소식으로 넘어간다. */
function Ticker({ residents }: { residents: Resident[] }) {
  const recent = useMemo(() => residents.filter((r) => ISLAND_BY_ID[r.island_id]).slice(0, 8), [residents]);
  const [tick, setTick] = useState(0);
  const newestId = recent[0]?.id;
  useEffect(() => {
    setTick(0);
    const t = setInterval(() => setTick((n) => n + 1), 3600);
    return () => clearInterval(t);
  }, [newestId]);
  if (recent.length === 0) return null;
  const r = recent[tick % recent.length];
  const island = ISLAND_BY_ID[r.island_id];
  const reason = r.reason && !r.flagged ? clip(r.reason, 26) : null;
  return (
    <div className="ticker">
      <div key={`${r.id}-${tick}`} className="ticker-line">
        <span className="when">{ago(r.created_at, Date.now())}</span>
        <span>
          🛷 <b>{r.nickname}</b>님이{" "}
          <b className="isl" style={{ background: islandColor(island) }}>
            {island.emoji} {island.name}
          </b>
          에 도착
        </span>
        {reason && <span className="why">“{reason}”</span>}
      </div>
    </div>
  );
}

/** 받침에 따라 '으로/로'를 고른다 (ㄹ 받침은 '로') */
function toward(name: string) {
  const code = name.charCodeAt(name.length - 1) - 0xac00;
  if (code < 0 || code > 11171) return `${name}(으)로`;
  const jong = code % 28;
  return `${name}${jong === 0 || jong === 8 ? "로" : "으로"}`;
}

function Flight({ islandId }: { islandId: string }) {
  const island = ISLAND_BY_ID[islandId];
  return (
    <div className="flight" role="status">
      <p className="flight-text">
        🎅 산타 썰매 타고{" "}
        <b>
          {island.emoji} {toward(island.name)}
        </b>{" "}
        가는 중…
      </p>
    </div>
  );
}

function Loading() {
  return (
    <div className="overlay">
      <div className="text-center">
        <img className="sleigh mx-auto w-56" src={sleighSprite("#e8b94a").src} alt="" style={{ imageRendering: "pixelated" }} />
        <p className="mt-4 text-lg font-bold">노엘이 사연을 읽는 중…</p>
        <p className="mt-1 text-sm text-white/60">딱 맞는 섬을 찾고 있어요</p>
      </div>
    </div>
  );
}

/* ---------------- 주민증 ---------------- */

function IdCard({ me, onGo, onRestart }: { me: Me; onGo: () => void; onRestart: () => void }) {
  const island = ISLAND_BY_ID[me.islandId];
  const color = islandColor(island);
  const [copied, setCopied] = useState(false);
  // 다시 받으면 지금 닉네임이 사라지므로 한 번 더 눌러야 한다
  const [confirming, setConfirming] = useState(false);
  const date = new Date(me.issuedAt);
  const share = async () => {
    const text = `나는 크리스마스 솔로 제도의 ${island.name} ${island.emoji} 주민이 됐다. "${me.comment}" 너는 어느 섬이야?`;
    const url = window.location.origin;
    try {
      if (navigator.share) await navigator.share({ title: "크리스마스 솔로 제도", text, url });
      else {
        await navigator.clipboard.writeText(`${text} ${url}`);
        setCopied(true);
      }
    } catch {}
  };
  return (
    <div className="overlay">
      <div className="w-full max-w-md">
        <div className="idcard" style={{ ["--c" as string]: color }}>
          <div className="flex items-center justify-between text-[11px] font-bold tracking-[0.2em] text-slate-500">
            <span>CHRISTMAS SOLO ISLANDS</span>
            <span>주민증</span>
          </div>
          <div className="mt-4 flex items-center gap-4">
            <div className="flex h-20 w-20 items-center justify-center text-5xl" style={{ background: color }}>
              {island.emoji}
            </div>
            <div>
              <div className="text-xs font-semibold text-slate-500">{GROUPS[island.group].name}</div>
              <div className="text-3xl font-black text-slate-900">{island.name}</div>
              <div className="mt-1 text-sm font-semibold text-slate-600">{me.nickname}</div>
            </div>
          </div>
          <p className="mt-5 border-2 border-slate-300 bg-slate-100 p-3 text-[14px] leading-relaxed text-slate-700">
            {me.reason ? `사연: ${me.reason}` : "사연: (비밀)"}
          </p>
          <div className="mt-4 flex justify-between text-[11px] text-slate-500">
            <span>
              주민번호 No.{String(me.no).padStart(4, "0")}
            </span>
            <span>
              {date.getFullYear()}.{date.getMonth() + 1}.{date.getDate()} 북극 출입국관리소 발급
            </span>
          </div>
        </div>
        <NoelBox className="mt-4" text={me.comment} />
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button onClick={share} className="secondary-btn">
            {copied ? "링크 복사됨!" : "📮 공유하기"}
          </button>
          <button onClick={onGo} className="primary-btn">
            내 섬 보러 가기
          </button>
        </div>
        <button
          onClick={() => (confirming ? onRestart() : setConfirming(true))}
          onBlur={() => setConfirming(false)}
          className="secondary-btn mt-3 w-full text-sm"
        >
          {confirming ? "지금 닉네임은 사라져요. 한 번 더 누르면 다시 받아요" : "🔄 다른 섬으로 다시 배정받기 (입국 심사 다시)"}
        </button>
      </div>
    </div>
  );
}

/* ---------------- 섬 정보 ---------------- */

function IslandPanel({
  id,
  stat,
  residents,
  me,
  pickedAt,
  onClose,
  onEnter,
  onBoard,
  onApply,
}: {
  pickedAt: { current: number };
  id: string;
  stat: IslandStat;
  residents: Resident[];
  me: Me | null;
  onClose: () => void;
  onEnter: () => void;
  onBoard: () => void;
  onApply: () => void;
}) {
  const island = ISLAND_BY_ID[id];
  const isHub = id === CHRISTMAS_ID;
  const canEnter = !!me && (isHub || me.islandId === id);
  const stories = residents.filter((r) => (isHub || r.island_id === id) && r.reason && !r.flagged).slice(0, 4);
  const color = islandColor(island);
  return (
    <div
      className="overlay overlay-light"
      onPointerDownCapture={(e) => {
        // 섬을 더블클릭하면 두 번째 클릭은 방금 뜬 이 카드에 떨어진다. 들어갈 수 있는 섬이면 바로 이동한다.
        if (Date.now() - pickedAt.current > 450) return;
        pickedAt.current = 0;
        e.stopPropagation();
        if (canEnter) onEnter();
      }}
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="card island-card w-full max-w-md" style={{ ["--c" as string]: color }}>
        <button onClick={onClose} className="island-close" aria-label="닫기">
          ×
        </button>
        <div className="island-hero">
          <img
            className="island-hero-art"
            src={(landmarkSprite(island.id) ?? TEAM.bigTree()).src}
            alt={`${island.name}의 상징물`}
          />
        </div>
        <div className="mt-3 text-center">
          <div className="text-xs font-bold" style={{ color }}>
            {GROUPS[island.group].name}
          </div>
          <h3 className="title text-3xl">{island.name}</h3>
          <p className="mt-2 text-sm text-white/80">{island.desc}</p>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 text-center">
          <div className="stat">
            <div className="text-2xl font-bold">{stat.population}</div>
            <div className="text-xs text-white/60">{isHub ? "전체 누적 주민" : "누적 주민"}</div>
          </div>
          <div className="stat">
            <div className="text-2xl font-bold text-emerald-300">{stat.online}</div>
            <div className="text-xs text-white/60">지금 여기 있는 사람</div>
          </div>
        </div>
        {stories.length > 0 && (
          <div className="mt-4">
            <div className="text-xs font-bold text-amber-300">{isHub ? "최근 도착한 사연" : "이 섬 사람들의 사연"}</div>
            <ul className="mt-2 space-y-1.5">
              {stories.map((r) => (
                <li key={r.id} className="story">
                  {isHub && <span className="mr-1">{ISLAND_BY_ID[r.island_id]?.emoji}</span>}
                  {r.reason}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="mt-5">
          {canEnter ? (
            <>
              <button onClick={onEnter} className="primary-btn w-full">
                🔥 대피소 입장하기
              </button>
              <p className="mt-2 text-center text-[11px] text-white/50">섬을 더블클릭하면 이 안내 없이 바로 이동해요</p>
            </>
          ) : me ? (
            <p className="story text-center">
              이 섬은 주민만 들어갈 수 있어요. 크리스마스섬에서는 누구나 만날 수 있어요!
            </p>
          ) : (
            <button onClick={onApply} className="primary-btn w-full">
              📮 사연 남기고 섬 배정받기
            </button>
          )}
          <button onClick={onBoard} className="secondary-btn mt-2 w-full">
            🎄 {isHub ? "광장 트리에 방명록 남기기" : "이 섬 트리에 방명록 남기기"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- 눈 ---------------- */

function Snow() {
  const flakes = useMemo(
    () =>
      Array.from({ length: 50 }, (_, i) => {
        const r = (n: number) => {
          const x = Math.sin(i * 12.9898 + n * 78.233) * 43758.5453;
          return x - Math.floor(x);
        };
        return {
          left: `${r(1) * 100}%`,
          size: 2 + r(2) * 4,
          dur: 8 + r(3) * 12,
          delay: -r(4) * 20,
          opacity: 0.3 + r(5) * 0.6,
        };
      }),
    [],
  );
  return (
    <div className="pointer-events-none absolute inset-0 z-[5] overflow-hidden">
      {flakes.map((f, i) => (
        <span
          key={i}
          className="flake"
          style={{
            left: f.left,
            width: f.size,
            height: f.size,
            animationDuration: `${f.dur}s`,
            animationDelay: `${f.delay}s`,
            opacity: f.opacity,
          }}
        />
      ))}
    </div>
  );
}
