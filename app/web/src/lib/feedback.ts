/** Feedback from the site becomes a GitHub issue that the player opens with their own account. */
export const REPO_URL = 'https://github.com/suethttps/Tennopath'

export type FeedbackKind = 'bug' | 'idea'
export type Feedback = { kind: FeedbackKind; title: string; text: string }

/** The text travels in the link, and GitHub refuses very long ones. */
export const MAX_TITLE = 100
export const MAX_TEXT = 1000

type Context = { page: string; browser: string; imageHint: string }

/** GitHub's new issue page, already filled in. Nothing is published until the player confirms there. */
export function issueUrl({ kind, title, text }: Feedback, { page, browser, imageHint }: Context): string {
  const body = [text.trim(), '### Screenshots', `<!-- ${imageHint} -->`, '---', `Sent from the site · Page: \`${page}\` · Browser: \`${browser}\``].join('\n\n')
  // no labels: GitHub only takes them from people with access to the repository
  return `${REPO_URL}/issues/new?${new URLSearchParams({ title: `[${kind === 'bug' ? 'Bug' : 'Idea'}] ${title.trim()}`, body })}`
}
