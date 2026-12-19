import { autoBossKey, BOSSES, DIFFICULTIES, findBoss, isDifficulty, type Boss, type BossEvent, type Difficulty } from "@/data/bosses";
import type { BossState } from "./boss-plan";

/**
 * 이벤트 보스. 서버(동기화·공지 확인)와 화면(보스 목록·가격표)이 같이 쓴다.
 * - 자동 감지: src/data/bosses.ts에 없는 보스가 넥슨 스케줄러에 나오면 그 이름으로 보스를 만든다(가격은 몰라 0).
 * - 기간: 넥슨 이벤트 공지(notice-event)의 제목·본문에서 보스 이름을 찾아, 이름이 나온 공지 중 가장 늦게 끝나는 공지의 종료 시각을 쓴다.
 *   종료 시각이 지나면 보스 목록·가격표에서 뺀다. 이름이 나온 공지가 없으면 기간을 몰라 빼지 않는다.
 */

/** 서버가 화면에 보내는 이벤트 보스 한 줄(/api/bosses · /api/event-bosses). */
export type EventBossView = {
  key: string; name: string; auto: boolean; cycle: "weekly" | "monthly"; difficulties: string[];
  endsAt: number | null; title: string | null; url: string | null;
};

/** 이름 앞의 "시즌 보스"·"이벤트 보스"·[말머리]를 뺀 짧은 이름. */
export function eventShort(name: string) {
  const short = name.replace(/^\s*(?:\[[^\]]*\]\s*)?(?:(?:시즌|이벤트)\s*보스\s*)?/, "").trim();
  return short || name.trim();
}
/** 넥슨이 이 앱이 모르는 난이도 이름을 보내면 노멀로 본다. */
export const autoDifficulty = (value: string): Difficulty => isDifficulty(value) ? value : "normal";

/**
 * 보스 목록 = src/data/bosses.ts의 보스(이벤트 기간이 있으면 붙인다) + 자동 감지 보스.
 * 자동 감지 보스는 주간이면 시즌 보스처럼 12마리 제한 밖에 두고(가격을 몰라 수익에 넣지 않는다), 월간이면 월간 보스로 둔다.
 */
export function bossCatalog(events: EventBossView[]): Boss[] {
  const info = (event: EventBossView): BossEvent => ({ endsAt: event.endsAt, title: event.title, url: event.url });
  // 가격 등록 전에 자동 감지된 시즌 보스도 기존 공지 기간을 이어받는다.
  const byKey = new Map(events.map(event => [event.key, event]));
  const known = BOSSES.map(boss => { const event = byKey.get(boss.key); return event ? { ...boss, event: info(event) } : boss; });
  const auto = events.filter(event => event.auto && !findBoss(event.key)).map((event): Boss => {
    const seen = new Set(event.difficulties.map(autoDifficulty));
    const difficulties = DIFFICULTIES.filter(difficulty => seen.has(difficulty));
    return { key: event.key, name: event.name, short: eventShort(event.name), cycle: event.cycle === "monthly" ? "monthly" : "season", level: 0, maxParty: 6,
      levels: (difficulties.length ? difficulties : ["normal" as const]).map(difficulty => ({ difficulty, price: 0 })), auto: true, event: info(event),
      note: "넥슨 스케줄러에서 자동으로 찾은 보스라 결정석 가격을 모릅니다(수익 0으로 계산)." };
  });
  return [...known, ...auto];
}
export const findIn = (catalog: Boss[], key: string | null | undefined) => key ? catalog.find(boss => boss.key === key) : undefined;
/** 이벤트 기간이 지났는지. 기간을 모르면 지나지 않은 것으로 본다. */
export const eventEnded = (boss: Boss, now: number) => boss.event?.endsAt != null && boss.event.endsAt <= now;
/**
 * 결정석 가격표에 보일 보스. src/data/bosses.ts의 보스는 시즌 보스(메이린)까지 모두 남기고,
 * 자동 감지 보스는 이벤트 기간이 지나면 뺀다(기간을 모르면 남는다).
 */
export const priceBosses = (catalog: Boss[], now: number) => catalog.filter(boss => !boss.auto || !eventEnded(boss, now));

/** 넥슨 스케줄러 상태에서 src/data/bosses.ts에 없는 보스(이름이 맞지 않은 항목). 같은 이름은 난이도를 모아 한 번만 돌려준다. */
export type SeenBoss = { key: string; name: string; cycle: "weekly" | "monthly"; difficulties: string[] };
export function unknownBosses(state: BossState): SeenBoss[] {
  const found = new Map<string, SeenBoss>();
  for (const entry of state.bosses) {
    if (entry.boss || entry.cycle === "season" || !entry.name.trim()) continue;
    const key = autoBossKey(entry.name);
    const item = found.get(key) ?? { key, name: entry.name.trim(), cycle: entry.cycle === "monthly" ? "monthly" : "weekly", difficulties: [] };
    if (entry.difficulty && !item.difficulties.includes(entry.difficulty)) item.difficulties.push(entry.difficulty);
    found.set(key, item);
  }
  return [...found.values()];
}

