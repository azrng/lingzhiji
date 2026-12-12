// 筑基渡劫单测（DES-LINGZHIJI-TRIBULATION-001，随存档 v12，T83）：
// 拦截与 pending 触发、开劫校验序与确定性、判分/心灯/失败零损耗、成功链与金身、
// v11→v12 迁移、会话中间态入档与刷新恢复等价
import { describe, expect, it } from 'vitest'
import { HYBRIDS, REALM_EXP, TRIB_HEARTS, TRIB_QUESTIONS, TRIB_SECONDS } from '../constants'
import { applyAction, createInitialState } from '../engine'
import { gainCultivation } from '../progression'
import { applyMigrations, SAVE_VERSION, exportCode, importCode, load, persist, validate, type SaveData } from '../save'
import type { GameState, TribulationState } from '../types'
import { LIBS, normalize } from '../wordbank'

function memoryStorage() {
  const m = new Map<string, string>()
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => void m.clear(),
  } as Storage
}

// 修为圆满待渡劫状态：520 一次入账，雷云压顶只触发一次
function pendingState(seed = 1): GameState {
  const s = createInitialState(seed)
  gainCultivation(s, REALM_EXP[9])
  expect(s.tribulation.status).toBe('pending')
  return s
}

// 逐题作答到会话结束（对/错由 wrongs 下标集合决定），返回作答后的 state
function runSession(s: GameState, wrongAt: Set<number>): void {
  expect(applyAction(s, { type: 'TRIB_START' }).ok).toBe(true)
  const session = s.tribulation.session!
  for (let i = 0; i < TRIB_QUESTIONS && s.tribulation.session; i++) {
    const q = session.questions[session.idx]
    const choice = wrongAt.has(session.idx) ? `${q.word}x` : q.word
    expect(applyAction(s, { type: 'TRIB_ANSWER', choice }).ok).toBe(true)
  }
}

describe('筑基门拦截与雷云压顶（progression.md / tribulation.md §3.1）', () => {
  it('渡劫参数常量：9 题 / 3 灯 / 20 秒限时', () => {
    expect(TRIB_QUESTIONS).toBe(9)
    expect(TRIB_HEARTS).toBe(3)
    expect(TRIB_SECONDS).toBe(20)
  })

  it('pending 态继续入账只累计修为，不重复出雷云压顶日志', () => {
    const s = pendingState()
    const logsBefore = s.log.length
    gainCultivation(s, 10)
    expect(s.cultivation).toBe(REALM_EXP[9] + 10)
    expect(s.realm).toBe(8)
    expect(s.tribulation.status).toBe('pending')
    expect(s.log.filter((l) => l.title === '雷云压顶').length).toBe(1)
    expect(s.log.length).toBe(logsBefore)
  })
})

