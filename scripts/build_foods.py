"""Builds public/data/foods.json from the USDA Standard Reference (SR28, public domain) text files.
Usage: python3 scripts/build_foods.py <folder with ABBREV.txt and FOOD_DES.txt> <WEIGHT.txt>

Each food: [id, name, [nutrients per 100 g], [[unit, grams, kind], ...]]
kind 2 = a size of one whole item ("large"), 1 = one piece ("slice", "avocado"), 0 = a measure ("cup, sliced")."""
import json, sys, re, collections
src, weights = sys.argv[1], sys.argv[2]
def read(path):
    for l in open(path, encoding="latin-1"):
        yield [x.strip("~") for x in l.rstrip("\r\n").split("^")]
names = {r[0]: (r[1], r[2]) for r in read(f"{src}/FOOD_DES.txt")}
W = collections.defaultdict(list)
for r in read(weights):
    if r[2] and r[4] and float(r[4]) > 0: W[r[0]].append((float(r[2]), r[3], float(r[4])))
COL = dict(kcal=3,p=4,f=5,c=7,fiber=8,sugar=9,ca=10,fe=11,mg=12,ph=13,k=14,na=15,zn=16,cu=17,mn=18,se=19,vc=20,b1=21,b2=22,b3=23,b5=24,b6=25,b9=29,cho=30,b12=31,va=33,ret=34,ve=40,vd=41,vk=43,satf=44,chol=47)
SKIP = {"0300", "3500"}  # baby foods, American Indian/Alaska Native foods

MEASURE = re.compile(r"^(cups?|tbsp|tablespoons?|tsp|teaspoons?|oz|fl oz|lb|pounds?|quart|pint|gallon|liter|ml|cubic|inch|can|bottle|container|bag|box|jar|pouch|packet|bunch|order|scoop)\b")
DROP = re.compile(r"nlea|^yield|package yield|yield from|^package|^serving|^recipe|^portion|^jar|^item|^unit|^dash|^g\b|^lb|as purchased|^cubic|^racc|^individual|^back|^neck|^pound|^bird|^chicken$|^turkey$|^duck$|^goose$|^head of|^container|^box|^drink|^gallon")
SIZES = ["extra small", "small", "medium", "large", "extra large", "jumbo"]
CUTS = {"slice", "strip", "ring", "wedge", "leaf", "cup", "stalk", "spear", "floweret", "piece", "stick", "bagel", "chip"}
IRREG = {"leaves": "leaf", "halves": "half", "loaves": "loaf", "cookies": "cookie", "slices": "slice", "pieces": "piece", "potatoes": "potato", "tomatoes": "tomato"}
def singular(w):
    if w in IRREG: return IRREG[w]
    if w.endswith("ies") and len(w) > 4: return w[:-3] + "y"
    if w.endswith("s") and not w.endswith("ss") and len(w) > 3: return w[:-1]
    return w

def unit(amount, desc, grams):
    d = desc.lower().strip(); g = grams / amount
    d = re.sub(r",?\s*\b(yields?|(with|without|excluding)\s+(refuse|liquid|peel and seeds?))\b\s*$", "", re.sub(r"\(yield[^)]*\)", "", d)).strip() or d
    if DROP.search(d): return None
    if MEASURE.match(d):
        if re.match(r"^(can|bottle|bag|bunch|scoop|order|packet|pouch)\b", d): d = re.sub(r"\s*\(.*$", "", d).split(",")[0]
        d = re.sub(r"\(.*?\)", "", d); d = re.sub(r'\s*\d[\d/.]*"', "", d); d = re.sub(r"^tablespoons?", "tbsp", d); d = re.sub(r"^teaspoons?", "tsp", d); d = re.sub(r"^cups\b", "cup", d)
        d = re.sub(r"^cup ([a-z])", r"cup, \1", d); d = re.sub(r"\s+", " ", d).strip(" ,")
        if d.startswith("oz"): d = "oz"; g = 28.35 if abs(g - 28.35) < 1.2 else g
        return (d[:32], round(g, 1), 0) if d else None
    d = re.sub(r"\(.*?(\)|$)", "", d); d = re.sub(r'\d[\d/.\-]*\s*("|inch|in\b|-)?\s*(dia\w*|long|thick|wide|square)?', " ", d); d = re.sub(r"\s+", " ", d).strip(" ,.-\"")
    parts = [p.strip() for p in d.split(",") if p.strip()]
    if not parts: return None
    head = parts[0]
    for s in sorted(SIZES, key=len, reverse=True):
        if head == s or head == f"{s} whole":
            return (s, round(g, 1), 2) if not (len(parts) > 1 and parts[1].split()[0] in CUTS) else (f"{s} {singular(parts[1].split()[0])}", round(g, 1), 1)
        m = re.match(rf"^([a-z]+) {s}$", head) or re.match(rf"^{s} ([a-z]+)$", head)
        if m and m[1] == "fruit": return (s, round(g, 1), 2)
        if m: return (f"{s} {singular(m[1])}", round(g, 1), 1) if singular(m[1]) in CUTS else (s, round(g, 1), 2)
    if len(parts) > 1 and parts[1].split("/")[0] in SIZES: return (f"{parts[1].split('/')[0]} {singular(head)}", round(g, 1), 1)
    if re.match(r"^(fruit|whole|each|item|unit|piece whole)\b", head): head = "each"
    words = head.split(); words[-1] = singular(words[-1]) if amount > 1 or words[-1] in IRREG else words[-1]
    head = " ".join(words)
    return (head[:28], round(g, 2 if g < 10 else 1), 1) if re.match(r"^[a-z][a-z '&-]+$", head) else None

