import "server-only";
import { prisma } from "@/lib/prisma";
import { BOSSES, findBoss } from "@/data/bosses";
import type { BossState } from "./boss-plan";
import { bossCatalog, matchEvent, nameVariants, noticeText, readNoticeList, unknownBosses, type EventBossView } from "./event-bosses";
import { keyRejected, nexonGet } from "./nexon";
import { readAccountKey } from "./nexon-key-store";

/**
 * 이벤트 보스 저장(event_bosses)과 넥슨 이벤트 공지 확인(event_notices).
 * - 동기화(syncCharacter)에서 src/data/bosses.ts에 없는 보스를 보면 자동 감지 보스로 저장한다.
 * - 1시간마다(백필 타이머·보스 화면을 열 때) 진행 중 이벤트 공지 목록을 받아 남기고, 처음 보는 공지는 본문을 받는다.
 * - 공지가 바뀌거나 새 보스가 생기면 보스마다 이름이 나온 공지의 종료 시각을 다시 찾는다.
 */
const HOUR = 3600_000; const DAY = 24 * HOUR;
/** 공지 목록을 다시 받는 간격. 넥슨은 공지 정보를 최소 하루 한 번 새로 받도록 권한다. */
const NOTICE_TTL = HOUR;
/** 실패하면 이만큼 뒤에 다시 받는다. */
const RETRY_AFTER = 10 * 60_000;
/** 받은 본문을 다시 받는 간격(공지 내용 수정 반영). */
const DETAIL_TTL = DAY;

export async function eventViews(): Promise<EventBossView[]> {
  const rows = await prisma.eventBoss.findMany({ orderBy: [{ firstSeenAt: "asc" }, { key: "asc" }] });
  return rows.map(row => ({ key: row.key, name: row.name, auto: row.auto, cycle: row.cycle === "monthly" ? "monthly" : "weekly", difficulties: row.difficulties,
    endsAt: row.endsAt?.getTime() ?? null, title: row.noticeTitle, url: row.noticeUrl }));
}
/** 이벤트 기간·자동 감지 보스를 넣은 보스 목록. */
export const eventCatalog = async () => bossCatalog(await eventViews());

/** 넥슨 스케줄러 상태에서 처음 보는 보스를 자동 감지 보스로 저장한다. 새 보스가 생기면 저장한 공지에서 기간을 바로 찾는다. */
export async function noteEventBosses(state: BossState, now = Date.now()) {
  const seen = unknownBosses(state); if (!seen.length) return;
  const rows = new Map((await prisma.eventBoss.findMany({ where: { key: { in: seen.map(item => item.key) } } })).map(row => [row.key, row]));
  let added = false; const at = new Date(now);
  for (const item of seen) {
    const row = rows.get(item.key);
    if (!row) {
      // 여러 캐릭터를 함께 동기화하면 같은 보스를 동시에 넣을 수 있다. 먼저 넣은 쪽을 쓴다.
      await prisma.eventBoss.upsert({ where: { key: item.key }, update: {},
        create: { key: item.key, name: item.name, auto: true, cycle: item.cycle, difficulties: item.difficulties, firstSeenAt: at, lastSeenAt: at } })
        .catch(error => { if ((error as { code?: string })?.code !== "P2002") throw error; });
      added = true; continue;
    }
    const difficulties = [...new Set([...row.difficulties, ...item.difficulties])];
    if (difficulties.length !== row.difficulties.length || now - row.lastSeenAt.getTime() > HOUR)
      await prisma.eventBoss.update({ where: { key: item.key }, data: { difficulties, lastSeenAt: at } });
  }
  if (added) await matchEventBosses(now);
}

/**
 * 보스마다 이름이 나온 공지의 종료 시각을 다시 찾는다. 대상은 시즌 보스(src/data/bosses.ts)와 자동 감지 보스다.
 * 시즌 보스는 찾은 공지가 있을 때만 행을 만든다.
 */
