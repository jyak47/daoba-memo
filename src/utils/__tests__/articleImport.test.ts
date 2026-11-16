import {describe,expect,it} from "vitest";
import {articleDescription,normalizeArticleUrl,readArticleHtml,recognizeArticle} from "../articleImport";

describe("WeChat article recognition",()=>{
  it("reads an ordinary competition webpage and excludes page navigation",()=>{
    const result=readArticleHtml('<title>创新设计大赛</title><nav>报名截止：2020年1月1日</nav><main><h1>创新设计大赛</h1><p>报名截止：2027年3月15日</p><p>作品提交：2027年4月20日</p><p>参赛资格：在校学生。作品要求：PDF格式。</p></main><footer>联系网站管理员</footer>');
    expect(result.title).toBe("创新设计大赛");
    expect(result.text).not.toContain("2020");
    const recognized=recognizeArticle(result.text,result.title);
    expect(recognized.deadlines.map(d=>d.value)).toEqual(["2027-03-15T23:59","2027-04-20T23:59"]);
    expect(recognized.notes).toContain("参赛资格");
    expect(normalizeArticleUrl("赛事 https://example.org/contest?year=2027#details")).toBe("https://example.org/contest?year=2027");
    expect(normalizeArticleUrl("http://example.org/news")).toBe("http://example.org/news");
  });
  it("extracts article content as inert text and decodes the title",()=>{
    const result=readArticleHtml('<meta property="og:title" content="A &amp; B 征稿"><div id="js_content"><p>研究主题：城市更新与可持续建筑。</p><p>截稿日期：2027年1月15日</p><script>window.pwned=true</script></div>');
    expect(result.title).toBe("A & B 征稿");
    expect(result.text).toContain("\n截稿日期");
    expect(result.text).not.toContain("pwned");
    expect(()=>readArticleHtml('<title>环境异常</title><p>访问过于频繁</p>')).toThrow(/正文/);
  });
  it("recognizes title, email and submission dates while excluding publication and event dates",()=>{
    const result=recognizeArticle("城市研究专题征稿\n发布日期：2026年11月1日\n截稿日期：2027年1月15日 17:30\n联系邮箱：editor@example.org\n字数：8000字\n会议时间：2027年4月2日");
    expect(result.title).toBe("城市研究专题征稿");
    expect(result.emails).toEqual(["editor@example.org"]);
    expect(result.deadlines).toMatchObject([{value:"2027-01-15T17:30",yearInferred:false}]);
    expect(result.notes).toContain("8000字");
  });
  it("keeps abstract and paper deadlines separate, including adjacent label lines",()=>{
    const result=recognizeArticle("国际学术会议2027\n摘要截止：2027-01-15\n全文截止时间\n2027年2月20日\n录用通知：2027年3月1日");
    expect(result.deadlines.map(d=>d.value)).toEqual(["2027-01-15T23:59","2027-02-20T23:59"]);
  });
  it("flags inferred years and never silently rolls an old explicit date forward",()=>{
    const inferred=recognizeArticle("学术期刊征稿\n截稿日期：1月15日","",new Date(2026,10,16));
    expect(inferred.deadlines[0]).toMatchObject({value:"2026-01-15T23:59",yearInferred:true});
    const explicit=recognizeArticle("往期专题\n截稿日期：2020年1月15日");
    expect(explicit.deadlines[0]!.value).toBe("2020-01-15T23:59");
  });
  it("rejects invalid calendar dates, accepts leap years and English month dates",()=>{
    expect(recognizeArticle("专题征稿\n截稿日期：2027年2月29日").deadlines).toEqual([]);
    expect(recognizeArticle("专题征稿\n截稿日期：2028年2月29日").deadlines).toHaveLength(1);
    const result=recognizeArticle("Call for papers\nPaper deadline: January 15, 2027\nAbstract deadline: 20 February 2027");
    expect(result.deadlines.map(d=>d.value)).toEqual(["2027-01-15T23:59","2027-02-20T23:59"]);
  });
  it("converts explicit AoE and UTC times to the machine's local timezone",()=>{
    const result=recognizeArticle("Call for papers\nPaper deadline: 2027-01-15 23:59 AoE\nAbstract deadline: 2027-01-10 12:00 UTC+8");
    expect(new Date(result.deadlines[0]!.value).toISOString()).toBe("2027-01-16T11:59:00.000Z");
    expect(new Date(result.deadlines[1]!.value).toISOString()).toBe("2027-01-10T04:00:00.000Z");
  });
  it("normalizes copied WeChat share text and rejects local or executable URLs",()=>{
    expect(normalizeArticleUrl("文章链接 https://mp.weixin.qq.com/s/abc。 ")).toBe("https://mp.weixin.qq.com/s/abc");
    for(const input of ["javascript:alert(1)","https://127.0.0.1/a","http://localhost/a","https://user@mp.weixin.qq.com/s/abc","https://mp.weixin.qq.com:444/s/a"]){
      expect(()=>normalizeArticleUrl(input)).toThrow();
    }
  });
  it("keeps notes within task storage limits and includes the selected date evidence",()=>{
    const result=recognizeArticle("某期刊征稿\n截稿日期：2027年5月1日\n"+"投稿主题：研究方向。".repeat(1000));
    const description=articleDescription(result,"editor@example.org",result.deadlines[0]);
    expect(description.length).toBeLessThanOrEqual(2000);
    expect(description).toContain("日期依据：截稿日期：2027年5月1日");
    expect(description).toContain("editor@example.org");
  });
});
