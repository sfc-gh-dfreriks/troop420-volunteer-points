# Troop 420 Adult Volunteer Points

A public, static volunteer-points tracker for Troop 420 families, hosted on GitHub Pages. It implements the
**2026 points list**: the "Troop 420 Points & Routes" sheet (tabs *Roles & Events Points* and *4 Routes to 200*).

| Who | Can do |
| --- | --- |
| Anyone (public) | See family standings and each family's tracker, the points list (with who holds each post and which are open) and the rules. Submit a claim for work they weren't credited for. |
| Volunteer committee (admin login) | Approve or reject claims (with audit flags), add entries, import TroopWebHost, set targets, manage households, publish, export CSV. |

## What it enforces (from the points sheet)

- **Points list:** every role and activity on the sheet, with its points, description, current holder and open status, lives in `rules.js` (`CATALOG`). Edit it there when the sheet changes. Roles dropped from the sheet are kept as *retired* so older lines still show, but they can't be claimed.
- **Targets:**
  - 200 per family per year, January to December.
  - 100 for a first-year family (ticked on Committee → Families & targets).
  - Committee overrides set in confidence. Only the number is stored, never the reason.
- **Adult registration** is credited automatically from the roster: 20 for one registered adult, 50 for two or more.
- **No caps.** Every meeting, board and shift counts.
- **Where the sheet's two tabs disagree, the roles tab wins.** For example the Fundraising Committee Chair is 100, so the "committee family" route adds up to 250. "Adult lead for a weekly Scout meeting" (10 each) comes from the routes tab.
- **Not yet scored:** Tree Lot Assistant has no points on the sheet; it is listed but not claimable until a value is set.
- **Audit flags in the approval queue:**
  - points that differ from the points list (whole multiples of a per-event rate are fine), or a retired role;
  - date outside the year, or in the future;
  - registered-adult roles claimed by an unregistered adult;
  - YPT not current;
  - post already claimed;
  - work that falls inside a post the adult holds (no double counting);
  - possible duplicates;
- **Committee access:** a few admins sign in with their own email and password, held only in Supabase and listed in `admins`. Admins can approve their own lines; their roster name is recorded on each approval. To set it up, add them under Authentication → Users, run `supabase/admin_cutover.sql`, then set each admin's roster name (the setup guide has the exact statements; it isn't kept in this public repo).
- **Standings** are listed alphabetically and show "Target met" or progress ("120 of 200"). Recognition tiers (Commitment met 200, Silver 250, Gold 300, Platinum 400+) are kept in `rules.js` for the end-of-year summary and are not shown on the site.
- **Existing lines keep the points they were approved at.** Lines approved under the old list are not re-scored.

## TroopWebHost import

The **Event Participation Annual Summary** export (`.XLS`) is a per-person annual total, not a list of events. On the
**Committee → Import TroopWebHost** tab the file is parsed **in the browser** and converted as follows:

- **Adult** camping nights, plus cabin nights, become overnight-adult trips: 2 nights = 1 trip = 25 points.
- **Adult** service hours, plus conservation hours, become service credits: every 3 hours = 10 points.
- **Scout** rows are only used to count Scouts per family surname; the annual summary never stores youth names.
- Households are grouped by surname. Move adults in different-surname households on the **Adults** tab; the move is remembered on re-import.
- **Scouts and their adults.** Uploading **Adult Involvement** (report 57107) also offers to save which Scouts belong to which adults. The committee sees them on the **Adults** tab (a Scouts column per adult, and a Scout → adults table that flags parents in different households). Links can be added or removed by hand. They live in the admin-only `scout_links` table, are never published, and are not available in test mode.
- Re-importing a year replaces only that year's TroopWebHost lines. Approved claims, targets and household moves are kept.

The conversion ratios live in `config.js → twh`. They are committee policy, so adjust them there.

