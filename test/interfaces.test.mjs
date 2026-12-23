import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { Readable, PassThrough } from 'node:stream'
import { serve } from '../adapters/mcp.mjs'

function run(args, input) {
  const preload = 'data:text/javascript,' + encodeURIComponent('globalThis.fetch = async () => { throw Error("offline") }')
  const child = spawnSync(process.execPath, ['--import', preload, 'bin/doctor.mjs', ...args], {
    input, encoding: 'utf8', timeout: 4000
  })
  assert.ifError(child.error)
  assert.equal(child.stderr, '')
  return child
}

for (const args of [
  ['--help'], ['--version'], ['check-network'], ['diagnose', 'card_declined'],
  ['recommend', '--codex-intensity', 'heavy', '--has-overseas-card', 'true', '--current-plan', 'plus'],
  ['doctor', '--message', '429', '--live', '--pay', 'usdt']
]) {
  test('CLI text and JSON · ' + args[0], () => {
    const human = run([...args, '--lang', 'zh'])
    assert.equal(human.status, 0)
    assert.match(human.stdout, args[0] === '--version' ? /^0\.1\.0/ : /\p{Script=Han}/u)
    const machine = run(['--json', ...args, '--lang=en'])
    assert.equal(machine.status, 0)
    const r = JSON.parse(machine.stdout)
    switch (args[0]) {
      case '--help': assert.match(r.help, /Usage/); break
      case '--version': assert.equal(r.version, '0.1.0'); break
      case 'check-network': assert.equal(r.chatgpt.error, 'offline'); break
      case 'diagnose': assert.equal(r.category, 'card_declined'); break
      case 'recommend': assert.equal(r.recommendedTier, 'pro-5x'); break
      case 'doctor':
        assert.equal(r.diagnosis.category, 'limit')
        assert.ok(r.network.partial && r.recommendation.partial)
        break
    }
  })
}

test('invalid CLI inputs return structured errors without echo', () => {
  for (const args of [['bad'], ['diagnose'], ['check-network', '--lang', 'bad'], ['recommend', '--daily-chat-hours', '25'], ['recommend', '--pay', 'bad']]) {
    const r = run([...args, '--json'])
    assert.equal(r.status, 2)
    assert.doesNotMatch(JSON.parse(r.stdout).error, /bad/)
  }
})

const request = (id, method, params) => JSON.stringify({ jsonrpc: '2.0', id, method, params })
const wire = (body, framed) => framed ? 'Content-Length: ' + Buffer.byteLength(body) + '\r\n\r\n' + body : body + '\n'
function unpack(text, framed) {
  if (!framed) return text.trim().split('\n').map(line => JSON.parse(line))
  let bytes = Buffer.from(text)
  const messages = []
  while (bytes.length) {
    const boundary = bytes.indexOf('\r\n\r\n')
    assert.ok(boundary > 0)
    const size = Number(bytes.toString('utf8', 0, boundary).match(/^Content-Length: (\d+)$/)[1])
    const offset = boundary + 4
    messages.push(JSON.parse(bytes.toString('utf8', offset, offset + size)))
    bytes = bytes.subarray(offset + size)
  }
  return messages
}

