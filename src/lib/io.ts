/** 按本地时区格式化为 YYYY-MM-DD，避免 UTC+8 凌晨出现前一天 */
export function formatLocalDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
