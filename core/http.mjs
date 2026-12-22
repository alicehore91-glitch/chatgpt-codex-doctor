// One deadline covers headers and body, even when a test transport ignores abort.
async function readBody(response) {
  if (!response.body?.getReader) return response.text()
  const chunks = []
  let size = 0
  for await (const chunk of response.body) {
    size += chunk.length
    if (size > 256 * 1024) throw Error()
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

export async function get(url, type, options = {}) {
  const { fetch: request = globalThis.fetch, timeoutMs = 5500 } =
    typeof options === 'function' ? { fetch: options } : options
  const start = performance.now()
  const controller = new AbortController()
  let timer, status = null
  const deadline = new Promise(resolve => {
    timer = setTimeout(() => {
      resolve({ error: 'timeout' })
      controller.abort()
    }, Math.max(1, Math.min(5500, timeoutMs)))
  })
  async function run() {
    try {
      const response = await request(url, {
        method: 'GET', redirect: 'error', credentials: 'omit',
        signal: controller.signal, headers: { Accept: type === 'trace' ? 'text/plain' : 'application/json' }
      })
      status = response.status
      if (type === 'probe' && status === 401) {
        return response.headers?.get('content-type')?.includes('text/html') ? { error: 'invalid_response' } : {}
      }
      if (status !== 200) return { error: 'http' }
      if (type === 'trace') return { data: await readBody(response) }
      const data = response.text ? JSON.parse(await readBody(response)) : await response.json()
      if (type === 'probe') return Array.isArray(data?.data) ? {} : { error: 'invalid_response' }
      return { data }
    } catch (err) {
      return { error: ['AbortError', 'TimeoutError'].includes(err?.name) ? 'timeout' : status ? 'invalid_response' : 'offline' }
    }
  }
  try {
    const result = await Promise.race([run(), deadline])
    return { status, ms: Math.round(performance.now() - start), ...result }
  } finally {
    clearTimeout(timer)
    controller.abort()
  }
}
