#!/usr/bin/env python3
"""Prueba: ¿se pueden leer las tablas oficiales de habous.gov.ma? Mira la página principal."""
import json, os, re, ssl, sys, time, urllib.request, urllib.robotparser
from html.parser import HTMLParser

BASE = "https://www.habous.gov.ma"
URL = BASE + "/prieres/horaire_hijri_2.php?ville={}"
CITIES = {58: "Casablanca", 1: "Rabat"}
AGENT = "Athan-app (+https://github.com/Mundial-45/Athan)"


class Page(HTMLParser):
    """Filas de la tabla «horaire» y las listas desplegables de la página."""

    def __init__(self):
        super().__init__()
        self.rows, self.selects = [], {}
        self.depth = 0
        self.cell = self.option = self.select = None

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "table" and (self.depth or a.get("id") == "horaire"):
            self.depth += 1
        elif tag == "tr" and self.depth:
            self.rows.append([])
        elif tag in ("td", "th") and self.depth:
            self.cell = []
        elif tag == "select":
            self.select = a.get("name") or a.get("id") or "?"
            self.selects[self.select] = []
        elif tag == "option" and self.select:
            self.option = [a.get("value", ""), ""]
            self.selects[self.select].append(self.option)

    def handle_endtag(self, tag):
        if tag == "table" and self.depth:
            self.depth -= 1
        elif tag in ("td", "th") and self.cell is not None and self.rows:
            self.rows[-1].append(" ".join("".join(self.cell).split()))
            self.cell = None
        elif tag == "select":
            self.select = self.option = None
        elif tag == "option":
            self.option = None

    def handle_data(self, data):
        if self.cell is not None:
            self.cell.append(data)
        if self.option:
            self.option[1] += data.strip()


def context():
    """Comprobación normal, más el intermedio ya verificado que el servidor omite."""
    ctx = ssl.create_default_context()
    extra = os.environ.get("HABOUS_CA")
    if extra:
        ctx.load_verify_locations(cafile=extra)
    return ctx


def get(url):
    request = urllib.request.Request(url, headers={"User-Agent": AGENT})
    with urllib.request.urlopen(request, timeout=40, context=context()) as response:
        return response.status, response.read().decode("utf-8", "replace")


def main(out):
    report = {"at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "cities": {}}
    # Si el sitio no deja leer sus reglas o prohíbe la página, no se descarga nada.
    robots = urllib.robotparser.RobotFileParser()
    try:
        status, text = get(BASE + "/robots.txt")
        robots.parse(text.splitlines())
        report["robots"] = {"status": status, "text": text[:2000]}
    except urllib.error.HTTPError as e:
        report["robots"] = {"status": e.code}
        if e.code == 404:  # no hay reglas
            robots.parse([])
        else:
            report["stop"] = "robots.txt no accesible"
    except Exception as e:
        report["robots"] = {"error": str(e)}
        report["stop"] = "robots.txt no accesible"
    if "stop" not in report:
        url = BASE + "/"
        if not robots.can_fetch(AGENT, url):
            report["stop"] = "robots.txt lo prohíbe"
        else:
            try:
                status, text = get(url)
                section = re.search(r'<section[^>]*id="prieres".*?</section>', text, re.S)
                scripts = re.findall(r"<script\b([^>]*)>(.*?)</script>", text, re.S)
                report["home"] = {"status": status, "bytes": len(text),
                                  "section": section.group(0)[:30000] if section else None,
                                  "src": [m for a, _ in scripts for m in re.findall(r'src="([^"]+)"', a)],
                                  "inline": [b.strip()[:12000] for _, b in scripts if re.search("ville|priere|horaire", b, re.I)]}
                report["files"] = {}
                for src in report["home"]["src"]:
                    path = BASE + "/" + src.lstrip("/")
                    if not robots.can_fetch(AGENT, path):
                        continue
                    time.sleep(3)
                    code, body = get(path)
                    # De los datos basta una muestra; el programa de la página se guarda entero.
                    if src.startswith("data/horaires-"):  # lista de ciudades: código y nombre
                        month = json.loads(body[body.index(".push(") + 6:body.rindex(")")])
                        report["villes"] = [[v["c"], v["n"]] for v in month["villes"]]
                    report["files"][src.split("?")[0]] = {"bytes": len(body), "text": body[:2500 if src.startswith("data/") else 15000]}
            except Exception as e:
                report["home"] = dict(report.get("home", {}), error=str(e))
    os.makedirs(out, exist_ok=True)
    with open(os.path.join(out, "prueba.json"), "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=1)
    print(json.dumps(report, ensure_ascii=False)[:3000])


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "salida")
