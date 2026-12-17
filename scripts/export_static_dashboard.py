"""Export the synthetic dashboard inputs without publishing the full telemetry CSV."""
import csv
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data" / "cleaned"
OUTPUT = ROOT / "web" / "dist" / "solar-demo.json"
HOURS = list(range(6, 18))


def export():
    with (DATA / "dim_inverter.csv").open(encoding="utf-8", newline="") as source:
        inverters = {
            row["inverter_id"]: {"inverter_id": row["inverter_id"], "plant_name": row["plant_name"]}
            for row in csv.DictReader(source)
        }
    days = {}
    alerts = []
    with (DATA / "fact_generation.csv").open(encoding="utf-8", newline="") as source:
        for row in csv.DictReader(source):
            inverter = row["inverter_id"]
            date = row["date"]
            day = days.setdefault((inverter, date), {
                "inverter": inverter, "date": date, "ac": 0.0,
                "matched": None, "expected": None, "loss": [None] * len(HOURS),
            })
            day["ac"] += float(row["ac_energy_kwh"])
            for key, column in (("matched", "matched_ac_kwh"), ("expected", "expected_ac_kwh")):
                if row[column]:
                    day[key] = (day[key] or 0) + float(row[column])
            if row["shortfall_kwh"]:
                index = HOURS.index(int(row["hour"]))
                day["loss"][index] = (day["loss"][index] or 0) + float(row["shortfall_kwh"])
            if row["low_performance_flag"] == "1":
                alerts.append({
                    "timestamp": row["timestamp"],
                    "plant": inverters[inverter]["plant_name"],
                    "inverter": inverter,
                    "actual_kwh": float(row["ac_energy_kwh"]),
                    "expected_kwh": float(row["expected_ac_kwh"]),
                })
    for day in days.values():
        for key in ("ac", "matched", "expected"):
            if day[key] is not None:
                day[key] = round(day[key], 6)
    snapshot = {
        "inverters": [inverters[key] for key in sorted(inverters)],
        "hours": HOURS,
        "days": sorted(days.values(), key=lambda day: (day["date"], day["inverter"])),
        "alerts": alerts,
    }
    OUTPUT.write_text(json.dumps(snapshot, separators=(",", ":"), allow_nan=False), encoding="utf-8")
    print(f"Exported {len(days):,} inverter-days to {OUTPUT.name} ({OUTPUT.stat().st_size:,} bytes).")


if __name__ == "__main__":
    export()
