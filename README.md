# AI Career Assistant

A clean, modern, mobile-friendly web app for job seekers powered by Groq (`openai/gpt-oss-120b`).

## Features

1. **ATS Screener** — Paste a job description to get an ATS compatibility score out of 100, matched keywords, missing keywords, and actionable fixes.
2. **Resume Improver** — Rewrite weak or passive resume bullets into impact-driven statements and generate a tailored cover letter.
3. **Mock Interview** — Practice with resume-grounded interview questions and receive instant per-answer scoring (out of 10), strengths, improvements, and tailored sample answers.

## Privacy ("No Storage")

- Resumes (`.pdf` or `.txt`) are parsed directly in browser memory (`pdf.js` / `FileReader`).
- **Zero persistence**: nothing is saved to `localStorage`, `sessionStorage`, `IndexedDB`, cookies, or a database. Refreshing or clicking **Clear Resume & Reset** wipes the resume immediately.

## Running Locally

Open `index.html` directly in your browser, or run the included zero-dependency PowerShell static server:

```powershell
.\serve.ps1
```

Then open `http://localhost:8080`.

## API Key Note

`config.js` is listed in `.gitignore` so your Groq API key is not committed when pushing to GitHub. You can also enter or override your key anytime via the **API Key** button in the top bar (stored in memory only).