# Typical edible weights for common produce that USDA only gives by the cup. Sizes: small, medium, large.
TYPICAL = {
    "Avocados, raw, all commercial varieties": (100, 136, 200), "Avocados, raw, California": (100, 136, 200), "Cucumber, with peel, raw": (160, 201, 301),
    "Mangos, raw": (200, 275, 336), "Parsnips, raw": (80, 130, 190), "Shallots, raw": (15, 25, 40), "Yam, raw": (110, 200, 350), "Taro, raw": (90, 180, 320),
    "Squash, winter, butternut, raw": (450, 750, 1100), "Squash, winter, spaghetti, raw": (500, 800, 1200), "Squash, winter, acorn, raw": (300, 431, 600),
    "Eggplant, raw": (250, 400, 548), "Sweet potato, raw, unprepared": (80, 130, 180), "Squash, summer, crookneck and straightneck, raw": (100, 170, 260),
    "Blackberries, raw": (4, 5, 7), "Cherries, sweet, raw": (6, 8, 10), "Celeriac, raw": (250, 400, 600), "Jerusalem-artichokes, raw": (30, 60, 100), "Broccoli, raw": (200, 300, 450), "Cauliflower, raw": (265, 575, 840),
}
def units_for(fid, name):
    got, seen = [], set()
    for a, d, g in W[fid]:
        u = unit(a, d, g)
        if u and u[0] not in seen and u[1] > 0: seen.add(u[0]); got.append(u)
    lab = {u[0]: u for u in got}
    # "fruit" between small and large is the medium one.
    if "each" in lab and "medium" not in lab and "small" in lab and "large" in lab and lab["small"][1] < lab["each"][1] < lab["large"][1]:
        got = [("medium", u[1], 2) if u[0] == "each" else u for u in got]
    if name in TYPICAL and not any(u[2] == 2 for u in got):
        if name.startswith("Avocado"): got = [u for u in got if u[0] != "avocado"]
        got += [(s, g, 2) for s, g in zip(("small", "medium", "large"), TYPICAL[name])]
    # One weight only: spread it the way USDA's own sizes spread (apples 0.82-1.22, oranges 0.73-1.40, onions 0.64-1.36).
    group = names[fid][0]; first = singular(re.split(r"[ ,]", name.lower())[0])
    have = {u[0] for u in got}
    if not any(u[2] == 2 for u in got):
        whole = next((u for u in got if u[2] == 1 and (u[0] == "each" or u[0] == first)), None)
        if group in ("0900", "1100") and whole and whole[1] >= 10 and not re.search(r"dried|canned|juice|frozen|dehydrated|sulfured", name.lower()):
            got = [u for u in got if u is not whole] + [(s, round(whole[1] * k, 1), 2) for s, k in (("small", .75), ("medium", 1), ("large", 1.3))]
        elif group == "0500":
            for cut in ("breast", "thigh", "drumstick"):
                b = next((u for u in got if u[0] == cut), None)
                if b: got = [(f"small {cut}", round(b[1] * .7, 1), 1), (f"medium {cut}", b[1], 1), (f"large {cut}", round(b[1] * 1.35, 1), 1)] + [u for u in got if u is not b]; break
    if name.startswith("Egg, whole, cooked") and have & {"large"} and "medium" not in have:
        k = next(u[1] for u in got if u[0] == "large") / 50
        got += [(s, round(g * k, 1), 2) for s, g in (("small", 38), ("medium", 44), ("extra large", 56), ("jumbo", 63))]
    if any(u[2] == 2 for u in got): got = [u for u in got if u[0] != "each"]
    sizes = sorted([u for u in got if u[2] == 2], key=lambda u: SIZES.index(u[0]))
    return [list(u) for u in sizes + sorted([u for u in got if u[2] == 1], key=lambda u: next((i for i, z in enumerate(SIZES) if u[0].startswith(z + ' ')), 9))[:8] + [u for u in got if u[2] == 0][:5]]

if __name__ == "__main__":
    out = []
    for r in read(f"{src}/ABBREV.txt"):
        if r[0] not in names: continue
        grp, name = names[r[0]]
        if grp in SKIP: continue
        vals = []
        for k, i in COL.items():
            v = r[i]
            if v == "": vals.append(None); continue
            v = float(v); vals.append(int(v) if v == int(v) else round(v, 3))
        if vals[0] is None: continue
        out.append([r[0], name, vals, units_for(r[0], name)])
    json.dump({"keys": list(COL), "foods": out}, open("public/data/foods.json", "w"), separators=(",", ":"), ensure_ascii=False)
    n = sum(1 for f in out if any(u[2] for u in f[3])); print(len(out), "foods,", n, "countable by the piece")
