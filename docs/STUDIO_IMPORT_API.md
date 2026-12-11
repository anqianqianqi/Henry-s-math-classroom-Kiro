# Uploading problems from another app

Any app that produces `.henryproblem` files can put them into the classroom's
problem bank with one HTTP request per file. This page is the whole contract,
with clients you can copy.

- **Endpoint:** `POST https://henrymathclassroom.com/api/studio/import`
- **Auth:** an import key, or a teacher's Supabase access token, as a Bearer token
- **Body:** the `.henryproblem` file, optionally with its cropped diagram
- **Reply:** the bank row's id, so a later edit updates instead of duplicating

The route reads only the `Authorization` header and never a cookie, and it
answers cross-origin requests, so a browser-based app can call it directly.

## 1. Get a key

The fastest path for a one-click button. Two environment variables on the
site, set in the Vercel project settings, then redeploy:

| Variable | Value |
|---|---|
| `STUDIO_IMPORT_KEY` | a long random secret. Make one with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `STUDIO_IMPORT_TEACHER` | the teacher the uploads belong to, as an email or a user id |

Give the same key to the app, in its settings, never in its source. The key is
a teacher's full power over the bank: anyone holding it can add, update, and
read bank problems. It cannot touch students, grades, or anything else.

Prefer not to hold a key? The alternative is a teacher's own session token,
described at the end.

## 2. Send a file

```http
POST /api/studio/import
Authorization: Bearer <STUDIO_IMPORT_KEY>
Content-Type: application/json

{ "snapshot": "<the .henryproblem file contents, as a JSON string>" }
```

`snapshot` can be the raw file text or the parsed object; both are read with
the same parser the website's own importer uses. The reply:

```json
{ "id": "…", "created": true, "imageUrl": "…", "tagIds": ["…"], "skippedTags": [] }
```

- `201` means a new row was created, `200` that an existing one was updated.
- `tagIds` are the tags attached: existing tags are matched by name in either language, new ones are created.
- `skippedTags` names any tag that could not be created; the problem is still saved.

### Optional fields

| Field | Meaning |
|---|---|
| `bankId` | Update this row instead of inserting. Use the `id` you got back earlier. |
| `revision` | Your own content hash. Stored on the row, and returned by the listing below, so you can tell what is current. |
| `image` | `{ "base64": "…", "contentType": "image/png" }`: the diagram, already cropped. See the rule below. |
| `title` | Overrides the snapshot's title. |
| `maxPoints` | Overrides the snapshot's score, as a whole number. |
| `extraTagIds` | Tag ids to add on top of the snapshot's own tags. |
| `assign` | `[{ "classId": "…", "date": "next" }]`: also publish the problem to these classes. `date` is `YYYY-MM-DD` or `"next"`, the class's next session that is not cancelled. Sending a problem again moves its assignment instead of adding a second one. The reply then carries `assigned` (`classId`, `date`, `challengeId`) and `assignErrors` (`classId`, `error`); a failed assignment never undoes the import. |

### The diagram rule

A snapshot stores the whole original image plus a crop rectangle, and the
website shows exactly the picture it is given without cropping. So:

- **Full-frame crop, or no crop:** send the raw file. The embedded graph is used as is.
- **Partial crop:** crop the picture yourself and send it as `image`. The route refuses a partial crop without a picture, with a sentence saying so.
- **Big graphs:** the picture must be under 3 MB decoded, and the whole request under about 4 MB. Downscale to a long edge of 1600 px and set `"graph": null` in the snapshot you send.

## 3. Find what is already there

```http
GET /api/studio/import?basename=Exponent%2011
Authorization: Bearer <key>
```

returns `{ "items": [ { "id", "title", "sourceBasename", "sourceRevision", "imageUrl", "updatedAt" } ] }`
for rows whose snapshot had that `output_basename`. Without `basename` it lists
every row that came from a snapshot, newest first, up to a thousand.

## Removing a problem

```http
DELETE /api/studio/import?id=<bank id>
Authorization: Bearer <key>
```

removes a bank row that came from the Studio and returns `{ "deleted": true, "id" }` (with `"alreadyGone": true` when it was not there).
A row without a snapshot name, i.e. one typed on the site, is refused with 403. Copies already given to classes stay.

## Classes to assign to

```http
GET /api/studio/classes
Authorization: Bearer <key>
```

returns `{ "today", "classes": [ { "id", "name", "location", "sessions": [ { "id", "date", "start", "end", "number", "status" } ] } ] }`:
active classes, each with up to eight upcoming sessions. Use it to fill an "Assign to" picker.

## The class calendar

```http
GET /api/studio/week?start=2026-12-16
Authorization: Bearer <key>
```

returns the week (Monday to Sunday) holding `start`, default this week:
`{ "start", "end", "today", "meetingModeReady", "classes": [ { "id", "name", "location", "timezone", "mode", "meetingUrl", "students", "series": [ { "id", "weekday", "start", "end", "from", "until" } ] } ], "sessions": [ { "id", "classId", "date", "start", "end", "number", "status", "topic", "mode", "modeOverride", "inSeries", "problems": [ { "id", "title" } ], "recording" } ] }`.
`weekday` is 0 for Sunday. `mode` is `in_person`, `remote` or null; a session's mode is its own when `modeOverride` is true, else its class's.
`meetingModeReady` is false until migration `20261214_class_meeting_mode.sql` has run, and modes are then null.

