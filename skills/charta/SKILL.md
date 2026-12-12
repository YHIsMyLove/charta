---
name: charta
description: 用 Charta 的 .charta 纯文本 DSL 画节点-连线知识图谱（自然语言 → DSL → 导入可视化），或在本仓库从零实现同类无限画布思维导图（Vue 3 + TypeScript + Vite + Tailwind + Bun）。当用户要画知识图谱/思维导图、生成 .charta 文件，或扩展本仓库时使用。
---

# Charta：知识图谱式思维导图

用它从零搭一个「节点即想法、连线即关系」的无限画布应用，或直接用它的 `.charta` DSL 画图。本文件中的常量、命令和路径均取自本仓库真实实现，可直接照做。

## 0. 用它画图（日常用法）

### 能力边界

- 能做：把自然语言、要点列表或已有 DSL 变成/改成 `.charta` 文本；产物可被 Charta 的 **打开**（选文件）或 **Chat → 应用**（粘贴）直接导入。
- 不做：布局、颜色、样式、分组、子图、有向边、权重、图片。坐标由应用运行时力导向计算；DSL 里写坐标/样式会被当作非法行，整份不应用。
- 规模：建议单图 ≤ 200 节点，再大布局慢且屏幕读不清。

### 怎么触发

在能读到本 skill 的 agent 里直接说：

- 「用 charta 把这份需求画成知识图谱，存成 `examples/foo.charta`」
- 「把 `examples/charta-self.charta` 里的 storage 节点删掉，再补一个部署节点」
- 「根据这段代码的调用关系画图」

触发词：`charta`、`.charta`、知识图谱、节点连线思维导图。

### 输入

1. 自然语言 / 要点列表（首选）：由模型抽取节点与关系。
2. 已有 `.charta` 文本（增量修改）：保持已有 id 与行序，只做最小 diff，不要顺手重排。
3. JSON：应用**不读 JSON**。上游只能给 JSON 时，按下面的形状取数据转成 DSL 再导入，不要把 JSON 当最终产物：

   ```json
   { "nodes": [{ "id": "store", "label": "store.ts · 命令" }],
     "edges": [{ "source": "store", "target": "graph" }] }
   ```

   对应两行：`store[store.ts · 命令]` 与 `store --- graph`。

### 输出

唯一产物是 UTF-8 纯文本 `.charta`：

```text
graph LR
store[store.ts · 命令]
graph[graph.ts · 纯函数]
store --- graph
```

应用里 **保存 / 导出文件** 得到的也是这个格式（`charta-YYYY-MM-DD.charta`），不是 JSON；坐标与 `pinned` 不落盘。

### 写 DSL 的硬规则

- id 不能含空格、`[`、`]`、`#`；中文、空格与标点放进方括号标签。
- 一行一个节点或一条边；`#` 开头是注释；空行、CRLF 都可以。
- 只写 `id` 时标签等于 id；只写 `[标签]` 会按首次出现顺序分配 `n1`、`n2`… 稳定 id，同一标签复用同一节点。
- 重复 id 合并（后声明的标签生效），重复边去重，自环忽略。
- 标签内允许出现 `]`，解析器贪婪匹配到行尾最后一个 `]`；别让标签以 `]` 结尾。

### 三个例子

1. **提示词 → DSL → 效果**
   提示词：「用 charta 画登录流程：浏览器 → Vue 登录页 → `/api/login` → 用户表，成功后签发 JWT」

   ```text
   graph LR
   browser[浏览器]
   login[Vue 登录页]
   api[/api/login]
   db[用户表]
   jwt[JWT]
   browser --- login
   login --- api
   api --- db
   api --- jwt
   ```

   导入后：5 节点 / 4 条无向边，圆环初始位置，随后力导向自动排布。

2. **在现有图上增量修改**
   提示词：「给 `examples/charta-self.charta` 的 storage 节点再加一条到 layout 的线」
   只在文件末尾追加 `storage --- layout`，其余行原样保留；导入后节点数不变、边数 +1。

