// 全部数值常量（PRD §12 参数总表为需求事实来源；调参改这里并跑平衡模拟器验证）
import type { EncounterId, Herb, HerbId, MarketEventId, Season, StoryArt } from './types'

export const HERBS: Herb[] = [
  // 特质与适播季（farming-depth.md §3.1/§3.4）；生长期 ÷3 取整（time-decouple.md §3.2，T49 节奏压缩）。
  // 前 6 种走 3×2 素材图集（spirit-herbs-sheet / growth-sheet 6 行）；T56 扩容 9 种素材未到位，emoji 兜底
  { id: 'qingling', name: '青灵草', price: 5, realm: 0, qi: 1, days: 5, yield: 5, sell: 4, exp: 1, seasons: ['sprout'], nitrogen: true },
  { id: 'ninglu', name: '凝露花', price: 12, realm: 0, qi: 1, days: 7, yield: 4, sell: 9, exp: 1, seasons: ['grow'], wet: true },
  { id: 'ziyun', name: '紫云芝', price: 40, realm: 2, qi: 2, days: 10, yield: 3, sell: 35, exp: 3, seasons: ['grow', 'store'], shade: true },
  { id: 'chisui', name: '赤髓参', price: 60, realm: 3, qi: 2, days: 12, yield: 3, sell: 50, exp: 3, seasons: ['store'], insectWard: true },
  { id: 'longxue', name: '龙血藤', price: 180, realm: 6, qi: 3, days: 17, yield: 2, sell: 210, exp: 10, seasons: ['store', 'sprout'], deepRoot: true },
  { id: 'jiuye', name: '九叶莲', price: 260, realm: 8, qi: 3, days: 20, yield: 2, sell: 290, exp: 10, seasons: [], allSeason: true },
  // 扩容第一批（herb-codex.md §3.1，T56）：特质全复用现有 5 种，数值 sim 验证后定稿
  { id: 'yuejian', name: '月见蔓', price: 8, realm: 1, qi: 1, days: 6, yield: 5, sell: 6, exp: 1, seasons: ['sprout'], nitrogen: true, emoji: '🌿' },
  { id: 'xuexin', name: '雪芯兰', price: 30, realm: 2, qi: 2, days: 9, yield: 4, sell: 24, exp: 2, seasons: ['grow'], wet: true, emoji: '🌷' },
  { id: 'jinling', name: '金铃藤', price: 50, realm: 3, qi: 2, days: 11, yield: 3, sell: 42, exp: 3, seasons: ['store'], insectWard: true, emoji: '🌼' },
  { id: 'xuanshen', name: '玄参', price: 90, realm: 4, qi: 2, days: 13, yield: 3, sell: 75, exp: 4, seasons: ['store'], shade: true, emoji: '🍄' },
  { id: 'zhuguo', name: '朱果', price: 110, realm: 4, qi: 3, days: 14, yield: 2, sell: 95, exp: 5, seasons: ['sprout'], emoji: '🍒' },
  { id: 'bisui', name: '碧髓竹', price: 130, realm: 5, qi: 3, days: 16, yield: 2, sell: 115, exp: 6, seasons: ['grow'], deepRoot: true, emoji: '🎋' },
  { id: 'youming', name: '幽冥花', price: 200, realm: 6, qi: 3, days: 17, yield: 2, sell: 180, exp: 8, seasons: ['store'], shade: true, emoji: '🥀' },
  { id: 'tianxin', name: '天心莲', price: 230, realm: 7, qi: 3, days: 18, yield: 2, sell: 210, exp: 9, seasons: ['grow'], wet: true, emoji: '🌸' },
  { id: 'zijinhu', name: '紫金葫芦', price: 300, realm: 8, qi: 3, days: 21, yield: 2, sell: 280, exp: 12, seasons: ['store'], emoji: '🍐' },
  // 杂交种（herb-hybrid.md §3.2）：卖价按「每田每天不低于较贵父母」校准——T80 数值细评后上调宵光花 / 天息草 / 赤龙果三处，
  // 初版只有霜月草、血露花达标；杂交筑基前不可种，上调不影响前期进程
  { id: 'xiaoguang', name: '宵光花', price: 250, realm: 9, qi: 4, days: 18, yield: 3, sell: 160, exp: 15, seasons: ['store'], hybrid: true, emoji: '🌟' },
  { id: 'shuangyue', name: '霜月草', price: 120, realm: 9, qi: 3, days: 12, yield: 4, sell: 60, exp: 12, seasons: ['grow'], wet: true, hybrid: true, emoji: '❄️' },
  { id: 'xuelu', name: '血露花', price: 110, realm: 9, qi: 3, days: 10, yield: 3, sell: 55, exp: 20, seasons: ['sprout', 'grow'], hybrid: true, emoji: '🌺' },
  { id: 'tianxi', name: '天息草', price: 90, realm: 9, qi: 2, days: 6, yield: 5, sell: 45, exp: 9, seasons: [], allSeason: true, hybrid: true, emoji: '🍃' },
  { id: 'chilong', name: '赤龙果', price: 300, realm: 9, qi: 5, days: 24, yield: 2, sell: 330, exp: 26, seasons: ['store'], hybrid: true, emoji: '🔥' },
]

