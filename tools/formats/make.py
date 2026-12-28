# SPDX-License-Identifier: GPL-3.0-or-later
# A competition of made-up athletes, written before JudoShiai is started.
# spec.json: [[[index of the category, athletes, wished system, mat, the class uses its own settings], ...], {setting: value}]
import json, sqlite3, sys
spec, info = json.load(open(sys.argv[1])); c = sqlite3.connect(sys.argv[2]); q = c.execute
for t in ('categories', 'matches', 'competitors', 'catdef'): q('delete from ' + t)
q("update info set value='Testbyns Open' where item='Competition'"); q("update info set value='2026-12-26' where item='Date'")
q("update info set value='%d' where item='NumTatamis'" % max(s[3] for s in spec))
for k, v in info.items():
    q('delete from info where item=?', (k,)); q('insert into info (item, value) values (?, ?)', (k, str(v)))
def put(t, **row):
    cols = [r[1] for r in q('pragma table_info(%s)' % t)]; v = {k: 0 for k in cols}; v.update(row)
    q('insert into %s (%s) values (%s)' % (t, ','.join('"%s"' % k for k in cols), ','.join('?' * len(cols))), [v[k] for k in cols])
n = 10
for index, count, wish, mat, *own in spec:
    name = 'K%d' % index
    put('categories', index=index, category=name, tatami=mat, group=1, wishsys=wish, color='rgb(255,255,255)')
    put('catdef', age=1000, agetext=name, flags=1 | (own[0] << 2 if own else 0), weight=60000, weighttext='x', matchtime=180, pintimeyuko=5, pintimewazaari=10, pintimeippon=20, layout='')
    for i in range(count):
        # One club each: the draw has nothing to keep apart.
        put('competitors', index=n, last='PROV%d' % n, first='Test', birthyear=2000, club='Klubb %d' % n, country='SWE', regcategory='', weight=60000, visible=1, category=name, id='', comment='', coachid='')
        n += 1
c.commit()
