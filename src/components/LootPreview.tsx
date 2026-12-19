"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes } from "react";
import { createPortal } from "react-dom";
import { DIFFICULTY_LABEL, type Boss, type Difficulty } from "@/data/bosses";
import { bossLoot, type LootItem } from "@/data/boss-loot";

type Preview = { anchor: HTMLButtonElement; level?: Difficulty; boss: Boss; difficulty?: Difficulty; items: LootItem[] };

function LootList({ preview }: { preview: Preview }) {
  const { boss, difficulty, items } = preview;
  const combined = !difficulty && boss.levels.length > 1 && boss.cycle !== "season";
  const levelCount = new Set(items.flatMap(item => item.difficulties)).size;
  return <>
    <div className="sticky top-0 flex items-center gap-2 border-b border-line bg-surface-2 px-4 py-3">
      <span className="font-bold">{boss.name}</span>
      {difficulty && <span className="text-xs font-semibold text-accent">{DIFFICULTY_LABEL[difficulty]}</span>}
      <span className="ml-auto text-xs font-semibold text-ink-muted">물욕템 {items.length}종</span>
    </div>
    {boss.cycle === "season" && <p className="px-4 pt-2 text-xs text-ink-muted">시즌 주요 보상 · 난이도별 획득 여부는 다를 수 있습니다.</p>}
    <ul className="divide-y divide-line px-3">
      {items.map(item => <li key={item.name} className="flex items-center gap-2.5 py-1.5">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-line bg-surface-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- 분배 사이트와 넥슨의 원본 픽셀 아이콘 */}
          <img src={item.icon} alt="" width={32} height={32} referrerPolicy="no-referrer"
            className="size-8 object-contain [image-rendering:pixelated]"
            onError={event => {
              const image = event.currentTarget;
              if (item.icon.startsWith("/boss-loot-icons/") && image.getAttribute("src") === item.icon) {
                image.src = "https://open.api.nexon.com/static/maplestory/item/icon/" + item.icon.split("/").pop()!.slice(0, -4);
              } else image.hidden = true;
            }} />
        </span>
        <span className="min-w-0 flex-1 break-keep text-[13px] font-medium">{item.name}</span>
        {combined && <span className="max-w-[36%] text-right text-[11px] font-semibold text-ink-muted">
          {item.difficulties.length === levelCount ? "전 난이도" : item.difficulties.map(level => DIFFICULTY_LABEL[level]).join(" · ")}
        </span>}
      </li>)}
    </ul>
  </>;
}

/** 가로 스크롤 표 밖에 하나만 렌더링한다. 난이도 칸을 가리지 않게 그 옆을 우선한다. */
export function useLootPreview() {
  const [active, setActive] = useState<Preview | null>(null);
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const dismissed = useRef<HTMLButtonElement | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const cancel = () => clearTimeout(timer.current);
  const close = useCallback(() => { clearTimeout(timer.current); setActive(null); }, []);
  const leave = () => { cancel(); timer.current = setTimeout(() => setActive(null), 150); };

  useLayoutEffect(() => {
    const box = panel.current;
    if (!box || !active) return;
    const position = () => {
      const anchor = active.anchor.getBoundingClientRect();
      const edge = active.anchor.closest("tr")?.querySelector("td")?.getBoundingClientRect().right ?? anchor.right;
      const { innerWidth: w, innerHeight: h } = window;
      const right = edge + 8;
      const beside = right + box.offsetWidth <= w - 10;
      const below = anchor.bottom + 8;
      const top = beside ? anchor.top + (anchor.height - box.offsetHeight) / 2
        : below + box.offsetHeight <= h - 10 ? below : anchor.top - box.offsetHeight - 8;
      box.style.left = (beside ? right : Math.max(10, Math.min(anchor.left, w - 10 - box.offsetWidth))) + "px";
      box.style.top = Math.max(10, Math.min(top, h - 10 - box.offsetHeight)) + "px";
    };
    position();
    box.scrollTop = 0;
    const scroll = (event: Event) => {
      if (event.target instanceof Node && box.contains(event.target)) return;
      // 키보드 포커스나 스크롤로 새 버튼이 포인터 아래에 온 직후에는 위치만 갱신한다.
      const rect = active.anchor.getBoundingClientRect();
      if (rect.bottom > 0 && rect.top < window.innerHeight && active.anchor.matches(":hover, :focus-visible")) position();
      else close();
    };
    document.addEventListener("scroll", scroll, true);
    return () => document.removeEventListener("scroll", scroll, true);
  }, [active, close]);

  useEffect(() => {
    if (!active) return;
    const outside = (event: Event) => {
      const target = event.target;
      if (target instanceof Node && (panel.current?.contains(target) || active.anchor.contains(target))) return;
      close();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") { dismissed.current = active.anchor; close(); }
    };
    document.addEventListener("keydown", escape);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    window.addEventListener("resize", close);
    return () => {
      cancel();
      document.removeEventListener("keydown", escape);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      window.removeEventListener("resize", close);
    };
  }, [active, close]);

  function trigger(boss: Boss, level?: Difficulty): ButtonHTMLAttributes<HTMLButtonElement> {
    const difficulty = boss.cycle === "season" ? undefined : level;
    const available = !boss.auto;
    const open = (anchor: HTMLButtonElement) => {
      cancel();
      if (!available || anchor === active?.anchor) return;
      const items = bossLoot(boss.key, difficulty);
      if (items.length) setActive({ boss, level, difficulty, anchor, items });
    };
    return {
      type: "button", disabled: !available,
      "aria-label": [boss.name, level && DIFFICULTY_LABEL[level], available && "물욕템"].filter(Boolean).join(" "),
      "aria-describedby": active?.boss.key === boss.key && active.level === level ? id : undefined,
      onPointerEnter: event => {
        dismissed.current = null;
        if (event.pointerType === "mouse") open(event.currentTarget);
      },
      onPointerMove: event => {
        if (event.pointerType === "mouse" && event.currentTarget !== dismissed.current && event.currentTarget !== active?.anchor) open(event.currentTarget);
      },
      onPointerLeave: event => { if (event.pointerType === "mouse") leave(); },
      onFocus: event => { if (event.currentTarget.matches(":focus-visible")) open(event.currentTarget); },
      onClick: event => {
        if (event.currentTarget === active?.anchor && event.detail > 0) { dismissed.current = active.anchor; close(); }
        else open(event.currentTarget);
      },
    };
  }

  const popup = active && createPortal(
    <div ref={panel} role="tooltip" id={id} onPointerEnter={cancel} onPointerLeave={event => { if (event.pointerType === "mouse") leave(); }}
      className="fixed z-[100] max-h-[min(74dvh,38rem)] w-[min(24rem,calc(100vw-20px))] overflow-y-auto overscroll-contain rounded-2xl border border-line-strong bg-surface-1 text-sm text-ink shadow-xl max-sm:max-h-[46dvh]">
      <LootList preview={active} />
    </div>, document.body);
  return { trigger, popup };
}
