import { afterEach, describe, expect, it, vi } from 'vitest'
import { realDayIndex } from '../clock'
import { LOG_MAX } from '../constants'
import { applyAction, createInitialState } from '../engine'
import { exportCode, importCode, load, SAVE_KEY, SAVE_VERSION } from '../save'
import type { GameState } from '../types'
import { useGameStore } from '../../stores/useGameStore'

afterEach(() => vi.unstubAllGlobals())

describe('开始页存档恢复', () => {
  it('成功导入备份并进入保存的游戏', () => {
    const data = new Map([[SAVE_KEY, '损坏的旧档']])
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
    })
    const saved = createInitialState(7)
    saved.day = 12
    const result = useGameStore.getState().importSaved(exportCode(saved), '损坏的旧档')
    expect(result.ok).toBe(true)
    expect(useGameStore.getState().started).toBe(true)
    expect(useGameStore.getState().game.day).toBe(12)
    expect(JSON.parse(data.get(SAVE_KEY)!).game.day).toBe(12)
  })

  it('无效导码或写入失败时保留旧档和当前游戏', () => {
    const old = '损坏的旧档'
    vi.stubGlobal('localStorage', {
      getItem: () => old,
      setItem: () => { throw new Error('存储不可写') },
    })
    const before = useGameStore.getState().game
    expect(useGameStore.getState().importSaved('无效导码').ok).toBe(false)
    expect(useGameStore.getState().importSaved(exportCode(createInitialState(9)), old).reason).toBe('SAVE_FAILED')
    expect(useGameStore.getState().game).toBe(before)
    expect(localStorage.getItem(SAVE_KEY)).toBe(old)
  })
})

describe('多标签页写入保护', () => {
  it('同日导入和重开会重置计时，普通行动、无效导码和写入失败不切换进度', () => {
    let raw: string | null = null
    const setItem = vi.fn((_key: string, value: string) => { raw = value })
    vi.stubGlobal('localStorage', { getItem: () => raw, setItem })
    const store = useGameStore.getState()
    const revision = () => useGameStore.getState().loadRevision
    expect(store.startNew(undefined, null).ok).toBe(true)
    const before = revision()
    const code = exportCode(useGameStore.getState().game)
    expect(store.act({ type: 'TUNA' }).ok).toBe(true)
    expect(store.importSaved('无效').ok).toBe(false)
    setItem.mockImplementationOnce(() => { throw new Error('空间不足') })
    expect(store.importSaved(code).reason).toBe('SAVE_FAILED')
    expect(revision()).toBe(before)
    expect(store.importSaved(code).ok).toBe(true)
    expect(revision()).toBe(before + 1)
    expect(store.startNew().ok).toBe(true)
    expect(revision()).toBe(before + 2)
  })

  it('无存储事件且写入时间相同时也拦截旧页，确认后可继续本页进度', () => {
    const first = createInitialState(5)
    const before = JSON.stringify({ version: SAVE_VERSION, savedAt: 1, game: first })
    let stored = before
    const setItem = vi.fn((_key: string, raw: string) => { stored = raw })
    vi.stubGlobal('localStorage', { getItem: () => stored, setItem })
    const store = useGameStore.getState()
    expect(store.continueSaved().ok).toBe(true)
    const other = { ...first, day: 12 }
    const latest = JSON.stringify({ version: SAVE_VERSION, savedAt: 1, game: other })
    stored = latest

    expect(store.act({ type: 'QUIZ_BEGIN' })).toEqual({ ok: false, reason: 'SAVE_CHANGED' })
    expect(store.startNew()).toEqual({ ok: false, reason: 'SAVE_CHANGED' })
    expect(store.importSaved(exportCode(first))).toEqual({ ok: false, reason: 'SAVE_CHANGED' })
    expect(useGameStore.getState()).toMatchObject({ saveConflict: true, game: { day: first.day, quizDaily: { session: null } } })
    expect(stored).toBe(latest)
    expect(setItem).not.toHaveBeenCalled()

    expect(store.keepLocalProgress()).toEqual({ ok: true })
    expect(useGameStore.getState().saveConflict).toBe(false)
    expect(stored).toBe(latest)
    expect(store.act({ type: 'QUIZ_BEGIN' }).ok).toBe(true)
    expect(setItem).toHaveBeenCalledTimes(1)
    expect(JSON.parse(stored).game).toMatchObject({ day: first.day, quizDaily: { session: { phase: 'learning' } } })
  })
})

