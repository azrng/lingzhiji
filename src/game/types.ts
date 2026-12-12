// 灵植记 · 核心类型定义（CON-LINGZHIJI-SAVE-001 落地点，契约草案落地后为唯一事实来源）

export type LibId = 'cet4' | 'cet6'
// 丹方 id 由 constants.ELIXIRS 白名单定义（炼丹坊，随存档 v10）；此处 type-only 前向引用
export type ElixirId = import('./constants').ElixirId
export type FairId = import('./storyLetters').FairId
export type CharacterId = 'junior-sister' | 'senior-brother' | 'senior-sister' | 'sweeping-monk' | 'junior-brother' | 'eldest-brother' | 'bookworm' | 'old-herbalist'

export type HerbId =
  | 'qingling' | 'ninglu' | 'ziyun' | 'chisui' | 'longxue' | 'jiuye'
  | 'yuejian' | 'xuexin' | 'jinling' | 'xuanshen' | 'zhuguo'
  | 'bisui' | 'youming' | 'tianxin' | 'zijinhu'
  | 'xiaoguang' | 'shuangyue' | 'xuelu' | 'tianxi' | 'chilong'

// 物候三季（farming-depth.md §3.4）：6 月一循环，每季 2 月
export type Season = 'sprout' | 'grow' | 'store'

export interface Herb {
  id: HerbId
  name: string
  price: number // 种子价（灵石）
  realm: number // 种植境界下标（0 = 练气一层）
  qi: number // 播种灵气
  days: number // 基础生长期
  yield: number // 基础收获（株）
  sell: number // 售价/株
  exp: number // 修为/株
  seasons: Season[] // 适播季（空 + allSeason = 全季灵韵）
  // 特质（farming-depth.md §3.1，全部可选、互不冲突）
  nitrogen?: boolean // 固氮：收获后地力 +1（与连作 −1 相抵）
  wet?: boolean // 喜湿：免疫缺水累计与减产
  shade?: boolean // 喜阴：相邻高秆田时当茬产量 +1
  insectWard?: boolean // 驱虫：相邻田免疫虫害事件减产
  deepRoot?: boolean // 深根：连作地力消耗减半（−1 → 0）
  allSeason?: boolean // 灵韵：不适季惩罚也不吃适季加成
  hybrid?: boolean // 杂交种只通过相融获得
  emoji?: string // 扩容新草素材未到位时的兜底徽记（T56，前 6 种走 3×2 素材图集）
}

export type FieldStatus = 'empty' | 'growing' | 'mature' | 'confiscated'

export interface Field {
  id: number
  status: FieldStatus
  fertility: number // 地力三档：0 贫瘠 / 1 常沃 / 2 肥沃（farming-depth.md §3.2，随存档 v3）
  lastCrop?: HerbId // 上茬作物（连作判定；收获时更新，田属性不随清茬重置）
  herb?: HerbId
  progress?: number // 生长进度（天）
  shadeBoost?: boolean // 播种时已计入的遮阴加成，邻田换茬不改变本茬产量
  curYield?: number // 当茬当前产量
  dry?: number // 连续缺水天数
  halved?: boolean // 本茬是否已因缺水减产
  mutationGuaranteed?: boolean // 灵田异变或筑基后应季换种，当茬收获必出变异，换茬清除
  refundSeed?: HerbId // 被收回时退还的种子
}

export type LogKind = 'event' | 'action' | 'settle' | 'breakthrough'

export interface LogEntry {
  day: number
  kind: LogKind
  evPos?: [number, number] // 事件图标在对应素材图集中的位置
  evSheet?: 'event-icons-sheet-extra.webp' // 未设置时沿用原 5×2 事件图集
  icon?: string
  title: string
  text: string
  neg?: boolean // 负面事件标记（toast 用红色）
}

// 题型（srs-audio.md §3.4，随存档 v4）：认词为默认，其余按学习场次解锁
export type QuestionKind = 'w2c' | 'c2w' | 'listen' | 'spell'

