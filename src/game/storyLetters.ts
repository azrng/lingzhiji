import { FAIR_COST, FAIR_DEW, HERBS, LETTER_COST, LETTER_QI, MUTATION_STORIES, SCROLL_PRICE } from './constants'
import { availableStock, monthOf, saleSurplus, sellPrice } from './economy'
import { qiCap } from './progression'
import type { CommissionOffer, GameState, HerbId, StoryArt } from './types'

type Exchange = { request: string; reply: string }

// 丹砂、铜铃和爪印等线索承接图鉴原文，未交付的回信不出现在界面或手记里。
const LETTERS: Record<StoryArt, { sender: string; visit: string; exchanges: [Exchange, Exchange] }> = {
  night: {
    sender: '山脚学塾', visit: '学塾刚收了几个小弟子。能替他们备些灯火吗？今晚教他们写「家」。',
    exchanges: [
      { request: '夜课开了。能否匀一盏花灯，再借一点写字的墨？', reply: '昨夜教孩子们写「春」。写到一半，窗纸上多了个歪歪扭扭的「日」。我们没擦，拿它当了太阳。' },
      { request: '两个孩子要走夜路回家，托你备两盏引路灯。', reply: '两个孩子都到家了。那两点灯火却又爬回山腰，原来是他们的爹娘来接我下课。' },
    ],
  },
  moon: {
    sender: '镜池渡娘', visit: '河上起雾了。岸边月灯该添一盏，船上那朵也该换了。',
    exchanges: [
      { request: '今晚无月，末班船还没靠岸。想借一朵霜花、一片莲叶。', reply: '我把莲叶搁在船头，霜花搁在叶上。船到哪儿，水里的月亮就跟到哪儿。' },
      { request: '两岸各要一盏月灯。这回请捎些会攀篱笆的藤。', reply: '藤在水面牵了手。昨夜行船，我第一次听见孩子指着桥底喊，娘，月亮结了两个！' },
    ],
  },
  crane: {
    sender: '云中邮差', visit: '七岁的我又来信问，学飞先得学什么。这回我想请你一起回信。',
    exchanges: [
      { request: '倒悬珠里的那个人还在等信。借我一点红露和紫云。', reply: '信送到了。收信人一抬手，我也抬了手。怪了，他的袖口也和我一样破了个洞。' },
      { request: '想在信封里藏两下心跳，看看那边的人能否听见。', reply: '那边回了三下。今早枕边躺着封旧信，写信的我才七岁，问我长大后有没有学会飞。' },
    ],
  },
  seasons: {
    sender: '竹窗笛师', visit: '孩子们学会了我的前三声，想借几株灵草，试试他们写的第四声。',
    exchanges: [
      { request: '窗前的雨困在了夏天。借一叶四时息，修一支旧竹笛。', reply: '笛子通了。第一声落下两片黄叶，第二声落下一点雪。第三声我留着，等你来听。' },
      { request: '莲池封冻，请捎两株能在冰下听见春天的莲。', reply: '今天没忍住，吹了第三声。冰面裂开一线，两朵莲花探出头来，像两只竖起的耳朵。' },
    ],
  },
  river: {
    sender: '星河摆渡人', visit: '小龙说今夜还来帮我点星。劳烦你备些吃的，别让它饿着。',
    exchanges: [
      { request: '一条小龙趴在船头打喷嚏。我得用果子和葫芦给它做个暖窝。', reply: '小龙睡着了。每打一个呼噜，葫芦口就冒出一颗星。昨夜我数到一百零七。' },
      { request: '小龙想回山。求两根结实的藤，给它编条下船的软梯。', reply: '它没走梯子，一头扎进了你的袖口。我收起两根藤，发现每片叶背都留着两个小小的爪印。' },
    ],
  },
}

export const REPLY_TOTAL = MUTATION_STORIES.length * 2

