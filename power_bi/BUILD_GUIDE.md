# Power BI build guide

## 1. Import and model

- Complete Python cleaning and the PostgreSQL step. In Power BI Desktop, select **Get data → PostgreSQL database**, use `127.0.0.1:5432` and the database below, choose Import mode, authenticate with your own database credentials, and select only the listed tables.
- If PostgreSQL connectivity is unavailable, import the listed CSVs in data/cleaned individually using Text/CSV. Rename all imported queries to match the exact table names (no schema prefix). Both paths use the same cleaned data.
- Set IDs/categories/year_month to Text; date columns to Date (not Date/Time); timestamp and event opening/closing timestamps to Date/Time; flags/hour/counts to Whole Number; energy, temperatures, money, wait and duration to Decimal Number. Keep blank fields null.
- Turn off automatic date/time for this model; mark dim_date as a date table on dim_date[date]. Sort month_name by month_number. year_month is already lexicographically chronological.
- In Model view, create only the listed relationships. Every relationship is one-to-many, from dimension to fact, single-direction. Do NOT join facts to each other.
- Add each measure in measures.dax individually using New measure (do not paste the whole file as one measure). Set percentage measures to Percentage with 1 or 2 decimals; MWh, INR, minutes, hours and counts to appropriate units. Leave undefined DIVIDE results blank.
- Import theme.json (Design → Import theme in current builds; older layouts may use View → Themes → Browse for themes). Set each page to 16:9 widescreen; design on a 1440 × 810 canvas. Use a pale background, white visual cards, 12–16 px gutters, clear titles, one accent for comparisons and red only for exceptions. See dashboard_preview.html for an illustrative reference from the cleaned data, not an actual PBIX.
- For each page, place title and subtitle on top, slicers below, five KPI cards, a wide trend and compact comparison, then a bottom detail strip. Use synced date and site/department slicers only where meaningful.

Database: **solar_analytics**. Import solar.dim_date, solar.dim_inverter, solar.fact_generation, solar.fact_maintenance. Do not import weather_hourly into the report: weather is already joined at the proper grain.

| One side | Many side | Active |
|---|---|---|
| dim_date[date] | fact_generation[date] | Yes |
| dim_date[date] | fact_maintenance[opened_date] | Yes |
| dim_inverter[inverter_id] | fact_generation[inverter_id] | Yes |
| dim_inverter[inverter_id] | fact_maintenance[inverter_id] | Yes |

## 2. Page 1 — Executive generation overview
Slicers: dim_date[date], dim_inverter[plant_name], dim_inverter[inverter_id].
Cards: AC Generation MWh; Performance Index; Gross Shortfall MWh; Conversion Efficiency; Telemetry Coverage.
| Visual | Field mapping |
|---|---|
| Line chart | X dim_date[year_month]; Y Matched AC MWh, Expected AC MWh (comparison uses matched weather only) |
| Clustered bar | Y dim_inverter[plant_name]; X Gross Shortfall MWh; tooltip Performance Index, AC Generation MWh |
| Matrix | Rows dim_inverter[plant_name], dim_inverter[inverter_id]; values AC Generation MWh, Performance Index, Gross Shortfall MWh, Weather Coverage |
| KPI or card | AC Generation YoY (use a complete-year date selection when comparing) |

## 3. Page 2 — Inverter diagnostics
Same dimension slicers; avoid a fact status slicer on coverage KPIs.
Cards: Low Performance Intervals, Offline Daylight Hours, Offline Daylight Share, Weather Coverage, Performance Index.
| Visual | Field mapping |
|---|---|
| Bar ranking | Y dim_inverter[inverter_id]; X Gross Shortfall MWh; descending; tooltip Performance Index |
| Line chart | X fact_generation[hour]; Y Performance Index; tooltip Mean Irradiance |
| Scatter | Details dim_inverter[inverter_id]; X Mean Module Temperature; Y Performance Index; Size Gross Shortfall MWh |
| Matrix heatmap | Rows dim_inverter[inverter_id]; columns dim_date[year_month]; values Performance Index; conditional format low to high |
| Table | Inverter ID, Low Performance Intervals, Offline Daylight Hours, Weather Coverage, Telemetry Coverage |

The observed temperature association is not causal; expected power already accounts for simulated temperature derating.

## 4. Page 3 — Maintenance and loss prioritization
Same dimension slicers. Cards: Work Orders, Maintenance Cost INR, Mean Resolution Hours, Gross Shortfall MWh, Offline Daylight Hours.
| Visual | Field mapping |
|---|---|
| Column chart | X dim_date[year_month]; Y Work Orders |
| Bar | Y fact_maintenance[cause]; X Maintenance Cost INR; tooltip Work Orders, Mean Resolution Hours |
| Matrix | Rows dim_inverter[plant_name], inverter_id; values Gross Shortfall MWh, Low Performance Intervals, Work Orders, Maintenance Cost INR |
| Table | fact_maintenance[event_id], opened_at, closed_at, cause, inverter_id, maintenance_cost_inr, resolution_hours |

Cross-fact visuals must use a shared dimension axis; cause filters maintenance only. Do not attribute all loss to specific work orders.

## 5. Reconcile before publishing
Clear all slicers. Compare headline values with docs/validation_summary.json and sql/query_results/q01.csv. Expected: 6,873.116 MWh observed generation, 95.053% matched performance, 99.759% telemetry coverage, 177 work orders. Check a single plant against SQL Q03, select one date range, and test no-data filters. Save as Solar_Energy_Intelligence.pbix.

## Official documentation
- [PostgreSQL connector](https://learn.microsoft.com/en-us/power-query/connectors/postgresql)
- [Import custom report themes](https://learn.microsoft.com/en-us/power-bi/create-reports/desktop-report-themes)
