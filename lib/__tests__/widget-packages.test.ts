import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { sourceFiles } from '@/lib/testing/sourceFiles'
import { brokenWidgetRules } from '@/lib/testing/widgetRules'

describe('widget packages', () => {
  it('keep their website half free of the database, the network and Next.js', () => {
    const files = sourceFiles(['widgets'], /\.(ts|tsx|js|jsx|mjs)$/).filter(path => /^widgets\/[^/]+\/web\//.test(path))
    const broken = files.flatMap(path =>
      brokenWidgetRules(readFileSync(join(process.cwd(), path), 'utf8')).map(why => `${path} ${why}`))
    expect(broken, 'pass the data in as props instead').toEqual([])
  })

  it('notices each thing that is not allowed', () => {
    expect(brokenWidgetRules(`import Link from 'next/link'`)).toEqual(['imports Next.js'])
    expect(brokenWidgetRules(`import { createClient } from '@/lib/supabase/client'`)).toEqual(['imports database code'])
    expect(brokenWidgetRules(`const x = await import('@supabase/supabase-js')`)).toEqual(['imports database code'])
    expect(brokenWidgetRules(`import { fetchPageData } from '@/lib/net/fetchPageData'`)).toEqual(['imports server or data code'])
    expect(brokenWidgetRules(`import { save } from '../../../lib/actions/badges'`)).toEqual(['imports server or data code'])
    expect(brokenWidgetRules(`const r = await fetch('/api/x')`)).toEqual(['asks the network itself'])
    expect(brokenWidgetRules(`window.fetch('/api/x')`)).toEqual(['asks the network itself'])
  })

  it('leaves ordinary parts alone', () => {
    expect(brokenWidgetRules(`
      // Never fetch() here, and no next/link.
      import { useState } from 'react'
      import { useLanguage } from '@/lib/i18n/LanguageProvider'
      import type { WidgetPartProps } from '@/lib/widgets/contracts'
      const next = props.refetch()
    `)).toEqual([])
  })
})