// 每轮各篇恰好一封，按送达顺序倒排，不把尚未解锁的正文传给图鉴。
export function receivedLetters(s: GameState) {
  return s.storyReplies.map((art, index) => {
    const { sender, exchanges } = LETTERS[art]
    const story = MUTATION_STORIES.find(item => item.art === art)!
    const round = Math.floor(index / MUTATION_STORIES.length)
    return { art, sender, title: story.title, number: round + 1, reply: exchanges[round].reply }
  }).reverse()
}

// 不参与普通委托抽签。按月轮换，同一轮尚未收到回信的篇目优先，避免被重复篇目挡住。
export function letterOffer(s: GameState, month = monthOf(s.day)): CommissionOffer | null {
  const size = MUTATION_STORIES.length
  if (month < 2 || s.storyArts.length !== size) return null
  const round = Math.floor(s.storyReplies.length / size)
  const received = s.storyReplies.slice(round * size)
  const start = (month - 2) % size
  const story = [...MUTATION_STORIES.slice(start), ...MUTATION_STORIES.slice(0, start)]
    .find(item => !received.includes(item.art))
  if (!story) return null
  const { art, herbs } = story
  const second = round === 1 || (round === 2 && Math.floor((month - 2) / size) % 2 === 1)
  const count = second ? 2 : 1
  return {
    id: `letter-${month}-${art}-${round}`,
    herb: herbs[0], count, extra: { herb: second ? herbs[1] : herbs[3], count },
    reward: { kind: 'qi', amount: LETTER_QI, art, month },
  }
}

function scrollAndDeliveryGap(s: GameState) {
  return Math.max(0, SCROLL_PRICE + LETTER_COST.stones - s.resources.stones)
}

export function letterDetails(s: GameState, offer: CommissionOffer) {
  if (offer.reward.kind !== 'qi') return null
  const { art, amount } = offer.reward
  const { sender, visit, exchanges } = LETTERS[art]
  const entry = exchanges[s.storyReplies.filter(a => a === art).length]
  const missing = [
    s.resources.stones < LETTER_COST.stones && `${LETTER_COST.stones - s.resources.stones} 灵石`,
    s.resources.insight < LETTER_COST.insight && `${LETTER_COST.insight - s.resources.insight} 心得`,
  ].filter(Boolean).join('、')
  const fields = s.fields.filter(f => f.status === 'empty' && f.fertility < 2)
  const qi = Math.max(0, Math.min(amount, qiCap(s.realm) - s.resources.qi))
  const dew = Math.min(amount - qi, dewCapacity(s) - s.letterDew)
  const lost = amount - qi - dew
  const gains = [
    qi && `灵气 +${qi}`, dew && `灵露 +${dew}`, lost && `灵气溢出 ${lost} 点`,
    fields.length ? `${fields.map(f => f.id).join('、')} 号空田地力 +1` : '暂无可养护的空田',
  ]
  return {
    art, sender, title: `${sender} · ${entry ? (s.storyReplies.includes(art) ? '再信' : '初信') : '回访'}`,
    request: entry?.request ?? visit, reply: entry?.reply,
    missingInsight: s.resources.insight < LETTER_COST.insight,
    scrollGap: scrollAndDeliveryGap(s),
    cost: `${LETTER_COST.stones} 灵石、${LETTER_COST.insight} 心得`, missing, fields, qi, dew, lost,
    balance: missing ? '' : `送达后余 ${s.resources.stones - LETTER_COST.stones} 灵石、${s.resources.insight - LETTER_COST.insight} 心得`,
    benefit: gains.filter(Boolean).join(' · '),
  }
}

