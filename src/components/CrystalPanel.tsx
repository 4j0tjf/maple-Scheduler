"use client";

import { useEffect, useMemo, useState } from "react";
import { CYCLE_LABEL, maxPartyOf, PRICE_BASIS, shareOf, topPrice, type Cycle } from "@/data/bosses";
import { api } from "@/services/client";
import { bossCatalog, priceBosses, type EventBossView } from "@/services/event-bosses";
import BossIcon from "./BossIcon";
import { useLootPreview } from "./LootPreview";
import { DifficultyChip, EventDate } from "./BossChips";
import { card, eok, number } from "./ui";

const change = (price: number, previous: number | undefined) => {
  if (!previous || previous === price) return <span className="text-ink-faint">—</span>;
  const rate = (price - previous) / previous;
  return <span className={rate < 0 ? "text-info" : "text-danger"} title={`이전 ${number(previous)} 메소`}>{rate < 0 ? "▼" : "▲"} {Math.abs(rate * 100).toFixed(1)}%</span>;
};
const SECTIONS: { cycle: Cycle; title: string; note: string }[] = [
  { cycle: "weekly", title: "주간 보스", note: "매주 목요일 0시 초기화 · 예상 수익에는 캐릭터당 12마리까지" },
  { cycle: "monthly", title: "월간 보스", note: "매월 1일 0시 초기화" },
  { cycle: "season", title: "시즌·이벤트 보스", note: "주간 12마리와 따로 셈 · 가격 미정인 보스는 수익에서 제외됩니다" },
];

/**
 * 주간보스 결정석 가격 탭. 보스·난이도별 1인 판매가와 파티 인원으로 나눈 몫을 보여준다.
 * 로그인하지 않아도 볼 수 있다. 가격이 등록된 시즌 보스는 항상 남기고, 넥슨 스케줄러에서 자동 감지한 이벤트 보스는 가격 미정으로 추가했다가
 * 이벤트 기간이 끝나면 뺀다. 이벤트 공지에서 찾은 종료일을 보스 이름 옆에 붙인다(/api/event-bosses).
 */
