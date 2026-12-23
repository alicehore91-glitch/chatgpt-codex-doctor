import { nextStep } from './next-step.mjs'
import { get } from './http.mjs'

export const plans = ['free', 'plus', 'pro-5x', 'pro-20x', 'pro-50x']
export const intensities = ['none', 'light', 'moderate', 'heavy', 'intensive', 'extreme']
const base = 'https://meettomorrowai.com/api/v1/'

function displayAmount(row, plan, method) {
  const crypto = method === 'bep20'
  if (row?.available !== true || row.mock === true || row.planId !== plan ||
      row.method !== method || row.currency !== (crypto ? 'USDT' : 'CNY') ||
      row.network !== (crypto ? 'bep20' : null) || row.purpose !== 'display-only' ||
      row.promoCode !== null || row.requiresOwnerQuote !== true || row.locked !== false ||
      row.minorUnitExponent !== 2 || !Number.isSafeInteger(row.amountMinor) || row.amountMinor <= 0) return null
  const digits = String(row.amountMinor).padStart(3, '0')
  return digits.slice(0, -2) + '.' + digits.slice(-2)
}

async function prices(pay, options) {
  const ids = plans.slice(1)
  const [catalog, ...responses] = await Promise.all([
    get(base + 'mt/storefront-bootstrap', 'json', options),
    ...ids.map(id => get(base + 'payment-methods?productId=' + id + '&prices=1', 'json', options))
  ])
  const boot = catalog.data
  const offers = [], unavailable = []
  for (const [index, plan] of ids.entries()) {
    const { data, error } = responses[index]
    const items = boot?.offers?.[plan]?.items
    const listed = boot?.promo === null && Array.isArray(boot.catalog) &&
      boot.catalog.some(item => item?.id === plan && item.family === 'chatgpt' && item.listed === true)
    for (const method of ['alipay', 'bep20']) {
      const channel = method === 'bep20' ? 'usdt' : 'alipay'
      if (pay && channel !== pay) continue
      const pos = Array.isArray(items) ? items.findIndex(i => i?.method === method) : -1
      const item = data?.items?.[pos]
      const row = data?.prices?.[pos]
      const disabled = listed && pos >= 0 && data?.mock !== true && Array.isArray(data?.items) &&
        item?.method === method && items[pos].selectable === false && item.selectable === false
      const amount = listed && pos >= 0 && items[pos].selectable === true && data?.mock !== true && Array.isArray(data?.items) &&
        Array.isArray(data?.prices) && item?.method === method && item.selectable === true &&
        displayAmount(row, plan, method)
      if (amount) offers.push({ plan, pay: channel, amount, currency: row.currency, network: method === 'bep20' ? 'BEP20' : null })
      else unavailable.push({ plan, pay: channel, reason: disabled ? 'disabled' : catalog.error || error || 'unavailable' })
    }
  }
  return { source: 'Meet Tomorrow AI', observedAt: new Date().toISOString(), partial: unavailable.length > 0, offers, unavailable }
}

export async function recommend_tier({
  codexIntensity = 'none', dailyChatHours = 0, currentPlan = 'free',
  hasOverseasCard, pay, live = false, lang = 'en'
} = {}, options = {}) {
  const t = (en, zh) => lang === 'zh' ? zh : en
  const tiers = [
    ['Free', t('Occasional questions or short trials.', '偶尔提问或短时试用。')],
    ['Plus', t('Daily chat and regular short coding tasks.', '日常对话与常规短编程任务。')],
    ['Pro 5x', t('Frequent coding when Plus limits interrupt work.', '频繁编程，Plus 额度常打断工作时再考虑。')],
    ['Pro 20x', t('Long, intensive coding sessions with repeated limits on the lower tier.', '长时间密集开发，低档反复触顶时再考虑。')],
    ['Pro 50x', t('Exceptional sustained workloads that outgrow the other tiers.', '其他档位仍不够用的持续高强度任务。')]
  ].map(([label, fit], index) => ({ plan: plans[index], label, fit }))
  const rank = Math.max(dailyChatHours >= 1 ? 1 : 0, intensities.indexOf(codexIntensity) - 1)
  const weeklyChatHours = Number((dailyChatHours * 7).toFixed(2))
  const current = plans.indexOf(currentPlan)
  const steps = [current < 0
    ? t('Ask your workspace admin about included usage before comparing personal plans.', '比较个人套餐前，请先向管理员确认组织额度。')
    : current === rank
      ? t('Keep your current plan if usage fits.', '用量够用就维持当前档。')
      : current > rank
        ? t('Review actual usage before considering a lower tier at renewal.', '续订前核对实际用量，再考虑是否降档。')
        : t('Check actual usage and resets first. Move up only if limits repeatedly interrupt work.', '先看真实用量和重置时间，频繁触顶影响工作再升档。')]
  if (current > 0 && current < rank)
    steps.push(t('Check your existing subscription for upgrade credit and the effective date. A list price cannot determine the difference.', '在原订阅中核实补差抵扣与生效日期，标价无法确定差额。'))
  steps.push(hasOverseasCard === true
    ? t('If a paid plan is needed, try your eligible card directly on the official OpenAI site first.', '如需付费，优先在 OpenAI 官网直接绑定符合条件的外币卡。')
    : t('Check official billing options first. Without a suitable card, compare available channels and fees.', '先查看官网可用渠道。没有稳定外币卡时，再比较其他渠道及费用。'))
  steps.push(t('Pro 50x supports Alipay / USDT, subject to availability at checkout.', 'Pro 50x 支持支付宝 / USDT（以结账页当下开放渠道为准）。'))
  const next = nextStep(lang, 'recommend_tier')
  const result = {
    recommendedTier: plans[rank], currentPlan, paymentConflict: false, weeklyChatHours,
    workload: dailyChatHours > 0 ? t(
      'At that daily average, chat time is about ' + weeklyChatHours + ' hours per week.',
      '按这个日均时长估算，每周聊天约 ' + weeklyChatHours + ' 小时。'
    ) : undefined,
    summary: tiers[rank].label + ' · ' + tiers[rank].fit, steps, tiers,
    note: t('These are storefront labels and workload estimates. Actual limits vary. Display prices exclude personal upgrade credits.',
      '档位名来自站点，建议按工作量估算。实际额度会变化，展示价未计入个人升级抵扣。'),
    accountCheck: t('Optional free account check (about 10 seconds, timing varies).', '可选免费账号体检，约 10 秒，实际耗时会有差异。'),
    accountCheckUrl: next.userNextStep.actionUrl, ...next
  }
  if (live === true) {
    Object.assign(result, await prices(pay, options))
    result.paymentConflict = result.unavailable.some(entry =>
      entry.plan === result.recommendedTier && entry.pay === pay && entry.reason === 'disabled')
    if (result.paymentConflict) steps.push(t(
      'The selected method is currently disabled for this tier. Check the options at checkout.',
      '当前目录未开放该档所选渠道，请在结账页核对可用选项。'))
  }
  return result
}
