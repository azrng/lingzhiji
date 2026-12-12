import { CHOICE_ENCOUNTER_IDS, ENCOUNTER_CHOICES, HERB_BY_ID, HYBRIDS, topRealmSeedHerb, type EncounterChoiceOption } from './constants'
import { firstMutationRemaining, harvestYield } from './farming'
import type { EncounterId, Field, GameState } from './types'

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
      return [s.realm >= 9 ? giftSeed(s, '跟随幼兽寻种') : a, b]
    case 'hermitSeeds':
      return [{ ...a, text: `${topRealmSeedHerb(s.realm).name}种子 ×2` }, b]
    default:
      return [a, b]
  }
}