3. **仓库内真实样例**
   `examples/charta-project-map.charta`：Charta 运行时调用链（25 节点 / 34 边，从画布与工具栏操作穿过 store 到 lib 纯函数、localStorage 与下载）。用 **打开** 导入即可复现；渲染图 `docs/charta-project-map.png` 由 `bun run scripts/render-map.ts` 生成。

### 限制与注意事项

- 解析器不抛异常：返回带行号的 `errors`，有错误时 UI 不应用。生成后自查方括号配对与 id 合法性。
- 无向图：`---` 是唯一关系；没有箭头、权重、分组、样式。
- **打开** 文件会替换整张图，**应用** 会重建当前图；坐标每次重算，不要承诺“节点位置不变”。
- 持久化只在浏览器 `localStorage`（键 `charta.dsl.v1`）。交付时让用户导出 `.charta` 文件，不要依赖缓存。
- 桌面版 exe 与网页版认同一种 `.charta`，没有额外格式。

## 1. 技术栈与脚手架

```bash
bun init                 # 或手写 package.json：type=module
bun add vue
bun add -d vite @vitejs/plugin-vue typescript vue-tsc tailwindcss @tailwindcss/vite @types/bun
```

`package.json` 脚本：

```json
{
  "scripts": {
    "dev": "vite",
    "build": "vue-tsc --noEmit && vite build",
    "test": "bun test",
    "preview": "vite preview"
  }
}
```

`vite.config.ts`：注册 `vue()` 与 `tailwindcss()` 两个插件。入口 `index.html` 挂载 `#app`，`src/main.ts` 调 `createApp(App).mount('#app')`，`src/style.css` 首行 `@import 'tailwindcss';` 并让 `html, body, #app { height: 100% }`。

推荐文件结构：

```text
src/
  App.vue                 工具栏 + 全局快捷键 + 文件输入
  components/GraphCanvas.vue   全部画布交互与 SVG 渲染
  components/DslPanel.vue      DSL 面板（查看 / 编辑 / 应用 / 导出）
  lib/types.ts            Vec / Camera / GraphNode / GraphEdge / Graph
  lib/graph.ts            纯图操作
  lib/layout.ts           力导向迭代与半径
  lib/viewport.ts         坐标换算与缩放
  lib/history.ts          撤销/重做
  lib/dsl.ts              DSL 解析与序列化（纯函数，不依赖 Vue）
  lib/io.ts               导出文件的本地日期命名
  store.ts                响应式状态 + 命令
test/                     bun:test 单测
```

## 2. 数据模型

```ts
interface GraphNode { id: string; label: string; x: number; y: number; pinned?: boolean }
interface GraphEdge { id: string; source: string; target: string }
interface Graph { nodes: GraphNode[]; edges: GraphEdge[] }
interface Camera { x: number; y: number; k: number }   // 平移 + 缩放
```

- 连线是**无向**的：`hasEdge(a, b)` 同时检查 `a→b` 与 `b→a`；禁止自环。
- `pinned: true` 的节点不参与布局积分（新建节点命名期间钉住，避免被力导向拉走）。
- 所有结构性修改走 `commit(mutator)`：`cloneGraph(state.graph)` → 纯函数变换 → 替换 `state.graph` → 记录历史 → `reheat()`。
- 克隆用 `JSON.parse(JSON.stringify(g))`，**不要用 `structuredClone`**：入参是 Vue 响应式 Proxy 时会抛 `DataCloneError`，而图数据本身 JSON 安全。

对外文件格式是纯文本 DSL（`.charta`，`lib/dsl.ts`），坐标与 `pinned` 都不落盘：

```text
graph LR
A[节点一]
B[节点二]
A --- B
B --- C[节点三]
```

语法规则：