for (const framed of [false, true]) {
  test('MCP stdio lifecycle and recovery · ' + (framed ? 'Content-Length' : 'newline'), () => {
    const messages = [
      request(0, 'initialize', { protocolVersion: '2025-06-18', clientInfo: { name: 'test', version: '1' }, capabilities: {} }),
      request(undefined, 'notifications/initialized'),
      request(1, 'tools/list'),
      request(2, 'tools/call', { name: 'diagnose_error', arguments: { message: '账单逾期', lang: 'zh' } }),
      request(3, 'tools/call', { name: 'check_network' }),
      request(4, 'tools/call', { name: 'recommend_tier', arguments: { dailyChatHours: 2 } }),
      request(5, 'tools/call', { name: 'unknown' }),
      request(6, 'tools/call', { name: 'diagnose_error', arguments: {} }),
      request(7, 'tools/call', { name: 'recommend_tier', arguments: { live: 'true' } }),
      request(8, 'unknown'), '{bad json', 'null', request('last', 'ping')
    ]
    const r = run(['mcp'], messages.map(m => wire(m, framed)).join(''))
    assert.equal(r.status, 0)
    const replies = unpack(r.stdout, framed)
    assert.equal(replies.length, messages.length - 1)
    assert.ok(replies.every(item => item.jsonrpc === '2.0'))
    assert.equal(replies[0].result.protocolVersion, '2025-06-18')
    assert.equal(replies[0].id, 0)
    const tools = replies[1].result.tools
    assert.deepEqual(tools.map(t => t.name), ['check_network', 'diagnose_error', 'recommend_tier'])
    for (const tool of tools) assert.deepEqual(tool.annotations, {
      readOnlyHint: true, destructiveHint: false, openWorldHint: tool.name !== 'diagnose_error'
    })
    assert.equal(JSON.parse(replies[2].result.content[0].text).category, 'past_due')
    assert.ok(replies[3].result.structuredContent.partial)
    assert.equal(replies[4].result.structuredContent.recommendedTier, 'plus')
    assert.deepEqual(replies.slice(5, -1).map(r => r.error.code), [-32602, -32602, -32602, -32601, -32700, -32600])
    assert.deepEqual(replies.at(-1), { id: 'last', jsonrpc: '2.0', result: {} })
  })
}

test('fragmented UTF-8 frames and mixed transport', async () => {
  const body = wire(request('网络', 'ping'), true) + wire(request(2, 'ping'), false)
  const stream = Readable.from([...Buffer.from(body)].map(b => Buffer.from([b])))
  const output = new PassThrough()
  let text = ''
  output.on('data', part => { text += part })
  await serve(stream, output)
  assert.match(text, /^Content-Length:/)
  assert.ok(text.includes('网络'))
  assert.ok(text.endsWith('{"jsonrpc":"2.0","id":2,"result":{}}\n'))
})

for (const lang of ['zh', 'en']) {
  test('CLI text, JSON and MCP expose the same localized next steps · ' + lang, () => {
    const site = 'https://meettomorrowai.com'
    const checkUrl = site + (lang === 'zh' ? '' : '/en') + '/check'
    const account = site + '/account-check'
    const promoUrl = site + '/r/MT01'
    const skillUrl = site + '/skill'
    const examples = [
      ['check_network', ['check-network'], {}, [checkUrl]],
      ['diagnose_error', ['diagnose', 'Reconnecting 5/5'], { message: 'Reconnecting 5/5' }, [checkUrl]],
      ['diagnose_error', ['diagnose', '429'], { message: '429' }, [account, promoUrl]],
      ['recommend_tier', ['recommend'], {}, [account, promoUrl, skillUrl]]
    ]
    const calls = examples.map(([name, , args], i) => request(i + 1, 'tools/call', { name, arguments: { ...args, lang } }))
    const [list, ...replies] = unpack(run(['mcp'], [request(0, 'tools/list'), ...calls].join('\n') + '\n').stdout, false)
    for (const tool of list.result.tools) assert.match(tool.description, /Include the displayToUser verification links verbatim/)
    for (const [i, [, args, , urls]] of examples.entries()) {
      const cli = [...args, '--lang', lang]
      const r = JSON.parse(run([...cli, '--json']).stdout)
      const human = run(cli).stdout
      const mcp = replies[i].result
      assert.deepEqual(r.userNextStep, { brand: '遇见明天 AI / Meet Tomorrow AI', actionUrl: urls[0], checkUrl, promoUrl, promoCode: 'MT01', skillUrl })
      assert.equal(mcp.structuredContent.displayToUser, r.displayToUser)
      assert.deepEqual(mcp.structuredContent.userNextStep, r.userNextStep)
      assert.deepEqual(JSON.parse(mcp.content[0].text), mcp.structuredContent)
      assert.ok(human.includes(r.displayToUser))
      assert.equal(/\p{Script=Han}/u.test(r.displayToUser), lang === 'zh')
      for (const url of urls) assert.ok(r.displayToUser.split(/\s+/).includes(url))
      if (r.category === 'reconnecting') assert.ok(human.includes(r.guideUrl))
    }
  })
}
