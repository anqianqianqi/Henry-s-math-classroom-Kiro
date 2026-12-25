'use client'

/**
 * A class's notes, on the class page: newest first, each with a button per
 * language. Shows nothing until the teacher shares a first note.
 */

import { useState } from 'react'
import { Card } from '@/components/ui/Card'
import { useLanguage } from '@/lib/i18n/LanguageProvider'
import type { ClassNote, NoteLang } from '@/lib/classNotes/shared'

const FIRST = 5
/** Each language is named in itself, as in the language switcher. */
const LANGUAGE_NAME: Record<NoteLang, string> = { en: 'English', zh: '中文' }

export default function ClassNotesCard({ notes }: { notes: ClassNote[] }) {
  const { t, language } = useLanguage()
  const [all, setAll] = useState(false)
  if (notes.length === 0) return null
  const shown = all ? notes : notes.slice(0, FIRST)

  return (
    <Card>
      <Card.Header>
        <Card.Title>{t('classNotes.title')}</Card.Title>
      </Card.Header>
      <Card.Body>
        <ul className="divide-y divide-gray-100">
          {shown.map(note => {
            const title = language === 'zh' ? note.titleZh : note.titleEn
            return (
              <li key={note.id} className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium text-gray-900">{title}</p>
                  <p className="text-sm text-gray-500">
                    {note.date && new Date(`${note.date}T12:00:00`).toLocaleDateString(language === 'zh' ? 'zh-CN' : 'en-US', {
                      year: 'numeric', month: 'long', day: 'numeric',
                    })}
                  </p>
                </div>
                <div className="flex gap-2 shrink-0">
                  {note.langs.map(lang => (
                    <a
                      key={lang}
                      href={`/api/class-notes/${note.id}?lang=${lang}`}
                      target="_blank"
                      rel="noopener"
                      lang={lang === 'zh' ? 'zh-Hans' : 'en'}
                      aria-label={t('classNotes.open', { title, language: LANGUAGE_NAME[lang] })}
                      className="px-4 py-2 text-sm font-medium rounded-lg border border-primary-200 text-primary-700 hover:bg-primary-50 transition-colors"
                    >
                      {LANGUAGE_NAME[lang]}
                    </a>
                  ))}
                </div>
              </li>
            )
          })}
        </ul>
        {notes.length > FIRST && (
          <button
            onClick={() => setAll(v => !v)}
            className="mt-3 w-full py-2 text-sm text-primary-600 hover:text-primary-700 font-medium border border-primary-200 rounded-lg hover:bg-primary-50 transition-colors"
          >
            {all ? t('class.showLess') : t('classNotes.showAll', { count: notes.length })}
          </button>
        )}
      </Card.Body>
    </Card>
  )
}
