[English](README.md) | **简体中文**

# Charta

一个极简的知识图谱式思维导图：无限画布、力导向 + 环形放射自动布局，节点即想法，连线即关系。所有数据只存在浏览器本地——没有账号、没有后端、不发网络请求。

仓库：<https://github.com/YHIsMyLove/charta>

## 这是什么

在一张可缩放、可平移的画布上思考：双击空白处或按 `Tab` 新建节点，右键从一个节点拖到另一个节点建立连线，改名后整张图会用力的模拟自动排布。

分支按树结构摆放：一个节点的子节点均匀分布在它周围的圆环上（`360°/N`，从正东 0° 起逆时针）。若某个子节点自己还有子节点，它会沿「根 → 子节点」方向随 BFS 深度逐步外移，于是分支从根向外层层展开，不会互相叠在一起。

图谱以极简的纯文本 DSL 保存在 `.charta` 文件里。右侧 **Chat** 面板把当前图谱显示为 DSL：直接编辑后点 **应用** 即可重建图谱，也可以复制或导出文件。

## 为什么做

- **文本更耐久。** 一个 `.charta` 文件只有几行，能读、能 diff、能进 git 版本管理。
- **AI 写得出来。** DSL 足够小，语言模型可以直接生成或修改，不需要来回折腾 schema。
- **零基础设施。** 不用注册、不用服务器、没有埋点；断网可用，数据不离开本机。

## 技术栈

- **Bun**：包管理与测试运行（`bun test`）
- **Vite**：开发服务器与构建
- **Vue 3**：`<script setup>` + TypeScript
- **Tailwind CSS 4**：样式（`@tailwindcss/vite`）
- 画布使用原生 SVG，无额外图形库

## 怎么跑

```bash
bun install      # 安装依赖
bun run dev      # 开发服务器（默认 http://localhost:5173）
bun test         # 单元测试
bun run build    # 类型检查 + 生产构建到 dist/
bun run preview  # 预览构建产物
```

要求：Bun ≥ 1.1。

## 桌面版（Windows）

网页版保持不变；桌面版就是把同一份构建产物打包成一个 exe。

```bash
bun run package:win
```

- 产物：`release/charta.exe`（约 110 MB，内嵌 Bun 运行时与整个 `dist/`，无需额外文件）。
- 双击即用：离线在 `http://127.0.0.1:3210` 提供页面并自动打开默认浏览器；关闭控制台窗口即退出。
- 端口固定，`localStorage`（你保存的图）才会稳定落在同一 origin。端口被占用时直接打开该地址，视为已有实例在运行。
- exe 本身不依赖任何运行环境；只有打包那台机器需要 Bun。

## DSL

图谱以 Mermaid 风格的极简纯文本 DSL 描述。坐标由自动布局在运行时计算，不写入文件。

```text
graph LR
A[节点一]
B[节点二]
A --- B
B --- C[节点三]
```

规则：

- 首行 `graph LR|TD|BT|RL` 可选，方向仅为兼容 Mermaid 习惯，不影响布局。
- 一行写一个节点声明或一条连线；`#` 开头是注释，空行与 CRLF 行尾都能处理。
- 节点有三种写法：`id`、`id[标签]`、`[标签]`：
  - `id` 的标签等于 id；
  - `id[标签]` 同时给出显式 id 与标签，标签可含中文、空格与常见标点；
  - `[标签]` 按首次出现顺序生成稳定短 id（`n1`、`n2`…），同一标签复用同一节点。
- id 不能包含空格、`[`、`]`、`#`。
- 连线是无向的 `---`；重复边自动去重，自环忽略。
- 解析器不抛异常：非法行按行号返回错误，面板提示「第几行」，有错误时不会应用改动。

## 核心交互

| 操作 | 效果 |
| --- | --- |
| 双击空白处 | 在该位置新建节点并进入命名 |
| 选中节点后按 `Tab` | 从选中节点延伸出一个相连的新节点 |
| 双击节点 / `F2` | 重命名当前节点 |
| 右键从节点拖到另一个节点 | 建立无向连线（拖拽时有虚线预览） |
| 左键 / 中键拖动 | 平移画布 |
| 滚轮 | 以鼠标位置为锚缩放（0.2x – 3x） |
| 单击节点 | 选中；`Shift` + 单击多选 |
| `Delete` / `Backspace` | 删除选中的节点及其连线 |
| `Ctrl/Cmd + Z` / `Ctrl/Cmd + Y` | 撤销 / 重做 |
| `Ctrl/Cmd + C` / `Ctrl/Cmd + V` | 复制 / 粘贴选中节点（粘贴到鼠标位置附近） |
| `Ctrl/Cmd + A` | 全选 |
| 命名中 `Enter` / `Esc` | 确认 / 取消；`Tab` 确认并延伸下一个节点 |

