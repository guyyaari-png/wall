# Wall

Student, intern and junior jobs in Israel, read straight from companies' own careers pages. No sign-up, no agencies, no sponsored posts.

## How it works
- `pipeline/` runs every 3 hours (GitHub Action). It reads each company's own careers source (Greenhouse, Lever, Ashby, SmartRecruiters, Comeet, or a custom reader for sites like Elbit, IAI, Strauss, Osem and Ness), keeps only student, intern and junior roles in Israel, and writes static JSON to `data/`.
  - It drops "junior" ads that ask for 3+ years of experience, merges reposted duplicates, and tags jobs with practical facts from the ad text (part-time, no experience needed, flexible hours, flexible during exams, reservist-friendly, hybrid, remote).
  - Each job gets a `role` (Software, QA, Data/AI, Hardware, Engineering, Cyber, IT, Product & Design, Sales, Marketing, Customer Success, Finance, HR, Operations, Admin, Legal), modelled on the job-function filters of LinkedIn and Indeed (`pipeline/roles.js`, list in `data/roles.json`).
  - `data/closed.json` remembers jobs that left a company's feed for 30 days, so saved and applied jobs show "Closed" instead of vanishing.
- The site (`index.html`, `css/app.css`, `js/`) reads `data/*.json` in the browser. There is no backend and no account; saved jobs, applications and saved searches stay in the visitor's browser and can be exported to a file.

## Brand
The logo is a staircase of cream bricks rising to one orange brick: your first job on top. It is inline SVG in `index.html`; `node pipeline/tools/make-icons.js` redraws the PNG app icons.

## Run locally
```bash
npm install
npm run jobs
python3 -m http.server 3000
```
Then open `http://localhost:3000`. Tests: `npm test`.
