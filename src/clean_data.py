"""Stage 1: clean telemetry, join weather and calculate interval-level KPIs."""
from common import *

def clean_dimensions(a):
    d,c=a.load("inverters",["inverter_id"])
    numeric(d,["rated_capacity_kw"]); dates(d,["commission_date"])
    d=a.reject(d,c,d[["inverter_id","plant_id","plant_name","state","model","commission_date"]].isna().any(axis=1)|~d.rated_capacity_kw.between(1,2000),"Invalid inverter dimension")
    d=d.sort_values("inverter_id")
    return a.finish(d,c,"dim_inverter")

def clean_weather(a,d):
    w,c=a.load("weather_hourly",["plant_id","timestamp"])
    dates(w,["timestamp"]); numeric(w,["irradiance_w_m2","ambient_temp_c","module_temp_c"])
    valid_time=w.timestamp.between(START,END+pd.Timedelta(hours=23))&w.timestamp.dt.hour.between(6,17)&w.timestamp.dt.minute.eq(0)
    w=a.reject(w,c,~valid_time|~w.plant_id.isin(d.plant_id)|~w.irradiance_w_m2.between(0,1300)|~w.ambient_temp_c.between(-20,60),"Invalid time, plant, irradiance or ambient temperature")
    # Explicit approximation from synthetic source generator, never substitute zero.
    impute=~w.module_temp_c.between(-20,95)
    w["module_temp_imputed"]=impute.astype(int)
    w.loc[impute,"module_temp_c"]=(w.loc[impute,"ambient_temp_c"]+.028*w.loc[impute,"irradiance_w_m2"]).round(2)
    a.changed("weather_hourly","module_temp_c","Estimate ambient + 0.028 × irradiance; retain flag",impute.sum())
    return a.finish(w.sort_values(["plant_id","timestamp"]),c,"weather_hourly")

def clean_generation(a,d,w):
    g,c=a.load("generation_hourly",["inverter_id","timestamp"])
    dates(g,["timestamp"]); numeric(g,["ac_energy_kwh","dc_energy_kwh"])
    normalize(g,a,"generation_hourly","status",{"running":"Running","offline":"Offline","derated":"Derated"})
    g=a.reject(g,c,~g.timestamp.between(START,END+pd.Timedelta(hours=23))|~g.timestamp.dt.hour.between(6,17)|~g.timestamp.dt.minute.eq(0)|~g.inverter_id.isin(d.inverter_id)|g.status.isna(),"Invalid timestamp, inverter or status")
    g=g.merge(d[["inverter_id","plant_id","rated_capacity_kw"]],on="inverter_id",validate="many_to_one")
    invalid=~g.ac_energy_kwh.between(0,g.rated_capacity_kw+.001)|~g.dc_energy_kwh.between(0,g.rated_capacity_kw*1.15)|g.ac_energy_kwh.gt(g.dc_energy_kwh+.002)
    g=a.reject(g,c,invalid,"Missing or physically invalid energy")
    g=g.merge(w,on=["plant_id","timestamp"],how="left",validate="many_to_one")
    # Preserve measured generation even when no weather is available. Matched comparison excludes these intervals.
    g["weather_matched"]=g.irradiance_w_m2.notna().astype(int)
    a.changed("generation_hourly","weather_matched","Retain valid energy; flag missing weather and exclude from expected comparison",(g.weather_matched==0).sum())
    g["date"]=g.timestamp.dt.normalize(); g["hour"]=g.timestamp.dt.hour
    g["interval_hours"]=1
    g["expected_ac_kwh"]=np.minimum(g.rated_capacity_kw,g.rated_capacity_kw*g.irradiance_w_m2/1000*(1-.004*(g.module_temp_c-25)).clip(.65,1.12)*.96).round(3)
    g["matched_ac_kwh"]=g.ac_energy_kwh.where(g.weather_matched.eq(1))
    g["shortfall_kwh"]=(g.expected_ac_kwh-g.matched_ac_kwh).clip(lower=0).round(3)
    g["daylight_eligible"]=np.where(g.weather_matched.eq(1),(g.irradiance_w_m2>=100).astype(int),np.nan)
    g["offline_daylight_hours"]=np.where(g.weather_matched.eq(1),((g.status=="Offline")&(g.irradiance_w_m2>=100)).astype(int),np.nan)
    g["low_performance_flag"]=np.where(g.weather_matched.eq(1),((g.expected_ac_kwh>=10)&(g.ac_energy_kwh<.75*g.expected_ac_kwh)).astype(int),np.nan)
    g=g[["inverter_id","timestamp","date","hour","interval_hours","status","dc_energy_kwh","ac_energy_kwh","weather_matched","irradiance_w_m2","ambient_temp_c","module_temp_c","module_temp_imputed","expected_ac_kwh","matched_ac_kwh","shortfall_kwh","daylight_eligible","offline_daylight_hours","low_performance_flag"]]
    return a.finish(g.sort_values(["inverter_id","timestamp"]),c,"fact_generation")

