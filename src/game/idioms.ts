import { createRng, shuffled } from './rng'

// 缺字位置从零起。干扰字尽量选同音或形近字，避开成语的其他正确写法。
const entries: [phrase: string, gap: number, distractors: string, meaning: string, example: string][] = [
  ['春华秋实', 1, '画化晖', '春天开花，秋天结果，也比喻努力有了收获。', '一年辛苦，春华秋实，师妹终于收满了第一筐灵果。'],
  ['一叶知秋', 2, '之至识', '从细小的变化看出事物的发展趋势。', '一叶知秋，师父看见梧桐叶黄了，便催我们给药圃搭暖棚。'],
  ['雨后春笋', 3, '荀笙筝', '形容新事物迅速而大量地出现。', '山路修通后，卖花的小摊如雨后春笋般冒了出来。'],
  ['瓜熟蒂落', 2, '帝缔谛', '时机成熟，事情自然成功。', '两株灵草已养足了火候，等到花开，结籽便是瓜熟蒂落的事。'],
  ['守株待兔', 1, '珠朱竹', '比喻不主动努力，只想等着碰运气。', '昨天白鹿在坡上落下一枚种子，今天可不能再守株待兔了。'],
  ['水滴石穿', 3, '川传泉', '比喻坚持不懈就能取得成果。', '水滴石穿，他坚持每天练一页字，十年后写得一手好楷书。'],
  ['柳暗花明', 1, '岸按荫', '形容柳色浓、花色明，也比喻困境中出现转机。', '正愁药田没水，忽然柳暗花明，师兄在山后找到了一眼泉。'],
  ['风调雨顺', 1, '条和平', '风雨适时，有利于庄稼生长。', '今年风调雨顺，山下的稻子沉甸甸地垂着头。'],
  ['鸟语花香', 0, '雀莺燕', '形容春日明媚美好的景象。', '清晨推开院门，满园鸟语花香，连白鹿也醒了。'],
  ['朝气蓬勃', 2, '篷棚澎', '形容充满生气和活力。', '新来的弟子朝气蓬勃，天不亮就扛着锄头上山了。'],
  ['生机勃勃', 1, '肌枝迹', '形容充满生命力。', '一场灵雨过后，连石缝里的小草都生机勃勃。'],
  ['欣欣向荣', 3, '容融蓉', '形容草木茂盛，也比喻事业蓬勃发展。', '春日的山谷处处欣欣向荣，新栽的茶树也抽芽了。'],
  ['披星戴月', 2, '带代待', '形容早出晚归，日夜奔忙。', '为了赶在霜降前收完药草，大家一连几天披星戴月。'],
  ['精耕细作', 1, '更根垦', '指认真细致地耕种土地。', '这几亩薄田经过三年精耕细作，收成翻了一番。'],
  ['未雨绸缪', 2, '稠筹酬', '比喻事先做好准备。', '雨季还没到，师兄就未雨绸缪，先把粮仓的屋顶补好了。'],
  ['循序渐进', 0, '寻巡旬', '按照一定的次序逐步前进。', '学炼丹要循序渐进，先从辨药和控火学起。'],
  ['持之以恒', 3, '衡横桓', '长久地坚持下去。', '小师妹持之以恒地记花期，如今已写满三本手札。'],
  ['细水长流', 2, '常畅昌', '比喻节约使用财物，使它能长久维持。', '井里的水得省着用，细水长流才能熬过旱季。'],
  ['因地制宜', 3, '仪益移', '根据当地的具体情况制定适宜的办法。', '山南种茶，山北育苔，师父总说种地要因地制宜。'],
  ['脚踏实地', 1, '塌榻搭', '形容做事踏实认真。', '他脚踏实地，从挑水做起，如今已能独自照管整座药园。'],
  ['一丝不苟', 3, '句拘苔', '形容做事认真，连细小的地方也不马虎。', '师姐分拣种子一丝不苟，连一粒瘪籽也没漏掉。'],
  ['焕然一新', 0, '换唤幻', '形容面貌改变，呈现出崭新的样子。', '换了竹篱，刷了白墙，旧药庐焕然一新。'],
  ['满载而归', 1, '栽裁在', '装得满满地回来，形容收获很大。', '采药队带着满篓灵芝，赶在日落前满载而归。'],
  ['如愿以偿', 3, '尝常赏', '愿望得到实现。', '盼了三季，她终于如愿以偿，培育出了第一株异草。'],
  ['心旷神怡', 1, '矿扩况', '心境开阔，精神愉快。', '站在山巅看云海，松风拂面，令人心旷神怡。'],
  ['豁然开朗', 0, '霍阔恍', '形容由狭窄昏暗变得开阔明亮，也指忽然领悟。', '穿过狭窄的山洞，眼前豁然开朗，竟是一片桃林。'],
  ['层峦叠嶂', 3, '障章帐', '形容山峰重叠，连绵起伏。', '远处层峦叠嶂，只有最高的峰顶还带着积雪。'],
  ['绿树成荫', 2, '盛乘承', '形容树木枝叶茂密，遮成一片阴凉。', '院里绿树成荫，正好在树下摆一张茶桌。'],
  ['历历在目', 2, '再载栽', '过去的情景清清楚楚地浮现在眼前。', '初入宗门时跟师父开垦灵田的情景，至今历历在目。'],
  ['别出心裁', 3, '栽材才', '独创一格，与众不同。', '花会上，师弟别出心裁，用落花拼出一头小鹿。'],
]

export interface IdiomQuestion {
  phrase: string
  gap: number
  choices: string[]
  meaning: string
  example: string
}

export interface IdiomDeck {
  draw: () => IdiomQuestion[]
  retry: (missed: IdiomQuestion[]) => IdiomQuestion[]
}

// 独立洗牌，不读取灵田随机数。连续六局用完整本，新一轮避开刚做过的五题。
export function createIdiomDeck(seed: number): IdiomDeck {
  const rng = createRng(seed)
  const size = 5
  let pool = shuffled(rng, entries)
  let previous: typeof entries = []
  return {
    draw() {
      if (!pool.length) {
        const rest = shuffled(rng, entries.filter(entry => !previous.includes(entry)))
        pool = [...rest.slice(0, size), ...shuffled(rng, [...rest.slice(size), ...previous])]
      }
      previous = pool.splice(0, size)
      return previous.map(([phrase, gap, distractors, meaning, example]) => ({
        phrase, gap, meaning, example,
        choices: shuffled(rng, [phrase[gap], ...distractors]),
      }))
    },
    retry(missed) {
      return shuffled(rng, missed).map(q => {
        const choices = shuffled(rng, q.choices)
        const index = q.choices.indexOf(q.phrase[q.gap])
        // 重练时保证正确字换位置，不能凭刚才高亮的位置作答。
        if (choices[index] === q.choices[index]) {
          const other = (index + 1 + Math.floor(rng.next() * (choices.length - 1))) % choices.length
          ;[choices[index], choices[other]] = [choices[other], choices[index]]
        }
        return { ...q, choices }
      })
    },
  }
}
