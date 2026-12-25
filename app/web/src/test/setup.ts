import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, vi } from 'vitest'
import { setLang } from '../lib/i18n'

// os testes leem os textos em português; o padrão do site é inglês (ver lang.test.tsx)
beforeEach(() => setLang('pt'))

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})