describe('存档 v1 → v2 迁移（real-day.md §3.6）', () => {
  // 与 exportCode 同构的编码（便于手工指定 version 构造 v1 风格导码）
  const encode = (data: unknown): string => {
    const bytes = new TextEncoder().encode(JSON.stringify(data))
    let bin = ''
    for (const b of bytes) bin += String.fromCharCode(b)
    return btoa(bin)
  }

  // v1 结构存档：不含 realDay / streak 字段
  function v1Save() {
    const g = createInitialState(11)
    const game: Partial<GameState> = { ...g }
    delete game.realDay
    delete game.streak
    return { version: 1, savedAt: 1_700_000_000_000, game: game as GameState }
  }

  function stubStorage(items: Record<string, string>) {
    const data = new Map(Object.entries(items))
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
    })
  }

  it('SAVE_VERSION 升至 21，SAVE_KEY 保持 v1 键名（键名与版本号解耦防丢档）', () => {
    expect(SAVE_VERSION).toBe(21)
    expect(SAVE_KEY).toBe('lingzhiji.save.v1')
  })

  it('日志满时单日入定保留最新 50 条，刷新和导码均可恢复', () => {
    const game = createInitialState(37)
    for (let day = 1; day <= 27; day++) {
      expect(applyAction(game, { type: 'TUNA' }).ok).toBe(true)
      expect(applyAction(game, { type: 'END_DAY' }).ok).toBe(true)
    }
    expect(game.log).toHaveLength(LOG_MAX)
    expect(applyAction(game, { type: 'MEDITATE', days: 1 }).ok).toBe(true)
    expect(game.day).toBe(29)
    expect(game.log[0].title).toBe('入定 1 天')
    expect(game.log).toHaveLength(LOG_MAX)
    expect(importCode(exportCode(game)).state).toEqual(game)

    const { meditationDays, ...legacy } = game
    expect(meditationDays).toBe(1)
    const old = { version: 15, savedAt: 10, game: { ...legacy, log: [...game.log, game.log[49]] } }
    stubStorage({ [SAVE_KEY]: JSON.stringify(old) })
    expect(load().state).toEqual({ ...game, meditationDays: 0 })
    expect(importCode(encode(old)).state).toEqual({ ...game, meditationDays: 0 })
    old.game.log[50] = { ...game.log[49], day: -1 }
    expect(importCode(encode(old)).reason).toBe('BAD_SHAPE')
  })

  it.each([[30667, 'masterCave'], [1766, 'youngBeast']] as const)('入定种子 %i 不再预掷待决机缘 %s，旧档去除重复项', (seed, id) => {
    const game = createInitialState(seed)
    expect(applyAction(game, { type: 'MEDITATE', days: 2 }).ok).toBe(true)
    expect(game.encounter.pendingChoice).toBe(id)
    expect(game.encounter.queued).not.toBe(id)
    game.encounter.queued = id
    expect(importCode(exportCode(game)).reason).toBe('BAD_SHAPE')
    const restored = importCode(encode({ version: 15, savedAt: 10, game })).state!
    expect(restored.encounter.queued).toBeNull()
    expect(applyAction(restored, { type: 'ENCOUNTER_CHOOSE', option: 0 }).ok).toBe(true)
    expect(applyAction(restored, { type: 'END_DAY' }).ok).toBe(true)
    expect(restored.encounter.pendingChoice).toBeNull()
    expect(restored.encounter.cooldowns[id]).toBeGreaterThan(restored.day)
  })

  it('迁移当日已购符和完整的里程碑记录，无法判断日期时保留成就', () => {
    const game = createInitialState(37)
    const today = game.realDay.today
    game.pendingTomorrow = { infusionDouble: true }
    game.log.unshift({ day: game.day, kind: 'action', title: '使用聚灵符', text: '明日灌注效果翻倍' })
    Object.assign(game.streak, {
      count: 7, best: 7, checkins: 7, lastCheckinDay: today, milestones: [7],
      history: Array.from({ length: 7 }, (_, i) => today - 6 + i),
    })
    const read = () => importCode(encode({ version: 15, savedAt: 10, game })).state!
    expect(read().pendingTomorrow).toEqual({ infusionCharm: true })
    expect(read().streak.milestoneDays).toEqual([today])
    game.streak.count = 1
    expect(read().streak.milestones).toEqual([7])
    expect(read().streak.milestoneDays).toBeUndefined()
  })

  it('旧反选题已排除拼写变体时保留次数，改为排除错误选项', () => {
    const game = createInitialState(37)
    game.quizDaily.hintsUsedToday = 1
    game.quizDaily.session = {
      mode: 'review', lib: 'cet4', idx: 0, phase: 'testing', answers: [null], hints: ['grey'],
      questions: [{ kind: 'c2w', word: 'gray', meaning: '灰色', from: 'review', opts: ['gray', 'grey', 'love', 'hand'] }],
    }
    const restored = importCode(encode({ version: 15, savedAt: 10, game })).state!
    expect(restored.quizDaily).toMatchObject({ hintsUsedToday: 1, session: { hints: ['love'], answers: [null] } })
  })

  it('残缺旧档不能中断恢复页面', () => {
    for (const data of [{ version: 4, game: { fields: [null] } }, { version: 13 }]) {
      stubStorage({ [SAVE_KEY]: JSON.stringify(data) })
      expect(load().reason).toBe('BAD_SHAPE')
      expect(importCode(encode(data)).reason).toBe('BAD_SHAPE')
    }
  })

  it('load：v1 结构 → 迁移补默认字段 → 校验通过，连胜从 0 起算', () => {
    stubStorage({ [SAVE_KEY]: JSON.stringify(v1Save()) })
    const before = realDayIndex(Date.now())
    const r = load()
    expect(r.ok).toBe(true)
    // 迁移时刻的现实日索引（容忍用例跨 4 点日切的极小概率）
    expect(r.state!.realDay.today).toBeGreaterThanOrEqual(before)
    expect(r.state!.realDay.today).toBeLessThanOrEqual(realDayIndex(Date.now()))
    expect(r.state!.streak).toEqual({ count: 0, best: 0, lastCheckinDay: -1, checkins: 0, freezes: 0, milestones: [], history: [] })
    // 旧档原有进度无损
    expect(r.state!.day).toBe(1)
    expect(r.state!.resources.stones).toBe(50)
  })

  it('importCode：v1 风格导码可导入（迁移后校验通过）', () => {
    const r = importCode(encode(v1Save()))
    expect(r.ok).toBe(true)
    expect(r.state!.streak.count).toBe(0)
  })

  it('v2 脏值被 validate 拦截：freezes 超上限 / history 降序或重复 / milestones 非法 / today 负数', () => {
    const wrap = (game: GameState) => encode({ version: 2, savedAt: 0, game })
    const dirty = (mutate: (g: GameState) => void) => {
      const g = structuredClone(createInitialState(5))
      mutate(g)
      return importCode(wrap(g)).reason
    }
    expect(dirty((g) => { g.streak.freezes = 3 })).toBe('BAD_SHAPE')
    expect(dirty((g) => { g.streak.history = [5, 3] })).toBe('BAD_SHAPE')
    expect(dirty((g) => { g.streak.history = [3, 3] })).toBe('BAD_SHAPE')
    expect(dirty((g) => { g.streak.milestones = [8] })).toBe('BAD_SHAPE')
    expect(dirty((g) => { g.realDay.today = -1 })).toBe('BAD_SHAPE')
    expect(dirty((g) => { g.streak.lastCheckinDay = -2 })).toBe('BAD_SHAPE')
  })

  it('非正整数或超前版本拒绝（BAD_VERSION）', () => {
    const g = createInitialState(5)
    expect(importCode(encode({ version: SAVE_VERSION + 1, savedAt: 0, game: g })).reason).toBe('BAD_VERSION')
    expect(importCode(encode({ version: 0, savedAt: 0, game: g })).reason).toBe('BAD_VERSION')
    expect(importCode(encode({ version: '2', savedAt: 0, game: g })).reason).toBe('BAD_VERSION')
  })

  it('quiz 会话新题型校验按 kind 分流：c2w/listen 选项含正确单词判合法，正确项缺失仍拦截', () => {
    // 修复前：非 spell 题一律要求 opts 含 meaning → 含 c2w/listen 的存档被误判 BAD_SHAPE（测验中途刷新即丢档）
    const withSession = (kind: 'c2w' | 'listen' | 'w2c', opts: string[]) => {
      const g = structuredClone(createInitialState(5))
      g.quizDaily.session = {
        mode: 'lesson',
        lib: 'cet4',
        questions: [
          { word: 'colony', meaning: 'n. 殖民地', from: 'review', opts, kind },
          ...Array.from({ length: 9 }, () => ({ word: 'apple', meaning: 'n. 苹果', from: 'new' as const, opts: ['n. 苹果', 'n. 梨', 'n. 橙', 'n. 桃'], kind: 'w2c' as const })),
        ],
        idx: 0,
        answers: Array(10).fill(null),
        phase: 'learning',
        hints: Array(10).fill(null),
      }
      return importCode(exportCode(g))
    }
    expect(withSession('c2w', ['airport', 'colony', 'angle', 'animal']).ok).toBe(true)
    expect(withSession('listen', ['colony', 'apply', 'approach', 'april']).ok).toBe(true)
    // 正确项缺失仍拦截：c2w/listen 不含正确单词
    expect(withSession('c2w', ['airport', 'airports', 'angle', 'animal']).reason).toBe('BAD_SHAPE')
    expect(withSession('listen', ['apply', 'approach', 'april', 'applies']).reason).toBe('BAD_SHAPE')
    // w2c 不含正确释义仍拦截（旧拦截口径保持）
    expect(withSession('w2c', ['n. 殖民', 'n. 殖民地面积', 'n. 角度', 'n. 动物']).reason).toBe('BAD_SHAPE')
  })
})

