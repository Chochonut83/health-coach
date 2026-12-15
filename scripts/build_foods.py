"""Builds public/data/foods.json from the USDA Standard Reference (SR28, public domain) text files.
Usage: python3 scripts/build_foods.py <folder containing ABBREV.txt and FOOD_DES.txt>"""
import json, sys, re
src = sys.argv[1]
def rows(f):
    for l in open(f"{src}/{f}", encoding="latin-1"):
        yield [x.strip("~") for x in l.rstrip("\r\n").split("^")]
names = {r[0]: (r[1], r[2]) for r in rows("FOOD_DES.txt")}
# our key -> column in ABBREV
COL = dict(kcal=3,p=4,f=5,c=7,fiber=8,sugar=9,ca=10,fe=11,mg=12,ph=13,k=14,na=15,zn=16,cu=17,mn=18,se=19,vc=20,b1=21,b2=22,b3=23,b5=24,b6=25,b9=29,cho=30,b12=31,va=33,ret=34,ve=40,vd=41,vk=43,satf=44,chol=47)
SKIP = {"0300", "3500"}  # baby foods, American Indian/Alaska Native foods
out = []
for r in rows("ABBREV.txt"):
    if r[0] not in names: continue
    grp, name = names[r[0]]
    if grp in SKIP: continue
    vals = []
    for k, i in COL.items():
        v = r[i]
        if v == "": vals.append(None); continue
        v = float(v); vals.append(int(v) if v == int(v) else round(v, 3))
    if vals[0] is None: continue
    units = []
    for g, d in ((48, 49), (50, 51)):
        if len(r) > d and r[g] and r[d] and float(r[g]) > 0:
            units.append([re.sub(r"\s+", " ", r[d]), round(float(r[g]), 1)])
    out.append([r[0], name, vals, units])
json.dump({"keys": list(COL), "foods": out}, open("public/data/foods.json", "w"), separators=(",", ":"), ensure_ascii=False)
print(len(out))
