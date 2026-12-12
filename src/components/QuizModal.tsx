import { useEffect, useState } from 'react'
import { loadPrefs, playSfx, setBgmScene, speak } from '../audio'
import { dailyRewardClaimed } from '../game/clock'
import { QUIZ_DAILY_HINTS, QUIZ_PASS, QUIZ_SIZE, REVIEW_LIMIT } from '../game/constants'
import { canFormSession, entryOf, LIBS, normalize } from '../game/wordbank'
import { dueWordsForLib, isCorrectChoice, LESSON_CULTIVATION, lessonReward, rewardText } from '../game/quiz'
import { dueCount, dueInDays } from '../game/srs'
import { REASON_TEXT } from './reasonText'
import { useGameStore } from '../stores/useGameStore'
import { useUiStore } from '../stores/useUiStore'
import { QuizFrame } from './QuizFrame'
import { QuizResultPanel, QuizReviewResult, QuizTesting, QuizWrongWords } from './QuizView'
import { Btn } from './ui'

// 任务堂：全屏弹层，四相位 入口 → 先学（新词）→ 测验 → 结果（quiz.md + srs-audio.md）
// 题面渲染按题型分流（srs-audio.md §3.4）：w2c 词→释义；c2w 释义→词；listen 听音→词；spell 拼写
// 作答前可用每日限次提示（quiz-hint.md）：选择题排除一项、拼写露首字母；渡劫界面不开放
export default function QuizModal({ today }: { today: number }) {
  const session = useGameStore((s) => s.game.quizDaily.session)
  const done = useGameStore((s) => dailyRewardClaimed(s.game, today))
  const setQuizOpen = useUiStore((s) => s.setQuizOpen)
  // 任务堂 BGM：进入切学习曲，离开回灵田曲（audio-impl.md §3.3）；卸载回调同时覆盖中断恢复路径
  useEffect(() => {
    setBgmScene('study')
    return () => setBgmScene('field')
  }, [])

  const review = session?.mode === 'review'
  return (
    <QuizFrame
      name={review ? '到期词复习' : '任务堂'}
      title={review ? '到期词复习' : '任务堂 · 辨灵识字'}
      caption={review ? '青云宗 · 藏经阁' : '青云宗 · 每日功课'}
      onClose={() => setQuizOpen(false)}
    >
      {!session && <Entry done={done} today={today} />}
      {session?.phase === 'learning' && <Learning />}
      {session?.phase === 'testing' && <Testing today={today} />}
      {session?.phase === 'result' && <Result done={done} />}
    </QuizFrame>
  )
}

