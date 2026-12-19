"use client";
/* eslint-disable @next/next/no-img-element -- 캔버스로 그린 픽셀 그림을 data URL로 보여 준다 */

import { useMemo, useState } from "react";
import {
  ACCS,
  FACES,
  HAIR_COLORS,
  HAIR_COLOR_NAMES,
  HAIR_STYLES,
  OUTFITS,
  PALETTE,
  PALETTE_NAMES,
  PANTS,
  SKINS,
  decodeLook,
  encodeLook,
  randomLook,
  stepPart,
  type LookParts,
} from "@/lib/look";
import { drawCharacter, specFromParts } from "./character";

type Tab = "hair" | "face" | "outfit" | "acc" | "color";
const TABS: { id: Tab; label: string; part: keyof LookParts; names: string[] }[] = [
  { id: "hair", label: "헤어", part: "hairStyle", names: HAIR_STYLES },
  { id: "face", label: "표정", part: "face", names: FACES },
  { id: "outfit", label: "의상", part: "outfit", names: OUTFITS },
  { id: "acc", label: "소품", part: "acc", names: ACCS },
  { id: "color", label: "색상", part: "outfitColor", names: PALETTE_NAMES },
];

/** 탭마다 함께 고르는 색 */
const COLOR_ROWS: Record<Tab, { part: keyof LookParts; label: string; colors: string[]; names?: string[] }[]> = {
  hair: [{ part: "hairColor", label: "머리 색", colors: HAIR_COLORS, names: HAIR_COLOR_NAMES }],
  face: [{ part: "skin", label: "피부", colors: SKINS }],
  outfit: [
    { part: "outfitColor", label: "옷 색", colors: PALETTE, names: PALETTE_NAMES },
    { part: "accent", label: "무늬 색", colors: PALETTE, names: PALETTE_NAMES },
  ],
  acc: [{ part: "accColor", label: "소품 색", colors: PALETTE, names: PALETTE_NAMES }],
  color: [
    { part: "hairColor", label: "머리 색", colors: HAIR_COLORS, names: HAIR_COLOR_NAMES },
    { part: "skin", label: "피부", colors: SKINS },
    { part: "outfitColor", label: "옷 색", colors: PALETTE, names: PALETTE_NAMES },
    { part: "accent", label: "무늬 색", colors: PALETTE, names: PALETTE_NAMES },
    { part: "accColor", label: "소품 색", colors: PALETTE, names: PALETTE_NAMES },
    { part: "pants", label: "바지", colors: PANTS },
  ],
};

const src = (p: LookParts) => drawCharacter(specFromParts(p)).toDataURL();

/** 캐릭터 꾸미기: 같은 몸에 헤어·표정·의상·소품·색만 갈아 끼운다 */
export default function LookPicker({
  look,
  onSave,
  onClose,
}: {
  look: number;
  onSave: (look: number) => void;
  onClose: () => void;
}) {
  const [parts, setParts] = useState<LookParts>(() => decodeLook(look));
  const [tab, setTab] = useState<Tab>("hair");
  const cur = TABS.find((t) => t.id === tab)!;

  const preview = useMemo(() => src(parts), [parts]);
  // 파츠 후보는 지금 모습에서 그 파츠 하나만 바꾼 그림으로 보여 준다
  const options = useMemo(
    () => (tab === "color" ? [] : cur.names.map((name, i) => ({ name, i, src: src({ ...parts, [cur.part]: i }) }))),
    [parts, tab, cur],
  );

  return (
    <div data-ui className="look-picker" role="dialog" aria-label="캐릭터 꾸미기">
      <div className="look-title">🧥 캐릭터 꾸미기</div>

      <div className="look-stage">
        <button className="look-arrow" aria-label={`이전 ${cur.label}`} onClick={() => setParts(stepPart(parts, cur.part, -1))}>
          ◀
        </button>
        <img className="look-preview" alt="지금 꾸민 캐릭터" src={preview} draggable={false} />
        <button className="look-arrow" aria-label={`다음 ${cur.label}`} onClick={() => setParts(stepPart(parts, cur.part, 1))}>
          ▶
        </button>
      </div>

      <div className="look-tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={t.id === tab} className={`look-tab ${t.id === tab ? "on" : ""}`} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      {options.length > 0 && (
        <div className="look-grid">
          {options.map((o) => (
            <button
              key={o.i}
              className={`look-opt ${parts[cur.part] === o.i ? "on" : ""}`}
              aria-label={o.name}
              title={o.name}
              onClick={() => setParts({ ...parts, [cur.part]: o.i })}
            >
              <img alt="" src={o.src} draggable={false} />
              <span>{o.name}</span>
            </button>
          ))}
        </div>
      )}

      {COLOR_ROWS[tab].map((row) => (
        <div key={row.part} className="look-colors">
          <span className="look-colors-label">{row.label}</span>
          {row.colors.map((c, i) => (
            <button
              key={c}
              className={`look-swatch ${parts[row.part] === i ? "on" : ""}`}
              style={{ background: c }}
              aria-label={`${row.label} ${row.names?.[i] ?? i + 1}`}
              title={row.names?.[i]}
              onClick={() => setParts({ ...parts, [row.part]: i })}
            />
          ))}
        </div>
      ))}

      <div className="look-actions">
        <button className="hud-btn" onClick={() => setParts(decodeLook(randomLook()))}>
          🎲 랜덤
        </button>
        <div className="look-actions-end">
          <button className="hud-btn" onClick={onClose}>
            닫기
          </button>
          <button className="hud-btn look-save" onClick={() => onSave(encodeLook(parts))}>
            저장
          </button>
        </div>
      </div>
      <p className="look-note">이름 앞 점의 색이 내 섬의 색이에요.</p>
    </div>
  );
}
