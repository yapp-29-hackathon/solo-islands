"use client";

import { createClient, type RealtimeChannel } from "@supabase/supabase-js";
import type { GuestbookEntry } from "./guestbook";
import { LOOK_LIMIT, SEED_LOOKS } from "@/lib/look";

export type Resident = {
  id: string;
  island_id: string;
  nickname: string;
  reason: string | null;
  comment: string | null;
  flagged: boolean;
  created_at: string;
};

export type ChatMessage = {
  id: string;
  room: string;
  resident_id: string | null;
  nickname: string;
  island_id: string | null;
  body: string;
  created_at: string;
  /** 가까이 있는 사람끼리만 나눈 말이면 받을 사람들의 접속 키. DB에 남기지 않는다. */
  to?: string[];
};

export type PresenceUser = {
  key: string;
  nickname: string;
  islandId: string | null;
  room: string | null;
  /** 직접 고른 캐릭터 생김새 번호. 없으면 접속 키로 정해진 생김새 */
  look?: number;
};

/** 다른 사람이 보낸 생김새 번호는 그대로 믿지 않고 정수 범위로 맞춘다 */
export function cleanLook(v: unknown): number | undefined {
  if (typeof v !== "number" || !Number.isFinite(v)) return undefined;
  const n = Math.abs(Math.floor(v));
  // 직접 꾸민 생김새(100000 이상)는 그대로, 그 밖의 값은 예전처럼 번호 생김새로 접는다
  return n < LOOK_LIMIT ? n : n % SEED_LOOKS;
}

export type MovePayload = {
  key: string;
  room: string;
  x: number;
  y: number;
  dir: 1 | -1;
  moving: boolean;
  nickname: string;
  islandId: string | null;
  /** 막 점프했을 때만 true */
  jump?: boolean;
  /** 오두막 안에 있으면 true */
  in?: boolean;
  /** E로 굴리는 눈덩이의 크기(0~1). 굴리는 중일 때만 있다. */
  roll?: number;
  /** 모닥불·벤치에 앉아 있으면 몸을 아래로 내려 그리는 칸 수(0~8). 앉아 있을 때만 있다. */
  sit?: number;
};

/** 광장의 짧은 몸짓: 감정 표현(머리 위 이모지), 눈덩이 던지기, 눈사람 세우기, 굴리던 눈덩이가 부딪혀 터지기. DB에 남기지 않는다. */
export type FxPayload =
  | { kind: "emote"; key: string; room: string; emote: number }
  | { kind: "snow"; key: string; room: string; x: number; y: number; tx: number; ty: number; hit: string | null; ms?: number }
  | { kind: "snowman"; key: string; room: string; x: number; y: number; size: number; nickname: string; id?: string }
  | { kind: "burst"; key: string; room: string; x: number; y: number; size: number; hit: string | null };

/** 남이 보낸 몸짓은 모양과 범위를 다시 맞춘다. 이상하면 버린다. */
export function cleanFx(v: unknown): FxPayload | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const str = (s: unknown) => (typeof s === "string" && s.length <= 80 ? s : null);
  const num = (n: unknown) => (typeof n === "number" && Number.isFinite(n) ? Math.min(1.5, Math.max(-0.5, n)) : null);
  const key = str(o.key);
  const room = str(o.room);
  if (!key || !room) return null;
  if (o.kind === "emote") {
    const e = typeof o.emote === "number" ? Math.floor(o.emote) : -1;
    return e >= 0 && e < 4 ? { kind: "emote", key, room, emote: e } : null;
  }
  if (o.kind === "snow") {
    const [x, y, tx, ty] = [num(o.x), num(o.y), num(o.tx), num(o.ty)];
    if (x === null || y === null || tx === null || ty === null) return null;
    // 날아가는 시간(멀리 던질수록 길다). 없으면 기본값을 쓴다.
    const ms = typeof o.ms === "number" && Number.isFinite(o.ms) ? Math.min(1000, Math.max(200, o.ms)) : undefined;
    return { kind: "snow", key, room, x, y, tx, ty, hit: str(o.hit), ...(ms !== undefined && { ms }) };
  }
  if (o.kind === "snowman") {
    const [x, y] = [num(o.x), num(o.y)];
    const size = typeof o.size === "number" && Number.isFinite(o.size) ? Math.min(1, Math.max(0, o.size)) : null;
    const nickname = str(o.nickname)?.slice(0, 24);
    if (x === null || y === null || size === null || !nickname) return null;
    // 눈사람을 부술 때 모두가 같은 눈사람을 찾을 수 있게 세운 사람이 붙인 이름
    const id = str(o.id)?.slice(0, 40);
    return { kind: "snowman", key, room, x, y, size, nickname, ...(id && { id }) };
  }
  if (o.kind === "burst") {
    const [x, y] = [num(o.x), num(o.y)];
    const size = typeof o.size === "number" && Number.isFinite(o.size) ? Math.min(1, Math.max(0, o.size)) : null;
    if (x === null || y === null || size === null) return null;
    return { kind: "burst", key, room, x, y, size, hit: str(o.hit) };
  }
  return null;
}

