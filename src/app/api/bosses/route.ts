import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { isDifficulty, levelOf, maxPartyOf } from "@/data/bosses";
import { denied, json, LOGIN_REQUIRED, readJson, sameSite, sessionAccount } from "@/services/access";
import { accountIncome } from "@/services/boss-income";
import { settingInput, type BossSettingView } from "@/services/boss-plan";
import { accountKey, syncCharacter } from "@/services/character-sync";
import { bossCatalog, findIn } from "@/services/event-bosses";
import { eventCatalog, eventViews, refreshEventNotices } from "@/services/event-sync";
import { lootView } from "@/services/loot";
import { periodOf } from "@/services/period";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * 계정의 모든 캐릭터의 주간 보스 상태. 넥슨 스케줄러 저장본이 5분보다 오래됐으면 새로 받는다(?refresh=1이면 30초).
 * ?character=<id>를 주면 그 캐릭터만 새로 받는다. 이번 주·이번 달 처치 기록과 보스 설정, 파티 일정을 함께 돌려준다.
 * 넥슨 조회는 그 계정에 등록한 넥슨 API 키로 하고, 키가 없으면 저장본만 돌려준다(nexon: false).
 * income은 지난 기록까지 모든 처치를 캐릭터·주기(주·달)별 수익으로 묶은 것이다(종합 표, 메이플ID별 판매 한도 적용). 이번 주기 값은 화면이 보스 목록으로 다시 계산한다.
 * loot는 모든 물욕템 기록이다(추가·수정은 /api/loot).
 * order는 직접 정한 보스 순서다(저장은 /api/bosses/order, 비어 있으면 기본 순서).
 * events는 이벤트 기간·자동 감지 보스다(화면이 bossCatalog로 보스 목록을 만든다). 키가 있으면 응답 뒤에 이벤트 공지를 확인한다(1시간에 한 번).
 */
export async function GET(request: Request) {
  const url = new URL(request.url); const force = url.searchParams.get("refresh") === "1"; const only = url.searchParams.get("character");
  try {
    const account = await sessionAccount(request); if (!account) return denied(LOGIN_REQUIRED, 401);
    const key = await accountKey(account.id); const now = Date.now();
    const rows = await prisma.character.findMany({ where: { accountId: account.id }, select: { id: true, name: true, ocid: true, syncedAt: true, bossSyncedAt: true } });
    const errors = new Map<string, string>();
    if (key) await Promise.all(rows.filter(row => !only || row.id === only).map(async row => {
      const error = await syncCharacter(row, key, force, now); if (error) errors.set(row.id, error);
    }));
    if (key) after(() => refreshEventNotices(key).then(() => {}, error => console.error("[이벤트 보스] 공지 확인 실패", error instanceof Error ? error.message : error)));
    const ids = rows.map(row => row.id);
    const [characters, settings, clears, plans, events, loot, own] = await Promise.all([
      prisma.character.findMany({ where: { id: { in: ids } }, select: { id: true, level: true, image: true, className: true, world: true, mapleId: true, bossState: true, bossSyncedAt: true } }),
      prisma.bossSetting.findMany({ where: { characterId: { in: ids } } }),
      prisma.bossClear.findMany({ where: { characterId: { in: ids } } }),
      prisma.bossPlan.findMany({ where: { characterId: { in: ids } } }),
      eventViews(),
      prisma.lootRecord.findMany({ where: { characterId: { in: ids } }, orderBy: { createdAt: "asc" } }),
      prisma.account.findUnique({ where: { id: account.id }, select: { bossOrder: true } }),
    ]);
    const catalog = bossCatalog(events);
    const income = accountIncome(clears, characters);
    return json({ now, nexon: !!key, income, events, loot: loot.map(lootView), order: own?.bossOrder ?? [], characters: characters.map(character => ({
      id: character.id, level: character.level, image: character.image, className: character.className, world: character.world,
      state: character.bossState, syncedAt: character.bossSyncedAt?.getTime() ?? null, error: errors.get(character.id) ?? null,
      settings: Object.fromEntries(settings.filter(row => row.characterId === character.id).map(row => [row.boss, { difficulty: row.difficulty, partySize: row.partySize, added: row.added, hidden: row.hidden }])),
      plans: Object.fromEntries(plans.filter(row => row.characterId === character.id).map(row => [row.boss, { day: row.day, time: row.time, week: row.week, weekDay: row.weekDay, weekTime: row.weekTime, memo: row.memo }])),
      clears: Object.fromEntries(clears.filter(row => row.characterId === character.id && row.period === periodOf(findIn(catalog, row.boss)?.cycle ?? "weekly", now))
        .map(row => [row.boss, { period: row.period, difficulty: row.difficulty, partySize: row.partySize, price: Number(row.price), source: row.source }])),
    })) });
  } catch { return denied("저장소에 연결할 수 없습니다.", 503); }
}

