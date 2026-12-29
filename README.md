# Early

Student, intern and junior jobs in Israel, read straight from companies' own careers pages. No sign-up, no agencies, no sponsored posts.

## How it works
- `pipeline/` runs every 3 hours (GitHub Action). It reads each company's own careers source (Greenhouse, Lever US/EU, Ashby, SmartRecruiters, Comeet, or a custom reader for sites like Elbit, IAI, Strauss, Osem, Ness, Amazon, Apple and the Be'er Sheva municipality), keeps only student, intern and junior roles in Israel, and writes static JSON to `data/`.
  - Coverage is deliberately limited to sources we may read: companies with no readable feed are listed as careers-page links (`"type": "link"` with the reason in `note`).
  - Not read on purpose: job aggregators (AllJobs, Drushim, Jobify360, LinkedIn); government ministries on gov.il (its data API refuses requests from outside its own page); Workday career sites (they answer Node's requests with HTTP 429); sites behind bot challenges (Rafael, Tnuva).
  - `adapters/datagov.js` can read job tables on data.gov.il, but no source uses it: the portal's robots.txt disallows `/api/`.
  - It drops "junior" ads that ask for 3+ years of experience, merges reposted duplicates, and tags jobs with practical facts from the ad text (part-time, no experience needed, flexible hours, flexible during exams, reservist-friendly, hybrid, remote).
  - Each job gets a `role` (Software, QA, Data/AI, Hardware, Engineering, Cyber, IT, Product & Design, Sales, Marketing, Customer Success, Finance, HR, Operations, Admin, Legal), modelled on the job-function filters of LinkedIn and Indeed (`pipeline/roles.js`, list in `data/roles.json`).
  - `data/closed.json` remembers jobs that left a company's feed for 30 days, so saved and applied jobs show "Closed" instead of vanishing.
- The site (`index.html`, `css/app.css`, `js/`) reads `data/*.json` in the browser. There is no backend and no account; saved jobs, applications and saved searches stay in the visitor's browser and can be exported to a file.

## Settings (`js/config.js`)
- `contactEmail`: the address the "For employers" page opens. Empty until you set one; the page then says contact details are coming soon.
- `analytics`: cookie-free visit and click counting, off until you pick Plausible or Umami and sign up there. It never runs on localhost or for visitors with Do Not Track / Global Privacy Control. Events: `Apply` (company, role, level), `Save`, `Applied`, `Search` (role and level only, never the words typed), `Employer contact`.

## Community: profiles, CVs, people and chat (Supabase)
Browsing jobs never needs an account. Signing in adds a profile (photo, city, profession, education, military or national service, work experience, CV), a People directory, connections, and chat (a room per profession plus private messages). Without Supabase configured, the profile is saved in the browser only and still powers "Jobs for you".

One-time setup:
1. Create a free project at supabase.com.
2. SQL Editor -> New query -> paste `supabase/schema.sql` -> Run. It creates the tables, access rules (row-level security), the `avatars` and `cvs` storage buckets, and the chat rooms.
3. Authentication -> URL Configuration: set the Site URL to the site's address (and add it under Redirect URLs).
4. Optional: Authentication -> Providers -> Google, to allow "Continue with Google". Email sign-in links work without this.
5. Project Settings -> API: copy the Project URL and the `anon` public key into `supabaseUrl` and `supabaseAnonKey` in `js/config.js`.

Who sees what: profiles and CVs are visible to every signed-in member unless the person hides their profile; private messages only to the two people. Everyone can edit and delete only their own data, and can delete their account from the profile page. Reports filed from the site are in the `reports` table (Supabase dashboard).

## Ads (off by default)
`js/config.js` -> `ads`. Ads appear only in three places (home page between sections, under the filters on the Jobs page, and below the job results) and are always labelled "Sponsored"; never inside the job list or on job cards.
- `provider: 'direct'`: ads you sell yourself, listed in `ads.direct` (title, text, link, optional image, dates, and optional targeting by profession or area, matched in the visitor's browser).
- `provider: 'adsense'`: Google AdSense, with your client id and slot ids. AdSense sets cookies, so add a consent banner and update the site's "no cookies" wording first.
- Add `?ads=preview` to the address to see sample ads in all three places.
- With visit counting on, `Ad view` and `Ad click` events are counted per slot and sponsor, so you can report numbers to sponsors.

## Brand
The logo is a staircase of cream bricks rising to one violet brick: your first job on top. It is inline SVG in `index.html`; `node pipeline/tools/make-icons.js` redraws the PNG app icons.

## Run locally
```bash
npm install
npm run jobs
python3 -m http.server 3000
```
Then open `http://localhost:3000`. Tests: `npm test`.
