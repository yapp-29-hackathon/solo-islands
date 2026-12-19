import * as art from "@/lib/teamArt";

/**
 * 대피소(광장)에 쓰는 픽셀 그림. 그림 파일 없이 사각형만으로 그린다.
 * 소품은 data URL SVG로, 섬 바닥은 <svg> 안에 넣을 사각형 문자열로 돌려준다.
 */

class Pixels {
  private out: string[] = [];
  private rects: [number, number, number, number, string][] = [];
  r(x: number, y: number, w: number, h: number, c: string) {
    if (w > 0 && h > 0) {
      this.out.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`);
      this.rects.push([x, y, w, h, c]);
    }
  }
  /** 팀 그림과 같은 어두운 외곽선을 두른 스프라이트로 만든다 (브라우저에서만) */
  outlined(w: number, h: number): Sprite {
    const c = art.outline(
      art.mk(w, h, (R: (c: string, x: number, y: number, w: number, h: number) => void) => {
        for (const [x, y, rw, rh, col] of this.rects) R(col, x, y, rw, rh);
      }),
    );
    return { src: c.toDataURL(), w: c.width, h: c.height };
  }
  /** 사각형 말고 다른 조각(클래스가 붙은 사각형 등)을 그대로 넣는다 */
  raw(svg: string) {
    this.out.push(svg);
  }
  inner() {
    return this.out.join("");
  }
  url(w: number, h: number) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges">${this.inner()}</svg>`;
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  }
}

export type Sprite = { src: string; w: number; h: number };

const INK = "#0b1230";
const SNOW = "#ffffff";
const SNOW_SHADE = "#d5e3f7";
const WOOD = "#a8683a";
const WOOD_DARK = "#8f5530";
const WOOD_DEEP = "#4a2a18";
const GOLD = "#e8b94a";
const RED = "#c8402f";
const LIGHT = "#ffe08a";

function pine(p: Pixels, cx: number, tiers: [number, number, number][]) {
  for (const [y0, rows, maxHalf] of tiers) {
    for (let i = 0; i < rows; i++) {
      const half = Math.max(1, Math.round(((i + 1) / rows) * maxHalf));
      const y = y0 + i;
      p.r(cx - half, y, half * 2 + 1, 1, i === rows - 1 ? "#14553a" : "#1f7a4d");
      if (i < rows - 1) p.r(cx - half, y, Math.max(1, half - 1), 1, "#2f9a62");
      // 가지 위에 쌓인 눈
      if (i === 0) p.r(cx - half, y, half * 2 + 1, 1, SNOW);
      if (i === 1) p.r(cx - half, y, half + 1, 1, SNOW);
      if (i === 2 && rows > 4) p.r(cx - half, y, 2, 1, SNOW);
    }
  }
}

function makeTree(): Sprite {
  const p = new Pixels();
  p.r(6, 17, 3, 4, "#6b4226");
  p.r(4, 20, 7, 1, SNOW_SHADE);
  pine(p, 7, [
    [1, 5, 3],
    [5, 6, 5],
    [10, 8, 7],
  ]);
  p.r(7, 0, 1, 1, SNOW);
  return { src: p.url(15, 21), w: 15, h: 21 };
}

function makeBigTree(): Sprite {
  const p = new Pixels();
  const cx = 13;
  p.r(cx - 2, 33, 5, 5, "#6b4226");
  p.r(cx - 5, 37, 11, 1, SNOW_SHADE);
  pine(p, cx, [
    [4, 6, 4],
    [9, 7, 7],
    [15, 8, 10],
    [22, 11, 13],
  ]);
  // 별
  p.r(cx, 0, 1, 5, GOLD);
  p.r(cx - 2, 2, 5, 1, GOLD);
  p.r(cx - 1, 1, 3, 3, "#ffe9a6");
  // 장식 볼과 전구 줄
  const balls: [number, number, string][] = [
    [cx - 2, 8, RED],
    [cx + 2, 12, GOLD],
    [cx - 4, 14, "#7dd3fc"],
    [cx + 5, 19, RED],
    [cx - 6, 20, GOLD],
    [cx, 18, "#f9a8d4"],
    [cx - 9, 28, RED],
    [cx - 2, 26, "#7dd3fc"],
    [cx + 4, 28, GOLD],
    [cx + 9, 30, "#f9a8d4"],
    [cx - 5, 31, GOLD],
    [cx + 1, 31, RED],
  ];
  for (const [x, y, c] of balls) {
    p.r(x, y, 2, 2, c);
    p.r(x, y, 1, 1, SNOW);
  }
  return { src: p.url(27, 38), w: 27, h: 38 };
}

function makeCabin(): Sprite {
  const p = new Pixels();
  // 굴뚝과 연기
  p.r(21, 2, 4, 7, "#8a4a3a");
  p.r(20, 1, 6, 1, SNOW);
  p.r(23, 2, 2, 7, "#6f382c");
  // 지붕: 아래로 갈수록 넓어진다
  for (let i = 0; i < 9; i++) {
    const half = 5 + Math.round(i * 1.25);
    const y = 4 + i;
    p.r(16 - half, y, half * 2, 1, i === 8 ? "#8f2a20" : RED);
    if (i < 2) p.r(16 - half, y, half * 2, 1, SNOW);
    else {
      p.r(16 - half, y, 2, 1, SNOW);
      p.r(16 + half - 2, y, 2, 1, SNOW);
    }
    if (i === 2) p.r(16 - half + 3, y, half, 1, SNOW);
  }
  // 통나무 벽
  for (let y = 13; y < 24; y++) p.r(4, y, 24, 1, (y - 13) % 3 === 2 ? WOOD_DARK : WOOD);
  p.r(4, 13, 1, 11, WOOD_DEEP);
  p.r(27, 13, 1, 11, WOOD_DEEP);
  // 문
  p.r(14, 16, 5, 8, WOOD_DEEP);
  p.r(15, 17, 3, 7, "#6b3d22");
  p.r(17, 20, 1, 1, GOLD);
  // 창문
  for (const x of [6, 21]) {
    p.r(x - 1, 15, 7, 7, WOOD_DEEP);
    p.r(x, 16, 5, 5, LIGHT);
    p.r(x + 2, 16, 1, 5, WOOD_DEEP);
    p.r(x, 18, 5, 1, WOOD_DEEP);
    p.r(x - 1, 14, 7, 1, SNOW);
  }
  p.r(2, 24, 28, 1, SNOW_SHADE);
  return { src: p.url(32, 25), w: 32, h: 25 };
}

function makeLamp(): Sprite {
  const p = new Pixels();
  p.r(1, 0, 5, 1, SNOW);
  p.r(1, 1, 5, 1, INK);
  p.r(1, 2, 5, 4, INK);
  p.r(2, 2, 3, 4, LIGHT);
  p.r(3, 3, 1, 2, "#fff6c9");
  p.r(1, 6, 5, 1, INK);
  p.r(3, 7, 1, 10, "#2b2f4a");
  p.r(2, 17, 3, 1, INK);
  return { src: p.url(7, 18), w: 7, h: 18 };
}

function makeFire(frame: 0 | 1): Sprite {
  const p = new Pixels();
  p.r(0, 9, 2, 2, "#9aa3b5");
  p.r(10, 9, 2, 2, "#9aa3b5");
  p.r(1, 8, 10, 2, "#6b4226");
  p.r(2, 10, 8, 1, WOOD_DEEP);
  const o = frame ? 1 : 0;
  p.r(4, 3 + o, 4, 5 - o, "#f08a2a");
  p.r(5 - o, 1 + o, 2, 3, "#f08a2a");
  p.r(3, 5, 1, 3, "#f08a2a");
  p.r(8, 5 + o, 1, 3 - o, "#f08a2a");
  p.r(5, 4 + o, 2, 4 - o, "#ffd84a");
  p.r(5 + o, 6, 1, 2, "#fff6c9");
  return { src: p.url(12, 11), w: 12, h: 11 };
}

function makeSnowman(): Sprite {
  const p = new Pixels();
  p.r(3, 0, 4, 2, "#2b2f4a");
  p.r(2, 2, 6, 1, "#2b2f4a");
  p.r(3, 3, 4, 4, SNOW);
  p.r(2, 4, 6, 2, SNOW);
  p.r(3, 4, 1, 1, INK);
  p.r(6, 4, 1, 1, INK);
  p.r(4, 5, 2, 1, "#f08a2a");
  p.r(2, 7, 6, 1, RED);
  p.r(6, 8, 1, 2, RED);
  p.r(2, 8, 6, 6, SNOW);
  p.r(1, 9, 8, 4, SNOW);
  p.r(4, 9, 1, 1, INK);
  p.r(4, 11, 1, 1, INK);
  p.r(2, 13, 6, 1, SNOW_SHADE);
  p.r(7, 9, 2, 4, SNOW_SHADE);
  return { src: p.url(10, 14), w: 10, h: 14 };
}

function makeGift(box: string, lid: string): Sprite {
  const p = new Pixels();
  p.r(2, 0, 2, 1, GOLD);
  p.r(5, 0, 2, 1, GOLD);
  p.r(3, 1, 3, 1, GOLD);
  p.r(0, 2, 9, 2, lid);
  p.r(1, 4, 7, 5, box);
  p.r(4, 2, 1, 7, GOLD);
  p.r(1, 8, 7, 1, INK + "55");
  return { src: p.url(9, 9), w: 9, h: 9 };
}

/* ---------------- 섬마다 다른 랜드마크 ---------------- */

const PINK = "#f9a8d4";
const SKY = "#7dd3fc";
const SKIN = "#f6d2b0";
const HAIR = "#3b2a20";
const STONE = "#9aa3b5";

const LANDMARK_DRAW: Record<string, () => Sprite> = {
  // 무인도: 눈 맞은 야자수와 구조 깃발
  muindo() {
    const p = new Pixels();
    p.r(11, 12, 2, 15, "#8a5a3a");
    for (const y of [14, 18, 22]) p.r(11, y, 2, 1, WOOD_DEEP);
    p.r(10, 4, 4, 2, "#2f9a62");
    p.r(8, 6, 8, 2, "#2f9a62");
    p.r(5, 8, 14, 2, "#1f7a4d");
    p.r(3, 10, 4, 2, "#1f7a4d");
    p.r(17, 10, 4, 2, "#1f7a4d");
    p.r(2, 12, 2, 2, "#14553a");
    p.r(20, 12, 2, 2, "#14553a");
    p.r(10, 4, 4, 1, SNOW);
    p.r(6, 8, 5, 1, SNOW);
    p.r(14, 8, 4, 1, SNOW);
    p.r(10, 10, 2, 2, WOOD_DEEP);
    p.r(13, 10, 2, 2, WOOD_DEEP);
    p.r(19, 16, 1, 11, INK);
    p.r(20, 16, 5, 4, RED);
    p.r(22, 17, 1, 2, SNOW);
    p.r(8, 27, 9, 1, SNOW_SHADE);
    return p.outlined(26, 28);
  },
  // 바쁘섬: 밤늦게까지 불 켜진 사무실
  bappeu() {
    const p = new Pixels();
    p.r(9, 0, 1, 3, INK);
    p.r(9, 0, 1, 1, RED);
    p.r(1, 3, 18, 1, SNOW);
    p.r(2, 4, 16, 27, "#51607f");
    p.r(15, 4, 3, 27, "#3f4c68");
    for (let i = 0; i < 6; i++)
      for (let c = 0; c < 3; c++) p.r(4 + c * 4, 6 + i * 4, 3, 2, (i * 3 + c) % 4 !== 1 ? LIGHT : "#2b3350");
    p.r(8, 28, 4, 3, INK);
    p.r(0, 31, 20, 1, SNOW_SHADE);
    return p.outlined(20, 32);
  },
  // 돈없섬: 금이 간 텅 빈 돼지 저금통
  doneops() {
    const p = new Pixels();
    const body = "#f4a6c0";
    const dark = "#e58aa8";
    p.r(6, 2, 3, 3, dark);
    p.r(6, 4, 10, 1, body);
    p.r(4, 5, 14, 9, body);
    p.r(3, 7, 16, 5, body);
    p.r(18, 8, 3, 4, dark);
    p.r(20, 9, 1, 1, INK);
    p.r(15, 7, 1, 1, INK);
    p.r(6, 14, 2, 3, dark);
    p.r(13, 14, 2, 3, dark);
    p.r(9, 4, 4, 1, INK);
    p.r(2, 8, 1, 2, dark);
    p.r(10, 6, 1, 2, "#c96a8c");
    p.r(11, 8, 1, 2, "#c96a8c");
    p.r(10, 10, 1, 2, "#c96a8c");
    p.r(5, 9, 3, 2, SNOW);
    p.r(3, 17, 16, 1, SNOW_SHADE);
    return p.outlined(22, 18);
  },
  // 안나가섬: 이불 밖은 위험해
  annaga() {
    const p = new Pixels();
    const quilt = "#7d8fe0";
    p.r(12, 1, 3, 1, SNOW);
    p.r(13, 2, 1, 1, SNOW);
    p.r(12, 3, 3, 1, SNOW);
    p.r(17, 0, 2, 1, SNOW);
    p.r(17, 1, 1, 1, SNOW);
    p.r(1, 4, 3, 12, WOOD_DEEP);
    p.r(1, 13, 24, 3, WOOD);
    p.r(2, 16, 2, 3, WOOD_DEEP);
    p.r(22, 16, 2, 3, WOOD_DEEP);
    p.r(4, 11, 20, 2, SNOW);
    p.r(4, 8, 5, 3, SNOW);
    p.r(6, 6, 3, 3, SKIN);
    p.r(6, 5, 3, 1, HAIR);
    p.r(10, 6, 11, 1, quilt);
    p.r(9, 7, 15, 6, quilt);
    p.r(9, 7, 15, 1, "#a3b1f2");
    for (const [x, y] of [[12, 9], [16, 10], [19, 8], [21, 11], [14, 11]]) p.r(x, y, 1, 1, SNOW);
    p.r(24, 9, 1, 7, WOOD_DEEP);
    return p.outlined(26, 19);
  },
  // 소심하섬: 덤불 뒤에 숨어서 지켜보는 눈
  sosim() {
    const p = new Pixels();
    p.r(6, 4, 10, 2, "#1f7a4d");
    p.r(3, 6, 16, 9, "#1f7a4d");
    p.r(1, 9, 20, 5, "#1f7a4d");
    p.r(4, 7, 6, 2, "#2f9a62");
    p.r(6, 3, 10, 2, SNOW);
    p.r(3, 5, 5, 1, SNOW);
    p.r(14, 5, 5, 1, SNOW);
    p.r(8, 9, 2, 2, SNOW);
    p.r(12, 9, 2, 2, SNOW);
    p.r(9, 10, 1, 1, INK);
    p.r(13, 10, 1, 1, INK);
    p.r(7, 12, 1, 1, PINK);
    p.r(15, 12, 1, 1, PINK);
    p.r(2, 15, 18, 1, SNOW_SHADE);
    return p.outlined(22, 16);
  },
  // 까다롭섬: 통과하기 어려운 조건표
  kkadarop() {
    const p = new Pixels();
    p.r(3, 19, 2, 7, WOOD_DEEP);
    p.r(13, 19, 2, 7, WOOD_DEEP);
    p.r(0, 1, 18, 19, WOOD_DEEP);
    p.r(1, 2, 16, 17, "#fff4dc");
    p.r(1, 0, 16, 1, SNOW);
    for (let i = 0; i < 4; i++) {
      const y = 4 + i * 4;
      p.r(3, y, 2, 2, i === 3 ? "#35a873" : RED);
      p.r(7, y, 8, 1, "#8a8f9f");
      p.r(7, y + 1, 5, 1, "#b7bbc7");
    }
    return p.outlined(18, 26);
  },
  // 못잊섬: 부치지 못한 편지가 쌓인 우체통
  motij() {
    const p = new Pixels();
    p.r(8, 12, 2, 12, WOOD_DEEP);
    p.r(4, 1, 10, 1, SNOW);
    p.r(4, 2, 10, 1, RED);
    p.r(3, 3, 12, 9, RED);
    p.r(3, 10, 12, 2, "#8f2a20");
    p.r(5, 6, 8, 1, INK);
    p.r(6, 4, 4, 2, SNOW);
    p.r(15, 4, 1, 5, GOLD);
    p.r(15, 4, 2, 2, GOLD);
    p.r(1, 21, 6, 3, SNOW);
    p.r(3, 22, 1, 1, RED);
    p.r(11, 20, 6, 3, "#fff4dc");
    p.r(13, 21, 1, 1, RED);
    p.r(10, 23, 8, 1, SNOW_SHADE);
    return p.outlined(18, 24);
  },
  // 바라만보섬: 멀리서 바라만 보는 등대
  baraman() {
    const p = new Pixels();
    p.r(8, 0, 2, 1, SNOW);
    p.r(7, 1, 4, 2, RED);
    p.r(5, 3, 8, 2, RED);
    p.r(6, 5, 6, 4, LIGHT);
    p.r(6, 5, 1, 4, INK);
    p.r(11, 5, 1, 4, INK);
    p.r(12, 6, 6, 2, "rgba(255,246,201,0.55)");
    p.r(0, 6, 6, 2, "rgba(255,246,201,0.55)");
    p.r(4, 9, 10, 1, INK);
    for (let i = 0; i < 20; i++) {
      const half = 3 + Math.floor(i / 7);
      p.r(9 - half, 10 + i, half * 2, 1, Math.floor(i / 5) % 2 ? RED : SNOW);
    }
    p.r(8, 27, 2, 3, WOOD_DEEP);
    p.r(3, 30, 12, 3, STONE);
    p.r(2, 33, 14, 1, SNOW_SHADE);
    return p.outlined(18, 34);
  },
  // 썸만타섬: 한쪽으로만 기운 시소
  sseom() {
    const p = new Pixels();
    p.r(4, 0, 1, 1, PINK);
    p.r(6, 0, 1, 1, PINK);
    p.r(4, 1, 3, 1, PINK);
    p.r(5, 2, 1, 1, PINK);
    p.r(21, 4, 1, 1, STONE);
    p.r(23, 4, 1, 1, STONE);
    p.r(21, 5, 3, 1, STONE);
    p.r(22, 6, 1, 1, STONE);
    for (let i = 0; i < 26; i++) p.r(1 + i, 4 + Math.round(i * 0.2), 1, 2, i % 6 === 5 ? WOOD_DARK : WOOD);
    p.r(2, 2, 1, 2, INK);
    p.r(25, 7, 1, 2, INK);
    p.r(13, 9, 2, 1, WOOD_DEEP);
    p.r(12, 10, 4, 1, WOOD_DEEP);
    p.r(11, 11, 6, 1, WOOD_DEEP);
    p.r(10, 12, 8, 1, WOOD_DEEP);
    p.r(8, 13, 12, 1, SNOW_SHADE);
    return p.outlined(28, 14);
  },
  // 최애있섬: 최애가 서는 무대와 응원봉
  choeae() {
    const p = new Pixels();
    p.r(2, 2, 26, 1, INK);
    p.r(2, 2, 1, 17, INK);
    p.r(27, 2, 1, 17, INK);
    p.r(2, 1, 26, 1, SNOW);
    [PINK, SKY, GOLD, "#c4b5fd"].forEach((c, i) => p.r(5 + i * 6, 3, 2, 2, c));
    p.r(6, 6, 18, 11, "#2b1f55");
    p.r(14, 8, 2, 7, GOLD);
    p.r(11, 10, 8, 2, GOLD);
    p.r(13, 9, 4, 4, "#ffe9a6");
    p.r(1, 18, 28, 4, "#4a3585");
    p.r(1, 22, 28, 2, "#2b1f55");
    for (let x = 3; x < 28; x += 4) p.r(x, 22, 1, 1, GOLD);
    [PINK, SKY, GOLD].forEach((c, i) => {
      const x = 6 + i * 9;
      p.r(x, 26, 1, 2, SNOW);
      p.r(x - 1, 24, 3, 2, c);
    });
    return p.outlined(30, 28);
  },
  // 혼자좋섬: 혼자서도 충분한 캠핑
  honja() {
    const p = new Pixels();
    p.r(11, 1, 1, 2, INK);
    for (let i = 0; i < 12; i++) {
      const half = i + 1;
      p.r(11 - half, 3 + i, half * 2, 1, i < 2 ? SNOW : "#f08a2a");
      if (i >= 2) p.r(11 - half, 3 + i, 2, 1, "#ffb25c");
    }
    for (let i = 5; i < 12; i++) {
      const half = Math.floor((i - 4) / 2) + 1;
      p.r(11 - half, 3 + i, half * 2, 1, "#6b3d22");
    }
    p.r(0, 15, 23, 1, SNOW_SHADE);
    p.r(26, 7, 1, 5, "#3b6fd1");
    p.r(22, 11, 5, 1, "#3b6fd1");
    p.r(22, 12, 1, 4, INK);
    p.r(26, 12, 1, 4, INK);
    p.r(19, 13, 2, 2, SNOW);
    p.r(19, 11, 1, 1, "rgba(255,255,255,0.6)");
    return p.outlined(28, 16);
  },
  // 귀찮섬: 일어나기 귀찮은 소파
  gwichan() {
    const p = new Pixels();
    p.r(19, 0, 3, 1, SNOW);
    p.r(20, 1, 1, 1, SNOW);
    p.r(19, 2, 3, 1, SNOW);
    p.r(2, 3, 20, 1, SNOW);
    p.r(2, 4, 20, 6, "#8b6fd6");
    p.r(0, 7, 3, 7, "#7559c2");
    p.r(21, 7, 3, 7, "#7559c2");
    p.r(3, 10, 18, 4, "#a58cf0");
    p.r(6, 8, 11, 2, "#86efac");
    p.r(17, 7, 3, 3, SKIN);
    p.r(17, 6, 3, 1, HAIR);
    p.r(2, 14, 2, 2, WOOD_DEEP);
    p.r(20, 14, 2, 2, WOOD_DEEP);
    p.r(8, 15, 3, 1, INK);
    return p.outlined(24, 16);
  },
  // 모르겠섬: 아무도 답을 모르는 물음표 동상
  moreu() {
    const p = new Pixels();
    p.r(4, 1, 8, 1, SNOW);
    p.r(4, 2, 8, 3, GOLD);
    p.r(3, 4, 3, 4, GOLD);
    p.r(10, 4, 3, 6, GOLD);
    p.r(7, 9, 5, 2, GOLD);
    p.r(6, 11, 3, 4, GOLD);
    p.r(6, 17, 3, 3, GOLD);
    p.r(5, 2, 5, 1, "#ffe9a6");
    p.r(2, 20, 12, 1, "#c3cad8");
    p.r(3, 21, 10, 4, STONE);
    p.r(2, 25, 12, 1, SNOW_SHADE);
    return p.outlined(16, 26);
  },
};

const landmarkCache = new Map<string, Sprite>();
/** 섬의 테마 조형물. 없는 섬(크리스마스섬)은 null. */
export function landmarkSprite(islandId: string): Sprite | null {
  const draw = LANDMARK_DRAW[islandId];
  if (!draw) return null;
  if (!landmarkCache.has(islandId)) landmarkCache.set(islandId, draw());
  return landmarkCache.get(islandId)!;
}

function makePenguin(): Sprite {
  const p = new Pixels();
  const body = "#1b2340";
  p.r(3, 0, 4, 3, body);
  p.r(2, 2, 6, 9, body);
  p.r(1, 4, 1, 4, body);
  p.r(8, 4, 1, 4, body);
  p.r(3, 4, 4, 6, SNOW);
  p.r(5, 1, 1, 1, SNOW);
  p.r(7, 2, 2, 1, "#f08a2a");
  p.r(3, 11, 2, 1, "#f08a2a");
  p.r(6, 11, 2, 1, "#f08a2a");
  p.r(2, 0, 3, 1, RED);
  p.r(1, 0, 1, 1, SNOW);
  return { src: p.url(10, 12), w: 10, h: 12 };
}

/** 산타가 모는 썰매. 뒷자리 승객 옷은 가는 섬의 색이다. */
const sleighCache = new Map<string, Sprite>();
export function sleighSprite(passenger: string): Sprite {
  const hit = sleighCache.get(passenger);
  if (hit) return hit;
  const p = new Pixels();
  const BROWN = "#8a5a3a";
  const SKIN = "#f6d2b0";
  // 순록
  p.r(30, 8, 10, 4, BROWN);
  p.r(29, 8, 1, 2, "#fff4dc");
  for (const [x, h] of [[31, 4], [33, 3], [37, 3], [39, 4]]) p.r(x, 12, 1, h, WOOD_DEEP);
  p.r(39, 5, 2, 4, BROWN);
  p.r(40, 3, 4, 3, BROWN);
  p.r(42, 4, 1, 1, INK);
  p.r(44, 4, 1, 1, RED);
  p.r(40, 0, 1, 3, "#c9a36a");
  p.r(42, 1, 1, 2, "#c9a36a");
  p.r(39, 1, 1, 1, "#c9a36a");
  p.r(43, 0, 1, 1, "#c9a36a");
  p.r(38, 7, 3, 1, RED);
  // 고삐
  p.r(21, 9, 9, 1, GOLD);
  // 선물 자루, 승객, 산타
  p.r(3, 3, 4, 5, WOOD_DARK);
  p.r(4, 2, 2, 1, WOOD_DEEP);
  p.r(8, 2, 4, 1, "#3b2a20");
  p.r(8, 3, 4, 3, SKIN);
  p.r(10, 4, 1, 1, INK);
  p.r(8, 6, 4, 2, passenger);
  p.r(14, 0, 4, 2, RED);
  p.r(13, 0, 1, 1, SNOW);
  p.r(14, 2, 4, 1, SNOW);
  p.r(14, 3, 4, 2, SKIN);
  p.r(16, 3, 1, 1, INK);
  p.r(15, 5, 3, 1, SNOW);
  p.r(14, 6, 4, 2, RED);
  // 썰매
  p.r(3, 8, 18, 5, RED);
  p.r(2, 6, 2, 4, RED);
  p.r(20, 6, 2, 4, RED);
  p.r(21, 5, 2, 1, RED);
  p.r(3, 8, 18, 1, GOLD);
  p.r(3, 12, 18, 1, "#8f2a20");
  p.r(7, 13, 1, 2, GOLD);
  p.r(17, 13, 1, 2, GOLD);
  p.r(3, 15, 20, 1, GOLD);
  p.r(23, 13, 1, 2, GOLD);
  const sprite = { src: p.url(46, 16), w: 46, h: 16 };
  sleighCache.set(passenger, sprite);
  return sprite;
}

export const SPRITES = {
  tree: makeTree(),
  bigTree: makeBigTree(),
  cabin: makeCabin(),
  lamp: makeLamp(),
  fire: [makeFire(0), makeFire(1)] as const,
  snowman: makeSnowman(),
  penguin: makePenguin(),
  giftRed: makeGift(RED, "#e25a3f"),
  giftBlue: makeGift("#3b6fd1", "#6f9cf0"),
};

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** 광장 전체를 덮는 격자 크기. 화면 비율에 맞춰 잡아 픽셀이 정사각형에 가깝게 보이게 한다. */
export function groundGrid(aspect: number) {
  if (aspect >= 1) return { w: 240, h: 135 };
  const w = 132;
  return { w, h: Math.min(320, Math.round(w / Math.max(aspect, 0.4))) };
}

/**
 * 광장 바닥 그림: 얼음 조각이 떠 있는 바다, 절벽이 있는 눈 덮인 섬, 발자국 길, 선착장.
 * floor는 걸어 다닐 수 있는 타원(화면 비율 기준)이고, 섬은 언제나 그 타원보다 조금 넓다.
 */
export function groundRects(
  seed: number,
  accent: string,
  floor: { cx: number; cy: number; rx: number; ry: number },
  grid: { w: number; h: number },
) {
  const W = grid.w;
  const H = grid.h;
  const p = new Pixels();
  const rand = rng(seed);
  const cx = floor.cx * W;
  const cy = floor.cy * H;
  const rx = floor.rx * W;
  const ry = floor.ry * H;
  const s1 = rand() * 6.28;
  const s2 = rand() * 6.28;
  const s3 = rand() * 6.28;
  const inside = (x: number, y: number) => {
    const dx = (x + 0.5 - cx) / rx;
    const dy = (y + 0.5 - cy) / ry;
    const a = Math.atan2(dy, dx);
    const wob = 1.05 + 0.05 * Math.sin(3 * a + s1) + 0.035 * Math.sin(5 * a + s2) + 0.02 * Math.sin(9 * a + s3);
    return dx * dx + dy * dy <= wob * wob;
  };

  // 열마다 섬의 위·아래 끝
  const top: number[] = new Array(W).fill(-1);
  const bottom: number[] = new Array(W).fill(-1);
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) {
      if (inside(x, y)) {
        if (top[x] < 0) top[x] = y;
        bottom[x] = y;
      }
    }
  }

  // 밤하늘의 별과 수평선 너머 작은 섬
  for (let k = 0; k < 46; k++) {
    const x = Math.floor(rand() * W);
    const y = 12 + Math.floor(rand() * (H * 0.36));
    if (k % 3 === 0) {
      // 몇몇 별은 반짝인다
      p.raw(
        `<rect class="tw" style="animation-delay:${(k % 7) * 0.45}s" x="${x}" y="${y}" width="1" height="1" fill="#ffe9a6"/>`,
      );
    } else p.r(x, y, 1, 1, "#dbe8ff");
    if (k % 9 === 0) {
      p.r(x - 1, y, 3, 1, "#dbe8ff");
      p.r(x, y - 1, 1, 3, "#dbe8ff");
    }
  }
  const horizon = Math.round(H * 0.52);
  for (const [ix, iw] of [
    [18, 22],
    [196, 26],
  ]) {
    p.r(ix, horizon - 2, iw, 2, "#dfeaf9");
    p.r(ix + 3, horizon - 3, iw - 6, 1, SNOW);
    p.r(ix + 1, horizon, iw - 2, 1, "#5d4334");
    for (const tx of [ix + 5, ix + iw - 8]) {
      p.r(tx, horizon - 5, 3, 2, "#1f7a4d");
      p.r(tx + 1, horizon - 7, 1, 2, "#1f7a4d");
      p.r(tx + 1, horizon - 8, 1, 1, SNOW);
    }
  }

  // 바다: 잔물결과 얼음 조각
  for (let k = 0; k < 70; k++) {
    const x = Math.floor(rand() * W);
    const y = Math.floor(H * 0.5 + rand() * H * 0.5);
    p.r(x, y, 3 + Math.floor(rand() * 4), 1, "#2a56a6");
  }
  for (let k = 0; k < 16; k++) {
    const w = 4 + Math.floor(rand() * 7);
    const x = Math.floor(rand() * (W - w));
    const y = Math.floor(H * 0.52 + rand() * H * 0.45);
    let clear = true;
    for (let i = -2; i < w + 2 && clear; i++) {
      const xx = Math.min(W - 1, Math.max(0, x + i));
      if (top[xx] >= 0 && y >= top[xx] - 3 && y <= bottom[xx] + 12) clear = false;
    }
    if (!clear) continue;
    p.r(x, y, w, 2, "#eaf3ff");
    p.r(x + 1, y - 1, w - 2, 1, SNOW);
    p.r(x, y + 2, w, 1, "#8db8ea");
  }

  // 물에 비친 그림자 → 절벽 → 눈 덮인 윗면
  for (let x = 0; x < W; x++) {
    if (top[x] < 0) continue;
    const b = bottom[x];
    p.r(x, b + 8, 1, 3, "rgba(6,12,44,0.45)");
    const rock = x % 7 === 3 || x % 11 === 6;
    p.r(x, b + 1, 1, 2, accent);
    p.r(x, b + 3, 1, 3, rock ? "#6a4c3c" : "#86624c");
    p.r(x, b + 6, 1, 2, rock ? "#4d3629" : "#5d4334");
    p.r(x, top[x], 1, b - top[x] + 1, "#f4f8ff");
    p.r(x, top[x], 1, 1, SNOW);
    p.r(x, b - 1, 1, 2, SNOW_SHADE);
  }
  // 눈밭 무늬
  for (let k = 0; k < 90; k++) {
    const x = Math.floor(cx - rx + rand() * rx * 2);
    const y = Math.floor(cy - ry + rand() * ry * 2);
    if (x < 1 || x >= W - 2 || top[x] < 0) continue;
    if (y > top[x] + 2 && y < bottom[x] - 3) p.r(x, y, 2 + Math.floor(rand() * 2), 1, k % 3 ? "#e3edfb" : SNOW);
  }

  // 선착장과 발자국 길
  const dx0 = Math.round(cx) - 6;
  const dockTop = bottom[Math.round(cx)] - 3;
  for (let y = Math.round(cy + ry * 0.15); y < dockTop; y += 3) {
    const off = ((y / 3) | 0) % 2 ? 2 : -1;
    p.r(Math.round(cx) + off, y, 2, 1, "#d9cbb4");
  }
  for (let y = dockTop; y < dockTop + 17 && y < H; y++) {
    p.r(dx0, y, 12, 1, (y - dockTop) % 3 === 2 ? WOOD_DARK : WOOD);
  }
  for (const x of [dx0 - 1, dx0 + 11]) {
    for (const y of [dockTop, dockTop + 8, dockTop + 15]) {
      if (y + 3 >= H) continue;
      p.r(x, y, 2, 4, WOOD_DEEP);
      p.r(x, y - 1, 2, 1, SNOW);
    }
  }
  return p.inner();
}

