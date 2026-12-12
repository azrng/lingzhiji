import { CHOICE_ENCOUNTER_IDS, ENCOUNTER_BY_ID, ENCOUNTER_CHOICES, HERB_BY_ID, HYBRIDS, seasonOf, topRealmSeedHerb, type EncounterChoiceOption, type EncounterDef } from './constants'
import { monthOf } from './economy'
import { qiCap, realmProgress } from './progression'
import { firstMutationRemaining, harvestYield } from './farming'
import type { BeastPath, EncounterId, Field, GameState, Season } from './types'

type Choices = [EncounterChoiceOption, EncounterChoiceOption]

// 筑基后可补给已发现配方的父本。杂交种仍须相融获得，未发现的配方不泄露。
function giftSeed(s: GameState, label: string): EncounterChoiceOption {
  if (s.realm >= 9) {
    for (const { id, parents } of HYBRIDS) {
      if (!s.codex[id].unlocked || s.codex[id].mutants || s.seeds[id] || s.fields.some(f => f.herb === id)) continue
      const parent = parents.find(p => !s.seeds[p] && !s.fields.some(f => f.herb === p))
      if (parent) {
        const text = `${HERB_BY_ID[parent].name}种子 ×1，可用于培育${HERB_BY_ID[id].name}`
        return { label, text, effect: { kind: 'seed', herb: parent, amount: 1 } }
      }
    }
  }
  const herb = topRealmSeedHerb(s.realm)
  return { label, text: `${herb.name}种子 ×1`, effect: { kind: 'seed', herb: herb.id, amount: 1 } }
}

function fieldName(field: Field) {
  return `${field.id} 号田 · ${HERB_BY_ID[field.herb!].name}，`
}

// 加速会让预告时的植株成熟。按当前可收获的这一茬选择目标，重开卡片不会重掷。
function mutationChoices(s: GameState): Choices {
  const planted = s.fields.filter(f => f.herb && (f.status === 'growing' || f.status === 'mature'))
  const candidates = planted.filter(f => {
    const remaining = firstMutationRemaining(s.codex[f.herb!])
    return !f.mutationGuaranteed && (remaining === null || remaining > harvestYield(f.curYield!, s.gongfa))
  })
  // 先照顾图鉴缺项，同等条件优先难以再获种的杂交草，再按田号。
  const target = candidates.find(f => !s.codex[f.herb!].mutants && HERB_BY_ID[f.herb!].hybrid)
    ?? candidates.find(f => !s.codex[f.herb!].mutants) ?? candidates[0]
  const crop = planted.find(f => f.status === 'mature') ?? planted[0]
  const [a, b] = ENCOUNTER_CHOICES.fieldMutation
  return [
    target
      ? { label: a.label, text: `${fieldName(target)}本次收获必出变异`, effect: { kind: 'mutation', fieldId: target.id } }
      : giftSeed(s, '收拢灵种'),
    crop
      ? { label: b.label, text: `${fieldName(crop)}基础产量 +2`, effect: { kind: 'yield', delta: 2, fieldId: crop.id } }
      : { label: '凝光成石', text: '灵石 +12', effect: { kind: 'resource', resource: 'stones', amount: 12 } },
  ]
}

// 同一只幼兽多次重逢。预告、卡片和日结都取本段故事，不靠日志猜测之前的选择。
const BEAST_STORY: Record<BeastPath, { name: string; hint: string }> = {
  unmet: { name: ENCOUNTER_BY_ID.youngBeast.name, hint: ENCOUNTER_BY_ID.youngBeast.hint! },
  cared: { name: '铜铃引路', hint: '白耳小鹿又来了。你替它包扎的青布还系在腿上。它走几步就回头，等你在岔路口挑一条路。' },
  paid: { name: '铜铃引路', hint: '窗外响起熟悉的铜铃声。上回留下灵石的小鹿又叼来一张树皮地图，图上画着竹林和溪流。' },
  bamboo: { name: '竹林送别', hint: '竹林尽头，一群白鹿正等着它。小鹿把铜铃挂在竹枝上，铃下落了一层金色花粉。' },
  brook: { name: '溪畔送别', hint: '溪对岸传来鹿鸣。小鹿蹚过浅滩，又折回来把铜铃放在你手心。泉水随铃声涌上石阶。' },
  home: { name: '白鹿归来', hint: '田边铜铃无风自响。那对白耳朵高出了篱笆，鹿角上挂着一只熟悉的青布袋。' },
}

// 送别后的来访按当前季节和田况派生，和其它待决机缘一样，重开不掷骰。
const DEER_VISITS: Record<Season, { name: string; hint: string }> = {
  sprout: { name: '白鹿归来', hint: '白鹿把青布袋放在田埂上。一半是新种，一半是松软的腐叶土。它用鼻尖把布袋推到你脚边。' },
  grow: { name: '白鹿踏溪', hint: '白鹿涉水而来，低头拨开堵住水渠的碎石。清泉漫过蹄印，铜铃在水里叮当作响。' },
  store: { name: '白鹿衔穗', hint: '白鹿衔来一穗金黄的野草。你伸手去接，它却轻轻一甩头。花粉在夕阳里画出一圈圈波纹。' },
}

