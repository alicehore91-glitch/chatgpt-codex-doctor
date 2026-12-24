import { nextStep } from './next-step.mjs'
// Specific billing or access signals take priority over generic upgrade questions.
const limitAdvice = [
  'codex-usage-limits-plus-vs-pro-5x-20x-50x',
  ['This may be a request rate limit, a usage cap or exhausted API quota.', 'Check the product, usage meter and reset time. For API calls check API billing separately.', 'Respect Retry-After when present and reduce concurrent requests.', 'Do not assume a ChatGPT upgrade resolves an API 429.'],
  ['可能是请求过快、套餐用量触顶或 API 配额不足。', '核对产品、用量和重置时间。API 调用需单独查看 API 账单。', '若有 Retry-After，请按提示等待并减少并发。', '升级 ChatGPT 未必能解决 API 429。']
]

const cases = [
  ['past_due', /past[ _-]?due|payment overdue|overdue|unpaid invoice|outstanding balance|逾期|欠费|欠款|未结清|未支付账单/,
    'chatgpt-payment-failed-past-due-fix',
    ['An earlier invoice may still be open.', 'Check the invoice and billing provider on the original account.', 'Resolve discrepancies with billing support before retrying.', 'Avoid starting another subscription while a charge is pending.'],
    ['之前的账单可能尚未结清。', '在原账号核对账单状态与收款渠道。', '金额有疑问时先联系账单支持，再决定是否重试。', '待扣款期间避免重复订阅。']],
  ['store', /app ?store|apple (?:id|subscription|billing|purchase)|google play|(?:apple|google) store conflict|in[ -]?app (?:purchase|subscription)|purchased (?:through|via) (?:apple|google)|内购|苹果订阅|谷歌商店|苹果商店/,
    'chatgpt-apple-google-store-to-web',
    ['A mobile store may still manage the subscription.', 'Check the store account and the ChatGPT account used at purchase.', 'Before changing channels, verify renewal and the actual end date in the store.', 'Deleting an app does not cancel a subscription. Avoid overlapping charges.'],
    ['订阅可能仍由手机应用商店管理。', '核对购买时的商店账号和 ChatGPT 账号。', '切换渠道前在商店确认续订状态和实际到期日。', '卸载应用不会取消订阅，避免跨渠道重复扣款。']],
  ['annual', /annual|yearly|long[ -]?term|long[ -]?cycle|year[ -]?long|12[ -]?month|年付|包年|年订阅|年度套餐|长周期|按年/,
    'chatgpt-plus-upgrade-pro-prorated',
    ['An existing billing term can affect when a change takes effect.', 'Check the billing cycle and renewal date with the original provider.', 'Confirm the effective date and any credit before changing plans.', 'Do not assume monthly terms apply or unused time is refundable.'],
    ['现有订阅周期可能影响变更生效时间。', '向原渠道核对计费周期与续订日期。', '变更前确认生效日及剩余时长能否抵扣。', '别直接套用月付规则，也别预设可退剩余费用。']],
  // Rate-limit errors often name the organization that owns the quota.
  ['limit', /(?<![a-z0-9])429(?![a-z0-9])|rate[\s_-]*limit|too[\s_-]+many[\s_-]+requests|limit[\s_-]+(?:reached|exceeded)/, ...limitAdvice],
  ['workspace', /\b(team|enterprise|business|workspace|seats?|organization|organisation)\b|席位|组织|团队|企业版|工作区/,
    '',
    ['Workspace access may depend on assigned seats and admin policies.', 'Verify the active workspace and membership.', 'Ask an admin to check the assigned seat and feature permissions.', 'A personal plan may not change workspace permissions.'],
    ['工作区权限可能受席位分配或组织策略限制。', '确认当前工作区与成员身份。', '请管理员核查席位分配及功能权限。', '个人套餐未必能改变组织权限。']],
  ['redeem', /redeem|redemption|voucher|activation code|\bcdk\b|switch(?:ing)? accounts?|change accounts?|chang(?:e|ing) my account|\b(?:chat[ -]+history|data[ -]+retention|keep(?:ing)?\s+(?:(?:my|our|the|all)\s+){0,2}chats)\b|(?:los[et]|losing|lost).{0,32}(?:chats?|history|data|projects?)|发卡网|卡密|兑换|激活码|换号|换账号|丢(?:失)?(?:数据|记录|聊天)|保留.{0,6}(?:记录|数据)/,
    'chatgpt-direct-topup-vs-redeem-code',
    ['A code may be invalid or account-specific. History may stay with the original account.', 'Confirm the original account and review any available export options.', 'Ask the issuing service to verify validity using a redacted receipt.', 'Never share a code or sign-in details. Do not assume accounts can be merged.'],
    ['兑换码可能失效或绑定特定账号，历史记录可能只在原号中保留。', '确认原账号，查看可用的数据导出选项。', '凭脱敏凭证联系发行方核实有效性。', '不要透露完整兑换码或登录信息，也别假定账号可以合并。']],
  ['card_declined', /card.{0,24}(?:declin|reject|fail)|declin.{0,10}card|payment.{0,24}(?:declin|reject|fail)|do_not_honor|(?:卡|支付|付款|扣款|交易).{0,12}(?:被拒|拒绝|失败|拒付)|拒付/,
    'chatgpt-payment-declined-alipay-usdt',
    ['The issuer or payment processor may have declined the transaction.', 'Verify billing details and supported locations privately with the provider.', 'Ask the issuer about online recurring payments and authorization.', 'Avoid repeated retries or sending card details to support chats.'],
    ['发卡行或支付渠道可能拒绝了交易。', '在原渠道自行核对账单资料和受支持地区。', '向发卡行确认线上订阅扣款权限及授权情况。', '避免连续重试，不要在聊天中发送卡片信息。']],
  ['limit', /usage[\s_-]*(?:cap|limit)|reached[\s_-]+(?:(?:your|the)[\s_-]+)?(?:(?:weekly|daily)[\s_-]+)?limit|quota|out[\s_-]+of[\s_-]+credits|额度|用量|触顶|上限|限流|次数用完|请求过多/, ...limitAdvice],
  // Preserve the login category but give loopback failures specific advice.
  ['login', /(?:localhost|127\.0\.0\.1|\[::1\]):1455\b|codex login.{0,50}(?:callback|回调)/,
    'codex-cli-reconnecting-5-5-fix',
    ['A proxy or remote shell may prevent the browser reaching the localhost:1455 login callback.',
      'Append localhost,127.0.0.1,::1 to no_proxy without dropping existing entries. Restart the terminal and retry codex login on the browser machine.',
      'If device login is enabled, try codex login --device-auth and approve only your own request on the official page.',
      'Never share callback URLs or sign-in codes.'],
    ['代理或远程终端可能让浏览器无法访问 localhost:1455 登录回调。',
      '保留原有条目，把 localhost,127.0.0.1,::1 追加到 no_proxy，重开终端，在浏览器所在电脑重试 codex login。',
      '已启用设备登录时可用 codex login --device-auth，仅在官方页面确认本人发起的请求。',
      '不要分享回调链接或登录验证码。']],
  ['reconnecting', /reconnecting|stream disconnected|connection reset|econnreset|websocket|断流|反复重连/,
    'codex-cli-reconnecting-5-5-fix',
    ['The Codex stream was interrupted. The cause is still uncertain.',
      'Open ChatGPT in your browser. If both fail, check OpenAI service status and your network exit. If only the terminal fails, start with its proxy.',
      'Check HTTP_PROXY, HTTPS_PROXY, ALL_PROXY and NO_PROXY locally. Match HTTP and SOCKS protocols to the correct ports, and check for a stale relay base_url. If a custom provider drops WebSocket streams, back up ~/.codex/config.toml. In its existing [model_providers.<id>] section only, set supports_websockets = false with wire_api = "responses" for HTTP/SSE. Restart the terminal and IDE. Restore the backup if this fails.',
      'Run codex login status in the terminal and /status in Codex. Check for expired sign-in, API billing issues or plan limits separately.',
      'Reconnecting 5/5 alone does not prove your quota is exhausted. Upgrading cannot fix proxy or network faults.',
      'Keep proxy addresses and credentials private.'],
    ['Codex 的流式连接中断，原因还需排查。',
      '先打开网页版 ChatGPT。若两端都失败，核对 OpenAI 服务状态和网络出口。若仅终端断流，先查终端代理。',
      '在本机核对 HTTP_PROXY、HTTPS_PROXY、ALL_PROXY 和 NO_PROXY，检查是否混用了 HTTP 代理与 SOCKS 端口。检查中转 base_url 残留。若自定义提供方的 WebSocket 断流，先备份 ~/.codex/config.toml，仅在对应的 [model_providers.<id>] 段内设置 supports_websockets = false 并保留 wire_api = "responses"，回落 HTTP/SSE。重开终端与 IDE，无效则恢复备份。',
      '在终端运行 codex login status，在 Codex 内运行 /status，分别排查登录过期、API 账单异常和套餐限额。',
      '单凭 Reconnecting 5/5 不能判定额度用完，升级套餐无法解决代理或网络故障。',
      '请勿分享代理地址或凭据。']],
  ['network', /cloudflare|access denied|forbidden|\b403\b|unsupported[ _-]?(?:country|region|territory)|not (?:available|supported) in|unusual activity.{0,32}(?:ip|network)|unsupported location|region.{0,12}(?:blocked|unsupported)|ip (?:block|reputation)|降智|拦截|地区|区域|国家不支持|出口\s*ip|网络异常/,
    'chatgpt-network-ip-check-avoid-downgrade',
    ['A network challenge or location restriction is possible. A slow reply alone proves neither.', 'Run check-network and compare the exit region with the supported list.', 'Check service status and ask your network administrator about filtering.', 'Do not infer a model change from an IP address or bypass regional rules.'],
    ['可能遇到网络验证或地区限制，仅凭响应变慢无法确定。', '运行 check-network 并核对出口地区支持清单。', '检查服务状态，向网络管理员了解过滤策略。', '不能凭 IP 推断模型变化，请遵守地区规则。']],
  ['login', /log[ -]?(?:in|into|on)|sign[ -]?in|redirect loop|too many redirects|can(?:not|.t) access|unable to access|登录|登陆|进不去|无法进入|无法登入|登不上|反复跳转|无法访问|打不开/,
    '',
    ['The original sign-in method or a browser setting may be involved.', 'Try the original sign-in provider in a private window.', 'Check browser cookie settings and service status. Contact official support if it persists.', 'Never send passwords or verification codes.'],
    ['可能与原登录方式或浏览器设置有关。', '在隐私窗口使用最初的登录方式重试。', '核对浏览器 Cookie 设置和服务状态，持续失败请联系官方支持。', '不要发送密码或验证码。']],
  ['upgrade', /prorat|pro-rat|upgrad|plus to pro|price difference|pay the difference|plus.{0,24}pro\b|pro\s*(?:5|20|50)[x×]|补差|升级|差价|升到?\s*pro/,
    'chatgpt-plus-upgrade-pro-prorated',
    ['Upgrade eligibility and credits depend on the current subscription and billing channel.', 'Review the current plan, remaining term and available changes.', 'Compare the displayed amount due, effective date and next renewal before deciding.', 'Do not subtract two list prices to estimate a guaranteed credit.'],
    ['补差资格与抵扣取决于当前订阅及计费渠道。', '核对已有套餐、剩余周期和可用升级选项。', '决定前比较实际应付金额、生效日和下次续订日期。', '不要把两个标价之差当成确定的补差金额。']],
  ['unknown', /./, '',
    ['There is not enough information for a specific diagnosis.', 'Identify the product and error code.', 'Check service status or contact official support.', 'Share only a short redacted message.'],
    ['目前信息不足，无法判断具体原因。', '确认产品及错误代码。', '查看服务状态或联系官方支持。', '只提供简短、脱敏的报错。']]
]

export function diagnose_error({ message = '', lang = 'en' } = {}) {
  const input = String(message).slice(0, 4096).toLowerCase()
  const [category, , slug, en, zh] = cases.find(row => row[1].test(input)) ?? cases.at(-1)
  const [rootCause, ...advice] = lang === 'zh' ? zh : en
  const route = category === 'redeem' && /account|history|data|chats|换号|记录|数据/.test(input)
    ? 'chatgpt-keep-history-projects-upgrade' : slug
  const guideUrl = 'https://meettomorrowai.com' + (lang === 'zh' ? '' : '/en') + '/guides' + (route ? '/' + route : '')
  return { category, rootCause, steps: advice.slice(0, -1), avoid: advice.slice(-1), guideUrl, ...nextStep(lang, category, guideUrl) }
}
