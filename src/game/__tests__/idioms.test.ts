import { describe, expect, it } from 'vitest'
import { createIdiomDeck } from '../idioms'

describe('成语拾字', () => {
  it('整册六局不重题，换册也避开上一局，每个缺字都能唯一补齐', () => {
    const deck = createIdiomDeck(51)
    const prompts = new Map<string, string>()
    let previous: string[] = []
    for (let book = 0; book < 3; book++) {
      const seen = new Set<string>()
      for (let i = 0; i < 6; i++) {
        const round = deck.draw()
        expect(round).toHaveLength(5)
        for (const { phrase, gap, choices, meaning, example } of round) {
          expect(previous).not.toContain(phrase)
          expect(seen.has(phrase)).toBe(false)
          seen.add(phrase)
          expect(phrase).toMatch(/^[\u4e00-\u9fff]{4}$/)
          expect(choices).toHaveLength(4)
          expect(new Set(choices).size).toBe(4)
          expect(choices).toContain(phrase[gap])
          expect(meaning.trim()).not.toBe('')
          expect(example).toContain(phrase)
          const prompt = phrase.slice(0, gap) + '□' + phrase.slice(gap + 1)
          expect(prompts.get(prompt) ?? phrase).toBe(phrase)
          prompts.set(prompt, phrase)
        }
        previous = round.map(q => q.phrase)
      }
      expect(seen.size).toBe(30)
    }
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
      const answer = q.phrase[q.gap]
      expect([...q.choices].sort()).toEqual([...old.choices].sort())
      expect(q.choices.indexOf(answer)).not.toBe(old.choices.indexOf(answer))
    }
    expect(round).toEqual(snapshot)
    expect(deck.retry([])).toEqual([])
  })
})