// 每场沿用两种杂交草和两条信里的线索。主题标识入档，排序变化不影响旧收藏。
export const FAIRS = {
  lantern: {
    title: '一河灯火', herbs: ['xiaoguang', 'shuangyue'],
    request: '学塾的孩子想看水里的月亮，渡娘请他们各带一盏小灯。',
    text: '渡娘把船拴在岸边，教孩子们把小灯放到水上。最后一个孩子舍不得松手。「它认不认得回家的路？」她把缆绳递过去。「你牵着，咱们一起送它。」',
    reunion: '靠岸时，渡娘又去找那截缆绳。上回不肯松手的孩子正蹲在船头，一寸寸把绳子放给身旁的小姑娘。「别怕，岸在咱们手里呢。」',
  },
  post: {
    title: '寄给明年', herbs: ['xiaoguang', 'xuelu'],
    request: '云中邮差想借学塾一间教室，收几封寄往明年的信。',
    text: '邮差逐封盖戳，最后一封没写收信人。拆开，里面是全班歪歪扭扭的名字，旁边留着一个空位。他坐上最后一张小凳，端端正正写下了自己的小名。',
    reunion: '邮差照着信封上的小名找到学塾，念了三遍也没人答应。孩子们笑得趴倒在桌上。他摸摸后脑勺，赶紧举手应了一声「到」。',
  },
  bell: {
    title: '下课以后', herbs: ['xiaoguang', 'tianxi'],
    request: '学塾的铃铛坏了，笛师答应来吹一天的下课铃。',
    text: '头一声吹出春雨，第二声吹落枣子。第三回，笛师只鼓起腮帮。窗里窗外静了好一会儿，忽然，一只等急了的画眉替他吹响了下课铃。',
    reunion: '这回铃铛修好了，画眉却没来。放学后，笛师领着孩子们循声进了枣林。窝里探出三张小黄嘴，正一声接一声地练习下课。',
  },
  ink: {
    title: '星字帖', herbs: ['xiaoguang', 'chilong'],
    request: '摆渡人送来一匣碎星，想请学塾替小龙做本字帖。',
    text: '小龙用尾尖蘸着星光，写了个大大的「山」。先生把字帖举到窗前，银河里的船纷纷掉了头。摆渡人在岸那边笑着喊：「这座新山，可有名字？」',
    reunion: '小龙在「山」旁添了个「门」。摆渡人试着敲了两下，纸上真开了一条缝。门里一张小桌，两盏热茶，连搁船桨的地方都留好了。',
  },
  envelope: {
    title: '潮汐邮筒', herbs: ['shuangyue', 'xuelu'],
    request: '渡娘捞起一封没有地址的信，想和邮差去问问潮水。',
    text: '信上只写着「给昨夜替我掌灯的人」。邮差跟着渡娘挨家敲门，人人都说自己点过灯。他们索性把信贴在渡口。第二天，信纸四周画满了小小的灯花。',
    reunion: '潮水又送来一只信封，里头装着一小把灯芯。渡娘捻了一根，邮差替她挡着风。火苗一亮，对岸那些画在纸上的灯花也逐盏亮了。',
  },
  echo: {
    title: '水上和声', herbs: ['shuangyue', 'tianxi'],
    request: '笛师缺一位伴奏，渡娘说镜池深处住着一位老朋友。',
    text: '笛师吹一声，水底就跟一声。他悄悄换了个调，水底却仍吹着原来的曲子。渡娘笑了：「听出来了？那是去年你来时，落在池底的半支歌。」',
    reunion: '笛师把剩下半支曲子吹完，池面静悄悄的。归途上，渡娘才发觉每划一桨，船尾就漏出一个音。她绕着芦苇荡，多划了两圈。',
  },
  ferry: {
    title: '换船一夜', herbs: ['shuangyue', 'chilong'],
    request: '今晚，镜池渡娘和星河摆渡人打算互换一趟船。',
    text: '天亮时，两条船在月影里碰了头。渡娘带回一篮认错路的星星，摆渡人捧着一尾银鱼。两人交换乘客，才发现鱼鳞和星星上，印着同一枚小小的渡口章。',
    reunion: '银鱼又来坐船，嘴里衔着那枚旧船票。摆渡人俯身打了个孔，星光就从孔里落进水中。鱼群排着队，从这扇小小的天窗游了过去。',
  },
  wing: {
    title: '风的回执', herbs: ['xuelu', 'tianxi'],
    request: '邮差要给风送信，笛师说能替他讨一张回执。',
    text: '邮差把信念给竹林，笛师把笛子横在窗台上。整整一夜没有动静。清早，一枚竹叶从笛孔探出头来，叶尖上别着他昨日吹跑的那顶帽子。',
    reunion: '邮差把帽带系了个死结。笛师才吹了两个音，帽檐便轻轻一抬。原来风这回来得很客气，先替他向整片竹林脱帽行了个礼。',
  },
  trail: {
    title: '龙爪邮戳', herbs: ['xuelu', 'chilong'],
    request: '摆渡人替小龙谋了份差事，邮差正缺个盖戳的帮手。',
    text: '小龙每盖一封，便把爪子往邮差袖上擦一擦。傍晚摆渡人来接它，顺着半空一行发亮的脚印找去，找到了两位在云上睡着的邮差。',
    reunion: '邮差给小龙缝了块擦爪布。收工时，布上只印着一只小爪，底下多了一行字。「今日无信，给师父盖个平安。」他把布垫进了帽子里。',
  },
  dawn: {
    title: '银河早班船', herbs: ['tianxi', 'chilong'],
    request: '摆渡人总叫不醒小龙，请笛师为第一班船写一支晨曲。',
    text: '笛声从船头走到船尾，小龙只翻了个身。笛师俯下去，学着它的呼噜吹了两声。小龙睁圆了眼，往旁边挪了一挪，给这位新朋友腾出半只枕头。',
    reunion: '天还没亮，笛师被一阵细细的呼噜声叫醒。小龙抱着笛子坐在床沿，船早已备好。枕头上留着一张船票，写着「准许一路睡到终点」。',
  },
} as const satisfies Record<string, { title: string; herbs: [HerbId, HerbId]; request: string; text: string; reunion: string }>