// 普通灵植的词根用于图鉴和相融提示；配方按父本无序匹配。
export const HERB_ROOTS: Partial<Record<HerbId, { root: string; meaning: string; examples: string }>> = {
  qingling: { root: 'spir-', meaning: '气息', examples: 'inspire 鼓舞 · respire 呼吸' },
  ninglu: { root: 'aqu-', meaning: '水', examples: 'aquatic 水生的 · aquarium 水族馆' },
  ziyun: { root: 'viol-', meaning: '紫', examples: 'violet 紫罗兰' },
  chisui: { root: 'sanguin-', meaning: '血', examples: 'sanguinary 血腥的' },
  longxue: { root: 'draco-', meaning: '龙', examples: 'dragon 龙 · draconian 严酷的' },
  jiuye: { root: 'foli-', meaning: '叶', examples: 'foliage 叶子' },
  yuejian: { root: 'lun-', meaning: '月', examples: 'lunar 月球的' },
  xuexin: { root: 'cand-', meaning: '白亮', examples: 'incandescent 白炽的' },
  jinling: { root: 'lumin-', meaning: '光', examples: 'luminous 发光的 · illuminate 照亮' },
  xuanshen: { root: 'myst-', meaning: '玄奥', examples: 'mystery 谜' },
  zhuguo: { root: 'rub-', meaning: '红', examples: 'ruby 红宝石' },
  bisui: { root: 'chlor-', meaning: '绿', examples: 'chlorophyll 叶绿素' },
  youming: { root: 'noct-', meaning: '夜', examples: 'nocturnal 夜行的' },
  tianxin: { root: 'cel-', meaning: '天', examples: 'celestial 天上的' },
  zijinhu: { root: 'aur-', meaning: '金', examples: 'aureate 金色的' },
}

export const HYBRIDS: { id: HerbId; parents: [HerbId, HerbId] }[] = [
  { id: 'xiaoguang', parents: ['youming', 'jinling'] },
  { id: 'shuangyue', parents: ['yuejian', 'xuexin'] },
  { id: 'xuelu', parents: ['chisui', 'ninglu'] },
  { id: 'tianxi', parents: ['tianxin', 'qingling'] },
  { id: 'chilong', parents: ['longxue', 'zhuguo'] },
]

// 物候三季（farming-depth.md §3.4）：6 月一循环、每季 2 月，与月度灵潮并行
export interface SeasonDef {
  id: Season
  name: string
  months: [number, number] // 月份区间（1-6 循环内）
  proverb: string // 月初灵潮日志附言（农谚池，风味兼教学）
}

export const SEASONS: SeasonDef[] = [
  { id: 'sprout', name: '生发季', months: [1, 2], proverb: '轮作如修行，换茬养地力' },
  { id: 'grow', name: '长养季', months: [3, 4], proverb: '凝露花喜雨，长养勤浇灌' },
  { id: 'store', name: '收藏季', months: [5, 6], proverb: '赤髓参入土，深藏而灵固' },
]

export const seasonOf = (month: number): Season => SEASONS[(month - 1) % 6 >> 1].id
export const seasonDefOf = (month: number): SeasonDef => SEASONS[(month - 1) % 6 >> 1]

export const HERB_BY_ID = Object.fromEntries(HERBS.map((h) => [h.id, h])) as Record<HerbId, Herb>

// 境界内最高档灵草（同境界取表中靠后者 = 更进阶）：赠种奇遇与秘境开启行情共用
export const topRealmHerb = (realm: number): Herb => HERBS.filter((h) => h.realm <= realm).reduce((a, b) => (b.realm >= a.realm ? b : a))
// 赠种奇遇只能赠普通种子，杂交种必须通过相融获得。
export const topRealmSeedHerb = (realm: number): Herb => HERBS.filter((h) => !h.hybrid && h.realm <= realm).reduce((a, b) => (b.realm >= a.realm ? b : a))

export const REALM_NAMES = [
  '练气一层', '练气二层', '练气三层', '练气四层', '练气五层',
  '练气六层', '练气七层', '练气八层', '练气九层', '筑基',
]

// 突破累计修为阈值（下标 0-9；全程 520 到筑基）
export const REALM_EXP = [0, 20, 45, 80, 125, 180, 245, 320, 410, 520]
// 灵气上限随境界
export const QI_CAP = [5, 5, 6, 6, 7, 8, 8, 9, 9, 9]
// 灵田上限随境界
export const FIELD_CAP = [3, 3, 5, 5, 5, 5, 5, 5, 7, 7]
// 功法进阶贡献消耗（下标为当前等级；Lv1→2 无贡献，合计 300）
export const GONGFA_COST = [0, 0, 50, 100, 150]
export const GONGFA_NAMES = ['', '', '凝神诀', '聚灵诀', '辨灵术', '春霖诀']