/* ---------------- 팀 그림(teamArt)으로 만든 스프라이트 ---------------- */

const teamCache = new Map<string, Sprite>();
function fromCanvas(key: string, make: () => HTMLCanvasElement): Sprite {
  let hit = teamCache.get(key);
  if (!hit) {
    const c = make();
    hit = { src: c.toDataURL(), w: c.width, h: c.height };
    teamCache.set(key, hit);
  }
  return hit;
}

/* ---------------- 주민 캐릭터 (머리가 큰 2등신) ---------------- */

type RectFn = (c: string, x: number, y: number, w?: number, h?: number) => void;

function shade(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v + amt)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

const C_SKIN = ["#ffe6cf", "#fbd5b0", "#eebd92", "#cf9568", "#96623f"];
const C_HAIR = ["#3b2b33", "#6b4226", "#a8683a", "#e2b558", "#f08a5d", "#e8799e", "#9a7ad8", "#4a6fc2", "#2f8a6a", "#cfc8dc", "#c2413b"];
const C_EYE = ["#5a3b8c", "#2f6fb5", "#2f8a5a", "#9a5a2a", "#c2413b", "#3a3f5a"];
const C_COAT = ["#fdf6ee", "#d8323f", "#3f6a9a", "#2a7458", "#e8a04a", "#f2b8c6", "#7a5ab8", "#8a6a4a", "#3a3a4a", "#5bb5c9", "#f0d36a", "#9fd36a"];
const C_SCARF = ["#d8323f", "#2a7458", "#ffd45a", "#5b8def", "#ffffff", "#e86a8a", "#7a5ab8", "#f08a3c", "#5bc8c0", "#9a3a5a"];
const C_ACC = ["#d8323f", "#2a7458", "#ffd45a", "#fdf6ee", "#e86a8a", "#5b8def"];
const C_PANTS = ["#3a3a5a", "#4a3a2a", "#2a3a4a", "#5a4a6a"];
const LINE = "#2b2140";

