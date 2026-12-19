import * as art from "@/lib/teamArt";
import { HAIR_COLORS, PALETTE, PANTS, SKINS, decodeLook, type LookParts } from "@/lib/look";

/**
 * 캐릭터 그리기. 주민과 섬지기가 모두 같은 몸(20×25 격자의 2등신)을 쓰고,
 * 파츠를 레이어로 따로 그린 뒤 같은 좌표에 겹쳐 한 장으로 만든다.
 *
 * 겹치는 순서 (뒤 → 앞)
 *   1 뒤 소품  2 뒷머리  3 몸  4 옷  5 얼굴  6 앞머리  7 앞 소품  (+ 섬지기가 든 물건)
 *
 * 레이어는 파츠·색·걸음 프레임마다 한 번만 그려 두고 다시 쓴다.
 * 머리를 바꾸면 머리 레이어만, 옷을 바꾸면 옷 레이어만 새로 그려진다.
 */

type RectFn = (c: string, x: number, y: number, w?: number, h?: number) => void;
export type Frame = 0 | 1 | 2;

/** 캐릭터 격자 크기. 외곽선을 두르면 가로세로 2씩 커진다. */
export const CHAR_W = 20;
export const CHAR_H = 25;
/** 짙은 갈색 외곽선 */
const OUTLINE = "#3b2418";

const [RED, GREEN, CREAM, GOLD] = PALETTE;
const WHITE = "#ffffff";
const BOOT = "#6a4228";
const BOOT_D = "#4a2c1a";
const EYE_D = "#3b2418";
const EYE = "#7a4a2e";
const BLUSH = "#f7b8b0";
const MOUTH = "#b5524a";

function shade(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v + amt)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

/** 그릴 때 쓰는 생김새: 파츠 번호와 실제 색 */
export type CharSpec = {
  skin: string;
  hair: string;
  hairStyle: number;
  face: number;
  outfit: number;
  outfitColor: string;
  accent: string;
  acc: number;
  accColor: string;
  pants: string;
  /** 안경 (섬지기만) */
  glasses?: boolean;
  /** 눈동자 색 (노엘만. 없으면 갈색) */
  eye?: string;
  /** 산타 모자에 다는 금빛 별 (노엘만) */
  hatStar?: boolean;
};

export function specFromParts(p: LookParts): CharSpec {
  return {
    skin: SKINS[p.skin],
    hair: HAIR_COLORS[p.hairColor],
    hairStyle: p.hairStyle,
    face: p.face,
    outfit: p.outfit,
    outfitColor: PALETTE[p.outfitColor],
    accent: PALETTE[p.accent],
    acc: p.acc,
    accColor: PALETTE[p.accColor],
    pants: PANTS[p.pants],
  };
}

/** 걸음 프레임마다 달라지는 것: 윗몸이 한 칸 내려앉고, 팔과 발을 번갈아 든다 */
function pose(frame: Frame) {
  const bob = frame === 1 ? 1 : 0;
  return { bob, hy: 2 + bob, top: 14 + bob, a1: frame === 1 ? 1 : 0, a2: frame === 2 ? 1 : 0 };
}
type Pose = ReturnType<typeof pose>;

/* ---------------- 3 몸: 모든 캐릭터가 함께 쓰는 Base Sprite ---------------- */

function drawBase(R: RectFn, skin: string, pants: string, P: Pose) {
  const { hy, top } = P;
  const skinD = shade(skin, -26);
  // 둥근 머리통과 귀
  R(skin, 6, hy, 8, 1);
  R(skin, 4, hy + 1, 12, 1);
  R(skin, 3, hy + 2, 14, 8);
  R(skin, 4, hy + 10, 12, 1);
  R(skin, 6, hy + 11, 8, 1);
  R(skinD, 7, hy + 11, 6, 1);
  R(skin, 2, hy + 6, 1, 3);
  R(skinD, 2, hy + 8, 1, 1);
  R(skin, 17, hy + 6, 1, 3);
  R(skinD, 17, hy + 8, 1, 1);
  // 손
  R(skin, 3, top + 5 + P.a1, 2, 1);
  R(skin, 15, top + 5 + P.a2, 2, 1);
  // 바지와 부츠. 걸을 때는 한쪽 발을 든다.
  R(pants, 6, 21, 8, 1);
  R(pants, 6, 22 - P.a1, 3, 1);
  R(pants, 11, 22 - P.a2, 3, 1);
  R(BOOT, 6, 23 - P.a1, 3, 1);
  R(BOOT, 5, 24 - P.a1, 4, 1);
  R(BOOT_D, 8, 24 - P.a1, 1, 1);
  R(BOOT, 11, 23 - P.a2, 3, 1);
  R(BOOT, 11, 24 - P.a2, 4, 1);
  R(BOOT_D, 11, 24 - P.a2, 1, 1);
}

