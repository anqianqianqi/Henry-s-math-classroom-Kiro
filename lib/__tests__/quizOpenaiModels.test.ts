import { describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
import { modelList, responsesWithFallback } from '@/lib/quiz/openaiModels'

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })

describe('responsesWithFallback', () => {
  it('moves past a retired model to the next one', async () => {
    const seen: string[] = []
    const fetcher = vi.fn(async (_url: any, init: any) => {
      const model = JSON.parse(init.body).model
      seen.push(model)
      return model === 'old' ? reply(404, { error: { message: 'The model `old` has been deprecated' } }) : reply(200, { output_text: '{}' })
    })
    const r = await responsesWithFallback({ input: 'x' }, ['old', 'new'], { apiKey: 'k', fetcher: fetcher as any })
    expect(r.model).toBe('new')
    expect(seen).toEqual(['old', 'new'])
  })

  it('asks again without reasoning when a model refuses it', async () => {
    const bodies: any[] = []
    const fetcher = vi.fn(async (_url: any, init: any) => {
      const b = JSON.parse(init.body); bodies.push(b)
      return 'reasoning' in b ? reply(400, { error: { message: 'Unsupported parameter: reasoning.effort' } }) : reply(200, { output_text: '{}' })
    })
    await responsesWithFallback({ input: 'x', reasoning: { effort: 'medium' } }, ['m'], { apiKey: 'k', fetcher: fetcher as any })
    expect(bodies).toHaveLength(2)
    expect('reasoning' in bodies[1]).toBe(false)
  })

  it('stops on other errors', async () => {
    const fetcher = vi.fn(async () => reply(401, { error: { message: 'Incorrect API key' } }))
    await expect(responsesWithFallback({}, ['a', 'b'], { apiKey: 'k', fetcher: fetcher as any })).rejects.toThrow(/API key/)
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
})

describe('modelList', () => {
  it('puts the setting first and keeps the defaults behind it', () => {
    expect(modelList('mine, other', ['a', 'mine'])).toEqual(['mine', 'other', 'a'])
    expect(modelList(undefined, ['a'])).toEqual(['a'])
  })
})
