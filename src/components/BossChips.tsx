import { DIFFICULTY_LABEL, type Boss, type Difficulty } from "@/data/bosses";
import { eventUntil } from "@/services/event-bosses";

const DIFF_TONE: Record<Difficulty, string> = {
  easy: "bg-surface-3 text-ink-muted", normal: "bg-info/15 text-info", hard: "bg-danger/15 text-danger",
  chaos: "bg-[#7e22ce]/15 text-[#7e22ce] dark:text-[#d8b4fe]", extreme: "bg-warning/20 text-warning",
};
export function DifficultyChip({ difficulty }: { difficulty: Difficulty }) {
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${DIFF_TONE[difficulty]}`}>{DIFFICULTY_LABEL[difficulty]}</span>;
}

/** 이벤트 공지에서 찾은 종료일. 공지 링크가 있으면 누르면 공지를 연다. 끝났지만 이번 주기 처치 때문에 남은 보스는 "이벤트 종료"로 보인다. */
export function EventDate({ boss, now }: { boss: Boss; now: number }) {
  const endsAt = boss.event?.endsAt; if (endsAt == null) return null;
  const ended = endsAt <= now; const label = ended ? "이벤트 종료" : eventUntil(endsAt);
  const tone = `shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${ended ? "bg-surface-3 text-ink-faint" : "bg-warning/15 text-warning"}`;
  const title = `${new Date(endsAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })} 종료${boss.event?.title ? ` · ${boss.event.title}` : ""}`;
  return boss.event?.url ? <a className={`${tone} hover:underline`} href={boss.event.url} target="_blank" rel="noreferrer" title={title}>{label}</a>
    : <span className={tone} title={title}>{label}</span>;
}
