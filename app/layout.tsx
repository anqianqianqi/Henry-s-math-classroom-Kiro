import type { Metadata } from 'next'
import './globals.css'
import DesktopPetWrapper from '@/components/desktop-pet/DesktopPetWrapper'
import { LanguageProvider } from '@/lib/i18n/LanguageProvider'
import { LanguageSwitcher } from '@/components/LanguageSwitcher'
import { RegionWelcomeCard } from '@/components/ui/RegionWelcomeCard'
import { StudentNav } from '@/components/StudentNav'
import { WidgetGate } from '@/components/WidgetGate'
import { WidgetsProvider } from '@/lib/widgets/WidgetsProvider'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: "Henry's Math Classroom",
  description: 'Math learning platform for students and parents',
  manifest: '/manifest.json',
  themeColor: '#2563eb',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: "Henry's Math Classroom",
  },
  icons: {
    icon: '/icon-192.png',
    apple: '/icon-192.png',
  },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
      <body className="pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
        {/* Provider and switcher live here so the control exists on every page.
            PageHeader would have covered only 16 of 36. */}
        <LanguageProvider>
          <WidgetsProvider>
          <WidgetGate>{children}</WidgetGate>
          <LanguageSwitcher />
          {/* Inside the provider because it SETS the language, and at the root
              because it must appear once wherever a student happens to land —
              not everyone arrives at the dashboard. It renders nothing when
              signed out or already answered. */}
          <RegionWelcomeCard />
          <DesktopPetWrapper />
          {/* The same tabs on every student page; it decides where it hides. */}
          <StudentNav />
          </WidgetsProvider>
        </LanguageProvider>
      </body>
    </html>
  )
}