**Leadership and event-lead credit.** Also upload **Adult Leaders By Position** (report 54040) and **Export Events To Excel** (report 53104). Pull both with `python3 twh_export.py --login --preset volunteer-points` from [troop420-tools](https://github.com/sfc-gh-dfreriks/troop420-tools).

- Positions such as Assistant Scoutmaster, Treasurer or Committee Chair earn post credit.
- An adult named in an event's **Leaders** column earns lead credit for that event's type. For example, leading a Community Service food drive earns the service project lead rate (25).
- Both kinds of credit arrive as **pending suggestions** in the approval queue. The committee confirms them, one at a time or with the bulk button for lines that have no flags. Re-importing never duplicates a suggestion and never changes a decision already made.
- **Attendance credit** comes from **Export Event Participation To Excel** (report 45935):
  - adults on a High Adventure trek (such as Sea Base) earn 60 for a week in the field;
  - a summer camp week earns 60;
  - Wood Badge earns 40, PTC 40, IOLS 25, and other adult training 15.
  The camping nights from those events are taken out of the annual overnight credit, so no night is counted twice.
- The mappings are in `config.js` → `twhPositions`, `twhEventLeadTypes` and `twhAttendance`.

Everything that TroopWebHost does not record comes in through **Log missing credit** and committee approval. That includes committee posts, boards of review, driving other Scouts, grubmaster, merit badge counselling and training.

## Modes

**Demo (default).** Works on GitHub Pages immediately. It shows fictional sample families, and all data stays in the visitor's browser (localStorage). The admin passphrase is in `config.js`. Use it to try the workflow; it is **not** shared and **not** secure.

**Live (Supabase, free tier).** This mode gives shared data and a real admin login. To set it up:

1. Create a project at supabase.com.
2. Open the **SQL Editor**, paste `supabase/schema.sql` and run it.
3. Go to **Authentication → Users → Add user** and create one user (email and password) for each committee member.
4. Register each committee member as an admin:
   ```sql
   insert into admins (email, adult_name, is_chair) values ('chair@example.org', 'Anders Halvorsen', true);
   ```
   `adult_name` must match the name on the roster exactly (format "First Last"). This is what blocks self-approval.
5. Turn off public sign-ups under **Authentication → Providers → Email → disable "Allow new users to sign up"**.
6. Copy the **Project URL** and **anon public key** into `config.js`, then commit. The anon key is designed to be public; row-level security does the protecting:
   - The public reads approved lines only, through the `public_entries` view. Claimant emails are hidden.
   - Anyone can insert, but only `pending` claims.
   - Only admins can update, delete, import, or change targets.
   - `scout_links` (youth names) is readable and writable by admins only.

**Projects set up before Scout links.** Run `supabase/test_mode_off.sql`, set `TEST_MODE: false` in `config.js`, make sure every `admins` row has `adult_name`, then run `supabase/scout_links.sql`, `supabase/twh_sync.sql` and `supabase/points_2026.sql`. The first two refuse to run while test mode is still on.

## Sync from TroopWebHost

`twh_sync.py` in [troop420-tools](https://github.com/sfc-gh-dfreriks/troop420-tools) keeps **families → adults → youth** and **activities** in step with TroopWebHost:

```
cd troop420-tools
T420_ADMIN_PASSWORD=... python3 twh_sync.py --email you@example.org --dry-run   # pull, show counts, write nothing
T420_ADMIN_PASSWORD=... python3 twh_sync.py --email you@example.org             # pull and write
```

- A browser window opens for you to log in to TroopWebHost (it has a reCAPTCHA, so this can't be unattended). The script then signs in to this site's Supabase as **you**, a committee member, so the database rules apply. No service key is used.
- It pulls 57107 (who shares which Scouts), 46013 / 46012 (adult and Scout directories), 53104 (the whole calendar, including tree lot shifts and event leaders), 45935 (participation and drivers), 59976 (future sign-ups) and 62731 (drivers who didn't stay). Money columns (charges, balances, budgets) and medical / SYT compliance are never read.
- **Families:** adults who share a Scout form one family. An adult already on the roster keeps the household the committee gave them, and merges in `__familyAlias` still apply.
- **Youth:** each Scout belongs to the family of their linked adults.
- **Activities and participation:** each event is stored with who led it (adult in charge / event lead), who drove, who attended and who has signed up. Each adult's line in the family tree shows their activity for the year (attended · led · drove · signed up), and Committee → Activities lists every event, filterable by type.
- Anyone no longer in TroopWebHost is **marked inactive, never deleted**, and their points lines are kept. Inactive marking only happens when the full directory was pulled.
- The committee sees it all on **Committee → Families, adults & youth** (a collapsible family → adults → youth tree, with a last-sync banner) and **Committee → Activities**.
- **In test mode** the youth tables can't be read (they would be open to anyone with the link). Instead, upload **Adult Involvement (57107)** on the Families, adults & youth tab: youth are filled in for that browser session only, never saved, and cleared on reload.
- **Points are not created by the sync.** Upload the CSVs it saves (in `troop420-tools/exports/`) on **Committee → Import TroopWebHost**, as before, to get points suggestions.
- On the first run, check the printed counts with `--dry-run`. If a directory's name columns aren't recognised, the script stops and lists the headers it found.

## Privacy

The document's design is that every family sees every family's total. On a public site, that means "everyone on the internet". Adult names and family totals are published; youth names are not. If the committee wants totals visible only to troop families, keep the repository public but put the site behind a shared link, or switch the `public_entries` read policy to `authenticated` and give families logins.

Scout names are kept for one purpose: so the committee knows each family's adults and youth, and who attended which activity. They are stored only in `youth`, `scout_links` and `attendance`, which only signed-in committee members can read, and they never appear on the public pages or in the CSV export. The troop should agree to keeping them, in line with Scouting America Youth Protection guidance. To remove them: `delete from attendance; delete from scout_links; delete from youth;`.

Do **not** commit TroopWebHost exports to this repository. `.gitignore` blocks `*.xls` and `*.xlsx`.

## Releasing

Before committing a change, run `tools/bump_version.sh`. It stamps the script and style links in `index.html` with a new version, so visitors get the new files straight away instead of a copy GitHub Pages lets browsers cache for 10 minutes.

## Run locally

```
python3 -m http.server 8000   # then open http://localhost:8000
```

There is no build step. The vendored libraries are SheetJS (XLS parsing) and supabase-js.

## Previewing an export from the command line

```
node tools/twh-preview.js "Event Participation Annual Summary <timestamp>.XLS" 2026 [--csv out.csv]
```

This runs the same ingest and rules code as the site. It prints family totals and targets, and lists families that have Scouts but no adult row. Nothing is uploaded. The Cortex Code skill that documents the export → preview → import workflow is in `skills/troopwebhost-export/SKILL.md`.

## Supabase setup guide

A step-by-step Word guide that includes the complete `schema.sql` is in `docs/Troop420_Supabase_Setup_Guide.docx`. To regenerate it after editing the schema, run `python3 tools/build_supabase_guide.py`.