## Changing classes

```http
POST /api/studio/classes
Authorization: Bearer <key>
Content-Type: application/json

{ "action": "add-weekly", "classId": "…", "weekday": 1, "start": "16:00", "end": "17:00" }
```

| action | fields |
| --- | --- |
| `create` | `name`, optional `description`, `location`, `mode`, `meetingUrl` → `{ classId }` |
| `update` | `classId`, any of `name`, `description`, `location`, `mode` (null clears), `meetingUrl`, `active` |
| `add-weekly` | `classId`, `weekday`, `start`, `end`, optional `from`, `until` → sessions generated from today on |
| `update-weekly` | `seriesId`, any of `weekday`, `start`, `end`, `until` → future sessions rebuilt |
| `delete-weekly` | `seriesId` → future sessions of it removed, past ones kept |
| `add-session` | `classId`, `date`, `start`, `end`, optional `mode` |
| `update-session` | `sessionId`, any of `start` + `end`, `mode` (null = the class's), `status`, `topic` |
| `delete-session` | `sessionId` |
| `add-recording` | `sessionId`, `url` (the class's shared Baidu folder link), optional `title`, `description` → a "recording" material on that session; the same link twice is a no-op |
| `detail` | `classId` → `{ today, meetingModeReady, class, students, upcoming, past }`: the class (as in the week view), its students, the next 8 sessions and the last 30, each session shaped as in the week view with its problems and recording link |
| `roster` | `classId` → `{ students: [{ id, name, email }] }`, students only, by name |
| `find-people` | `query` (2+ letters, name or email) → `{ people: [{ id, name, email }] }`, at most 20 |
| `add-student` | `classId`, `userId` → enrolls as a student; `alreadyIn: true` if already a member |
| `remove-student` | `classId`, `userId` → removes the student membership only; a teacher of the class stays |

Timetable changes use the same code as the dashboard calendar (`lib/classSchedule/operations.ts`), in the class's timezone. A refusal is `{ "error": "<sentence>" }` with 400, 404 for a missing class or session, or 409 when a mode is set before the migration.

## 4. The one-click button

What the button does, per file that is new or changed since it was last sent:

1. `POST` the file. Include `bankId` if you have one for it.
2. Store the returned `id` and your `revision` beside the file.
3. Show the sentence from `error` if the reply is not 2xx.

Send files one after another rather than all at once. Two parallel requests
that both introduce the same new tag can create it twice. A request takes well
under a second.

## Errors

| Status | Meaning |
|---|---|
| 400 | The snapshot could not be read, or the diagram needs cropping. `error` says which. |
| 401 | No key or token, or a token that has expired. |
| 403 | A valid token, but not a teacher's. |
| 413 | The picture is over 3 MB. |
| 500 | The key is set but its teacher is not, or the server failed. |

## Clients

### curl

```bash
curl -X POST https://henrymathclassroom.com/api/studio/import \
  -H "Authorization: Bearer $STUDIO_IMPORT_KEY" \
  -H "Content-Type: application/json" \
  --data-binary @<(node -e "console.log(JSON.stringify({snapshot: require('fs').readFileSync(process.argv[1],'utf8')}))" "Exponent 11.henryproblem")
```

### Node

`docs/examples/henry-import.mjs` is a complete client and command line with no
dependencies:

```bash
STUDIO_IMPORT_KEY=… node docs/examples/henry-import.mjs "Algebra/Exponent 11.henryproblem"
```

or, from your own code:

```js
import { importHenryProblem } from './henry-import.mjs'
const result = await importHenryProblem({
  site: 'https://henrymathclassroom.com',
  token: process.env.STUDIO_IMPORT_KEY,
  snapshotText: await fs.readFile(path, 'utf8'),
  bankId: savedId,        // optional
  revision: myHash,       // optional
})
```

### Python

Standard library only:

```python
import json, urllib.request

def upload(path, key, site="https://henrymathclassroom.com", bank_id=None, revision=None):
    body = {"snapshot": open(path, encoding="utf-8").read()}
    if bank_id: body["bankId"] = bank_id
    if revision: body["revision"] = revision
    request = urllib.request.Request(
        f"{site}/api/studio/import",
        data=json.dumps(body).encode("utf-8"),
        headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            return json.load(response)          # {"id": ..., "created": ...}
    except urllib.error.HTTPError as error:
        raise RuntimeError(json.load(error).get("error", f"HTTP {error.code}")) from None
```

If your app already has the Prettify Homework tools, `tools/site_upload.py`
does all of this plus cropping and downscaling.

### Browser

The route allows any origin, so `fetch` from a web app works as-is. Remember
that a key placed in browser code is visible to anyone who can open the app.

## Using a teacher's token instead of a key

For an app that signs the teacher in itself. Get a token from Supabase Auth:

```http
POST https://<project>.supabase.co/auth/v1/token?grant_type=password
apikey: <anon key>
Content-Type: application/json

{ "email": "<teacher email>", "password": "<password>" }
```

The reply's `access_token` is the Bearer token for an hour; `refresh_token`
gets a new one at `?grant_type=refresh_token`. Sign in once and reuse the token:
Supabase refuses too many sign-ins from one network in a short window. The
project URL and anon key are the public `NEXT_PUBLIC_SUPABASE_*` values from
the site's `.env.local`.