export const DAILY_AP = 3
export const MONTH_DAYS = 30
export const QUOTA_TARGET = 15 // 每月定额（青灵草株当量）
export const LOG_MAX = 50

// 收获上品（PRD §6，2026-11-15 新增）：功法加成取整后掷 PRNG，命中额外 +1 株
export const HARVEST_PRIME_CHANCE = 0.2
export const HARVEST_PRIME_BONUS = 1

// 任务堂（PRD §8.2）
export const QUIZ_PASS = 6
export const QUIZ_SIZE = 10
// 任务堂答题提示（DES-LINGZHIJI-QUIZ-HINT-001，随存档 v14）：每现实日 3 次，跨场次与加练共享；
// 与 DAILY_AP=3 同节奏口径，跨现实日由 clock.syncRealDay 随 quizDaily.done 一并清零
export const QUIZ_DAILY_HINTS = 3
export const REWARD_PASS = { qi: 3, contribution: 5, insight: 8 }
// 启动页也使用通用提示，奖励公式与词库加载分开。
export const passQi = (gongfa: number) => REWARD_PASS.qi + (gongfa >= 4 ? 1 : 0)
export const REWARD_FULL = { insight: 4 } // 满分额外心得
export const REWARD_FAIL = { qi: 1, insight: 2 }
// 保留两个新词席位，词库将尽时允许用已学词补足。
export const REVIEW_LIMIT = QUIZ_SIZE - 2

// 随机事件（PRD §11；正 56 / 负 41 / 行情 1）。效果以 effect 描述驱动（2026-11-15 数据化），
// 新增事件只加数据条目，engine.applyEvent 通用执行；新事件无素材位，用 icon emoji 兜底（TASK.md T24）
export type EventId =
  | 'rain' | 'butterfly' | 'senior' | 'stones' | 'spring'
  | 'elder' | 'pest' | 'bird' | 'formation'
  | 'beast' | 'dream' | 'surge' | 'theft'

// 事件效果描述（core-loop.md §3.4）：即时类立即结算，持续类写入 pendingTomorrow。
// seed / mutation / bundle 三类为奇遇新增（encounters.md §3.4），日常事件暂不使用
export type EventEffect =
  | { kind: 'yield'; delta: number; fieldId?: number } // 无指定田号的日常事件随机选生长中田
  | { kind: 'growth'; delta: number } // 全部生长中田进度增减，钳制 ≥0，达成熟立即停驻
  | { kind: 'resource'; resource: 'stones' | 'contribution' | 'insight' | 'qi'; amount: number } // qi 走上限截断
  | { kind: 'cultivation'; amount: number } // 修为入账（gainCultivation 统一入口）
  | { kind: 'inventory'; delta: number } // 仓库随机灵草增减
  | { kind: 'infusionDouble' } // 持续：明日灌注翻倍
  | { kind: 'seed'; herb: HerbId | 'topRealm'; amount: number } // 种子入账；topRealm = 境界内最高档（结算期解析）
  | { kind: 'fertility'; fieldId: number } // 白鹿衔来的腐叶只养空田，不改当茬产量
  | { kind: 'mutation'; fieldId?: number } // 灵田异变按当前田况指定田号，换茬后清除
  | { kind: 'bundle'; effects: EventEffect[] } // 组合效果：顺序结算，无目标的子段中止后续（整体无事）

export interface EventDef {
  id: EventId
  name: string
  weight: number
  negative?: boolean
  pos?: [number, number] // 事件图标在对应素材图集中的位置；无素材位时走 icon 兜底
  sheet?: 'event-icons-sheet-extra.webp' // 新事件素材放在独立图集，避免覆盖原图
  icon?: string // emoji 兜底图标（LogEntry.icon）
  desc: string
  effect: EventEffect
}

