import { useRef, useState, type Dispatch, type FormEvent, type SetStateAction } from 'react'
import { useLocation } from 'react-router'
import { MAX_TEXT, MAX_TITLE, issueUrl, type Feedback, type FeedbackKind } from '../lib/feedback'
import { t } from '../lib/i18n'
import { copyShot, toShot, type Shot } from '../lib/images'
import { Modal } from './Modal'

type Draft = Feedback & { shots: Shot[] }
const EMPTY: Draft = { kind: 'bug', title: '', text: '', shots: [] }
const MAX_SHOTS = 3

/** Footer link: report a problem or suggest something. */
export function FeedbackButton() {
  const [open, setOpen] = useState(false)
  // lives here so closing the dialog by accident does not lose the text
  const [draft, setDraft] = useState(EMPTY)
  return (
    <>
      <button className="link" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {t('Achou um problema ou tem uma ideia?', 'Found a problem or have an idea?')}
      </button>
      {open && (
        <FeedbackDialog
          draft={draft}
          setDraft={setDraft}
          onClose={(sent) => {
            setOpen(false)
            if (!sent) return
            draft.shots.forEach((s) => URL.revokeObjectURL(s.url))
            setDraft(EMPTY)
          }}
        />
      )}
    </>
  )
}

type Props = { draft: Draft; setDraft: Dispatch<SetStateAction<Draft>>; onClose: (sent: boolean) => void }

function FeedbackDialog({ draft, setDraft, onClose }: Props) {
  const { pathname, search } = useLocation()
  const file = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState<{ url: string; copied: boolean } | null>(null)

  if (sent) return <SentDialog url={sent.url} shots={draft.shots} firstCopied={sent.copied} onClose={() => onClose(true)} />

  const change = (part: Partial<Draft>) => setDraft((d) => ({ ...d, ...part }))

  const addImages = async (files: Iterable<File>) => {
    setError(null)
    const images = [...files]
    if (draft.shots.length + images.length > MAX_SHOTS) {
      setError(t(`Dá para colocar até ${MAX_SHOTS} imagens.`, `You can add up to ${MAX_SHOTS} images.`))
    }
    for (const image of images.slice(0, MAX_SHOTS - draft.shots.length)) {
      try {
        const shot = await toShot(image)
        setDraft((d) => ({ ...d, shots: [...d.shots, shot].slice(0, MAX_SHOTS) }))
      } catch {
        setError(t('Não deu para ler esse arquivo. Use uma imagem PNG ou JPG.', 'That file could not be read. Use a PNG or JPG image.'))
      }
    }
  }

  const removeImage = (shot: Shot) => {
    URL.revokeObjectURL(shot.url)
    setError(null)
    setDraft((d) => ({ ...d, shots: d.shots.filter((s) => s !== shot) }))
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!draft.title.trim() || !draft.text.trim()) return
    const url = issueUrl(draft, {
      page: pathname + search,
      browser: navigator.userAgent,
      imageHint: t('Cole as imagens aqui', 'Paste your images here'),
    })
    // before opening the tab: a page without focus cannot copy
    const copied = draft.shots[0] ? await copyShot(draft.shots[0]) : false
    window.open(url, '_blank', 'noopener,noreferrer')
    setSent({ url, copied })
  }

  const kinds: { id: FeedbackKind; label: string }[] = [
    { id: 'bug', label: t('Problema', 'Problem') },
    { id: 'idea', label: t('Melhoria', 'Improvement') },
  ]
  return (
    <Modal key="form" title={t('Achou um problema ou tem uma ideia?', 'Found a problem or have an idea?')} onClose={() => onClose(false)}>
      <form
        className="feedback"
        onSubmit={(e) => void submit(e)}
        onPaste={(e) => {
          if (e.clipboardData.files.length === 0) return
          e.preventDefault()
          void addImages(e.clipboardData.files)
        }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          if (e.dataTransfer.files.length === 0) return
          e.preventDefault()
          void addImages(e.dataTransfer.files)
        }}
      >
        <div className="chips-filter" role="group" aria-label={t('Tipo', 'Type')}>
          {kinds.map((k) => (
            <button key={k.id} type="button" className="chip-btn" aria-pressed={draft.kind === k.id} onClick={() => change({ kind: k.id })}>
              {k.label}
            </button>
          ))}
        </div>
        <label>
          {t('Título', 'Title')}
          <input className="input" data-autofocus required maxLength={MAX_TITLE} value={draft.title} onChange={(e) => change({ title: e.target.value })} />
        </label>
        <label>
          {draft.kind === 'bug' ? t('O que aconteceu?', 'What happened?') : t('Qual é a sua ideia?', 'What is your idea?')}
          <textarea className="input" required rows={4} maxLength={MAX_TEXT} value={draft.text} onChange={(e) => change({ text: e.target.value })} />
        </label>
        <div className="shots">
          {draft.shots.map((s, i) => (
            <div key={s.url} className="shot">
              <img src={s.url} alt={t(`Imagem ${i + 1}`, `Image ${i + 1}`)} />
              <button type="button" aria-label={t(`Remover imagem ${i + 1}`, `Remove image ${i + 1}`)} onClick={() => removeImage(s)}>
                ×
              </button>
            </div>
          ))}
          {draft.shots.length < MAX_SHOTS && (
            <button type="button" className="shot-add" onClick={() => file.current?.click()}>
              <b>{t('+ Imagem', '+ Image')}</b>
              <small>{t('Escolha, cole ou arraste', 'Choose, paste or drag')}</small>
            </button>
          )}
        </div>
        <input
          ref={file}
          type="file"
          accept="image/*"
          multiple
          hidden
          aria-label={t('Arquivo de imagem', 'Image file')}
          onChange={(e) => {
            void addImages([...(e.target.files ?? [])])
            e.target.value = ''
          }}
        />
        <div role="status">{error && <p className="backup-msg error">{error}</p>}</div>
        <p>
          {t(
            'O envio é pelo GitHub, com a sua conta, e fica público. Vão junto o endereço desta página e o seu navegador.',
            'It is sent through GitHub, with your account, and is public. This page’s address and your browser are included.',
          )}
        </p>
        <div className="actions">
          <button type="button" className="btn ghost" onClick={() => onClose(false)}>
            {t('Cancelar', 'Cancel')}
          </button>
          <button className="btn">{t('Continuar no GitHub', 'Continue on GitHub')}</button>
        </div>
      </form>
    </Modal>
  )
}

