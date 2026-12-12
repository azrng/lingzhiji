import { LETTER_COST, LETTER_QI, MUTATION_STORIES, SCROLL_PRICE } from './constants'
import { monthOf } from './economy'
import { qiCap } from './progression'
import type { CommissionOffer, GameState, StoryArt } from './types'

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
  const dew = Math.min(amount - qi, LETTER_QI - s.letterDew)
  const lost = amount - qi - dew
  const gains = [
    qi && `灵气 +${qi}`, dew && `灵露 +${dew}`, lost && `灵气溢出 ${lost} 点`,
    fields.length ? `${fields.map(f => f.id).join('、')} 号空田地力 +1` : '暂无可养护的空田',
  ]
  return {
    sender, title: `${sender} · ${entry ? (s.storyReplies.includes(art) ? '再信' : '初信') : '回访'}`,
    request: entry?.request ?? visit, reply: entry?.reply,
    missingInsight: s.resources.insight < LETTER_COST.insight,
    scrollGap: Math.max(0, SCROLL_PRICE + LETTER_COST.stones - s.resources.stones),
    cost: `${LETTER_COST.stones} 灵石、${LETTER_COST.insight} 心得`, missing, fields, qi, dew,
    benefit: gains.filter(Boolean).join(' · '),
  }
}