/* ---------------- 2·6 머리 ---------------- */

/** 뒷머리: 몸보다 먼저 그려 어깨 뒤로 넘어간다 */
function drawBackHair(R: RectFn, st: number, hair: string, P: Pose) {
  const { hy } = P;
  const hairD = shade(hair, -30);
  if (st === 1) {
    // 단발
    R(hair, 2, hy + 3, 2, 8);
    R(hair, 16, hy + 3, 2, 8);
    R(hairD, 2, hy + 10, 2, 1);
    R(hairD, 16, hy + 10, 2, 1);
  } else if (st === 2) {
    // 긴 생머리
    R(hair, 1, hy + 3, 3, 14);
    R(hair, 16, hy + 3, 3, 14);
    R(hairD, 1, hy + 15, 2, 2);
    R(hairD, 17, hy + 15, 2, 2);
  } else if (st === 3) {
    // 레이어드: 층마다 끝이 바깥으로 뻗친다
    R(hair, 2, hy + 3, 2, 10);
    R(hair, 16, hy + 3, 2, 10);
    for (const y of [hy + 8, hy + 12]) {
      R(hair, 1, y, 1, 1);
      R(hair, 18, y, 1, 1);
    }
    R(hairD, 2, hy + 12, 2, 1);
    R(hairD, 16, hy + 12, 2, 1);
  } else if (st === 4) {
    // 양갈래의 끝
    R(hair, 1, hy + 11, 2, 2);
    R(hair, 17, hy + 11, 2, 2);
    R(hairD, 1, hy + 12, 1, 1);
    R(hairD, 18, hy + 12, 1, 1);
  } else if (st === 5) {
    // 웨이브: 두 줄마다 안팎으로 물결친다
    for (let i = 0; i < 14; i++) {
      const off = Math.floor(i / 2) % 2;
      R(hair, off ? 0 : 1, hy + 3 + i, 3, 1);
      R(hair, off ? 17 : 16, hy + 3 + i, 3, 1);
    }
    R(hairD, 1, hy + 15, 2, 2);
    R(hairD, 17, hy + 15, 2, 2);
  } else if (st === 7) {
    // 포니테일
    R(hair, 16, hy, 3, 2);
    R(hair, 17, hy + 2, 3, 7);
    R(hair, 18, hy + 9, 2, 2);
    R(hairD, 19, hy + 5, 1, 4);
    R(hairD, 18, hy + 10, 2, 1);
  }
}

/** 앞머리: 머리통 윗부분과 이마를 덮는다 */
function drawFrontHair(R: RectFn, st: number, hair: string, P: Pose) {
  const { hy } = P;
  const hairD = shade(hair, -30);
  const hairL = shade(hair, 36);
  // 어느 머리 모양이든 같은 머리통을 덮는다
  R(hair, 6, hy, 8, 1);
  R(hair, 4, hy + 1, 12, 1);
  R(hair, 3, hy + 2, 14, 3);
  R(hairL, 6, hy + 1, 4, 1);
  R(hairL, 5, hy + 2, 2, 1);
  R(hairD, 15, hy + 3, 1, 2);

  let side = 3; // 옆머리 길이
  if (st === 0) {
    // 자연스러운 앞머리
    R(hair, 4, hy + 5, 12, 1);
    for (const x of [4, 6, 9, 12, 15]) R(hair, x, hy + 6, 1, 1);
    R(hair, 7, hy - 1, 1, 1);
    R(hair, 11, hy - 1, 2, 1);
  } else if (st === 1) {
    R(hair, 4, hy + 5, 12, 1);
    R(hair, 4, hy + 6, 3, 1);
    R(hair, 9, hy + 6, 2, 1);
    R(hair, 13, hy + 6, 3, 1);
    side = 6;
  } else if (st === 2) {
    R(hair, 4, hy + 5, 5, 1);
    R(hair, 11, hy + 5, 5, 1);
    R(hair, 4, hy + 6, 3, 1);
    R(hair, 13, hy + 6, 3, 1);
    side = 9;
  } else if (st === 3) {
    R(hair, 4, hy + 5, 12, 1);
    R(hair, 4, hy + 6, 8, 1);
    R(hair, 4, hy + 7, 2, 1);
    R(hairD, 11, hy + 6, 1, 1);
    side = 5;
  } else if (st === 4) {
    R(hair, 4, hy + 5, 12, 1);
    for (const x of [4, 5, 8, 11, 14, 15]) R(hair, x, hy + 6, 1, 1);
    // 양갈래: 귀 옆에서 묶어 내린다
    for (const [x, tie] of [[0, 2], [17, 17]] as const) {
      R(hair, x, hy + 4, 3, 7);
      R(hairL, x + 1, hy + 5, 1, 2);
      R(hairD, x, hy + 10, 3, 1);
      R(RED, tie, hy + 3, 1, 2);
    }
  } else if (st === 5) {
    R(hair, 4, hy + 5, 9, 1);
    R(hair, 4, hy + 6, 5, 1);
    R(hair, 14, hy + 5, 2, 2);
    R(hairL, 8, hy + 3, 3, 1);
    side = 9;
  } else if (st === 6) {
    // 곱슬: 둘레가 올록볼록하고 군데군데 밝고 어둡다
    R(hair, 4, hy + 5, 12, 1);
    for (const x of [4, 7, 11, 14]) R(hair, x, hy + 6, 2, 1);
    for (const x of [5, 9, 13]) R(hair, x, hy - 1, 2, 1);
    for (const y of [hy + 2, hy + 4]) {
      R(hair, 2, y, 1, 1);
      R(hair, 17, y, 1, 1);
    }
    R(hairL, 8, hy + 3, 1, 1);
    R(hairL, 12, hy + 2, 1, 1);
    R(hairD, 5, hy + 4, 1, 1);
    R(hairD, 8, hy + 5, 1, 1);
    R(hairD, 13, hy + 5, 1, 1);
  } else {
    // 포니테일: 넘긴 앞머리와 묶은 끈
    R(hair, 4, hy + 5, 12, 1);
    R(hair, 4, hy + 6, 3, 1);
    R(hair, 15, hy + 6, 1, 1);
    R(RED, 16, hy + 1, 1, 2);
  }
  R(hair, 3, hy + 5, 1, side);
  R(hair, 16, hy + 5, 1, side);
}

