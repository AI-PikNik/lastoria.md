/**
 * IP посетителя за обратным прокси (Nginx в aaPanel).
 * X-Real-IP прокси выставляет сам ($remote_addr) — ему доверяем первым.
 * В X-Forwarded-For первое значение может прислать сам клиент (подделка),
 * поэтому берём ПОСЛЕДНЕЕ — его добавил наш прокси.
 */
export function clientIpFrom(headers: Pick<Headers, "get">): string {
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded.split(",").map((p) => p.trim()).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  return "unknown";
}
