
import openpyxl, json, re
out={}
for f,prov in [("t815_pb.xlsx","Punjab"),("t815_sd.xlsx","Sindh"),("t815_x1.xlsx","Khyber Pakhtunkhwa"),("t815_x2.xlsx","Balochistan")]:
    ws=openpyxl.load_workbook(f,data_only=True).active
    for r in ws.iter_rows(values_only=True):
        r=[c for c in r if c is not None]
        if not r or not isinstance(r[0],str) or len(r)<12: continue
        name=r[0].strip()
        if not re.search(r"DISTRICT|AREA|AGENCY",name) : continue
        v=[float(x) if isinstance(x,(int,float)) else 0.0 for x in r[2:12]]; t=sum(v)
        if t<30: continue
        key=re.sub(r"\s+(DISTRICT|AREA|AGENCY)$","",name).strip()
        out[key]={"p":prov,"n":round(t),"b":[round(x/t*1000)/10 for x in v]}
json.dump(out,open("gw_census.json","w"),indent=0)
print(len(out)); print(sorted(out)[:200])