export const EVENTS: EventDef[] = [
  { id: 'rain', name: '灵雨', weight: 10, pos: [0, 0], desc: '全田生长 +2 天', effect: { kind: 'growth', delta: 1 } },
  { id: 'butterfly', name: '灵蝶授粉', weight: 10, pos: [1, 0], desc: '随机田当茬产量 +1', effect: { kind: 'yield', delta: 1 } },
  { id: 'senior', name: '师姐路过指点', weight: 10, pos: [2, 0], desc: '修为 +3', effect: { kind: 'cultivation', amount: 3 } },
  { id: 'stones', name: '拾得散落灵石', weight: 10, pos: [3, 0], desc: '灵石 +8', effect: { kind: 'resource', resource: 'stones', amount: 8 } },
  { id: 'spring', name: '灵泉涌出', weight: 10, pos: [4, 0], desc: '明日灌注效果翻倍', effect: { kind: 'infusionDouble' } },
  { id: 'elder', name: '长老巡视嘉许', weight: 10, pos: [0, 1], desc: '贡献 +5', effect: { kind: 'resource', resource: 'contribution', amount: 5 } },
  { id: 'beast', name: '灵兽来访', weight: 2, pos: [0, 0], sheet: 'event-icons-sheet-extra.webp', icon: '🦌', desc: '随机生长中田当茬产量 +2', effect: { kind: 'yield', delta: 2 } },
  { id: 'dream', name: '仙人残梦', weight: 2, pos: [1, 0], sheet: 'event-icons-sheet-extra.webp', icon: '🌙', desc: '心得 +5', effect: { kind: 'resource', resource: 'insight', amount: 5 } },
  { id: 'surge', name: '灵气涌动', weight: 2, pos: [2, 0], sheet: 'event-icons-sheet-extra.webp', icon: '🌊', desc: '灵气 +2', effect: { kind: 'resource', resource: 'qi', amount: 2 } },
  { id: 'theft', name: '灵石失窃', weight: 2, negative: true, pos: [3, 0], sheet: 'event-icons-sheet-extra.webp', icon: '🦝', desc: '灵石 −5', effect: { kind: 'resource', resource: 'stones', amount: -5 } },
  { id: 'pest', name: '虫害', weight: 13, negative: true, pos: [1, 1], desc: '随机生长中田产量 −1', effect: { kind: 'yield', delta: -1 } },
  { id: 'bird', name: '灵雀偷食', weight: 13, negative: true, pos: [2, 1], desc: '仓库随机灵草 −1', effect: { kind: 'inventory', delta: -1 } },
  { id: 'formation', name: '阵法波动', weight: 13, negative: true, pos: [3, 1], desc: '生长中作物进度 −1 天', effect: { kind: 'growth', delta: -1 } },
]

// 月度灵潮（PRD §11.1）：6 月一循环，按月乘事件权重；只调出现频率，不改效果与 30% 触发概率
export interface TideDef {
  name: string
  desc: string
  weightMult: Partial<Record<EventId, number>>
}

export const MONTH_TIDES: TideDef[] = [
  { name: '灵雨之月', desc: '本月灵雨更常造访', weightMult: { rain: 2 } },
  { name: '灵蝶之月', desc: '本月灵蝶授粉更勤，虫害稍歇', weightMult: { butterfly: 2, pest: 0.5 } },
  { name: '虫潮之月', desc: '本月虫害与灵雀更活跃', weightMult: { pest: 1.5, bird: 1.5 } },
  { name: '悟道之月', desc: '本月前辈指点与仙人残梦更常见', weightMult: { senior: 2, dream: 2 } },
  { name: '灵泉之月', desc: '本月灵泉与灵气涌动更频繁', weightMult: { spring: 2, surge: 2 } },
  { name: '灾劫之月', desc: '本月阵法波动与灵石失窃更多，拾得灵石稍减', weightMult: { formation: 1.5, theft: 2, stones: 0.5 } },
]

export const tideOf = (month: number) => MONTH_TIDES[(month - 1) % MONTH_TIDES.length]

export const EVENT_CHANCE = 0.3

// ---- 奇遇系统（encounters.md §3.2/§3.3，随存档 v7）：三档机缘，与日常随机事件相互独立、
// 不受月度灵潮调制；普通 10% / 特殊 4% / 传说 1% 顺序判定，特殊档同 id 7 日冷却，传说档全存档限一次 ----
export type EncounterTier = 'common' | 'special' | 'legendary'

export const ENCOUNTER_P = { common: 0.1, special: 0.04, legendary: 0.01 } as const
export const ENCOUNTER_COOLDOWN = 7 // 特殊/传说档同 id 冷却（游戏日，兑现时起算）

export interface EncounterDef {
  id: EncounterId
  name: string
  tier: EncounterTier
  desc: string // 兑现日志正文（效果口径，与事件 desc 同风格）
  hint?: string // 伏笔文案（仅特殊/传说档）：前一日「明日预告」位展示，预告=必然
  effect: EventEffect
}