describe('开劫：校验序、会话结构与确定性（tribulation.ts start）', () => {
  it('未达标开劫拒绝 TRIB_NOT_PENDING；四动作无会话时拒绝 TRIB_NOT_IN_SESSION', () => {
    const s = createInitialState(1)
    expect(applyAction(s, { type: 'TRIB_START' }).reason).toBe('TRIB_NOT_PENDING')
    expect(applyAction(s, { type: 'TRIB_ANSWER', choice: 'x' }).reason).toBe('TRIB_NOT_IN_SESSION')
    expect(applyAction(s, { type: 'TRIB_TIMEOUT' }).reason).toBe('TRIB_NOT_IN_SESSION')
    expect(applyAction(s, { type: 'TRIB_LEAVE' }).reason).toBe('TRIB_NOT_IN_SESSION')
  })

  it('开劫建会话：9 道拼写题、from=review、opts 恒空、心灯满、下标归零、词皆出当前库且不重复', () => {
    const s = pendingState(3)
    expect(applyAction(s, { type: 'TRIB_START' }).ok).toBe(true)
    const sess = s.tribulation.session!
    expect(sess.questions).toHaveLength(TRIB_QUESTIONS)
    expect(sess.idx).toBe(0)
    expect(sess.answers).toEqual(Array(TRIB_QUESTIONS).fill(null))
    expect(sess.hearts).toBe(TRIB_HEARTS)
    const bank = new Set(LIBS.cet4.map((w) => normalize(w.word)))
    for (const q of sess.questions) {
      expect(q.kind).toBe('spell')
      expect(q.from).toBe('review')
      expect(q.opts).toEqual([])
      expect(bank.has(normalize(q.word))).toBe(true)
    }
    expect(new Set(sess.questions.map((q) => normalize(q.word)))).toHaveLength(TRIB_QUESTIONS)
  })

  it('校验序：状态→会话→阶段——会话中再开拒 TRIB_IN_PROGRESS（先于阶段判定）', () => {
    const s = pendingState()
    applyAction(s, { type: 'TRIB_START' })
    s.phase = 'quota'
    expect(applyAction(s, { type: 'TRIB_START' }).reason).toBe('TRIB_IN_PROGRESS')
  })

  it('月末定额相拒开劫（INVALID_PHASE）；已开的渡劫月末可继续作答（TRIB_* 不受 phase 门控）', () => {
    const locked = pendingState(5)
    locked.phase = 'quota'
    expect(applyAction(locked, { type: 'TRIB_START' }).reason).toBe('INVALID_PHASE')

    const open = pendingState(6)
    applyAction(open, { type: 'TRIB_START' })
    open.phase = 'quota'
    const q = open.tribulation.session!.questions[0]
    expect(applyAction(open, { type: 'TRIB_ANSWER', choice: q.word }).ok).toBe(true)
  })

  it('同种子开劫题目一致（确定性：rngState 驱动抽题）', () => {
    const a = pendingState(7)
    const b = pendingState(7)
    applyAction(a, { type: 'TRIB_START' })
    applyAction(b, { type: 'TRIB_START' })
    expect(a.tribulation.session!.questions).toEqual(b.tribulation.session!.questions)
  })
})

describe('判分、心灯与零惩罚铁律（tribulation.ts answer/timeout/leave）', () => {
  it('答对不熄灯推进下标，FSRS 评级入账；空输入拒绝 INVALID_TARGET', () => {
    const s = pendingState(2)
    applyAction(s, { type: 'TRIB_START' })
    const word = normalize(s.tribulation.session!.questions[0].word)
    expect(applyAction(s, { type: 'TRIB_ANSWER', choice: '' }).reason).toBe('INVALID_TARGET')
    expect(applyAction(s, { type: 'TRIB_ANSWER', choice: word }).ok).toBe(true)
    expect(s.tribulation.session!.hearts).toBe(TRIB_HEARTS)
    expect(s.tribulation.session!.idx).toBe(1)
    expect(s.tribulation.session!.answers[0]).toBe(word)
    expect(s.learning.cards[word].state).toBeGreaterThan(0) // Good 评级建卡/更新
  })

  it('答错熄一盏；超时等效空提交（answers 留 ""）同样熄灯', () => {
    const s = pendingState(4)
    applyAction(s, { type: 'TRIB_START' })
    const q0 = s.tribulation.session!.questions[0]
    applyAction(s, { type: 'TRIB_ANSWER', choice: `${q0.word}x` })
    expect(s.tribulation.session!.hearts).toBe(TRIB_HEARTS - 1)
    applyAction(s, { type: 'TRIB_TIMEOUT' })
    expect(s.tribulation.session!.hearts).toBe(TRIB_HEARTS - 2)
    expect(s.tribulation.session!.answers[1]).toBe('')
    expect(s.tribulation.session!.idx).toBe(2)
  })

  it('三错失败：会话清空、attempts+1、雷云未散日志、全量资源深比较零损耗', () => {
    const s = pendingState(8)
    const before = structuredClone({
      resources: s.resources, seeds: s.seeds, inventory: s.inventory,
      fields: s.fields, codex: s.codex, ap: s.ap, cultivation: s.cultivation,
      realm: s.realm, gongfa: s.gongfa,
    })
    runSession(s, new Set([0, 1, 2]))
    expect(s.tribulation.session).toBeNull()
    expect(s.tribulation.status).toBe('pending')
    expect(s.tribulation.attempts).toBe(1)
    expect(s.tribulation.best).toBe(0)
    expect(s.log[0].title).toBe('雷云未散')
    expect(s.log[0].neg).toBe(true)
    expect({
      resources: s.resources, seeds: s.seeds, inventory: s.inventory,
      fields: s.fields, codex: s.codex, ap: s.ap, cultivation: s.cultivation,
      realm: s.realm, gongfa: s.gongfa,
    }).toEqual(before)
  })

  it('第 9 题答错熄灭最后一盏同样算失败（心灯结算优先于题序推进）', () => {
    const s = pendingState(9)
    // 前 8 题错 2 对 6（心灯余 1），第 9 题答错 → 心灯尽灭
    runSession(s, new Set([0, 1, 8]))
    expect(s.tribulation.session).toBeNull()
    expect(s.tribulation.status).toBe('pending')
    expect(s.tribulation.attempts).toBe(1)
    expect(s.tribulation.best).toBe(0) // 失败不留成绩
  })

  it('中途退出：会话作废、attempts+1、状态保持 pending、暂避雷云日志', () => {
    const s = pendingState(10)
    applyAction(s, { type: 'TRIB_START' })
    const q = s.tribulation.session!.questions[0]
    applyAction(s, { type: 'TRIB_ANSWER', choice: q.word })
    expect(applyAction(s, { type: 'TRIB_LEAVE' }).ok).toBe(true)
    expect(s.tribulation.session).toBeNull()
    expect(s.tribulation.status).toBe('pending')
    expect(s.tribulation.attempts).toBe(1)
    expect(s.log[0].title).toBe('暂避雷云')
  })
})