async function ownCharacter(request: Request, id: unknown) {
  const account = await sessionAccount(request); if (!account) return { error: denied(LOGIN_REQUIRED, 401) };
  if (typeof id !== "string") return { error: denied("캐릭터 id가 없습니다.", 400) };
  const character = await prisma.character.findFirst({ where: { id, accountId: account.id }, select: { id: true } });
  return character ? { error: null } : { error: denied("캐릭터를 찾을 수 없습니다.", 404) };
}

/**
 * 보스 설정. { character, boss, partySize?, difficulty?, added?, hidden? }
 * 파티 인원을 바꾸면 이번 주기의 처치 기록에도 반영한다.
 * hidden=true는 목록에서 삭제한다. 게임 스케줄러에 등록돼 있어도 빠지며, 직접 추가·고른 난이도도 지운다.
 * hidden=false(되돌리기)나 added=true(보스 추가)는 다시 목록에 보인다.
 */
export async function PATCH(request: Request) {
  const cross = sameSite(request); if (cross) return cross;
  const body = await readJson<{ character?: unknown; boss?: unknown; partySize?: unknown; difficulty?: unknown; added?: unknown; hidden?: unknown }>(request);
  try {
    const boss = findIn(await eventCatalog(), typeof body?.boss === "string" ? body.boss : null);
    if (!body || !boss) return denied("보스가 올바르지 않습니다.", 400);
    if (body.difficulty !== undefined && body.difficulty !== null && (!isDifficulty(body.difficulty) || !levelOf(boss, body.difficulty))) return denied("이 보스에 없는 난이도입니다.", 400);
    const { error } = await ownCharacter(request, body.character); if (error) return error;
    const characterId = body.character as string;
    const current = await prisma.bossSetting.findUnique({ where: { characterId_boss: { characterId, boss: boss.key } } });
    const hidden = body.hidden === undefined ? body.added !== true && (current?.hidden ?? false) : body.hidden === true;
    const difficulty = hidden ? null : body.difficulty === undefined ? current?.difficulty ?? null : body.difficulty as string | null;
    const max = maxPartyOf(boss, difficulty ?? boss.levels[0].difficulty);
    const party = body.partySize === undefined ? current?.partySize ?? 1 : Number(body.partySize);
    if (!Number.isInteger(party) || party < 1 || party > Math.max(...boss.levels.map(level => maxPartyOf(boss, level.difficulty)))) return denied(`파티 인원은 1~${max}명입니다.`, 400);
    const data = { difficulty, partySize: Math.min(party, max), added: !hidden && (body.added === undefined ? current?.added ?? false : body.added === true), hidden };
    await prisma.bossSetting.upsert({ where: { characterId_boss: { characterId, boss: boss.key } }, create: { characterId, boss: boss.key, ...data }, update: data });
    if (body.partySize !== undefined) await prisma.bossClear.updateMany({ where: { characterId, boss: boss.key, period: periodOf(boss.cycle, Date.now()) }, data: { partySize: data.partySize } });
    return json({ ok: true, setting: data });
  } catch { return denied("저장소에 연결할 수 없습니다.", 503); }
}