/** 번호 하나로 정해지는 생김새. 머리 모양이 보이도록 모자는 셋 중 하나만 쓴다. */
function chibiLook(seed: number) {
  const r = art.rng(seed + 17);
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  return {
    skin: pick(C_SKIN),
    hair: pick(C_HAIR),
    /** 0 짧은 머리, 1 긴 머리, 2 단발, 3 양갈래, 4 옆으로 묶은 머리, 5 당고머리 */
    hairStyle: Math.floor(r() * 6),
    /** 0 가르마 없는 앞머리, 1 가운데 가르마, 2 한쪽으로 넘긴 앞머리 */
    bangs: Math.floor(r() * 3),
    eye: pick(C_EYE),
    /** 0 없음, 1 비니, 2 산타 모자, 3 귀마개, 4 루돌프 뿔, 5 리본 */
    hat: r() < 0.62 ? 0 : 1 + Math.floor(r() * 5),
    acc: pick(C_ACC),
    /** 0 패딩, 1 후드티, 2 스웨터, 3 단추 코트, 4 망토, 5 털 달린 재킷 */
    outfit: Math.floor(r() * 6),
    coat: pick(C_COAT),
    trim: pick(C_COAT),
    scarf: pick(C_SCARF),
    pants: pick(C_PANTS),
    glasses: r() < 0.12,
  };
}

