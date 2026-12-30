# TAPD 待办（Paseo 原生插件）

基于原 `orca-tapd-todos`（精简自 `Dbraum/tapd-for-orca`）改造的跨平台 Paseo 原生插件，视觉与交互参考 `paseo-gitea-browser`，专注于「我的待办」浏览与状态流转：

- 提供全屏分栏页面（固定 360px 左侧列表 + 720px 居中详情阅读列）、侧栏入口、工作区 / Explorer 面板（支持 Tab 状态持久化与动态对象 ID 标题）、Settings 连接设置、Command Center 命令、`/tapd` 智能斜杠命令、Composer 附件源与 Markdown 对象 ID 链接匹配（`TAPD-R/B/T{id}`）。
- 跨项目并行扫描**我的待办**（需求、缺陷、任务与看板卡片），支持顶部无边框分类切换、关键词 / 对象 ID 搜索、带计数徽章的项目选择器、筛选与排序弹窗、扫描进度条、更新时间戳与失败项目名称提示。
- 详情页采用轻量 Hero 与无边框属性条（**属性**置于**描述**上方），支持一键复制对象 ID / TAPD 链接 / Markdown 引用、应用内跳转**父需求 / 关联需求**、自动反查并缓存**发布计划 / 迭代**名称、可折叠关联任务卡片与评论卡片。
- 点击状态按钮打开 Paseo 原生 **流转状态** 弹窗（支持动态必填字段、内嵌可搜索下拉与多选成员、日期快捷按钮、`+ 添加自己` 与流转评论）；流转成功后原地更新内存待办缓存，无需等待全量重扫。
- 内置可自定义快捷键（**Settings → Shortcuts**）：`Mod+Alt+T` 打开、`Mod+F` 搜索、`R` 刷新、`J`/`K` 上下切换、`C` 复制对象 ID、`S` 状态流转、`Escape` 关闭弹窗或返回。
- 零 DOM 富文本 HTML 渲染（支持纯文本 URL 自动识别）与鉴权分片图片预览（失败支持原地重试，图片下载不携带令牌）。
- 仅保留精简范围：不包含新建工单、编辑工单、独立发表评论以及启动工作区功能。

## 开发与验证

```sh
npm install
npm run typecheck
npm test
```

## 安装与重载

```sh
paseo plugin install /absolute/path/to/orca-tapd-todos
paseo plugin reload tapd-my-todos
paseo plugin ls tapd-my-todos
paseo plugin logs tapd-my-todos
```

首次使用请在 **Settings → Plugins → TAPD 待办** 或插件页面中输入 TAPD 个人访问令牌完成验证；点击列表右上角头像可随时验证连接（显示可访问项目数）、更换令牌或断开连接。令牌仅保存在宿主机插件数据目录（`tapd-connection.json`，权限 `0600`）。
