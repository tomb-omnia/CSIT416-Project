// ID helpers. Report IDs are 8-digit numeric strings (UC15, UC29, UC30).

export function reportId(existing: string[] = []): string {
  for (;;) {
    const id = String(10000000 + Math.floor(Math.random() * 90000000))
    if (!existing.includes(id)) return id
  }
}

function rand(n: number) {
  return Math.floor(Math.random() * 10 ** n)
    .toString()
    .padStart(n, '0')
}

export const moduleId = () => `MOD-${rand(4)}`
export const certId = () => `CERT-${rand(6)}`
export const caseId = () => `CASE-${rand(4)}`
export const questionId = () => `Q-${rand(4)}`
export const assignmentId = () => `ASG-${rand(5)}`
export const uid = (prefix = 'id') => `${prefix}-${Math.random().toString(36).slice(2, 10)}`

/**
 * Next id in a sequence such as `PT-303` -> `PT-304`: the highest numeric suffix with this
 * prefix plus one, padded to the same width. Collision free, unlike the random helpers above.
 * Used by the local backend for every sequential id, and by mock mode where noted.
 */
export function nextSeqId(prefix: string, existing: Iterable<string>, width = 4, start = 1): string {
  const re = new RegExp(`^${prefix}-(\\d+)$`)
  let max = start - 1
  let w = width
  for (const id of existing) {
    const m = re.exec(id)
    if (!m) continue
    w = Math.max(w, m[1].length)
    max = Math.max(max, Number(m[1]))
  }
  return `${prefix}-${String(max + 1).padStart(w, '0')}`
}