type ChibiLook = ReturnType<typeof chibiLook>;

/** 생김새를 직접 받아 그린다. blink면 눈을 감고, item이 있으면 오른손에 든다 (섬지기용). */
function drawChibiLook(L: ChibiLook, frame: 0 | 1 | 2, opts: { blink?: boolean; item?: NpcItem } = {}) {
  const coat = L.coat;
  const scarf = L.scarf === coat ? shade(coat, -60) : L.scarf;
  const trim = L.trim === coat ? "#fdf6ee" : L.trim;
  return art.outline(
    art.mk(20, 25, (R: RectFn) => {
      const bob = frame === 1 ? 1 : 0;
      const hy = 3 + bob; // 머리 맨 위
      const hairD = shade(L.hair, -28);

      // 뒷머리
      if (L.hairStyle === 1) {
        R(L.hair, 1, hy + 4, 18, 13);
        R(hairD, 1, hy + 15, 3, 2);
        R(hairD, 16, hy + 15, 3, 2);
      }
      if (L.hairStyle === 2) R(L.hair, 1, hy + 4, 18, 10);
      if (L.hairStyle === 3) {
        R(L.hair, 0, hy + 3, 3, 10);
        R(L.hair, 17, hy + 3, 3, 10);
        R(hairD, 0, hy + 11, 2, 2);
        R(hairD, 18, hy + 11, 2, 2);
        R(L.acc, 1, hy + 2, 2, 2);
        R(L.acc, 17, hy + 2, 2, 2);
      }
      if (L.hairStyle === 4) {
        R(L.hair, 16, hy + 1, 4, 9);
        R(hairD, 18, hy + 8, 2, 3);
        R(L.acc, 16, hy + 2, 2, 2);
      }
      if (L.hairStyle === 5) {
        R(L.hair, 2, hy - 2, 4, 4);
        R(L.hair, 14, hy - 2, 4, 4);
        R(shade(L.hair, 30), 3, hy - 2, 2, 1);
        R(shade(L.hair, 30), 15, hy - 2, 2, 1);
      }

      // 머리
      R(L.hair, 4, hy, 12, 1);
      R(L.hair, 3, hy + 1, 14, 1);
      R(L.hair, 2, hy + 2, 16, 9);
      R(L.hair, 3, hy + 11, 14, 1);
      R(shade(L.hair, 34), 6, hy + 1, 5, 1);
      R(shade(L.hair, 34), 5, hy + 2, 2, 1);

      // 얼굴
      R(L.skin, 4, hy + 5, 12, 6);
      R(L.skin, 3, hy + 6, 14, 4);
      R(L.skin, 4, hy + 11, 12, 1);
      R(L.skin, 6, hy + 12, 8, 1);
      // 앞머리
      if (L.bangs === 0) {
        R(L.hair, 4, hy + 5, 12, 1);
        R(L.hair, 4, hy + 6, 2, 1);
        R(L.hair, 8, hy + 6, 1, 1);
        R(L.hair, 11, hy + 6, 1, 1);
        R(L.hair, 14, hy + 6, 2, 1);
      } else if (L.bangs === 1) {
        R(L.hair, 4, hy + 5, 5, 1);
        R(L.hair, 11, hy + 5, 5, 1);
        R(L.hair, 4, hy + 6, 3, 1);
        R(L.hair, 13, hy + 6, 3, 1);
      } else {
        R(L.hair, 4, hy + 5, 10, 1);
        R(L.hair, 4, hy + 6, 6, 1);
        R(L.hair, 4, hy + 7, 2, 1);
      }
      // 옆머리
      R(L.hair, 3, hy + 6, 1, 4);
      R(L.hair, 16, hy + 6, 1, 4);

      // 큰 눈: 위는 짙은 눈꺼풀, 아래는 눈동자 색, 왼쪽 위에 반짝임
      for (const ex of [6, 12]) {
        if (opts.blink) {
          R(LINE, ex, hy + 9, 2, 1);
          continue;
        }
        R(LINE, ex, hy + 7, 2, 1);
        R(L.eye, ex, hy + 8, 2, 2);
        R(shade(L.eye, 60), ex, hy + 9, 2, 1);
        R("#ffffff", ex, hy + 8, 1, 1);
      }
      R("#ff9aa8", 4, hy + 10, 2, 1);
      R("#ff9aa8", 14, hy + 10, 2, 1);
      R("#c0605a", 9, hy + 11, 2, 1);
      if (L.glasses) {
        R(LINE, 5, hy + 6, 4, 1);
        R(LINE, 11, hy + 6, 4, 1);
        R(LINE, 5, hy + 10, 4, 1);
        R(LINE, 11, hy + 10, 4, 1);
        R(LINE, 5, hy + 7, 1, 3);
        R(LINE, 14, hy + 7, 1, 3);
        R(LINE, 9, hy + 8, 2, 1);
      }

      // 모자
      if (L.hat === 1) {
        R(L.acc, 4, hy - 1, 12, 1);
        R(L.acc, 3, hy, 14, 3);
        R(shade(L.acc, -45), 2, hy + 3, 16, 2);
        R(shade(L.acc, 40), 5, hy, 4, 1);
        R("#ffffff", 8, hy - 3, 4, 2);
      } else if (L.hat === 2) {
        R("#d8323f", 4, hy - 1, 12, 1);
        R("#d8323f", 3, hy, 14, 3);
        R("#d8323f", 9, hy - 3, 8, 2);
        R("#e8605f", 5, hy, 5, 1);
        R("#ffffff", 16, hy - 3, 3, 3);
        R("#ffffff", 2, hy + 3, 16, 2);
      } else if (L.hat === 3) {
        R("#3a2f3a", 4, hy - 1, 12, 1);
        R(L.acc, 0, hy + 5, 3, 5);
        R(L.acc, 17, hy + 5, 3, 5);
        R(shade(L.acc, 40), 0, hy + 5, 2, 2);
      } else if (L.hat === 4) {
        for (const [ax, dir] of [[4, -1], [15, 1]] as const) {
          R("#8a5a34", ax, hy - 3, 1, 4);
          R("#8a5a34", ax + dir, hy - 3, 1, 1);
          R("#8a5a34", ax - dir, hy - 2, 1, 1);
        }
        R("#d8323f", 3, hy + 1, 14, 1);
      } else if (L.hat === 5) {
        R(L.acc, 6, hy - 2, 3, 3);
        R(L.acc, 11, hy - 2, 3, 3);
        R(shade(L.acc, -45), 9, hy - 1, 2, 2);
      }

      const top = 16 + bob;
      const dark = shade(coat, -32);
      const armL = frame === 1 ? 1 : 0;
      const armR = frame === 2 ? 1 : 0;
      // 몸통과 팔 (망토는 팔을 덮는다)
      if (L.outfit === 4) {
        R(coat, 4, top + 1, 12, 6 - bob);
        R(coat, 3, 21, 14, 2);
        R(dark, 3, 22, 14, 1);
        R(trim, 9, top + 2, 2, 1);
        R(L.skin, 5, top + 5 + armL, 2, 1);
        R(L.skin, 13, top + 5 + armR, 2, 1);
      } else {
        R(coat, 6, top + 1, 8, 6 - bob);
        R(coat, 5, 21, 10, 2);
        R(dark, 5, 22, 10, 1);
        R(coat, 4, top + 1 + armL, 2, 3);
        R(coat, 14, top + 1 + armR, 2, 3);
        R(L.skin, 4, top + 4 + armL, 2, 1);
        R(L.skin, 14, top + 4 + armR, 2, 1);
      }
      if (L.outfit === 0) {
        // 패딩: 가로 누빔 줄
        R(dark, 6, top + 3, 8, 1);
        R(dark, 5, 20, 10, 1);
        R(dark, 4, top + 2 + armL, 2, 1);
        R(dark, 14, top + 2 + armR, 2, 1);
        R(dark, 9, top + 1, 1, 6 - bob);
      } else if (L.outfit === 1) {
        // 후드티: 주머니와 끈
        R(dark, 7, 20, 6, 2);
        R("#fdf6ee", 8, top + 2, 1, 2);
        R("#fdf6ee", 11, top + 2, 1, 2);
      } else if (L.outfit === 2) {
        // 스웨터: 다른 색 줄무늬와 눈꽃 점
        R(trim, 5, top + 3, 10, 2);
        R("#ffffff", 7, top + 3, 1, 1);
        R("#ffffff", 10, top + 4, 1, 1);
        R("#ffffff", 12, top + 3, 1, 1);
        R(trim, 4, top + 3 + armL, 2, 1);
        R(trim, 14, top + 3 + armR, 2, 1);
      } else if (L.outfit === 3) {
        // 단추 코트: 허리띠와 금색 단추 두 줄
        R(dark, 6, top + 4, 8, 1);
        for (const y of [top + 2, 21]) {
          R("#f0c24a", 8, y, 1, 1);
          R("#f0c24a", 11, y, 1, 1);
        }
      } else if (L.outfit === 5) {
        // 털 달린 재킷: 밑단·가운데·소매 끝이 하얀 털
        R("#ffffff", 5, 22, 10, 1);
        R("#ffffff", 9, top + 2, 2, 5 - bob);
        R("#ffffff", 4, top + 3 + armL, 2, 1);
        R("#ffffff", 14, top + 3 + armR, 2, 1);
      }
      // 목도리
      R(scarf, 5, top, 10, 2);
      R(shade(scarf, -40), 5, top + 1, 10, 1);
      R(scarf, 12, top + 2, 2, 3);
      R(shade(scarf, -40), 12, top + 4, 2, 1);
      // 다리
      const l1 = frame === 1 ? 1 : 0;
      const l2 = frame === 2 ? 1 : 0;
      R(L.pants, 7, 23, 2, 2 - l1);
      R(L.pants, 11, 23, 2, 2 - l2);
      R("#3a2a2a", 7, 24 - l1, 2, 1);
      R("#3a2a2a", 11, 24 - l2, 2, 1);
      if (opts.item) drawItem(R, opts.item, top);
    }),
  );
}

