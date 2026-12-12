"""Sensitivity of the dashboard's energy and search-window estimates to magnitude."""
import csv
import sys
from pathlib import Path

out = Path(__file__).resolve().parent
sys.path.insert(0, str(out.parent / 'src'))
from gempa.analysis import energi_joule, jendela_susulan

rows = []
for i in range(40, 93):
    m = i / 10
    r, days = jendela_susulan(m)
    rows.append([m, round(float(energi_joule(m)/energi_joule(5)),6), round(r,2), round(days,2)])
assert rows[10][1] == 1 and rows[30][1] == 1000
assert all(a[2] < b[2] for a,b in zip(rows,rows[1:]))
with (out/'results.csv').open('w',newline='') as f:
    w = csv.writer(f)
    w.writerow(['magnitude','energy_vs_M5','radius_km','days'])
    w.writerows(rows)

