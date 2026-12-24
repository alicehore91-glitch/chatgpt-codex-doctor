import test from 'node:test'
import assert from 'node:assert/strict'
import { check_network } from '../core/network.mjs'
import { diagnose_error } from '../core/diagnose.mjs'
import { recommend_tier, plans, intensities } from '../core/recommend.mjs'

globalThis.fetch = () => { throw Error('Offline suite') }

const cases = [
  ['limit', 'Codex 429 Too Many Requests', 'ChatGPT 本周额度触顶了'],
  ['limit', "You've hit your usage limit", 'Codex 已达到用量上限'],
  ['card_declined', 'Your payment method was declined', '外币信用卡被拒了'],
  ['card_declined', 'card_declined', '付款失败怎么办'],
  ['past_due', 'payment failed, status past_due', '账单逾期，卡被拒了'],
  ['store', 'I subscribed via the Apple App Store', '苹果内购转网页订阅冲突'],
  ['store', 'Google Play subscription still active', '谷歌商店订阅怎么处理'],
  ['annual', 'Cannot upgrade my annual subscription', '长周期年付能升级吗'],
  ['workspace', 'No seats available in Enterprise workspace', 'Team 团队席位限制'],
  ['network', 'Cloudflare access denied 403', '出口 IP 降智或被拦截'],
  ['network', 'unsupported_country_region_territory', '该地区不支持登录'],
  ['login', 'Stuck in a sign-in loop', '账号反复登录无法进入'],
  ['redeem', 'Redemption code failed', '发卡网卡密兑换失败'],
  ['redeem', 'Afraid of losing chat history if I switch accounts', '不敢换号怕丢数据'],
  ['upgrade', 'Can I upgrade Plus to Pro 20x and pay the difference?', 'Plus 升 Pro 5x/20x/50x 如何补差'],
  ['unknown', 'Unrelated error', '没有详细信息']
]
for (const [category, en, zh] of cases) {
  for (const [lang, message] of Object.entries({ en, zh })) {
    test(category + ' · ' + message, () => {
      const r = diagnose_error({ message: message + ' private-marker', lang })
      assert.equal(r.category, category)
      assert.equal(/\p{Script=Han}/u.test(r.rootCause), lang === 'zh')
      assert.ok(r.steps.length >= 2 && r.avoid.length)
      assert.ok(r.guideUrl.startsWith('https://meettomorrowai.com' + (lang === 'zh' ? '' : '/en') + '/guides'))
      assert.ok(!JSON.stringify(r).includes('private-marker'))
    })
  }
}

test('English Skill examples and chat retention questions reach the intended guides', () => {
  const examples = {
    limit: ['429', 'usage limit'],
    card_declined: ['card_declined'],
    past_due: ['past_due'],
    store: ['Apple/Google store conflict'],
    annual: ['annual plan'],
    workspace: ['workspace seat'],
    login: ['login loop'],
    redeem: ['redeem code', 'chat history retention', 'I want to keep my chat history',
      'chat history', 'data retention', 'keep chats', 'Can I keep all my chats?', 'Will I lose chats?'],
    upgrade: ['upgrade proration']
  }
  for (const [category, messages] of Object.entries(examples)) {
    for (const message of messages) {
      const result = diagnose_error({ message, lang: 'en' })
      assert.equal(result.category, category, message)
      if (category === 'redeem') {
        const slug = message === 'redeem code' ? 'chatgpt-direct-topup-vs-redeem-code' : 'chatgpt-keep-history-projects-upgrade'
        assert.equal(result.guideUrl, 'https://meettomorrowai.com/en/guides/' + slug, message)
      }
    }
  }
})

const trace = (region = 'US', ip = '192.0.2.37') => 'ip=' + ip + '\r\nloc=' + region + '\r\ncolo=LAX\r\n'
const probe = (body, status = 200, api = 401) => async url => url.includes('trace')
  ? new Response(body, { status }) : new Response(null, { status: api })

