#!/usr/bin/env python3
"""Build the study pack: study/site/index.html (single file) + study/pdf/*.pdf.
Usage: uv run --offline --with markdown --with weasyprint python study/_build/build.py [root]
root = the study directory (default: parent of this file's directory).
Content is never modified; missing/partial content is skipped with a warning."""
import html as H, json, re, sys
from pathlib import Path
import markdown

HERE = Path(__file__).resolve().parent
ROOT = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else HERE.parent
ASSETS = HERE / "assets"
CALL = {  # kind -> (icon, label)
    "WHY": ("◎", "Why read this"), "KNOW": ("✓", "You already know"), "KEY": ("★", "Key idea"),
    "EXAMPLE": ("✎", "Example"), "WARN": ("!", "Watch out"), "RESULT": ("◆", "Their results in one breath"),
    "PROJECT": ("➜", "For your Level 2"), "LINKS": ("⇄", "Connections")}
EXT = ["tables", "fenced_code", "toc", "attr_list", "sane_lists"]
def warn(*a): print("WARN:", *a, file=sys.stderr)

# ---------- parsing ----------
def parse_fm(text):
    m = re.match(r"﻿?---[ \t]*\n(.*?)\n---[ \t]*\n?", text, re.S)
    if not m: return {}, text
    fm = {}
    for line in m.group(1).splitlines():
        mm = re.match(r"^(\w+)\s*:\s*(.*)$", line)
        if not mm: continue
        k, v = mm.group(1), mm.group(2).strip()
        if v[:1] in "\"'" and v:
            e = v.find(v[0], 1); v = v[1:e] if e > 0 else v[1:]
        else:
            v = re.sub(r"\s+#.*$", "", v).strip()
            if v.startswith("["):
                try: v = json.loads(v)
                except Exception: v = [x.strip(" \"'") for x in v.strip("[]").split(",") if x.strip()]
            elif re.fullmatch(r"-?\d+", v): v = int(v)
        fm[k] = v
    return fm, text[m.end():]

def nkey(i):  # numeric-aware: "12" < "12c" < "13"
    m = re.match(r"(\d+)(.*)", str(i)); return (int(m.group(1)), m.group(2)) if m else (10**6, str(i))

def callouts(text, store):
    """Turn '> [!KIND]' blockquotes into placeholder tokens; HTML is stored and swapped back after rendering."""
    lines, out, i = text.split("\n"), [], 0
    while i < len(lines):
        if not lines[i].startswith(">"): out.append(lines[i]); i += 1; continue
        j = i
        while j < len(lines) and lines[j].startswith(">"): j += 1
        block = [re.sub(r"^> ?", "", l) for l in lines[i:j]]
        m = re.match(r"\s*\[!(\w+)\]\s*(.*)", block[0])
        if m and m.group(1).upper() in CALL:
            kind = m.group(1).upper(); ic, lab = CALL[kind]
            inner = md_plain("\n".join([m.group(2)] + block[1:]))
            store.append(f'<div class="callout {kind.lower()}"><div class="ch"><span class="ic">{ic}</span>{lab}</div><div class="cb">{inner}</div></div>')
            out += ["", f"CALLOUTTOKEN{len(store)-1}X", ""]
        else: out += lines[i:j]
        i = j
    return "\n".join(out)

def fix_lists(t):
    """python-markdown needs a blank line before a list; writers often omit it. Skips code fences."""
    out, fence, prev = [], False, ""
    for l in t.split("\n"):
        if l.lstrip().startswith("```"): fence = not fence
        if not fence and re.match(r"\s{0,3}(?:[-*+]|\d+[.)])\s+\S", l) and prev.strip() and not re.match(r"\s*(?:[-*+]|\d+[.)])\s", prev) and not prev.startswith(("    ", "\t")):
            out.append("")
        out.append(l); prev = l
    return "\n".join(out)

def md_plain(t):
    t = fix_lists(t)
    t = re.sub(r"==(?=\S)(.+?)(?<=\S)==", r"<mark>\1</mark>", t)
    return markdown.markdown(t, extensions=EXT)

