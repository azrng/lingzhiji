import { GONGFA_COST, GONGFA_NAMES, HERB_BY_ID, REDEEM_COST, STORY_COST, STORY_EXP } from '../game/constants'
import { mutationStories } from '../game/farming'
import { REPLY_TOTAL } from '../game/storyLetters'
import { studyShortfall } from '../game/progression'
import { useGameStore } from '../stores/useGameStore'
import { Btn, HerbSprite } from './ui'

// 功法满级后沿用进阶页，篇目位置固定，避免连点错学下一篇。
export default function GongfaContent() {
  const g = useGameStore((s) => s.game)
  const act = useGameStore((s) => s.act)
  const next = g.gongfa + 1
  const maxed = g.gongfa >= 5
  const cost = GONGFA_COST[g.gongfa]
  const effect = ['', '', '所有灵草生长期永久 −1 天', '收获 +15%（向上取整）', '测验合格时灵气 +1', '灌注效果 +1 天（1 灵气 = +2 天）'][next]
  const stories = g.realm >= 9 && maxed ? mutationStories(g) : []
  const finished = stories.length > 0 && g.storyArts.length === stories.length
  const { stones, insight, contribution } = g.resources
  const ok = !maxed && insight >= 100 && contribution >= cost
  const short = studyShortfall(g)
  const missing = [
    short.stones && `${short.stones} 灵石`,
    short.insight && `${short.insight} 心得`,
    short.contribution && `${short.contribution} 贡献`,
  ].filter(Boolean).join('、')
  const redeem = g.fields.some(f => f.status === 'confiscated') && contribution - STORY_COST.contribution < REDEEM_COST
  return (
    <div className="rounded-2xl bg-gray-50/95 border border-gray-50 shadow-lg px-5 py-5 sm:px-6">
      <h3 className="font-serif text-lg tracking-widest text-gray-800">{stories.length ? `Lv5 ${GONGFA_NAMES[5]} · 异株参悟` : '功法进阶'}</h3>
      {stories.length ? <>
        <div className="flex flex-wrap items-center justify-between gap-1 mt-3">
          <span className="text-sm text-primary-800">灌注基础推进 2 天</span>
          <span role="status" className="text-sm text-gold-ink">{finished ? '五篇融会贯通' : `已参悟 ${g.storyArts.length}/${stories.length} 篇`}</span>
        </div>
        {finished && <p className="mt-2 text-sm text-primary-800">
          {g.storyReplies.length === REPLY_TOTAL ? '十封回信已收齐，可到洞府图鉴重读。' : `可在委托页接取山中来信，回信收录在洞府图鉴（${g.storyReplies.length}/${REPLY_TOTAL}）。`}
        </p>}
        {!finished && <div className="mt-2 space-y-1 text-xs leading-5 text-gray-700">
          <p>洞府图鉴每集齐一篇即可参悟，修为 +{STORY_EXP}，该篇效果永久生效。</p>
          <p id="story-cost" className="text-primary-800">每篇消耗 <b>{STORY_COST.stones} 灵石 · {STORY_COST.insight} 心得 · {STORY_COST.contribution} 贡献</b></p>
          <p>现有 {stones} 灵石 · {insight} 心得 · {contribution} 贡献</p>
          {missing && <p className="text-error-500">还差 {missing}。</p>}
          {!missing && redeem && <p className="text-gold-ink">参悟后贡献将不足 {REDEEM_COST}，暂时无法赎田。</p>}
        </div>}
        <ul className="mt-2 divide-y divide-gray-200">
          {stories.map(story => (
            <li key={story.art} className="flex items-center gap-2 py-3 sm:gap-4">
              <span className={`max-[365px]:hidden ${g.codex[story.hybrid].unlocked ? '' : 'grayscale opacity-50'}`}>
                <HerbSprite herb={HERB_BY_ID[story.hybrid]} size={36} />
              </span>
              <div className="flex-1">
                <b className="font-serif text-gray-800">{story.title}</b>
                <p className="text-xs leading-5 text-gray-700 sm:text-sm">{story.perk}</p>
                {story.missing.length > 0 && <p className="text-xs leading-5 text-gold-ink">
                  还缺{story.missingText}
                </p>}
              </div>
              {story.studied
                ? <span className="shrink-0 text-sm text-primary-700">已参悟</span>
                : story.missing.length
                  ? <span className="shrink-0 text-xs text-gray-600">异株 {story.herbs.length - story.missing.length}/{story.herbs.length}</span>
                  : <Btn className="shrink-0 !min-h-11" disabled={!!missing} aria-describedby="story-cost" aria-label={`参悟《${story.title}》`}
                      onClick={() => act({ type: 'STUDY_STORY', art: story.art })}>参悟</Btn>}
            </li>
          ))}
        </ul>
      </> : <>
        <div className="text-sm text-gray-700 space-y-2 mt-3">
          <p>当前：<b>Lv{g.gongfa}</b>（Lv3 {GONGFA_NAMES[3]} · Lv4 {GONGFA_NAMES[4]} · Lv5 {GONGFA_NAMES[5]}）</p>
          {maxed ? <p>筑基后可参悟图鉴中的异株故事。</p> : <>
            <p>下一级 <b>Lv{next}</b> · {effect}</p>
            <p className="text-xs text-gray-600">消耗 100 心得{cost ? `、${cost} 贡献` : ''}，剩余心得保留</p>
            <div className="flex gap-4 text-xs text-gray-600">
              <span>心得 {insight}/100</span>
              <span className={contribution < cost ? 'text-error-500' : ''}>贡献 {contribution}/{cost}</span>
            </div>
            {g.realm >= 9 && <p className="text-xs text-primary-700">升到 Lv5 后，可参悟洞府图鉴中已成篇的异株故事。</p>}
            <div className="flex justify-end pt-3">
              <Btn disabled={!ok} onClick={() => act({ type: 'GONGFA_UP' })}>进阶</Btn>
            </div>
            {!ok && <p className="text-xs text-error-500">心得或贡献不足，完成任务堂可获得心得与贡献。</p>}
          </>}
        </div>
      </>}
    </div>
  )
}
