"use client";

import { useEffect, useRef } from "react";
import { bossLoot } from "@/data/boss-loot";
import { DIFFICULTY_LABEL, type Boss } from "@/data/bosses";
import { findIn } from "@/services/event-bosses";
import { lootMonth, lootShare, type LootView } from "@/services/loot";
import { lootPeriodLabel } from "./LootDialog";
import LootIcon from "./LootIcon";
import { button, eok, eokShort, number } from "./ui";

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

/** 한 달에 얻은 물욕템 전체(모든 캐릭터). 판매 전인 것을 먼저 보이고, 눌러서 판매가를 넣거나 고친다. */
export default function LootMonth({ month, loots, names, catalog, ignored, available, onRestore, onEdit, onClose }: { /** 숨긴 보스 분배 추천 수. onRestore는 모두 다시 보인다. */ ignored: number; /** 보스 분배에 연결했는지 */ available: boolean; onRestore: () => void; month: string; loots: LootView[]; names: Map<string, string>; catalog: Boss[]; onEdit: (loot: LootView, boss: Boss) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null); useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, []);
  const rows = loots.filter(loot => lootMonth(loot) === month).sort((a, b) => Number(b.price === null) - Number(a.price === null) || b.period.localeCompare(a.period));
  const total = rows.reduce((sum, loot) => sum + lootShare(loot), 0); const unsold = rows.filter(loot => loot.price === null).length;
  return <dialog ref={dialog} aria-labelledby="loot-month-title" onClose={onClose} onClick={event => { if (event.target === dialog.current) dialog.current?.close(); }}
    className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-2xl border border-line bg-surface-1 p-0 text-ink shadow-lg backdrop:bg-black/50">
    <div className="p-4 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div><h2 id="loot-month-title" className="text-lg font-bold tracking-tight">{Number(month.slice(5, 7))}월 물욕템</h2>
          <p className="mt-0.5 text-[13px] tabular-nums text-ink-muted">{rows.length}개 · 내 몫 <b className="font-semibold text-accent" title={`${number(total)} 메소`}>{eokShort(total)}</b>{unsold > 0 && ` · 판매 전 ${unsold}개`}</p></div>
        <button type="button" className={`${button} min-h-11 shrink-0`} onClick={() => dialog.current?.close()}>닫기</button>
      </div>
      {!rows.length && <p className="mt-4 text-pretty rounded-xl border border-dashed border-line-strong bg-surface-2 px-4 py-6 text-center text-sm text-ink-muted">이 달에 넣은 물욕템이 없습니다. 보스 목록이나 지난주 기록의 &apos;+ 물욕템&apos;으로 넣으세요.</p>}
      <ul className="mt-3">{rows.map(loot => { const boss = findIn(catalog, loot.boss);
        return <li key={loot.id} className="flex min-h-[64px] items-center gap-2.5 border-t border-line py-2">
          <LootIcon icon={bossLoot(loot.boss, loot.difficulty).find(item => item.name === loot.item.replace(/ 외 \d+개$/, ""))?.icon ?? ""} />
          <div className="min-w-0 flex-1"><p className="break-keep text-[15px] font-semibold">{loot.item}{loot.split && <span className="ml-1.5 whitespace-nowrap rounded-full bg-surface-3 px-2 py-0.5 text-xs font-medium text-ink-muted">보스 분배</span>}</p>
            <p className="text-[13px] tabular-nums text-ink-muted">{names.get(loot.characterId)} · {DIFFICULTY_LABEL[loot.difficulty]} {boss?.short ?? loot.boss} · {lootPeriodLabel(boss, loot.period)}</p></div>
          <div className="shrink-0 text-right tabular-nums">{loot.price === null ? <p className="text-sm font-semibold text-ink-muted">판매 전</p>
            : <><p className="font-bold text-accent" title={`${number(lootShare(loot))} 메소`}>{eokShort(lootShare(loot))}</p><p className="text-xs text-ink-faint max-sm:hidden">{eok(loot.price)} · {loot.fee}% · {loot.partySize}명</p></>}</div>
          {boss && <button type="button" className={`h-11 shrink-0 rounded-lg border px-2.5 text-[13px] font-semibold ${focus} ${loot.price === null ? "border-accent text-accent hover:bg-accent/10" : "border-line-strong hover:bg-surface-3"}`}
            aria-label={`${loot.item} ${loot.price === null ? "판매가 입력" : "수정"}`} onClick={() => onEdit(loot, boss)}>{loot.price === null ? "판매가" : "수정"}</button>}
        </li>; })}</ul>
      <p className="mt-3 text-pretty text-xs text-ink-faint">팔린 때가 아니라 얻은 주(목요일이 속한 달)에 넣습니다. 내 몫은 판매가에서 수수료를 빼고 인원으로 나눈 값이고, 보스 분배에서 넣은 것은 분배받은 금액입니다.</p>
      {!available && <p className="mt-1.5 text-xs text-ink-faint">보스 분배에 연결하지 못해 분배 추천을 확인하지 못했습니다.</p>}
      {ignored > 0 && <button type="button" className={`${button} mt-3 min-h-11`} onClick={onRestore}>숨긴 분배 추천 {ignored}건 다시 보기</button>}
    </div>
  </dialog>;
}
