import { utcIsoToLocalInput } from "./time";

export interface DeadlineCandidate {
  value: string;
  context: string;
  yearInferred: boolean;
  timezone: string;
}
export interface ArticleRecognition {
  title: string;
  text: string;
  emails: string[];
  deadlines: DeadlineCandidate[];
  notes: string;
}
export interface ArticleDraft {
  title: string;
  description: string;
  source_url: string;
  dueInput: string;
}

export function normalizeArticleUrl(input: string): string {
  const match = input.trim().match(/https?:\/\/[^\s<>"“”]+/i);
  const value = (match?.[0] ?? input.trim()).replace(/[。；，）)]+$/, "").replace(/&amp;/g, "&");
  const url = new URL(value);
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!["https:", "http:"].includes(url.protocol) || url.port || url.username || url.password
    || !host.includes(".") || /^(?:localhost|127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(host)
    || /^(?:172\.(?:1[6-9]|2\d|3[01])\.|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(host)
    || /\.(?:localhost|local)$/.test(host) || value.length > 4096) {
    throw new Error("请粘贴有效的网页或微信文章链接。");
  }
  url.hash = "";
  return url.href;
}

/** Parse inert markup only. No article HTML is ever mounted in the application. */
export function readArticleHtml(html: string): { title: string; text: string } {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const title = (doc.querySelector('meta[property="og:title"]')?.getAttribute("content")
    || doc.querySelector("#activity-name, h1")?.textContent || doc.title).trim();
  const content = doc.querySelector("#js_content, article, main, [role=main], .article-content, .article-body, #content") ?? doc.body;
  content.querySelectorAll("script,style,iframe,object,noscript,nav,header,footer,aside,form,[hidden],[aria-hidden=true]").forEach(node => node.remove());
  content.querySelectorAll("br,p,div,section,li,h1,h2,h3,tr").forEach(node => {
    node.appendChild(doc.createTextNode("\n"));
  });
  const text = (content.textContent ?? "").replace(/\u00a0/g, " ").replace(/[\t ]+/g, " ").replace(/\n\s*\n/g, "\n").trim();
  if (text.length < 20) throw new Error("未读到足够的文章正文，请复制正文后粘贴识别。");
  return { title, text: text.slice(0, 100000) };
}

const deadlineLabel = /截稿|截止|投稿时间|征稿时间|摘要提交|全文提交|论文提交|报名(?:时间|日期)|作品提交|提交作品|参赛报名|申报(?:时间|日期)|申请(?:时间|日期)|(?:submission|paper|abstract|manuscript|registration|application)\s*deadline|deadline|(?:paper|abstract|manuscript)\s*submission/i;
const otherLabel = /会议(?:时间|日期)|开幕|录用通知|录取通知|出版日期|conference\s*dates?|notification|publication\s*date/i;
const months = "January February March April May June July August September October November December".split(" ");

export function recognizeArticle(textInput: string, suppliedTitle = "", now = new Date()): ArticleRecognition {
  const text = textInput.replace(/\r\n?/g, "\n").replace(/\u00a0/g, " ").trim().slice(0, 100000);
  const lines = text.split("\n").map(line => line.trim()).filter(Boolean);
  const title = (suppliedTitle || lines.find(line => line.length >= 4 && line.length <= 200 && !/^https?:\/\//i.test(line)) || "").slice(0, 200);
  const articleYear = Number(title.match(/\b(20\d{2})\b/)?.[1]) || now.getFullYear();
  const deadlines: DeadlineCandidate[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const previous = lines[i - 1] ?? "";
    const prefix = previous.length <= 70 && !/\d/.test(previous) && deadlineLabel.test(previous) ? previous + " " : "";
    if (!deadlineLabel.test(line) && !prefix) continue;
    if (otherLabel.test(line) && !deadlineLabel.test(line)) continue;
    const context = (prefix + line).slice(0, 220);
    const numeric = /(?:(20\d{2})\s*[年/\.\-]\s*)?(\d{1,2})\s*[月/\.\-]\s*(\d{1,2})(?:\s*[日号])?(?:[,/\-]\s*(20\d{2}))?(?!\d)/g;
    const matches: {year: number; month: number; day: number; inferred: boolean; end: number}[] = [];
    for (const m of line.matchAll(numeric)) {
      // Do not interpret the tail of an ISO year or a date-like fraction as a date.
      if (m.index > 0 && /\d/.test(line[m.index - 1]!)) continue;
      matches.push({year: Number(m[1] || m[4] || articleYear), month: Number(m[2]), day: Number(m[3]), inferred: !m[1] && !m[4], end: m.index + m[0].length});
    }
    const english = /\b(?:(\d{1,2})\s+([A-Za-z]{3,9})\.?|([A-Za-z]{3,9})\.?\s+(\d{1,2}))(?:,?\s+(20\d{2}))\b/g;
    for (const m of line.matchAll(english)) {
      const name = (m[2] || m[3])!.toLowerCase();
      const month = months.findIndex(value => value.toLowerCase().startsWith(name)) + 1;
      if (month) matches.push({year:Number(m[5]),month,day:Number(m[1] || m[4]),inferred:false,end:m.index+m[0].length});
    }
    for (const date of matches) {
      const valid = new Date(Date.UTC(date.year, date.month - 1, date.day));
      if (valid.getUTCFullYear() !== date.year || valid.getUTCMonth() !== date.month - 1 || valid.getUTCDate() !== date.day) continue;
      const suffix = line.slice(date.end);
      const time = suffix.match(/^\s*(?:[（(]?\s*)?(\d{1,2})\s*[:：时]\s*(\d{2})(?:分)?/);
      const hour = time ? Number(time[1]) : 23;
      const minute = time ? Number(time[2]) : 59;
      if (hour > 23 || minute > 59) continue;
      const zone = context.match(/\bAoE\b|Anywhere on Earth|\bUTC(?:\s*[+-]\s*\d{1,2}(?::\d{2})?)?|\bGMT(?:\s*[+-]\s*\d{1,2}(?::\d{2})?)?|北京时间|中国标准时间|\b(?:PST|PDT|EST|EDT|CET|CEST)\b/i)?.[0] ?? "";
      const offsets: Record<string, number> = {aoe:-720, "anywhere on earth":-720, "北京时间":480, "中国标准时间":480, pst:-480,pdt:-420,est:-300,edt:-240,cet:60,cest:120,utc:0,gmt:0};
      let offset = offsets[zone.toLowerCase()];
      const utcOffset = zone.match(/(?:UTC|GMT)\s*([+-])\s*(\d{1,2})(?::(\d{2}))?/i);
      if (utcOffset) offset = (utcOffset[1] === "+" ? 1 : -1) * (Number(utcOffset[2])*60+Number(utcOffset[3] || 0));
      if (offset !== undefined && Math.abs(offset) > 14*60) continue;
      const pad = (v:number) => String(v).padStart(2,"0");
      let value = `${date.year}-${pad(date.month)}-${pad(date.day)}T${pad(hour)}:${pad(minute)}`;
      if (offset !== undefined) value = utcIsoToLocalInput(new Date(Date.UTC(date.year,date.month-1,date.day,hour,minute)-offset*60000).toISOString());
      if (!deadlines.some(candidate => candidate.value === value && candidate.context === context)) {
        deadlines.push({value,context,yearInferred:date.inferred,timezone:zone});
      }
    }
  }
  const emails = [...new Set(text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) ?? [])].slice(0, 15);
  const relevant = lines.filter(line => /征稿|投稿|字数|研究方向|主题|篇幅|格式|submission|scope|word limit|主题方向|版面费|注册费|邮箱|报名|参赛|比赛|竞赛|作品|奖项|费用|资格|要求|申报|申请|registration|eligibility|competition|entry fee/i.test(line));
  const notes = relevant.join("\n").slice(0, 1300);
  return {title,text,emails,deadlines:deadlines.slice(0,30),notes};
}

export function articleDescription(result: ArticleRecognition, email: string, deadline?: DeadlineCandidate): string {
  return [email.trim() ? `联系邮箱：${email.trim()}` : "", deadline ? `日期依据：${deadline.context}` : "",
    result.notes ? `关键信息摘录：\n${result.notes}` : `原文摘录：\n${result.text.slice(0,1300)}`].filter(Boolean).join("\n\n").slice(0,2000);
}