def render_md(text):
    store = []
    text = fix_lists(text)
    t = re.sub(r"==(?=\S)(.+?)(?<=\S)==", r"<mark>\1</mark>", callouts(text, store))
    out = markdown.markdown(t, extensions=EXT)
    for n, h in enumerate(store): out = out.replace(f"<p>CALLOUTTOKEN{n}X</p>", h)
    # <p><img>[caption]</p> (+ optional caption paragraph) -> <figure>
    out = re.sub(r"<p>(<img[^>]*>)\s*(?:<em>(.*?)</em>)?</p>(?:\s*<p><em>(.*?)</em></p>)?",
                 lambda m: f"<figure>{m.group(1)}" + (f"<figcaption>{m.group(2) or m.group(3)}</figcaption>" if (m.group(2) or m.group(3)) else "") + "</figure>", out, flags=re.S)
    return out

def inline_svgs(h, base):
    def f(m):
        src = re.search(r'src="([^"]+)"', m.group(0)); alt = re.search(r'alt="([^"]*)"', m.group(0))
        if not src or not src.group(1).lower().endswith(".svg"): return m.group(0)
        p = (base / src.group(1)).resolve()
        if not p.exists(): warn("missing figure", p); return m.group(0)
        s = re.sub(r"<\?xml.*?\?>|<!DOCTYPE[^>]*>", "", p.read_text(encoding="utf-8"), flags=re.S).strip()
        return re.sub(r"<svg\b", f'<svg role="img" aria-label="{H.escape(alt.group(1) if alt else "figure")}"', s, count=1)
    return re.sub(r"<img\b[^>]*>", f, h)

# ---------- glossary ----------
def slugify(s): return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-") or "term"

def load_json(path):
    try: return json.loads(path.read_text(encoding="utf-8"))
    except Exception as e: warn("bad JSON", path, e); return []

def build_glossary(root):
    ents = {}
    for f in sorted((root / "data/glossary").glob("*.json")):
        fid = f.stem
        for e in (lambda d: d if isinstance(d, list) else [])(load_json(f)):
            if not isinstance(e, dict) or not e.get("term") or not e.get("short"): warn("skip glossary entry in", f.name); continue
            e["paper"] = str(e.get("paper") or fid); k = e["term"].strip().lower()
            if k in ents and not (e["paper"] == fid and ents[k]["paper"] != ents[k].get("_file")): warn("duplicate term", e["term"], "(kept first)"); continue
            e["_file"] = fid; ents[k] = e
    out, used = sorted(ents.values(), key=lambda e: e["term"].lower()), set()
    for e in out:
        s = slugify(e["term"]); n = 2
        while s in used: s = f"{slugify(e['term'])}-{n}"; n += 1
        used.add(s); e["slug"] = s; e.setdefault("aliases", []); e.setdefault("see_also", []); e.setdefault("more", "")
    return out

def names_of(g): return [g["term"]] + [a for a in g.get("aliases", []) if a]
def build_matcher(gloss):
    lookup = {}
    for g in gloss:
        for n in names_of(g):
            if len(n.strip()) >= 2: lookup.setdefault(n.lower(), (g, n))
    if not lookup: return None, lookup
    alts = sorted(lookup, key=len, reverse=True)
    rx = re.compile(r"(?<!\w)(?:" + "|".join(re.escape(a) for a in alts) + r")(?:es|s)?(?!\w)", re.I)
    return rx, lookup

def resolve(txt, lookup):
    """Map a regex hit to (entry, canonical name); short names (<=3 chars) must match case exactly."""
    for cand in (txt, re.sub(r"(es|s)$", "", txt, flags=re.I)):
        hit = lookup.get(cand.lower())
        if hit and (len(hit[1]) > 3 or cand == hit[1]): return hit[0]
    return None

SKIP = {"a", "code", "pre", "h1", "h2", "h3", "h4", "h5", "h6", "svg", "script", "style", "button"}
def link_text(h, rx, lookup, papers_ids=None, glossary=True):
    """One pass over HTML text nodes: '→ NN' becomes paper links; first occurrence of each glossary term gets a link."""
    seen, depth = set(), 0
    parts = re.split(r"(<[^>]+>)", h)
    for k, p in enumerate(parts):
        if p.startswith("<"):
            m = re.match(r"<(/?)(\w+)", p)
            if m and m.group(2).lower() in SKIP and not p.endswith("/>"): depth += -1 if m.group(1) else 1; depth = max(depth, 0)
            continue
        if depth or not p.strip(): continue
        if papers_ids:
            p = re.sub(r"(→\s*)(\d{2}c?)\b", lambda m: f'{m.group(1)}<a href="#/paper/{m.group(2)}">{m.group(2)}</a>' if m.group(2) in papers_ids else m.group(0), p)
        if glossary and rx:
            segs = re.split(r"(<[^>]+>)", p); 
            for q, s in enumerate(segs):
                if s.startswith("<"): continue
                def sub(m):
                    g = resolve(m.group(0), lookup)
                    if not g or g["slug"] in seen: return m.group(0)
                    seen.add(g["slug"]); return f'<a class="gl" href="#/glossary/{g["slug"]}" data-g="{g["slug"]}">{m.group(0)}</a>'
                segs[q] = rx.sub(sub, s)
            p = "".join(segs)
        parts[k] = p
    return "".join(parts)

