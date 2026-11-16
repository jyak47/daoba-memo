import { useEffect, useRef, useState } from "react";
import { FileText, Link2, Sparkles } from "lucide-react";
import { api } from "@/services/api";
import { tr, useI18n } from "@/i18n";
import { useAppData } from "@/hooks/useAppData";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Buttons";
import { articleDescription, normalizeArticleUrl, readArticleHtml, recognizeArticle, type ArticleDraft, type ArticleRecognition } from "@/utils/articleImport";

export default function ArticleImportModal({onClose, onContinue}: {onClose:()=>void; onContinue:(draft:ArticleDraft)=>void}) {
  useI18n();
  const {state} = useAppData();
  const [url,setUrl] = useState("");
  const [body,setBody] = useState("");
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [result,setResult] = useState<ArticleRecognition|null>(null);
  const [title,setTitle] = useState("");
  const [email,setEmail] = useState("");
  const [selected,setSelected] = useState("");
  const active = useRef(true);
  const inFlight = useRef(false);
  useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
  function showResult(next:ArticleRecognition) {
    setResult(next);setTitle(next.title);setEmail(next.emails.join("；"));
    setSelected(next.deadlines.length===1 && !next.deadlines[0]!.yearInferred ? "0" : "");
  }
  async function recognize(fromLink:boolean) {
    if(inFlight.current)return;
    setError("");
    let normalized="";
    try { if(url.trim())normalized=normalizeArticleUrl(url); }
    catch {setError(tr("请粘贴有效的网页或微信文章链接。"));return;}
    if(fromLink && !normalized){setError(tr("请先粘贴微信推文或网页链接。"));return;}
    if(!fromLink && body.trim().length<20){setError(tr("请粘贴至少 20 字的文章正文。"));return;}
    inFlight.current=true;setBusy(true);
    try {
      if(fromLink){
        const html=await api.fetchWechatArticle(normalized);
        if(!active.current)return;
        const article=readArticleHtml(html);
        setBody(article.text);setUrl(normalized);
        showResult(recognizeArticle(article.text,article.title));
      }else{
        showResult(recognizeArticle(body));
        if(normalized)setUrl(normalized);
      }
    }catch(e){if(active.current)setError(e instanceof Error ? e.message : String(e));}
    finally{inFlight.current=false;if(active.current)setBusy(false);}
  }
  const deadline = selected!=="" ? result?.deadlines[Number(selected)] : undefined;
  const duplicate = !!url && state.tasks.some(task=>task.source_url===url);
  return <Modal open title={tr("导入推文 / 网页")} width={580} onClose={onClose}>
    <div className="flex flex-col gap-3.5">
      <p className="text-xs leading-relaxed text-[var(--text-secondary)]">{tr("粘贴微信推文或网页链接，识别标题、关键日期和联系邮箱。投稿、比赛、报名等事项都能记，核对后保存为待办。")}</p>
      {!result ? <>
        <label className="text-xs font-medium" htmlFor="article-url">{tr("微信推文或网页链接")}</label>
        <input id="article-url" autoFocus className="field-input" placeholder="https://…（网页或微信推文）" value={url} maxLength={4096} disabled={busy} onChange={e=>setUrl(e.target.value)}/>
        <Button variant="primary" disabled={busy} onClick={()=>void recognize(true)}><Link2 size={14}/>{busy?tr("正在读取文章…"):tr("读取链接并识别")}</Button>
        <div className="border-t border-[var(--glass-border)] pt-3">
          <label className="mb-1.5 block text-xs font-medium" htmlFor="article-body">{tr("也可以直接粘贴正文")}</label>
          <p className="mb-2 text-xs text-[var(--text-secondary)]">{tr("网页无法读取、需要登录或验证时，可复制正文到这里；图片中的文字需先提取。首行建议保留标题。")}</p>
          <textarea id="article-body" className="field-input min-h-[150px] resize-y" placeholder={tr("在这里粘贴投稿、比赛、活动等内容的标题和正文…")} value={body} maxLength={100000} disabled={busy} onChange={e=>setBody(e.target.value)}/>
          <Button className="mt-2" disabled={busy} onClick={()=>void recognize(false)}><FileText size={14}/>{tr("识别粘贴正文")}</Button>
        </div>
      </> : <>
        <div role="status" className="rounded-xl border border-[var(--glass-border)] bg-[var(--accent-soft)] p-3 text-xs leading-relaxed">
          <div className="mb-1 flex items-center gap-1.5 font-medium"><Sparkles size={14}/>{tr("识别完成，请核对")}</div>
          {tr("本地规则识别可能遗漏信息。未注明时间的日期按当天 23:59；未注明时区的日期按本机时区。请以原文为准。")}
        </div>
        {duplicate && <p role="status" className="text-xs text-[var(--urgent-text)]">{tr("已有任务关联这篇文章，继续保存会新增一条任务。")}</p>}
        <label className="text-xs font-medium" htmlFor="article-title">{tr("事项名称")}</label>
        <input id="article-title" className="field-input" maxLength={200} value={title} onChange={e=>setTitle(e.target.value)}/>
        <label className="text-xs font-medium" htmlFor="article-deadline">{tr("选择关键日期")}</label>
        <select id="article-deadline" className="field-input" value={selected} onChange={e=>setSelected(e.target.value)}>
          <option value="">{tr("暂不设置，下一步手动填写")}</option>
          {result.deadlines.map((candidate,index)=><option key={index} value={index}>{candidate.value.replace("T"," ")} · {candidate.context.slice(0,70)}{candidate.yearInferred?` · ${tr("年份为推测，请核对")}`:""}</option>)}
        </select>
        {result.deadlines.length===0 && <p className="text-xs text-[var(--text-secondary)]">{tr("未识别到明确的关键日期。你可以在下一步手动填写，也可先保存原文。")}</p>}
        {result.deadlines.length>1 && <p className="text-xs text-[var(--text-secondary)]">{tr("发现多个日期，请选择你要跟进的报名、提交或截止日期。")}</p>}
        {deadline && <p className="text-xs leading-relaxed text-[var(--text-secondary)]">{deadline.context}<br/>{deadline.timezone?tr("已按原文时区转换为本机时间。") : tr("原文未注明时区，当前按本机时间。")}{deadline.yearInferred && ` ${tr("年份为推测，请核对")}`}{new Date(deadline.value).getTime()<Date.now() && ` ${tr("该日期已过期，请核对文章年份。")}`}</p>}
        <label className="text-xs font-medium" htmlFor="article-email">{tr("联系邮箱")}</label>
        <input id="article-email" className="field-input" value={email} maxLength={500} placeholder={tr("未识别到邮箱，可手动补充")} onChange={e=>setEmail(e.target.value)}/>
        <details className="text-xs text-[var(--text-secondary)]"><summary className="cursor-pointer">{tr("查看识别的正文与相关要求")}</summary><pre className="selectable mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-words font-sans leading-relaxed">{result.text}</pre></details>
        <p className="text-xs text-[var(--text-muted)]">{tr("保存内容包含原文链接、邮箱及关键信息摘录（最多 2000 字），不保存完整网页或图片。")}</p>
        <div className="flex justify-between border-t border-[var(--glass-border)] pt-3">
          <Button onClick={()=>{setResult(null);setError("");}}>{tr("返回修改正文")}</Button>
          <Button variant="primary" disabled={!title.trim()} onClick={()=>onContinue({title:title.trim(),description:articleDescription(result,email,deadline),source_url:url,dueInput:deadline?.value ?? ""})}>{tr("下一步：确认任务与提醒")}</Button>
        </div>
      </>}
      {error && <div role="alert" className="rounded-lg border border-[var(--glass-border)] p-3 text-xs leading-relaxed text-[var(--urgent-text)]">{error}</div>}
    </div>
  </Modal>;
}
