import { IDIOMS } from '../data/idioms'
import { createRng, shuffled } from './rng'

export interface IdiomQuestion {
  phrase: string
  gap: number
  choices: string[]
  tip: string
  meaning: string
  example: string
}

export interface IdiomDeck {
  draw: () => IdiomQuestion[]
  retry: (missed: IdiomQuestion[]) => IdiomQuestion[]
}

// 每个成语先随机选一个空，下次翻到同一成语时改考另一个空。重练保留刚才出错的字。
export function createIdiomDeck(seed: number): IdiomDeck {
  const rng = createRng(seed)
  const size = 5
  const cards = IDIOMS.map(([phrase, first, second, meaning, example]) => ({
    phrase, meaning, example, blanks: shuffled(rng, [first, second]),
  }))
  let edition = 0
  let pool = shuffled(rng, cards)
  let previous: typeof cards = []
  return {
    draw() {
      if (!pool.length) {
        edition = 1 - edition
        // 换册的首局跳过刚出的五个成语，其余仍然随机。
        const rest = shuffled(rng, cards.filter(card => !previous.includes(card)))
        pool = [...rest.slice(0, size), ...shuffled(rng, [...rest.slice(size), ...previous])]
      }
      previous = pool.splice(0, size)
      return previous.map(({ phrase, blanks, meaning, example }) => {
        const [gap, distractors, tip] = blanks[edition]
        return { phrase, gap, tip, meaning, example, choices: shuffled(rng, [phrase[gap], ...distractors]) }
      })
    },
    retry(missed) {
      return shuffled(rng, missed).map(q => {
        const choices = shuffled(rng, q.choices)
        const index = q.choices.indexOf(q.phrase[q.gap])
        // 重练时保证正确字换位置，不能凭刚才高亮的位置作答。
        if (choices[index] === q.choices[index]) {
          const other = (index + 1 + Math.floor(rng.next() * (choices.length - 1))) % choices.length
          ;[choices[index], choices[other]] = [choices[other], choices[index]]
        }
        return { ...q, choices }
      })
    },
  }
}