export const ENCOUNTERS: EncounterDef[] = [
  { id: 'sparrowGuide', name: '灵雀引路', tier: 'common', desc: '仓库随机灵草 +2 株', effect: { kind: 'inventory', delta: 2 } },
  { id: 'stoneVein', name: '灵石矿脉', tier: 'common', desc: '灵石 +15', effect: { kind: 'resource', resource: 'stones', amount: 15 } },
  { id: 'wandererTrade', name: '散修易货', tier: 'common', desc: '以随机灵草一株易得另一株', effect: { kind: 'bundle', effects: [{ kind: 'inventory', delta: -1 }, { kind: 'inventory', delta: 1 }] } },
  { id: 'hermitSeeds', name: '神秘修士赠种', tier: 'special', desc: '赠当前境界可种最高档种子 ×2', hint: '山道尽头似有人影伫立，袖间隐有种子清香', effect: { kind: 'seed', herb: 'topRealm', amount: 2 } },
  { id: 'fieldMutation', name: '灵田异变', tier: 'special', desc: '当茬保底变异，无合适灵植时获得种子', hint: '夜里田垄灵光隐隐，似有异变将生', effect: { kind: 'mutation' } },
  { id: 'youngBeast', name: '救助幼兽', tier: 'special', desc: '修为 +5、心得 +5', hint: '后山传来微弱哀鸣。一只白耳小鹿被荆棘缠住，颈间的铜铃沾满了泥。', effect: { kind: 'bundle', effects: [{ kind: 'cultivation', amount: 5 }, { kind: 'resource', resource: 'insight', amount: 5 }] } },
  { id: 'buriedCache', name: '掘得遗藏', tier: 'special', desc: '灵石 +30', hint: '整理田埯时挖到一角残破图卷', effect: { kind: 'resource', resource: 'stones', amount: 30 } },
  { id: 'masterCave', name: '祖师遗府', tier: 'legendary', desc: '修为 +25、心得 +15', hint: '梦中似有钟声自云雾深处传来', effect: { kind: 'bundle', effects: [{ kind: 'cultivation', amount: 25 }, { kind: 'resource', resource: 'insight', amount: 15 }] } },
  { id: 'ancientSpring', name: '上古灵泉', tier: 'legendary', desc: '全田生长 +3 天', hint: '井底灵光大涨，泉眼隐隐轰鸣', effect: { kind: 'growth', delta: 3 } },
]

export const ENCOUNTER_BY_ID = Object.fromEntries(ENCOUNTERS.map((e) => [e.id, e])) as Record<EncounterId, EncounterDef>

// ---- 入定挂起抉择（DES-LINGZHIJI-ECHOICE-001，随存档 v10）：特殊/传说档在入定中挂起，
// 出关后弹二选一卡。存档只存机缘编号，具体目标与保底选项由 encounterOptions 按田况派生。
// 挂起上限 1：已挂起时后续特殊档照常自动结算（第二个不挂，REQ §4 既定口径） ----
export interface EncounterChoiceOption {
  label: string // 选项标题（按钮）
  text: string // 收益描述（正文）
  effect: EventEffect
}

export type ChoiceEncounterId = 'hermitSeeds' | 'fieldMutation' | 'youngBeast' | 'buriedCache' | 'masterCave' | 'ancientSpring'

export const ENCOUNTER_CHOICES: Record<ChoiceEncounterId, [EncounterChoiceOption, EncounterChoiceOption]> = {
  hermitSeeds: [
    { label: '收下赠种', text: '当前境界可种最高档种子 ×2', effect: { kind: 'seed', herb: 'topRealm', amount: 2 } },
    { label: '改要盘缠', text: '灵石 +25', effect: { kind: 'resource', resource: 'stones', amount: 25 } },
  ],
  fieldMutation: [
    { label: '引异变入田', text: '当茬收获必出变异', effect: { kind: 'mutation' } },
    { label: '稳住灵田', text: '当茬基础产量 +2', effect: { kind: 'yield', delta: 2 } },
  ],
  youngBeast: [
    { label: '救治幼兽', text: '修为 +5、心得 +5', effect: { kind: 'bundle', effects: [{ kind: 'cultivation', amount: 5 }, { kind: 'resource', resource: 'insight', amount: 5 }] } },
    { label: '索取谢礼', text: '灵石 +18', effect: { kind: 'resource', resource: 'stones', amount: 18 } },
  ],
  buriedCache: [
    { label: '独占遗藏', text: '灵石 +30', effect: { kind: 'resource', resource: 'stones', amount: 30 } },
    { label: '上缴宗门', text: '贡献 +12', effect: { kind: 'resource', resource: 'contribution', amount: 12 } },
  ],
  masterCave: [
    { label: '参悟遗刻', text: '修为 +25', effect: { kind: 'cultivation', amount: 25 } },
    { label: '搬空宝藏', text: '心得 +22、灵石 +15', effect: { kind: 'bundle', effects: [{ kind: 'resource', resource: 'insight', amount: 22 }, { kind: 'resource', resource: 'stones', amount: 15 }] } },
  ],
  ancientSpring: [
    { label: '引泉入田', text: '全部生长中田生长 +3 天', effect: { kind: 'growth', delta: 3 } },
    { label: '汲泉修炼', text: '修为 +18', effect: { kind: 'cultivation', amount: 18 } },
  ],
}

export const CHOICE_ENCOUNTER_IDS = Object.keys(ENCOUNTER_CHOICES) as ChoiceEncounterId[]

// 稀有变异（herb-codex.md §3.2，T56）：收获时逐株独立判定概率；灵田异变奇遇保底至少 1 株
export const MUTATION_RATE = 0.03
export const FIRST_MUTATION_AT = 30

