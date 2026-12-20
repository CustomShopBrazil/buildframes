export type Health = { status: string; version: string }

export type Warframe = {
  name: string
  health: number
  shield: number
  armor: number
  energy: number
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`/api${path}`)
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`)
  return res.json() as Promise<T>
}

export const api = {
  health: () => get<Health>('/health'),
  warframes: () => get<Warframe[]>('/warframes'),
}
