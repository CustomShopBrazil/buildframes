import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MAX_TEXT, MAX_TITLE, issueUrl } from '../lib/feedback'
import { mockFetch } from '../test/fetch'
import { renderAt } from '../test/render'

const openDialog = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Achou um problema ou tem uma ideia?' }))
  return screen.getByRole('dialog', { name: 'Achou um problema ou tem uma ideia?' })
}

describe('Feedback', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    Reflect.deleteProperty(navigator, 'clipboard')
  })

  it('opens a filled in GitHub issue', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    mockFetch({})
    renderAt('/regions?g=tau')
    const dialog = openDialog()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Melhoria' }))
    fireEvent.change(within(dialog).getByLabelText('Título'), { target: { value: 'Filtro & busca' } })
    fireEvent.change(within(dialog).getByLabelText('Qual é a sua ideia?'), { target: { value: 'Quero filtrar\npor vault' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Continuar no GitHub' }))

    const sent = await screen.findByRole('dialog', { name: 'Falta só confirmar no GitHub' })
    const url = new URL(open.mock.calls[0]![0] as string)
    expect(url.origin + url.pathname).toBe('https://github.com/suethttps/Tennopath/issues/new')
    expect(url.searchParams.get('title')).toBe('[Idea] Filtro & busca')
    expect(url.searchParams.get('body')).toContain('Quero filtrar\npor vault')
    expect(url.searchParams.get('body')).toContain('Page: `/regions?g=tau`')
    expect(within(sent).getByRole('link', { name: 'Abrir de novo' })).toHaveAttribute('href', url.href)

    // after sending, it starts empty again
    fireEvent.click(within(sent).getByRole('button', { name: 'Pronto' }))
    expect(within(openDialog()).getByLabelText('Título')).toHaveValue('')
  })

  it('needs text, and keeps the draft when closed by accident', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    mockFetch({})
    renderAt('/mastery')
    const dialog = openDialog()
    fireEvent.change(within(dialog).getByLabelText('Título'), { target: { value: 'Quebrou' } })
    fireEvent.change(within(dialog).getByLabelText('O que aconteceu?'), { target: { value: '   ' } })
    fireEvent.submit(dialog.querySelector('form')!)
    expect(open).not.toHaveBeenCalled()

    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(within(openDialog()).getByLabelText('Título')).toHaveValue('Quebrou')
  })

  it('copies the images so they can be pasted on GitHub', async () => {
    const order: string[] = []
    vi.spyOn(window, 'open').mockImplementation(() => (order.push('open'), null))
    const write = vi.fn(async () => void order.push('copy'))
    vi.stubGlobal('ClipboardItem', class { constructor(public data: Record<string, Blob>) {} })
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write } })
    vi.stubGlobal('createImageBitmap', async (f: File) => {
      if (!f.type.startsWith('image/')) throw new Error('not an image')
      return { width: 10, height: 10, close() {} }
    })
    let n = 0
    vi.stubGlobal('URL', class extends URL {
      static createObjectURL = () => `blob:${++n}`
      static revokeObjectURL = () => {}
    })
    const png = (name: string) => new File(['x'], name, { type: 'image/png' })
    mockFetch({})
    renderAt('/mastery')
    const dialog = openDialog()
    fireEvent.change(within(dialog).getByLabelText('Título'), { target: { value: 'Quebrou' } })
    const text = within(dialog).getByLabelText('O que aconteceu?')
    fireEvent.change(text, { target: { value: 'Olha' } })

    // pasting in the text field and choosing a file both work; other files are refused
    fireEvent.paste(text, { clipboardData: { files: [png('a.png')] } })
    await within(dialog).findByRole('img', { name: 'Imagem 1' })
    const input = within(dialog).getByLabelText('Arquivo de imagem')
    fireEvent.change(input, { target: { files: [new File(['x'], 'a.txt', { type: 'text/plain' })] } })
    expect(await within(dialog).findByText(/Não deu para ler esse arquivo/)).toBeInTheDocument()
    fireEvent.change(input, { target: { files: [png('b.png'), png('c.png')] } })
    await within(dialog).findByRole('img', { name: 'Imagem 3' })
    expect(within(dialog).queryByRole('button', { name: /\+ Imagem/ })).not.toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remover imagem 3' }))
    expect(within(dialog).getAllByRole('img')).toHaveLength(2)

    fireEvent.click(within(dialog).getByRole('button', { name: 'Continuar no GitHub' }))
    const sent = await screen.findByRole('dialog', { name: 'Falta só confirmar no GitHub' })
    expect(order).toEqual(['copy', 'open'])
    expect(within(sent).getByRole('button', { name: 'Copiar imagem 1' })).toHaveTextContent('Copiada')
    fireEvent.click(within(sent).getByRole('button', { name: 'Copiar imagem 2' }))
    await waitFor(() => expect(within(sent).getByRole('button', { name: 'Copiar imagem 2' })).toHaveTextContent('Copiada'))

    write.mockRejectedValueOnce(new Error('denied'))
    fireEvent.click(within(sent).getByRole('button', { name: 'Copiar imagem 1' }))
    expect(await within(sent).findByText(/arraste o arquivo da imagem/)).toBeInTheDocument()
  })

  it('stays under the link size GitHub accepts', () => {
    const url = issueUrl({ kind: 'bug', title: 'ã'.repeat(MAX_TITLE), text: 'ã'.repeat(MAX_TEXT) }, { page: '/regions?g=tau', browser: 'x'.repeat(200), imageHint: 'x'.repeat(40) })
    expect(url.length).toBeLessThan(8192)
  })
})