// 异株只在首次收获变异时揭晓。沿用图鉴计数，不在仓库或存档另分品类。
export const MUTATIONS: Record<HerbId, { name: string; note: string }> = {
  qingling: { name: '听风青', note: '山谷无风时，叶尖仍朝着你的呼吸轻轻摆动。' },
  ninglu: { name: '倒悬珠', note: '露珠从草根向上滚，在花心攒成一颗小月亮。' },
  ziyun: { name: '小云海', note: '拨开芝盖，竟有一群蚁大的白鹤飞过。' },
  chisui: { name: '赤脉参', note: '掌心捂热参根，细红的纹路便跟着心跳明灭。' },
  longxue: { name: '潜鳞藤', note: '每逢落雨，藤上便多出一片朝向深潭的鳞。' },
  jiuye: { name: '镜中莲', note: '数来只有九瓣，水里的倒影却开了第十瓣。' },
  yuejian: { name: '逐月蔓', note: '昨夜忘了关窗，清晨藤梢已绕过半间书房。' },
  xuexin: { name: '藏冬兰', note: '盛夏剥开一片花苞，里面还飘着去年的雪。' },
  jinling: { name: '回音铃', note: '轻叩一声，沿着山路走出百步才听见回响。' },
  xuanshen: { name: '墨衣参', note: '参须蘸水，在砚台边悄悄写了一个春字。' },
  zhuguo: { name: '双日果', note: '果核一分为二，一半迎朝阳，一半追晚霞。' },
  bisui: { name: '雨笛竹', note: '竹节天生七孔，一场骤雨便能奏完一曲。' },
  youming: { name: '引路灯', note: '归山迟了，花影先你一步照亮石阶。' },
  tianxin: { name: '无波莲', note: '落雨千点，唯独莲心那一寸水面纹丝不动。' },
  zijinhu: { name: '藏星葫', note: '摘下葫芦轻轻一晃，瓶口漏出一线银河。' },
  xiaoguang: { name: '长明芯', note: '熄灯后翻开图鉴，夹着花瓣的那页依然亮着。' },
  shuangyue: { name: '缺月霜', note: '叶缘的薄霜随月盈亏，朔夜只剩一点银光。' },
  xuelu: { name: '丹砂泪', note: '红露滴到纸上，晕成一枚小小的梅花印。' },
  tianxi: { name: '四时息', note: '一呼一吸之间，四片叶子依次走过春夏秋冬。' },
  chilong: { name: '衔火龙', note: '果壳裂开时，一缕小龙模样的暖烟钻进袖口。' },
}
export const STORY_COST = { stones: 1000, insight: 50, contribution: 30 }
export const STORY_EXP = 80
export const LETTER_COST = { stones: 200, insight: 8 }
export const LETTER_QI = 4
export const FAIR_COST = { first: 1200, repeat: 1600, newTheme: 2200 }
export const FAIR_DEW = 8
// 每篇记在第一种杂交草的图鉴下，后三种为它的两种父本和一位山中邻居。
export const MUTATION_STORIES: { art: StoryArt; perk: string; herbs: [HerbId, HerbId, HerbId, HerbId]; title: string; text: string }[] = [
  {
    art: 'night', perk: '每日吐纳多得 1 灵气',
    herbs: ['xiaoguang', 'youming', 'jinling', 'xuanshen'], title: '夜读',
    text: '长明芯亮到三更，墨衣参在书角写了个「春」字。引路灯一盏盏亮下山去。等回音铃的声音绕山回来，窗前的积雪里，已经探出了一点青。',
  },
  {
    art: 'moon', perk: '累计加速每 3 天聚 2 灵气',
    herbs: ['shuangyue', 'yuejian', 'xuexin', 'jiuye'], title: '借月',
    text: '朔夜，缺月霜只余一线光。逐月蔓把藏冬兰里的雪一捧捧运到池边，捏了个圆月亮。天亮雪化了，镜中莲的第十瓣还托着它。',
  },
  {
    art: 'crane', perk: '委托返种，杂交草返父本种子',
    herbs: ['xuelu', 'chisui', 'ninglu', 'ziyun'], title: '鹤信',
    text: '你蘸着丹砂泪写了封信，托小云海里的白鹤送去。赤脉参跳了七下，鹤便回来了。它衔着一颗倒悬珠，珠里有人对你挥手。',
  },
  {
    art: 'seasons', perk: '反季播种免减产，不算当令',
    herbs: ['tianxi', 'tianxin', 'qingling', 'bisui'], title: '窗前四季',
    text: '听风青朝窗内低了低头，你便吹响雨笛竹。一曲未尽，四时息已换了四回叶色。只有无波莲心上那滴雨，稳稳映着吹笛的人。',
  },
  {
    art: 'river', perk: '相融多得 1 枚杂交种子',
    herbs: ['chilong', 'longxue', 'zhuguo', 'zijinhu'], title: '银河渡',
    text: '衔火龙在袖中睡醒，顺着潜鳞藤一路爬高。你拔开藏星葫的塞子，它一下钻进银河。次日掰开双日果，两枚果核都留着小小的爪印。',
  },
]

