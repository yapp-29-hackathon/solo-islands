/**
 * 대피소(광장)에 쓰는 픽셀 그림. 그림 파일 없이 사각형만으로 그린다.
 * 소품은 data URL SVG로, 섬 바닥은 <svg> 안에 넣을 사각형 문자열로 돌려준다.
 */

class Pixels {
  private out: string[] = [];
  r(x: number, y: number, w: number, h: number, c: string) {
    if (w > 0 && h > 0) this.out.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`);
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
    p.r(x, y, 1, 1, k % 4 === 0 ? "#ffe9a6" : "#dbe8ff");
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
