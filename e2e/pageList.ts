import { IDS } from './fake-db/rows.mjs'

/**
 * Every page of the site, by its folder under app/, and who opens it.
 *
 * A new page has to be added here: pages.spec.ts fails until it is. `goesTo` is
 * where a page that only passes people along ends up.
 */
export interface SitePage {
  /** Folder under app/, as Next.js names it. */
  route: string
  who: ('visitor' | 'student' | 'teacher')[]
  /**
   * Words that are there only once the page has loaded what it is for. Pages
   * that show saved work name a made-up row (fake-db/rows.mjs).
   */
  shows: string | RegExp
  /** The address to open, when the route has a [part] in it. */
  path?: string
  goesTo?: string
}

const STUDENT_AND_TEACHER: SitePage['who'] = ['student', 'teacher']
const TEACHER: SitePage['who'] = ['teacher']

export const PAGES: SitePage[] = [
  { route: '/', shows: 'Enter classroom', who: ['visitor'] },
  { route: '/login', shows: 'Sign in to your account', who: ['visitor'] },
  { route: '/signup', shows: 'Create your account', who: ['visitor'] },
  { route: '/forgot-password', shows: 'Reset your password', who: ['visitor'] },
  { route: '/reset-password', shows: 'Verifying reset link', who: ['visitor'] },
  { route: '/auth/callback', shows: 'Sign in to your account', who: ['visitor'], goesTo: '/login' },
  { route: '/auth/signout', shows: 'Enter classroom', who: ['student'], goesTo: '/' },

  { route: '/dashboard', shows: 'Sample problem', who: STUDENT_AND_TEACHER },
  { route: '/challenges', shows: 'Sample problem', who: STUDENT_AND_TEACHER },
  { route: '/challenges/[id]', shows: 'Sample problem', path: `/challenges/${IDS.problem}`, who: STUDENT_AND_TEACHER },
  { route: '/classes', shows: 'Sample Algebra', who: STUDENT_AND_TEACHER },
  { route: '/classes/[id]', shows: 'Sample Algebra', path: `/classes/${IDS.class}`, who: STUDENT_AND_TEACHER },
  { route: '/classes/[id]/sessions/[sessionId]', shows: 'Session 1', path: `/classes/${IDS.class}/sessions/${IDS.session}`, who: STUDENT_AND_TEACHER, goesTo: `/classes/${IDS.class}` },
  { route: '/classes/[id]/bubble-room', shows: 'Sample question', path: `/classes/${IDS.class}/bubble-room`, who: STUDENT_AND_TEACHER },
  { route: '/classes/explore', shows: 'Sample Algebra', who: STUDENT_AND_TEACHER },
  { route: '/bubble-room', shows: 'Sample question', who: STUDENT_AND_TEACHER },
  { route: '/quiz', shows: 'Sample quiz', who: STUDENT_AND_TEACHER },
  { route: '/quiz/[id]', shows: 'Sample quiz', path: `/quiz/${IDS.quiz}`, who: STUDENT_AND_TEACHER },
  { route: '/problem-set', shows: 'Fit each problem to one page', who: STUDENT_AND_TEACHER },
  { route: '/progress', shows: /Not handed in|1 of 2 handed in/, who: STUDENT_AND_TEACHER },
  { route: '/solutions', shows: 'Hand in a problem set', who: STUDENT_AND_TEACHER },
  { route: '/shop', shows: 'Sample prize', who: STUDENT_AND_TEACHER },
  { route: '/pet', shows: 'My Pet', who: STUDENT_AND_TEACHER },
  { route: '/decorations', shows: 'Personalise your classroom', who: STUDENT_AND_TEACHER },
  { route: '/decorations/pet-room', shows: 'Choose a room background', who: STUDENT_AND_TEACHER },
  { route: '/book-skins', shows: 'Personalise Your Book', who: STUDENT_AND_TEACHER },
  { route: '/challenge-rooms', shows: 'Replaces the flat book', who: STUDENT_AND_TEACHER },
  { route: '/settings', shows: 'Profile', who: STUDENT_AND_TEACHER },

  { route: '/challenges/new', shows: 'Henry Problem File', who: TEACHER },
  { route: '/challenges/batch-import', shows: 'Batch Import Henry Problems', who: TEACHER },
  { route: '/challenges/templates', shows: 'Challenge Templates', who: TEACHER },
  { route: '/challenges/[id]/edit', shows: 'Assign to Classes', path: `/challenges/${IDS.problem}/edit`, who: TEACHER },
  { route: '/classes/new', shows: 'Class Dates', who: TEACHER },
  { route: '/classes/[id]/edit', shows: 'Edit Class', path: `/classes/${IDS.class}/edit`, who: TEACHER },
  { route: '/grading', shows: 'Needs Grading', who: TEACHER },
  { route: '/join-requests', shows: 'Pending Requests', who: TEACHER },
  { route: '/quiz/new', shows: 'Who can take it', who: TEACHER },
  { route: '/quiz/templates', shows: 'A template sets the look', who: TEACHER },
  { route: '/students', shows: '2 students total', who: TEACHER },
  { route: '/students/[studentId]', shows: 'Older sample problem', path: `/students/${IDS.student}`, who: TEACHER },
  { route: '/studio', shows: 'Grading desk', who: TEACHER },
  { route: '/admin', shows: 'Hand-ins to grade', who: TEACHER },
  { route: '/admin/book-bundles', shows: 'Bundle recipe', who: TEACHER },
  { route: '/admin/book-skins', shows: 'Upload New Book Skin', who: TEACHER },
  { route: '/admin/challenge-bank', shows: 'Sample bank problem', who: TEACHER },
  { route: '/admin/challenge-rooms', shows: 'Design the 3D challenge room', who: TEACHER },
  { route: '/admin/generative-templates', shows: 'Create parameterized', who: TEACHER },
  { route: '/admin/manga-studio', shows: 'Math Manga Studio', who: TEACHER },
  { route: '/admin/roles', shows: '2 students total', who: TEACHER, goesTo: '/students' },
  { route: '/admin/schedules', shows: 'Create Schedule', who: TEACHER },
  { route: '/admin/shop', shows: 'Sample prize', who: TEACHER },
  { route: '/admin/tags', shows: 'Addition', who: TEACHER },
  { route: '/admin/widgets', shows: 'Choose what your classroom has', who: TEACHER },
]

export const addressOf = (p: SitePage) => p.path ?? p.route

export const pagesFor = (who: SitePage['who'][number]) => PAGES.filter(p => p.who.includes(who))
