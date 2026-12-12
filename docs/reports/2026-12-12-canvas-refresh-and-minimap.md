# 2026-12-12 画布刷新排查 + 右下角小地图

## 结论

- 任务一「剪线/连线后画布不重绘」在 HEAD（含打包后的 exe）**无法复现**：删边、加边都会立即重绘。我补了一个**真实挂载组件 + 内存渲染器**的回归测试（`test/canvas.test.ts`），断言的是「画布画面里的路径节点增删」而不是 store 数组；该测试在未改任何产品代码时即通过，说明当前代码的重绘链路是通的。
- 任务二小地图已实现：右下角固定 176×120，显示全图节点/连线 + 当前视口框，点击定位，事件与主画布隔离，投影换算全在纯函数里并有单测。
- 验证：`bun test` 102 pass / 0 fail，`bun run build` 通过，exe 重新打包并 `--no-open` 启动返回 200 后已停进程释放端口。

## 任务一：根因与证据

### 结论：不是「没重绘」，当前代码的重绘链路完整

`store.commit()` 每次都把 `state.graph` 换成新对象（`{ ...g, edges: [...] }`），GraphCanvas 的 `curves` / 模板都直接读 `state.graph`，Vue 的响应式会触发重渲染；`reheat()` 只是额外跑力导向。剪线路径（`cutEdge → deleteEdge → commit`）与连线路径（`connectNodes → commit`）走的是同一条链路。

### 实测（浏览器 CDP，dev 与打包 exe 各跑一遍，结论一致）

```
初始边：["e1","e2"]
悬停：剪刀按钮出现（data-edge-id=e1）
剪线后 DOM：["e2"]        ← 该边路径已从画面移除
右键拖拽连线后 DOM：["e2","w78txh5i"]  ← 新边已出现在画面
```

节点位置同时发生了力导向位移，截图也确认画面重绘（见下方截图）。

### 已加的回归测试

`test/canvas.test.ts`：用 `@vue/compiler-sfc` 在 bun 里现场编译 `GraphCanvas.vue`，再用 Vue 的 `createRenderer` 挂到内存 DOM，统计 `insert/remove/patch` 次数并遍历内存树里带 `data-edge-id` 的路径：

- 删边：`ops.removes + ops.patches > 0`，画面里不再有该边，三个节点全部保留；
- 加边：`ops.inserts + ops.patches > 0`，画面里出现新边；
- Ctrl+Z（`undo()`）后画面重新出现该边。

该测试**没有先失败**——因为缺陷不在当前代码里。若现象仍能在你那边复现，需要补充：是哪个 exe（路径 + 打包时间）、是否浏览器标签页停留在旧版本页面。

## 任务二：小地图

### 最小实现方案

1. 纯函数 `src/lib/minimap.ts`：
   - `worldBounds(points)`：全图世界包围盒；
   - `viewportWorldRect(cam, screen)`：当前可见区域换算到世界坐标（内部复用 `toWorld`）；
   - `fitCamera(bounds, size, padding)`：把世界矩形等比装进小地图，返回值直接当 Camera 用，因此世界↔小地图复用现成的 `toScreen`/`toWorld`，不加依赖；
   - `centerOn(world, screen, cam)`：点击定位，保持缩放。
2. `src/components/Minimap.vue`：只读 `state`，画线/点/视口框；`pointerdown` 时把点击处世界坐标移到主画布中心。小地图与 `GraphCanvas` 是兄弟节点，指针事件天然不会冒泡到主画布，另加 `.stop` 兜底；`dblclick`/`wheel`/`contextmenu` 也隔离。
3. `App.vue` 挂一个 `<Minimap />`。

**小地图按「全图」适配，不按「全图 ∪ 视口」适配**：后者在平移时会不断改变比例，点位会漂；前者平移时只动视口框，符合小地图直觉。

### 改动文件

