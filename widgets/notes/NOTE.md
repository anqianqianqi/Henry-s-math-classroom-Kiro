# Class notes

A note for each class: header, big ideas, the parts of the lesson, a summary. English and Simplified Chinese in one
file. Two layouts, chosen by the widget's form: `math` (Henry's page) and `reading` (books, new words, who/what/how/why).

| Folder | What it is |
| --- | --- |
| `page/` | Draws a note. Used by the editor, the PDFs and the website, so all three always match. |
| `app/` | The Studio half: `app.js` shows the list, `editor.*` is the editor (in a frame), `notes.py` does the work. |
| `web/` | The website half: `NoteView` draws one note, `ClassSection` lists a class's notes (off in `widget.json`: a land's class page already links each lesson to its note), `types.ts` says what a shared note holds. |
| `samples/` | Finished examples, copied into the teacher's Notes the first time. |
| `tests/` | `python -m unittest discover -s widgets/notes/tests` |

**Where notes live:** `Notes/drafts/<id>` is the teacher's copy, with student answers and names. `Notes/shared` is the
only folder a website may read. It is written by `studentCopy` (page/render.js) and `student_copy` (app), which leave out
answers, names, times and unused pictures. A test checks this. Never add `drafts` or `PDF` to `owns.public`.

**To change something**
- A teacher's colors, fonts, names, pens: their style record, not here. `page/style.js` reads it.
- A new kind of block: `page/blocks_reading.js` (or `render.js`), its place in `page/layouts.js`, its form in
  `app/notes_form.py`. All three, or saving refuses it.
- A new layout: a new entry in `page/layouts.js` and `app/notes_form.py`, a `look_*.js`, and a form in `widget.json`.
- Math in `$...$` is drawn by KaTeX; the website draws it as MathML because a stylesheet cannot reach a shadow root.
  `page/katex` is for the app only; the website takes KaTeX from npm.
- `page/index.js` sets the load order, and the PDF maker reads its import lines. Keep one import per line.
- Notes made before layouts existed have none written in them; they are math notes.