export async function matchEventBosses(now = Date.now()) {
  const [notices, rows] = await Promise.all([
    prisma.eventNotice.findMany({ where: { endsAt: { not: null } }, select: { id: true, title: true, url: true, endsAt: true, text: true } }),
    prisma.eventBoss.findMany({ select: { key: true, name: true, auto: true } }),
  ]);
  const lite = notices.map(notice => ({ id: notice.id, title: notice.title, url: notice.url, endsAt: notice.endsAt!.getTime(), text: notice.text }));
  const stored = new Set(rows.map(row => row.key));
  const targets = [
    ...BOSSES.filter(boss => boss.cycle === "season").map(boss => ({ key: boss.key, name: boss.name, auto: false, variants: nameVariants(boss.name, boss.short) })),
    ...rows.filter(row => row.auto && !findBoss(row.key)).map(row => ({ key: row.key, name: row.name, auto: true, variants: nameVariants(row.name) })),
  ];
  for (const target of targets) {
    const match = matchEvent(target.variants, lite);
    const data = { endsAt: match ? new Date(match.endsAt) : null, noticeId: match?.noticeId ?? null, noticeTitle: match?.title ?? null,
      noticeUrl: match?.url || null, matchedAt: new Date(now) };
    if (stored.has(target.key)) await prisma.eventBoss.update({ where: { key: target.key }, data: { ...data, auto: target.auto } });
    else if (match) await prisma.eventBoss.create({ data: { key: target.key, name: target.name, auto: false, ...data } });
  }
}

/**
 * 진행 중 이벤트 공지를 받아 남긴다. 처음 보는 공지와 제목·기간이 바뀐 공지, 하루 지난 공지는 본문도 받는다.
 * 본문을 받지 못한 공지는 제목만으로 찾고 다음에 다시 받는다. 키가 거부되면 던진다.
 */
async function performRefresh(key: string, now: number) {
  const items = readNoticeList(await nexonGet("/notice-event", key, true));
  const known = new Map((await prisma.eventNotice.findMany({ where: { id: { in: items.map(item => item.id) } },
    select: { id: true, title: true, endsAt: true, text: true, fetchedAt: true } })).map(row => [row.id, row]));
  const at = new Date(now);
  for (const item of items) {
    const old = known.get(item.id);
    let text = old?.text ?? null; let fetched = false;
    if (!old || text == null || old.title !== item.title || (old.endsAt?.getTime() ?? null) !== item.endsAt || now - old.fetchedAt.getTime() > DETAIL_TTL) {
      try {
        const detail = await nexonGet<{ contents?: unknown }>(`/notice-event/detail?notice_id=${item.id}`, key, true);
        text = noticeText(item.title, typeof detail?.contents === "string" ? detail.contents : ""); fetched = true;
      } catch (error) { if (keyRejected(error)) throw error; }
    }
    const data = { title: item.title, url: item.url, startsAt: item.startsAt == null ? null : new Date(item.startsAt), endsAt: item.endsAt == null ? null : new Date(item.endsAt), text, seenAt: at };
    await prisma.eventNotice.upsert({ where: { id: item.id }, create: { id: item.id, ...data, fetchedAt: at }, update: { ...data, ...(fetched ? { fetchedAt: at } : {}) } });
  }
  // 1년 넘게 지난 공지와 반년 넘게 넥슨 스케줄러에 나오지 않은 자동 감지 보스는 지운다.
  await prisma.eventNotice.deleteMany({ where: { endsAt: { lt: new Date(now - 365 * DAY) } } });
  await prisma.eventBoss.deleteMany({ where: { auto: true, lastSeenAt: { lt: new Date(now - 180 * DAY) } } });
  await matchEventBosses(now);
  return items.length;
}

const memo = globalThis as typeof globalThis & { mapleEventNotices?: { next: number; running?: Promise<number> } };
const schedule = memo.mapleEventNotices ??= { next: 0 };
/**
 * 공지 목록을 1시간에 한 번만 받는다(서버 전체에서 하나, 키는 부른 쪽의 것). 받지 않았으면 null.
 * 실패하면 10분 뒤에 다시 받을 수 있게 하고 오류를 던진다.
 */
export async function refreshEventNotices(key: string, now = Date.now()): Promise<number | null> {
  if (schedule.running || now < schedule.next) return null;
  schedule.next = now + NOTICE_TTL;
  schedule.running = performRefresh(key, now);
  try { return await schedule.running; }
  catch (error) { schedule.next = now + RETRY_AFTER; throw error; }
  finally { schedule.running = undefined; }
}

/** 백필 타이머용. 넥슨 API 키를 등록한 계정의 키로(먼저 가입한 계정부터, 키가 거부되면 다음 계정) 공지를 받는다. */
export async function refreshEventNoticesWithAnyKey(now = Date.now()) {
  if (schedule.running || now < schedule.next) return null;
  const accounts = await prisma.account.findMany({ where: { nexonApiKey: { not: null } }, select: { id: true }, orderBy: { createdAt: "asc" }, take: 5 });
  for (const account of accounts) {
    const key = await readAccountKey(prisma.account, account.id); if (!key) continue;
    try { return await refreshEventNotices(key, now); }
    catch (error) { if (!keyRejected(error)) throw error; schedule.next = 0; }
  }
  return null;
}
