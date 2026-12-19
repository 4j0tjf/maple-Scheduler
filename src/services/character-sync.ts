import "server-only";
import { recoverRegistrations } from "./boss-registration";
import { readAccountKey } from "./nexon-key-store";
import { prisma } from "@/lib/prisma";
import { BOSSES, findBoss, levelOf, shareOf } from "@/data/bosses";
import { apiFor, groupOf, hiddenBosses, judgeState, readSchedulerState, settleState, type BossState, type Group } from "./boss-plan";
import { eventCatalog, noteEventBosses } from "./event-sync";
import { findOcid, NexonError, nexonError, nexonGet, readBasic, type CharacterBasic } from "./nexon";
import { findIn } from "./event-bosses";
import { addDays, koreaDate, monthStart, pastDays, periodOf, weekStart } from "./period";

/** 같은 캐릭터의 보스 상태는 이 시간 동안 저장본을 쓴다. 넥슨 데이터도 몇 분 늦게 반영된다. */
export const BOSS_TTL = 5 * 60_000;
/** 새로고침 버튼으로도 이보다 자주 부르지 않는다. */
export const BOSS_MIN_REFRESH = 30_000;
/** 이미지·레벨은 하루에 몇 번이면 충분하다. */
const BASIC_TTL = 3 * 3600_000;

type Row = { id: string; name: string; ocid: string | null; syncedAt: Date | null; bossSyncedAt: Date | null };
/** 계정에 등록한 넥슨 API 키. 등록하지 않았으면 null(넥슨 정보 없이 이름만 쓴다). */
export async function accountKey(accountId: string): Promise<string | null> {
  return readAccountKey(prisma.account, accountId);
}

export function syncError(error: unknown) {
  if (error instanceof NexonError) return nexonError(error.code);
  return "넥슨 API에 연결할 수 없습니다.";
}
/** 캐릭터명으로 ocid와 기본 정보. 넥슨에 없는 이름이면 null, 그 밖의 오류는 던진다. */
export async function lookupCharacter(name: string, key: string): Promise<{ ocid: string; basic: CharacterBasic } | null> {
  const ocid = await findOcid(name, key); if (!ocid) return null;
  return { ocid, basic: readBasic(await nexonGet<Record<string, unknown>>(`/character/basic?ocid=${encodeURIComponent(ocid)}`, key)) };
}
const basicData = (basic: CharacterBasic, at: Date) => ({ level: basic.level, className: basic.className, world: basic.world, image: basic.image, syncedAt: at });

/**
 * 캐릭터 한 명의 넥슨 정보를 새로 받는다. 기본 정보(이미지·레벨)와 스케줄러의 보스 등록·완료 여부.
 * 이번 주기에 완료로 온 보스는 처치 기록(BossClear, source=api)으로 남겨 다음 주에도 그 주의 수익을 볼 수 있게 한다.
 * force가 아니면 저장본이 BOSS_TTL보다 오래됐을 때만 부른다. 실패하면 이유 문구를 돌려주고 저장본은 그대로 둔다.
 */