- 首行 `graph LR|TD|BT|RL` 可选，方向仅为兼容 Mermaid 习惯，布局忽略。
- 一行一个节点声明（`id`、`id[标签]`、`[标签]`）或一条无向连线（`id --- id`，两端也可写 `id[标签]`）。
- `#` 开头为注释；空行、CRLF、UTF-8 BOM 都要能处理。
- id 不含空格、`[`、`]`、`#`；只写 `id` 时标签取 id；只写 `[标签]` 时按首次出现顺序生成 `n1`、`n2`… 稳定 id，同一标签复用同一节点。
- 重复 id 合并（后声明的标签生效）、重复边去重、自环忽略。
- 解析器不抛异常，返回 `{ graph, errors: { line, message }[] }`：已解析部分照常返回，UI 按行号提示；有错误时不要应用改动。
- DSL 没有坐标，导入后给节点一套确定性初始坐标（如均匀圆环），再交给力导向布局；同一输入两次解析必须完全一致。

`r = 16 + √度数 × 6` 只是展示用的派生值，不是数据字段；`pinned` 是临时交互状态，也不写入 DSL。

## 3. 节点半径与力导向布局

```ts
const MIN_RADIUS = 16
const radiusOf = (degree: number) => MIN_RADIUS + Math.sqrt(Math.max(0, degree)) * 6
```

`lib/layout.ts` 的 `stepLayout(g, vel, alpha)` 是纯函数，一次迭代包含：

| 力 | 参数 |
| --- | --- |
| 两节点斥力 | `f = 5200 / d² × alpha` |
| 圆碰撞分离 | 最小距离 `rA + rB + 14`，不足时追加 `(minDist - d) × 0.5` |
| 连线弹簧 | 静止长度 `rA + rB + 110`，`f = (d - rest) × 0.05 × alpha` |
| 向质心引力 | `0.0015 × alpha`（只作用于未 pinned 节点） |
| 阻尼 | 速度 `× 0.82`，最大速度 24 |
| 停止 | 每帧 `alpha ×= 0.97`，`alpha < 0.02` 停止 `requestAnimationFrame` |

两节点完全重合时用确定性微扰（`((i % 7) - 3 + 0.1) * 0.5` 等）把距离抬离 0，避免除零产生 `NaN`。结构变化后 `reheat(strength = 1)` 把 `alpha` 抬到至少 `strength` 并重启 rAF；撤销/重做用 `reheat(0.5)`。

## 4. 坐标换算

```ts
toScreen(p, cam) = { x: p.x * cam.k + cam.x, y: p.y * cam.k + cam.y }
toWorld(p, cam)  = { x: (p.x - cam.x) / cam.k, y: (p.y - cam.y) / cam.k }
```

渲染时给 `<g>` 加 `transform="translate(cam.x cam.y) scale(cam.k)"`，节点自身只写世界坐标。

滚轮缩放以鼠标为锚：

```ts
const k = clamp(cam.k * Math.exp(-e.deltaY * 0.0015), 0.2, 3)
const world = toWorld(screen, cam)
cam = { k, x: screen.x - world.x * k, y: screen.y - world.y * k }
```

命名输入框是 HTML `<input>` 覆盖在 SVG 上，位置用 `toScreen(node, cam)` 得到屏幕坐标，样式 `-translate-x-1/2 -translate-y-1/2`。

## 5. 交互映射（GraphCanvas.vue）

| 触发 | 实现 |
| --- | --- |
| `pointerdown` 右键（`button === 2`）在节点上 | 进入 `connect` 拖拽，`root.setPointerCapture(e.pointerId)`，`preventDefault()` |
| `pointerdown` 左键 / 中键 | 进入 `pan` 拖拽并捕获指针；中键在 `mousedown` 里 `preventDefault()` 阻止自动滚动 |
| `pointermove` | 平移时更新 `camera`；连线时更新 `state.connect.to`，并用 `elementFromPoint` 找目标节点高亮 |
| `pointerup` | 连线落到不同节点则 `connectNodes(from, to)`；未移动的左键单击做选中/加选/点空白取消 |
| 空白处 `dblclick` | `beginNewNode(toWorld(screen, cam))` |
| 节点 `dblclick` | `beginRename(id)`（`@dblclick.stop`） |
| `wheel` | `zoomAt`，外层 `@wheel.prevent` |
| `contextmenu` | 外层 `@contextmenu.prevent` 禁掉浏览器菜单 |
| 命名框 `Enter` / `Esc` / `Tab` | 确认 / 取消 / 确认并从该节点延伸新节点 |
| `F2` | 重命名最后选中的节点 |
| `Delete` / `Backspace` | 删除选中节点及其所有关联边 |
| `Ctrl/Cmd + Z` / `Y` | 撤销 / 重做（快照栈上限 200） |
| `Ctrl/Cmd + C` / `V` | 复制选中子图 / 粘贴到鼠标附近（新 id、整体偏移 30） |
| `Ctrl/Cmd + A` | 全选 |

