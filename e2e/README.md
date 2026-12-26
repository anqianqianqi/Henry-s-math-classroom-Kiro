# Page tests

They open every page of the built site in a real browser, as a visitor, a
student and a teacher, and then again with each widget switched off.

```
npm run test:pages      build with made-up settings, then test (about 5 minutes)
npx playwright test     test again without building
```

The first time, get the browser: `npx playwright install chromium`.

**They never touch the live database.** `env.mjs` holds the only settings used,
all made up. `fake-db/` is a small stand-in for Supabase that lives in memory on
the same computer, and the browser is not allowed to reach anything else.
`onlyMadeUp.ts` stops the run if the build holds a real address. Never point
these tests at a preview site: a preview may use the live database.

| To do this | Change this |
|---|---|
| Add a page | `pageList.ts`: who opens it, and words that show it loaded |
| Give a page something to show | `fake-db/rows.mjs`, made-up people only |
| Add a widget | Nothing. Every widget in `lib/widgets/registry.ts` is tested |

What they do not check: who may read or change what. The stand-in database lets
everyone read everything, so those rules need tests against a real one.
