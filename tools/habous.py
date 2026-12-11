#!/usr/bin/env python3
"""Descarga las tablas oficiales de habous.gov.ma y las deja en habous/ para la web y Android.

habous/AAAA-MM.json : {"y","m","h":{código:[[6 minutos del día, en GMT] por día]}}
habous/villes.json  : [[código, nombre latino, nombre árabe, lat, lng]]
habous/index.json   : meses disponibles
"""
import calendar, concurrent.futures, glob, json, math, os, re, ssl, sys, time, urllib.parse, urllib.request, urllib.robotparser

BASE = "https://www.habous.gov.ma"
GEO = "https://geocoding-api.open-meteo.com/v1/search?"
AGENT = "Athan-app (+https://github.com/Mundial-45/Athan)"
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "habous")


def context():
    """Comprobación normal, más los intermedios ya verificados que el servidor omite."""
    ctx = ssl.create_default_context()
    extra = os.environ.get("HABOUS_CA")
    if extra and os.path.getsize(extra):
        ctx.load_verify_locations(cafile=extra)
    return ctx


def get(url, timeout=60):
    request = urllib.request.Request(url, headers={"User-Agent": AGENT})
    with urllib.request.urlopen(request, timeout=timeout, context=context() if url.startswith(BASE) else None) as response:
        return response.read().decode("utf-8")


