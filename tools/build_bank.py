#!/usr/bin/env python3
"""Zet data/src/*.txt om naar data/bank.json en controleert alles."""
import json, sys, glob, os, hashlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

CATEGORIES = [
    ("sport", "Sport", "Sport", "⚽"),
    ("landen", "Aardrijkskunde", "Geography", "🌍"),
    ("talen", "Talen", "Languages", "🗣️"),
    ("films", "Films & series", "Films & series", "🎬"),
    ("muziek", "Muziek", "Music", "🎵"),
    ("dieren", "Dieren & natuur", "Animals & nature", "🐾"),
    ("eten", "Eten & drinken", "Food & drink", "🍕"),
    ("geschiedenis", "Geschiedenis", "History", "🏛️"),
    ("wetenschap", "Wetenschap", "Science", "🔬"),
    ("ruimte", "Ruimte & sterrenkunde", "Space & astronomy", "🚀"),
    ("games", "Games", "Games", "🎮"),
    ("voertuigen", "Voertuigen", "Vehicles", "🚗"),
]
# keuzes = mogelijke jokervragen per onderwerp
CHOICES = {
    "sport": [("voetbal", "Voetbal", "Football", ["soccer"]), ("tennis", "Tennis", "Tennis", []),
              ("wielrennen", "Wielrennen", "Cycling", ["koers", "fietsen"]), ("basketbal", "Basketbal", "Basketball", ["basket"]),
              ("formule1", "Formule 1", "Formula 1", ["f1", "autosport"]), ("hengelsport", "Hengelsport", "Angling", ["vissen"]), ("olympisch", "Olympische Spelen", "Olympic Games", [])],
    "landen": [("belgie", "België", "Belgium", ["belgique"]), ("thailand", "Thailand", "Thailand", []),
               ("italie", "Italië", "Italy", ["italia"]), ("frankrijk", "Frankrijk", "France", []),
               ("australie", "Australië", "Australia", []), ("spanje", "Spanje", "Spain", []), ("vs", "Verenigde Staten", "United States", ["usa", "amerika"]), ("japan", "Japan", "Japan", []), ("nederland", "Nederland", "Netherlands", []),
               ("hoofdsteden", "Hoofdsteden", "Capitals", []), ("vlaggen", "Vlaggen", "Flags", []), ("rivieren", "Rivieren & bergen", "Rivers & mountains", [])],
    "talen": [("engels", "Engels", "English", []), ("frans", "Frans", "French", []), ("spaans", "Spaans", "Spanish", []),
              ("portugees", "Portugees", "Portuguese", []), ("duits", "Duits", "German", []), ("italiaans", "Italiaans", "Italian", []), ("aziatisch", "Aziatische talen", "Asian languages", [])],
    "films": [("harrypotter", "Harry Potter", "Harry Potter", []), ("starwars", "Star Wars", "Star Wars", []),
              ("disney", "Disney", "Disney", []), ("marvel", "Marvel", "Marvel", []), ("jamesbond", "James Bond", "James Bond", []), ("pixar", "Pixar", "Pixar", []), ("series", "Tv-series", "TV series", [])],
    "muziek": [("belgisch", "Belgische muziek", "Belgian music", []), ("instrumenten", "Instrumenten", "Instruments", []),
               ("jaren80", "Jaren '80", "The '80s", []), ("rock", "Rock", "Rock", []), ("eurovisie", "Songfestival", "Eurovision", [])],
    "dieren": [("huisdieren", "Huisdieren", "Pets", []), ("zeedieren", "Zeedieren", "Sea animals", []),
               ("vissen", "Vissen & hengelen", "Fish & fishing", []), ("tuin", "Planten & tuin", "Plants & garden", []), ("vogels", "Vogels", "Birds", []), ("insecten", "Insecten", "Insects", []), ("safari", "Safaridieren", "Safari animals", [])],
    "eten": [("koken", "Koken", "Cooking", []), ("cocktails", "Cocktails", "Cocktails", []),
             ("belgisch", "Belgische keuken", "Belgian food", []), ("italiaans", "Italiaanse keuken", "Italian food", []), ("aziatisch", "Aziatische keuken", "Asian food", []), ("zoet", "Snoep & desserts", "Sweets & desserts", [])],
    "geschiedenis": [("romeinen", "Romeinen", "Romans", []), ("egypte", "Oude Egypte", "Ancient Egypt", []),
                     ("wereldoorlogen", "Wereldoorlogen", "World wars", []), ("middeleeuwen", "Middeleeuwen", "Middle Ages", []), ("ontdekkers", "Ontdekkingsreizigers", "Explorers", []), ("belgie", "Belgische geschiedenis", "Belgian history", [])],
    "wetenschap": [("lichaam", "Menselijk lichaam", "Human body", []), ("uitvindingen", "Uitvindingen", "Inventions", []),
                   ("scheikunde", "Scheikunde", "Chemistry", []), ("computers", "Computers & internet", "Computers & internet", []), ("natuurkunde", "Natuurkunde", "Physics", [])],
    "ruimte": [("planeten", "Planeten", "Planets", []), ("maan", "De maan", "The Moon", []),
               ("sterren", "Sterren", "Stars", []), ("ruimtevaart", "Ruimtevaart", "Spaceflight", [])],
    "games": [("nintendo", "Nintendo", "Nintendo", []), ("pokemon", "Pokémon", "Pokémon", []),
              ("minecraft", "Minecraft", "Minecraft", []), ("bordspellen", "Bord- & puzzelspellen", "Board & puzzle games", []), ("retro", "Retrogames", "Retro games", []), ("playstation", "PlayStation", "PlayStation", [])],
    "voertuigen": [("autos", "Auto's", "Cars", []), ("vliegtuigen", "Vliegtuigen", "Aircraft", []),
                   ("treinen", "Treinen", "Trains", []), ("boten", "Boten", "Boats", []), ("motoren", "Motoren", "Motorcycles", [])],
}
WITH_CHOICES = set(CHOICES)
TYPES = {"mc", "tf", "rb", "ph", "gs", "wb", "mo"}


