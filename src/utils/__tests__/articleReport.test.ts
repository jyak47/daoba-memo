import {expect,it} from "vitest";
import {recognizeArticle} from "../articleImport";
it("活动报道不会把举办日期识别成投稿截止日期",()=>{
 const result=recognizeArticle("11月14日，2026年江苏省研究生公共治理与应急决策科研创新实践大赛在南京审计大学浦口校区举行。本届大赛推动研究生实践创新能力发展。","2026年江苏省研究生公共治理与应急决策科研创新实践大赛成功举办");
 expect(result.deadlines).toEqual([]);
 expect(result.title).toContain("成功举办");
});
