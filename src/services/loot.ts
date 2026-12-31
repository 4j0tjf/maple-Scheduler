import { bossLoot } from "@/data/boss-loot";
import { isDifficulty, levelOf, maxPartyOf, type Boss, type Difficulty } from "@/data/bosses";
import { periodOf } from "./period";

/**
 * 물욕템 기록. 서버(저장)와 화면(보스 목록·종합)이 같이 쓴다.
 * period는 얻은 주기의 첫날로 처치 기록과 같다(주간 보스는 목요일, 월간 보스는 1일). 수익은 팔린 때가 아니라 얻은 주기에 넣는다.
 */
export type LootView = { id: string; characterId: string; period: string; boss: string; difficulty: Difficulty; item: string; partySize: number;
  /** 판매가(메소). 아직 팔지 않았으면 null. */ price: number | null; /** 경매장 수수료(%). */ fee: number;
  /** 분배로 실제 받은 메소. 보스 분배에서 넣은 기록(split)에만 있고, 있으면 이 값이 내 몫이다. */ amount: number | null; split: boolean };
export type LootForm = Pick<LootView, "item" | "partySize" | "price" | "fee">;

/** 경매장 판매 수수료. 기본 5%, MVP 스페셜 등급 이상·프리미엄 PC방 3%. */
export const LOOT_FEES = [3, 5] as const;
/** 보스 분배 화면과 같은 상한. */
export const LOOT_PRICE_MAX = 9_999_999_999_999;

/** 내 몫. 보스 분배와 같이 판매가에서 수수료를 빼고(버림) 인원으로 나눈다(버림). 팔기 전이면 0이다. 분배받은 금액이 있으면 그 값이다. */
export const lootShare = ({ price, fee, partySize, amount }: Pick<LootView, "price" | "fee" | "partySize"> & { amount?: number | null }) =>
  amount != null ? amount : price === null ? 0 : Math.floor(Math.floor(price * (100 - fee) / 100) / Math.max(1, partySize));
/** 수익을 넣을 달(YYYY-MM). 주는 목요일이 속한 달이다. */
export const lootMonth = (loot: Pick<LootView, "period">) => loot.period.slice(0, 7);

/** 그 보스의 주기 첫날이 맞고 아직 오지 않은 주기가 아닌지. */
export function isLootPeriod(boss: Boss, period: unknown, now: number): period is string {
  if (typeof period !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(period)) return false;
  const at = Date.parse(`${period}T00:00:00+09:00`);
  return Number.isFinite(at) && periodOf(boss.cycle, at) === period && at <= now;
}

/**
 * 화면이 보낸 물욕템을 확인한다. 올바르지 않으면 오류 문구를 돌려준다.
 * 물욕템은 그 보스·난이도의 목록(bossLoot)에 있는 것만 받는다. keep은 고치는 기록에 이미 저장된 이름으로, 나중에 목록에서 빠져도 판매가를 고칠 수 있게 한다.
 */
export function lootInput(boss: Boss, difficulty: unknown, value: unknown, keep?: string): LootForm | string {
  if (!isDifficulty(difficulty) || !levelOf(boss, difficulty)) return "이 보스에 없는 난이도입니다.";
  const { item, partySize, price, fee } = (value ?? {}) as Record<string, unknown>;
  if (typeof item !== "string" || item !== keep && !bossLoot(boss.key, difficulty).some(loot => loot.name === item)) return "이 난이도에서 나오지 않는 물욕템입니다.";
  const max = maxPartyOf(boss, difficulty);
  if (typeof partySize !== "number" || !Number.isInteger(partySize) || partySize < 1 || partySize > max) return `파티 인원은 1~${max}명입니다.`;
  if (price !== null && (typeof price !== "number" || !Number.isInteger(price) || price < 1 || price > LOOT_PRICE_MAX)) return `판매가는 1~${LOOT_PRICE_MAX.toLocaleString("ko-KR")} 메소입니다.`;
  if (!LOOT_FEES.some(value => value === fee)) return "수수료는 3% 또는 5%입니다.";
  return { item, partySize, price, fee: fee as number };
}

/** DB 행을 화면에 보낼 값으로. */
export const lootView = (row: { id: string; characterId: string; period: string; boss: string; difficulty: string; item: string; partySize: number; price: bigint | null; fee: number; amount: bigint | null; raidId: string | null }): LootView =>
  ({ id: row.id, characterId: row.characterId, period: row.period, boss: row.boss, difficulty: row.difficulty as Difficulty, item: row.item, partySize: row.partySize, price: row.price === null ? null : Number(row.price), fee: row.fee, amount: row.amount === null ? null : Number(row.amount), split: row.raidId !== null });