// 吐纳灵光一闪（T61 趣味走查 P1-c）：额外 +1 修为的概率
export const TUNA_INSPIRED_CHANCE = 0.15

// 坊市珍品架（T61 趣味走查 P0-a 轻量版，T64）：灵石高频消耗端——中价策略道具，每种每日限用一次
// （效果日限天然防囤积：聚灵符=明日灌注翻倍同灵泉事件；润土符=全田缺水计数清零并视同当日浇灌）
export const CHARMS = {
  infusion: { name: '聚灵符', price: 80, desc: '明日灌注效果翻倍（与灵泉不叠加）' },
  moisten: { name: '润土符', price: 60, desc: '全田缺水计数清零，今日视同已浇灌' },
} as const
export type CharmKind = keyof typeof CHARMS

// ---- 市场事件（market-events.md §3.1，随存档 v8）：月初抽 1 个持续整月、15 日预掷下月（预告=必然）。
// 行情只动卖出价；种子买入、委托奖励（生成时按表价快照）、定额折算（表价 ÷4）均不受影响。
// 系数为初版建议值，sim 500 局验证后定稿 ----
export interface MarketEventDef {
  id: MarketEventId
  name: string
  desc: string // 月初公告正文
  rumor: string // 15 日预告文案（坊市风声，真话）
  target: HerbId[] | 'seasonal' | 'topRealm' | '*' // 定向草：点名 / 当季适播 / 境界内最高档 / 全部（结算期解析）
  mult: number // 卖价系数
}

export const MARKET_EVENTS: MarketEventDef[] = [
  { id: 'alchemyFair', name: '炼丹大会', desc: '各家丹坊抢购主药', rumor: '坊市风声：下月丹坊云集，凝露花行情看涨', target: ['ninglu'], mult: 1.8 },
  { id: 'sectPurchase', name: '宗门采购', desc: '宗门例行收购灵草', rumor: '坊市风声：下月宗门采购将至，青灵草走俏', target: ['qingling'], mult: 1.6 },
  { id: 'rainySeason', name: '灵雨季节', desc: '野外灵草丰收，供应增加', rumor: '坊市风声：下月灵雨频仍，当季灵草恐供过于求', target: 'seasonal', mult: 0.75 },
  { id: 'secretRealm', name: '秘境开启', desc: '探秘者采购护身灵植', rumor: '坊市风声：下月秘境将启，高阶灵植需求大增', target: 'topRealm', mult: 1.8 },
  { id: 'offSeason', name: '坊市淡季', desc: '行情冷清，买家观望', rumor: '坊市风声：下月行情恐冷清，宜早做打算', target: '*', mult: 0.85 },
]

export const MARKET_EVENT_BY_ID = Object.fromEntries(MARKET_EVENTS.map((e) => [e.id, e])) as Record<MarketEventId, MarketEventDef>

// ---- 炼丹坊（DES-LINGZHIJI-ALCHEMY-001，随存档 v10）：灵草+灵石+灵气→丹药→修为/心得的第二条转化线。
// 5 丹方跨境界组合（材料刻意跨草接力，制造「种什么」的规划决策）；炉位全局 1 个、成丹即服不入库存。
// 数值原则：丹药修为效率略高于「卖草买残卷」（价值倍增来源），sim 校准筑基提速 ≤10% 为硬性验收。
// 天心丹开炼门=筑基（T67 校准 T66 走查③）：练气九层修为 410~520 浮动而筑基线 520，任何正数丹效都可能单丹跨过终局，
// 只能以门控收正为「筑基后长线内容」；+320 待二期境界阈值出来再定档 ----
export type ElixirId = 'juqi' | 'ningshen' | 'peiyuan' | 'longxue' | 'tianxin'

export interface ElixirDef {
  id: ElixirId
  name: string
  realm: number // 开炼境界下标
  herbs: Partial<Record<HerbId, number>> // 材料灵草与株数
  stones: number // 灵石消耗
  qi: number // 灵气消耗
  days: number // 炼制天数（doneDay = 开炼日 + days；入定批量推进 s.day 天然使成丹相对提前）
  effect: { kind: 'cultivation' | 'insight'; amount: number } // 成丹即服：修为走 gainCultivation 统一口
}

export const ELIXIRS: ElixirDef[] = [
  { id: 'juqi', name: '聚气丹', realm: 0, herbs: { qingling: 5 }, stones: 10, qi: 1, days: 3, effect: { kind: 'cultivation', amount: 10 } },
  { id: 'ningshen', name: '凝神丹', realm: 2, herbs: { ninglu: 3, ziyun: 1 }, stones: 30, qi: 1, days: 4, effect: { kind: 'insight', amount: 25 } },
  { id: 'peiyuan', name: '培元丹', realm: 4, herbs: { jinling: 2, xuanshen: 2 }, stones: 60, qi: 2, days: 5, effect: { kind: 'cultivation', amount: 60 } },
  { id: 'longxue', name: '龙血丹', realm: 6, herbs: { bisui: 2, youming: 2, longxue: 1 }, stones: 120, qi: 2, days: 6, effect: { kind: 'cultivation', amount: 150 } },
  { id: 'tianxin', name: '天心丹', realm: 9, herbs: { tianxin: 2, zijinhu: 1 }, stones: 200, qi: 3, days: 7, effect: { kind: 'cultivation', amount: 320 } },
]