| 文件 | 内容 |
|---|---|
| `src/lib/minimap.ts`（新增） | 包围盒/视口矩形/适配/定位 4 个纯函数 |
| `src/components/Minimap.vue`（新增） | 小地图渲染与点击定位 |
| `src/App.vue` | 挂载 `<Minimap />`（+2 行） |
| `test/minimap.test.ts`（新增） | 10 个纯函数单测 |
| `test/canvas.test.ts`（新增） | 任务一的画布重绘回归测试 |

### 测试输出

小地图测试先红后绿（TDD）：

```
# 先（实现前）
error: Cannot find module '../src/lib/minimap' from '...\test\minimap.test.ts'
 0 pass / 1 fail / 1 error

# 后（实现后）
bun test test/minimap.test.ts
 10 pass / 0 fail / 23 expect() calls
```

全量：

```
bun test
 102 pass
 0 fail
 370 expect() calls
Ran 102 tests across 13 files.

bun run build
dist/assets/index-3l-CJCnT.js   102.08 kB │ gzip: 39.38 kB
✓ built in 446ms
```

### 浏览器实测（打包 exe，127.0.0.1:3210）

```
小地图初始： 点 5 / 线 5；视口框 x=-137 y=-63 w=442 h=247（放大前框比地图大，被裁剪）
滚轮放大后：视口框 x=12.8 y=31.4 w=146.4 h=81.7（完整落在小地图内）
点击小地图 (30%, 35%) 后：视口框中心 (52.8, 42.1) ≈ 期望 (52.8, 42.0)；主画布节点同步位移
小地图双击前后节点数：5 → 5（没有误建节点）
主画布拖拽平移：节点位移 (+80, +40)（没被小地图抢事件）
点击主画布节点：描边变 #8b7cff（选中正常）
```

## 交付物

- 提交（已 push 到 `origin/YHIsMyLove/charta-ring`，远端确认 `ffcf840..bd44c7e`）：
  - `3342a92 test: 用内存渲染器锁定删边/加边后画布确实重绘`
  - `bdfcd50 feat: 小地图投影与视口换算纯函数`
  - `bd44c7e feat: 右下角全局预览小地图，点击定位视口`
- exe：
  - 路径 `C:\Users\soeaz\orca\workspaces\Charta\charta-ring\release\charta.exe`
  - 大小 110.1 MB（115,488,xxx 字节）
  - 时间 2026-12-12 17:08:56
  - SHA256 `4eae80f752f7e4a99bd3ac25a11615a2d9a3beacd95613b3037d53ca8051a8fb`
  - `--no-open` 启动首页 HTTP 200，验证后已停止进程、3210 端口已释放
- 截图（绝对路径）：
  - `C:\Users\soeaz\orca\workspaces\Charta\charta-ring\docs\screenshots\refresh-01-before-cut.png`
  - `C:\Users\soeaz\orca\workspaces\Charta\charta-ring\docs\screenshots\refresh-02-after-cut.png`
  - `C:\Users\soeaz\orca\workspaces\Charta\charta-ring\docs\screenshots\refresh-03-after-connect.png`
  - `C:\Users\soeaz\orca\workspaces\Charta\charta-ring\docs\screenshots\minimap-01-default.png`
  - `C:\Users\soeaz\orca\workspaces\Charta\charta-ring\docs\screenshots\minimap-02-viewport-frame.png`
  - `C:\Users\soeaz\orca\workspaces\Charta\charta-ring\docs\screenshots\minimap-03-after-click.png`

## 已知限制

1. 小地图固定 176×120，比例按全图适配；当视口比全图大（默认缩放常见）时，视口框会超出小地图被裁剪，只看到整块淡紫色填充——这是小地图的常规表现，放大后框完整可见。
2. 小地图只支持点击定位，不支持在小地图内拖拽平移（未要求，保持最小实现）。
3. 小地图覆盖右下角画布区域，该区域下的节点点击会被小地图接管（默认口径如此）。
4. 未动主工作区、旧 exe 路径与快捷方式；未 merge main、未开 PR。
5. 任务一的现象未复现；如果仍要「修」，需要提供可复现的 exe/步骤，否则无从验证修复。
