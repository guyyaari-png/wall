# done.

משרות סטודנט, התמחויות ומשרות ג׳וניור מכל החברות בישראל, במקום אחד ומתעדכן אוטומטית.
A Hebrew, right-to-left job board for students and juniors: jobs by sector, companies, and a My Jobs tab (saved jobs, application tracking, search alerts).

## How it works
- `pipeline/` fetches jobs on a schedule from each company's own careers source (Comeet, Greenhouse, Lever, custom readers for sites like Rafael and Elbit), keeps only student, intern and junior roles, and writes static JSON to `data/`.
- The site (`index.html`, `css/app.css`, `js/`) reads `data/*.json` in the browser. There is no backend.
  - `js/jobs.js`: tabs, job board, filters, companies, My Jobs.
  - `js/app.js`: shared helpers (storage, toast, installing the app).

## Run locally
```bash
python3 -m http.server 3000
```
Then open `http://localhost:3000`. Before the pipeline has run, use the sample data: `http://localhost:3000/?data=dev/sample-data/`.

Saved jobs, applications and alerts are stored only in the visitor's browser (no accounts).
