# 刀疤备忘录

Windows 桌面备忘录，基于 [CheckIt](https://github.com/Zane-up/CheckIt) 的 MIT 许可源码继续开发，保留上游许可与贡献历史。

当前版本 **0.9.0**。支持微信推文和普通网页导入，适用于投稿、比赛、报名及其他事项。采用本地规则识别标题、关键日期、联系邮箱和要求，核对后保存，不需要 AI API 密钥。网页需要登录、验证码、动态加载或纯图片时，可改为粘贴正文。

## 便携使用

解压便携包，双击“刀疤备忘录.exe”，无需安装。支持 Windows 10/11 x64，使用系统 WebView2 Runtime。

程序同目录必须保留 `portable.flag`。任务、设置、自动/手动备份、日志和 WebView 缓存均在同目录 `Data` 中。更换位置或电脑前先退出程序，再移动整个文件夹。仅复制 EXE 不会带走任务。

应用支持桌面悬浮窗、分类、搜索排序、多级提醒、最近删除、本地备份恢复、深色/浅色主题。便携版的系统通知采用系统通知库默认通道，居中弹窗提醒可在设置中独立启用。

发布的便携包不含个人任务数据。已使用的电脑可通过“设置 → 本地备份与恢复”导出/导入数据；手动迁移数据库前必须退出程序。

## 开发与打包

环境：Node.js >= 22.12、Rust stable MSVC、Visual Studio C++ 工具链、Windows WebView2。

```powershell
npm ci
npm test
npm run build
cd src-tauri
cargo test --locked
cd ..
powershell -ExecutionPolicy Bypass -File scripts/build-portable.ps1
```

便携产物位于 `portable-dist`。也可运行 `npm run tauri -- dev` 开发，或 `npm run tauri -- build` 生成安装包。没有 portable.flag 时仍使用系统应用数据目录 `%APPDATA%/com.checkit.desktop`。

前端 `src`，Rust 后端 `src-tauri/src`，便携存储路由 `src-tauri/src/storage.rs`，导入规则 `src/utils/articleImport.ts`。

图标由使用者提供，源图保留在 `scripts/brand-source.jpg`。生成：安装 Pillow 后执行 `python scripts/generate-icon.py` 和 `npx tauri icon scripts/app-icon.png`。

上游部署和功能文档保留于 [docs/UPSTREAM-README.md](docs/UPSTREAM-README.md)。本仓库不提交个人数据库、任务备份、构建缓存及认证信息。
