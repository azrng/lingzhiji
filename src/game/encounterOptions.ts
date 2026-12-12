import { CHOICE_ENCOUNTER_IDS, ENCOUNTER_BY_ID, ENCOUNTER_CHOICES, HERB_BY_ID, HYBRIDS, topRealmSeedHerb, type EncounterChoiceOption, type EncounterDef } from './constants'
import { firstMutationRemaining, harvestYield } from './farming'
import type { BeastPath, EncounterId, Field, GameState } from './types'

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

export function encounterOf(s: GameState, id: EncounterId): EncounterDef {
  const def = ENCOUNTER_BY_ID[id]
  return id === 'youngBeast' ? { ...def, ...BEAST_STORY[s.encounter.beastPath] } : def
}

export function nextBeastPath(path: BeastPath, option: 0 | 1): BeastPath {
  if (path === 'unmet') return option === 0 ? 'cared' : 'paid'
  if (path === 'cared' || path === 'paid') return option === 0 ? 'bamboo' : 'brook'
  return 'home'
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
