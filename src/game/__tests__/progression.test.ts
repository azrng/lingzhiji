// 境界修行与存档单测：突破连跳、累计不清零、上限派生、存档往返与坏导码（PRD §5.2/§16.3）
import { describe, expect, it } from 'vitest'
import { FIELD_CAP, QI_CAP, REALM_EXP } from '../constants'
import { createInitialState, dispatch } from '../engine'
import { gainCultivation, qiCap } from '../progression'
import { gainQi } from '../farming'
import { applyMigrations, exportCode, importCode, load, persist, SAVE_KEY } from '../save'

function memoryStorage() {
  const m = new Map<string, string>()
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => void m.clear(),
  } as Storage
}

// 与 save.exportCode 相同的 UTF-8 → Base64 编码（初始状态含中文灵潮日志，btoa 直接编码会抛错）
function encode(data: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(data))
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin)
}

describe('修为与突破（progression.md）', () => {
  it('累计只增不减；跨阈值自动突破并连跳合并', () => {
    const s = createInitialState(1)
    gainCultivation(s, 50) // 一次跨过 20/45 两个阈值 → 练气三层
    expect(s.realm).toBe(2)
    expect(s.cultivation).toBe(50)
    expect(s.log[0].kind).toBe('breakthrough')
  })

  it('达 520 雷云压顶（v12 筑基门）：停练气九层待渡劫，不再直入筑基', () => {
    const s = createInitialState(1)
    gainCultivation(s, 520)
    expect(s.realm).toBe(8) // 筑基门拦截：realm=9 只能经渡劫会话结算
    expect(s.cultivation).toBe(520)
    expect(s.tribulation.status).toBe('pending')
    expect(s.log[0].title).toBe('雷云压顶')
    expect(s.milestoneShown).toBe(false) // 展示由 UI 派生：realm>=9 && !milestoneShown
  })

  it('派生上限随境界：灵气上限、田上限', () => {
    expect(qiCap(0)).toBe(5)
    expect(qiCap(9)).toBe(9)
    expect(FIELD_CAP[2]).toBe(5)
    expect(FIELD_CAP[8]).toBe(7)
    expect(QI_CAP.length).toBe(REALM_EXP.length)
  })

  it('灵气入账溢出丢弃并返回溢出量', () => {
    const s = createInitialState(1)
    s.resources.qi = 4
    expect(gainQi(s, 3)).toBe(2) // 上限 5，溢出 2
    expect(s.resources.qi).toBe(5)
  })
})

describe('存档（save.md）', () => {
  it('persist 后 load 恢复一致', () => {
    const storage = memoryStorage()
    const s = createInitialState(42)
    s.resources.stones = 77
    const saved = persist(s, storage)
    expect(saved.ok).toBe(true)
    const r = load(storage)
    expect(r.ok).toBe(true)
    if (r.ok && saved.ok) {
      expect(r.state).toEqual(s)
      expect(r.savedAt).toBe(saved.savedAt)
      expect(r.raw).toBe(saved.raw)
    }
  })

  it('导码往返一致', () => {
    const s = createInitialState(7)
    s.day = 15
    s.realm = 3
    const r = importCode(exportCode(s))
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.state).toEqual(s)
  })

  it('四类坏导码全部拒绝：BAD_BASE64 / BAD_JSON / BAD_VERSION / BAD_SHAPE', () => {
    expect(importCode('!!!not-base64!!!').reason).toBe('BAD_BASE64')
    expect(importCode(btoa('not json')).reason).toBe('BAD_JSON')
    const badVersion = JSON.stringify({ version: 99, savedAt: 1, game: createInitialState(1) })
    expect(importCode(encode(JSON.parse(badVersion))).reason).toBe('BAD_VERSION')
    const badShape = JSON.stringify({ version: 1, savedAt: 1, game: { day: -5 } })
    expect(importCode(btoa(badShape)).reason).toBe('BAD_SHAPE')
  })

  it('损坏存档 load 拒绝且不覆盖原字符串', () => {
    const storage = memoryStorage()
    const broken = '{"version":1,"game":{"day":1'
    storage.setItem(SAVE_KEY, broken)
    const r = load(storage)
    expect(r.ok).toBe(false)
    expect(storage.getItem(SAVE_KEY)).toBe(broken)
  })

  it('拒绝空对象、缺失库存及无效人物形象，旧存档仍可导入', () => {
    expect(importCode(btoa('null')).reason).toBe('BAD_SHAPE')
    const storage = memoryStorage()
    storage.setItem(SAVE_KEY, 'null')
    expect(load(storage).reason).toBe('BAD_SHAPE')
    const s = createInitialState(1)
    expect(importCode(exportCode(s)).ok).toBe(true)
    const badInventory = { ...s, inventory: {} }
    const badCharacter = { ...s, characterId: 'unknown' }
    for (const game of [badInventory, badCharacter]) {
      expect(importCode(encode({ version: 1, savedAt: 1, game })).reason).toBe('BAD_SHAPE')
    }
  })

  it('无存档返回 NO_SAVE', () => {
    expect(load(memoryStorage()).reason).toBe('NO_SAVE')
  })

  it('旧档迁移保留游戏进度并关闭首轮引导', () => {
    const s = createInitialState(1)
    const data = { version: 1, savedAt: 0, game: s }
    const migrated = applyMigrations(data).game
    expect(migrated.firstJourney).toEqual({ dismissed: true, harvested: false })
    expect(migrated.resources).toEqual(s.resources)
    expect(migrated.fields).toEqual(s.fields)
    expect(migrated.learning).toEqual(s.learning)
  })

  it('测验会话中间态完整入档（进度与已答记录）', () => {
    let s = createInitialState(3)
    s = dispatch(s, { type: 'QUIZ_BEGIN' }).state
    s = dispatch(s, { type: 'QUIZ_LEARNED' }).state
    s = dispatch(s, { type: 'QUIZ_ANSWER', choice: s.quizDaily.session!.questions[0].opts[0] }).state
    const storage = memoryStorage()
    persist(s, storage)
    const r = load(storage)
    expect(r.ok).toBe(true)
    const restored = r.state!
    expect(restored.quizDaily.session).not.toBeNull()
    expect(restored.quizDaily.session!.answers[0]).not.toBeNull()
    expect(restored.quizDaily.session!.idx).toBe(0)
  })

  it('拒绝缺少正确答案、重复选项、无效作答和重复田地编号', () => {
    const sessionState = dispatch(createInitialState(3), { type: 'QUIZ_BEGIN' }).state
    expect(importCode(exportCode(sessionState)).ok).toBe(true)
    const question = sessionState.quizDaily.session!.questions[0]
    question.opts = ['甲', '乙', '丙', '丁']
    expect(importCode(exportCode(sessionState)).reason).toBe('BAD_SHAPE')
    question.opts = [question.meaning, question.meaning, '丙', '丁']
    expect(importCode(exportCode(sessionState)).reason).toBe('BAD_SHAPE')
    question.opts = [question.meaning, '乙', '丙', '丁']
    sessionState.quizDaily.session!.answers[0] = '不在选项中'
    expect(importCode(exportCode(sessionState)).reason).toBe('BAD_SHAPE')
    const duplicateFields = createInitialState(1)
    duplicateFields.fields[1].id = duplicateFields.fields[0].id
    expect(importCode(exportCode(duplicateFields)).reason).toBe('BAD_SHAPE')
  })
})