export type WorldHandlers = {
  onResident: (r: Resident) => void;
  onMessage: (m: ChatMessage) => void;
  onPresence: (users: PresenceUser[]) => void;
  onMove: (m: MovePayload) => void;
  onFx: (m: FxPayload) => void;
};

export interface World {
  mode: "supabase" | "local";
  /** 최근 주민(사연 표시용) */
  loadResidents(): Promise<Resident[]>;
  /** 섬별 주민 수 */
  loadCounts(): Promise<Record<string, number>>;
  /** DB에 남기지 않고 지금 접속한 사람에게만 보내는 말 (노엘) */
  say(m: ChatMessage): void;
  addResident(r: Omit<Resident, "id" | "created_at">): Promise<Resident>;
  loadMessages(room: string): Promise<ChatMessage[]>;
  sendMessage(m: Omit<ChatMessage, "id" | "created_at">): Promise<ChatMessage>;
  connect(me: PresenceUser, handlers: WorldHandlers): () => void;
  updatePresence(me: PresenceUser): void;
  sendMove(m: MovePayload): void;
  sendFx(m: FxPayload): void;
  /** 섬 게시판에 붙은 방명록 쪽지 (최근 것부터) */
  loadGuestbook(islandId: string): Promise<GuestbookEntry[]>;
  signGuestbook(e: Omit<GuestbookEntry, "id" | "created_at">): Promise<GuestbookEntry>;
  /** 누군가 새 쪽지를 붙이면 알려 준다. 돌려준 함수를 부르면 그만 듣는다. */
  onGuestbook(cb: (e: GuestbookEntry) => void): () => void;
}

/** 남이 보낸 쪽지는 모양을 다시 확인한다 */
function cleanEntry(v: unknown): GuestbookEntry | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const str = (s: unknown, n: number) => (typeof s === "string" && s.length > 0 && s.length <= n ? s : null);
  const id = o.id === undefined || o.id === null ? null : String(o.id);
  const island_id = str(o.island_id, 40);
  const resident_id = str(o.resident_id, 80);
  const nickname = str(o.nickname, 40);
  const from_island = str(o.from_island, 40);
  const body = str(o.body, 400);
  const created_at = str(o.created_at, 60);
  const ornament = typeof o.ornament === "number" && Number.isInteger(o.ornament) ? o.ornament : 0;
  if (!id || !island_id || !resident_id || !nickname || !from_island || !body || !created_at) return null;
  return { id, island_id, resident_id, nickname, from_island, body: cleanText(clip(body, 100)), ornament, created_at };
}

function listeners<T>() {
  const set = new Set<(v: T) => void>();
  return {
    add(cb: (v: T) => void) {
      set.add(cb);
      return () => void set.delete(cb);
    },
    emit(v: T) {
      for (const cb of set) cb(v);
    },
  };
}

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

function uid() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);
}

/* ---------------- Supabase ---------------- */