/* ---------------- 5 얼굴: 눈·입 자리는 고정, 표정에 필요한 칸만 바뀐다 ---------------- */

function drawFace(R: RectFn, face: number, P: Pose, blink: boolean, iris = EYE) {
  const { hy } = P;
  const open = (ex: number) => {
    R(EYE_D, ex, hy + 7, 2, 1);
    R(iris, ex, hy + 8, 2, 1);
  };
  const shut = (ex: number) => R(EYE_D, ex, hy + 8, 2, 1);
  const blush = (c = BLUSH) => {
    R(c, 4, hy + 9, 2, 1);
    R(c, 14, hy + 9, 2, 1);
  };
  const eyes = (l: (x: number) => void, r = l) => {
    if (blink) {
      shut(6);
      shut(12);
    } else {
      l(6);
      r(12);
    }
  };
  if (face === 1) {
    // 미소
    eyes(open);
    blush();
    R(MOUTH, 9, hy + 10, 2, 1);
  } else if (face === 2) {
    // 무표정
    eyes(open);
    R("#8a5a4a", 9, hy + 10, 2, 1);
  } else if (face === 3) {
    // 졸림
    eyes(shut);
    blush();
  } else if (face === 4) {
    // 놀람
    eyes((ex) => {
      R(EYE_D, ex, hy + 6, 2, 2);
      R(iris, ex, hy + 8, 2, 1);
      R(WHITE, ex, hy + 6, 1, 1);
    });
    blush();
    R("#8a3a34", 9, hy + 10, 2, 2);
  } else if (face === 5) {
    // 부끄러움
    eyes(open);
    R("#f08a90", 4, hy + 9, 3, 1);
    R("#f08a90", 13, hy + 9, 3, 1);
    R(MOUTH, 10, hy + 10, 1, 1);
  } else if (face === 6) {
    // 슬픔
    eyes(open);
    R("#7ab8f0", 6, hy + 9, 1, 2);
    R("#8a5a4a", 9, hy + 10, 2, 1);
    R("#8a5a4a", 8, hy + 11, 1, 1);
    R("#8a5a4a", 11, hy + 11, 1, 1);
  } else if (face === 7) {
    // 윙크
    eyes(open, shut);
    blush();
    R(MOUTH, 9, hy + 10, 2, 1);
  } else {
    eyes(open);
    blush();
  }
}

/* ---------------- 4 옷: 모두 같은 몸통·소매 위에 무늬만 다르다 ---------------- */