describe('存档 v4 → v5 迁移（time-decouple.md §3.5）', () => {
  const encode2 = (data: unknown): string => {
    const bytes = new TextEncoder().encode(JSON.stringify(data))
    let bin = ''
    for (const b of bytes) bin += String.fromCharCode(b)
    return btoa(bin)
  }

  // v4 结构存档：realDay 含 gamesToday、田块按旧生长期（15~60 天）记录进度
  function v4Save(mutate?: (g: GameState) => void) {
    const g = createInitialState(21)
    g.gongfa = 1
    g.fields = [
      { id: 1, status: 'growing', herb: 'qingling', progress: 9, curYield: 5, dry: 0, halved: false, fertility: 1 }, // 9/15 → 3/5
      { id: 2, status: 'growing', herb: 'ninglu', progress: 14, curYield: 4, dry: 0, halved: false, fertility: 1 }, // 14/20 → 5/7
      { id: 3, status: 'empty', fertility: 1 },
    ]
    g.quizDaily.done = true
    ;(g.realDay as unknown as Record<string, unknown>).gamesToday = 2
    mutate?.(g)
    return { version: 4, savedAt: 1_700_000_000_000, game: g }
  }

  it('生长中田块进度按新旧天数比例折算；gamesToday 删除；quizDaily.done 保持', () => {
    const r = importCode(encode2(v4Save()))
    expect(r.ok).toBe(true)
    const fields = r.state!.fields
    expect(fields[0]).toMatchObject({ status: 'growing', progress: 3 }) // round(9 × 5/15)
    expect(fields[1]).toMatchObject({ status: 'growing', progress: 5 }) // round(14 × 7/20)
    expect(fields[2].status).toBe('empty')
    expect(r.state!.realDay).toEqual({ today: r.state!.realDay.today })
    expect('gamesToday' in (r.state!.realDay as unknown as Record<string, unknown>)).toBe(false)
    // 迁移时刻已完成测验：当日不再重复发奖
    expect(r.state!.quizDaily.done).toBe(true)
  })

  it('折算后恰达新生长期即置成熟（不丢收成）；功法 Lv2 按新 effDays 判定', () => {
    const r = importCode(encode2(v4Save((g) => {
      g.gongfa = 2 // 新 effDays(qingling)=4
      g.fields[0].progress = 12 // round(12 × 5/15) = 4 ≥ 4 → 成熟
      g.fields[1].progress = 8 // round(8 × 7/20) = 3 < 6 → 仍在长
    })))
    expect(r.ok).toBe(true)
    expect(r.state!.fields[0]).toMatchObject({ status: 'mature', progress: 4 })
    expect(r.state!.fields[1]).toMatchObject({ status: 'growing', progress: 3 })
  })

  it('已成熟与空田不动；v5 导码直接通过不重复迁移', () => {
    const base = v4Save()
    base.game.fields[0] = { id: 1, status: 'mature', herb: 'qingling', progress: 15, curYield: 5, dry: 0, halved: false, fertility: 1 }
    const r = importCode(encode2(base))
    expect(r.state!.fields[0]).toMatchObject({ status: 'mature', progress: 15 })
    // 当前版本导码（version 5）导入不受迁移影响
    const fresh = exportCode(createInitialState(6))
    expect(importCode(fresh).ok).toBe(true)
  })
})

