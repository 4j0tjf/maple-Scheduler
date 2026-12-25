import { Attempts } from "./accounts";

/**
 * 아이디별 비밀번호 실패 5회/10분. 로그인 API가 세고 관리자 API가 푼다.
 * Next는 API마다 모듈을 따로 묶을 수 있어, 같은 기록을 보도록 프로세스 전역에 하나만 둔다.
 */
const shared = globalThis as typeof globalThis & { __schedulerLoginFailures?: Attempts };
export const loginFailures = shared.__schedulerLoginFailures ??= new Attempts(5, 10 * 60_000);