function drawOutfit(R: RectFn, kind: number, knit: string, accentIn: string, P: Pose) {
  const { top } = P;
  // 무늬 색은 바탕과 달라야 보인다
  const acc = accentIn === knit ? (knit === CREAM ? RED : CREAM) : accentIn;
  const dark = shade(knit, -38);
  const mid = shade(knit, -18);
  const arms = [[3, P.a1], [15, P.a2]] as const;
  const y0 = top + 1;
  const pale = knit === CREAM || knit === GOLD;

  // 몸통, 그늘, 목둘레, 고무단
  R(knit, 5, top, 10, 21 - top);
  R(mid, 14, top + 1, 1, 19 - top);
  R(dark, 7, top, 6, 1);
  R(dark, 5, 20, 10, 1);
  // 소매와 소매 끝
  for (const [x, a] of arms) {
    R(knit, x, top + 1 + a, 2, 3);
    R(dark, x, top + 4 + a, 2, 1);
  }

  if (kind === 0) {
    // 어글리 스웨터: 트리와 별, 눈송이, 소매 줄
    const tree = knit === GREEN ? CREAM : GREEN;
    R(GOLD === knit ? WHITE : "#ffd45a", 9, y0, 2, 1);
    R(tree, 9, y0 + 1, 2, 1);
    R(tree, 8, y0 + 2, 4, 1);
    R(tree, 7, y0 + 3, 6, 1);
    R("#8a5a34", 9, y0 + 4, 2, 1);
    R("#ff3b3b", 8, y0 + 2, 1, 1);
    R("#5b8def", 11, y0 + 3, 1, 1);
    for (const [x, y] of [[5, y0], [14, y0], [6, y0 + 2], [13, y0 + 1], [5, y0 + 4], [13, y0 + 4]]) R(acc, x, y, 1, 1);
    for (const [x, a] of arms) R(acc, x, top + 2 + a, 2, 1);
  } else if (kind === 1) {
    // 산타 옷: 가운데 흰 털, 검은 허리띠와 금색 버클, 흰 밑단과 소매 끝
    R(WHITE, 9, top, 2, 21 - top);
    R(WHITE, 7, top, 6, 1);
    R("#2b2140", 5, y0 + 3, 10, 1);
    R(GOLD, 9, y0 + 3, 2, 1);
    R(WHITE, 5, 20, 10, 1);
    R("#e4dccf", 12, 20, 3, 1);
    for (const [x, a] of arms) R(WHITE, x, top + 4 + a, 2, 1);
  } else if (kind === 2) {
    // 눈꽃 니트: 위아래 지그재그 띠와 가운데 눈꽃
    const flake = knit === CREAM ? "#2a3a6a" : WHITE;
    for (let x = 5; x < 15; x += 2) R(acc, x, y0, 1, 1);
    R(flake, 9, y0 + 1, 2, 3);
    R(flake, 8, y0 + 2, 4, 1);
    for (const x of [7, 12]) {
      R(flake, x, y0 + 1, 1, 1);
      R(flake, x, y0 + 3, 1, 1);
    }
    for (let x = 6; x < 15; x += 2) R(acc, x, y0 + 4, 1, 1);
    for (const [x, a] of arms) R(acc, x + (x === 3 ? 0 : 1), top + 2 + a, 1, 1);
  } else if (kind === 3) {
    // 루돌프 니트: 뿔, 얼굴, 빨간 코
    const deer = pale ? "#8a5a34" : "#c8955a";
    R(acc, 7, y0, 1, 1);
    R(acc, 12, y0, 1, 1);
    R(deer, 8, y0 + 1, 4, 2);
    R(deer, 9, y0 + 3, 2, 1);
    R("#ff3b3b", 9, y0 + 4, 2, 1);
    R(acc, 5, y0 + 2, 1, 1);
    R(acc, 14, y0 + 2, 1, 1);
  } else if (kind === 4) {
    // 가디건: 앞을 열어 속옷이 보이고, 깃·밑단·소매 끝에 다른 색 줄
    R(pale ? WHITE : CREAM, 8, top, 4, 3);
    R(pale ? WHITE : CREAM, 9, top + 3, 2, 1);
    R(acc, 7, top, 1, 3);
    R(acc, 12, top, 1, 3);
    R(acc, 8, top + 3, 1, 1);
    R(acc, 11, top + 3, 1, 1);
    R(dark, 9, top + 4, 1, 16 - top);
    R(GOLD === knit ? "#8a5a34" : "#ffd45a", 10, top + 4, 1, 1);
    R(GOLD === knit ? "#8a5a34" : "#ffd45a", 10, 19, 1, 1);
    R(acc, 5, 20, 10, 1);
    for (const [x, a] of arms) R(acc, x, top + 4 + a, 2, 1);
  } else if (kind === 5) {
    // 민무늬 니트: 두꺼운 목둘레와 뜨개 결
    const hl = shade(knit, 26);
    R(dark, 6, top, 8, 1);
    for (const x of [6, 8, 10, 12]) R(hl, x, y0 + 1, 1, 1);
    for (const x of [7, 9, 11, 13]) R(hl, x, y0 + 3, 1, 1);
    R(mid, 5, 19, 10, 1);
  } else if (kind === 6) {
    // 겨울 코트: 엉덩이를 덮는 길이, 다른 색 깃, 두 줄 단추와 주머니
    R(knit, 5, 21, 10, 1);
    R(dark, 5, 21, 10, 1);
    R(knit, 5, 20, 10, 1);
    R(mid, 14, 20, 1, 1);
    R(acc, 6, top, 8, 1);
    R(acc, 7, top + 1, 2, 1);
    R(acc, 11, top + 1, 2, 1);
    R(dark, 9, top + 1, 2, 20 - top);
    for (const y of [top + 2, top + 4]) {
      R("#ffd45a", 8, y, 1, 1);
      R("#ffd45a", 11, y, 1, 1);
    }
    R(dark, 6, 19, 2, 1);
    R(dark, 12, 19, 2, 1);
  } else if (kind === 7) {
    // 줄무늬 니트: 몸통과 소매에 같은 줄
    const stripe2 = knit === CREAM ? GREEN : acc === CREAM ? GOLD : CREAM;
    R(acc, 5, y0, 10, 1);
    R(stripe2, 5, y0 + 2, 10, 1);
    R(acc, 5, y0 + 4, 10, 1);
    for (const [x, a] of arms) R(acc, x, top + 2 + a, 2, 1);
  } else {
    // 하트 니트: 위아래 점 띠와 가운데 하트
    const dot = knit === CREAM ? RED : CREAM;
    for (let x = 6; x < 15; x += 2) R(dot, x, y0, 1, 1);
    R(acc, 7, y0 + 1, 2, 1);
    R(acc, 11, y0 + 1, 2, 1);
    R(acc, 7, y0 + 2, 6, 1);
    R(acc, 8, y0 + 3, 4, 1);
    R(acc, 9, y0 + 4, 2, 1);
  }
}