def split_lang(s):
    s = s.strip()
    if " // " in s:
        a, b = s.split(" // ", 1)
        return a.strip(), b.strip()
    if "//" in s:
        a, b = s.split("//", 1)
        return a.strip(), b.strip()
    return s, s


def opts(s):
    parts = [p.strip() for p in s.split(";") if p.strip()]
    nl, en = zip(*[split_lang(p) for p in parts])
    return list(nl), list(en)


def parse(path, errors):
    out = []
    cat = choice = None
    year = None
    also = []
    for n, raw in enumerate(open(path, encoding="utf-8"), 1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        where = f"{os.path.basename(path)}:{n}"
        if line.startswith("@cat "):
            cat, choice, also = line[5:].strip(), None, []
            continue
        if line.startswith("@choice "):
            c = line[8:].strip()
            choice = None if c == "-" else c
            also = []
            continue
        if line.startswith("@year "):
            y = line[6:].strip()
            year = None if y == "-" else int(y)
            continue
        if line.startswith("@also "):
            a = line[6:].strip().split("/")
            also.append([a[0], a[1] if len(a) > 1 and a[1] else None])
            continue
        t, rest = line.split(" ", 1)
        if t not in TYPES:
            errors.append(f"{where}: onbekend type {t}")
            continue
        f = [x.strip() for x in rest.split(" | ")]
        q = {"cat": cat, "choice": choice, "type": t, "nl": {}, "en": {}}
        try:
            if t == "mc":
                q["nl"]["q"], q["en"]["q"] = split_lang(f[0])
                q["nl"]["o"], q["en"]["o"] = opts(f[1])
            elif t == "tf":
                q["nl"]["q"], q["en"]["q"] = split_lang(f[0])
                if f[1] not in ("W", "N"):
                    raise ValueError("W of N verwacht")
                q["ans"] = f[1] == "W"
            elif t == "rb":
                q["emoji"] = f[0]
                q["nl"]["o"], q["en"]["o"] = opts(f[1])
            elif t == "ph":
                q["wiki"] = f[0]
                q["nl"]["q"], q["en"]["q"] = split_lang(f[1])
                q["nl"]["o"], q["en"]["o"] = opts(f[2])
            elif t == "gs":
                q["nl"]["q"], q["en"]["q"] = split_lang(f[0])
                q["num"] = float(f[1].replace(",", "."))
                q["nl"]["u"], q["en"]["u"] = split_lang(f[2])
            elif t == "mo":
                q["nl"]["q"], q["en"]["q"] = split_lang(f[0])
                q["month"] = int(f[1])
                if not 1 <= q["month"] <= 12:
                    raise ValueError("maand 1-12 verwacht")
            elif t == "wb":
                hs, o = f[0], f[1]
                hints = [split_lang(h) for h in hs.split(";;")]
                if len(hints) != 3:
                    raise ValueError("3 hints verwacht")
                q["nl"]["h"] = [h[0] for h in hints]
                q["en"]["h"] = [h[1] for h in hints]
                q["nl"]["o"], q["en"]["o"] = opts(o)
        except Exception as e:  # noqa
            errors.append(f"{where}: {e}")
            continue
        for L in ("nl", "en"):
            o = q[L].get("o")
            if o is not None:
                if len(o) != 4:
                    errors.append(f"{where}: {len(o)} opties i.p.v. 4")
                if len(set(x.lower() for x in o)) != len(o):
                    errors.append(f"{where}: dubbele opties ({L})")
        if year:
            q["year"] = year
        if also:
            q["also"] = [list(x) for x in also]
        key = f"{year}|{t}|{cat}|{choice}|{q['nl'].get('q')}|{q.get('emoji')}|{q.get('wiki')}|{(q['nl'].get('h') or [''])[0]}"
        if t == "wb":
            key += "|" + "|".join(q["nl"].get("h") or []) + "|" + (q["nl"].get("o") or [""])[0]
        q["id"] = hashlib.md5(key.encode()).hexdigest()[:10]
        q["_where"] = where
        out.append(q)
    return out


import re
LANG_RE = re.compile(r"in het (Engels|Frans|Spaans|Portugees|Duits|Italiaans|Chinees|Japans|Thais|Russisch|Arabisch|Latijn|Grieks|Hebreeuws|Koreaans|Nederlands|Hindi|Swahili|Zweeds|Fins|Pools|Turks)\b|officiële taal|welke taal|\btalen\b|\btaal\b|letterlijk", re.I)
LANG_CHOICE = [("engels", r"\bEngels"), ("frans", r"\bFrans"), ("spaans", r"\bSpaans"), ("portugees", r"Portugees|Brazili"),
               ("duits", r"\bDuits"), ("italiaans", r"Italiaans"), ("aziatisch", r"Chinees|Japans|Koreaans|Thais|Hindi|Vietnamees|Mandarijn|Kantonees|Indonesisch")]
GEO_CHOICE = [("hoofdsteden", r"hoofdstad|capital"), ("vlaggen", r"\bvlag|\bflag"),
              ("rivieren", r"rivier|\bberg|gebergte|meer\b|waterval|vulkaan|river|mountain|lake|waterfall")]


def autotag(qs):
    """Taalvragen naar Talen, en jokerkeuzes automatisch toekennen."""
    for q in qs:
        if q.get("year") or q["type"] not in ("mc", "tf", "gs", "wb", "ph", "rb"):
            continue
        text = " ".join([q["nl"].get("q") or ""] + (q["nl"].get("h") or []))
        full = text + " " + " ".join(q["nl"].get("o") or []) + " " + (q["en"].get("q") or "")
        lch = None
        for ch, rx in LANG_CHOICE:
            if re.search(rx, text + " " + (q["nl"]["o"][0] if q["nl"].get("o") else ""), re.I):
                lch = ch
                break
        if q["cat"] != "talen" and q["type"] in ("mc", "tf") and LANG_RE.search(text):
            if q["cat"] == "landen" and re.search(r"taal|talen|in het ", text, re.I):
                q["cat"], q["choice"] = "talen", lch
            else:
                q.setdefault("also", []).append(["talen", lch])
        if q["cat"] == "talen" and not q["choice"]:
            q["choice"] = lch
        if q["cat"] == "landen" and not q["choice"]:
            for ch, rx in GEO_CHOICE:
                if re.search(rx, full, re.I):
                    q["choice"] = ch
                    break


def main():
    errors = []
    qs = []
    for p in sorted(glob.glob(os.path.join(ROOT, "data", "src", "*.txt"))):
        qs += parse(p, errors)
    autotag(qs)
    catids = {c[0] for c in CATEGORIES}
    seen = {}
    for q in qs:
        if q["cat"] not in catids:
            errors.append(f"{q['_where']}: onbekend onderwerp {q['cat']}")
        if q["choice"] and q["choice"] not in {c[0] for c in CHOICES.get(q["cat"], [])}:
            errors.append(f"{q['_where']}: onbekende keuze {q['choice']}")
        for ac, ach in q.get("also", []):
            if ac not in catids or (ach and ach not in {c[0] for c in CHOICES.get(ac, [])}):
                errors.append(f"{q['_where']}: onbekende @also {ac}/{ach}")
        if q["id"] in seen:
            errors.append(f"{q['_where']}: dubbel met {seen[q['id']]}")
        seen[q["id"]] = q["_where"]
    if errors:
        print("\n".join(errors))
        sys.exit(1)
    for q in qs:
        del q["_where"]
    bank = {
        "version": 2,
        "categories": [
            {"id": c, "nl": nl, "en": en, "icon": ic,
             "choices": [{"id": i, "nl": a, "en": b, "alias": al} for i, a, b, al in CHOICES.get(c, [])]
             if c in WITH_CHOICES else None}
            for c, nl, en, ic in CATEGORIES],
        "questions": qs,
    }
    with open(os.path.join(ROOT, "data", "bank.json"), "w", encoding="utf-8") as fh:
        json.dump(bank, fh, ensure_ascii=False, separators=(",", ":"))
    # overzicht
    from collections import Counter
    cnt = Counter()
    for q in qs:
        for c, ch in [[q["cat"], q["choice"]]] + q.get("also", []):
            cnt[(c, ch or "-", q["type"])] += 1
    yrs = Counter(q.get("year") for q in qs if q.get("year"))
    print("jaarvragen:", dict(yrs))
    print(f"{len(qs)} vragen")
    for c, *_ in CATEGORIES:
        for ch in ["-"] + [x[0] for x in CHOICES.get(c, [])]:
            row = {t: cnt.get((c, ch, t), 0) for t in ["mc", "tf", "rb", "ph", "gs", "wb", "mo"]}
            print(f"{c:13} {ch:11} " + " ".join(f"{t}:{v}" for t, v in row.items()))


if __name__ == "__main__":
    main()
