import { QUIZ_PASS, REVIEW_LIMIT } from '../game/constants'
import { useState } from 'react'
import type { LibId, LibStat, QuizSession } from '../game/types'
import { IdiomEntry } from './IdiomGame'
import { Btn } from './ui'

export type StudyRecordsData = Record<LibId, {
  attempts: number
  distinct: number
  totalWords: number
  firstCorrect: LibStat['firstCorrect']
  reviewCorrect: LibStat['reviewCorrect']
  due: number
}>

const libraries: Record<LibId, string> = { cet4: '英语四级', cet6: '英语六级' }

function accuracy({ hit, total }: LibStat['firstCorrect']) {
  return total > 0 ? `${Math.round((hit / total) * 100)}%` : '—'
}

export default function StudyRecords({ records, initialLib, session, onReview }: {
  records: StudyRecordsData
  initialLib: LibId
  session: QuizSession | null
  onReview: (lib: LibId) => string | null
}) {
  const [lib, setLib] = useState(initialLib)
  const [error, setError] = useState<string | null>(null)
  const record = records[lib]
  const review = session?.mode === 'review'

  return (
    <section aria-labelledby="study-records-heading" className="mt-3 rounded-2xl border border-primary-100 bg-gray-50/95 p-4 shadow-lg sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id="study-records-heading" tabIndex={-1} className="font-serif text-xl tracking-wide text-primary-900">学习记录</h3>
        <div role="group" aria-label="学习记录词库" className="inline-flex rounded-xl border border-primary-200 bg-primary-50 p-1">
          {(Object.keys(libraries) as LibId[]).map((id) => (
            <button key={id} type="button" aria-pressed={lib === id}
              onClick={() => {
                setLib(id)
                setError(null)
              }}
              className={`min-h-11 rounded-lg px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-primary-600 ${lib === id ? 'bg-primary-500 text-gray-50' : 'text-primary-800 hover:bg-primary-100'}`}>
              {libraries[id]}
            </button>
          ))}
        </div>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-5 gap-y-4 rounded-xl bg-primary-50/70 px-4 py-4 sm:grid-cols-4">
        <div>
          <dt className="text-sm text-gray-600">已练单词</dt>
          <dd className="mt-1 font-semibold tabular-nums text-primary-900">{record.distinct}<span className="ml-1 text-sm font-normal text-gray-600">/ {record.totalWords}</span></dd>
        </div>
        <div>
          <dt className="text-sm text-gray-600">累计作答</dt>
          <dd className="mt-1 font-semibold tabular-nums text-primary-900">{record.attempts}<span className="ml-1 text-sm font-normal text-gray-600">词次</span></dd>
        </div>
        <div>
          <dt className="text-sm text-gray-600">首答正确率</dt>
          <dd className="mt-1 font-semibold tabular-nums text-primary-900">{accuracy(record.firstCorrect)}</dd>
        </div>
        <div>
          <dt className="text-sm text-gray-600">复习正确率</dt>
          <dd className="mt-1 font-semibold tabular-nums text-primary-900">{accuracy(record.reviewCorrect)}</dd>
        </div>
      </dl>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm text-gray-700">
          {record.due > 0
            ? <>今日到期 <strong className="tabular-nums text-primary-800">{record.due}</strong> 词</>
            : '暂无到期词'}
          {session && (
            <p className="mt-1">
              <span className="font-medium text-primary-900">{libraries[session.lib]}的{review ? '复习' : '功课'}进行中</span>
              <span className="ml-2 whitespace-nowrap text-gray-600">第 {session.idx + 1} / {session.questions.length} 题</span>
            </p>
          )}
        </div>
        {(session || record.due > 0) && (
          <Btn variant="secondary" className="!min-h-11"
            onClick={(event) => {
              event.currentTarget.focus({ preventScroll: true })
              setError(onReview(lib))
            }}>
            {session ? review ? '继续复习' : '继续功课' : '复习到期词'}
          </Btn>
        )}
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-error-500">{error}</p>}
    </section>
  )
}

export function LibraryLessonCard({ rewarded, lib, due, passReward, onOpen }: {
  lib: LibId
  rewarded: boolean
  due: number
  passReward: string
  onOpen: () => void
}) {
  return (
    <div className="bg-gray-50/95 border border-gray-200 rounded-2xl shadow-lg px-5 py-4 text-sm text-gray-700 flex items-center justify-between gap-4 flex-wrap">
      <div>
        <p>
          今日功课：
          {rewarded ? (
            <span className="text-success-500 font-medium">今日奖励已领 ✓</span>
          ) : (
            <span className="text-primary-700 font-medium">今日可领奖励</span>
          )}
          <span className="text-xs text-gray-500 ml-2">（仍可加练，只更新复习计划）</span>
        </p>
        <p className="text-xs text-gray-500 mt-1">
          {!rewarded && <>答对 {QUIZ_PASS} 词可得 {passReward}<br /></>}{libraries[lib]}今日到期 <b className="text-primary-600">{due}</b> 词 · 新词充足时，每场最多复习 {REVIEW_LIMIT} 词
        </p>
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        <Btn className="!min-h-11 !px-4" variant={rewarded ? 'secondary' : 'primary'}
          onClick={(event) => {
            event.currentTarget.focus({ preventScroll: true })
            onOpen()
          }}
          title={rewarded ? '今日奖励已领，可继续加练' : '每日首次完成功课可领取奖励'}>
          进入任务堂
        </Btn>
        <IdiomEntry />
      </div>
    </div>
  )
}