// 中途可能重办过，尾声以收齐小记为准。
export const FAIR_ENDING_TITLE = '尾声 · 给种花人的请帖'
export const FAIR_ENDING = '第十则小记写完了，你留在田里收拾花盆。山脚忽然亮起一行小灯。渡娘摇船，笛师领路，邮差递过一张请帖，落款是一枚龙爪印。孩子们把你拉到桌边，碗底压着一张字帖。那个歪歪扭扭的「春」字，终于写完了。'

export type FairId = keyof typeof FAIRS
export const FAIR_IDS = Object.keys(FAIRS) as FairId[]
const FAIR_COUNT = 2

export function dewCapacity(s: GameState) {
  return s.storyFairs.length ? FAIR_DEW : LETTER_QI
}

export function fairMissing(s: GameState, id: FairId) {
  return FAIRS[id].herbs.reduce((n, herb) => n + Math.max(0, FAIR_COUNT - s.inventory[herb]), 0)
}

// 首选尚未收录且库存缺口最小的主题。实际接取必须按编号查回原组合。
export function fairOffers(s: GameState, month = monthOf(s.day)): CommissionOffer[] {
  if (s.storyReplies.length !== REPLY_TOTAL || month < REPLY_TOTAL + 2) return []
  return [...FAIR_IDS].sort((a, b) =>
    Number(s.storyFairs.includes(a)) - Number(s.storyFairs.includes(b)) || fairMissing(s, a) - fairMissing(s, b)
  ).map(fair => {
    const [herb, other] = FAIRS[fair].herbs
    return {
      id: `fair-${month}-${fair}`, herb, count: FAIR_COUNT, extra: { herb: other, count: FAIR_COUNT },
      reward: { kind: 'dew', fair, month, amount: FAIR_DEW },
    }
  })
}