export async function syncCharacter(row: Row, key: string, force: boolean, now = Date.now()): Promise<string | null> {
  const age = now - (row.bossSyncedAt?.getTime() ?? 0);
  if (age < (force ? BOSS_MIN_REFRESH : BOSS_TTL)) return null;
  try {
    let ocid = row.ocid;
    const at = new Date(now);
    if (!ocid) {
      const found = await lookupCharacter(row.name, key);
      if (!found) return nexonError("OPENAPI00004");
      ocid = found.ocid;
      await prisma.character.update({ where: { id: row.id }, data: { ocid, ...basicData(found.basic, at) } });
    } else if (force || now - (row.syncedAt?.getTime() ?? 0) > BASIC_TTL) {
      const basic = readBasic(await nexonGet<Record<string, unknown>>(`/character/basic?ocid=${encodeURIComponent(ocid)}`, key));
      await prisma.character.update({ where: { id: row.id }, data: basicData(basic, at) });
    }
    const raw = readSchedulerState(await nexonGet(`/scheduler/character-state?ocid=${encodeURIComponent(ocid)}`, key), now);
    // 보스 목록(src/data/bosses.ts)에 없는 보스는 이벤트·신규 보스로 저장한다. 실패해도 동기화는 계속한다.
    await noteEventBosses(raw, now).catch(error => console.error("[이벤트 보스] 저장 실패", error instanceof Error ? error.message : error));
    const saved = await prisma.character.findUnique({ where: { id: row.id }, select: { activeDay: true, bossState: true } });
    const stored = (saved?.bossState ?? null) as BossState | null;
    const history = raw.weeklyStale ? await prisma.bossSnapshot.findMany({
      where: { characterId: row.id, date: { in: pastDays(now) } }, select: { date: true, state: true },
    }) : [];
    const recovered = await recoverRegistrations(raw, stored, history.map(snapshot => ({ date: snapshot.date, state: snapshot.state as BossState })), async date => {
      // 과거 처치 저장은 백필에 맡긴다. 여기서 스냅샷을 저장하면 백필이 미처리 날짜를 건너뛴다.
      return readSchedulerState(await nexonGet(`/scheduler/character-state?ocid=${encodeURIComponent(ocid!)}&date=${date}`, key), Date.parse(`${date}T23:59:59+09:00`));
    }, force);
    const activeDay = raw.loggedIn ? koreaDate(now) : saved?.activeDay ?? null;
    // 주기가 바뀐 뒤 아직 접속하지 않았으면 넥슨이 보내는 지난 주기 완료 표시를 지우고, 그것으로 잘못 남긴 이번 주기 처치 기록도 지운다.
    const state = await settle(row.id, recovered, activeDay, stored, () => true);
    await prisma.character.update({ where: { id: row.id }, data: { bossState: state, bossSyncedAt: at, activeDay } });
    await recordApiClears(row.id, state, now);
    await releaseHidden(row.id, state, now);
    return null;
  } catch (error) {
    // ocid가 바뀌었을 수 있다(닉네임 변경·월드 이전). 다음 동기화에서 이름으로 다시 찾는다.
    if (error instanceof NexonError && ["OPENAPI00003", "OPENAPI00004"].includes(error.code ?? "")) await prisma.character.update({ where: { id: row.id }, data: { ocid: null } }).catch(() => {});
    return syncError(error);
  }
}

/**
 * 그 상태(그날 기준)를 이번 주기 기준으로 정리한다. 지난 주기 완료 표시인 주기(judgeState)는 완료를 지운다.
 * stale(주기가 바뀐 뒤 접속한 날이 없다고 확인됨)이고 drop이 허락하면 그 주기의 넥슨 처치 기록도 지운다(지난 주기 것을 잘못 센 것이다).
 * stored는 화면 동기화에서 저장해 둔 지난 상태로, 지난 주기 마지막 날의 조회를 아직 못 받았을 때(결산 중) 대신 쓴다.
 */
export async function settle(characterId: string, raw: BossState, activeDay: string | null, stored: BossState | null, drop: (group: Group) => boolean) {
  const at = raw.fetchedAt;
  const closes: Record<Group, string> = { weekly: addDays(weekStart(at), -1), monthly: addDays(monthStart(at), -1) };
  const from = [closes.weekly, closes.monthly].sort()[0];
  const rows = await prisma.bossSnapshot.findMany({ where: { characterId, date: { gte: from, lte: koreaDate(at) } }, select: { date: true, state: true } });
  const snapshots = new Map(rows.map(row => [row.date, row.state as BossState]));
  const activity = new Map<string, boolean>();
  for (const [date, state] of snapshots) if (typeof state?.loggedIn === "boolean") activity.set(date, state.loggedIn);
  if (activeDay && activeDay >= from) activity.set(activeDay, true);
  const previous = (group: Group) => snapshots.get(closes[group])
    ?? (stored && periodOf(group, stored.fetchedAt) === periodOf(group, Date.parse(`${closes[group]}T12:00:00+09:00`)) ? stored : null);
  const verdict = judgeState(raw, activity, { weekly: previous("weekly"), monthly: previous("monthly") });
  for (const group of ["weekly", "monthly"] as const) if (verdict[group] === "stale" && drop(group)) {
    const bosses = BOSSES.filter(boss => groupOf(boss.cycle) === group).map(boss => boss.key);
    await prisma.bossClear.deleteMany({ where: { characterId, period: periodOf(group, at), source: "api", boss: { in: bosses } } });
  }
  return settleState(raw, verdict);
}