def save(name, data):
    with open(os.path.join(OUT, name), "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))


def minutes(hhmm):
    h, m = hhmm.split(":")
    return int(h) * 60 + int(m)


def parse_month(text):
    data = json.loads(text[text.index(".push(") + 6:text.rindex(")")])
    year, month = data["annee"], data["mois"]
    assert data["fuseau"] == "GMT", "huso inesperado: " + data["fuseau"]
    assert data["cols"] == ["Fajr", "Chorouq", "Dhuhr", "Asr", "Maghrib", "Ishae"], data["cols"]
    days = calendar.monthrange(year, month)[1]
    table, names = {}, {}
    for city in data["villes"]:
        rows = [[minutes(t) for t in day] for day in city["h"]]
        # Una tabla incompleta o desordenada no se publica.
        assert len(rows) == days and all(len(r) == 6 and r == sorted(r) for r in rows), "tabla rara: %s" % city["c"]
        table[str(city["c"])] = rows
        names[city["c"]] = city["n"]
    assert len(table) > 150, "faltan ciudades"
    return {"y": year, "m": month, "h": table}, names


def solar(lat, lng, year, month, day):
    """Mediodía y duración del día en minutos GMT (fórmulas de NOAA abreviadas)."""
    n = (calendar.datetime.date(year, month, day) - calendar.datetime.date(year, 1, 1)).days
    g = 2 * math.pi / 365 * n
    eq = 229.18 * (0.000075 + 0.001868 * math.cos(g) - 0.032077 * math.sin(g) - 0.014615 * math.cos(2 * g) - 0.040849 * math.sin(2 * g))
    dec = (0.006918 - 0.399912 * math.cos(g) + 0.070257 * math.sin(g) - 0.006758 * math.cos(2 * g) + 0.000907 * math.sin(2 * g)
           - 0.002697 * math.cos(3 * g) + 0.00148 * math.sin(3 * g))
    p = math.radians(lat)
    h = math.degrees(math.acos(math.cos(math.radians(90.833)) / (math.cos(p) * math.cos(dec)) - math.tan(p) * math.tan(dec)))
    return 720 - 4 * lng - eq, 8 * h


class Check:
    """¿Casan unas coordenadas con las horas de la ciudad? Rabat fija el margen que añade el Ministerio."""

    def __init__(self, month):
        self.y, self.m, self.h = month["y"], month["m"], month["h"]
        self.base = self.raw("1", 34.02, -6.84)

    def raw(self, code, lat, lng):
        noon = length = 0
        days = self.h[code]
        for d, row in enumerate(days, 1):
            n, l = solar(lat, lng, self.y, self.m, d)
            noon += row[2] - n
            length += (row[4] - row[1]) - l
        return noon / len(days), length / len(days)

    def ok(self, code, lat, lng):
        noon, length = self.raw(code, lat, lng)
        # En la montaña el día de la tabla es más largo (el Ministerio cuenta la altitud).
        return abs(noon - self.base[0]) <= 2.5 and -7 <= length - self.base[1] <= 16


def distance(a, b, c, d):
    return 111 * math.hypot(a - c, (b - d) * math.cos(math.radians((a + c) / 2)))


def locate(code, name, lat, lng, check, fixed=False):
    """La búsqueda más cercana a la aproximación que case con las horas; si no, la aproximación."""
    if fixed:  # posición deducida de las propias horas oficiales: no hace falta buscarla
        return (lat, lng) if check.ok(code, lat, lng) else None
    query = urllib.parse.urlencode({"name": name, "count": 10, "language": "fr", "format": "json"})
    found = []
    for attempt in (1, 2, 3):
        try:
            found = json.loads(get(GEO + query, 15)).get("results", [])
            break
        except Exception as e:
            print("búsqueda fallida", attempt, name, e)
    near = sorted((distance(lat, lng, r["latitude"], r["longitude"]), r["latitude"], r["longitude"])
                  for r in found if r.get("country_code") in ("MA", "EH"))
    for km, a, b in near:
        if km <= 45 and check.ok(code, a, b):
            return round(a, 4), round(b, 4)
    return (lat, lng) if check.ok(code, lat, lng) else None


def save_hijri(page):
    """Comienzo de cada mes hijri anunciado por el Ministerio: [[AAAA-MM-DD, mes, año, duración|null]]."""
    text = page("/data/hijri.js")
    found = re.findall(r"debut:\s*'(\d{4}-\d{2}-\d{2})'\s*,\s*mois:\s*(\d+)\s*,\s*annee:\s*(\d+)\s*,\s*duree:\s*(\d+|null)", text)
    assert found, "hijri.js ha cambiado de formato"
    path = os.path.join(OUT, "hijri.json")
    old = {r[0]: r for r in json.load(open(path))} if os.path.exists(path) else {}
    for d, m, y, n in found:
        assert 1 <= int(m) <= 12 and 1400 <= int(y) <= 1500 and n in ("29", "30", "null"), "mes raro: " + d
        old[d] = [d, int(m), int(y), None if n == "null" else int(n)]
    rows = [old[d] for d in sorted(old)]
    for a, b in zip(rows, rows[1:]):  # los comienzos consecutivos deben distar lo que dura el mes
        gap = (calendar.datetime.date.fromisoformat(b[0]) - calendar.datetime.date.fromisoformat(a[0])).days
        assert gap in (29, 30) and (a[3] in (None, gap)), "meses incoherentes: %s %s" % (a, b)
    save("hijri.json", rows)


def main():
    robots = urllib.robotparser.RobotFileParser()
    robots.parse(get(BASE + "/robots.txt").splitlines())

    def page(path):
        url = BASE + "/" + path.lstrip("/")
        if not robots.can_fetch(AGENT, url):
            sys.exit("robots.txt lo prohíbe: " + url)
        time.sleep(2)
        return get(url)

    sources = re.findall(r'src="(data/horaires-\d{4}-\d{2}\.js[^"]*)"', page("/"))
    assert sources, "la página ya no enlaza las tablas"
    os.makedirs(OUT, exist_ok=True)
    arabic, last = {}, None
    for src in sorted(sources):
        month, names = parse_month(page(src))
        save("%04d-%02d.json" % (month["y"], month["m"]), month)
        arabic.update(names)
        last = month

    save_hijri(page)

    villes_file = os.path.join(OUT, "villes.json")
    known = {v[0]: v for v in json.load(open(villes_file, encoding="utf-8"))} if os.path.exists(villes_file) else {}
    check, missing = Check(last), []
    with open(os.path.join(HERE, "habous_villes.tsv"), encoding="utf-8") as f:
        rows = [line.rstrip("\n").split("\t") for line in f]
    todo = [(int(r[0]), r[1], float(r[2]), float(r[3]), len(r) > 4) for r in rows if int(r[0]) not in known and r[0] in last["h"]]
    # Varias búsquedas a la vez: de una en una no cabían en el tiempo de la tarea.
    with concurrent.futures.ThreadPoolExecutor(4) as pool:
        results = pool.map(lambda t: locate(str(t[0]), t[1], t[2], t[3], check, t[4]), todo)
        for (code, name, lat, lng, _), where in zip(todo, results):
            if where:
                known[code] = [code, name, arabic[code], where[0], where[1]]
            else:
                missing.append("%d %s %s" % (code, name, ["%.1f" % x for x in check.raw(str(code), lat, lng)]))
    save("villes.json", [known[c] for c in sorted(known)])
    save("index.json", sorted(os.path.basename(p)[:-5] for p in glob.glob(os.path.join(OUT, "????-??.json"))))
    print("margen de Rabat", check.base)
    print("ciudades situadas:", len(known), "sin situar:", missing)
    with open(os.path.join(OUT, "sin-situar.txt"), "w", encoding="utf-8") as f:
        f.write("\n".join(missing) + "\n")


if __name__ == "__main__":
    main()