// 每种余量都按同一份定额算，不能相加。只举一笔能在坊市照做的交易。
function fundingSale(s: GameState, offer: CommissionOffer, need: number) {
  const free = availableStock(s, offer)
  const sales = HERBS.filter(h => free[h.id] > 0).map(({ id, name }) => {
    const price = sellPrice(s, id)
    const count = Math.min(saleSurplus(free, id), Math.ceil(need / price))
    return { id, name, count, value: count * price }
  }).filter(sale => sale.count > 0)
  // 能补齐时取超出最少的一笔，否则选能补最多的一笔。
  return sales.sort((a, b) => Math.min(need, b.value) - Math.min(need, a.value) || a.value - b.value).at(0) ?? null
}

function fundingHint(best: ReturnType<typeof fundingSale>, need: number, material = '花材') {
  if (!best) return `留出${material}和定额后暂无余粮，可跨月筹备。`
  const gap = need - best.value
  return `留足已备${material}和定额，按现价卖${best.name} ${best.count} 株可得 ${best.value} 灵石${gap > 0 ? `，还差 ${gap} 灵石` : ''}。`
}

function fairTerms(s: GameState, fair: FairId) {
  const repeat = s.storyFairs.includes(fair)
  const first = s.storyFairs.length === 0
  const price = first ? FAIR_COST.first : repeat ? FAIR_COST.repeat : FAIR_COST.newTheme
  return { repeat, first, price }
}

// 种子、残卷、符箓和开炉共用同一笔送达费。心得还可通过功课或炼丹获得，不强行扣留残卷钱。
export function spendingPreview(s: GameState, cost: number) {
  const reward = s.commissions.active?.reward
  const price = reward?.kind === 'dew' ? fairTerms(s, reward.fair).price : reward?.kind === 'qi' ? LETTER_COST.stones : 0
  const feeName = reward?.kind === 'dew' ? `「${FAIRS[reward.fair].title}」` : '回信'
  const stones = s.resources.stones - cost
  const feeGap = price ? Math.max(0, price - stones) : 0
  return { stones, feeName, feeGap, feeRisk: feeGap > 0 && s.resources.stones >= price }
}

// 先筹送达费。费用够了但还缺心得时，单独标明可选的补卷方案，避免把两笔缺口相加。
export function letterFunding(s: GameState) {
  const active = s.commissions.active
  if (active?.reward.kind !== 'qi') return null
  const { feeGap } = spendingPreview(s, 0)
  const insightGap = Math.max(0, LETTER_COST.insight - s.resources.insight)
  const scrollGap = insightGap ? scrollAndDeliveryGap(s) : 0
  const goal = feeGap ? '送信筹款' : '补卷筹款'
  const need = feeGap || scrollGap
  const sale = need ? fundingSale(s, active, need) : null
  const hint = need ? `${goal} · ${fundingHint(sale, need, '灵植')}` : ''
  return { feeGap, insightGap, scrollGap, goal, sale, hint }
}

export function fairDetails(s: GameState, offer: CommissionOffer) {
  if (offer.reward.kind !== 'dew') return null
  const { fair } = offer.reward
  const { title, request, text, reunion } = FAIRS[fair]
  const { repeat, first, price } = fairTerms(s, fair)
  const finale = !repeat && s.storyFairs.length + 1 === FAIR_IDS.length
  const balance = s.resources.stones - price
  const sale = balance < 0 ? fundingSale(s, offer, -balance) : null
  const dew = FAIR_DEW - s.letterDew
  const benefit = [
    repeat ? '重逢故事' : '收录小记', finale && '解锁尾声', first && `灵露上限升至 ${FAIR_DEW} 滴`,
    dew ? `灵露 +${dew}` : '灵露已满',
  ].filter(Boolean).join(' · ')
  return {
    fair, title, request, repeat, first, finale, price, benefit, balance, dew,
    story: repeat ? reunion : text,
    sale, funding: balance < 0 ? fundingHint(sale, -balance) : '',
    missing: balance < 0 ? `${-balance} 灵石` : '',
  }
}