/** GitHub takes no images through a link: they are copied here and pasted there. */
function SentDialog({ url, shots, firstCopied, onClose }: { url: string; shots: Shot[]; firstCopied: boolean; onClose: () => void }) {
  const [copied, setCopied] = useState(firstCopied ? 0 : -1)
  const [failed, setFailed] = useState(shots.length > 0 && !firstCopied)

  const copy = async (i: number) => {
    const ok = await copyShot(shots[i]!)
    setFailed(!ok)
    setCopied(ok ? i : -1)
  }

  return (
    <Modal key="sent" title={t('Falta só confirmar no GitHub', 'One last step on GitHub')} onClose={onClose}>
      <p>
        {shots.length === 0
          ? t('Abrimos o GitHub em outra aba com o seu texto. Confira e clique em Create.', 'We opened GitHub in another tab with your text. Check it and click Create.')
          : t(
              'Abrimos o GitHub em outra aba com o seu texto. Lá, clique no fim do texto, cole a imagem (Ctrl+V) e clique em Create.',
              'We opened GitHub in another tab with your text. There, click at the end of the text, paste the image (Ctrl+V) and click Create.',
            )}
        {shots.length > 1 && ` ${t('Para as outras, volte aqui e copie uma por vez.', 'For the others, come back here and copy one at a time.')}`}
      </p>
      {shots.length > 0 && (
        <div className="shots sent">
          {shots.map((s, i) => (
            <div key={s.url} className="shot">
              <img src={s.url} alt={t(`Imagem ${i + 1}`, `Image ${i + 1}`)} />
              <button type="button" className="chip-btn" aria-pressed={copied === i} aria-label={t(`Copiar imagem ${i + 1}`, `Copy image ${i + 1}`)} onClick={() => void copy(i)}>
                {copied === i ? t('Copiada', 'Copied') : t('Copiar', 'Copy')}
              </button>
            </div>
          ))}
        </div>
      )}
      <div role="status">
        {failed && (
          <p className="backup-msg error">
            {t('O navegador não deixou copiar. No GitHub, arraste o arquivo da imagem para o texto.', 'The browser did not allow copying. On GitHub, drag the image file into the text.')}
          </p>
        )}
      </div>
      <div className="actions">
        <a className="btn ghost" href={url} target="_blank" rel="noopener noreferrer">
          {t('Abrir de novo', 'Open again')}
        </a>
        <button className="btn" data-autofocus onClick={onClose}>
          {t('Pronto', 'Done')}
        </button>
      </div>
    </Modal>
  )
}
