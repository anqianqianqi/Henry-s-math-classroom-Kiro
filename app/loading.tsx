/**
 * Shown while moving between pages, until the next page's code arrives.
 *
 * A neutral pulse rather than a page-shaped skeleton: this one stands in for
 * every page, including sign in, and the pages that have a shape of their own
 * carry their own loading.tsx.
 */

export default function Loading() {
  return (
    <div className="min-h-screen flex items-center justify-center" role="status" aria-busy="true">
      <div className="flex gap-2" aria-hidden="true">
        <span className="h-3 w-3 rounded-full bg-primary-400 animate-bounce [animation-delay:-0.3s]" />
        <span className="h-3 w-3 rounded-full bg-primary-500 animate-bounce [animation-delay:-0.15s]" />
        <span className="h-3 w-3 rounded-full bg-primary-600 animate-bounce" />
      </div>
    </div>
  )
}