export const ELIXIR_BY_ID = Object.fromEntries(ELIXIRS.map((e) => [e.id, e])) as Record<ElixirId, ElixirDef>

// ---- 筑基渡劫（DES-LINGZHIJI-TRIBULATION-001，随存档 v12）：修为 520 后天劫拦截。
// 9 道拼写题限时作答，错/超时熄 1 盏心灯，3 盏全灭失败；全对 = 金身加发随机杂交种子 ×1 ----
export const TRIB_QUESTIONS = 9 // 劫雷数（题数）
export const TRIB_HEARTS = 3 // 心灯数（容错上限）
export const TRIB_SECONDS = 20 // 每题限时（秒；UI 倒计时用，不入档）

// 明日预告池（time-decouple.md §3.6）：行情 / 灵潮 / 天象 / 后山四类氛围钩子；
// 首版纯文案不绑定真实事件触发（预告 ≠ 必然发生），由 drawTomorrowHint 按 rngState 确定性抽取
export const TOMORROW_HINTS: string[] = [
  '灵潮低语：今夜灵气涨落未定，明日方知',
  '天象：月朗星稀，夜里或有灵露凝结',
  '天象：云聚风起，明日或有一场灵雨',
  '后山隐有异象：似乎有野生灵植将熟',
  '后山传来淡淡药香，长老说是吉兆',
  '护山阵法微微发烫，明日波动难免',
  '灵雀成群掠过田垄，偷食的心思又活了',
  '井水映出微光，明日灌溉或事半功倍',
]

export const SCROLL_PRICE = 120
export const SCROLL_INSIGHT = 30
export const SEED_DISCOUNT_REALM = 5 // 练气六层起种子 9 折
export const REDEEM_COST = 100
export const QUOTA_FAIL_CONTRIBUTION = 20
export const QUOTA_FAIL_STONES = 10

// 灵植堂委托（cultivation-commissions.md §4，随存档 v6）：第 2 月起每月初 2 份、目标 ≈6 株当量（±1 株）；
// 奖励 = L2 持平档（commission-sim 500 局结论：不破坏定额达成率与筑基节奏，T39.md 数值前置）——
// 机会成本按交付草的坊市市值计：灵石/心得 1:1、贡献折半（贡献日收入约为灵石一半的稀缺度）、种子固定枚数
export const COMMISSION_OFFERS = 2
export const COMMISSION_QUOTA_EQUIV = 6
export const COMMISSION_SEED_REWARD = 2

// 闭关纳灵（T54 实玩修复，time-decouple.md §3.7）：入定累计每满 3 天聚灵一次（上限截断）。
// 动机：灵气来源锚现实日（任务堂），连玩玩家入定快进后无灵气补种 → session 死局（T43 实玩发现 #2）
export const MEDITATE_QI_EVERY = 3

// 现实日锚（real-day.md §3.7，PRD §12 同步）：晨露 / 道心连胜数值入口；
// 地力透支常量已随 T49 时间解耦删除（事件率恒 0.3、收获修为不减半）
export const DAY_CUT_HOUR = 4 // 日切凌晨 4 点（照顾夜猫子，4 点前算前一现实日）
export const MORNING_GIFT = { stones: 8, insight: 5 } // 晨露礼包（不碰灵气，避开上限溢出口径）
export const STREAK_MILESTONES = [7, 30, 100, 365] // 道心里程碑天数
export const MILESTONE_REWARD: Record<number, number> = { 7: 30, 30: 80, 100: 200, 365: 888 } // 里程碑灵石奖励
export const MILESTONE_TITLES: Record<number, string> = { 7: '初萌道心', 30: '渐入佳境', 100: '道心弥坚', 365: '大道可期' } // 称号不存档，由已达成最高里程碑派生
export const FREEZE_CAP = 2 // 护道符上限
export const FREEZE_GRANT_EVERY = 7 // 每累计 7 次打卡自动 +1 护道符
export const STREAK_HISTORY_MAX = 370 // 打卡历史环形保留条数（日历热力图数据源）

// 开局家当（PRD §3）
export const INITIAL = {
  qi: 1,
  stones: 50,
  fields: 3,
  seeds: {
    qingling: 3, ninglu: 0, ziyun: 0, chisui: 0, longxue: 0, jiuye: 0,
    yuejian: 0, xuexin: 0, jinling: 0, xuanshen: 0, zhuguo: 0, bisui: 0, youming: 0, tianxin: 0, zijinhu: 0,
    xiaoguang: 0, shuangyue: 0, xuelu: 0, tianxi: 0, chilong: 0,
  } as Record<HerbId, number>,
}