test('HTTPS GET only, anonymous 401 is reachable and trace IP is masked', async () => {
  const requests = []
  const r = await check_network({ lang: 'zh' }, { fetch(url, options) {
    requests.push({ url, options })
    return probe(trace())(url)
  } })
  assert.deepEqual(requests.map(r => r.url), ['https://chatgpt.com/cdn-cgi/trace', 'https://api.openai.com/v1/models'])
  for (const { options } of requests) {
    assert.equal(options.method, 'GET')
    assert.equal(options.credentials, 'omit')
    assert.equal(options.redirect, 'error')
    assert.ok(options.signal)
  }
  assert.equal(r.partial, false)
  assert.equal(r.api.status, 401)
  assert.equal(r.chatgpt.status, 200)
  assert.ok(r.chatgpt.ms >= 0 && r.api.ms >= 0)
  assert.match(r.summary, /响应/)
  assert.deepEqual(r.trace, { region: 'US', maskedIp: '192.0.x.x', colo: 'LAX' })
  assert.equal(r.regionStatus, 'listed')
  assert.ok(!JSON.stringify(r).includes('192.0.2.37'))
})

test('possible unsupported region, exceptions, IPv6 and missing data', async () => {
  const r = await check_network({}, { fetch: probe(trace('CN', '2001:db8::1')) })
  assert.equal(r.regionStatus, 'possibly_unsupported')
  assert.ok(r.issues.includes('region'))
  assert.equal(r.trace.maskedIp, '2001:…')
  assert.equal((await check_network({}, { fetch: probe(trace('UA')) })).regionStatus, 'exceptions')
  const missing = await check_network({}, { fetch: probe('<html>Challenge</html>') })
  assert.equal(missing.trace.maskedIp, null)
  assert.equal(missing.regionStatus, 'unknown')
  assert.ok(missing.partial)
})

for (const [status, issue] of [[500, 'service'], [403, 'blocked'], [429, 'rate_limit'], [404, 'unexpected']]) {
  test('HTTP ' + status, async () => {
    const r = await check_network({}, { fetch: probe(trace(), status, status) })
    assert.ok(r.partial && r.issues.includes(issue))
    assert.equal(r.trace.region, null)
    assert.equal(r.api.status, status)
  })
}

const stall = () => new Promise(() => {})
const offline = () => { throw Error('private-marker') }
test('reject a captive portal with HTTP 200 instead of a model list', async () => {
  const r = await check_network({}, url => url.includes('trace') ? new Response(trace()) : new Response('<html>'))
  assert.equal(r.api.error, 'invalid_response')
  assert.ok(r.partial)
})

test('a slow API response is flagged even if both hosts are reachable', async () => {
  const r = await check_network({}, async url => {
    if (url.includes('trace')) return new Response(trace())
    await new Promise(resolve => setTimeout(resolve, 1510))
    return Response.json({ data: [] })
  })
  assert.equal(r.partial, false)
  assert.deepEqual(r.issues, ['slow'])
})
for (const [reason, fetch] of [['offline', offline], ['timeout', stall],
  ['timeout', () => ({ status: 200, text: stall })]]) {
  test('network and pricing degrade on ' + reason, { timeout: 1000 }, async () => {
    const options = { fetch, timeoutMs: 25 }
    const [network, pricing] = await Promise.all([check_network({}, options), recommend_tier({ live: true }, options)])
    assert.equal(network.chatgpt.error, reason)
    assert.ok(network.partial && pricing.partial)
    assert.equal(pricing.offers.length, 0)
    assert.equal(pricing.tiers.length, 5)
    assert.ok(!JSON.stringify([network, pricing]).includes('private-marker'))
  })
}

for (const [i, codexIntensity] of intensities.entries()) {
  test('offline workload ' + codexIntensity, async () => {
    let calls = 0
    const r = await recommend_tier({ codexIntensity, hasOverseasCard: true }, { fetch() { calls++ } })
    assert.equal(calls, 0)
    assert.equal(r.recommendedTier, plans[Math.max(0, i - 1)])
    assert.match(r.steps.join(' '), /directly.*OpenAI.*first/)
    assert.equal(r.offers, undefined)
  })
}

test('usage, changing tiers, channel conflicts and workspace guidance', async () => {
  const daily = await recommend_tier({ dailyChatHours: 1.5 })
  assert.equal(daily.recommendedTier, 'plus')
  assert.equal(daily.weeklyChatHours, 10.5)
  const r = await recommend_tier({ codexIntensity: 'extreme', currentPlan: 'plus', hasOverseasCard: false, pay: 'alipay', lang: 'zh' })
  assert.equal(r.paymentConflict, false)
  assert.match(r.steps.join(' '), /补差.*没有稳定外币卡.*以结账页当下开放渠道为准/)
  assert.equal(r.accountCheckUrl, 'https://meettomorrowai.com/account-check')
  assert.match((await recommend_tier({ currentPlan: 'team' })).steps[0], /admin/)
  assert.match((await recommend_tier({ currentPlan: 'pro-20x' })).steps[0], /lower tier/)
})

