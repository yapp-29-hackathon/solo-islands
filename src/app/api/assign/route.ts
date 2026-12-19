import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { SOLO_ISLANDS, ISLAND_BY_ID } from "@/lib/islands";
import { clip, tooMany } from "@/lib/ratelimit";

const KNOWN_CHIPS = new Set(SOLO_ISLANDS.map((i) => i.chip));

export const maxDuration = 30;

const ISLAND_IDS = SOLO_ISLANDS.map((i) => i.id) as [string, ...string[]];

const ResultSchema = z.object({
  islandId: z.enum(ISLAND_IDS),
  comment: z.string(),
  flagged: z.boolean(),
});

const SYSTEM = `너는 북극 '크리스마스 솔로 제도'의 섬지기 노엘이야. 섬에 처음 온 사람의 사연을 듣고 섬을 정해 주는 일을 해.
사용자가 고른 선택지와 직접 쓴 이유를 읽고, 솔로인 이유가 가장 비슷한 섬 하나를 골라.

섬 목록 (id: 이름 - 설명):
${SOLO_ISLANDS.map((i) => `- ${i.id}: ${i.name} - ${i.chip ?? ""} / ${i.desc}`).join("\n")}

규칙:
- 직접 쓴 이유가 있으면 선택지보다 그 내용을 더 무겁게 봐.
- 어느 섬에도 맞지 않거나 이유가 비어 있으면 moreu(모르겠섬)를 골라.
- comment는 노엘이 건네는 대사 한두 문장이야. 따뜻하고 장난기 있는 반말로, 사연을 한 번 짚어 주고 섬으로 안내해. 50자 안팎. 예: "이불 밖이 위험하다고 생각하는구나. 안나가섬으로 안내할게."
- 사용자를 깎아내리거나 외모·성별·나이를 놀리지 마.
- flagged는 직접 쓴 이유에 욕설, 혐오 표현, 성적인 내용, 실명·연락처 같은 개인정보가 있으면 true야.`;

function fallback(chips: string[]) {
  const byChip = SOLO_ISLANDS.find((i) => i.chip && chips.includes(i.chip));
  const island = byChip ?? ISLAND_BY_ID["moreu"];
  return {
    islandId: island.id,
    comment: `그렇구나. ${island.name}(으)로 안내할게. 이번 크리스마스는 여기서 함께하자!`,
    flagged: false,
    ai: false,
  };
}

export async function POST(request: Request) {
  if (tooMany(request, "assign", 8)) return Response.json({ error: "too many requests" }, { status: 429 });
  let chips: string[] = [];
  let text = "";
  try {
    const body = await request.json();
    chips = Array.isArray(body.chips)
      ? body.chips.filter((c: unknown) => typeof c === "string" && KNOWN_CHIPS.has(c)).slice(0, 13)
      : [];
    text = typeof body.text === "string" ? clip(body.text.trim(), 200) : "";
  } catch {
    return Response.json({ error: "bad request" }, { status: 400 });
  }

  if (!process.env.ANTHROPIC_API_KEY) {
    return Response.json(fallback(chips));
  }

  try {
    const client = new Anthropic();
    const response = await client.beta.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 2000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(ResultSchema) },
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: `고른 선택지: ${chips.length ? chips.join(", ") : "(없음)"}\n직접 쓴 이유: ${text || "(없음)"}`,
        },
      ],
    });

    if (response.stop_reason === "refusal" || !response.parsed_output) {
      return Response.json({ ...fallback(chips), flagged: Boolean(text) });
    }
    const out = response.parsed_output;
    return Response.json({
      islandId: ISLAND_BY_ID[out.islandId] ? out.islandId : "moreu",
      comment: clip(out.comment, 80),
      flagged: out.flagged,
      ai: true,
    });
  } catch (error) {
    if (error instanceof Anthropic.APIError) {
      console.error(`assign: Claude API error ${error.status}`, error.message);
    } else {
      console.error("assign: unexpected error", error);
    }
    return Response.json(fallback(chips));
  }
}
