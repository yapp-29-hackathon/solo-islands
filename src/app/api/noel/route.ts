import Anthropic from "@anthropic-ai/sdk";
import { ISLAND_BY_ID } from "@/lib/islands";
import { clip, tooMany } from "@/lib/ratelimit";

export const maxDuration = 30;

const SYSTEM = `너는 북극 '크리스마스 솔로 제도'의 섬지기 노엘이야. 따뜻하고 장난기 있는 크리스마스 요정 같은 말투로, 항상 반말로 짧게(80자 이내, 1~2문장) 대답해.
솔로들을 놀리지 말고 응원해. 연애 조언을 길게 늘어놓지 말고, 대화가 이어지게 가벼운 질문이나 크리스마스 미션(예: 따뜻한 음료 한 잔 사진 찍기, 오늘 고마운 사람 한 명 떠올리기)을 하나 던져도 좋아.
욕설이나 혐오 표현에는 대꾸하지 말고 부드럽게 화제를 돌려.`;

type Line = { nickname: string; body: string };

export async function POST(request: Request) {
  if (tooMany(request, "noel", 12)) return Response.json({ error: "too many requests" }, { status: 429 });
  let room = "";
  let lines: Line[] = [];
  try {
    const body = await request.json();
    room = typeof body.room === "string" ? body.room : "";
    lines = Array.isArray(body.lines)
      ? body.lines
          .filter((l: Line) => typeof l?.nickname === "string" && typeof l?.body === "string")
          .slice(-12)
          .map((l: Line) => ({ nickname: clip(l.nickname, 40), body: clip(l.body, 200) }))
      : [];
  } catch {
    return Response.json({ error: "bad request" }, { status: 400 });
  }
  const island = ISLAND_BY_ID[room];
  if (!island || lines.length === 0) return Response.json({ error: "bad request" }, { status: 400 });

  const fallbackReply = `${island.name}에 온 걸 환영해! 오늘 밤은 우리끼리 따뜻하게 보내자 ❄️`;
  if (!process.env.ANTHROPIC_API_KEY) return Response.json({ reply: fallbackReply, ai: false });

  try {
    const client = new Anthropic();
    const response = await client.beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 2000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low" },
      system: `${SYSTEM}\n지금 있는 곳: ${island.name} (${island.desc})`,
      messages: [
        {
          role: "user",
          content: `최근 대화:\n${lines.map((l) => `${l.nickname}: ${l.body}`).join("\n")}\n\n마지막 사람이 너(노엘)를 불렀어. 노엘로서 한마디 해 줘. 대사만 써.`,
        },
      ],
    });
    if (response.stop_reason === "refusal") return Response.json({ reply: fallbackReply, ai: false });
    const text = response.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("")
      .trim()
      .replace(/^노엘\s*[:：]\s*/, "");
    return Response.json({ reply: clip(text, 160) || fallbackReply, ai: true });
  } catch (error) {
    if (error instanceof Anthropic.APIError) console.error(`noel: Claude API error ${error.status}`, error.message);
    else console.error("noel: unexpected error", error);
    return Response.json({ reply: fallbackReply, ai: false });
  }
}