function supabaseWorld(): World {
  const sb = createClient(SUPABASE_URL!, SUPABASE_KEY!, {
    realtime: { params: { eventsPerSecond: 20 } },
  });
  let channel: RealtimeChannel | null = null;
  let meRef: PresenceUser | null = null;
  const guestbook = listeners<GuestbookEntry>();

  return {
    mode: "supabase",
    async loadGuestbook(islandId) {
      const { data, error } = await sb
        .from("guestbook")
        .select("*")
        .eq("island_id", islandId)
        .order("created_at", { ascending: false })
        .limit(60);
      if (error) throw error;
      return ((data ?? []) as unknown[]).map(cleanEntry).filter((e): e is GuestbookEntry => !!e);
    },
    async signGuestbook(e) {
      const { data, error } = await sb.from("guestbook").insert(e).select().single();
      if (error) throw error;
      const saved = cleanEntry(data);
      if (!saved) throw new Error("bad guestbook row");
      channel?.send({ type: "broadcast", event: "guestbook", payload: saved });
      guestbook.emit(saved);
      return saved;
    },
    onGuestbook: guestbook.add,
    async loadCounts() {
      const { data, error } = await sb.from("island_counts").select("*");
      if (error) throw error;
      const out: Record<string, number> = {};
      for (const row of (data ?? []) as { island_id: string; population: number }[]) out[row.island_id] = row.population;
      return out;
    },
    say(m) {
      channel?.send({ type: "broadcast", event: "message", payload: m });
    },
    async loadResidents() {
      const { data, error } = await sb
        .from("residents")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data ?? []) as Resident[];
    },
    async addResident(r) {
      const { data, error } = await sb.from("residents").insert(r).select().single();
      if (error) throw error;
      const saved = data as Resident;
      channel?.send({ type: "broadcast", event: "resident", payload: saved });
      return saved;
    },
    async loadMessages(room) {
      const { data, error } = await sb
        .from("messages")
        .select("*")
        .eq("room", room)
        .order("created_at", { ascending: false })
        .limit(60);
      if (error) throw error;
      return ((data ?? []) as ChatMessage[]).map((m) => ({ ...m, id: String(m.id) })).reverse();
    },
    async sendMessage(m) {
      const { data, error } = await sb.from("messages").insert(m).select().single();
      if (error) throw error;
      const saved = { ...(data as ChatMessage), id: String((data as ChatMessage).id) };
      channel?.send({ type: "broadcast", event: "message", payload: saved });
      return saved;
    },
    connect(me, handlers) {
      meRef = me;
      const ch = sb.channel("world", {
        config: { presence: { key: me.key }, broadcast: { self: false } },
      });
      channel = ch;
      ch
        .on("broadcast", { event: "resident" }, ({ payload }) =>
          handlers.onResident(payload as Resident),
        )
        .on("broadcast", { event: "message" }, ({ payload }) =>
          handlers.onMessage(payload as ChatMessage),
        )
        .on("broadcast", { event: "move" }, ({ payload }) => handlers.onMove(payload as MovePayload))
        .on("broadcast", { event: "guestbook" }, ({ payload }) => {
          const e = cleanEntry(payload);
          if (e) guestbook.emit(e);
        })
        .on("broadcast", { event: "fx" }, ({ payload }) => {
          const fx = cleanFx(payload);
          if (fx) handlers.onFx(fx);
        })
        .on("presence", { event: "sync" }, () => {
          const state = ch.presenceState<PresenceUser>();
          const users: PresenceUser[] = Object.values(state)
            .map((metas) => metas[metas.length - 1])
            .filter(Boolean)
            .map((m) => ({
              key: m.key,
              nickname: m.nickname,
              islandId: m.islandId,
              room: m.room,
              look: cleanLook(m.look),
            }));
          handlers.onPresence(users);
        })
        .subscribe(async (status) => {
          // 다시 연결됐을 때도 가장 최근 상태(방·닉네임)를 알린다
          if (status === "SUBSCRIBED" && meRef) await ch.track(meRef);
        });
      // 접속 상태 변경이 한쪽에 전달되지 않은 채 남는 일이 있어, 주기적으로 지금 상태를 다시 알린다
      // 보이는 탭만, 20초에 한 번 (접속자가 많을 때 재전송이 몰리지 않게)
      const beat = setInterval(() => {
        if (meRef && ch.state === "joined" && !document.hidden) void ch.track(meRef);
      }, 20000);
      return () => {
        clearInterval(beat);
        if (channel === ch) channel = null;
        void sb.removeChannel(ch);
      };
    },
    updatePresence(me) {
      meRef = me;
      if (channel?.state === "joined") void channel.track(me);
    },
    sendFx(m) {
      channel?.send({ type: "broadcast", event: "fx", payload: m });
    },
    sendMove(m) {
      channel?.send({ type: "broadcast", event: "move", payload: m });
    },
  };
}

/* ---------------- 로컬(탭끼리) 모드: Supabase 설정 전 개발·시연용 ---------------- */