export interface QuizQuestion {
  word: string // 原词（展示用）
  meaning: string // 正确释义
  from: 'new' | 'review'
  opts: string[] // 4 选 1 选项（w2c=释义组，c2w/listen=单词组）；spell 题恒为空数组
  kind: QuestionKind // 题型：决定题面渲染与作答校验方式
}

export type QuizPhase = 'learning' | 'testing' | 'result'

export interface QuizSession {
  mode: 'lesson' | 'review'
  lib: LibId
  questions: QuizQuestion[]
  idx: number
  answers: (string | null)[]
  phase: QuizPhase
  hints: (string | null)[] // 逐题提示标记（v14）：null 未用；选择题=被排除的错误选项文本（刷新后仍排除同一项）；spell=''（已用，首字母由 UI 现算不入档）
}

// FSRS 复习卡（srs-audio.md §3.1，随存档 v4）：只序列化调度所需字段，
// ts-fsrs Card 其余字段由 srs.toCard 按「现实日索引」重建；未出现的词不建卡 = new 态
export interface FsrsCardLite {
  due: number // 到期现实日索引（due <= realDay.today 即到期）
  stability: number
  difficulty: number
  state: number // ts-fsrs State：0 new / 1 learning / 2 review / 3 relearning
  lapses: number // 遗忘次数（答错 Again 的累计）
  last: number // 最近复习的现实日索引（elapsed_days 计算依据）
}

export interface LibStat {
  attempts: number
  distinctWords: string[] // 在该库作答过的不同单词（归一化），distinct 由长度得出
  firstCorrect: { hit: number; total: number } // 首次作答正确率（按词首次计入统计时）
  reviewCorrect: { hit: number; total: number } // 错词重现答对比例
  sessions: number
  wrongQueue: string[] // v3 遗留字段，v4 起恒空（复习调度改由 learning.cards 承担）
}

export interface Learning {
  currentLib: LibId
  seenMap: Record<string, number> // 归一化词 → 最近作答游戏日（跨库共享，作答统计口径保留）
  libs: Record<LibId, LibStat>
  cards: Record<string, FsrsCardLite> // 归一化词 → FSRS 复习卡（跨库共享，M2 v4）
}

export interface MonthRecord {
  month: number
  paid: boolean
  detail: string
}

// 灵植堂委托（cultivation-commissions.md §3.2/§3.3，随存档 v6）：月初刷新选项、
// 每月最多接 1 份、活跃跨月保留；奖励只用既有资源与种子
export type CommissionReward =
  | { kind: 'dew'; amount: number; fair: FairId; month: number } // 花会锁定主题，按交付时的余量补满灵露
  | { kind: 'qi'; amount: number; art: StoryArt; month: number } // 山中来信，接取时锁定原月份
  | { kind: 'stones'; amount: number }
  | { kind: 'contribution'; amount: number }
  | { kind: 'insight'; amount: number }
  | { kind: 'seed'; herb: HerbId; amount: number }

export interface CommissionOffer {
  id: string
  herb: HerbId
  count: number // 要求交付数量（株）
  extra?: { herb: HerbId; count: number } // 组合委托的第二种灵草；旧档无此字段
  reward: CommissionReward
}

export interface CommissionsState {
  offers: CommissionOffer[] // 本月选项（月初刷新；首月与迁移档为空，下月初生成）
  acceptedThisMonth: boolean // 本月接取资格已用（接取后含交付/放弃两种去向）
  active: CommissionOffer | null // 活跃委托（跨月保留，不随选项刷新被覆盖）
}

// 奇遇（encounters.md §3.5，随存档 v7）：三档机缘的持久状态——预掷入队、冷却、传说限次
export type EncounterId =
  | 'sparrowGuide' // 灵雀引路（普通）
  | 'stoneVein' // 灵石矿脉（普通）
  | 'wandererTrade' // 散修易货（普通）
  | 'hermitSeeds' // 神秘修士赠种（特殊）
  | 'fieldMutation' // 灵田异变（特殊）
  | 'youngBeast' // 救助幼兽（特殊）
  | 'buriedCache' // 掘得遗藏（特殊）
  | 'masterCave' // 祖师遗府（传说）
  | 'ancientSpring' // 上古灵泉（传说）

