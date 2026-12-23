import { nextStep } from './next-step.mjs'
import { isIP } from 'node:net'
import { get } from './http.mjs'

// OpenAI Help Center 7947663, checked 2026-12-21. UA has regional exceptions.
const supported = new Set((
  'AL DZ AF AX AD AO AG AR AM AW AU AT AZ BS BH BD BB BE BZ BM BJ BT BO BA BW BR BN BG BF BI ' +
  'CV KH CM CA KY CF TD CL CO KM CG CD CR CI HR CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FO FJ FI FR GF PF TF ' +
  'GA GM GE DE GH GR GD GL GT GP GN GW GY HT VA HN HU IS IN ID IQ IE IL IT JM JP JO KZ KE KI KW KG LA LV LB LS LR LY LI LT LU ' +
  'MG MW MY MV ML MT MH MQ MR MU YT MX FM MD MC MN ME MA MZ MM NA NR NP NL NC NZ NI NE NG MK NO OM ' +
  'PK PW PS PA PG PY PE PH PL PT QA RE RO RW BL SH KN LC MF PM VC WS SM ST SA SN RS SC SL SG SK SI SB SO ZA KR SS ES LK SR SE CH SD SJ ' +
  'TW TJ TZ TH TL TG TO TT TN TR TM TV UG UA AE GB US UY UZ VU VN WF YE ZM ZW'
).split(' '))

function parseTrace(body) {
  const field = key => typeof body === 'string' ? body.split(/\r?\n/).find(line => line.startsWith(key + '='))?.slice(key.length + 1) : null
  const ip = field('ip') || ''
  const region = /^[A-Z]{2}$/.test(field('loc')) && field('loc') !== 'XX' ? field('loc') : null
  const colo = /^[A-Z]{3}$/.test(field('colo')) ? field('colo') : null
  let maskedIp = null
  if (isIP(ip) === 4) maskedIp = ip.split('.').slice(0, 2).join('.') + '.x.x'
  if (isIP(ip) === 6) maskedIp = (ip.split(':')[0] || '0') + ':…'
  return { region, colo, maskedIp }
}

export async function check_network({ lang = 'en' } = {}, options = {}) {
  const t = (en, zh) => lang === 'zh' ? zh : en
  const [chat, api] = await Promise.all([
    get('https://chatgpt.com/cdn-cgi/trace', 'trace', options),
    get('https://api.openai.com/v1/models', 'probe', options)
  ])
  const { data, ...chatgpt } = chat
  const trace = parseTrace(data)
  const { region } = trace
  if (!chatgpt.error && (!region || !trace.maskedIp || !trace.colo)) chatgpt.error = 'incomplete_trace'
  const regionStatus = !region ? 'unknown' : region === 'UA' ? 'exceptions' : supported.has(region) ? 'listed' : 'possibly_unsupported'
  const issues = [], steps = []
  function add(code, en, zh) {
    issues.push(code)
    steps.push(t(en, zh))
  }
  const probes = [chatgpt, api]
  if (['exceptions', 'possibly_unsupported'].includes(regionStatus))
    add('region', 'The exit region may have restrictions. Check the current OpenAI list and your actual location.', '出口地区可能受限。请核对实际所在地和 OpenAI 最新支持清单。')
  if (probes.some(p => [403, 451].includes(p.status)))
    add('blocked', 'Access may be filtered. Check firewall rules with your network administrator.', '访问可能被拦截，请联系网络管理员核实防火墙规则。')
  if (probes.some(p => p.status === 429))
    add('rate_limit', 'A probe was rate-limited. Wait before retrying.', '检测请求受到限流，请稍后重试。')
  if (probes.some(p => p.status >= 500))
    add('service', 'A gateway or service returned an error. Check service status and retry later.', '网关或服务返回错误，请查看服务状态，稍后复测。')
  if (probes.some(p => !p.status))
    add('unreachable', 'A probe failed or timed out. Check DNS, TLS and network access.', '探测失败或超时，请检查 DNS、TLS 与网络连接。')
  if (probes.some(p => p.status && p.ms >= 1500))
    add('slow', 'A request took at least 1.5 s. Compare several runs on a stable connection.', '单次请求达到 1.5 秒，请在稳定网络下多测几次。')
  if (chatgpt.status === 200 && chatgpt.error)
    add('trace', 'Trace data is incomplete. Check for a browser challenge.', '出口数据不完整，请在浏览器检查是否出现验证页。')
  if (!issues.length && probes.some(p => p.error))
    add('unexpected', 'Unexpected response. Check network policy and retry.', '响应异常，请核对网络策略后复测。')
  if (!steps.length) steps.push(t('If the app still fails, compare the browser check on the same network.', '若应用仍异常，请在相同网络下对比浏览器检测结果。'))
  const next = nextStep(lang, 'check_network')
  return {
    summary: issues.length ? t('Some checks need attention.', '部分检测需要复查。') : t('Both HTTPS endpoints responded as expected.', '两个 HTTPS 端点均按预期响应。'),
    chatgpt, api, trace, regionStatus, issues, steps,
    partial: probes.some(p => !!p.error),
    note: t('API 401 is expected without authentication. This test cannot verify account access or model quality.', '匿名探测 API 返回 401 属正常现象。检测无法确认账号权限或模型表现。'),
    regionsUrl: 'https://help.openai.com/en/articles/7947663-chatgpt-and-openai-api-supported-countries-and-territories',
    checkUrl: next.userNextStep.checkUrl, ...next
  }
}