/* ---------------- 주민: 크리스마스 니트를 입은 2등신 ---------------- */
// 큰 둥근 머리, 작은 네모 눈과 옅은 볼터치, 어글리 스웨터와 남색 바지·갈색 부츠

const H_SKIN = ["#ffe6cf", "#fbd5b0", "#eebd92", "#d9a47a"];
/** 갈색, 짙은 갈색, 검정, 금발, 은발, 적갈색, 남색, 주황 */
const H_HAIR = ["#6b4226", "#4a2f22", "#2a2230", "#f0cf6a", "#d8d8e2", "#b2472e", "#2f3d7a", "#e8843a"];
/** 빨강, 초록, 노랑, 남색, 크림 */
const H_KNIT = ["#d8323f", "#2f8a4a", "#f0c24a", "#2a3a6a", "#f4ead8"];
const H_PANTS = ["#2a3352", "#3a3a4a", "#33405e"];
const H_BOOT = "#6a4228";
const H_CREAM = "#f4ead8";

function holidayLook(seed: number) {
  const r = art.rng(seed + 29);
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const knit = pick(H_KNIT);
  return {
    skin: pick(H_SKIN),
    hair: pick(H_HAIR),
    /** 0 삐죽 짧은 머리, 1 단발, 2 긴 생머리, 3 옆으로 넘긴 머리, 4 단정한 짧은 머리, 5 긴 머리 옆 앞머리, 6 부스스한 머리, 7 올림머리 */
    hairStyle: Math.floor(r() * 8),
    /** 0 루돌프, 1 트리, 2 눈꽃, 3 줄무늬, 4 산타 옷, 5 하트 */
    sweater: Math.floor(r() * 6),
    knit,
    /** 무늬 색은 바탕과 다른 색 */
    accent: pick(H_KNIT.filter((c) => c !== knit)),
    pants: pick(H_PANTS),
    /** 0 없음, 1 산타 모자, 2 루돌프 뿔, 3 귀마개, 4 줄무늬 목도리 */
    acc: r() < 0.4 ? 0 : 1 + Math.floor(r() * 4),
    accColor: pick(["#d8323f", "#2f8a4a", "#f4ead8", "#f0c24a", "#e86a8a"]),
  };
}

