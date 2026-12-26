# The offline website

The land pages (`components/land`, `widgets/*/web`) running on one PC without a server, for trying a teacher's
website with made-up students. `offline/` holds only what differs from the live site: where the data comes from
(`source.ts`), the preview bar and the page address (`main.tsx`).

- Build: `npm run build:offline`, then copy `dist-offline/` to `ClassLand\Apps\Website`.
- Data: `ClassLand\Teachers\<Name>\` holds `style.json`, `Land\*.json`, `Website\notes.json`, `Website\preview.json`.
  Sample note pictures are in `Website\notes\<id>\pics`. Notes the teacher shares from the Studio (`Notes\shared`) are
  added, and replace the sample for the same lesson, except when the page was opened by double-click.
  No teacher's data, pictures or class material belongs in this repository.
- Served by the Studio, files are read fresh on each load. Opened by double-click, the pages use `Website\files.js`,
  a copy of those files; write it again after changing any of them.
- Whatever a visitor tries is kept in that browser only.

To go live, fill the same `LandHost` (`lib/land/snapshot.ts`) from the database and render `LandPage`.
