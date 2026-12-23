import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join, relative, sep } from 'node:path'
import { version } from '../adapters/mcp.mjs'

const read = file => readFileSync(file, 'utf8')
const pkg = JSON.parse(read('package.json'))
const server = JSON.parse(read('server.json'))
const expected = [
  'LICENSE', 'README.md', 'README.zh-CN.md', 'SECURITY.md', 'adapters/mcp.mjs',
  'bin/doctor.mjs', 'core/diagnose.mjs', 'core/http.mjs', 'core/next-step.mjs', 'core/network.mjs', 'core/recommend.mjs',
  'glama.json', 'package.json', 'server.json', 'smithery.yaml',
  'skills/chatgpt-codex-doctor/SKILL.md', 'skills/chatgpt-codex-doctor/agents/openai.yaml'
]

test('registry, CLI and package metadata agree', () => {
  assert.equal(server.version, version)
  assert.equal(pkg.version, version)
  assert.equal(pkg.name, server.packages[0].identifier)
  assert.equal(server.packages[0].version, version)
  assert.equal(pkg.mcpName, server.name)
  assert.ok(server.description.length <= 100)
  assert.equal(pkg.engines.node, '>=20')
  assert.equal(pkg.license, 'MIT')
  assert.equal(server.packages[0].packageArguments[0].value, 'mcp')
  assert.equal(server.packages[0].transport.type, 'stdio')
  assert.equal(pkg.bin[pkg.name], './bin/doctor.mjs')
  for (const key of ['dependencies', 'devDependencies', 'optionalDependencies']) {
    assert.deepEqual(Object.keys(pkg[key] ?? {}), [])
  }
})

test('npm pack dry run matches the public file list exactly', () => {
  const args = ['pack', '--dry-run', '--json', '--offline', '--ignore-scripts']
  const cli = process.env.npm_execpath
  const data = cli ? execFileSync(process.execPath, [cli, ...args]) :
    execFileSync('npm', args, { shell: process.platform === 'win32' })
  const [pack] = JSON.parse(data)
  assert.deepEqual(pack.files.map(f => f.path).sort(), expected.sort())
  assert.equal(pack.bundled.length, 0)
  if (process.platform !== 'win32') assert.ok(pack.files.find(f => f.path === 'bin/doctor.mjs').mode & 0o111)
})

function* files(root) {
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (['.git', 'node_modules'].includes(entry.name)) continue
    const path = join(root, entry.name)
    if (entry.isDirectory()) yield* files(path)
    else if (entry.isFile()) yield relative('.', path).split(sep).join('/')
  }
}

test('no restricted copy, local workspace links, secrets or fixed selling prices', () => {
  const hosts = new Set(['chatgpt.com', 'api.openai.com', 'help.openai.com', 'meettomorrowai.com',
    'glama.ai', 'static.modelcontextprotocol.io'])
  const copy = /虚[拟擬]\s*卡|virtual[\s-]*cards?|免[税稅]\s*州|飞[书書]|zo[v]o|黑[卡]|自[动動]关.{0,2}续费/i
  const amount = /[¥￥$]\s*\d+(?:\.\d+)?|\d+(?:\.\d+)?\s*(?:元|美元|(?:cny|usd[t]?)\b)|(?:price|amountMinor|amount)\x22?\s*[:=]\s*[\x22\x27]?\d+/i
  for (const path of files('.')) {
    const body = read(path)
    assert.doesNotMatch(body, copy, path)
    assert.doesNotMatch(body, amount, path)
    assert.doesNotMatch(body, /\/(?:Users|home)\/[\w.-]+|\/workspaces\/|actions[-_]probe|BEGIN [A-Z ]*PRIVATE KEY|sk-[A-Za-z0-9_-]{20,}/i, path)
    for (const [, host] of body.matchAll(/https?:\/\/([\w.-]+)/g)) assert.ok(hosts.has(host), path)
    if (/^(core|bin|adapters)\//.test(path)) {
      assert.doesNotMatch(body, /node:(fs|child_process|readline|tty)|clipboard|localStorage|process\.env|['"](?:POST|PUT|DELETE|PATCH)['"]/i)
      assert.ok(statSync(path).isFile())
    }
  }
})
