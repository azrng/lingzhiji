import type { FirstJourney, JourneyTip } from './journey'

export type PreviewScene = 'field' | 'library' | 'market' | 'cave'
export type PreviewPreset = 'first' | 'growing' | 'mature' | 'busy' | 'foundation-seed' | 'foundation-no-seed' | 'mutants' | 'letter' | 'fair'

export interface JourneyPreviewState {
  scene: PreviewScene
  step: number
  skipped: boolean
  tips: JourneyTip[]
  matureFields: number[]
  foundation: boolean
  hasHybridSeed: boolean
  notice: string
}

export interface JourneyPreviewService {
  create: (preset: PreviewPreset) => JourneyPreviewState
  firstJourney: (state: JourneyPreviewState) => FirstJourney | null
  perform: (state: JourneyPreviewState, action: string, field?: number) => JourneyPreviewState
}

const FIRST_STEPS: FirstJourney[] = [
  { step: 1, total: 4, title: '先积攒灵气', description: '完成任务堂可获得灵气，答错也能得到一份奖励。', action: '前往任务堂' },
  { step: 1, total: 4, title: '种下第一株灵草', description: '点空田选种，播种不耗行动力。', action: '查看灵田' },
  { step: 2, total: 4, title: '等待灵草成熟', description: '浇灌可防减产，加速时光可提前收获。', action: '查看时间' },
  { step: 3, total: 4, title: '收获成熟的灵草', description: '灵草已成熟，前往灵田收获。', action: '查看灵田' },
  { step: 4, total: 4, title: '为收成安排去处', description: '月末定额从仓库灵草中缴纳；留意储备后，可到坊市出售多余收成。', action: '知道了' },
]

// 原型数据仅存在内存，确认后由真实状态派生与行动接替。
export const journeyPreviewService: JourneyPreviewService = {
  create: (preset) => ({
    scene: 'field',
    step: preset === 'growing' ? 2 : preset === 'mature' ? 3 : preset === 'busy' ? 4 : 1,
    skipped: preset === 'busy' || preset === 'mutants' || preset === 'letter' || preset === 'fair' || preset.startsWith('foundation'),
    matureFields: preset === 'busy' ? [1, 2] : preset === 'mature' ? [1] : [],
    tips: preset === 'busy' ? [
      { id: 'mature', text: '2 块灵田已成熟，等待收获。', action: '查看灵田' },
      { id: 'quota', text: '距月末 9 天，定额还差 10 当量。今天收 1、2 号田，共需 2 点行动力。', action: '查看定额' },
      { id: 'commission', text: '委托还差凝露花 2 株（田中预计 3 株）。', action: '查看委托' },
    ] : preset === 'fair' ? [
      { id: 'commission', text: '十封回信已收齐，可选两种杂交草筹办花会。花会小记 0/10。', action: '查看花会' },
    ] : preset === 'letter' ? [
      { id: 'commission', text: '山脚学塾来信求宵光花 ×1 + 玄参 ×1，可跨月准备。回信 0/10。', action: '查看来信' },
    ] : preset === 'mutants' ? [
      { id: 'field', text: '异株已收集 8/20。在 1 号肥沃田种下青灵草，这茬必出变异。收获异株后可读《窗前四季》。', action: '查看灵田' },
    ] : preset === 'mature' ? [{ id: 'mature', text: '1 块灵田已成熟，等待收获。', action: '查看灵田' }] : [],
    foundation: preset.startsWith('foundation'),
    hasHybridSeed: preset === 'foundation-seed',
    notice: '',
  }),
  firstJourney: (state) => state.skipped || state.step >= FIRST_STEPS.length ? null : FIRST_STEPS[state.step],
  perform: (state, action, field) => {
    if (action === 'skip') return { ...state, skipped: true, notice: '已跳过首轮引导，仍可自由修行。' }
    if (action === 'first') {
      if (state.step === 0) return { ...state, scene: 'library', notice: '完成一次模拟功课，获得 1 点灵气。' }
      if (state.step === 1) return { ...state, notice: '点击下方空田，种下青灵草。' }
      if (state.step === 2) return { ...state, step: 3, matureFields: [1], tips: [{ id: 'mature', text: '1 块灵田已成熟，等待收获。', action: '查看灵田' }], notice: '时光流转，青灵草成熟了。' }
      if (state.step === 4) return { ...state, skipped: true, notice: '首轮引导已完成，可以自由修行。' }
      return { ...state, notice: '点击下方成熟灵草收获。' }
    }
    if (action === 'study') return { ...state, scene: 'field', step: Math.max(state.step, 1), notice: '模拟功课完成，灵气 +1。' }
    if (action === 'plant' && state.step === 1) return { ...state, step: 2, notice: '青灵草已播种。' }
    if (action === 'harvest' && state.step === 3) return { ...state, step: 4, matureFields: [], tips: [], notice: '已收获青灵草。月末定额需要留存灵草，也可前往坊市出售。' }
    if (action === 'harvest' && field && state.matureFields.includes(field)) {
      const matureFields = state.matureFields.filter(id => id !== field)
      const tips = state.tips.filter(tip => tip.id !== 'mature' && tip.id !== 'quota')
      if (matureFields.length) tips.unshift(
        { id: 'mature', text: '1 块灵田已成熟，等待收获。', action: '查看灵田' },
        { id: 'quota', text: `距月末 9 天，定额还差 5 当量。现在可收 ${matureFields[0]} 号田的青灵草补足。`, action: '查看定额' },
      )
      return { ...state, matureFields, tips, notice: '模拟收获完成。' }
    }
    if (action === 'quota') return { ...state, notice: `本月定额 15 当量，库存 ${15 - state.matureFields.length * 5} 当量。宗门已开始护仓，灵雀和散修只能取走多余灵草。` }
    if (action === 'commission' && state.tips.some(t => t.action === '查看花会')) {
      return { ...state, scene: 'library', notice: '一河灯火 · 宵光花和霜月草各 2 株。可换主题，接取后可跨月筹备。' }
    }
    if (action === 'commission' && state.tips.some(t => t.action === '查看来信')) {
      return { ...state, scene: 'library', notice: '山脚学塾 · 初信。送达另付 200 灵石、8 心得，可跨月准备。回信可到洞府图鉴重读。' }
    }
    if (action === 'commission') return { ...state, scene: 'library', notice: '模拟委托：还需凝露花 2 株。' }
    if (action === 'codex') return { ...state, foundation: false, scene: 'cave', notice: '洞府图鉴可查看已发现的灵植、异株小记与已解锁的故事。' }
    if (action === 'continue') return { ...state, foundation: false, scene: 'field', notice: '筑基后可继续经营灵田。' }
    if (action === 'field' || action === 'library' || action === 'market' || action === 'cave') return { ...state, scene: action, notice: '' }
    if (action === 'mature') return { ...state, notice: '模拟预览：请在灵田选择成熟作物收获。' }
    return state
  },
}
