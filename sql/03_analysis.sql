SET search_path TO solar;

-- Q01: Executive KPI reconciliation
SELECT COUNT(*) AS interval_rows, ROUND(SUM(ac_energy_kwh)/1000.0,3) AS ac_mwh,
 ROUND(SUM(expected_ac_kwh)/1000.0,3) AS expected_mwh,
 ROUND(100.0*SUM(matched_ac_kwh)/NULLIF(SUM(expected_ac_kwh),0),3) AS performance_pct,
 ROUND(100.0*SUM(ac_energy_kwh)/NULLIF(SUM(dc_energy_kwh),0),3) AS conversion_pct,
 ROUND(100.0*SUM(offline_daylight_hours)/NULLIF(SUM(daylight_eligible),0),3) AS offline_daylight_pct,
 ROUND(100.0*SUM(weather_matched)/NULLIF(COUNT(*),0),3) AS weather_coverage_pct
FROM fact_generation;

-- Q02: Monthly actual vs weather-matched expected generation
SELECT d.year_month, ROUND(SUM(g.matched_ac_kwh)/1000.0,2) AS matched_actual_mwh,
 ROUND(SUM(g.expected_ac_kwh)/1000.0,2) AS expected_mwh, ROUND(SUM(g.shortfall_kwh)/1000.0,2) AS gross_shortfall_mwh
FROM fact_generation g JOIN dim_date d ON d.date=g.date GROUP BY d.year_month ORDER BY d.year_month;

-- Q03: Plant comparison (weighted rates)
SELECT i.plant_name, ROUND(SUM(g.ac_energy_kwh)/1000.0,2) AS actual_mwh,
 ROUND(100.0*SUM(g.matched_ac_kwh)/NULLIF(SUM(g.expected_ac_kwh),0),2) AS performance_pct,
 ROUND(SUM(g.shortfall_kwh)/1000.0,2) AS shortfall_mwh
FROM fact_generation g JOIN dim_inverter i USING(inverter_id) GROUP BY i.plant_name ORDER BY shortfall_mwh DESC;

-- Q04: Rank inverters within each plant using a window function
WITH performance AS (
 SELECT i.plant_name,i.inverter_id, SUM(g.shortfall_kwh)/1000.0 AS shortfall_mwh,
 100.0*SUM(g.matched_ac_kwh)/NULLIF(SUM(g.expected_ac_kwh),0) AS performance_pct
 FROM fact_generation g JOIN dim_inverter i USING(inverter_id) GROUP BY i.plant_name,i.inverter_id
) SELECT *, DENSE_RANK() OVER(PARTITION BY plant_name ORDER BY shortfall_mwh DESC) AS loss_rank
FROM performance ORDER BY plant_name,loss_rank;

-- Q05: Module-temperature performance (active observations with >=10 kWh expected)
WITH bands AS (
 SELECT CASE WHEN module_temp_c<30 THEN 'Under 30 C' WHEN module_temp_c<40 THEN '30-39 C'
 WHEN module_temp_c<50 THEN '40-49 C' ELSE '50 C and above' END AS temp_band,
 matched_ac_kwh,expected_ac_kwh
 FROM fact_generation WHERE expected_ac_kwh>=10 AND status='Running' AND module_temp_imputed=0
) SELECT temp_band,COUNT(*) AS observations,ROUND(100.0*SUM(matched_ac_kwh)/NULLIF(SUM(expected_ac_kwh),0),2) AS performance_pct
FROM bands GROUP BY temp_band ORDER BY MIN(CASE temp_band WHEN 'Under 30 C' THEN 1 WHEN '30-39 C' THEN 2 WHEN '40-49 C' THEN 3 ELSE 4 END);

-- Q06: Hourly performance profile
SELECT hour, ROUND(AVG(irradiance_w_m2),1) AS mean_irradiance,
 ROUND(AVG(ac_energy_kwh),2) AS mean_ac_kwh, ROUND(100.0*SUM(matched_ac_kwh)/NULLIF(SUM(expected_ac_kwh),0),2) AS performance_pct
FROM fact_generation GROUP BY hour ORDER BY hour;

-- Q07: Daily 7-day rolling generation
WITH daily AS (SELECT date,SUM(ac_energy_kwh)/1000.0 AS mwh FROM fact_generation GROUP BY date)
SELECT date,ROUND(mwh,2) AS daily_mwh,ROUND(AVG(mwh) OVER(ORDER BY date ROWS BETWEEN 6 PRECEDING AND CURRENT ROW),2) AS rolling_7d_mwh FROM daily ORDER BY date;

-- Q08: Maintenance cause and cost
SELECT cause,COUNT(*) AS work_orders,ROUND(AVG(resolution_hours),1) AS avg_resolution_hours,
 ROUND(SUM(maintenance_cost_inr),2) AS total_cost_inr FROM fact_maintenance GROUP BY cause ORDER BY total_cost_inr DESC;

-- Q09: Loss and work orders without fan-out (aggregate before joining)
WITH losses AS (
 SELECT inverter_id,SUM(shortfall_kwh)/1000.0 AS shortfall_mwh,SUM(low_performance_flag) AS low_performance_intervals FROM fact_generation GROUP BY inverter_id
), work AS (
 SELECT inverter_id,COUNT(*) AS event_count,SUM(maintenance_cost_inr) AS cost_inr FROM fact_maintenance GROUP BY inverter_id
) SELECT l.inverter_id,ROUND(l.shortfall_mwh,2) AS shortfall_mwh,l.low_performance_intervals,
 COALESCE(w.event_count,0) AS work_orders,COALESCE(w.cost_inr,0) AS maintenance_cost_inr
FROM losses l LEFT JOIN work w USING(inverter_id) ORDER BY shortfall_mwh DESC;

-- Q10: Telemetry and weather coverage by inverter
SELECT i.inverter_id,COUNT(g.timestamp) AS valid_intervals,
 ROUND(100.0*COUNT(g.timestamp)/NULLIF((SELECT COUNT(*)*12 FROM dim_date),0),3) AS telemetry_coverage_pct,
 ROUND(100.0*SUM(g.weather_matched)/NULLIF(COUNT(g.timestamp),0),3) AS weather_coverage_pct
FROM dim_inverter i LEFT JOIN fact_generation g USING(inverter_id) GROUP BY i.inverter_id ORDER BY telemetry_coverage_pct;
