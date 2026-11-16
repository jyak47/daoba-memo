import {fireEvent,render,screen,waitFor} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {beforeEach,expect,it,vi} from "vitest";
const mocks=vi.hoisted(()=>({fetch:vi.fn(),tasks:[] as {source_url:string}[]}));
vi.mock("@/services/api",()=>({api:{fetchWechatArticle:mocks.fetch}}));
vi.mock("@/hooks/useAppData",()=>({useAppData:()=>({state:{tasks:mocks.tasks}})}));
import ArticleImportModal from "../ArticleImportModal";
const body="城市建筑期刊专题征稿\n摘要截止：2027年1月10日\n全文截止：2027年2月15日\n联系邮箱：editor@example.org\n投稿要求：8000字。";
beforeEach(()=>{mocks.fetch.mockReset();mocks.tasks=[];});

it("recognizes pasted text, requires a date selection for multiple deadlines and hands a draft to the task form",async()=>{
  const next=vi.fn();render(<ArticleImportModal onClose={()=>{}} onContinue={next}/>);
  fireEvent.change(screen.getByLabelText("也可以直接粘贴正文"),{target:{value:body}});
  await userEvent.click(screen.getByRole("button",{name:"识别粘贴正文"}));
  expect(screen.getByLabelText("事项名称")).toHaveProperty("value","城市建筑期刊专题征稿");
  expect(screen.getByLabelText("选择关键日期")).toHaveProperty("value","");
  expect(next).not.toHaveBeenCalled();
  await userEvent.selectOptions(screen.getByLabelText("选择关键日期"),"1");
  await userEvent.click(screen.getByRole("button",{name:"下一步：确认任务与提醒"}));
  expect(next).toHaveBeenCalledWith(expect.objectContaining({dueInput:"2027-02-15T23:59",source_url:"",description:expect.stringContaining("editor@example.org")}));
});
it("reads a URL and previews its metadata without saving",async()=>{
  mocks.fetch.mockResolvedValue(`<meta property="og:title" content="期刊专题征稿"><div id="js_content"><p>${body.replaceAll("\n","</p><p>")}</p></div>`);
  const next=vi.fn();render(<ArticleImportModal onClose={()=>{}} onContinue={next}/>);
  fireEvent.change(screen.getByLabelText("微信推文或网页链接"),{target:{value:"https://mp.weixin.qq.com/s/test"}});
  await userEvent.click(screen.getByRole("button",{name:"读取链接并识别"}));
  await screen.findByText("识别完成，请核对");
  expect(mocks.fetch).toHaveBeenCalledWith("https://mp.weixin.qq.com/s/test");
  expect(next).not.toHaveBeenCalled();
});
it("keeps pasted text available when WeChat fails, allowing offline recognition",async()=>{
  mocks.fetch.mockRejectedValue(new Error("微信需要验证"));
  render(<ArticleImportModal onClose={()=>{}} onContinue={()=>{}}/>);
  fireEvent.change(screen.getByLabelText("微信推文或网页链接"),{target:{value:"https://mp.weixin.qq.com/s/test"}});
  fireEvent.change(screen.getByLabelText("也可以直接粘贴正文"),{target:{value:body}});
  await userEvent.click(screen.getByRole("button",{name:"读取链接并识别"}));
  await waitFor(()=>expect(screen.getByRole("alert").textContent).toContain("微信需要验证"));
  expect(screen.getByLabelText("也可以直接粘贴正文")).toHaveProperty("value",body);
  await userEvent.click(screen.getByRole("button",{name:"识别粘贴正文"}));
  expect(screen.getByText("识别完成，请核对")).toBeTruthy();
});
it("does not fetch invalid URLs and does not preselect an inferred year",async()=>{
  render(<ArticleImportModal onClose={()=>{}} onContinue={()=>{}}/>);
  fireEvent.change(screen.getByLabelText("微信推文或网页链接"),{target:{value:"javascript:alert(1)"}});
  await userEvent.click(screen.getByRole("button",{name:"读取链接并识别"}));
  expect(mocks.fetch).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("微信推文或网页链接"),{target:{value:""}});
  fireEvent.change(screen.getByLabelText("也可以直接粘贴正文"),{target:{value:"城市建筑期刊专题征稿\n截稿日期：1月15日\n投稿要求：8000字。"}});
  await userEvent.click(screen.getByRole("button",{name:"识别粘贴正文"}));
  expect(screen.getByLabelText("选择关键日期")).toHaveProperty("value","");
});