/** 이름 찾기용 글자. 한글·영문·숫자만 남기고 소문자로 바꾼다(띄어쓰기·기호가 달라도 같은 이름). */
export const matchText = (value: string) => value.normalize("NFC").replace(/[^가-힣a-zA-Z0-9]/g, "").toLowerCase();
const ENTITIES: Record<string, string> = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", middot: "·" };
function entity(code: string) {
  if (code[0] !== "#") return ENTITIES[code.toLowerCase()] ?? " ";
  const point = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
  return Number.isInteger(point) && point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : " ";
}
/**
 * 공지 제목·본문(HTML) → 이름 찾기용 글자. 스크립트·스타일은 버리고, 이미지는 대체 글자(alt·title)만 남긴다.
 * 본문이 아주 길어도 앞 20만 자만 쓴다.
 */
export function noticeText(...parts: string[]) {
  const html = parts.join(" ").slice(0, 2_000_000)
    .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<[^>]*?\b(?:alt|title)\s*=\s*(["'])([\s\S]*?)\1[^>]*>/gi, " $2 ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (_, code: string) => entity(code));
  return matchText(html).slice(0, 200_000);
}
/** 공지에서 찾을 이름들. 전체 이름, 짧은 이름, "시즌 보스" 등을 뺀 이름(두 글자 이상). */
export function nameVariants(name: string, short?: string) {
  return [...new Set([name, short ?? "", eventShort(name)].map(matchText).filter(value => value.length >= 2))];
}

export type NoticeLite = { id: number; title: string; url: string; endsAt: number | null; text: string | null };
export type EventMatch = { endsAt: number; noticeId: number; title: string; url: string };
/**
 * 이름이 나온 공지 중 가장 늦게 끝나는 공지. 본문을 아직 받지 못한 공지는 제목만 본다. 종료 시각이 없는 공지는 쓰지 않는다.
 * 가장 늦은 종료를 쓰므로 관련 없는 공지에 이름이 나와도 목록에서 일찍 빠지지는 않는다(늦게 빠질 수는 있다).
 */
export function matchEvent(variants: string[], notices: NoticeLite[]): EventMatch | null {
  let best: EventMatch | null = null;
  if (!variants.length) return null;
  for (const notice of notices) {
    if (notice.endsAt == null || !Number.isFinite(notice.endsAt)) continue;
    const text = notice.text ?? matchText(notice.title);
    if (!variants.some(variant => text.includes(variant))) continue;
    if (!best || notice.endsAt > best.endsAt) best = { endsAt: notice.endsAt, noticeId: notice.id, title: notice.title, url: notice.url };
  }
  return best;
}

/** 넥슨 공지 목록(notice-event)의 한 줄. 날짜는 "2026-12-18T10:00+09:00" 꼴이다. 형식이 틀린 줄은 버린다. */
export type NoticeItem = { id: number; title: string; url: string; startsAt: number | null; endsAt: number | null };
export function readNoticeList(data: unknown): NoticeItem[] {
  const list = (data as { event_notice?: unknown } | null)?.event_notice;
  if (!Array.isArray(list)) return [];
  const time = (value: unknown) => { const at = typeof value === "string" && value ? Date.parse(value) : NaN; return Number.isFinite(at) ? at : null; };
  const items: NoticeItem[] = [];
  for (const raw of list as Record<string, unknown>[]) {
    const id = Number(raw?.notice_id);
    if (!Number.isSafeInteger(id) || id <= 0 || typeof raw.title !== "string") continue;
    items.push({ id, title: raw.title.slice(0, 300), url: typeof raw.url === "string" && /^https:\/\//.test(raw.url) ? raw.url.slice(0, 500) : "",
      startsAt: time(raw.date_event_start), endsAt: time(raw.date_event_end) });
  }
  return items;
}

/** 이벤트 종료 표시. "12/31까지"(한국 시간). 23:59가 아니면 시각도 붙인다("1/8 10:00까지"). */
export function eventUntil(endsAt: number) {
  const date = new Date(endsAt + 9 * 3600_000);
  const time = `${date.getUTCHours()}:${String(date.getUTCMinutes()).padStart(2, "0")}`;
  return `${date.getUTCMonth() + 1}/${date.getUTCDate()}${time === "23:59" || time === "0:00" ? "" : ` ${time}`}까지`;
}