/* ---------------- 1·7 소품 ---------------- */

/** 뒤 소품: 머리카락 뒤에서 솟는 것 */
function drawBackAcc(R: RectFn, acc: number, P: Pose) {
  const { hy } = P;
  if (acc === 2) {
    // 루돌프 뿔
    const ant = "#8a5a34";
    for (const x of [5, 14]) {
      R(ant, x, hy - 1, 1, 3);
      R("#b07a4a", x - 1, hy - 2, 1, 1);
      R("#b07a4a", x + 1, hy - 2, 1, 1);
    }
  }
}

/** 앞 소품: 머리 위나 목에 얹는 것. 자리는 머리통·몸통 기준으로 고정이다. */
function drawFrontAcc(R: RectFn, acc: number, c: string, P: Pose, glasses: boolean, hatStar = false) {
  const { hy, top } = P;
  const cd = shade(c, -45);
  if (acc === 1) {
    // 산타 모자: 오른쪽으로 꺾인 끝에 흰 방울
    R(RED, 6, hy - 2, 10, 1);
    R(RED, 4, hy - 1, 11, 1);
    R(RED, 3, hy, 14, 3);
    R("#e8605f", 5, hy, 5, 1);
    R("#a82430", 15, hy, 2, 3);
    R(WHITE, 16, hy - 2, 2, 2);
    R("#e4dccf", 17, hy - 1, 1, 1);
    R(WHITE, 2, hy + 3, 16, 2);
    R("#e4dccf", 12, hy + 4, 6, 1);
    if (hatStar) {
      R("#ffd45a", 12, hy - 1, 1, 3);
      R("#ffd45a", 11, hy, 3, 1);
      R("#fff0a8", 12, hy, 1, 1);
    }
  } else if (acc === 2) {
    // 루돌프 뿔 머리띠
    R("#a82430", 3, hy + 2, 14, 1);
  } else if (acc === 3) {
    // 귀마개
    const band = "#4a4a5a";
    R(band, 6, hy - 1, 8, 1);
    R(band, 4, hy, 2, 1);
    R(band, 14, hy, 2, 1);
    R(band, 3, hy + 1, 1, 4);
    R(band, 16, hy + 1, 1, 4);
    R(c, 1, hy + 5, 3, 4);
    R(c, 16, hy + 5, 3, 4);
    R(cd, 1, hy + 8, 3, 1);
    R(cd, 16, hy + 8, 3, 1);
    R(WHITE, 1, hy + 5, 1, 2);
    R(WHITE, 18, hy + 5, 1, 2);
  } else if (acc === 4) {
    // 줄무늬 목도리: 목에 두르고 한쪽 끝이 늘어진다
    const sc = c === CREAM ? RED : c;
    for (let x = 5; x < 15; x++) R(Math.floor(x / 2) % 2 ? sc : WHITE, x, top, 1, 2);
    for (let y = top + 2; y < top + 6; y++) R(y % 2 ? sc : WHITE, 12, y, 2, 1);
  } else if (acc === 5) {
    // 리본
    R(c, 3, hy - 1, 3, 3);
    R(c, 8, hy - 1, 3, 3);
    R(shade(c, 40), 3, hy - 1, 1, 1);
    R(shade(c, 40), 8, hy - 1, 1, 1);
    R(cd, 6, hy, 2, 1);
    R(cd, 5, hy + 1, 1, 1);
    R(cd, 8, hy + 1, 1, 1);
  } else if (acc === 6) {
    // 호랑가시 잎과 열매
    R(GREEN, 11, hy + 1, 2, 2);
    R("#1f6a38", 11, hy + 2, 1, 1);
    R(GREEN, 14, hy + 1, 2, 2);
    R("#1f6a38", 15, hy + 2, 1, 1);
    R(RED, 13, hy + 1, 1, 2);
    R("#ff7a7a", 13, hy + 1, 1, 1);
  } else if (acc === 7) {
    // 별
    R("#ffd45a", 13, hy, 1, 3);
    R("#ffd45a", 12, hy + 1, 3, 1);
    R("#fff0a8", 13, hy + 1, 1, 1);
  } else if (acc === 8) {
    // 눈꽃
    R(WHITE, 6, hy, 1, 3);
    R(WHITE, 5, hy + 1, 3, 1);
    for (const [x, y] of [[5, hy], [7, hy], [5, hy + 2], [7, hy + 2]]) R("#bfe3ff", x, y, 1, 1);
  }
  if (glasses) {
    const g = "#2b2140";
    R(g, 5, hy + 6, 4, 1);
    R(g, 11, hy + 6, 4, 1);
    R(g, 5, hy + 9, 4, 1);
    R(g, 11, hy + 9, 4, 1);
    R(g, 5, hy + 7, 1, 2);
    R(g, 8, hy + 7, 1, 2);
    R(g, 11, hy + 7, 1, 2);
    R(g, 14, hy + 7, 1, 2);
    R(g, 9, hy + 7, 2, 1);
  }
}