describe('存档 v5 → v6 迁移（cultivation-commissions.md §3.3）', () => {
  const encode3 = (data: unknown): string => {
    const bytes = new TextEncoder().encode(JSON.stringify(data))
    let bin = ''
    for (const b of bytes) bin += String.fromCharCode(b)
    return btoa(bin)
  }

  // v5 结构存档：无 commissions 字段（v5 时代引擎尚未引入委托）
  function v5Save() {
    const g = createInitialState(31)
    const game: Partial<GameState> = { ...g }
    delete game.commissions
    return { version: 5, savedAt: 1_700_000_000_000, game: game as GameState }
  }

  it('补空委托状态（选项留空，下月初由 advanceDay 生成，旧档当月不补发）', () => {
    const r = importCode(encode3(v5Save()))
    expect(r.ok).toBe(true)
    expect(r.state!.commissions).toEqual({ offers: [], acceptedThisMonth: false, active: null })
  })

  it('v6 导码直接通过不重复迁移', () => {
    const fresh = exportCode(createInitialState(6))
    expect(importCode(fresh).ok).toBe(true)
  })

  it('委托脏值被 validate 拦截：数量 0 / 非法灵草 / 奖励 kind 未知 / offers 超量 / active 非法', () => {
    const dirty = (mutate: (g: GameState) => void) => {
      const g = structuredClone(createInitialState(31))
      g.commissions = {
        offers: [{ id: 'm2-qingling', herb: 'qingling', count: 6, reward: { kind: 'stones', amount: 24 } }],
        acceptedThisMonth: false,
        active: null,
      }
      mutate(g)
      return importCode(encode3({ version: 6, savedAt: 0, game: g })).reason
    }
    expect(dirty((g) => { g.commissions.offers[0].count = 0 })).toBe('BAD_SHAPE')
    expect(dirty((g) => { (g.commissions.offers[0] as unknown as Record<string, unknown>).herb = 'moongrass' })).toBe('BAD_SHAPE')
    expect(dirty((g) => { (g.commissions.offers[0].reward as unknown as Record<string, unknown>).kind = 'fame' })).toBe('BAD_SHAPE')
    // 超量：夹具 1 份 offer，再塞两份到 3（>2 上限即拦）；旧写法 offers[1] 复制共 2 份合法，旧绿靠 validOffer 引用错误空转
    expect(dirty((g) => { g.commissions.offers.push({ ...g.commissions.offers[0], id: 'm2-ninglu' }, { ...g.commissions.offers[0], id: 'm2-xuelu' }) })).toBe('BAD_SHAPE')
    expect(dirty((g) => { g.commissions.active = { id: '', herb: 'qingling', count: 1, reward: { kind: 'stones', amount: 1 } } })).toBe('BAD_SHAPE')
  })
})