function feed(url) {
  const id = new URL(url).searchParams.get('productId')
  const items = () => [{ method: 'alipay', selectable: true }, { method: 'bep20', selectable: true }]
  if (!id) return {
    promo: null,
    catalog: plans.slice(1).map(id => ({ id, family: 'chatgpt', listed: true })),
    offers: Object.fromEntries(plans.slice(1).map(id => [id, { items: items() }]))
  }
  return { items: items(), prices: items().map(({ method, selectable }) => ({
    available: selectable, planId: id, method, locked: false, requiresOwnerQuote: true,
    purpose: 'display-only', promoCode: null, currency: method === 'alipay' ? 'CNY' : 'USDT',
    network: method === 'alipay' ? null : method, minorUnitExponent: 2, amountMinor: id.length
  })) }
}

test('five fixed requests, exact decimal formatting and payment filters', async () => {
  const calls = []
  const fetch = async (url, options) => {
    calls.push({ url, options })
    return Response.json(feed(url))
  }
  const r = await recommend_tier({ live: true }, { fetch })
  assert.equal(calls.length, 5)
  assert.ok(calls.every(c => c.options.method === 'GET' && c.url.startsWith('https://meettomorrowai.com/api/v1/')))
  assert.equal(r.partial, false)
  assert.equal(r.offers.length, 8)
  assert.ok(Number.isFinite(Date.parse(r.observedAt)))
  assert.equal(r.offers[0].amount, '0.0' + 'plus'.length)
  assert.equal(r.offers.at(-1).network, 'BEP20')
  for (const pay of ['alipay', 'usdt']) {
    const filtered = await recommend_tier({ live: true, pay }, { fetch })
    assert.equal(filtered.offers.length, 4)
    assert.ok(filtered.offers.every(o => o.pay === pay))
  }
})

for (const [name, corrupt] of Object.entries({
  html: () => new Response('<html>'),
  server: () => new Response(null, { status: 500 }),
  mock: data => Response.json({ ...data, mock: true }),
  invalid: data => Response.json({ ...data, prices: [] }),
  mismatched: data => Response.json({ ...data, items: data.items.reverse() })
})) {
  test('preserve unaffected prices · ' + name, async () => {
    const r = await recommend_tier({ live: true }, { fetch: url => url.includes('=plus') ? corrupt(feed(url)) : Response.json(feed(url)) })
    assert.equal(r.partial, true)
    assert.equal(r.offers.length, 6)
    assert.equal(r.unavailable.length, 2)
    assert.ok(r.offers.every(o => o.plan !== 'plus'))
  })
}

for (const pay of ['alipay', 'usdt']) {
  test('Pro 50x follows live channel flags · ' + pay, async () => {
    const input = { live: true, codexIntensity: 'extreme', pay }
    for (const mode of ['open', 'disabled', 'changed', 'offline']) {
      const fetch = async url => {
        if (mode === 'offline') throw Error()
        const data = feed(url)
        const items = data.offers?.['pro-50x']?.items ?? (url.includes('=pro-50x') ? data.items : null)
        if (items && (mode === 'disabled' || (mode === 'changed' && data.items))) {
          const index = pay === 'alipay' ? 0 : 1
          items[index].selectable = false
          if (data.prices) data.prices[index].available = false
        }
        return Response.json(data)
      }
      const result = await recommend_tier(input, { fetch })
      assert.equal(result.paymentConflict, mode === 'disabled')
      assert.equal(result.offers.some(o => o.plan === 'pro-50x' && o.pay === pay), mode === 'open')
      assert.equal(result.partial, mode !== 'open')
      assert.match(result.steps.join(' '), /availability at checkout/)
    }
  })
}