/** frame: 0 서 있기, 1·2 걷기 */
function drawHoliday(seed: number, frame: 0 | 1 | 2) {
  const L = holidayLook(seed);
  return art.outline(
    art.mk(20, 25, (R: RectFn) => {
      const bob = frame === 1 ? 1 : 0;
      const hy = 2 + bob; // 머리 맨 위
      const hair = L.hair;
      const hairD = shade(hair, -30);
      const hairL = shade(hair, 36);
      const st = L.hairStyle;
      const longHair = st === 2 || st === 5;

      // 뒷머리 (몸보다 먼저 그려 몸 뒤로 간다)
      if (longHair) {
        R(hair, 1, hy + 3, 3, 14);
        R(hair, 16, hy + 3, 3, 14);
        R(hairD, 1, hy + 15, 2, 2);
        R(hairD, 17, hy + 15, 2, 2);
      }
      if (st === 1) {
        R(hair, 2, hy + 3, 2, 8);
        R(hair, 16, hy + 3, 2, 8);
        R(hairD, 2, hy + 10, 2, 1);
        R(hairD, 16, hy + 10, 2, 1);
      }

      // 머리통 (얼굴색)
      R(L.skin, 6, hy, 8, 1);
      R(L.skin, 4, hy + 1, 12, 1);
      R(L.skin, 3, hy + 2, 14, 8);
      R(L.skin, 4, hy + 10, 12, 1);
      R(L.skin, 6, hy + 11, 8, 1);

      // 머리카락 윗부분
      R(hair, 6, hy, 8, 1);
      R(hair, 4, hy + 1, 12, 1);
      R(hair, 3, hy + 2, 14, 3);
      R(hairL, 6, hy + 1, 4, 1);
      R(hairL, 5, hy + 2, 2, 1);
      // 앞머리
      if (st === 0 || st === 6) {
        R(hair, 4, hy + 5, 12, 1);
        for (const x of [4, 6, 9, 12, 15]) R(hair, x, hy + 6, 1, 1);
      } else if (st === 1) {
        R(hair, 4, hy + 5, 12, 2);
      } else if (st === 2) {
        R(hair, 4, hy + 5, 5, 1);
        R(hair, 11, hy + 5, 5, 1);
        R(hair, 4, hy + 6, 3, 1);
        R(hair, 13, hy + 6, 3, 1);
      } else if (st === 3) {
        R(hair, 4, hy + 5, 12, 1);
        R(hair, 4, hy + 6, 8, 1);
        R(hair, 4, hy + 7, 2, 1);
      } else if (st === 5) {
        R(hair, 4, hy + 5, 12, 1);
        R(hair, 4, hy + 6, 6, 1);
      } else {
        R(hair, 4, hy + 5, 12, 1);
        R(hair, 4, hy + 6, 1, 1);
        R(hair, 15, hy + 6, 1, 1);
      }
      // 옆머리
      const sideLen = longHair ? 9 : st === 1 ? 6 : 3;
      R(hair, 3, hy + 5, 1, sideLen);
      R(hair, 16, hy + 5, 1, sideLen);
      // 머리 모양마다 튀어나온 곳
      if ((st === 0 || st === 6) && L.acc !== 1) {
        for (const x of [5, 8, 11, 14]) R(hair, x, hy - 1, 1, 1);
      }
      if (st === 6) {
        R(hair, 2, hy + 3, 1, 1);
        R(hair, 17, hy + 3, 1, 1);
        R(hair, 2, hy + 6, 1, 1);
        R(hair, 17, hy + 6, 1, 1);
      }
      if (st === 7 && L.acc !== 1) {
        R(hair, 8, hy - 2, 4, 2);
        R(hairL, 9, hy - 2, 1, 1);
      }

      // 눈: 작은 네모, 위는 짙게. 볼터치는 옅게.
      for (const ex of [6, 12]) {
        R("#3b2418", ex, hy + 7, 2, 1);
        R("#7a4a2e", ex, hy + 8, 2, 1);
      }
      R("#f7b8b0", 4, hy + 9, 2, 1);
      R("#f7b8b0", 14, hy + 9, 2, 1);

      // 머리 소품
      if (L.acc === 1) {
        // 산타 모자: 오른쪽으로 꺾인 끝에 흰 방울
        R("#d8323f", 4, hy - 1, 11, 1);
        R("#d8323f", 3, hy, 14, 3);
        R("#d8323f", 12, hy - 2, 4, 1);
        R("#e8605f", 5, hy, 5, 1);
        R("#ffffff", 16, hy - 2, 2, 2);
        R("#ffffff", 2, hy + 3, 16, 2);
      } else if (L.acc === 2) {
        // 루돌프 뿔 머리띠
        const ant = "#8a5a34";
        R("#5a3a24", 3, hy + 2, 14, 1);
        R(ant, 5, hy - 1, 1, 3);
        R(ant, 4, hy - 2, 1, 1);
        R(ant, 6, hy - 2, 1, 1);
        R(ant, 14, hy - 1, 1, 3);
        R(ant, 13, hy - 2, 1, 1);
        R(ant, 15, hy - 2, 1, 1);
      } else if (L.acc === 3) {
        // 귀마개
        R("#4a4a5a", 6, hy - 1, 8, 1);
        R("#4a4a5a", 4, hy, 2, 1);
        R("#4a4a5a", 14, hy, 2, 1);
        R("#4a4a5a", 3, hy + 1, 1, 4);
        R("#4a4a5a", 16, hy + 1, 1, 4);
        R(L.accColor, 1, hy + 5, 3, 4);
        R(L.accColor, 16, hy + 5, 3, 4);
        R("#ffffff", 1, hy + 5, 1, 2);
        R("#ffffff", 18, hy + 5, 1, 2);
      }

      // 스웨터
      const top = 14 + bob;
      const knit = L.sweater === 4 ? "#d8323f" : L.knit;
      const acc = L.sweater === 4 ? "#ffffff" : L.accent;
      const dark = shade(knit, -38);
      const armL = frame === 1 ? 1 : 0;
      const armR = frame === 2 ? 1 : 0;
      R(knit, 5, top, 10, 21 - top);
      R(dark, 7, top, 6, 1); // 목둘레
      R(dark, 5, 20, 10, 1); // 고무단
      // 팔: 소매, 소매 끝, 손
      for (const [x, a] of [[3, armL], [15, armR]] as const) {
        R(knit, x, top + 1 + a, 2, 3);
        R(dark, x, top + 4 + a, 2, 1);
        R(L.skin, x, top + 5 + a, 2, 1);
      }
      const y0 = top + 1;
      if (L.sweater === 0) {
        // 루돌프: 뿔, 얼굴, 빨간 코
        const deer = knit === "#f4ead8" || knit === "#f0c24a" ? "#8a5a34" : "#c8955a";
        R(acc, 7, y0, 1, 1);
        R(acc, 12, y0, 1, 1);
        R(deer, 8, y0 + 1, 4, 2);
        R(deer, 9, y0 + 3, 2, 1);
        R("#ff3b3b", 9, y0 + 4, 2, 1);
        R(acc, 5, y0 + 2, 1, 1);
        R(acc, 14, y0 + 2, 1, 1);
      } else if (L.sweater === 1) {
        // 트리: 노란 별과 장식
        const tree = knit === "#2f8a4a" ? H_CREAM : "#2f8a4a";
        R("#ffd45a", 9, y0, 2, 1);
        R(tree, 9, y0 + 1, 2, 1);
        R(tree, 8, y0 + 2, 4, 1);
        R(tree, 7, y0 + 3, 6, 1);
        R("#8a5a34", 9, y0 + 4, 2, 1);
        R("#ff3b3b", 8, y0 + 2, 1, 1);
        R("#5b8def", 11, y0 + 3, 1, 1);
      } else if (L.sweater === 2) {
        // 눈꽃: 위아래 지그재그 띠와 가운데 눈꽃
        const flake = knit === H_CREAM ? "#2a3a6a" : "#ffffff";
        for (let x = 5; x < 15; x += 2) R(acc, x, y0, 1, 1);
        R(flake, 9, y0 + 1, 2, 3);
        R(flake, 8, y0 + 2, 4, 1);
        R(flake, 7, y0 + 1, 1, 1);
        R(flake, 12, y0 + 1, 1, 1);
        R(flake, 7, y0 + 3, 1, 1);
        R(flake, 12, y0 + 3, 1, 1);
        for (let x = 6; x < 15; x += 2) R(acc, x, y0 + 4, 1, 1);
      } else if (L.sweater === 3) {
        // 줄무늬: 몸통과 소매에 같은 줄
        const stripe2 = knit === H_CREAM ? "#2f8a4a" : H_CREAM;
        R(acc, 5, y0, 10, 1);
        R(stripe2, 5, y0 + 2, 10, 1);
        R(acc, 5, y0 + 4, 10, 1);
        R(acc, 3, top + 2 + armL, 2, 1);
        R(acc, 15, top + 2 + armR, 2, 1);
      } else if (L.sweater === 4) {
        // 산타 옷: 가운데 흰 털, 검은 허리띠와 금색 버클, 흰 밑단과 소매 끝
        R("#ffffff", 9, top, 2, 21 - top);
        R("#2b2140", 5, y0 + 3, 10, 1);
        R("#f0c24a", 9, y0 + 3, 2, 1);
        R("#ffffff", 5, 20, 10, 1);
        R("#ffffff", 3, top + 4 + armL, 2, 1);
        R("#ffffff", 15, top + 4 + armR, 2, 1);
      } else {
        // 하트 니트: 위아래 점 띠와 가운데 하트
        for (let x = 6; x < 15; x += 2) R(H_CREAM === knit ? "#d8323f" : H_CREAM, x, y0, 1, 1);
        R(acc, 7, y0 + 1, 2, 1);
        R(acc, 11, y0 + 1, 2, 1);
        R(acc, 7, y0 + 2, 6, 1);
        R(acc, 8, y0 + 3, 4, 1);
        R(acc, 9, y0 + 4, 2, 1);
      }
      if (L.acc === 4) {
        // 줄무늬 목도리: 목에 두르고 한쪽 끝이 늘어진다
        const sc = L.accColor === H_CREAM ? "#d8323f" : L.accColor;
        for (let x = 5; x < 15; x++) R(Math.floor(x / 2) % 2 ? sc : "#ffffff", x, top, 1, 2);
        for (let y = top + 2; y < top + 6; y++) R(y % 2 ? sc : "#ffffff", 12, y, 2, 1);
      }

      // 바지와 부츠. 걸을 때는 한쪽 발을 든다.
      const l1 = frame === 1 ? 1 : 0;
      const l2 = frame === 2 ? 1 : 0;
      R(L.pants, 6, 21, 8, 1);
      R(L.pants, 6, 22 - l1, 3, 1);
      R(L.pants, 11, 22 - l2, 3, 1);
      R(H_BOOT, 6, 23 - l1, 3, 1);
      R(H_BOOT, 5, 24 - l1, 4, 1);
      R(H_BOOT, 11, 23 - l2, 3, 1);
      R(H_BOOT, 11, 24 - l2, 4, 1);
    }),
  );
}