// 幼兽的相遇经历只在奇遇兑现时推进。待决或暂时搁下时保留原分支。
export const BEAST_PATHS = ['unmet', 'cared', 'paid', 'bamboo', 'brook', 'home'] as const
export type BeastPath = typeof BEAST_PATHS[number]

export interface EncounterState {
  beastPath: BeastPath
  queued: EncounterId | null // 明日待兑现（预掷入队是「预告必兑现」的留痕；含普通档）
  cooldowns: Partial<Record<EncounterId, number>> // 特殊/传说档可再次触发日（兑现时置 day+冷却）
  seenOnce: EncounterId[] // 传说档已触发记录（全存档限一次）
  pendingChoice: EncounterId | null // 入定中挂起的特殊/传说机缘（v10）：出关后弹二选一卡；只存 id，选项运行时查表
}

// 市场事件（market-events.md §3.2，随存档 v8）：月初生效、15 日预掷下月的月度行情
export type MarketEventId = 'alchemyFair' | 'sectPurchase' | 'rainySeason' | 'secretRealm' | 'offSeason'

export interface MarketState {
  current: MarketEventId | null // 当月事件（null = 未生效：首月/旧档月中导入）
  next: MarketEventId | null // 15 日预掷的下月事件（预告=必然的留痕；月初兑现后清空）
}

// 灵植图鉴（herb-codex.md §3.3，随存档 v9）：收集凭证——解锁口径「获得过」（任何库存入账），
// harvested 只计收获入账，mutants 为累计变异株数
export interface CodexEntry {
  unlocked: boolean
  harvested: number
  mutants: number
}

// 炼丹坊（DES-LINGZHIJI-ALCHEMY-001，随存档 v10）：全局唯一炉位——null = 空闲；
// 占用期间记录丹方与成丹日（doneDay = 开炼日 + 丹方天数，领取时比对，不入库存丹药）
export interface AlchemyState {
  brewing: { recipe: ElixirId; doneDay: number } | null
}

// 筑基渡劫（DES-LINGZHIJI-TRIBULATION-001，随存档 v12）：修为 520 后天劫拦截——
// 雷云压顶（pending）才可开劫，渡过（done）才升筑基；会话入档跨刷新恢复
export interface TribSession {
  questions: QuizQuestion[] // 恒 9 道 spell 题（opts 空数组）
  idx: number // 当前题下标 0-8
  answers: (string | null)[] // 玩家输入原文；null = 未答，'' = 超时
  hearts: number // 心灯余量 3→0（0 即失败，会话随之清空）
}

export interface TribulationState {
  status: 'none' | 'pending' | 'done' // none = 未达标 / pending = 雷云压顶 / done = 已渡
  session: TribSession | null // 渡劫进行中的会话（入档，跨刷新恢复）
  attempts: number // 失败/作废累计（成绩单「第 N 次渡劫」= attempts + 1）
  best: number // 历史最佳击散数（0-9；best === 9 即金身）
}

export interface Resources {
  stones: number
  contribution: number
  qi: number
  insight: number
}

// 现实日锚（real-day.md §3.2，随存档 v2）：索引由 clock.realDayIndex 派生，日切凌晨 4 点。
// 地力透支 gamesToday 字段已随 T49 时间解耦删除（v5 迁移清理）
export interface RealDayState {
  today: number // 最近一次同步的现实日索引（开局 = 创建当日）
}

// 道心连胜（real-day.md §3.4，随存档 v2）
export interface StreakState {
  count: number // 当前道心连胜（现实日）
  best: number // 历史最高
  lastCheckinDay: number // 最近打卡的现实日索引（= 今天则已打卡）；-1 表示从未打卡
  checkins: number // 累计打卡次数（护道符发放依据）
  freezes: number // 护道符余量（0-2）
  milestoneDays?: number[] // 里程碑实际发放的现实日索引，旧档可能不完整
  milestones: number[] // 已发放的里程碑天数（7/30/100/365，防重复）
  history: number[] // 打卡现实日索引（升序，环形保留最近 370 条，日历热力图数据源）
}

