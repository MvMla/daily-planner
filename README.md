# daily-planner

个人日常安排 App（单用户 · 本地优先的网页版）。网页部署在 GitHub Pages，任务先保存在浏览器。登录后通过 Supabase 在设备之间同步。

从本日任务进入周常安排，或在规划导入中上传 JSON。任务工坊可以创建带次数的小任务，也可以将任务保存为模板。全部小任务达标后，总任务自动完成并按积分规则结算。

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