/**
 * 여러 캐릭터의 보스 설정을 한 번에 저장한다(구성 복사와 그 실행 취소). { characters: { [캐릭터 id]: { [보스 key]: { difficulty, partySize, added, hidden } } } }
 * 보낸 보스만 바꾸고 처치 기록은 건드리지 않는다. 하나라도 올바르지 않으면 아무것도 저장하지 않는다.
 */
export async function PUT(request: Request) {
  const cross = sameSite(request); if (cross) return cross;
  const body = await readJson<{ characters?: unknown }>(request, 512_000);
  const input = body?.characters && typeof body.characters === "object" && !Array.isArray(body.characters) ? Object.entries(body.characters as Record<string, unknown>) : [];
  if (!input.length) return denied("바꿀 보스 설정이 없습니다.", 400);
  try {
    const account = await sessionAccount(request); if (!account) return denied(LOGIN_REQUIRED, 401);
    const ids = input.map(([id]) => id);
    if (await prisma.character.count({ where: { id: { in: ids }, accountId: account.id } }) !== ids.length) return denied("캐릭터를 찾을 수 없습니다.", 404);
    const catalog = await eventCatalog(); const data: ({ characterId: string; boss: string } & Required<BossSettingView>)[] = [];
    for (const [characterId, settings] of input) for (const [key, value] of Object.entries(settings && typeof settings === "object" ? settings : {})) {
      const boss = findIn(catalog, key); const setting = boss && settingInput(boss, value);
      if (!setting) return denied("보스 설정이 올바르지 않습니다.", 400);
      data.push({ characterId, boss: key, ...setting });
    }
    if (!data.length) return denied("바꿀 보스 설정이 없습니다.", 400);
    await prisma.$transaction([
      prisma.bossSetting.deleteMany({ where: { OR: ids.map(characterId => ({ characterId, boss: { in: data.filter(row => row.characterId === characterId).map(row => row.boss) } })) } }),
      prisma.bossSetting.createMany({ data }),
    ]);
    return json({ ok: true, count: data.length });
  } catch { return denied("저장소에 연결할 수 없습니다.", 503); }
}

/**
 * 처치 직접 체크. { character, boss, difficulty, cleared }
 * 넥슨이 완료로 알려 준 처치(source=api)는 풀 수 없다. 넥슨 반영이 늦을 때 먼저 체크해 두는 용도다.
 */
export async function POST(request: Request) {
  const cross = sameSite(request); if (cross) return cross;
  const body = await readJson<{ character?: unknown; boss?: unknown; difficulty?: unknown; cleared?: unknown }>(request);
  try {
    const boss = findIn(await eventCatalog(), typeof body?.boss === "string" ? body.boss : null);
    const level = boss && isDifficulty(body?.difficulty) ? levelOf(boss, body!.difficulty as string) : undefined;
    if (!body || !boss || !level) return denied("보스와 난이도가 올바르지 않습니다.", 400);
    const { error } = await ownCharacter(request, body.character); if (error) return error;
    const characterId = body.character as string; const period = periodOf(boss.cycle, Date.now());
    const where = { characterId_period_boss: { characterId, period, boss: boss.key } };
    const existing = await prisma.bossClear.findUnique({ where });
    if (body.cleared !== true) {
      if (existing?.source === "api") return denied("넥슨 스케줄러에서 완료로 확인된 보스라 해제할 수 없습니다.", 409);
      if (existing) await prisma.bossClear.delete({ where });
      return json({ ok: true, cleared: false });
    }
    if (existing?.source === "api") return json({ ok: true, cleared: true });
    const setting = await prisma.bossSetting.findUnique({ where: { characterId_boss: { characterId, boss: boss.key } } });
    const partySize = Math.min(maxPartyOf(boss, level.difficulty), setting?.partySize ?? 1);
    const data = { difficulty: level.difficulty, partySize, price: BigInt(level.price), source: "manual" };
    await prisma.bossClear.upsert({ where, create: { characterId, period, boss: boss.key, ...data }, update: data });
    return json({ ok: true, cleared: true });
  } catch { return denied("저장소에 연결할 수 없습니다.", 503); }
}