export interface GameState {
  characterId?: CharacterId // 旧存档没有该字段，继续显示原有弟子形象
  day: number // 从 1 起算；月份派生计算
  phase: 'day' | 'quota' // 白天 / 月末定额结算交互中
  ap: number
  wateredToday: boolean
  tunaUsedToday: boolean
  meditationDays: number // 距上次聚灵已累计的加速天数，普通日不计入
  pendingTomorrow: {
    infusionDouble?: boolean // 上次日终已结算的灌注翻倍，持续到本次日终
    infusionCharm?: boolean // 今天已购买，日终才转成翻倍效果
  }
  resources: Resources
  cultivation: number // 累计修为，只增不减
  realm: number // 0-8 练气一至九层，9 筑基
  gongfa: number // 1-5
  storyArts: StoryArt[] // 已主动参悟的图鉴篇目，按参悟顺序保存
  letterDew: number // 播种时自动催长，首场花会将容量从四滴提升至八滴
  storyFairs: FairId[] // 首次举办的花会，重办不重复收录
  storyReplies: StoryArt[] // 山中回信按送达顺序记录，每篇两封
  fields: Field[]
  seeds: Record<HerbId, number>
  inventory: Record<HerbId, number>
  commissions: CommissionsState // 灵植堂委托（v6）：选项/资格/活跃三类持久状态
  encounter: EncounterState // 奇遇（v7）：预掷入队/冷却/传说限次三类持久状态
  market: MarketState // 市场事件（v8）：当月生效 + 15 日预掷的下月事件
  codex: Record<HerbId, CodexEntry> // 灵植图鉴（v9）：解锁/收获计数/变异计数
  alchemy: AlchemyState // 炼丹坊（v10）：全局炉位状态
  tribulation: TribulationState // 筑基渡劫（v12）：天劫状态/会话/尝试记录
  quizDaily: { done: boolean; hintsUsedToday: number; session: QuizSession | null }
  learning: Learning
  realDay: RealDayState
  streak: StreakState
  month: { unpaidStreak: number; ledger: MonthRecord[] }
  milestoneShown: boolean
  tutorialDone: boolean
  firstJourney: { dismissed: boolean; harvested: boolean } // 首轮引导（v13）
  log: LogEntry[] // 新条目在前，环形保留 50 条
  rngState: number // mulberry32 内部状态，随档保存保证可复现
}

export type ReasonCode =
  | 'REALM_LOCKED'
  | 'NO_QI'
  | 'NO_SEED'
  | 'NOT_EMPTY'
  | 'NO_AP'
  | 'NOT_MATURE'
  | 'NO_CROP'
  | 'FIELD_LIMIT'
  | 'HAS_CONFISCATED'
  | 'NO_CONTRIBUTION'
  | 'NO_INSIGHT'
  | 'NO_STONES'
  | 'NO_HERB'
  | 'ALREADY_DONE'
  | 'NO_HINTS' // 今日答题提示已用完（任务堂提示，v14）
  | 'EXCEEDS_MONTH' // 入定跨度越过当月末（月末定额是唯一中断点）
  | 'LIBRARY_INSUFFICIENT'
  | 'NO_DUE_WORDS'
  | 'REVIEW_UNAVAILABLE'
  | 'NOT_ENOUGH_QUOTA'
  | 'NOT_ELIGIBLE'
  | 'INVALID_TARGET'
  | 'MAX_GONGFA'
  | 'TRIB_NOT_PENDING' // 雷云未至：修为未圆满或已渡劫完成
  | 'TRIB_IN_PROGRESS' // 渡劫会话进行中
  | 'TRIB_NOT_IN_SESSION' // 没有进行中的渡劫会话
  | 'INVALID_PHASE' // 阶段不符（渡劫开劫要求白天非月末）
  | 'NO_SAVE'
  | 'BAD_BASE64'
  | 'BAD_JSON'
  | 'BAD_VERSION'
  | 'BAD_SHAPE'

