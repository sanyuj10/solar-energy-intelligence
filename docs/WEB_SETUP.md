# React dashboard setup

This edition uses the bundled synthetic 2024–2025 solar data for three fictional plants.
The performance chart compares weather-matched actual generation with the existing weather-adjusted baseline.
The forecast tab backtests a previous-calendar-day baseline and scores only dates with both actual and prior-day observations.
The alerts show existing flagged intervals with templated checks.

## Start on Windows with Docker Desktop

From the extracted project folder, open PowerShell and run:

```powershell
Copy-Item .env.example .env
notepad .env
docker compose up --build -d
```

Set a long password containing letters and numbers before running Docker Compose. The database
loads the included CSVs when the PostgreSQL volume is first initialized.

- Dashboard: http://localhost:8000
- API docs: http://localhost:8000/docs
- n8n: http://localhost:5678

In n8n, create the local owner account and import `workflows/historical_report.json`.
Run the workflow manually and inspect **Format report**. Activating it schedules the report
at 9 a.m. India time. It processes one historical day per calendar day, cycles back to the beginning at the end, and saves the report in the n8n execution output. Email delivery and Gemini summaries require further configuration.

## Run without Docker

From the project folder:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn src.api:app
```

Open a second PowerShell terminal at the project folder:

```powershell
cd web
npm ci
npm run dev
```

Open the URL printed by Vite. Without a DATABASE_URL, the API uses the bundled cleaned CSVs.
Set DATABASE_URL before starting the API to use the PostgreSQL tables instead.

## Publish later

Deploy the Compose stack to a cloud server and configure an HTTPS reverse proxy for the web dashboard.
The Compose ports default to loopback. Keep the n8n editor access restricted and leave the database
on the internal Docker network. Store .env only on the server or in your private setup.