def terms_in(h, rx, lookup):
    txt = H.unescape(re.sub(r"<[^>]+>", " ", h)); found = set()
    if rx:
        for m in rx.finditer(txt):
            g = resolve(m.group(0), lookup)
            if g: found.add(g["slug"])
    return found

# ---------- quiz ----------
def clean_quiz(q, fid):
    if not isinstance(q, dict) or not q.get("q"): warn("skip quiz item in", fid); return None
    q["paper"] = str(q.get("paper") or fid); t = q["type"] = q.get("type", "mcq")
    q.setdefault("concepts", []); q["core"] = bool(q.get("core"))
    if t == "tf": q.setdefault("options", ["True", "False"])
    if t in ("mcq", "tf"):
        a, opts = q.get("answer"), q.get("options") or []
        if isinstance(a, bool): a = 0 if a else 1
        elif isinstance(a, str):
            a = a.strip(); a = int(a) if a.isdigit() else (ord(a.upper()) - 65 if len(a) == 1 and a.isalpha() else
                [o.lower() for o in opts].index(a.lower()) if a.lower() in [o.lower() for o in opts] else None)
        if not isinstance(a, int) or not 0 <= a < len(opts): warn("bad answer in", q.get("id")); return None
        q["answer"] = a
    elif t != "open": warn("unknown quiz type", t); return None
    return q

# ---------- assembly ----------
def read_text(p): return p.read_text(encoding="utf-8")

def load_papers(root):
    papers = []
    for f in sorted((root / "summaries").glob("*.md")):
        try:
            fm, body = parse_fm(read_text(f))
            pid = str(fm.get("id") or re.match(r"(\d+c?)", f.stem).group(1))
            if not fm.get("title"): warn(f.name, "has no title in front matter; using filename")
            sd = lambda k: (root / fm[k]) if fm.get(k) else None
            papers.append(dict(id=pid, slug=f.stem, title=fm.get("title") or f.stem.replace("_", " "), short=fm.get("short", ""),
                authors=fm.get("authors", ""), year=fm.get("year", ""), venue=fm.get("venue", ""), day=fm.get("day") if isinstance(fm.get("day"), int) else None,
                kind=str(fm.get("kind", "")), read_min=fm.get("read_min", ""), free=str(fm.get("free", "")),
                orig=fm.get("pdf") if sd("pdf") and sd("pdf").exists() else "", body=body))
        except Exception as e: warn("could not parse", f.name, e)
    papers.sort(key=lambda p: nkey(p["id"]))
    return papers

def doc_html(title, inner, css):
    return f'<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>{H.escape(title)}</title><style>{css}</style></head><body>{inner}</body></html>'

