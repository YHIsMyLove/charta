import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { compileScript, parse } from '@vue/compiler-sfc'
import { createRenderer, nextTick } from 'vue'
import type { Component } from 'vue'
import type { Graph } from '../src/lib/types'

// store / 组件依赖浏览器全局；bun test 下用最小桩替代（与 store.test.ts 保持一致）
const env = globalThis as unknown as {
  window: { innerWidth: number; innerHeight: number }
  requestAnimationFrame: (cb: (t: number) => void) => number
  localStorage: { getItem: (k: string) => string | null; setItem: (k: string, v: string) => void }
}
env.window = { innerWidth: 1200, innerHeight: 800 }
env.requestAnimationFrame = () => 0
env.localStorage = { getItem: () => null, setItem: () => {} }

// bun 没有 Vue 单文件组件加载器：测试内用 @vue/compiler-sfc 现场编译 GraphCanvas
Bun.plugin({
  name: 'vue-sfc',
  setup(build) {
    build.onLoad({ filter: /\.vue$/ }, async (args) => {
      const source = await Bun.file(args.path).text()
      const { descriptor } = parse(source, { filename: args.path })
      // inlineTemplate 把 render 直接编进 setup 返回值，等价于生产构建
      const compiled = compileScript(descriptor, { id: args.path, inlineTemplate: true })
      return { contents: compiled.content, loader: 'ts' }
    })
  },
})

const { default: GraphCanvas } = (await import(
  // @ts-expect-error bun 测试内由上面的 SFC 插件编译，vue-tsc 不处理这里的 .vue 导入
  '../src/components/GraphCanvas.vue'
)) as { default: Component }
const { state, connectNodes, deleteEdge, undo } = await import('../src/store')

// ---------- 内存 DOM：只实现 Vue 渲染器需要的宿主操作 ----------

interface HNode {
  type: string
  props: Record<string, unknown>
  children: HNode[]
  text?: string
  parent: HNode | null
}

const host = (): HNode => ({ type: 'root', props: {}, children: [], parent: null })

/** 挂载的实例要卸载：否则后续测试改 store 会继续驱动这个组件重渲染 */
let unmountMounted: (() => void) | null = null

afterEach(() => {
  unmountMounted?.()
  unmountMounted = null
})

function mountCanvas(): { root: HNode; ops: { inserts: number; removes: number; patches: number } } {
  const ops = { inserts: 0, removes: 0, patches: 0 }
  const create = (type: string): HNode => ({ type, props: {}, children: [], parent: null })
  const renderer = createRenderer<HNode, HNode>({
    createElement: create,
    createText: (text) => ({ ...create('#text'), text }),
    createComment: (text) => ({ ...create('#comment'), text: text as string }),
    setText: (node, text) => {
      node.text = text
    },
    setElementText: (node, _text) => {
      node.children = []
    },
    insert: (child, parent, anchor) => {
      ops.inserts++
      child.parent = parent
      const at = anchor ? parent.children.indexOf(anchor) : -1
      if (at < 0) parent.children.push(child)
      else parent.children.splice(at, 0, child)
    },
    remove: (child) => {
      ops.removes++
      const parent = child.parent
      if (parent) parent.children.splice(parent.children.indexOf(child), 1)
    },
    parentNode: (node) => node.parent,
    nextSibling: (node) => {
      const parent = node.parent
      if (!parent) return null
      return parent.children[parent.children.indexOf(node) + 1] ?? null
    },
    patchProp: (el, key, _prev, next) => {
      ops.patches++
      el.props[key] = next
    },
    querySelector: () => null,
  })
  const root = host()
  const app = renderer.createApp(GraphCanvas)
  app.mount(root)
  unmountMounted = () => app.unmount()
  ops.inserts = 0
  ops.removes = 0
  ops.patches = 0
  return { root, ops }
}

/** 深度遍历内存 DOM，收集带 data-edge-id 的已绘制路径 */
function drawnEdgeIds(node: HNode): string[] {
  const found: string[] = []
  const walk = (n: HNode): void => {
    const id = n.props['data-edge-id']
    if (typeof id === 'string') found.push(id)
    for (const child of n.children) walk(child)
  }
  walk(node)
  return found
}

function drawnNodeIds(node: HNode): string[] {
  const found: string[] = []
  const walk = (n: HNode): void => {
    const id = n.props['data-node-id']
    if (typeof id === 'string') found.push(id)
    for (const child of n.children) walk(child)
  }
  walk(node)
  return found
}

const seed = (graph: Graph): void => {
  state.graph = graph
  state.selection = []
  state.editing = null
  state.camera = { x: 600, y: 400, k: 1 }
}

const THREE: Graph = {
  nodes: [
    { id: 'a', label: 'A', x: -120, y: 0 },
    { id: 'b', label: 'B', x: 0, y: 0 },
    { id: 'c', label: 'C', x: 120, y: 0 },
  ],
  edges: [
    { id: 'e1', source: 'a', target: 'b' },
    { id: 'e2', source: 'b', target: 'c' },
  ],
}

describe('画布重绘', () => {
  beforeEach(() => seed(structuredClone(THREE)))

  test('删边后画布重绘：该边从画面移除，节点全部保留', async () => {
    const { root, ops } = mountCanvas()
    expect(drawnEdgeIds(root).sort()).toEqual(['e1', 'e2'])

    deleteEdge('e1')
    await nextTick()

    expect(ops.removes + ops.patches).toBeGreaterThan(0)
    expect(drawnEdgeIds(root)).toEqual(['e2'])
    expect(drawnNodeIds(root).sort()).toEqual(['a', 'b', 'c'])
  })

  test('加边后画布重绘：新边出现在画面上', async () => {
    const { root, ops } = mountCanvas()

    connectNodes('a', 'c')
    await nextTick()

    expect(ops.inserts + ops.patches).toBeGreaterThan(0)
    const drawn = drawnEdgeIds(root)
    const added = state.graph.edges.find((e) => e.id !== 'e1' && e.id !== 'e2')!
    expect(drawn).toContain(added.id)
    expect(drawn).toHaveLength(3)
  })

  test('删边可撤销：Ctrl+Z 后画布重新出现该边', async () => {
    const { root } = mountCanvas()
    deleteEdge('e1')
    await nextTick()
    expect(drawnEdgeIds(root)).toEqual(['e2'])

    undo()
    await nextTick()
    expect(drawnEdgeIds(root).sort()).toEqual(['e1', 'e2'])
  })
})
