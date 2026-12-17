"""Reproduce fictional data exactly. Run from any directory; raw CSVs are overwritten."""
from pathlib import Path
import numpy as np
import pandas as pd
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/"data/raw"
OUT.mkdir(parents=True,exist_ok=True)
rng=np.random.default_rng(202601)
dates=pd.date_range("2024-01-01","2025-12-31",freq="D")
times=pd.DatetimeIndex([d+pd.Timedelta(hours=h) for d in dates for h in range(6,18)])
plants=[("P01","Vidarbha Solar","Maharashtra",1.00),("P02","Kutch Solar","Gujarat",1.09),("P03","Deccan Solar","Karnataka",0.96)]
inverters=[]; weather=[]; gen=[]; events=[]
for plant_id,plant_name,state,sun_factor in plants:
    for j in range(1,7):
        inv=f"{plant_id}-I{j:02}"
        inverters.append((inv,plant_id,plant_name,state,[95,100,110][(j-1)%3],["Sungate A","Sungate B"][j%2],f"202{1+j%3}-04-01"))
    n=len(times)
    hour=times.hour.to_numpy()
    month=times.month.to_numpy()
    daily=rng.uniform(.68,1.06,len(dates))
    monsoon=np.where((month>=6)&(month<=9),.76,1.)
    irradiation=np.clip(920*np.sin(np.pi*(hour-5.5)/13)*sun_factor*monsoon*np.repeat(daily,12)*rng.normal(1,.075,n),0,1100)
    ambient=24+7*np.sin(2*np.pi*(times.dayofyear.to_numpy()-50)/365)+5*np.sin(np.pi*(hour-6)/13)+rng.normal(0,1.7,n)
    module=ambient+.028*irradiation+rng.normal(0,1.1,n)
    w=pd.DataFrame({"plant_id":plant_id,"timestamp":times,"irradiance_w_m2":irradiation.round(2),"ambient_temp_c":ambient.round(2),"module_temp_c":module.round(2)})
    weather.append(w)
    for j in range(1,7):
        inv=f"{plant_id}-I{j:02}"; cap=[95,100,110][(j-1)%3]
        expected=np.minimum(cap,cap*irradiation/1000*np.clip(1-.004*(module-25),.65,1.12)*.96)
        wear=1-(times.dayofyear.to_numpy()/366+(times.year.to_numpy()-2024))*.012
        baseline=.98-.035*(j==6)-.035*(plant_id=="P01" and j in [4,6])
        dc=np.clip(expected/.965*baseline*wear*rng.normal(1,.045,n),0,cap*1.13)
        ac=np.minimum(cap,dc*rng.uniform(.948,.978,n))
        state_arr=np.full(n,"Running",dtype=object)
        # Event hours correspond to sampled daylight intervals. Longer outages for two underperforming units.
        starts=sorted(rng.choice(np.arange(60,n-40,25),size=14 if j==6 else 9,replace=False))
        last=-1
        for start in starts:
            if start<=last: continue
            duration=int(rng.integers(2,17 if j==6 else 9))
            end=min(n-1,start+duration-1); last=end
            cause=rng.choice(["Grid interruption","Inverter fault","Scheduled service","Soiling"],p=[.24,.37,.21,.18])
            status="Derated" if cause=="Soiling" else "Offline"
            state_arr[start:end+1]=status
            if status=="Offline": dc[start:end+1]=0; ac[start:end+1]=0
            else: dc[start:end+1]*=.6; ac[start:end+1]*=.6
            start_ts=times[start]; end_ts=times[end]+pd.Timedelta(hours=1)
            events.append((f"M{len(events)+1:05}",inv,start_ts,end_ts,cause,"Completed",round(float(rng.uniform(4000,26000)),2)))
        gen.append(pd.DataFrame({"inverter_id":inv,"timestamp":times,"dc_energy_kwh":dc.round(3),"ac_energy_kwh":ac.round(3),"status":state_arr}))
d=pd.DataFrame(inverters,columns=["inverter_id","plant_id","plant_name","state","rated_capacity_kw","model","commission_date"])
w=pd.concat(weather,ignore_index=True)
g=pd.concat(gen,ignore_index=True)
m=pd.DataFrame(events,columns=["event_id","inverter_id","opened_at","closed_at","cause","work_order_status","maintenance_cost_inr"])
# Raw defects: inject disjoint defects, then duplicate unmodified rows.
def choose(df,k): return rng.choice(df.index,k,replace=False)
ix=choose(w,90); w=w.astype({"module_temp_c":object}); w.loc[ix[:60],"module_temp_c"]=None; w.loc[ix[60:],"module_temp_c"]=-999
ix=choose(w,30); w.loc[ix,"irradiance_w_m2"]=-40
ix=choose(g,450); g=g.astype({"ac_energy_kwh":object,"timestamp":object}); g.loc[ix[:160],"ac_energy_kwh"]=None; g.loc[ix[160:280],"ac_energy_kwh"]=-8; g.loc[ix[280:330],"inverter_id"]="BAD-ID"; g.loc[ix[330:380],"timestamp"]="invalid"; g.loc[ix[380:],"status"]=" running "
g=pd.concat([g,g.sample(500,random_state=27)],ignore_index=True).sample(frac=1,random_state=6)
w=pd.concat([w,w.sample(70,random_state=28)],ignore_index=True).sample(frac=1,random_state=7)
m.loc[m.index[:4],"cause"]=" inverter fault "
m=pd.concat([m,m.iloc[:8]],ignore_index=True)
for name,df in [("inverters",d),("weather_hourly",w),("generation_hourly",g),("maintenance_events",m)]:
    df.to_csv(OUT/f"{name}.csv",index=False)
print("Raw solar files:", {name:len(df) for name,df in [("inverters",d),("weather_hourly",w),("generation_hourly",g),("maintenance_events",m)]})
