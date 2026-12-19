import { rng } from "@/lib/teamArt";

/**
 * 캐릭터 생김새. 모든 캐릭터(주민·섬지기)는 같은 몸(Base Sprite)을 쓰고
 * 머리·표정·옷·소품·색만 파츠로 갈아 끼운다. 그리는 쪽은 components/character.ts.
 *
 * 생김새는 숫자 하나(look)로 저장·전송한다.
 * - 0 ~ 99999: 예전부터 쓰던 "번호로 정해지는 생김새" (그대로 통한다)
 * - 100000 이상: 직접 꾸민 생김새. 파츠 번호를 차례로 묶어 넣은 값
 */

/** 공통 색 (Christmas Red, Evergreen, Warm Cream, Golden Yellow, Navy Blue, Charcoal, Dusty Pink, Warm Brown) */
export const PALETTE = ["#d8323f", "#2f8a4a", "#f4ead8", "#f0c24a", "#2a3a6a", "#3a3a4a", "#e8909c", "#8a5a34"];
export const PALETTE_NAMES = ["크리스마스 레드", "에버그린", "웜 크림", "골든 옐로", "네이비", "차콜", "더스티 핑크", "웜 브라운"];

export const SKINS = ["#ffe6cf", "#fbd5b0", "#eebd92", "#d9a47a"];
export const HAIR_COLORS = ["#6b4226", "#4a2f22", "#2a2230", "#f0cf6a", "#d8d8e2", "#b2472e", "#2f3d7a", "#e8843a"];
export const HAIR_COLOR_NAMES = ["브라운", "다크 브라운", "블랙", "블론드", "실버", "레드 브라운", "네이비", "오렌지 브라운"];
export const PANTS = ["#2a3352", "#3a3a4a", "#33405e"];

export const HAIR_STYLES = ["자연스러운 앞머리", "짧은 단발", "긴 생머리", "레이어드", "양갈래", "웨이브", "짧은 곱슬머리", "포니테일"];
export const FACES = ["기본", "미소", "무표정", "졸림", "놀람", "부끄러움", "슬픔", "윙크"];
export const OUTFITS = ["어글리 스웨터", "산타 옷", "눈꽃 니트", "루돌프 니트", "가디건", "민무늬 니트", "겨울 코트", "줄무늬 니트", "하트 니트"];
export const ACCS = ["없음", "산타 모자", "루돌프 뿔", "귀마개", "목도리", "리본", "호랑가시 장식", "별 장식", "눈꽃 장식"];

/** 파츠 번호 묶음. 색은 각 색 목록의 번호다. */
export type LookParts = {
  hairStyle: number;
  hairColor: number;
  skin: number;
  face: number;
  outfit: number;
  outfitColor: number;
  /** 옷 무늬·테두리 색 */
  accent: number;
  acc: number;
  accColor: number;
  pants: number;
};

/** 묶는 순서와 파츠마다 고를 수 있는 가짓수 */
const FIELDS: [keyof LookParts, number][] = [
  ["hairStyle", HAIR_STYLES.length],
  ["hairColor", HAIR_COLORS.length],
  ["skin", SKINS.length],
  ["face", FACES.length],
  ["outfit", OUTFITS.length],
  ["outfitColor", PALETTE.length],
  ["accent", PALETTE.length],
  ["acc", ACCS.length],
  ["accColor", PALETTE.length],
  ["pants", PANTS.length],
];

/** 예전 번호 생김새의 범위 */
export const SEED_LOOKS = 100000;
const CUSTOM_COUNT = FIELDS.reduce((n, [, size]) => n * size, 1);
/** look으로 쓸 수 있는 값은 0 이상 LOOK_LIMIT 미만 */
export const LOOK_LIMIT = SEED_LOOKS + CUSTOM_COUNT;

export function encodeLook(p: LookParts): number {
  let n = 0;
  for (let i = FIELDS.length - 1; i >= 0; i--) {
    const [key, size] = FIELDS[i];
    n = n * size + (((Math.floor(p[key]) % size) + size) % size);
  }
  return SEED_LOOKS + n;
}

/** 예전 번호(0 ~ 99999)에서 나오는 생김새. 예전 그림과 같은 순서로 뽑아 머리·옷·색이 그대로 이어진다. */
function partsFromSeed(seed: number): LookParts {
  const r = rng(seed + 29);
  const n = (size: number) => Math.floor(r() * size);
  const skin = n(4);
  const hairColor = n(8);
  const hairStyle = n(8);
  const sweater = n(6);
  // 예전 니트 색: 빨강, 초록, 노랑, 남색, 크림
  const KNIT = [0, 1, 3, 4, 2];
  const knit = n(5);
  const accent = KNIT.filter((_, i) => i !== knit)[n(4)];
  const pants = n(3);
  const acc = r() < 0.4 ? 0 : 1 + n(4);
  const accColor = [0, 1, 2, 3, 6][n(5)];
  // 표정은 새로 생긴 파츠: 절반은 기본, 나머지는 번호마다 다르다
  const f = r();
  const face = f < 0.5 ? 0 : f < 0.72 ? 1 : 2 + n(6);
  // 루돌프, 트리(어글리), 눈꽃, 줄무늬, 산타, 하트
  const outfit = [3, 0, 2, 7, 1, 8][sweater];
  return {
    hairStyle,
    hairColor,
    skin,
    face,
    outfit,
    outfitColor: outfit === 1 ? 0 : KNIT[knit],
    accent,
    acc,
    accColor,
    pants,
  };
}

export function decodeLook(look: number): LookParts {
  const v = Math.abs(Math.floor(look));
  if (!(v >= SEED_LOOKS && v < LOOK_LIMIT)) return partsFromSeed(v % SEED_LOOKS);
  let n = v - SEED_LOOKS;
  const p = {} as LookParts;
  for (const [key, size] of FIELDS) {
    p[key] = n % size;
    n = Math.floor(n / size);
  }
  return p;
}

/** 아무렇게나 꾸민 생김새 하나 */
export function randomLook(): number {
  const p = {} as LookParts;
  for (const [key, size] of FIELDS) p[key] = Math.floor(Math.random() * size);
  if (Math.random() < 0.35) p.acc = 0;
  if (Math.random() < 0.4) p.face = 0;
  return encodeLook(p);
}

/** 파츠 하나를 dir(±1)만큼 옆 것으로 바꾼다 */
export function stepPart(p: LookParts, key: keyof LookParts, dir: number): LookParts {
  const size = FIELDS.find(([k]) => k === key)![1];
  return { ...p, [key]: (p[key] + dir + size) % size };
}