export function encounterOf(s: GameState, id: EncounterId): EncounterDef {
  const def = ENCOUNTER_BY_ID[id]
  if (id !== 'youngBeast') return def
  const path = s.encounter.beastPath
  const story = path === 'home' && s.realm >= 9 ? DEER_VISITS[seasonOf(monthOf(s.day))] : BEAST_STORY[path]
  return { ...def, ...story }
}

export function nextBeastPath(path: BeastPath, option: 0 | 1): BeastPath {
  if (path === 'unmet') return option === 0 ? 'cared' : 'paid'
  if (path === 'cared' || path === 'paid') return option === 0 ? 'bamboo' : 'brook'
  return 'home'
}

function deerVisitChoices(s: GameState): Choices {
  const season = seasonOf(monthOf(s.day))
  if (season === 'sprout') {
    const field = s.fields.filter(f => f.status === 'empty' && f.fertility < 2)
      .sort((a, b) => a.fertility - b.fertility || a.id - b.id)[0]
    return [
      giftSeed(s, '收下山中灵种'),
      field
        ? { label: '铺上腐叶土', text: `${field.id} 号空田地力 +1，${field.fertility ? '升为肥沃' : '恢复常沃'}`, effect: { kind: 'fertility', fieldId: field.id } }
        : { label: '将腐叶土送往坊市', text: '灵石 +18', effect: { kind: 'resource', resource: 'stones', amount: 18 } },
    ]
  }
  if (season === 'grow') {
    const qi = Math.min(2, qiCap(s.realm) - s.resources.qi)
    return [
      s.fields.some(f => f.status === 'growing')
        ? { label: '引清泉入田', text: '所有生长中灵植进度 +2 天', effect: { kind: 'growth', delta: 2 } }
        : giftSeed(s, '捞起溪底灵种'),
      qi > 0
        ? { label: '临溪吐纳', text: `灵气 +${qi}`, effect: { kind: 'resource', resource: 'qi', amount: qi } }
        : { label: '为同门疏通水渠', text: '贡献 +9', effect: { kind: 'resource', resource: 'contribution', amount: 9 } },
    ]
  }
  const pollen = mutationChoices(s)[0]
  return [
    pollen.effect.kind === 'mutation' ? { ...pollen, label: '为灵植授粉' } : pollen,
    realmProgress(s).next
      ? { label: '静观花粉流转', text: '修为 +18', effect: { kind: 'cultivation', amount: 18 } }
      : { label: '为灵植堂留穗', text: '贡献 +12', effect: { kind: 'resource', resource: 'contribution', amount: 12 } },
  ]
}

function beastChoices(s: GameState): Choices {
  const [care, reward] = ENCOUNTER_CHOICES.youngBeast
  switch (s.encounter.beastPath) {
    case 'unmet':
      return [s.realm >= 9 ? giftSeed(s, '包扎后随幼兽寻种') : care, { ...reward, label: '解开荆棘，收下谢礼' }]
    case 'cared':
    case 'paid':
      return [
        giftSeed(s, '进竹林寻种'),
        { label: '沿溪修复山道', text: '贡献 +9', effect: { kind: 'resource', resource: 'contribution', amount: 9 } },
      ]
    case 'bamboo': {
      const pollen = mutationChoices(s)[0]
      return [
        pollen.effect.kind === 'mutation' ? { ...pollen, label: '带花粉回田' } : pollen,
        { label: '交给灵植堂', text: '贡献 +12', effect: { kind: 'resource', resource: 'contribution', amount: 12 } },
      ]
    }
    case 'brook':
      return [
        s.fields.some(f => f.status === 'growing') ? ENCOUNTER_CHOICES.ancientSpring[0] : giftSeed(s, '捞起溪底灵种'),
        { label: '淘取溪中灵砂', text: '灵石 +24', effect: { kind: 'resource', resource: 'stones', amount: 24 } },
      ]
    case 'home':
      if (s.realm >= 9) return deerVisitChoices(s)
      return [giftSeed(s, '取一枚山中灵种'), { ...reward, label: '取一捧灵砂' }]
  }
}

// 界面预览与最终入账共用，搁下后田况改变则重新按现况展示。
export function encounterOptions(s: GameState, id: EncounterId): Choices | undefined {
  const key = CHOICE_ENCOUNTER_IDS.find(k => k === id)
  if (!key) return undefined
  const [a, b] = ENCOUNTER_CHOICES[key]
  switch (key) {
    case 'fieldMutation':
      return mutationChoices(s)
    case 'ancientSpring':
      return [
        s.fields.some(f => f.status === 'growing') ? a : giftSeed(s, '捞起泉底灵种'),
        s.realm >= 9 ? { label: '淘洗灵砂', text: '灵石 +36', effect: { kind: 'resource', resource: 'stones', amount: 36 } } : b,
      ]
    case 'masterCave':
      return [s.realm >= 9 ? giftSeed(s, '寻访旧药圃') : a, b]
    case 'youngBeast':
      return beastChoices(s)
    case 'hermitSeeds':
      return [{ ...a, text: `${topRealmSeedHerb(s.realm).name}种子 ×2` }, b]
    default:
      return [a, b]
  }
}
