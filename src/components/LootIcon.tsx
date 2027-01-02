"use client";

/** 물욕템 아이콘. 분배 사이트에 없는 그림은 넥슨 원본으로 바꾸고, 그것도 없으면 숨긴다. */
export default function LootIcon({ icon }: { icon: string }) {
  return <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg border border-line bg-surface-2">
    {/* eslint-disable-next-line @next/next/no-img-element -- 분배 사이트와 넥슨의 원본 픽셀 아이콘 */}
    {icon && <img src={icon} alt="" width={32} height={32} loading="lazy" referrerPolicy="no-referrer"
      className="size-7 object-contain [image-rendering:pixelated]"
      onError={event => {
        const image = event.currentTarget;
        if (icon.startsWith("/boss-loot-icons/") && image.getAttribute("src") === icon) {
          image.src = "https://open.api.nexon.com/static/maplestory/item/icon/" + icon.split("/").pop()!.slice(0, -4);
        } else image.hidden = true;
      }} />}
  </span>;
}
