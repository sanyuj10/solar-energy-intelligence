-- Run from project root in psql (NOT the pgAdmin query editor).
SET search_path TO solar;
BEGIN;
-- Rerunning replaces only this project's tables.
TRUNCATE fact_maintenance, fact_generation, weather_hourly, dim_inverter, dim_date;
\copy dim_date FROM 'data/cleaned/dim_date.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8', NULL '')
\copy dim_inverter FROM 'data/cleaned/dim_inverter.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8', NULL '')
\copy weather_hourly FROM 'data/cleaned/weather_hourly.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8', NULL '')
\copy fact_generation FROM 'data/cleaned/fact_generation.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8', NULL '')
\copy fact_maintenance FROM 'data/cleaned/fact_maintenance.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8', NULL '')
COMMIT;
ANALYZE;
