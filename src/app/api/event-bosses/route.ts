import { denied, json } from "@/services/access";
import { eventViews } from "@/services/event-sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * 결정석 가격표(로그인 없이 보는 화면)용 이벤트 기간. src/data/bosses.ts의 시즌 보스 중 이벤트 공지에서 기간을 찾은 것만 돌려준다.
 * 자동 감지 보스는 가격을 몰라 가격표에 넣지 않으므로 보내지 않는다.
 */
export async function GET() {
  try { return json({ now: Date.now(), events: (await eventViews()).filter(event => !event.auto) }); }
  catch { return denied("저장소에 연결할 수 없습니다.", 503); }
}