节点半径随连接数增大：`16 + √度数 × 6`。刚打开的图由持续衰减的力导向模拟排布，稳定后自动停止；结构性编辑（新增子节点、改名、删除）则对受影响的分量重跑环形放射布局：子节点均匀分布在父节点周围，半径取到兄弟节点互不重叠，有子节点的分支再沿「根 → 落点」推到 `R₀ × (1 + 1.1 × 深度)`。

## 文件与持久化

- 工具栏 **保存**：下载 `charta-YYYY-MM-DD.charta`
- 工具栏 **打开**：导入 `.charta` 文本文件（会替换当前图谱，坐标交给自动布局重算）
- **Chat** 面板：实时查看并编辑 DSL，**应用** / **复制 DSL** / **导出文件**
- 图谱变化后经 400ms 防抖写入 `localStorage`（键名 `charta.dsl.v1`），刷新页面自动恢复。未命名的临时节点不会落盘。
- 旧版本把数据存在 `localStorage` 键 `charta.graph.v1`；当前版本既不读取也不迁移它，升级后旧数据不可见。发布前需确认没有用户仍依赖旧数据，否则应补一次性迁移或应用内提示。
- 应用不发起任何网络请求，断网可用；换设备或清缓存前请先导出 `.charta` 文件。

## 示例图谱

- `examples/charta-self.charta`：Charta 自身的模块、职责与数据流图谱（14 节点 / 25 连线）。启动应用后点 **打开** 选择该文件即可查看。
- `examples/charta-project-map.charta`：运行时调用链，从画布/工具栏操作穿过 `store.ts` 一直到 `lib/` 纯函数、`localStorage` 与下载（25 节点 / 34 连线）。渲染图见 `docs/charta-project-map.png`，用 `bun run scripts/render-map.ts` 重新生成。

## 安装 AI Skill

`skills/charta/SKILL.md` 教 AI 从零实现同类知识图谱思维导图（技术栈、数据模型、力导向参数、交互映射、坐标换算、常见坑）。

安装到用户级（对所有项目生效）：

```bash
# macOS / Linux
mkdir -p ~/.claude/skills && cp -r skills/charta ~/.claude/skills/charta

# Windows PowerShell
New-Item -ItemType Directory -Force "$HOME/.claude/skills" | Out-Null
Copy-Item -Recurse -Force skills/charta "$HOME/.claude/skills/charta"
```

或只装到当前项目：把 `skills/charta` 复制到 `.claude/skills/charta`。

之后在 Claude Code 中直接说「用 charta skill 做一个知识图谱思维导图」即可触发；Skill 的 `name` 为 `charta`。

## 目录结构

```text
src/
  App.vue                 应用外壳：工具栏、快捷键、文件导入导出
  components/
    GraphCanvas.vue       SVG 画布、指针交互、命名输入框
    DslPanel.vue          Chat 面板：查看/编辑 DSL、应用、复制、导出
  lib/
    types.ts              Graph / GraphNode / GraphEdge / Camera 类型
    graph.ts              图数据纯函数（增删改、度数、克隆）
    layout.ts             力导向布局与节点半径
    viewport.ts           世界坐标 / 屏幕坐标换算、缩放钳制
    history.ts            撤销 / 重做快照栈（上限 200）
    dsl.ts                DSL 解析与序列化（纯函数，不依赖 Vue）
    io.ts                 导出文件的本地日期命名
  store.ts                全局响应式状态与命令
test/                     bun test 单元测试
examples/                 可直接打开的示例图谱
skills/charta/            AI skill
```

## 贡献

1. `bun install`
2. 做聚焦的改动；`src/lib/dsl.ts` 保持不 import Vue。
3. 解析器或数据结构的改动要补测试。
4. 提交 PR 前跑 `bun test` 与 `bun run build`。

问题与 PR 都欢迎：<https://github.com/YHIsMyLove/charta/issues>。

## License

MIT