function Entry({ done, today }: { done: boolean; today: number }) {
  const g = useGameStore((s) => s.game)
  const act = useGameStore((s) => s.act)
  const lib = g.learning.currentLib
  const due = dueWordsForLib(g.learning.cards, today, lib).length
  const usable = canFormSession(lib, QUIZ_SIZE)
  const [error, setError] = useState<string | null>(null)

  if (!usable) {
    return (
      <div className="bg-error-50 border border-error-200 rounded-xl p-5">
        <div className="text-error-500 font-medium mb-2">⚠ 当前词库无法组成 10 个不同单词的题目</div>
        <p className="text-sm text-gray-600 mb-4">可切换另一词库继续；进度与复习计划已保留。</p>
        <div className="flex gap-3">
          <Btn onClick={() => act({ type: 'QUIZ_SET_LIB', lib: lib === 'cet4' ? 'cet6' : 'cet4' })}>
            切换到{lib === 'cet4' ? '六级' : '四级'}
          </Btn>
          <Btn variant="secondary" onClick={() => useUiStore.getState().setQuizOpen(false)}>返回</Btn>
        </div>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-5">
      {done && (
        <div className="bg-success-50 border border-success-200 rounded-xl p-4 text-sm text-gray-700">
          今日奖励已领 ✓（资源奖励每个现实日一次）。仍可加练：本场只更新复习计划与统计，不再发资源。
        </div>
      )}
      <div className="bg-primary-50 border border-primary-200 rounded-2xl p-5 sm:p-6">
        <div className="font-serif text-xl text-primary-900">今日功课</div>
        <div className="text-sm text-gray-600 mt-2 mb-4">选择词库，学过的词会记入复习计划。</div>
        <div className="flex gap-3">
          {(['cet4', 'cet6'] as const).map((id) => (
            <button
              key={id}
              onClick={() => { act({ type: 'QUIZ_SET_LIB', lib: id }); setError(null) }}
              className={`px-5 py-2.5 rounded-xl text-sm border transition-colors ${lib === id ? 'bg-primary-500 text-gray-50 border-primary-500' : 'bg-gray-50 text-gray-700 border-gray-300 hover:border-primary-400'}`}
            >
              {id === 'cet4' ? '英语四级' : '英语六级'}{lib === id && ' ✓'}
              <span className="text-xs opacity-70 ml-1.5">{LIBS[id].length} 词</span>
            </button>
          ))}
        </div>
        <div className="text-sm text-gray-700 mt-5">每场 {QUIZ_SIZE} 词，{due ? `优先复习 ${Math.min(due, REVIEW_LIMIT)} 个到期词，新词不足时用复习词补足` : '优先学习新词'}。</div>
        {g.realm >= 9 && !done && <div className="mt-2 text-sm text-primary-800">筑基修行 · 每答对一词得 {LESSON_CULTIVATION} 修为，今日首次完成功课时领取。</div>}
        {/* 复习概览（srs-audio.md 口径）：错词池已退役（v4 由 FSRS 卡调度），此处展示到期数 */}
        <div className="text-sm text-gray-700 mt-3">
          当前词库今日到期 <b className="text-primary-600">{due}</b> 词 · 全部词库到期 {dueCount(g.learning.cards, today)} 词 · 累计学过 {Object.keys(g.learning.cards).length} 词
        </div>
      </div>
      <div className="flex justify-center">
        <Btn className="!px-10 !py-3" onClick={() => { const result = act({ type: 'QUIZ_BEGIN' }); setError(result.ok ? null : REASON_TEXT[result.reason ?? 'LIBRARY_INSUFFICIENT'] ?? '当前词库无法开始任务') }}>{done ? '加练一场' : '开始今日任务'}</Btn>
      </div>
      {error && <p role="alert" className="text-center text-sm text-error-500">{error}</p>}
      <p className="text-xs text-gray-600 text-center">答错也能继续；资源奖励每个现实日一次，加练只更新复习计划</p>
    </div>
  )
}

function Learning() {
  const session = useGameStore((s) => s.game.quizDaily.session)!
  const lib = session.lib
  const act = useGameStore((s) => s.act)
  const news = session.questions.filter((q) => q.from === 'new')
  const phoneticOf = (word: string): string => entryOf(lib, normalize(word))?.phonetic ?? ''
  return (
    <div className="flex flex-col gap-4">
      <div><div className="font-serif text-2xl text-info-600">先识新词</div><div className="mt-2 text-sm text-gray-600">本场新词 {news.length} 个 · 复习 {QUIZ_SIZE - news.length} 个（复习词不提前展示答案）</div></div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {news.map((q) => (
          <div key={q.word} className="bg-primary-50/70 border border-primary-100 rounded-2xl p-5">
            <div className="flex items-start justify-between gap-2">
              <div className="font-serif text-2xl text-info-600 break-words">
                {q.word}
                {phoneticOf(q.word) && <span className="ml-2 text-sm text-gray-500 font-sans">[{phoneticOf(q.word)}]</span>}
              </div>
              <button
                type="button"
                aria-label={`朗读 ${q.word}`}
                title="朗读单词"
                onClick={() => void speak(q.word)}
                className="min-h-9 min-w-9 rounded-lg border border-primary-200 text-base leading-none hover:bg-primary-100"
              >🔊</button>
            </div>
            <div className="text-sm text-gray-700 mt-2 leading-6">{q.meaning}</div>
          </div>
        ))}
        {news.length === 0 && <div className="text-sm text-gray-500">本场以复习为主，直接开始测验</div>}
      </div>
      <div className="flex justify-center mt-2">
        <Btn className="!px-10 !py-3" onClick={() => act({ type: 'QUIZ_LEARNED' })}>已看完，开始测验</Btn>
      </div>
    </div>
  )
}

function Testing({ today }: { today: number }) {
  const session = useGameStore((s) => s.game.quizDaily.session)!
  const act = useGameStore((s) => s.act)
  const hintsUsedToday = useGameStore((s) => s.game.realDay.today === today ? s.game.quizDaily.hintsUsedToday : 0)
  const word = normalize(session.questions[session.idx].word)
  const card = useGameStore((s) => s.game.learning.cards[word])
  return (
    <QuizTesting
      session={session}
      phonetic={entryOf(session.lib, word)?.phonetic ?? ''}
      reviewDays={card ? dueInDays(card, today) : undefined}
      hintsLeft={QUIZ_DAILY_HINTS - hintsUsedToday}
      autoRead={loadPrefs().autoRead}
      isCorrect={isCorrectChoice}
      onAnswer={(choice) => act({ type: 'QUIZ_ANSWER', choice })}
      onHint={() => act({ type: 'QUIZ_HINT' })}
      onNext={() => act({ type: 'QUIZ_NEXT' })}
      onSpeak={speak}
    />
  )
}

function Result({ done }: { done: boolean }) {
  const g = useGameStore((s) => s.game)
  const act = useGameStore((s) => s.act)
  const setQuizOpen = useUiStore((s) => s.setQuizOpen)
  // 结果相位时 session 仍在档，由当前题面与作答计算展示。
  const session = g.quizDaily.session!
  const score = session.questions.filter((q, i) => isCorrectChoice(q, session.answers[i])).length
  const wrongs = session.questions.filter((q, i) => !isCorrectChoice(q, session.answers[i]))
  if (session.mode === 'review') {
    return <QuizReviewResult score={score} total={session.questions.length} wrongs={wrongs} onConfirm={() => {
      if (!act({ type: 'QUIZ_CONFIRM' }).ok) return
      setQuizOpen(false)
      // 当前库到期词清空时，继续按钮随记录更新移除，焦点回到记录标题。
      window.requestAnimationFrame(() => {
        if (document.activeElement === document.body) document.getElementById('study-records-heading')?.focus()
      })
    }} />
  }
  const pass = score >= QUIZ_PASS
  // 结果相位时 quizDaily.done 是「确认前」状态：true = 本现实日已领过奖励，本场不再发资源
  const rewarded = !done
  return (
    <QuizResultPanel>
      <div className="text-center py-6 rounded-2xl bg-primary-50 border border-primary-100">
        <div className={`font-serif text-6xl ${pass ? 'text-success-500' : 'text-warning-500'}`}>{score}<span className="text-2xl text-gray-500">/{QUIZ_SIZE}</span></div>
        <div className="text-sm text-gray-600 mt-2">{pass ? (rewarded ? '合格' : '合格 · 加练完成') : '未达合格线 · 错词已排入复习计划'}</div>
      </div>
      <div className={`${pass ? 'bg-success-50 border-success-200' : 'bg-warning-50 border-warning-200'} border rounded-xl p-4 text-sm text-gray-700`}>
        {!rewarded
          ? '今日奖励已领（每现实日一次），本场只更新复习计划与统计'
          : `奖励：${rewardText(lessonReward(g, score))}${score === QUIZ_SIZE ? '（含满分加成）' : ''}`}
      </div>
      <QuizWrongWords wrongs={wrongs} />
      <div className="flex justify-center">
        <Btn className="!px-10 !py-3" onClick={() => {
          // 打卡本身不产生日志（quiz.ts checkinStreak），按同一条件判断首次打卡并配音效（audio-impl.md §3.4）
          const previousCheckin = g.streak.lastCheckinDay
          const result = act({ type: 'QUIZ_CONFIRM' })
          if (!result.ok) return
          if (useGameStore.getState().game.streak.lastCheckinDay !== previousCheckin) playSfx('checkin')
          setQuizOpen(false)
        }}>{rewarded ? '确认结果，领取奖励' : '完成加练'}</Btn>
      </div>
    </QuizResultPanel>
  )
}
