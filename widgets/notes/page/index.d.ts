import type { NoteBody } from '../web/types'

export interface NoteStyle { teacher: string; brand: string; colors: Record<string, string>; fonts: Record<string, string | null> }
interface RenderOptions {
  mode: 'edit' | 'student' | 'teacher'
  lang: 'en' | 'zh' | 'both'
  style: NoteStyle
  /** The address of a picture in the note; ink asks for the teacher's own handwriting, when there is one. */
  pic: (key: string, ink: boolean) => string
}
declare const kit: {
  fromRecord(record: unknown, layout: string, classLook?: unknown): NoteStyle
  vars(style: NoteStyle): string
  fontsFor(style: NoteStyle): string
  cssFor(body: NoteBody): string
  render(body: NoteBody, options: RenderOptions): string
  mathOutput?: 'html' | 'mathml'
}
export default kit
