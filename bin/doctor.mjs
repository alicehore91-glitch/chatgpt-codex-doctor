#!/usr/bin/env node
import { serve, tools, valid, version } from '../adapters/mcp.mjs'
import { check_network } from '../core/network.mjs'
import { diagnose_error } from '../core/diagnose.mjs'
import { recommend_tier } from '../core/recommend.mjs'

const argv = process.argv.slice(2)
const json = argv.includes('--json')
const zh = argv.includes('--lang=zh') || argv[argv.indexOf('--lang') + 1] === 'zh'
const help = [
  'chatgpt-codex-doctor ' + version + ' · 遇见明天 AI (Meet Tomorrow AI)',
  zh ? '用法  chatgpt-codex-doctor <命令> [选项]' : 'Usage  chatgpt-codex-doctor <command> [options]',
  '  check-network       ' + (zh ? '检测公开 HTTPS 端点' : 'Probe public HTTPS endpoints'),
  '  diagnose "429"      ' + (zh ? '离线诊断简短脱敏报错' : 'Explain a short redacted error offline'),
  '  recommend           ' + (zh ? '离线选档，--live 查参考价' : 'Compare tiers offline, --live adds reference prices'),
  '  doctor              ' + (zh ? '网络与选档，可加 --message' : 'Network and tiers, optionally --message'),
  '  mcp                 JSON-RPC 2.0 stdio',
  '  --codex-intensity none|light|moderate|heavy|intensive|extreme',
  '  --daily-chat-hours 0..24  --current-plan free|plus|pro-5x|pro-20x|pro-50x|team|business|enterprise',
  '  --has-overseas-card true|false  --pay alipay|usdt  --live',
  '  --lang zh|en  --json  --help  --version'
].join('\n')

function parse() {
  const args = {}, positional = []
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]
    if (token === '--json') continue
    if (!token.startsWith('--')) { positional.push(token); continue }
    const [name, inline] = token.slice(2).split(/=(.*)/s)
    const key = name.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())
    if (Object.hasOwn(args, key) || !/^[a-z][a-zA-Z]*$/.test(key)) throw Error()
    let value = inline
    if (value === undefined) {
      if (['live', 'hasOverseasCard'].includes(key) && !['true', 'false'].includes(argv[i + 1])) value = 'true'
      else value = argv[++i]
    }
    if (!value || value.startsWith('--')) throw Error()
    if (['hasOverseasCard', 'live'].includes(key) && ['true', 'false'].includes(value)) value = value === 'true'
    if (key === 'dailyChatHours') value = Number(value)
    args[key] = value
  }
  const [command, ...rest] = positional
  if (rest.length) {
    if (!['diagnose', 'doctor'].includes(command) || args.message !== undefined) throw Error()
    args.message = rest.join(' ')
  }
  return { command, args }
}

function render(r) {
  if (r.network) return [r.network, r.diagnosis, r.recommendation].filter(Boolean).map(render).join('\n\n')
  const lines = [r.rootCause || r.summary]
  if (r.trace) {
    for (const [host, p] of [['chatgpt.com', r.chatgpt], ['api.openai.com', r.api]])
      lines.push([host, p.status ?? '—', p.ms + ' ms', p.error].filter(Boolean).join(' · '))
    lines.push([r.trace.region, r.trace.colo, r.trace.maskedIp, r.regionStatus].filter(Boolean).join(' · '))
  }
  if (r.tiers) {
    lines[0] = (zh ? '建议先比较 ' : 'Start with ') + r.summary
    lines.push(r.workload)
    for (const tier of r.tiers) {
      if (tier.plan !== r.recommendedTier) lines.push('  ' + tier.label + ' · ' + tier.fit)
    }
  }
  if (r.offers) {
    lines.push(r.source + ' · ' + r.observedAt)
    for (const o of r.offers) lines.push([o.plan, o.pay, o.network, o.amount, o.currency].filter(Boolean).join(' '))
    if (r.partial) lines.push(zh ? '部分或全部参考价暂不可用。' : 'Some or all reference prices are unavailable.')
  }
  lines.push(...r.steps.map(step => '• ' + step), ...(r.avoid ?? []), r.note,
    r.guideUrl !== r.userNextStep.actionUrl && r.guideUrl, r.regionsUrl, r.displayToUser)
  return lines.filter(Boolean).join('\n')
}

async function main() {
  if (!argv.length || argv.includes('--help') || argv.includes('-h')) return json ? { help } : help
  if (argv.includes('--version') || argv.includes('-v')) return json ? { version } : version
  const { command, args } = parse()
  const schemas = tools.map(tool => tool.inputSchema)
  if (command === 'doctor') {
    const { message, ...settings } = args
    const diagnostic = { message, lang: args.lang ?? 'en' }
    if (!valid(schemas[2], settings) || (message !== undefined && !valid(schemas[1], diagnostic))) throw Error()
    const [network, recommendation] = await Promise.all([check_network(settings), recommend_tier(settings)])
    return { network, recommendation, diagnosis: message ? diagnose_error(diagnostic) : undefined }
  }
  const index = ['check-network', 'diagnose', 'recommend'].indexOf(command)
  if (index < 0 || !valid(schemas[index], args)) throw Error()
  return [check_network, diagnose_error, recommend_tier][index](args)
}

process.stdout.on('error', () => process.exit(1))
if (argv.length === 1 && argv[0] === 'mcp') {
  try { await serve() } catch { process.exitCode = 1 }
} else {
  try {
    const result = await main()
    const text = json ? JSON.stringify(result) : typeof result === 'string' ? result : render(result)
    // Aborted connections may otherwise keep the CLI alive after the deadline.
    process.stdout.write(text + '\n', () => process.exit(0))
  } catch {
    const error = zh ? '参数无效，请查看 --help。' : 'Invalid arguments. See --help.'
    process.stdout.write((json ? JSON.stringify({ error }) : error) + '\n', () => process.exit(2))
  }
}