/**
 * 넥슨이 완료로 알려 준 보스를 이번 주기의 처치로 저장한다. 직접 체크한 처치는 넥슨 값으로 바꾼다(난이도가 실제와 다를 수 있다).
 * 목록에서 삭제한 보스는 저장하지 않는다. now는 그 상태가 속한 시각이다(지난 날짜 조회면 그날 끝).
 */
export async function recordApiClears(characterId: string, state: BossState, now: number) {
  const settings = new Map((await prisma.bossSetting.findMany({ where: { characterId } })).map(setting => [setting.boss, setting]));
  for (const entry of new Set(state.bosses.filter(item => item.complete && item.boss).map(item => item.boss!))) {
    const boss = findBoss(entry); if (!boss || settings.get(boss.key)?.hidden) continue;
    const complete = apiFor(state, boss, now).complete; if (!complete) continue;
    const level = levelOf(boss, complete.difficulty); if (!level) continue;
    const period = periodOf(boss.cycle, now);
    const partySize = settings.get(boss.key)?.partySize ?? 1;
    const data = { difficulty: level.difficulty, price: BigInt(level.price), source: "api" };
    await prisma.bossClear.upsert({ where: { characterId_period_boss: { characterId, period, boss: boss.key } },
      create: { characterId, period, boss: boss.key, partySize, ...data }, update: data });
  }
}
/**
 * 목록에서 삭제한 보스가 넥슨 스케줄러에서도 빠지고(또는 이벤트 기간이 지나고) 이번 주기 처치도 없으면 삭제 표시를 지운다.
 * 그래야 다음 시즌처럼 게임에서 다시 등록했을 때 목록에 다시 나온다. 축약 응답(weeklyStale)은 믿지 않으므로 그대로 둔다.
 * 지금 상태로만 판단한다(지난 날짜 조회 결과로 부르면 지금도 등록된 보스가 풀릴 수 있다).
 */
async function releaseHidden(characterId: string, state: BossState, now: number) {
  if (state.weeklyStale) return;
  const hidden = (await prisma.bossSetting.findMany({ where: { characterId, hidden: true }, select: { boss: true } })).map(row => row.boss);
  if (!hidden.length) return;
  // 자동 감지 보스와 이벤트 기간도 화면과 같은 보스 목록으로 판단한다(아니면 삭제한 자동 감지 보스가 매번 풀린다).
  const catalog = await eventCatalog();
  const clears = (await prisma.bossClear.findMany({ where: { characterId, boss: { in: hidden }, period: { in: [weekStart(now), monthStart(now)] } }, select: { boss: true, period: true } }))
    .filter(row => row.period === periodOf(findIn(catalog, row.boss)?.cycle ?? "weekly", now));
  const listed = new Set(hiddenBosses(state, Object.fromEntries(hidden.map(boss => [boss, { hidden: true }])), Object.fromEntries(clears.map(row => [row.boss, row])), now, catalog).map(boss => boss.key));
  const release = hidden.filter(boss => !listed.has(boss));
  if (release.length) await prisma.bossSetting.updateMany({ where: { characterId, boss: { in: release }, hidden: true }, data: { hidden: false } });
}
export const crystalShare = (price: bigint | number, party: number) => shareOf(Number(price), party);
