# 视觉与交互刷新

**结论**：节点改为圆角矩形、文字按词换行并在 3 行内截断（hover 显示全文），连线落在形状边界；hover 只高亮自身与 1-hop；缩小后按度数贪心只保留主节点文字，hover 时 1-hop 文字强制出现；布局斥力与间距放大。`bun test` 60 项全绿，`bun run build` 通过，`.charta` DSL 与既有指针交互未改。

![改后：长文字换行](after-1-wrap.png)
![改后：hover 直连高亮](after-2-hover.png)
![改后：缩小后只保留主节点文字](after-3-zoom.png)
![改后：缩小状态下 hover 强制显示 1-hop 文字](after-4-zoom-hover.png)

改前对照（同一示例 `examples/charta-self.charta`、同一相机与操作）：[`before-1-wrap.png`](before-1-wrap.png) · [`before-2-hover.png`](before-2-hover.png) · [`before-3-zoom.png`](before-3-zoom.png) · [`before-4-zoom-hover.png`](before-4-zoom-hover.png)

## 参数默认值

集中调参入口：`src/lib/node-shape.ts` 的 `NODE_STYLE` / `LABEL_OPTIONS`，以及 `src/lib/layout.ts` 顶部常量。

| 参数 | 改前 | 改后 |
|---|---|---|
| 节点形状 | 圆，半径 `16 + √degree × 6`（32–68px 直径） | 圆角矩形，宽高由文字计算（宽 48–168，高 34–70），圆角 12 |
| 字号 / 行高 | 12 / 单行 | 13 / 18 |
| 内边距 | — | 左右 11，上下 8 |
| 最大宽度 / 最大行数 | 无（单行溢出） | 168 / 3，超出末行加省略号 |
| 文字可读阈值 | — | 屏幕字号 ≥ 10px 才显示非主节点文字 |
| 文字框最小间距 | — | 6px（屏幕） |
| 主节点 | — | 选中节点 + 度数 Top 8（度数 ≥ 1） |
| `REPULSION` | 5200 | 9000 |
| `COLLISION_GAP` | 14 | 28 |
| `LINK_REST` | 110 | 130 |
| 碰撞半径 | `radiusOf(degree)` | 文字框外接圆半径 `hypot(w,h)/2` |

## 主节点定义

**当前选中的节点 + 度数最高的 8 个节点（度数至少为 1）**。度数相同时按 id 字典序稳定排序。主节点文字始终显示，不参与缩放隐藏；hover 的节点及其 1-hop 邻居文字也会强制显示。

## 手工验证步骤与结果

前置：`bun run dev`，导入 `examples/charta-self.charta`（或把 DSL 粘贴进 Chat 面板后 Apply），等待约 3 秒布局收敛。

**长文字换行**

1. 默认缩放（`k=1`）观察 `GraphCanvas.vue · SVG 画布与指针交互`、`lib/history.ts · 撤销/重做快照栈`。
2. 结果：按词/按字换行 2–3 行，节点随文字变宽；超长文本末行为 `…`，悬停出现原生 tooltip 全文。

**Hover 直连高亮**

1. 鼠标悬停 `GraphCanvas.vue` 节点（先不要缩放）。
2. 结果：该节点 + `store.ts`、`App.vue`、`lib/graph.ts`、`lib/layout.ts`、`lib/viewport.ts` 及其文字、5 条直连边高亮；其余节点/文字/边透明度降到 0.18 / 0.12；`lib/types.ts`、`lib/dsl.ts` 属于 2-hop，保持暗色。
3. 移开鼠标：全部恢复。截图 `after-2-hover.png`。

**缩放贪心显隐**

1. 在画布中央向下滚一格（`k≈0.71`）。
2. 结果：只保留 8 个主节点（`store.ts`、`App.vue`、`GraphCanvas.vue`、`lib/graph.ts`、`lib/layout.ts`、`lib/dsl.ts`、`lib/types.ts`、`DslPanel.vue`）的文字；其余节点只剩空胶囊。截图 `after-3-zoom.png`。
3. 保持缩小状态悬停 `GraphCanvas.vue`：其 1-hop 邻居文字（含平时被隐藏的 `lib/viewport.ts`）强制显示，2-hop 仍暗。截图 `after-4-zoom-hover.png`。
4. 向上滚回 `k=1`：非主节点文字恢复。

## 已知限制

- 文字与节点同在世界坐标中缩放，因此缩得很小时主节点文字也会变小（实现只保证“保留”，不保证字号恒定）。
- 英文超长单词在放不下时按字符硬断；中文按字换行，未做孤字（末行单字）回退美化。
- 连线端点用中心连线方向近似与矩形求交；节点框极扁且连线接近对角时，曲线可能贴边擦过 1–2px。
- 可读阈值按字号投影（`fontSize × k`）判断，而不是节点框的绝对投影尺寸；这样同一缩放下不同行数的节点显隐一致。
