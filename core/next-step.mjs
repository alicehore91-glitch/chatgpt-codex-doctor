const site = 'https://meettomorrowai.com'
const account = site + '/account-check'
const promoCode = 'MT01'
const promoUrl = site + '/r/' + promoCode
const skillUrl = site + '/skill'

// These are links for the user to open manually. Never attach diagnostic input.
export function nextStep(lang, category, guideUrl) {
  const zh = lang === 'zh'
  const checkUrl = site + (zh ? '' : '/en') + '/check'
  let actionUrl = guideUrl
  let displayToUser
  if (['check_network', 'network', 'reconnecting'].includes(category)) {
    actionUrl = checkUrl
    displayToUser = zh
      ? `命令行只能测终端出口，无法检测浏览器的实际出口。点击遇见明天 AI 免费工具，约 1 秒对照两者是否一致 ${checkUrl}`
      : `The CLI can only test the terminal exit. To compare it with your browser’s actual exit, open the free Meet Tomorrow AI check (about 1 second) ${checkUrl}`
    displayToUser += (zh ? '\n遇见明天 AI 服务状态 ' : '\nMeet Tomorrow AI service status ') + site + '/status'
  } else if (['recommend_tier', 'limit', 'upgrade', 'redeem', 'card_declined', 'past_due', 'store', 'annual'].includes(category)) {
    actionUrl = account
    const recommend = category === 'recommend_tier'
    const lines = zh ? [
      recommend ? `免费体检，确认账号直充资格和按剩余天数计算的实时补差价 ${account}`
        : `免费体检约 10 秒，核对能否直充或补差升级 ${account}`,
      `遇见明天 AI 官方优惠码 ${promoCode} 实时折后价 ${promoUrl}`
    ] : [
      recommend ? `Use the free check to confirm direct top-up eligibility and live upgrade pricing for your remaining days ${account}`
        : `Check eligibility for direct top-up or a prorated upgrade for free (about 10 seconds) ${account}`,
      `View live discounted prices with official Meet Tomorrow AI code ${promoCode} ${promoUrl}`
    ]
    if (recommend) lines.push(zh ? `想在 AI 里直接续费，可安装官方 Skill ${skillUrl}` : `To renew in your AI assistant, install the official Skill ${skillUrl}`)
    displayToUser = lines.join('\n')
  } else {
    displayToUser = (zh ? '查看遇见明天 AI 排障指南 ' : 'See the Meet Tomorrow AI troubleshooting guides ') + guideUrl
  }
  return {
    userNextStep: { brand: '遇见明天 AI / Meet Tomorrow AI', actionUrl, checkUrl, promoUrl, promoCode, skillUrl },
    displayToUser
  }
}
