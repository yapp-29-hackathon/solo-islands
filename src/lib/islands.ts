export type GroupId = "hub" | "env" | "trait" | "heart" | "choice" | "unknown";

export type Island = {
  id: string;
  name: string;
  emoji: string;
  group: GroupId;
  /** 선택지로 보여 줄 이유 문구 (크리스마스섬은 없음) */
  chip?: string;
  /** 섬 소개 한 줄 */
  desc: string;
  lat: number;
  lng: number;
};

export const GROUPS: Record<GroupId, { name: string; color: string }> = {
  hub: { name: "북극점", color: "#ff5a5f" },
  env: { name: "환경 군도", color: "#7dd3fc" },
  trait: { name: "성격 군도", color: "#c4b5fd" },
  heart: { name: "마음 군도", color: "#f9a8d4" },
  choice: { name: "선택 군도", color: "#86efac" },
  unknown: { name: "한가운데", color: "#fde68a" },
};

export const CHRISTMAS_ID = "christmas";

/** 광장(섬 화면)이 나타나는 시간. globals.css .scene의 scene-in과 같아야 한다 */
export const SCENE_FADE_MS = 450;

export const ISLANDS: Island[] = [
  {
    id: CHRISTMAS_ID,
    name: "크리스마스섬",
    emoji: "🎄",
    group: "hub",
    desc: "북극점에 있는 가장 큰 섬. 어느 섬 주민이든 와서 함께 이야기해요.",
    lat: 90,
    lng: 0,
  },
  // 환경 군도: 만날 사람이 없음
  {
    id: "muindo",
    name: "무인도",
    emoji: "🏝️",
    group: "env",
    chip: "주변에 이성이 없어요",
    desc: "둘러봐도 아무도 없는 섬. 공대·군대·남초·여초 출신이 모여요.",
    lat: 60,
    lng: -150,
  },
  {
    id: "bappeu",
    name: "바쁘섬",
    emoji: "💼",
    group: "env",
    chip: "일·공부로 너무 바빠요",
    desc: "연애할 시간이 없는 섬. 야근러·수험생·취준생이 살아요.",
    lat: 52,
    lng: -123,
  },
  {
    id: "doneops",
    name: "돈없섬",
    emoji: "💸",
    group: "env",
    chip: "데이트할 돈이 없어요",
    desc: "텅장들이 모인 섬. 크리스마스 물가가 무서운 사람들.",
    lat: 60,
    lng: -96,
  },
  // 성격 군도: 다가가지 못함
  {
    id: "annaga",
    name: "안나가섬",
    emoji: "🛋️",
    group: "trait",
    chip: "집 밖에 잘 안 나가요",
    desc: "이불 밖은 위험한 섬. 집이 제일 좋은 사람들.",
    lat: 52,
    lng: -69,
  },
  {
    id: "sosim",
    name: "소심하섬",
    emoji: "🫣",
    group: "trait",
    chip: "먼저 말을 못 걸어요",
    desc: "말 한마디가 어려운 섬. 연락은 늘 상대가 먼저였으면.",
    lat: 60,
    lng: -42,
  },
  {
    id: "kkadarop",
    name: "까다롭섬",
    emoji: "🧐",
    group: "trait",
    chip: "눈이 높은 편이에요",
    desc: "기준이 확실한 섬. 아무나 만나지 않아요.",
    lat: 52,
    lng: -15,
  },
  // 마음 군도: 마음이 딴 데 가 있음
  {
    id: "motij",
    name: "못잊섬",
    emoji: "🥀",
    group: "heart",
    chip: "전 애인을 못 잊었어요",
    desc: "아직 그 사람 생각이 나는 섬. 추억이 파도처럼 밀려와요.",
    lat: 60,
    lng: 12,
  },
  {
    id: "baraman",
    name: "바라만보섬",
    emoji: "🔭",
    group: "heart",
    chip: "짝사랑 중이에요",
    desc: "멀리서 바라만 보는 섬. 고백은 내년의 나에게.",
    lat: 52,
    lng: 39,
  },
  {
    id: "sseom",
    name: "썸만타섬",
    emoji: "🎢",
    group: "heart",
    chip: "썸만 타다 끝나요",
    desc: "시작은 있는데 끝이 없는 섬. 늘 썸에서 멈춰요.",
    lat: 60,
    lng: 66,
  },
  {
    id: "choeae",
    name: "최애있섬",
    emoji: "💖",
    group: "heart",
    chip: "최애가 있어요",
    desc: "마음이 이미 꽉 찬 섬. 덕질이 연애보다 바빠요.",
    lat: 52,
    lng: 93,
  },
  // 선택 군도: 일부러 솔로
  {
    id: "honja",
    name: "혼자좋섬",
    emoji: "☕",
    group: "choice",
    chip: "혼자가 편하고 좋아요",
    desc: "스스로 고른 섬. 혼자서도 충분히 즐거운 사람들.",
    lat: 60,
    lng: 120,
  },
  {
    id: "gwichan",
    name: "귀찮섬",
    emoji: "😴",
    group: "choice",
    chip: "연애 자체가 귀찮아요",
    desc: "연애 세포가 겨울잠 자는 섬. 깨우지 마세요.",
    lat: 52,
    lng: 147,
  },
  // 한가운데
  {
    id: "moreu",
    name: "모르겠섬",
    emoji: "❓",
    group: "unknown",
    chip: "왜인지 모르겠어요",
    desc: "왜 솔로인지 본인도 모르는 섬. 아마 제일 붐빌 거예요.",
    lat: 72,
    lng: -123,
  },
];

export const SOLO_ISLANDS = ISLANDS.filter((i) => i.id !== CHRISTMAS_ID);
export const ISLAND_BY_ID: Record<string, Island> = Object.fromEntries(
  ISLANDS.map((i) => [i.id, i]),
);

export function islandColor(island: Island) {
  return GROUPS[island.group].color;
}