function localWorld(): World {
  const RES_KEY = "solo.local.residents";
  const MSG_KEY = "solo.local.messages";
  const GB_KEY = "solo.local.guestbook";
  const guestbook = listeners<GuestbookEntry>();
  const bc = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("solo-world") : null;
  const peers = new Map<string, PresenceUser & { ts: number }>();
  let meRef: PresenceUser | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;

  const read = <T,>(k: string): T[] => {
    try {
      return JSON.parse(localStorage.getItem(k) ?? "[]") as T[];
    } catch {
      return [];
    }
  };
  const write = (k: string, v: unknown) => localStorage.setItem(k, JSON.stringify(v));

  return {
    mode: "local",
    async loadGuestbook(islandId) {
      return read<GuestbookEntry>(GB_KEY).filter((e) => e.island_id === islandId).slice(0, 60);
    },
    async signGuestbook(e) {
      const saved: GuestbookEntry = { ...e, id: uid(), created_at: new Date().toISOString() };
      write(GB_KEY, [saved, ...read<GuestbookEntry>(GB_KEY)].slice(0, 500));
      bc?.postMessage({ type: "guestbook", payload: saved });
      guestbook.emit(saved);
      return saved;
    },
    onGuestbook: guestbook.add,
    async loadResidents() {
      return read<Resident>(RES_KEY).slice(0, 200);
    },
    async loadCounts() {
      const out: Record<string, number> = {};
      for (const r of read<Resident>(RES_KEY)) out[r.island_id] = (out[r.island_id] ?? 0) + 1;
      return out;
    },
    say(m) {
      bc?.postMessage({ type: "message", payload: m });
    },
    async addResident(r) {
      const saved: Resident = { ...r, id: uid(), created_at: new Date().toISOString() };
      write(RES_KEY, [saved, ...read<Resident>(RES_KEY)]);
      bc?.postMessage({ type: "resident", payload: saved });
      return saved;
    },
    async loadMessages(room) {
      return read<ChatMessage>(MSG_KEY).filter((m) => m.room === room).slice(-60);
    },
    async sendMessage(m) {
      const saved: ChatMessage = { ...m, id: uid(), created_at: new Date().toISOString() };
      write(MSG_KEY, [...read<ChatMessage>(MSG_KEY), saved].slice(-500));
      bc?.postMessage({ type: "message", payload: saved });
      return saved;
    },
    connect(me, handlers) {
      meRef = me;
      const emitPresence = () => {
        const now = Date.now();
        for (const [k, v] of peers) if (now - v.ts > 8000) peers.delete(k);
        handlers.onPresence([meRef!, ...[...peers.values()].filter((p) => p.key !== meRef!.key)]);
      };
      if (bc) {
        bc.onmessage = (ev) => {
          const { type, payload } = ev.data ?? {};
          if (type === "resident") handlers.onResident(payload);
          if (type === "message") handlers.onMessage(payload);
          if (type === "move") handlers.onMove(payload);
          if (type === "guestbook") {
            const e = cleanEntry(payload);
            if (e) guestbook.emit(e);
          }
          if (type === "fx") {
            const fx = cleanFx(payload);
            if (fx) handlers.onFx(fx);
          }
          if (type === "presence") {
            peers.set(payload.key, { ...payload, look: cleanLook(payload.look), ts: Date.now() });
            emitPresence();
          }
        };
      }
      const beat = () => {
        bc?.postMessage({ type: "presence", payload: meRef });
        emitPresence();
      };
      beat();
      timer = setInterval(beat, 3000);
      return () => {
        if (timer) clearInterval(timer);
        if (bc) bc.onmessage = null;
      };
    },
    updatePresence(me) {
      meRef = me;
      bc?.postMessage({ type: "presence", payload: me });
    },
    sendFx(m) {
      bc?.postMessage({ type: "fx", payload: m });
    },
    sendMove(m) {
      bc?.postMessage({ type: "move", payload: m });
    },
  };
}

let world: World | null = null;
export function getWorld(): World {
  if (!world) world = SUPABASE_URL && SUPABASE_KEY ? supabaseWorld() : localWorld();
  return world;
}

/* ---------------- 공용 도우미 ---------------- */

const ADJ = ["반짝이는", "꽁꽁 언", "포근한", "졸린", "수줍은", "용감한", "말랑한", "빛나는", "외로운", "씩씩한", "느긋한", "따끈한"];
const NOUN = ["루돌프", "눈사람", "펭귄", "북극곰", "진저쿠키", "양말", "썰매", "트리", "종소리", "산타", "눈송이", "호빵"];

export function randomNickname() {
  const a = ADJ[Math.floor(Math.random() * ADJ.length)];
  const n = NOUN[Math.floor(Math.random() * NOUN.length)];
  return `${a} ${n}${Math.floor(Math.random() * 90 + 10)}`;
}

const BAD = /(시발|씨발|ㅅㅂ|ㅆㅂ|병신|ㅂㅅ|좆|존나|개새|새끼|꺼져|닥쳐|미친년|미친놈|fuck|shit)/gi;
export function cleanText(s: string) {
  return s.replace(BAD, (m) => "*".repeat(m.length));
}

/** 이모지를 중간에서 자르지 않고 글자 수로 자르기 */
export function clip(s: string, n: number) {
  return Array.from(s).slice(0, n).join("");
}

export function newId() {
  return uid();
}

export function getSessionKey() {
  const k = "solo.sessionKey";
  let v = sessionStorage.getItem(k);
  if (!v) {
    v = uid();
    sessionStorage.setItem(k, v);
  }
  return v;
}