/* ---------------- 섬지기가 오른손에 드는 물건 ---------------- */

export type NpcItem =
  | "coconut"
  | "laptop"
  | "coin"
  | "pillow"
  | "note"
  | "clipboard"
  | "letter"
  | "telescope"
  | "ticket"
  | "lightstick"
  | "mug"
  | "zzz"
  | "magnifier"
  | "snowglobe";

function drawItem(R: RectFn, item: NpcItem, P: Pose) {
  const y = P.top + 3;
  const LINE = "#2b2140";
  switch (item) {
    case "coconut":
      R("#7a4a2a", 15, y, 4, 4);
      R("#9a6a3a", 16, y, 2, 1);
      R("#3a2a2a", 16, y + 1, 1, 1);
      break;
    case "laptop":
      R("#9aa4b8", 14, y, 6, 4);
      R("#5bc8f0", 15, y + 1, 4, 2);
      R("#6a7488", 13, y + 4, 7, 1);
      break;
    case "coin":
      R("#f0c24a", 15, y + 1, 4, 4);
      R("#fff0a0", 16, y + 1, 1, 2);
      R("#b08a2a", 17, y + 2, 1, 2);
      break;
    case "pillow":
      R("#f2b8c6", 14, y, 6, 5);
      R("#fdf6ee", 15, y + 1, 3, 1);
      break;
    case "note":
      R("#fdf6ee", 15, y + 1, 4, 3);
      R("#e86a8a", 16, y + 2, 2, 1);
      break;
    case "clipboard":
      R("#8a6a4a", 14, y, 5, 6);
      R("#fdf6ee", 15, y + 1, 3, 4);
      R(LINE, 15, y + 2, 3, 1);
      R(LINE, 15, y + 4, 2, 1);
      R("#9aa4b8", 15, y - 1, 3, 1);
      break;
    case "letter":
      R("#fdf6ee", 14, y + 1, 6, 4);
      R("#c8a888", 14, y + 1, 6, 1);
      R("#c8a888", 16, y + 2, 2, 1);
      R("#d8323f", 16, y + 3, 2, 1);
      break;
    case "telescope":
      R("#3f6a9a", 14, y + 1, 3, 2);
      R("#5b8def", 16, y, 3, 2);
      R("#f0c24a", 18, y - 1, 2, 2);
      R("#8a5a34", 15, y + 3, 1, 3);
      break;
    case "ticket":
      R("#ffd45a", 14, y + 1, 6, 3);
      R("#d8323f", 16, y + 1, 1, 3);
      break;
    case "lightstick":
      R("#3a3a4a", 16, y + 2, 1, 4);
      R("#e8799e", 15, y - 2, 3, 4);
      R("#ffd0e0", 16, y - 1, 1, 2);
      break;
    case "mug":
      R("#fdf6ee", 15, y + 1, 3, 4);
      R("#fdf6ee", 18, y + 2, 1, 2);
      R("#8a5a34", 15, y + 1, 3, 1);
      R(WHITE, 16, y - 1, 1, 1);
      break;
    case "zzz":
      R("#cfe8ff", 16, 0, 3, 1);
      R("#cfe8ff", 17, 1, 1, 1);
      R("#cfe8ff", 16, 2, 3, 1);
      break;
    case "snowglobe":
      // 노엘이 섬을 들여다보는 스노우볼
      R("#e8f6ff", 15, y - 1, 3, 1);
      R("#bfe3ff", 14, y, 5, 4);
      R(WHITE, 15, y, 1, 1);
      R("#3f9a6c", 16, y + 1, 2, 2);
      R("#f3f3fd", 15, y + 3, 3, 1);
      R("#8a5a34", 14, y + 4, 5, 1);
      break;
    case "magnifier":
      R("#8a5a34", 15, y + 3, 1, 3);
      R("#f0c24a", 14, y - 1, 4, 4);
      R("#cfe8ff", 15, y, 2, 2);
      break;
  }
}

