// app/api/auth/forgot-password/route.ts
// Sends the password-reset email ourselves, so its link opens on
// henrymathclassroom.com instead of Supabase's verify address, which students
// in mainland China cannot reach (see lib/auth/emailLinks.ts). Same pattern as
// the sign-up route: Admin API for the token, Resend for the email.
//
// Always answers ok for a well-formed request, whether or not the address has
// an account, so the form cannot be used to find out who is registered.

import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { Resend } from 'resend'
import { buildEmailLink, emailSiteOriginFromEnv } from '@/lib/auth/emailLinks'

export const dynamic = 'force-dynamic'

const rateLimitMap = new Map<string, { count: number; resetAt: number }>()
const MAX_ATTEMPTS = 5
const WINDOW_MS = 60 * 60 * 1000

function allowed(key: string): boolean {
  const now = Date.now()
  const entry = rateLimitMap.get(key)
  if (!entry || now > entry.resetAt) {
    rateLimitMap.set(key, { count: 1, resetAt: now + WINDOW_MS })
    return true
  }
  if (entry.count >= MAX_ATTEMPTS) return false
  entry.count++
  return true
}

export async function POST(request: Request) {
  try {
    const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown'
    if (!allowed(ip)) {
      return NextResponse.json({ error: 'rate_limited' }, { status: 429 })
    }

    const body = await request.json().catch(() => ({}))
    const email = typeof body?.email === 'string' ? body.email.trim() : ''
    if (!email || !email.includes('@')) {
      return NextResponse.json({ error: 'invalid_email' }, { status: 400 })
    }

    const supabaseAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { autoRefreshToken: false, persistSession: false } }
    )

    const { data: linkData, error: linkError } = await supabaseAdmin.auth.admin.generateLink({
      type: 'recovery',
      email,
    })

    // No such account: say nothing different.
    if (linkError || !linkData?.properties?.hashed_token) {
      if (linkError && linkError.status !== 404 && !/not found/i.test(linkError.message ?? '')) {
        console.error('[forgot-password] generateLink error:', linkError)
      }
      return NextResponse.json({ ok: true })
    }

    const resetUrl = buildEmailLink(
      emailSiteOriginFromEnv(request.url),
      linkData.properties.hashed_token,
      'recovery',
      '/reset-password'
    )

    const resend = new Resend(process.env.RESEND_API_KEY!)
    const { error: emailError } = await resend.emails.send({
      from: process.env.RESEND_FROM_EMAIL ?? 'Henry\'s Math Classroom <noreply@henrymathclassroom.com>',
      to: email,
      subject: 'Reset your password / 重置密码 — Henry\'s Math Classroom',
      html: `
        <div style="font-family: system-ui, sans-serif; max-width: 480px; margin: 0 auto; padding: 32px 24px;">
          <h1 style="font-size: 22px; font-weight: 700; color: #1e293b; margin-bottom: 8px;">
            Reset your password · 重置密码
          </h1>
          <p style="color: #475569; margin-bottom: 8px;">
            Click the button below to choose a new password.
          </p>
          <p style="color: #475569; margin-bottom: 24px;">
            点击下方按钮设置新密码。
          </p>
          <a href="${resetUrl}"
             style="display: inline-block; background: #2563eb; color: white; font-weight: 600;
                    padding: 12px 24px; border-radius: 8px; text-decoration: none; font-size: 15px;">
            Set a new password · 设置新密码
          </a>
          <p style="color: #94a3b8; font-size: 13px; margin-top: 24px;">
            This link expires in 1 hour and works once. If you didn't ask to reset your password, you can ignore this email.
          </p>
          <p style="color: #94a3b8; font-size: 13px;">
            此链接 1 小时内有效，且只能使用一次。如果您没有申请重置密码，请忽略此邮件。
          </p>
        </div>
      `,
    })

    if (emailError) {
      console.error('[forgot-password] Resend error:', emailError)
      return NextResponse.json({ error: 'email_failed' }, { status: 502 })
    }

    return NextResponse.json({ ok: true })
  } catch (err) {
    console.error('[forgot-password] Unhandled error:', err)
    return NextResponse.json({ error: 'unexpected' }, { status: 500 })
  }
}
