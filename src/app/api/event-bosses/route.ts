import { denied, json } from "@/services/access";
import { eventViews } from "@/services/event-sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * 결정석 가격표(로그인 없이 보는 화면)용 이벤트 보스. 이벤트 기간을 찾은 시즌 보스와 자동 감지 보스(가격 미정)다.
 * 보스 이름·난이도·이벤트 공지 제목·종료일만 있고 계정이나 캐릭터 정보는 없다.
 */
export async function GET() {
  try { return json({ now: Date.now(), events: await eventViews() }); }
  catch { return denied("저장소에 연결할 수 없습니다.", 503); }
}