test('reconnecting matches interrupted streams without displacing billing, store or limit signals', () => {
  for (const message of ['Reconnecting 5/5', 'reconnecting 2/12', 'RECONNECTING', 'stream disconnected',
    'connection reset', 'ECONNRESET', 'WebSocket closed', '断流', '反复重连'])
    assert.equal(diagnose_error({ message }).category, 'reconnecting', message)
  for (const [signal, category] of [['429', 'limit'], ['past_due', 'past_due'], ['App Store', 'store'], ['card_declined', 'card_declined']])
    assert.equal(diagnose_error({ message: 'Reconnecting 5/5 ' + signal }).category, category)
})

for (const lang of ['zh', 'en']) {
  test('four reconnecting checks and localized guide · ' + lang, () => {
    const r = diagnose_error({ lang, message: 'Reconnecting 5/5 private-marker' })
    assert.equal(r.guideUrl, 'https://meettomorrowai.com' + (lang === 'zh' ? '' : '/en') + '/guides/codex-cli-reconnecting-5-5-fix')
    assert.equal(r.steps.length, 4)
    assert.match(r.steps[0], lang === 'zh' ? /网页版 ChatGPT/ : /ChatGPT in your browser/)
    for (const item of ['HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'NO_PROXY', 'SOCKS', 'IDE']) assert.ok(r.steps[1].includes(item))
    assert.match(r.steps[2], /codex login status.*\/status.*API/)
    assert.match(r.steps[3], lang === 'zh' ? /不能判定额度用完.*无法解决代理或网络故障/ : /does not prove.*quota.*cannot fix proxy or network/)
    assert.doesNotMatch(JSON.stringify(r), /private-marker/)
  })

  test('verification links are relevant to the diagnosis · ' + lang, () => {
    for (const message of ['429', 'upgrade', 'redeem', 'card_declined', 'past_due', 'App Store', 'annual']) {
      const r = diagnose_error({ message, lang })
      assert.equal(r.userNextStep.actionUrl, 'https://meettomorrowai.com/account-check')
      for (const url of [r.userNextStep.actionUrl, r.userNextStep.promoUrl]) assert.ok(r.displayToUser.includes(url))
      assert.match(r.displayToUser, /10 .*MT01/s)
    }
    for (const message of ['403', '断流', 'login loop', 'workspace', 'unrecognized']) {
      const r = diagnose_error({ message, lang })
      assert.ok(r.displayToUser.includes(['network', 'reconnecting'].includes(r.category) ? r.userNextStep.checkUrl : r.guideUrl))
      assert.doesNotMatch(r.displayToUser, /MT01|account-check/)
    }
  })
}

test('specific quota signals take priority over stream and login callback text', () => {
  for (const signal of ['HTTP_429', 'status=429', 'usage_limit', 'usage   limit', '用量上限']) {
    assert.equal(diagnose_error({message: 'Reconnecting 5/5 localhost:1455 ' + signal}).category, 'limit')
  }
  assert.equal(diagnose_error({message: 'Reconnecting after 14290 ms'}).category, 'reconnecting')
})

for (const lang of ['zh', 'en']) {
  test('provider fallback and local callback instructions · ' + lang, () => {
    const stream = diagnose_error({lang, message: 'WebSocket stream disconnected'})
    for (const key of ['base_url', '~/.codex/config.toml', '[model_providers.<id>]', 'supports_websockets = false', 'wire_api = "responses"', 'HTTP/SSE'])
      assert.ok(stream.steps.join(' ').includes(key))
    assert.ok(stream.displayToUser.includes('https://meettomorrowai.com/status'))
    const login = diagnose_error({lang, message: 'codex login Reconnecting localhost:1455/auth/callback'})
    assert.equal(login.category, 'login')
    assert.match(login.steps.join(' '), /localhost,127\.0\.0\.1,::1.*no_proxy.*codex login --device-auth/)
    assert.doesNotMatch(diagnose_error({lang, message: 'login loop'}).steps.join(' '), /1455|device-auth/)
  })
}

for (const signal of ['weekly_limit_reached', 'limit_exceeded']) {
  test(signal + ' takes priority over reconnecting', () => {
    assert.equal(diagnose_error({message: 'Reconnecting 5/5 ' + signal}).category, 'limit')
  })
}

test('explicit rate limits take priority over organization context', () => {
  for (const message of ['429 for organization', 'rate limit reached for organization', '429 / rate limit reached for organization'])
    assert.equal(diagnose_error({message}).category, 'limit', message)
  assert.equal(diagnose_error({message: 'organization seat required'}).category, 'workspace')
})