/* ---------------- 섬지기 (섬마다 한 명) ---------------- */

type NpcItem =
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
  | "magnifier";

/** 오른손(그림 오른쪽 아래)에 드는 작은 물건 */
function drawItem(R: RectFn, item: NpcItem, top: number) {
  const y = top + 2;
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
      R("#ffffff", 16, y - 1, 1, 1);
      break;
    case "zzz":
      R("#cfe8ff", 16, 0, 3, 1);
      R("#cfe8ff", 17, 1, 1, 1);
      R("#cfe8ff", 16, 2, 3, 1);
      break;
    case "magnifier":
      R("#8a5a34", 15, y + 3, 1, 3);
      R("#f0c24a", 14, y - 1, 4, 4);
      R("#cfe8ff", 15, y, 2, 2);
      break;
  }
}

type NpcLookSpec = Partial<ChibiLook> & { item: NpcItem; sleepy?: boolean };

/** 섬지기 생김새: 섬 컨셉이 보이게 옷·모자·들고 있는 물건을 정해 둔다 */
const NPC_LOOKS: Record<string, NpcLookSpec> = {
  muindo: { skin: "#cf9568", hair: "#6b4226", hairStyle: 0, outfit: 1, coat: "#e8a04a", scarf: "#2a7458", hat: 0, item: "coconut" },
  bappeu: { skin: "#fbd5b0", hair: "#3b2b33", hairStyle: 0, bangs: 2, outfit: 3, coat: "#3a3a4a", scarf: "#5b8def", glasses: true, hat: 0, item: "laptop" },
  doneops: { skin: "#ffe6cf", hair: "#a8683a", hairStyle: 5, outfit: 0, coat: "#9fd36a", scarf: "#f0d36a", hat: 1, acc: "#2a7458", item: "coin" },
  annaga: { skin: "#ffe6cf", hair: "#e8799e", hairStyle: 2, outfit: 4, coat: "#f2b8c6", trim: "#fdf6ee", scarf: "#ffffff", hat: 3, acc: "#fdf6ee", item: "pillow" },
  sosim: { skin: "#ffe6cf", hair: "#e2b558", hairStyle: 3, bangs: 0, outfit: 2, coat: "#fdf6ee", trim: "#5bb5c9", scarf: "#e86a8a", hat: 5, acc: "#e86a8a", item: "note" },
  kkadarop: { skin: "#fbd5b0", hair: "#3b2b33", hairStyle: 1, bangs: 1, outfit: 3, coat: "#7a5ab8", scarf: "#ffffff", glasses: true, hat: 0, item: "clipboard" },
  motij: { skin: "#eebd92", hair: "#4a6fc2", hairStyle: 4, outfit: 3, coat: "#3f6a9a", scarf: "#9a3a5a", hat: 1, acc: "#d8323f", item: "letter" },
  baraman: { skin: "#ffe6cf", hair: "#9a7ad8", hairStyle: 1, bangs: 2, outfit: 4, coat: "#2a3a6a", trim: "#f0d36a", scarf: "#f0d36a", hat: 0, item: "telescope" },
  sseom: { skin: "#fbd5b0", hair: "#f08a5d", hairStyle: 3, outfit: 5, coat: "#d8323f", scarf: "#ffd45a", hat: 4, item: "ticket" },
  choeae: { skin: "#ffe6cf", hair: "#c2413b", hairStyle: 4, outfit: 1, coat: "#f2b8c6", scarf: "#7a5ab8", hat: 5, acc: "#e86a8a", item: "lightstick" },
  honja: { skin: "#eebd92", hair: "#2f8a6a", hairStyle: 2, bangs: 1, outfit: 2, coat: "#8a6a4a", trim: "#fdf6ee", scarf: "#f08a3c", hat: 0, item: "mug" },
  gwichan: { skin: "#fbd5b0", hair: "#cfc8dc", hairStyle: 0, outfit: 0, coat: "#5a4a6a", scarf: "#5bc8c0", hat: 1, acc: "#5b8def", item: "zzz", sleepy: true },
  moreu: { skin: "#ffe6cf", hair: "#6b4226", hairStyle: 0, bangs: 2, outfit: 3, coat: "#8a6a4a", scarf: "#d8323f", hat: 0, item: "magnifier" },
};