describe('成功链与金身（tribulation.ts succeed）', () => {
  it('全对金身：done、realm=9、best=9、突破日志、随机杂交种子入账与图鉴解锁', () => {
    const s = pendingState(11)
    const seedsBefore = structuredClone(s.seeds)
    runSession(s, new Set())
    expect(s.tribulation.status).toBe('done')
    expect(s.tribulation.session).toBeNull()
    expect(s.realm).toBe(9)
    expect(s.tribulation.best).toBe(9)
    expect(s.tribulation.attempts).toBe(0) // 成功不计入 attempts（成功即第 attempts+1 次）
    const bt = s.log.find((l) => l.title === '突破筑基')
    expect(bt?.kind).toBe('breakthrough')
    expect(bt?.text).toContain('第 1 次渡劫 · 击散 9/9 · 心灯余 3')
    expect(s.log.some((l) => l.title === '劫火金身')).toBe(true)
    const hybrid = HYBRIDS.find((h) => s.seeds[h.id] === seedsBefore[h.id] + 1)
    expect(hybrid).toBeDefined()
    expect(s.codex[hybrid!.id].unlocked).toBe(true)
    // done 后再开劫拒绝；修为继续累计不再触发雷云压顶
    expect(applyAction(s, { type: 'TRIB_START' }).reason).toBe('TRIB_NOT_PENDING')
    const logsBefore = s.log.length
    gainCultivation(s, 10)
    expect(s.log.length).toBe(logsBefore)
  })

  it('带伤通关：击散 7/9、心灯余 1、无金身日志、不发杂交种子', () => {
    const s = pendingState(12)
    const seedsBefore = structuredClone(s.seeds)
    runSession(s, new Set([0, 1]))
    expect(s.tribulation.status).toBe('done')
    expect(s.tribulation.best).toBe(7)
    expect(s.realm).toBe(9)
    const bt = s.log.find((l) => l.title === '突破筑基')
    expect(bt?.text).toContain('第 1 次渡劫 · 击散 7/9 · 心灯余 1')
    expect(s.log.some((l) => l.title === '劫火金身')).toBe(false)
    for (const h of HYBRIDS) expect(s.seeds[h.id]).toBe(seedsBefore[h.id])
  })

  it('失败重试后成功：attempts 留痕、渡劫次数按 attempts+1 计', () => {
    const s = pendingState(13)
    runSession(s, new Set([0, 1, 2])) // 首渡失败
    runSession(s, new Set()) // 再渡金身
    expect(s.tribulation.status).toBe('done')
    expect(s.tribulation.attempts).toBe(1)
    expect(s.tribulation.best).toBe(9)
    const bt = s.log.find((l) => l.title === '突破筑基')
    expect(bt?.text).toContain('第 2 次渡劫')
  })
})

