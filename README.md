# daily-planner

个人日常安排 App（单用户 · 本地优先的网页版）。网页部署在 GitHub Pages，任务先保存在浏览器。登录后通过 Supabase 在设备之间同步。

从今日面板进入周常安排，可分别导入工作、学习和游戏规划。状态栏可以在 WORK、GAME 和 ECO 之间切换。检测到本机游戏运行时会进入 GAME，退出后回到选定状态。任务工坊支持保存带次数的小任务模板，全部达标后自动完成并结算积分。

游戏计时详情显示本周预算、实际用时和近期结算记录。计时器继续在 Windows 后台记录，计时电脑登录并联网打开网页时，已结算记录会随计划文档同步。在另一台设备登录同一账号即可回看。

兑换商店集中显示抵扣券和积分，点余额可查看对应明细。关联工作阶段的已确认超额上架可获得抵扣券，用一张券可兑换一张工作完成卡。兑换记录随计划文档同步。

每周进度可以回看历史周的上架件数、任务积分和已结算游戏时间。每周可保存一条下周调整，登录后随计划文档同步。

## 本地运行

在仓库根目录执行：

```powershell
python -m http.server 8000
```

浏览器打开 `http://localhost:8000`。不要双击 `index.html` 用 file:// 打开，浏览器会拦下 ES 模块。

## 目录结构

```
index.html            外壳：只放 #view 容器、样式与脚本入口
styles/app.css        全局变量与通用布局
core/
  storage.js          唯一读写入口（load / save / todayKey）
  main.js             启动、hash 路由、ctx 数据通道、模块表
modules/
  today/              今日页：index.js + style.css
```

模块契约：每个模块只导出 `{ id, title, mount(root, ctx) }`；模块之间禁止互相 import；读写只经 `ctx.commit`；core 不 import modules。

## 数据

localStorage 键名 `daily-planner:main`，文档内 `schemaVersion` 为 2。Supabase 的 `planner_docs.doc` 保存同一份 JSON 文档，包含任务模板、小任务和已完成次数。导出备份放 `backups/`，已在 `.gitignore` 中忽略。