function drawNpc(room: string, frame: 0 | 1 | 2) {
  const spec = NPC_LOOKS[room];
  const base = chibiLook(room.length * 977);
  if (!spec) return drawChibiLook(base, 0, { blink: frame === 2 });
  const { item, sleepy, ...look } = spec;
  return drawChibiLook({ ...base, trim: "#fdf6ee", glasses: false, ...look }, 0, { blink: sleepy || frame === 2, item });
}

/** 광장 그림. 소품·노엘은 팀원 버전과 같은 그림이고, 주민은 우리가 새로 그린 2등신 캐릭터다. 캔버스를 쓰므로 브라우저에서(렌더할 때) 불러야 한다. */
export const TEAM = {
  /** 주민: 생김새·옷·목도리는 번호마다 다르다. frame 0 서 있기, 1·2 걷기 */
  avatar: (seed: number, frame: 0 | 1 | 2) => fromCanvas(`holiday-${seed}-${frame}`, () => drawHoliday(seed, frame)),
  keeper: (frame: 0 | 1 | 2) => fromCanvas(`keeper-${frame}`, () => art.keeper(frame)),
  /** 크리스마스섬이 아닌 섬의 섬지기. frame 2면 눈을 깜빡인다 */
  npc: (room: string, frame: 0 | 1 | 2) => fromCanvas(`npc-${room}-${frame === 2 ? 2 : 0}`, () => drawNpc(room, frame)),
  seal: (frame: 0 | 1 | 2) => fromCanvas(`seal-${frame}`, () => art.seal(frame)),
  flame: (frame: number) =>
    fromCanvas(`flame-${frame % 3}`, () =>
      art.mk(12, 14, (R: (c: string, x: number, y: number, w?: number, h?: number) => void) =>
        art.drawFlame(R, 6, 12, frame % 3),
      ),
    ),
  pine: (seed: number, size: number) => fromCanvas(`pine-${seed}-${size}`, () => art.pine(seed, size)),
  bush: (seed: number) => fromCanvas(`bush-${seed}`, () => art.bush(seed)),
  lodge: () => fromCanvas("lodge", art.lodge),
  bigTree: () => fromCanvas("bigTree", art.bigTree),
  gifts: () => fromCanvas("gifts", art.gifts),
  lamp: () => fromCanvas("lamp", art.lamp),
  firePit: () => fromCanvas("firePit", art.firePit),
  logSeat: () => fromCanvas("logSeat", art.logSeat),
  snowman: () => fromCanvas("snowman", art.snowman),
  bench: () => fromCanvas("bench", art.bench),
  candyCane: () => fromCanvas("candyCane", art.candyCane),
  boat: () => fromCanvas("boat", art.boat),
  mailbox: () => fromCanvas("mailbox", art.mailbox),
  board: () => fromCanvas("board", art.board),
  booth: () => fromCanvas("booth", art.booth),
  fence: () => fromCanvas("fence", art.fence),
};
