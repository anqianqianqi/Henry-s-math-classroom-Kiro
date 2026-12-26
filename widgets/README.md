# Widget packages

One folder per widget. The same package runs on the live site and in the offline website.

```
widgets/<id>/widget.json   what it is, in the shape lib/widgets/shapes/widget.schema.json
widgets/<id>/web/          its website parts: ClassSection, HomeCard, Page (only those it uses)
widgets/<id>/page/         only if needed: plain drawing code the app and the website share
widgets/<id>/NOTE.md       one page for whoever fixes it next
```

- A website part receives `WidgetPartProps` (`lib/widgets/contracts.ts`) and nothing else. It does not use the
  database, `fetch` or `next/*`: the page that shows it loads the data and saves for it.
- `widget.json` holds the widget's name in English and Chinese, because the teacher's app reads it too. Every other
  word goes through `t()`, as everywhere on the site.
- Colors, characters and names come from the teacher's style by job ("main color"), never from a teacher by name.
- `isOn` is the one rule for on and off. Ask it before showing, before saving and before scheduled work.
  Off hides and refuses new work. It never deletes.

Features that are not packages yet are listed in `lib/widgets/registry.ts`.