/* ---------------- 합성 ---------------- */

const layerCache = new Map<string, HTMLCanvasElement>();
function layer(key: string, draw: (R: RectFn) => void) {
  let c = layerCache.get(key);
  if (!c) {
    if (layerCache.size > 4000) layerCache.clear();
    c = art.mk(CHAR_W, CHAR_H, draw) as HTMLCanvasElement;
    layerCache.set(key, c);
  }
  return c;
}

export type CharOpts = { blink?: boolean; item?: NpcItem };

/** 레이어 7장(뒤 → 앞). 모두 같은 크기·같은 좌표라 그대로 겹치면 된다. */
export function charLayers(S: CharSpec, frame: Frame = 0, opts: CharOpts = {}) {
  const P = pose(frame);
  const f = frame;
  const layers = [
    layer(`ba|${S.acc}|${f}`, (R) => drawBackAcc(R, S.acc, P)),
    layer(`bh|${S.hairStyle}|${S.hair}|${f}`, (R) => drawBackHair(R, S.hairStyle, S.hair, P)),
    layer(`b|${S.skin}|${S.pants}|${f}`, (R) => drawBase(R, S.skin, S.pants, P)),
    layer(`o|${S.outfit}|${S.outfitColor}|${S.accent}|${f}`, (R) => drawOutfit(R, S.outfit, S.outfitColor, S.accent, P)),
    layer(`f|${S.face}|${S.eye ?? ""}|${opts.blink ? 1 : 0}|${f}`, (R) => drawFace(R, S.face, P, !!opts.blink, S.eye)),
    layer(`fh|${S.hairStyle}|${S.hair}|${f}`, (R) => drawFrontHair(R, S.hairStyle, S.hair, P)),
    layer(`fa|${S.acc}|${S.accColor}|${S.glasses ? 1 : 0}|${S.hatStar ? 1 : 0}|${f}`, (R) =>
      drawFrontAcc(R, S.acc, S.accColor, P, !!S.glasses, !!S.hatStar),
    ),
  ];
  const item = opts.item;
  if (item) layers.push(layer(`i|${item}|${f}`, (R) => drawItem(R, item, P)));
  return layers;
}

/** 레이어를 겹쳐 외곽선을 두른 캐릭터 한 장 */
export function drawCharacter(S: CharSpec, frame: Frame = 0, opts: CharOpts = {}): HTMLCanvasElement {
  const layers = charLayers(S, frame, opts);
  return art.outline(
    art.mk(CHAR_W, CHAR_H, (_R: RectFn, ctx: CanvasRenderingContext2D) => {
      for (const l of layers) ctx.drawImage(l, 0, 0);
    }),
    OUTLINE,
  );
}

/** 생김새 번호(look)로 그린 주민 */
export function drawLook(look: number, frame: Frame = 0) {
  return drawCharacter(specFromParts(decodeLook(look)), frame);
}

