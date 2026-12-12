from pathlib import Path
import csv

folder = Path(__file__).resolve().parent
with (folder / 'results.csv').open(encoding='utf-8-sig') as f:
    data = list(csv.DictReader(f))

rows = []
# Compare the footprint of circular search windows, not hazard zones.
from math import pi
columns = ['magnitude','radius_km','area_km2','relative_area_M5','days']
ref = next(float(r['radius_km']) for r in data if float(r['magnitude'])==5)
for r in data:
    radius = float(r['radius_km'])
    rows.append([r['magnitude'],radius,round(pi*radius**2,1),round((radius/ref)**2,4),r['days']])
assert all(a[2] < b[2] for a,b in zip(rows, rows[1:]))

assert rows and all(len(r) == len(columns) for r in rows)
with (folder / 'detail.csv').open('w', newline='', encoding='utf-8') as f:
    writer = csv.writer(f)
    writer.writerow(columns)
    writer.writerows(rows)