全局 `keydown` 的第一行必须放行输入控件：

```ts
const t = e.target as HTMLElement | null
if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
```

## 6. 常见坑

1. **浏览器右键菜单**：画布根元素加 `@contextmenu.prevent`，否则右键拖线会弹出菜单。
2. **Tab 抢焦点**：全局快捷键里 `e.preventDefault()` 阻止焦点跳到下一个控件；但输入框内的 `Tab` 由输入框自己处理（确认并延伸），全局监听必须先放行 `INPUT/TEXTAREA/contentEditable`。
3. **右键拖拽的指针捕获**：在 `pointerdown` 时对画布根元素 `setPointerCapture`，否则指针移出节点或窗口后收不到 `pointerup`，连线会卡住；`pointercancel` 里要清理 `drag`、`state.connect`、`connectTarget`。
4. **`elementFromPoint` 拿不到 SVG `<g>`**：它返回命中的叶子元素，需 `el.closest('[data-node-id]')` 向上找，再读 `dataset.nodeId`。给每个节点 `<g>` 加 `:data-node-id="n.id"`。
5. **连线端点要在圆边而非圆心**：按单位向量从两圆心各退一个半径，再用二次贝塞尔加一点弧度：`bow = min(40, d * 0.12)`，控制点沿法线偏移。
6. **拖拽中刷新布局**：新建节点命名期间设 `pinned: true`，确认后才解除，否则输入框会跟着节点漂走。布局动画期间不要持久化未命名节点。
7. **零距离**：斥力 `5200 / d²` 在两点重合时爆炸；先做确定性微扰再开方，并对速度做上限钳制。
8. **撤销要克隆**：历史里存的是操作前快照，必须深拷贝，否则后续原地修改会污染历史。
9. **localStorage**：键名如 `charta.dsl.v1`，`watch(state.graph, ..., { deep: true })` + 400ms 防抖写入；`setItem` 包 `try/catch` 应对存储满 / 隐私模式。

## 7. DSL 面板（DslPanel.vue）

```ts
const draft = ref(serializeDSL(state.graph))
watch(() => state.graph, () => { if (!editing.value) draft.value = serializeDSL(state.graph) })
```

`draft` 是 `<textarea>` 的本地输入；图的**结构**变化（`state.graph` 换新对象）时同步回面板，用户正在编辑（`@focus` 置 `editing`）时不覆盖输入。点「应用」才 `importDSL(draft)`：解析失败把 `errors` 渲染成「第 N 行：说明」，成功则 `replaceGraph(graph)` 并清空历史。别在每次输入时重建图——布局每帧都在写 `x/y`，会打断输入。

「复制 DSL」用 `navigator.clipboard.writeText`；「导出文件」与工具栏「保存」共用 `downloadDSL()`（`charta-YYYY-MM-DD.charta`），面板用 `v-if` 懒挂载。

## 8. 验证清单

```bash
bun test        # 布局纯函数、半径、DSL 解析与往返、坐标换算、历史
bun run build   # vue-tsc 类型检查 + vite 构建
bun run dev     # 手动验证：双击建点、Tab 延伸、右键拖线、滚轮缩放、F2、撤销
```

- 导入 `examples/charta-self.charta` 应正常显示 14 个节点、25 条连线。
- 打开 Chat 面板应看到 DSL 文本；改一行标签后点「应用」应生效，删掉一个 `]` 应提示行号。
- 导出后重新导入，节点、标签、连线不丢，坐标由布局重算。
