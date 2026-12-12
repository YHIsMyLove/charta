import { extname } from 'node:path'
import { ASSETS } from './assets.generated'

// 固定端口：localStorage 按 origin 隔离，端口变了用户存下的图就“消失”了
const PORT = 3210
const ORIGIN = `http://127.0.0.1:${PORT}/`

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
}

function respond(pathname: string): Response {
  const wanted = pathname === '/' ? '/index.html' : pathname
  const key = ASSETS[wanted] === undefined ? '/index.html' : wanted
  return new Response(ASSETS[key], {
    headers: {
      'Content-Type': MIME[extname(key)] ?? 'application/octet-stream',
      'Cache-Control': 'no-store',
    },
  })
}

function openBrowser(url: string): void {
  const cmd =
    process.platform === 'win32'
      ? ['cmd', '/c', 'start', '', url]
      : process.platform === 'darwin'
        ? ['open', url]
        : ['xdg-open', url]
  Bun.spawn(cmd, { stdout: 'ignore', stderr: 'ignore' })
}

// shortcut: 端口被占用时假定是已有实例，直接开浏览器；若占用者是别的程序会打开错页面
try {
  Bun.serve({
    port: PORT,
    hostname: '127.0.0.1',
    fetch: (req) => respond(new URL(req.url).pathname),
  })
  console.log(`Charta 已启动：${ORIGIN}`)
  console.log('关闭此窗口即退出。')
} catch {
  console.log(`端口 ${PORT} 已被占用，打开已有实例：${ORIGIN}`)
}

if (!process.argv.includes('--no-open')) openBrowser(ORIGIN)
