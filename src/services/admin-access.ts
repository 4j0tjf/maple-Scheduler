import { timingSafeEqual } from "node:crypto";
import { viaPublicTunnel } from "@/lib/site";
import { denied } from "./access";

/**
 * 계정 관리 API의 문지기. 시세 사이트(maple-market) 서버가 이 PC 안에서만 부른다.
 * 관리자 로그인(Cloudflare Access·ADMIN_TOKEN)은 시세 사이트가 확인하고, 여기서는 두 서버만 아는 SCHEDULER_ADMIN_TOKEN을 확인한다.
 * 터널로 들어온 요청은 토큰이 맞아도 막는다. 토큰을 설정하지 않으면 기능이 꺼진다.
 */
export function adminDenied(request: Request): Response | null {
  if (viaPublicTunnel(request.headers)) return denied("찾을 수 없습니다.", 404);
  const secret = process.env.SCHEDULER_ADMIN_TOKEN;
  if (!secret || secret.length < 32) return denied("스케줄러 서버에 SCHEDULER_ADMIN_TOKEN이 없습니다. npm run admin:token을 실행하세요.", 503);
  const expected = Buffer.from(secret); const actual = Buffer.from(request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "");
  return expected.length === actual.length && timingSafeEqual(expected, actual) ? null : denied("관리자 인증이 필요합니다.", 401);
}
