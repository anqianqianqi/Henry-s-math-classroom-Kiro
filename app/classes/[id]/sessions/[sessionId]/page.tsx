import { redirect } from 'next/navigation'

/**
 * Notifications about a new material link here. A session has no page of its
 * own: the class page shows it, so go there with that session open.
 */
export default function SessionLink({ params }: { params: { id: string; sessionId: string } }) {
  redirect(`/classes/${encodeURIComponent(params.id)}?session=${encodeURIComponent(params.sessionId)}`)
}
