/** 인스턴스 안에서만 세는 간단한 호출 제한 (IP당 분당 횟수). 서버리스라 완벽하진 않지만 연타는 막는다. */
const hits = new Map<string, number[]>();

export function tooMany(request: Request, name: string, perMinute: number) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const key = `${name}:${ip}`;
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < 60_000);
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > perMinute;
}

/** 이모지를 중간에서 자르지 않고 글자 수로 자르기 */
export function clip(s: string, n: number) {
  return Array.from(s).slice(0, n).join("");
}
