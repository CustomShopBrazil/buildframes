import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { PolarityIcon } from './Icons'

describe('PolarityIcon', () => {
  it('usa o ícone do jogo baixado da wiki, pintado via mask', () => {
    render(<PolarityIcon polarity="madurai" size={14} />)
    const icon = screen.getByRole('img', { name: 'Madurai' })
    expect(icon).toHaveClass('pol-img')
    // o jsdom pode normalizar com aspas: url("/polarities/madurai.svg")
    expect(icon.style.maskImage.replaceAll('"', '')).toBe('url(/polarities/madurai.svg)')
    expect(icon.style.width).toBe('14px')
  })

  it('usa o desenho próprio quando não há arquivo', () => {
    render(<PolarityIcon polarity="universal" />)
    expect(screen.getByRole('img', { name: 'Universal' }).tagName.toLowerCase()).toBe('svg')
  })

  it('sem polaridade não mostra nada', () => {
    const { container } = render(<PolarityIcon polarity={null} />)
    expect(container).toBeEmptyDOMElement()
  })
})