def clean_maintenance(a,d):
    m,c=a.load("maintenance_events",["event_id"])
    dates(m,["opened_at","closed_at"]); numeric(m,["maintenance_cost_inr"])
    normalize(m,a,"maintenance_events","cause",{"grid interruption":"Grid interruption","inverter fault":"Inverter fault","scheduled service":"Scheduled service","soiling":"Soiling"})
    m=a.reject(m,c,~m.inverter_id.isin(d.inverter_id)|m.opened_at.isna()|m.closed_at.isna()|m.closed_at.le(m.opened_at)|m.cause.isna()|~m.maintenance_cost_inr.ge(0)|~m.work_order_status.eq("Completed"),"Invalid work order")
    m["opened_date"]=m.opened_at.dt.normalize(); m["resolution_hours"]=(m.closed_at-m.opened_at).dt.total_seconds()/3600
    return a.finish(m.sort_values("event_id"),c,"fact_maintenance")

def validate(d,w,g,m):
    assert d.inverter_id.is_unique and m.event_id.is_unique
    assert not g.duplicated(["inverter_id","timestamp"]).any()
    assert not w.duplicated(["plant_id","timestamp"]).any()
    assert g.inverter_id.isin(d.inverter_id).all() and m.inverter_id.isin(d.inverter_id).all()
    assert g.ac_energy_kwh.ge(0).all() and g.dc_energy_kwh.ge(g.ac_energy_kwh-.002).all()
    assert (g.weather_matched.eq(0)==g.expected_ac_kwh.isna()).all()
    assert g.shortfall_kwh.dropna().ge(0).all()
    # Independently reconstruct known telemetry coverage from expected daylight interval schedule.
    summary={"inverters":len(d),"telemetry_rows":len(g),"expected_interval_rows":len(d)*len(pd.date_range(START,END))*12,"total_ac_mwh":round(g.ac_energy_kwh.sum()/1000,3),"matched_expected_mwh":round(g.expected_ac_kwh.sum()/1000,3),"performance_index_pct":round(100*g.matched_ac_kwh.sum()/g.expected_ac_kwh.sum(),3),"weather_coverage_pct":round(100*g.weather_matched.mean(),3),"weather_matched_daylight_offline_pct":round(100*g.offline_daylight_hours.sum()/g.daylight_eligible.sum(),3),"work_orders":len(m)}
    summary["telemetry_coverage_pct"]=round(100*len(g)/summary["expected_interval_rows"],3)
    pd.Series(summary).to_json(DOC/"validation_summary.json",indent=2)
    return summary

def run():
    a=Audit(); d=clean_dimensions(a); w=clean_weather(a,d); g=clean_generation(a,d,w); m=clean_maintenance(a,d)
    calendar(); a.save(); print(validate(d,w,g,m))
if __name__=="__main__": run()
