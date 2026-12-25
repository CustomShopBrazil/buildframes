import { describe, expect, it } from 'vitest'
import { wikiUrl } from './wiki'

describe('link da wiki oficial', () => {
  it('usa o nome em inglês com _ no lugar de espaço', () => {
    expect(wikiUrl('Volt Prime')).toBe('https://wiki.warframe.com/w/Volt_Prime')
    expect(wikiUrl('MK1-Braton')).toBe('https://wiki.warframe.com/w/MK1-Braton')
  })

  it('codifica caracteres especiais', () => {
    expect(wikiUrl("Thief's Wit")).toBe("https://wiki.warframe.com/w/Thief's_Wit")
    expect(wikiUrl('Ack & Brunt')).toBe('https://wiki.warframe.com/w/Ack_%26_Brunt')
  })

  it('relíquia vai para a página sem "Relic"', () => {
    expect(wikiUrl('Lith V20 Relic')).toBe('https://wiki.warframe.com/w/Lith_V20')
  })
})
