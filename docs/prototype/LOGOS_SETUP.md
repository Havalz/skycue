# Logos setup (L1): the Snap Cloud bucket

Haval does these steps in the Snap Cloud dashboard. Claude wrote them and never
handles keys. No secret is needed: the Lens reads the bucket as the signed-in
Snapchat user with the publishable key that is already in the project.

The SQL is in `supabase/migrations/20261204180000_logos_bucket.sql` (the
documented migration). Steps 1 and 2 below are the same thing, done by hand in
the dashboard; use either the SQL (recommended) or the UI, not both.

## What it gives

- A **private** bucket `logos`: no public URLs.
- Only **SVG** files (`image/svg+xml`), at most **64 KB** each.
- Signed-in users (the Lens, through Snapchat sign-in) can **list and
  download** logos. Nobody can upload, change or delete from the Lens: there is
  no write policy, so row level security denies it.
- Designers upload from a laptop in the dashboard, which is allowed because
  the dashboard acts with the service role.

## Steps

1. **Open the project.** <https://cloud.snap.com/> → project **skycue**.

2. **Run the migration.** SQL Editor → New query → paste the whole file
   `supabase/migrations/20261204180000_logos_bucket.sql` → Run. It:
   - creates the bucket `logos` (private, 64 KB limit, `image/svg+xml` only),
     or updates those settings if it exists;
   - adds one policy on `storage.objects`: *"logos: signed-in users can list
     and read"*, `SELECT`, role `authenticated`, `bucket_id = 'logos'`.

   UI alternative (instead of the SQL):
   - Storage → **New bucket** → name `logos`, **Public bucket off**,
     **Restrict file upload size** 64 KB, **Allowed MIME types**
     `image/svg+xml` → Save.
   - Storage → Configuration → **Policies** → bucket `logos` → **New policy**
     → *For full customization* → name *logos: signed-in users can list and
     read*, allowed operation **SELECT only**, target role **authenticated**,
     definition `bucket_id = 'logos'` → Review → Save.
   - Do **not** use the quick template that ticks SELECT, INSERT, UPDATE and
     DELETE: the Lens must not write.

3. **Verify** (SQL Editor, read only). Run the three queries at the end of the
   migration. Expected:
   - `logos | false | 65536 | {image/svg+xml}`
   - `relrowsecurity = true`
   - exactly one policy for `logos`: `SELECT`, `{authenticated}`.

4. **Upload test logos.** Storage → `logos` → Upload → pick both files from
   `docs/prototype/logos/`:
   - `peaks.svg`: a valid original mark (two peaks, a sun, a base line).
   - `badge.svg`: deliberately invalid (uses a transform). Upload it
     to see the rejection path on the Lens ("Logo rejected · has a transform").

   Upload at the bucket root, not in a folder: the Lens lists the root only.
   A file over 64 KB or not SVG is refused by the bucket itself.

5. **Check on the Lens.** Compose → **Logos**. The card lists up to 4 logos,
   newest first, each as a dot preview with its name. Pick one: it becomes the
   finale of the current show and is checked for safety like any scene.

## Notes

- **Anonymous sign-in stays off.** Without a Snapchat sign-in the Lens shows
  "Logos unavailable" and the show plays on; nothing depends on the network.
- **Grants.** `storage.objects` is owned by Supabase; its grants to
  `authenticated` are part of the platform and are not changed here. Access is
  decided by RLS, which is always on for that table.
- **What a logo may contain.** Only `<path d="...">` elements with the
  commands M L H V C S Q T Z (absolute or relative), and an optional `viewBox`
  on the root. The Lens rejects, with a short reason, transforms, scripts and
  event handlers, images, text, external references (`href`, `url(...)`,
  DOCTYPE), any other element, arcs (`A`), and files over 64 KB. Designers
  should convert text and shapes to paths, flatten transforms and remove
  clip paths before export. Stroke and fill are ignored: drones follow the
  path outlines.
- **Names.** The file name is the logo's name on the Lens (without `.svg`).
  Short names read best: a tile shows about 6 cm of name and the status row
  ("Logo · <name> · N drones") about 5 characters; longer names are cut with
  "…" (text is never shrunk below the label size). Use plain names such as `ring.svg`, and
  no real brands in this demo project.
- **Removing a logo.** Storage → `logos` → select → Delete (dashboard only).
