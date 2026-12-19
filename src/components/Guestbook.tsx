"use client";
/* eslint-disable @next/next/no-img-element -- 픽셀 그림은 캔버스로 만든 data URL이라 next/image를 쓰지 않는다 */

import { useEffect, useRef, useState } from "react";
import { GUESTBOOK_MAX, ORNAMENTS, TREES, type GuestbookEntry } from "@/lib/guestbook";
import { CHRISTMAS_ID, ISLAND_BY_ID, islandColor } from "@/lib/islands";
import { NPC_BY_ROOM } from "@/lib/npcs";
import { cleanText, clip, getWorld } from "@/lib/world";
import { TEAM } from "./pixelArt";

type Me = { nickname: string; islandId: string; residentId: string };

function ago(iso: string) {
  const sec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (sec < 60) return "방금";
  if (sec < 3600) return `${Math.floor(sec / 60)}분 전`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}시간 전`;
  return `${Math.floor(sec / 86400)}일 전`;
}

/**
 * 트리 그림(teamArt.bigTree, 테두리 포함 48×64칸) 위에 오너먼트를 거는 자리.
 * 위에서부터 줄마다 트리 폭에 맞춰 몇 개씩 둔다. 가장 최근 방명록이 맨 위 자리부터 걸린다.
 */
const TREE_W = 48;
const TREE_H = 64;
export const TREE_SLOTS: { x: number; y: number }[] = [
  [17, 1],
  [23, 1],
  [29, 2],
  [35, 2],
  [41, 3],
  [47, 3],
  [53, 4],
  [58, 4],
].flatMap(([y, n]) => {
  const half = ((y - 6) / 54) * 21;
  return Array.from({ length: n }, (_, i) => {
    const u = n === 1 ? 0 : -0.72 + (1.44 * i) / (n - 1);
    // 같은 줄이 너무 반듯하지 않게 살짝 엇갈린다
    const wob = (i % 2 === 0 ? -1 : 1) * 0.8;
    return { x: ((24 + u * half) / TREE_W) * 100, y: ((y + 1 + wob) / TREE_H) * 100 };
  });
});

/**
 * 섬의 방명록 트리: 어느 섬 주민이든 오너먼트에 한 줄을 적어 걸고, 걸린 방명록을 본다.
 * 오너먼트 테두리 색은 쓴 사람이 사는 섬의 색이다.
 */
export default function Guestbook({
  islandId,
  me,
  onClose,
}: {
  islandId: string;
  me: Me | null;
  onClose: () => void;
}) {
  const world = getWorld();
  const island = ISLAND_BY_ID[islandId];
  const tree = TREES[islandId];
  const npc = NPC_BY_ROOM[islandId];
  const isHub = islandId === CHRISTMAS_ID;
  const [entries, setEntries] = useState<GuestbookEntry[] | null>(null);
  const [text, setText] = useState("");
  const [ornament, setOrnament] = useState(0);
  /** 트리에서 눌러 본 방명록. 없으면 가장 최근 것 */
  const [openId, setOpenId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    let alive = true;
    world
      .loadGuestbook(islandId)
      .then((list) => alive && setEntries((live) => merge(list, live ?? [])))
      .catch(() => alive && (setEntries([]), setError("트리를 불러오지 못했어요.")));
    const off = world.onGuestbook((e) => {
      if (e.island_id === islandId) setEntries((prev) => merge([e], prev ?? []));
    });
    return () => {
      alive = false;
      off();
    };
  }, [world, islandId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const submit = async () => {
    const body = clip(cleanText(text.trim()), GUESTBOOK_MAX);
    if (!me || !body || sending) return;
    setSending(true);
    setError(null);
    try {
      const saved = await world.signGuestbook({
        island_id: islandId,
        resident_id: me.residentId,
        nickname: me.nickname,
        from_island: me.islandId,
        body,
        ornament,
      });
      setEntries((prev) => merge([saved], prev ?? []));
      setOpenId(saved.id);
      setText("");
    } catch {
      setError("오너먼트를 걸지 못했어요. 잠시 뒤 다시 해 주세요.");
    } finally {
      setSending(false);
    }
  };

  if (!island || !tree) return null;
  const color = islandColor(island);
  const count = Array.from(text).length;
  const hung = (entries ?? []).slice(0, TREE_SLOTS.length);
  const shown = (entries ?? []).find((e) => e.id === openId) ?? hung[0] ?? null;

  return (
    <div
      data-ui
      className="overlay overlay-light guestbook-overlay"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
      // 섬 화면은 스크롤로 축소하면 지도로 나가므로, 트리와 방명록 목록을 굴리는 스크롤은 여기서 멈춘다
      onWheel={(e) => e.stopPropagation()}
    >
      <div className="guestbook" role="dialog" aria-label={tree.title} style={{ ["--c" as string]: color }}>
        <button onClick={onClose} className="island-close" aria-label="닫기">
          ×
        </button>
        <div className="gb-head">
          <span className="text-3xl" aria-hidden>
            {island.emoji}
          </span>
          <div className="min-w-0">
            <div className="gb-island">{island.name} 방명록</div>
            <h3 className="title text-xl sm:text-2xl">🎄 {tree.title}</h3>
          </div>
        </div>

        <div className="gb-keeper">
          {npc && (
            <img
              alt=""
              src={(isHub ? TEAM.keeper(0) : TEAM.npc(islandId, 0)).src}
              className="gb-keeper-face"
              draggable={false}
            />
          )}
          <p>
            {npc && <b>{npc.name}</b>} {tree.prompt}
          </p>
        </div>

        <div className="gb-scroll">
          <div className="gb-stage">
            <div className="gb-tree">
              <img alt={`${island.name}의 크리스마스 트리`} src={TEAM.bigTree().src} draggable={false} />
              {hung.map((e, i) => {
                const from = ISLAND_BY_ID[e.from_island];
                return (
                  <button
                    key={e.id}
                    type="button"
                    className={`gb-orn ${shown?.id === e.id ? "on" : ""}`}
                    style={{
                      left: `${TREE_SLOTS[i].x}%`,
                      top: `${TREE_SLOTS[i].y}%`,
                      ["--n" as string]: from ? islandColor(from) : "#fde68a",
                      animationDelay: `${(i % 5) * -0.6}s`,
                    }}
                    aria-label={`${e.nickname}님의 방명록 보기`}
                    aria-pressed={shown?.id === e.id}
                    onClick={() => setOpenId(e.id)}
                  >
                    {ORNAMENTS[e.ornament] ?? ORNAMENTS[0]}
                  </button>
                );
              })}
            </div>
            <div className="gb-side">
              {entries === null ? (
                <p className="gb-empty">트리를 불러오는 중…</p>
              ) : shown ? (
                <Note key={shown.id} entry={shown} islandId={islandId} mine={me?.residentId === shown.resident_id} />
              ) : (
                <p className="gb-empty">아직 걸린 오너먼트가 없어요. 첫 방명록을 걸어 주세요!</p>
              )}
              {entries && entries.length > 0 && (
                <p className="gb-hint">
                  트리의 오너먼트를 누르면 방명록을 읽을 수 있어요 · {entries.length}개 걸림
                </p>
              )}
            </div>
          </div>

          {me ? (
            <form
              className="gb-form"
              onSubmit={(e) => {
                e.preventDefault();
                void submit();
              }}
            >
              <textarea
                ref={inputRef}
                value={text}
                onChange={(e) => setText(Array.from(e.target.value).slice(0, GUESTBOOK_MAX).join(""))}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void submit();
                  }
                }}
                placeholder={tree.placeholder}
                rows={2}
                aria-label="방명록 내용"
              />
              <div className="gb-form-row">
                <div className="gb-picks" role="radiogroup" aria-label="오너먼트 고르기">
                  {ORNAMENTS.map((o, i) => (
                    <button
                      key={o}
                      type="button"
                      role="radio"
                      aria-checked={ornament === i}
                      className={ornament === i ? "on" : ""}
                      onClick={() => setOrnament(i)}
                    >
                      {o}
                    </button>
                  ))}
                </div>
                <span className="gb-count">
                  {count}/{GUESTBOOK_MAX}
                </span>
                <button className="primary-btn !px-4 !py-2" disabled={!text.trim() || sending}>
                  {sending ? "거는 중…" : "🎄 트리에 걸기"}
                </button>
              </div>
              <div className="gb-sign">
                <span className="tag-dot" style={{ background: islandColor(ISLAND_BY_ID[me.islandId]) }} aria-hidden />
                보내는 사람: {ISLAND_BY_ID[me.islandId].emoji} {ISLAND_BY_ID[me.islandId].name} · {me.nickname}
              </div>
            </form>
          ) : (
            <p className="story mt-3 text-center">입국 신청을 하고 주민이 되면 트리에 방명록을 걸 수 있어요.</p>
          )}
          {error && <p className="mt-2 text-center text-sm text-rose-300">{error}</p>}

          {entries && entries.length > 0 && (
            <ul className="gb-list" aria-label="걸린 방명록 전체">
              {entries.map((e) => {
                const from = ISLAND_BY_ID[e.from_island];
                return (
                  <li key={e.id}>
                    <button type="button" className={shown?.id === e.id ? "on" : ""} onClick={() => setOpenId(e.id)}>
                      <span aria-hidden>{ORNAMENTS[e.ornament] ?? ORNAMENTS[0]}</span>
                      <span className="truncate">
                        <b style={{ color: from ? islandColor(from) : undefined }}>{e.nickname}</b> {e.body}
                      </span>
                      <span className="when">{ago(e.created_at)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

/** 트리에서 고른 방명록 한 장 */
function Note({ entry, islandId, mine }: { entry: GuestbookEntry; islandId: string; mine: boolean }) {
  const from = ISLAND_BY_ID[entry.from_island];
  return (
    <div
      className={`gb-note ${mine ? "mine" : ""}`}
      style={{ ["--n" as string]: from ? islandColor(from) : "#fde68a" }}
    >
      <span className="gb-pin" aria-hidden>
        {ORNAMENTS[entry.ornament] ?? ORNAMENTS[0]}
      </span>
      <p className="gb-body">{entry.body}</p>
      <div className="gb-meta">
        <span className="truncate">
          {from?.emoji} <b>{entry.nickname}</b>
          {from && from.id !== islandId && <> · {from.name}에서</>}
        </span>
        <span className="shrink-0">{ago(entry.created_at)}</span>
      </div>
    </div>
  );
}

/** 새로 받은 방명록을 앞에 두고, 같은 것은 한 번만 둔다 */
function merge(add: GuestbookEntry[], prev: GuestbookEntry[]) {
  const seen = new Set<string>();
  return [...add, ...prev]
    .filter((e) => (seen.has(e.id) ? false : (seen.add(e.id), true)))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 80);
}