describe('存档 v11 组合委托校验（extra 字段，farming-goals.md）', () => {
  const encode11 = (data: unknown): string => {
    const bytes = new TextEncoder().encode(JSON.stringify(data))
    let bin = ''
    for (const b of bytes) bin += String.fromCharCode(b)
    return btoa(bin)
  }

  // 合法组合委托夹具（chisui ×1 + ninglu ×2，与生成口径同构）
  const combo = { id: 'm2-chisui-xuelu', herb: 'chisui', count: 1, extra: { herb: 'ninglu', count: 2 }, reward: { kind: 'stones' as const, amount: 104 } }

  function withOffers(offers: unknown[]) {
    const g = structuredClone(createInitialState(31))
    g.commissions = { offers: offers as GameState['commissions']['offers'], acceptedThisMonth: false, active: null }
    return importCode(encode11({ version: 11, savedAt: 0, game: g }))
  }

  it('组合委托 extra 异草合法；杂交草作为交付目标同样合法（排除的只是购买/赠种路径）', () => {
    expect(withOffers([combo]).ok).toBe(true)
    expect(withOffers([{ id: 'm2-xiaoguang', herb: 'xiaoguang', count: 2, reward: { kind: 'contribution', amount: 130 } }]).ok).toBe(true)
  })

  it('extra 与主草同草 / 数量 0 / 非法灵草均拒绝导入', () => {
    expect(withOffers([{ ...combo, extra: { herb: 'chisui', count: 1 } }]).reason).toBe('BAD_SHAPE')
    expect(withOffers([{ ...combo, extra: { herb: 'ninglu', count: 0 } }]).reason).toBe('BAD_SHAPE')
    expect(withOffers([{ ...combo, extra: { herb: 'moongrass', count: 1 } }]).reason).toBe('BAD_SHAPE')
  })
})
