/**
 * 시세 사이트 관리자 화면(/admin)의 스케줄러 계정 관리를 켠다. 서버 PC에서 한 번 실행한다.
 *
 *   npm run admin:token -- ..\maple-market
 *
 * 두 프로젝트의 .env에 같은 SCHEDULER_ADMIN_TOKEN을 넣는다. 한쪽에만 있으면 다른 쪽에 복사하고, 값은 출력하지 않는다.
 */
import { parse } from "dotenv";
import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import path from "node:path";

const NAME = "SCHEDULER_ADMIN_TOKEN";
function main() {
  const market = process.argv[2];
  if (!market) throw new Error("시세 사이트 폴더를 넣으세요. 예: npm run admin:token -- ..\\maple-market");
  const files = [path.resolve(".env"), path.resolve(market, ".env")];
  for (const file of files) if (!existsSync(file)) throw new Error(`${file} 파일이 없습니다.`);
  const saved = files.map(file => parse(readFileSync(file, "utf8"))[NAME] || null);
  if (saved[0] && saved[1] && saved[0] !== saved[1]) throw new Error(`두 .env의 ${NAME}이 다릅니다. 한쪽 줄을 지우고 다시 실행하세요.`);
  const token = saved[0] ?? saved[1] ?? randomBytes(32).toString("hex");
  if (token.length < 32) throw new Error(`${NAME}은 32자 이상이어야 합니다. 두 .env에서 줄을 지우고 다시 실행하세요.`);
  files.forEach((file, index) => { if (!saved[index]) appendFileSync(file, `\n# 시세 사이트 /admin의 스케줄러 계정 관리용. 두 서버의 값이 같아야 한다.\n${NAME}="${token}"\n`); });
  console.log("계정 관리 토큰 준비 완료(값은 출력하지 않습니다). 두 웹 서비스를 다시 시작하세요.");
}
try { main(); } catch (error) { console.error(`✗ ${error instanceof Error ? error.message : error}`); process.exit(1); }
