CREATE SCHEMA IF NOT EXISTS solar;
SET search_path TO solar;

CREATE TABLE IF NOT EXISTS dim_date (
 date DATE PRIMARY KEY, year INTEGER NOT NULL, month_number INTEGER NOT NULL CHECK(month_number BETWEEN 1 AND 12),
 month_name TEXT NOT NULL, year_month TEXT NOT NULL, quarter TEXT NOT NULL, weekday TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS dim_inverter (
 inverter_id TEXT PRIMARY KEY, plant_id TEXT NOT NULL, plant_name TEXT NOT NULL,
 state TEXT NOT NULL, rated_capacity_kw NUMERIC NOT NULL CHECK(rated_capacity_kw>0),
 model TEXT NOT NULL, commission_date DATE NOT NULL
);
CREATE TABLE IF NOT EXISTS weather_hourly (
 plant_id TEXT NOT NULL, timestamp TIMESTAMP NOT NULL, irradiance_w_m2 NUMERIC NOT NULL CHECK(irradiance_w_m2>=0),
 ambient_temp_c NUMERIC NOT NULL, module_temp_c NUMERIC NOT NULL, module_temp_imputed SMALLINT NOT NULL CHECK(module_temp_imputed IN (0,1)),
 PRIMARY KEY(plant_id,timestamp)
);
CREATE TABLE IF NOT EXISTS fact_generation (
 inverter_id TEXT NOT NULL REFERENCES dim_inverter(inverter_id), timestamp TIMESTAMP NOT NULL,
 date DATE NOT NULL REFERENCES dim_date(date), hour SMALLINT NOT NULL CHECK(hour BETWEEN 6 AND 17),
 interval_hours SMALLINT NOT NULL CHECK(interval_hours=1), status TEXT NOT NULL CHECK(status IN ('Running','Offline','Derated')),
 dc_energy_kwh NUMERIC NOT NULL CHECK(dc_energy_kwh>=0), ac_energy_kwh NUMERIC NOT NULL CHECK(ac_energy_kwh>=0),
 weather_matched SMALLINT NOT NULL CHECK(weather_matched IN (0,1)),
 irradiance_w_m2 NUMERIC, ambient_temp_c NUMERIC, module_temp_c NUMERIC, module_temp_imputed SMALLINT,
 expected_ac_kwh NUMERIC, matched_ac_kwh NUMERIC, shortfall_kwh NUMERIC,
 daylight_eligible SMALLINT, offline_daylight_hours SMALLINT, low_performance_flag SMALLINT,
 PRIMARY KEY(inverter_id,timestamp), CHECK(ac_energy_kwh<=dc_energy_kwh+0.002),
 CHECK(shortfall_kwh>=0), CHECK((weather_matched=0 AND expected_ac_kwh IS NULL AND matched_ac_kwh IS NULL) OR
 (weather_matched=1 AND expected_ac_kwh IS NOT NULL AND matched_ac_kwh IS NOT NULL))
);
CREATE TABLE IF NOT EXISTS fact_maintenance (
 event_id TEXT PRIMARY KEY, inverter_id TEXT NOT NULL REFERENCES dim_inverter(inverter_id),
 opened_at TIMESTAMP NOT NULL, closed_at TIMESTAMP NOT NULL, cause TEXT NOT NULL,
 work_order_status TEXT NOT NULL, maintenance_cost_inr NUMERIC NOT NULL CHECK(maintenance_cost_inr>=0),
 opened_date DATE NOT NULL REFERENCES dim_date(date), resolution_hours NUMERIC NOT NULL CHECK(resolution_hours>0),
 CHECK(closed_at>opened_at)
);
CREATE INDEX IF NOT EXISTS solar_generation_date_idx ON fact_generation(date);
CREATE INDEX IF NOT EXISTS solar_maintenance_date_idx ON fact_maintenance(opened_date);