def main():
    if not ROOT.is_dir(): sys.exit(f"root not found: {ROOT}")
    papers = load_papers(ROOT); gloss = build_glossary(ROOT)
    quiz = []
    for f in sorted((ROOT / "data/quiz").glob("*.json")):
        d = load_json(f)
        quiz += [q for q in (clean_quiz(x, f.stem) for x in (d if isinstance(d, list) else [])) if q]
    rx, lookup = build_matcher(gloss); ids = {p["id"] for p in papers}
    gm = {g["slug"]: g for g in gloss}
    css_common = read_text(ASSETS / "common.css")
    for g in gloss: g["used_in"] = []
    for p in papers:  # render once for plain HTML (PDF) and once for the site (figures inlined, linked)
        raw = render_md(p["body"]); p["raw"] = raw
        for s in terms_in(raw, rx, lookup): 
            if gm[s]["paper"] != p["id"]: gm[s]["used_in"].append(p["id"])
        p["terms"] = sorted({n.lower() for s in terms_in(raw, rx, lookup) for n in names_of(gm[s])})
        p["html"] = link_text(inline_svgs(raw, ROOT / "summaries"), rx, lookup, ids)
        p["pdf_name"] = p["slug"] + ".pdf"
    for g in gloss: g["used_in"].sort(key=nkey)
    guide_md = ROOT / "READING_GUIDE.md"; guide_raw = ""
    if guide_md.exists():
        _, gb = parse_fm(read_text(guide_md)); gb = re.sub(r"\]\((?:\.?/?summaries/)?(\d+c?)_[^)]*\.md\)", r"](#/paper/\1)", gb)
        guide_raw = render_md(gb)
    else: warn("READING_GUIDE.md not found")
    guide_site = link_text(inline_svgs(guide_raw, ROOT), None, {}, ids, glossary=False) if guide_raw else ""

    pdfdir = ROOT / "pdf"; sitedir = ROOT / "site"
    pdfdir.mkdir(exist_ok=True); sitedir.mkdir(exist_ok=True)
    # ---- PDFs ----
    make_pdfs(papers, gloss, guide_raw, css_common, pdfdir)
    # ---- site ----
    data = dict(guide=guide_site, glossary=[{k: v for k, v in g.items() if not k.startswith("_")} for g in gloss], quiz=quiz,
        papers=[dict({k: p[k] for k in ("id", "title", "short", "authors", "year", "venue", "day", "kind", "read_min", "html", "terms")},
            pdf_orig=("../" + p["orig"]) if p["orig"] else "", pdf_sum=("../pdf/" + p["pdf_name"]) if (pdfdir / p["pdf_name"]).exists() else "") for p in papers])
    js = json.dumps(data, ensure_ascii=False).replace("</", "<\\/").replace(" ", "\\u2028")
    page = (ASSETS / "page.html").read_text(encoding="utf-8")
    page = page.replace("/*CSS*/", css_common + read_text(ASSETS / "site.css")).replace("/*JS*/", read_text(ASSETS / "app.js")) \
               .replace("/*DATA*/", js)  # DATA last: JSON may contain the other markers
    (sitedir / "index.html").write_text(page, encoding="utf-8")
    print(f"site: {len(papers)} papers, {len(gloss)} glossary terms, {len(quiz)} questions -> {sitedir/'index.html'}")

def paper_block(p, first=False):
    meta = " · ".join(str(x) for x in [p["authors"], p["year"], p["venue"]] if x)
    sub = f'Paper {p["id"]}' + (f' · Day {p["day"]}' if p["day"] else "") + (f' · {p["kind"]}' if p["kind"] else "") + (f' · {p["read_min"]} min' if p["read_min"] else "")
    return f'<section class="doc"><h1>{H.escape(p["id"])} · {H.escape(p["title"])}</h1><div class="meta">{H.escape(sub)}<br>{H.escape(meta)}</div><div class="prose">{p["raw"]}</div></section>'

def gloss_block(gloss):
    items = "".join(f'<div class="gentry"><b>{H.escape(g["term"])}</b>' + (f' <span class="src">({H.escape(", ".join(g["aliases"]))})</span>' if g["aliases"] else "") +
        f'<div>{H.escape(g["short"])} {H.escape(g["more"])}</div><div class="src">Introduced in paper {H.escape(g["paper"])}' +
        (f' · also used in {", ".join(g["used_in"])}' if g["used_in"] else "") + "</div></div>" for g in gloss)
    return f'<section class="doc"><h1>Glossary</h1><div class="prose">{items or "<p>No terms yet.</p>"}</div></section>'

def make_pdfs(papers, gloss, guide_raw, css_common, pdfdir):
    try:
        import weasyprint, logging; logging.getLogger("weasyprint").setLevel(logging.ERROR)
    except Exception as e: warn("weasyprint unavailable, skipping PDFs:", e); return False
    css = css_common + read_text(ASSETS / "pdf.css"); base = str(ROOT / "summaries") + "/"
    def w(name, title, blocks):
        try: weasyprint.HTML(string=doc_html(title, "".join(blocks), css), base_url=base).write_pdf(str(pdfdir / name)); print("pdf:", name)
        except Exception as e: warn("PDF failed", name, e)
    guide = [f'<section class="doc">{"" if guide_raw.lstrip().startswith("<h1") else "<h1>Reading guide</h1>"}<div class="prose">{guide_raw}</div></section>'] if guide_raw else []
    for p in papers: w(p["pdf_name"], p["title"], [paper_block(p)])
    if guide: w("00_READING_GUIDE.pdf", "Reading guide", guide)
    gb = [gloss_block(gloss)] if gloss else []
    if gb: w("99_GLOSSARY.pdf", "Glossary", gb)
    if papers: w("ALL_IN_READING_ORDER.pdf", "Study pack", guide + [paper_block(p) for p in papers] + gb)
    return True

main()