export default function CrystalPanel() {
  const loot = useLootPreview();
  const [party, setParty] = useState(1); const [sort, setSort] = useState<"price" | "boss">("boss");
  const [events, setEvents] = useState<{ now: number; events: EventBossView[] } | null>(null);
  useEffect(() => {
    let alive = true;
    // 못 받으면 기간 없이 모든 보스를 보여 준다.
    api<{ now: number; events: EventBossView[] }>("/api/event-bosses").then(data => { if (alive) setEvents(data); }, () => {});
    return () => { alive = false; };
  }, []);
  const now = events?.now ?? 0;
  const catalog = useMemo(() => priceBosses(bossCatalog(events?.events ?? []), now), [events, now]);
  return <div className="min-w-0 space-y-6">
    {loot.popup}
    <header className="flex flex-wrap items-end justify-between gap-4 max-lg:pr-12">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">결정석 <span className="text-accent">가격</span></h1>
        <p className="mt-1 text-sm text-ink-muted">강렬한 힘의 결정 판매가 · {PRICE_BASIS}</p>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          {loot.positionControl}
          <p className="text-xs text-ink-faint">보스나 난이도에 마우스를 올리거나 탭하세요.</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <div role="radiogroup" aria-label="파티 인원" className="flex items-center gap-1 rounded-xl border border-line bg-surface-1 p-1 shadow-card">
          <span className="px-2 text-xs font-semibold text-ink-muted">인원</span>
          {[1, 2, 3, 4, 5, 6].map(size => <button key={size} type="button" role="radio" aria-checked={party === size} onClick={() => setParty(size)}
            className={`min-w-9 rounded-lg px-2 py-1 text-sm font-semibold tabular-nums ${party === size ? "bg-accent text-accent-ink" : "text-ink-muted hover:bg-surface-2 hover:text-ink"}`}>{size}</button>)}
        </div>
        <div role="radiogroup" aria-label="정렬" className="flex rounded-xl border border-line bg-surface-1 p-1 text-sm font-semibold shadow-card">
          {([["boss", "보스순"], ["price", "가격순"]] as const).map(([key, label]) => <button key={key} type="button" role="radio" aria-checked={sort === key} onClick={() => setSort(key)}
            className={`rounded-lg px-3 py-1 ${sort === key ? "bg-surface-3 text-ink" : "text-ink-muted hover:text-ink"}`}>{label}</button>)}
        </div>
      </div>
    </header>

    {SECTIONS.map(section => {
      const bosses = catalog.filter(boss => boss.cycle === section.cycle);
      if (!bosses.length) return null;
      const sorted = sort === "price" ? [...bosses].sort((a, b) => topPrice(b) - topPrice(a)) : bosses;
      return <section key={section.cycle} className={card} aria-labelledby={`crystal-${section.cycle}`}>
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id={`crystal-${section.cycle}`} className="text-base font-bold tracking-tight">{section.title} <span className="text-accent">{bosses.length}종</span></h2>
          <p className="text-xs text-ink-faint">{section.note}</p>
        </div>
        <div className="overflow-x-auto"><table className="w-full min-w-[600px] table-fixed whitespace-nowrap text-left text-sm">
          {/* 세 표(주간·월간·시즌)의 열이 같은 자리에 오도록 폭을 고정한다. */}
          <colgroup><col className="w-[34%]" /><col className="w-[14%]" /><col className="w-[18%]" /><col className="w-[20%]" /><col className="w-[14%]" /></colgroup>
          <thead className="border-b border-line text-xs text-ink-muted"><tr>
            <th scope="col" className="py-2 pr-3 font-semibold">보스</th><th scope="col" className="px-3 py-2 font-semibold">난이도</th>
            <th scope="col" className="px-3 py-2 text-right font-semibold">1인 판매가</th>
            <th scope="col" className="px-3 py-2 text-right font-semibold">{party}인 파티 몫</th>
            <th scope="col" className="px-3 py-2 text-right font-semibold">9/17 대비</th>
          </tr></thead>
          {sorted.map(boss => <tbody key={boss.key} className="hover:bg-surface-2 focus-within:bg-surface-2">{boss.levels.map((level, index) => {
            const max = maxPartyOf(boss, level.difficulty); const size = Math.min(party, max);
            return <tr key={`${boss.key}-${level.difficulty}`} className={index === boss.levels.length - 1 ? "border-b border-line" : ""}>
              {index === 0 && <th scope="rowgroup" rowSpan={boss.levels.length} className="py-2.5 pr-3 align-middle font-normal">
                <button {...loot.trigger(boss)} className="flex w-full items-center gap-2.5 rounded-lg text-left enabled:cursor-help enabled:hover:text-accent focus-visible:outline-2 focus-visible:outline-accent">
                  <BossIcon boss={boss} size="md" />
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{boss.name}</span>
                    <span className="block text-xs tabular-nums text-ink-faint">{boss.auto ? "레벨·인원 미확인" : `Lv.${boss.level} · 최대 ${boss.maxParty}인${boss.partyOverride ? "*" : ""}`}</span>
                  </span>
                </button>
                {(boss.auto || boss.cycle !== "weekly") && <span className="mt-1 flex flex-wrap gap-1 sm:pl-[54px]">
                  <span className="rounded-full bg-surface-3 px-2 py-0.5 text-[11px] font-semibold text-ink-muted" title={boss.auto ? boss.note : undefined}>
                    {boss.auto ? "이벤트·자동 감지" : CYCLE_LABEL[boss.cycle]}
                  </span>
                  {events && <EventDate boss={boss} now={now} />}
                </span>}
                {boss.note && <span className="mt-1 block whitespace-normal text-xs text-ink-faint sm:pl-[54px]">{boss.note}</span>}
              </th>}
              <td className="px-3"><button {...loot.trigger(boss, level.difficulty)}
                className="rounded-lg py-2.5 enabled:cursor-help focus-visible:outline-2 focus-visible:outline-accent">
                <DifficultyChip difficulty={level.difficulty} />
              </button></td>
              {boss.auto ? <><td className="px-3 py-2.5 text-right text-xs text-ink-faint" title={boss.note}>가격 미정</td><td className="px-3 py-2.5 text-right text-ink-faint">—</td></> : <>
                <td className="px-3 py-2.5 text-right tabular-nums" title={`${number(level.price)} 메소`}>{eok(level.price)}</td>
                <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-accent" title={`${number(shareOf(level.price, size))} 메소`}>
                  {eok(shareOf(level.price, size))}{size < party && <span className="ml-1 text-[11px] font-normal text-ink-faint">({max}인)</span>}</td></>}
              <td className="px-3 py-2.5 text-right text-xs tabular-nums">{change(level.price, level.previous)}</td>
            </tr>;
          })}</tbody>)}
        </table></div>
        {section.cycle === "weekly" && <p className="mt-3 text-xs text-ink-faint">* 익스트림 스우는 최대 2인. 파티 몫은 1인 판매가 ÷ 인원에서 소수점을 버린 값입니다. 9/17 대비는 2026-09-17 패치 전 가격과 비교한 변동입니다(검은 마법사는 2026-10-01 적용).</p>}
      </section>;
    })}
  </div>;
}