/* ---------------- 섬지기 (섬마다 한 명): 주민과 같은 몸에 섬 컨셉 파츠 ---------------- */

type NpcSpec = Omit<CharSpec, "pants"> & { item: NpcItem };

const NPC_LOOKS: Record<string, NpcSpec> = {
  muindo: { skin: "#d9a47a", hair: "#6b4226", hairStyle: 0, face: 1, outfit: 5, outfitColor: "#e8a04a", accent: CREAM, acc: 4, accColor: GREEN, item: "coconut" },
  bappeu: { skin: "#fbd5b0", hair: "#2a2230", hairStyle: 3, face: 2, outfit: 6, outfitColor: "#3a3a4a", accent: "#5b8def", acc: 0, accColor: RED, glasses: true, item: "laptop" },
  doneops: { skin: "#ffe6cf", hair: "#a8683a", hairStyle: 4, face: 6, outfit: 5, outfitColor: "#9fd36a", accent: CREAM, acc: 4, accColor: GOLD, item: "coin" },
  annaga: { skin: "#ffe6cf", hair: "#e8799e", hairStyle: 1, face: 0, outfit: 4, outfitColor: "#f2b8c6", accent: CREAM, acc: 3, accColor: "#fdf6ee", item: "pillow" },
  sosim: { skin: "#ffe6cf", hair: "#e2b558", hairStyle: 4, face: 5, outfit: 2, outfitColor: CREAM, accent: "#5bb5c9", acc: 5, accColor: "#e86a8a", item: "note" },
  kkadarop: { skin: "#fbd5b0", hair: "#2a2230", hairStyle: 2, face: 2, outfit: 6, outfitColor: "#7a5ab8", accent: CREAM, acc: 0, accColor: RED, glasses: true, item: "clipboard" },
  motij: { skin: "#eebd92", hair: "#4a6fc2", hairStyle: 7, face: 6, outfit: 6, outfitColor: "#3f6a9a", accent: "#9a3a5a", acc: 4, accColor: "#9a3a5a", item: "letter" },
  baraman: { skin: "#ffe6cf", hair: "#9a7ad8", hairStyle: 1, face: 0, outfit: 6, outfitColor: "#2a3a6a", accent: GOLD, acc: 7, accColor: GOLD, item: "telescope" },
  sseom: { skin: "#fbd5b0", hair: "#f08a5d", hairStyle: 4, face: 7, outfit: 1, outfitColor: RED, accent: CREAM, acc: 2, accColor: RED, item: "ticket" },
  choeae: { skin: "#ffe6cf", hair: "#c2413b", hairStyle: 7, face: 1, outfit: 8, outfitColor: "#f2b8c6", accent: RED, acc: 5, accColor: "#e86a8a", item: "lightstick" },
  honja: { skin: "#eebd92", hair: "#2f8a6a", hairStyle: 5, face: 1, outfit: 7, outfitColor: "#8a6a4a", accent: CREAM, acc: 4, accColor: "#f08a3c", item: "mug" },
  gwichan: { skin: "#fbd5b0", hair: "#cfc8dc", hairStyle: 6, face: 3, outfit: 5, outfitColor: "#5a4a6a", accent: CREAM, acc: 3, accColor: "#5b8def", item: "zzz" },
  moreu: { skin: "#ffe6cf", hair: "#6b4226", hairStyle: 3, face: 4, outfit: 6, outfitColor: "#8a6a4a", accent: CREAM, acc: 4, accColor: RED, item: "magnifier" },
};

/** 섬지기. blink면 눈을 감는다. 정해 둔 생김새가 없는 섬은 섬 이름으로 정해지는 주민 생김새를 쓴다. */
export function drawNpc(room: string, blink: boolean) {
  const spec = NPC_LOOKS[room];
  if (!spec) return drawCharacter(specFromParts(decodeLook(room.length * 977)), 0, { blink });
  const { item, ...look } = spec;
  return drawCharacter({ ...look, pants: PANTS[0] }, 0, { blink, item });
}

/* ---------------- 노엘 (크리스마스섬 섬지기): 같은 몸에 노엘의 금발·금빛 눈·별 달린 산타 모자·빨간 털옷·스노우볼 ---------------- */

const NOEL: CharSpec = {
  skin: "#ffe6cf",
  hair: "#ffd45a",
  hairStyle: 0,
  face: 1,
  eye: "#f0b020",
  outfit: 1,
  outfitColor: "#c9343f",
  accent: CREAM,
  acc: 1,
  accColor: RED,
  hatStar: true,
  pants: PANTS[0],
};

export function drawNoel(blink: boolean) {
  return drawCharacter(NOEL, 0, { blink, item: "snowglobe" });
}
