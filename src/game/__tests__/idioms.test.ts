import { describe, expect, it } from 'vitest'
import { createIdiomDeck } from '../idioms'

describe('成语拾字', () => {
  it('整册十二局不重复成语，换册避开上一局并轮换缺字', () => {
    const deck = createIdiomDeck(51)
    const prompts = new Map<string, string>()
    const lastGap = new Map<string, number>()
    let previous: string[] = []
    for (let book = 0; book < 3; book++) {
      const seen = new Set<string>()
      for (let i = 0; i < 12; i++) {
        const round = deck.draw()
        expect(round).toHaveLength(5)
        for (const { phrase, gap, choices, tip, meaning, example } of round) {
          expect(previous).not.toContain(phrase)
          expect(seen.has(phrase)).toBe(false)
          seen.add(phrase)
          expect(gap).not.toBe(lastGap.get(phrase))
          lastGap.set(phrase, gap)
          expect(phrase).toMatch(/^[\u4e00-\u9fff]{4}$/)
          expect(choices).toHaveLength(4)
          expect(new Set(choices).size).toBe(4)
          expect(choices).toContain(phrase[gap])
          expect(choices.join('')).toMatch(/^[\u4e00-\u9fff]{4}$/)
          expect(tip).toContain(`「${phrase[gap]}」`)
          expect(meaning.trim()).not.toBe('')
          expect(example).toContain(phrase)
          const prompt = phrase.slice(0, gap) + '□' + phrase.slice(gap + 1)
          expect(prompt).not.toContain(phrase[gap])
          expect(prompts.get(prompt) ?? phrase).toBe(phrase)
          prompts.set(prompt, phrase)
        }
        previous = round.map(q => q.phrase)
      }
      expect(seen.size).toBe(60)
    }
    expect(prompts.size).toBe(120)
  })

  it('错题重试仅重排选中的题，正确字换位置且不修改原题', () => {
    const deck = createIdiomDeck(9)
    const round = deck.draw()
    const snapshot = structuredClone(round)
    const missed = round.slice(1, 4)
    const retry = deck.retry(missed)
    expect(retry.map(q => q.phrase).sort()).toEqual(missed.map(q => q.phrase).sort())
    for (const q of retry) {
      const old = missed.find(item => item.phrase === q.phrase)!
      expect(q.gap).toBe(old.gap)
      expect(q.tip).toBe(old.tip)
      const answer = q.phrase[q.gap]
      expect([...q.choices].sort()).toEqual([...old.choices].sort())
      expect(q.choices.indexOf(answer)).not.toBe(old.choices.indexOf(answer))
    }
    expect(round).toEqual(snapshot)
    expect(deck.retry([])).toEqual([])
    const control = createIdiomDeck(9)
    control.draw()
    expect(deck.draw().map(q => q.phrase)).toEqual(control.draw().map(q => q.phrase))
  })
})
