import type { Boss } from "@/data/bosses";
import type { BossRow } from "./boss-plan";
import { addDays, weekStart } from "./period";

/**
 * 파티 일정. 보스마다 하나이고 매주 같은 요일·시각에 반복한다. 이번 주만 옮기거나 이번 주에만 둘 수도 있다.
 * 요일은 주간 초기화에 맞춰 목요일부터 센다(0 목 ~ 6 수). 시각은 한국 시간이다.
 */
export const PLAN_DAYS = ["목", "금", "토", "일", "월", "화", "수"] as const;
export const PLAN_MEMO_MAX = 100;
/** 일정 시각이 지나고 이만큼 처치 기록이 없으면 확인이 필요하다고 본다(파티 진행·넥슨 반영 시간). */
export const LATE_MS = 3600_000;

/** day·time은 매주 반복(없으면 null), week·weekDay·weekTime은 그 주(목요일 날짜)에만 쓰는 값이다. */
export type BossPlanView = { day: number | null; time: string | null; week: string | null; weekDay: number | null; weekTime: string | null; memo: string };
export type PlanForm = { day: number; time: string; weekly: boolean; memo: string };

const isDay = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) < 7;
const isTime = (value: unknown): value is string => typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const isWeek = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(`${value}T00:00:00+09:00`)) && weekStart(Date.parse(`${value}T00:00:00+09:00`)) === value;

/** 화면이 보낸 일정을 확인한다. 올바르지 않으면 null. 월간 보스는 한 달에 한 번이라 매주 반복을 받지 않는다. */
export function planInput(boss: Boss, value: unknown): BossPlanView | null {
  if (!value || typeof value !== "object") return null;
  const { day, time, week, weekDay, weekTime, memo } = value as Record<string, unknown>;
  if (typeof memo !== "string" || memo.length > PLAN_MEMO_MAX) return null;
  const repeats = isDay(day) && isTime(time); const once = isWeek(week) && isDay(weekDay) && isTime(weekTime);
  if (!repeats && !(day === null && time === null) || !once && !(week === null && weekDay === null && weekTime === null)) return null;
  if (!repeats && !once || repeats && boss.cycle === "monthly") return null;
  return { day: repeats ? day : null, time: repeats ? time : null, week: once ? week : null, weekDay: once ? weekDay : null, weekTime: once ? weekTime : null, memo: memo.trim() };
}

/** 그 주에 쓰는 요일·시각. moved면 매주 하던 시간을 그 주만 옮긴 것이다. 그 주에 일정이 없으면 null. */
export function planIn(plan: BossPlanView | undefined, week: string): { day: number; time: string; repeats: boolean; moved: boolean } | null {
  if (!plan) return null;
  const repeats = plan.day !== null && plan.time !== null;
  if (plan.week === week && plan.weekDay !== null && plan.weekTime !== null) return { day: plan.weekDay, time: plan.weekTime, repeats, moved: repeats };
  return repeats ? { day: plan.day!, time: plan.time!, repeats, moved: false } : null;
}

/** 입력 칸의 값을 저장할 일정으로. '이번 주만'이면 원래 매주 하던 시간은 남겨 다음 주에 돌아가게 한다. */
export function planFromForm(old: BossPlanView | undefined, form: PlanForm, week: string): BossPlanView {
  const memo = form.memo.trim();
  if (form.weekly) return { day: form.day, time: form.time, week: null, weekDay: null, weekTime: null, memo };
  return { day: old?.day ?? null, time: old?.time ?? null, week, weekDay: form.day, weekTime: form.time, memo };
}

export type ScheduleItem = {
  characterId: string; row: BossRow; plan: BossPlanView; day: number; time: string; /** 시작 시각(ms). */ at: number;
  repeats: boolean; moved: boolean; /** 시각이 지났는데 처치 기록이 없다. */ late: boolean;
};
/** 이번 주 일정을 시간 순으로. 목록에 없는 보스(삭제·이벤트 종료)의 일정은 빼 둔다(다시 목록에 넣으면 나온다). */
export function weekSchedule(entries: { id: string; rows: BossRow[]; plans: Record<string, BossPlanView> }[], now: number): ScheduleItem[] {
  const week = weekStart(now);
  return entries.flatMap(({ id, rows, plans }) => rows.flatMap(row => {
    const plan = plans[row.boss.key]; const found = planIn(plan, week); if (!found) return [];
    const at = Date.parse(`${addDays(week, found.day)}T${found.time}:00+09:00`);
    return [{ characterId: id, row, plan, ...found, at, late: !row.cleared && now >= at + LATE_MS }];
  })).sort((a, b) => a.at - b.at);
}
/** 둘 이상이 잡는데 이번 주 시간을 정하지 않은 남은 보스. */
export function unscheduled(entries: { id: string; rows: BossRow[]; plans: Record<string, BossPlanView> }[], now: number) {
  const week = weekStart(now);
  return entries.flatMap(({ id, rows, plans }) => rows.filter(row => row.partySize > 1 && !row.cleared && !planIn(plans[row.boss.key], week)).map(row => ({ characterId: id, row })));
}
/** 오늘이 이번 주의 몇 번째 날인지(0 목 ~ 6 수). */
export const planToday = (now: number) => Math.floor((now - Date.parse(`${weekStart(now)}T00:00:00+09:00`)) / 86_400_000);
/** 목록에 붙이는 짧은 시간("오늘 22:30", "토 21:00"). */
export const planLabel = (item: Pick<ScheduleItem, "day" | "time">, now: number) => `${item.day === planToday(now) ? "오늘" : PLAN_DAYS[item.day]} ${item.time}`;
