"""Read-only dashboard API for the historical solar demonstration."""
import os
from datetime import date, datetime
from functools import lru_cache
from pathlib import Path
from zoneinfo import ZoneInfo
from datetime import date, datetime

import pandas as pd
from fastapi import FastAPI, HTTPException

app = FastAPI(title="Solar Performance Intelligence")
DATA = Path(__file__).resolve().parents[1] / "data" / "cleaned"


@lru_cache(maxsize=1)
def records():
    if os.getenv("DATABASE_URL"):
        import psycopg
        with psycopg.connect(os.environ["DATABASE_URL"]) as conn:
            cursor = conn.execute(
                "SELECT g.*, i.plant_name FROM solar.fact_generation g "
                "JOIN solar.dim_inverter i USING (inverter_id)"
            )
            frame = pd.DataFrame(cursor.fetchall(), columns=[c.name for c in cursor.description])
    else:
        frame = pd.read_csv(DATA / "fact_generation.csv")
        frame = frame.merge(pd.read_csv(DATA / "dim_inverter.csv"), on="inverter_id", validate="many_to_one")
    frame["date"] = pd.to_datetime(frame["date"]).dt.strftime("%Y-%m-%d")
    for column in ["ac_energy_kwh", "matched_ac_kwh", "expected_ac_kwh", "shortfall_kwh"]:
        frame[column] = pd.to_numeric(frame[column])
    return frame


@app.get("/api/dashboard")
def dashboard(plant: str = "", inverter: str = "", start: date | None = None, end: date | None = None):
    if start and end and start > end:
        raise HTTPException(422, "Start date must precede end date.")
    source = records()
    frame = source
    for field, value in [("plant_name", plant), ("inverter_id", inverter)]:
        if value:
            frame = frame[frame[field] == value]
    daily_all = frame.groupby("date")[["ac_energy_kwh", "matched_ac_kwh", "expected_ac_kwh"]].sum(min_count=1)
    # Use only the preceding calendar day's observed energy for the forecast.
    daily_all = daily_all.reindex(pd.date_range(source.date.min(), source.date.max()).strftime("%Y-%m-%d"))
    daily_all["forecast_kwh"] = daily_all["ac_energy_kwh"].shift(1)
    daily_all = daily_all.dropna(subset=["ac_energy_kwh"])
    if start:
        frame = frame[frame.date >= str(start)]
        daily_all = daily_all[daily_all.index >= str(start)]
    if end:
        frame = frame[frame.date <= str(end)]
        daily_all = daily_all[daily_all.index <= str(end)]
    daily_all.index.name = "date"
    paired = daily_all.dropna(subset=["forecast_kwh"])
    error = paired.ac_energy_kwh - paired.forecast_kwh
    expected = float(frame.expected_ac_kwh.sum())
    flags = frame[frame.low_performance_flag == 1]
    latest = flags.sort_values(["timestamp", "inverter_id"], ascending=[False, True]).head(20)
    return {
        "provenance": "Synthetic historical demonstration",
        "plants": sorted(source.plant_name.unique().tolist()),
        "inverters": source[["plant_name", "inverter_id"]].drop_duplicates().sort_values("inverter_id").to_dict("records"),
        "range": [source.date.min(), source.date.max()],
        "metrics": {
            "ac_mwh": round(float(frame.ac_energy_kwh.sum()) / 1000, 2),
            "performance_pct": round(float(frame.matched_ac_kwh.sum()) / expected * 100, 2) if expected else None,
            "shortfall_mwh": round(float(frame.shortfall_kwh.sum()) / 1000, 2),
            "flagged_intervals": len(flags),
            "forecast_days": len(error),
            "mae_kwh": round(float(error.abs().mean()), 2) if len(error) else None,
            "rmse_kwh": round(float((error.pow(2).mean()) ** 0.5), 2) if len(error) else None,
        },
        "daily": daily_all.reset_index().astype(object).where(pd.notna(daily_all.reset_index()), None).to_dict("records"),
        "alerts": [
            {
                "timestamp": str(row.timestamp), "plant": row.plant_name, "inverter": row.inverter_id,
                "actual_kwh": float(row.ac_energy_kwh), "expected_kwh": float(row.expected_ac_kwh),
                "summary": "Compare nearby inverters under the same conditions and review the inverter logs.",
            }
            for row in latest.itertuples()
        ],
    }


@app.get("/api/inverter-diagnostics")
def inverter_diagnostics(
    plant: str = "",
    inverter: str = "",
    start: date | None = None,
    end: date | None = None,
    selected: str = "",
    month: date | None = None,
):
    if start and end and start > end:
        raise HTTPException(422, "Start date must precede end date.")
    frame = records()
    for column, value in (("plant_name", plant), ("inverter_id", inverter)):
        if value:
            frame = frame[frame[column] == value]
    if start:
        frame = frame[frame.date >= str(start)]
    if end:
        frame = frame[frame.date <= str(end)]

    hourly = frame.groupby(["plant_name", "inverter_id"])["shortfall_kwh"]
    ranking = hourly.sum(min_count=1).rename("shortfall_kwh").to_frame()
    ranking["matched_hours"] = hourly.count()
    ranking = ranking.reset_index().sort_values(
        ["shortfall_kwh", "inverter_id"], ascending=[False, True]
    )
    ranking["shortfall_mwh"] = ranking.pop("shortfall_kwh") / 1000
    ranking = ranking.astype(object).where(ranking.notna(), None)
    ranked = ranking.to_dict("records")
    if not ranked:
        return {"ranking": [], "heatmap": None}

    inverter_ids = {row["inverter_id"] for row in ranked}
    selected = selected if selected in inverter_ids else ranked[0]["inverter_id"]
    detail = frame[frame.inverter_id == selected]
    # Keep a full month of cells, including dates and hours with missing telemetry.
    first = max(frame.date.min(), str(start)) if start else frame.date.min()
    last = min(frame.date.max(), str(end)) if end else frame.date.max()
    first_month, last_month = first[:7], last[:7]
    requested_month = str(month)[:7] if month else last_month
    period = pd.Period(max(first_month, min(last_month, requested_month)), freq="M")
    days = pd.date_range(max(first, str(period.start_time.date())), min(last, str(period.end_time.date())))
    hours = list(range(6, 18))
    cells = detail.groupby(["date", "hour"])["shortfall_kwh"].sum(min_count=1)
    rows = []
    for day in days.strftime("%Y-%m-%d"):
        values = [cells.get((day, hour)) for hour in hours]
        rows.append({"date": day, "values": [round(float(value), 3) if pd.notna(value) else None for value in values]})
    return {
        "ranking": ranked,
        "heatmap": {
            "inverter_id": selected,
            "month": str(period),
            "first_month": first_month,
            "last_month": last_month,
            "hours": hours,
            "rows": rows,
        },
    }


@app.get("/api/report")
def report(replay: bool = False):
    dates = sorted(records().date.unique())
    index = -1
    if replay:
        today = datetime.now(ZoneInfo("Asia/Kolkata")).date()
        index = (today - date(2024, 1, 1)).days % len(dates)
    selected = date.fromisoformat(dates[index])
    return dashboard(start=selected, end=selected)


# The container serves the built dashboard and API from one origin.
WEB_DIST = Path(__file__).resolve().parents[1] / "web" / "dist"
if WEB_DIST.is_dir():
    from fastapi.staticfiles import StaticFiles

    app.mount("/", StaticFiles(directory=WEB_DIST, html=True), name="dashboard")