export interface ActionResult {
  ok: boolean
  state?: GameState
  reason?: ReasonCode
}

export type StoryArt = 'night' | 'moon' | 'crane' | 'seasons' | 'river'

export type GameAction =
  | { type: 'PLANT'; fieldId: number; herb: HerbId }
  | { type: 'WATER' }
  | { type: 'HARVEST'; fieldId: number }
  | { type: 'IRRIGATE' }
  | { type: 'TUNA' }
  | { type: 'RECLAIM'; fieldId: number }
  | { type: 'RECLAIM_LAND' }
  | { type: 'BUY_SEED'; herb: HerbId }
  | { type: 'BUY_SCROLL' }
  | { type: 'BUY_CHARM'; kind: 'infusion' | 'moisten' } // 珍品架符箓（T64）：灵石消耗端，效果日限
  | { type: 'SELL_HERB'; herb: HerbId; count: number }
  | { type: 'EMERGENCY_SEED' }
  | { type: 'GONGFA_UP' }
  | { type: 'STUDY_STORY'; art: StoryArt }
  | { type: 'QUIZ_BEGIN' }
  | { type: 'QUIZ_REVIEW_BEGIN'; lib: LibId }
  | { type: 'QUIZ_LEARNED' }
  | { type: 'QUIZ_ANSWER'; choice: string }
  | { type: 'QUIZ_NEXT' }
  | { type: 'QUIZ_CONFIRM' }
  | { type: 'QUIZ_HINT' }
  | { type: 'QUIZ_SET_LIB'; lib: LibId }
  | { type: 'END_DAY' }
  | { type: 'MEDITATE'; days: number } // 入定：逐日批量跑 endDay 管线，月末自动出关（time-decouple.md §3.1）
  | { type: 'MILESTONE_SHOWN' } // 筑基结算成绩单已展示（一次性标记）
  | { type: 'TUTORIAL_DONE'; skipJourney?: boolean } // 新手说明完成；跳过时一并关闭首轮引导
  | { type: 'JOURNEY_DISMISS' } // 关闭首轮引导
  | { type: 'DEBUG_CULTIVATE'; amount: number } // 调试：修为入账（走突破检查，仅 ?debug=1 使用）
  | { type: 'QUOTA_RESOLVE'; pay: boolean; plan: Partial<Record<HerbId, number>> }
  | { type: 'COMMISSION_ACCEPT'; offerId: string } // 灵植堂委托：接取（0 AP，每月最多 1 份）
  | { type: 'COMMISSION_DELIVER' } // 灵植堂委托：交付活跃委托（库存不足零副作用）
  | { type: 'COMMISSION_ABANDON' } // 灵植堂委托：放弃活跃委托（无惩罚，当月资格不退还）
  | { type: 'ALCHEMY_BREW'; recipe: ElixirId } // 炼丹坊：开炼（0 AP，一次性扣材料/灵石/灵气，占炉位）
  | { type: 'ALCHEMY_COLLECT' } // 炼丹坊：领取成丹（成丹即服：修为/心得直接生效，炉位释放）
  | { type: 'ENCOUNTER_CHOOSE'; option: 0 | 1 } // 入定挂起抉择：结算挂起机缘的选中选项（冷却/限次在选择时置位）
  | { type: 'TRIB_START' } // 渡劫开劫：pending → 抽 9 题建会话（0 AP；quota 期拒开）
  | { type: 'TRIB_ANSWER'; choice: string } // 渡劫提交当前题：判分 → FSRS → 心灯/推进/结算
  | { type: 'TRIB_TIMEOUT' } // 渡劫倒计时到点：等效提交空答案（熄灯，UI 定时器发）
  | { type: 'TRIB_LEAVE' } // 渡劫中途退出：会话作废、attempts+1、status 保持 pending（零损耗可重试）