describe('存档 v12：迁移、校验与会话恢复（save.md / tribulation.md §3.1）', () => {
  // v11 档无 tribulation 字段：手工剔除后按 v11 迁移
  function v11Data(realm: number): SaveData {
    const game = createInitialState(1)
    game.realm = realm
    delete (game as { tribulation?: TribulationState }).tribulation
    return { version: 11, savedAt: 0, game }
  }

  it('v11→v12 迁移：realm≥9 视为已渡（done），否则 none；会话空、计数归零', () => {
    for (const [realm, status] of [[8, 'none'], [9, 'done']] as const) {
      const migrated = applyMigrations(v11Data(realm))
      expect(migrated.version).toBe(SAVE_VERSION)
      expect(migrated.game.tribulation).toEqual({ status, session: null, attempts: 0, best: 0 })
      expect(validate(migrated.game)).toBeNull()
    }
  })

  it('会话中间态完整入档：进度、已答（含超时空串）、心灯，刷新恢复逐字段等价', () => {
    const s = pendingState(14)
    applyAction(s, { type: 'TRIB_START' })
    const sess = s.tribulation.session!
    applyAction(s, { type: 'TRIB_ANSWER', choice: sess.questions[0].word })
    applyAction(s, { type: 'TRIB_TIMEOUT' })
    applyAction(s, { type: 'TRIB_ANSWER', choice: sess.questions[2].word })
    const storage = memoryStorage()
    expect(persist(s, storage)).toMatchObject({ ok: true })
    const r = load(storage)
    expect(r.ok).toBe(true)
    const restored = r.state!
    expect(restored.tribulation.session).toEqual(sess)
    expect(restored.tribulation.session!.answers).toEqual([sess.questions[0].word, '', sess.questions[2].word, null, null, null, null, null, null])
    expect(restored.tribulation.session!.idx).toBe(3)
    expect(restored.tribulation.session!.hearts).toBe(TRIB_HEARTS - 1)
    // 恢复后可续答：第 4 题照常结算
    const q3 = restored.tribulation.session!.questions[3]
    expect(applyAction(restored, { type: 'TRIB_ANSWER', choice: q3.word }).ok).toBe(true)
    expect(restored.tribulation.session!.idx).toBe(4)
  })

  it('渡劫脏值全部被校验拦截：心灯 0 / 下标越界 / 状态非法 / best 超界', () => {
    const dirty = (mutate: (t: TribulationState) => void) => {
      const s = pendingState(15)
      applyAction(s, { type: 'TRIB_START' })
      mutate(s.tribulation)
      return importCode(exportCode(s)).reason
    }
    expect(dirty((t) => { t.session!.hearts = 0 })).toBe('BAD_SHAPE')
    expect(dirty((t) => { t.session!.idx = TRIB_QUESTIONS })).toBe('BAD_SHAPE')
    expect(dirty((t) => { t.status = 'pending-' as never })).toBe('BAD_SHAPE')
    expect(dirty((t) => { t.best = 10 })).toBe('BAD_SHAPE')
    expect(dirty((t) => { t.session!.answers = Array(TRIB_QUESTIONS - 1).fill(null) })).toBe('BAD_SHAPE')
  })
})
