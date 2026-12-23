"""Troop 420: which families / adults carried the load in a year, in HOURS -> self-contained HTML report.

Combines three sources:
  * 53104 Export Events To Excel      -> who LED each activity (Leaders column)
  * 45935 Export Event Participation  -> which adults ATTENDED, with camping nights / recorded service hours
  * Volunteer-points app              -> household grouping only (adults, families; read-only). Points aren't used.
Hours = event length from the calendar (12 h per day for multi-day events); recorded service hours override.
Pull the exports with troop420-tools:  python3 twh_export.py --login --preset volunteer-points

Scouts named as leaders are counted, never named. Output stays on this computer.

    python3 tools/adult_load_report.py [--year 2026] [--exports ~/Documents/Troop420/exports]
                                       [--out ~/Documents/Troop420/reports] [--by family|adult]
"""
import argparse
import datetime as dt
import html
import json
import re
import subprocess
import sys
import urllib.request
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from unstaffed_events import NOT_ACTIVITY_NAME, NOT_ACTIVITY_TYPES, iso, latest, split_leaders  # noqa: E402

REPO = Path(__file__).resolve().parent.parent
# Activity families for the profile; anything else falls into "Other".
GROUPS = [
    ("Campouts & treks", {"Campout", "Training / Campout", "High Adventure Trek", "Trek Training"}),
    ("Service", {"Community Service", "Conservation-related Service Project", "Troop Service Day"}),
    ("Fundraising", {"Tree Lot Fundraiser", "Fundraiser"}),
    ("Merit badges", {"Merit Badge Clinic", "MB Day / Weekend"}),
    ("Outings", {"Hike", "Outing / Field Trip", "Cycling"}),
    ("Advancement & CoH", {"Court of Honor", "Eagle Court of Honor", "Board of Review", "Trail to Eagle", "SM Conference"}),
    ("Meetings", {"Troop Meeting", "Patrol Meeting", "Committee Meeting"}),
    ("Training", {"Training"}),
    ("Recruiting & OA", {"Recruiting Event", "OA"}),
]
GROUP_OF = {t: g for g, ts in GROUPS for t in ts}
GROUP_NAMES = [g for g, _ in GROUPS] + ["Other"]
COLORS = ["#BB0000", "#2D6A4F", "#E9A100", "#1D4E89", "#7B2CBF", "#C2185B", "#5D6D7E", "#00838F", "#8D6E63", "#9E9E9E"]


def norm_tokens(name):
    return re.sub(r"[^A-Za-z\s'-]", " ", name or "").lower().split()


class People:
    """Known adults keyed by (first, last); resolves 'First Last' or 'Last, First M' to one display name."""

    def __init__(self, exports):
        self.keys = {}   # (first, last) -> display "First Last"
        names = set()
        for r in latest(exports, "45935"):
            if r.get("Adult?", "").upper().startswith("Y"):
                names.add(r["Participant"])
        for r in latest(exports, "54040"):
            names.add(r["Adult"])
        for r in latest(exports, "57107"):
            names.add(r["Name"])
        for n in names:
            last, _, first = n.partition(",")
            if first.strip():
                f, l = first.strip().split()[0], last.strip()
                self.keys[(f.lower(), l.lower())] = f"{f} {l}"

    def resolve(self, name):
        if "," in name:
            last, _, first = name.partition(",")
            t = norm_tokens(first)[:1] + norm_tokens(last)
        else:
            t = norm_tokens(name)
        if len(t) < 2:
            return None
        f = t[0]
        first_ok = lambda kf: f == kf or (len(f) >= 3 and len(kf) >= 3 and (f.startswith(kf) or kf.startswith(f)))
        # Surnames may be several words or hyphenated ("Van Dyke", "Gurney Greene"): compare the whole surname
        # against the end of the name, so middle names and initials in between don't matter.
        tail = " ".join(t[1:]).replace("-", " ")
        best = None
        for (kf, kl), disp in self.keys.items():
            kl_s = kl.replace("-", " ")
            if (tail == kl_s or tail.endswith(" " + kl_s)) and first_ok(kf):
                if f == kf:
                    return disp
                best = best or disp   # nickname match (Rob/Robert, Chris/Christy)
        return best


def load_points(year):
    return _api(f"public_entries?year=eq.{year}&select=*")


def _api(path):
    cfg = (REPO / "config.js").read_text()
    url = re.search(r'SUPABASE_URL:\s*"([^"]*)"', cfg).group(1)
    key = re.search(r'SUPABASE_ANON_KEY:\s*"([^"]*)"', cfg).group(1)
    if not url:
        return []
    req = urllib.request.Request(f"{url}/rest/v1/{path}", headers={"apikey": key, "Authorization": f"Bearer {key}"})
    return json.load(urllib.request.urlopen(req, timeout=30))


def family_standings(families, adults, entries):
    """Run the app's own rules.js (targets, registration credit, recognition) so family points match the site exactly."""
    js = """
      global.window = {}; require(process.argv[1]);
      const { families, adults, entries } = JSON.parse(require('fs').readFileSync(0, 'utf8'));
      const out = families.map(f => window.T420.familySummary(
        { ...f, registered_adults: adults.filter(a => a.family_name === f.name && a.registered !== false).length },
        entries.filter(e => e.family_name === f.name)));
      process.stdout.write(JSON.stringify(out.map(f => ({ name: f.name, total: f.total, target: f.target, pct: f.pct,
        met: f.met, tier: f.tier ? f.tier.name : null, scouts: f.scouts, registered_adults: f.registered_adults }))));"""
    r = subprocess.run(["node", "-e", js, str(REPO / "rules.js")], input=json.dumps(
        {"families": families, "adults": adults, "entries": entries}), capture_output=True, text=True, check=True)
    return {f["name"]: f for f in json.loads(r.stdout)}


TIME_FMT = "%m/%d/%y %I:%M %p"


def event_hours(start, end):
    """Hours an adult gives to one event: end - start for a same-day event; 12 h per calendar day for
    multi-day events (campouts), so sleep isn't counted. None if the calendar has no usable times."""
    try:
        s_, e_ = dt.datetime.strptime(start.strip(), TIME_FMT), dt.datetime.strptime(end.strip(), TIME_FMT)
    except (ValueError, AttributeError):
        return None
    if e_ <= s_:
        return None
    days = (e_.date() - s_.date()).days
    return round((e_ - s_).total_seconds() / 3600, 2) if days == 0 else 12.0 * (days + 1)


def build(year, exports, with_points, through=None):
    """through: last date counted (default today). Later calendar entries haven't happened yet, so
    an empty Leaders field there means 'not staffed yet', not 'nobody led it'."""
    through = through or dt.date.today()
    ppl = People(exports)
    A = defaultdict(lambda: {"led": Counter(), "led_events": [], "att": Counter(), "att_n": 0, "nights": 0.0,
                             "service": 0.0, "months_led": Counter(), "months_att": Counter(), "points": 0, "pts_by": Counter(),
                             "hours_ev": {}, "lead_hours": 0.0, "lead_h_by": Counter(), "h_by": Counter()})
    seen, total_acts, unled, scout_only, scout_lead_slots, unled_meetings = set(), 0, 0, 0, 0, 0
    acts_by_group = Counter()
    acts = []   # every counted activity: date, type, group, name, adult leaders, Scout-leader count
    att_events = defaultdict(set)   # adult -> {(event, date, group, month)}
    ev_hours, no_time = {}, 0       # (event name, date) -> hours; events without usable times
    for r in latest(exports, "53104"):
        d = iso(r["Start"])
        if not d or d.year != year or d > through:
            continue
        typ, name = r["Type"].strip(), r["Event"].strip()
        if typ in NOT_ACTIVITY_TYPES or NOT_ACTIVITY_NAME.search(name):
            continue
        k = (name, r["Start"].strip())
        if k in seen:
            continue
        seen.add(k)
        total_acts += 1
        g = GROUP_OF.get(typ, "Other")
        acts_by_group[g] += 1
        leaders = split_leaders(r["Leaders"])
        adults = sorted({p for p in (ppl.resolve(x) for x in leaders) if p})
        scouts = len(leaders) - len(adults)
        scout_lead_slots += max(scouts, 0)
        hrs = event_hours(r["Start"], r.get("End", ""))
        if hrs is None:
            no_time += 1
            hrs = 0.0
        ev_hours[(name.lower(), d)] = hrs
        acts.append({"date": d, "type": typ, "group": g, "name": name, "adults": adults, "scouts": scouts, "hours": hrs})
        if not adults:
            unled += 1
            scout_only += 1 if scouts else 0
            unled_meetings += 1 if g == "Meetings" else 0
        for a in adults:
            A[a]["led"][g] += 1
            A[a]["months_led"][d.month] += 1
            A[a]["led_events"].append((d.isoformat(), typ, name, len(adults)))
            A[a]["hours_ev"][(name.lower(), d)] = max(A[a]["hours_ev"].get((name.lower(), d), 0), hrs)
            A[a]["lead_hours"] += hrs
            A[a]["lead_h_by"][g] += hrs

    att_seen = set()
    for r in latest(exports, "45935"):
        if not r.get("Adult?", "").upper().startswith("Y"):
            continue
        d = iso(r["Date"])
        if not d or d.year != year or d > through:
            continue
        a = ppl.resolve(r["Participant"])
        if not a:
            continue
        k = (a, r["Event"].strip(), r["Date"].strip())
        if k in att_seen:
            continue
        att_seen.add(k)
        g = GROUP_OF.get(r["Event Type"].strip(), "Other")
        x = A[a]
        x["att"][g] += 1; x["att_n"] += 1; x["months_att"][d.month] += 1
        num = lambda c: float((r.get(c) or "0").replace(",", "") or 0)
        recorded = num("Service Hours") + num("Conservation Hours")
        key = (r["Event"].strip().lower(), d)
        hrs = recorded if recorded > 0 else ev_hours.get(key, 0.0)
        x["hours_ev"][key] = max(x["hours_ev"].get(key, 0), hrs)
        att_events[a].add((r["Event"].strip(), r["Date"].strip(), g, d.month, hrs))
        x["nights"] += num("Camping Nights") + num("Cabin Camping")
        x["service"] += num("Service Hours") + num("Conservation Hours")

    group_of_ev = {(a_["name"].lower(), a_["date"]): a_["group"] for a_ in acts}
    pts_unmatched = 0
    if with_points:
        for e in load_points(year):
            a = ppl.resolve(e["adult_name"])
            if not a:
                pts_unmatched += 1
                continue
            A[a]["points"] += e["points"]
            A[a]["pts_by"][e["contribution"]] += e["points"]

    rows = []
    for name, x in A.items():
        led = sum(x["led"].values())
        if not (led or x["att_n"] or x["points"]):
            continue
        # Load index: leading counts 3x attending; points add a little, so a heavy but uncredited volunteer still shows.
        hours = round(sum(x["hours_ev"].values()), 1)
        h_by = Counter()
        for k_, h_ in x["hours_ev"].items():
            h_by[group_of_ev.get(k_, "Other")] += h_
        load = hours
        rows.append({"name": name, "led": led, "led_by": {g: x["led"].get(g, 0) for g in GROUP_NAMES},
                     "att": x["att_n"], "att_by": {g: x["att"].get(g, 0) for g in GROUP_NAMES},
                     "nights": round(x["nights"], 1), "service": round(x["service"], 1), "points": x["points"],
                     "pts_by": dict(x["pts_by"].most_common()), "months_led": [x["months_led"].get(m, 0) for m in range(1, 13)],
                     "months_att": [x["months_att"].get(m, 0) for m in range(1, 13)], "load": round(load, 1),
                     "solo": sum(1 for *_, n in x["led_events"] if n == 1),
                     "events": sorted(x["led_events"]), "hours": hours, "lead_hours": round(x["lead_hours"], 1),
                     "h_by": {g: round(h_by.get(g, 0), 1) for g in GROUP_NAMES}, "hours_ev": x["hours_ev"]})
    rows.sort(key=lambda r: (-r["load"], r["name"]))
    led_total = sum(r["led"] for r in rows)
    meta = {"year": year, "activities": total_acts, "unled": unled, "unled_meetings": unled_meetings, "scout_only": scout_only,
            "scout_lead_slots": scout_lead_slots, "adults": len(rows), "adults_leading": sum(1 for r in rows if r["led"]),
            "lead_slots": led_total, "acts_by_group": {g: acts_by_group.get(g, 0) for g in GROUP_NAMES},
            "pts_unmatched": pts_unmatched, "with_points": with_points, "through": through.isoformat(),
            "acts": acts, "att_events": att_events, "people": ppl, "no_time": no_time,
            "hours_total": round(sum(r["hours"] for r in rows), 1), "group_of_ev": group_of_ev}
    return rows, meta


def build_families(rows, meta, year):
    """Roll adults up into the volunteer-points app's households (same merges, same points engine).
    A family 'leads' an activity once, however many of its adults are listed on it."""
    ppl = meta["people"]
    app_adults = _api(f"adults?year=eq.{year}&select=*")
    families = _api(f"families?year=eq.{year}&select=*")
    fam_of = {}
    for a in app_adults:
        p = ppl.resolve(a["name"])
        if p:
            fam_of[p] = a["family_name"]
    # Adults the app doesn't know yet fall back to a surname household, flagged in the report.
    unmapped = sorted({r["name"] for r in rows if r["name"] not in fam_of})
    for n in unmapped:
        fam_of[n] = n.split()[-1] + " (not in points app)"
    standings = {}   # hours report: points standings not used

    by_row = {r["name"]: r for r in rows}
    F = defaultdict(lambda: {"members": [], "acts": [], "att": set()})
    for n, fam in fam_of.items():
        if n in by_row:
            F[fam]["members"].append(by_row[n])
        F[fam]["att"] |= meta["att_events"].get(n, set())
    for act in meta["acts"]:
        fams = sorted({fam_of[a] for a in act["adults"] if a in fam_of})
        act["families"] = fams
        for fam in fams:
            F[fam]["acts"].append(act)

    out = []
    for fam, x in F.items():
        if not x["members"] and not x["acts"]:
            continue
        led_by = Counter(a["group"] for a in x["acts"])
        months_led = Counter(a["date"].month for a in x["acts"])
        months_att = Counter(t[3] for t in x["att"])
        att_by = Counter(t[2] for t in x["att"])
        st = standings.get(fam, {})
        pts = st.get("total", sum(m["points"] for m in x["members"]))
        led, att = len(x["acts"]), len({t[:2] for t in x["att"]})
        hours = round(sum(m["hours"] for m in x["members"]), 1)
        h_by = Counter()
        for m_ in x["members"]:
            h_by.update(m_["h_by"])
        lead_hours = round(sum(a["hours"] for a in x["acts"]), 1)
        out.append({
            "name": fam, "members": sorted((m["name"] for m in x["members"]), key=lambda n: -by_row[n]["load"]),
            "member_rows": sorted(x["members"], key=lambda m: -m["load"]),
            "led": led, "led_by": {g: led_by.get(g, 0) for g in GROUP_NAMES},
            "att": att, "att_by": {g: att_by.get(g, 0) for g in GROUP_NAMES},
            "nights": round(sum(m["nights"] for m in x["members"]), 1), "service": round(sum(m["service"] for m in x["members"]), 1),
            "points": pts, "target": st.get("target"), "pct": st.get("pct"), "tier": st.get("tier"), "met": st.get("met"),
            "scouts": st.get("scouts"), "registered": st.get("registered_adults"),
            "pts_by": Counter(), "months_led": [months_led.get(m, 0) for m in range(1, 13)],
            "months_att": [months_att.get(m, 0) for m in range(1, 13)],
            "load": hours, "hours": hours, "lead_hours": lead_hours, "h_by": {g: round(h_by.get(g, 0), 1) for g in GROUP_NAMES},
            "solo": sum(1 for a in x["acts"] if len(a["families"]) == 1),
            "events": sorted((a["date"].isoformat(), a["type"], a["name"], len(a["families"])) for a in x["acts"])})
    out.sort(key=lambda r: (-r["load"], r["name"]))
    fmeta = dict(meta, adults=len(rows), families=len(out), families_leading=sum(1 for r in out if r["led"]),
                 lead_slots=sum(r["led"] for r in out), unmapped=unmapped,
                 families_total=len(families), families_met=0, hours_total=round(sum(r["hours"] for r in out), 1))
    return out, fmeta


# ---------------------------------------------------------------- HTML ---
def svg_stacked_bars(rows, key, title, n=20):
    top = [r for r in rows if sum(r[key].values())][:n] if key == "led_by" else rows[:n]
    top = sorted(top, key=lambda r: -sum(r[key].values()))[:n]
    if not top:
        return "<p class='muted'>No data.</p>"
    mx = max(sum(r[key].values()) for r in top)
    W, lab, rh = 760, 150, 22
    H = len(top) * rh + 30
    out = [f'<svg viewBox="0 0 {W} {H}" role="img" aria-label="{html.escape(title)}">']
    for i, r in enumerate(top):
        y, x0 = i * rh + 4, lab
        out.append(f'<text x="{lab - 8}" y="{y + 14}" text-anchor="end" class="lbl">{html.escape(r["name"])}</text>')
        for gi, g in enumerate(GROUP_NAMES):
            v = r[key][g]
            if not v:
                continue
            w = v / mx * (W - lab - 50)
            out.append(f'<rect x="{x0:.1f}" y="{y}" width="{w:.1f}" height="{rh - 6}" fill="{COLORS[gi]}"><title>{html.escape(r["name"])} · {g}: {v:g}{" h" if key == "h_by" else ""}</title></rect>')
            x0 += w
        tot = sum(r[key].values())
        out.append(f'<text x="{x0 + 6:.1f}" y="{y + 14}" class="val">{tot:.0f}{" h" if key == "h_by" else ""}</text>')
    out.append("</svg>")
    return "".join(out)


def legend():
    return '<div class="legend">' + "".join(f'<span><i style="background:{COLORS[i]}"></i>{g}</span>' for i, g in enumerate(GROUP_NAMES)) + "</div>"


def heatmap(rows, n=25):
    top = rows[:n]
    mx = max([max(r["months_led"][m] * 3 + r["months_att"][m] for m in range(12)) for r in top] + [1])
    months = "JFMAMJJASOND"
    head = "".join(f"<th>{m}</th>" for m in months)
    body = []
    for r in top:
        cells = []
        for m in range(12):
            led, att = r["months_led"][m], r["months_att"][m]
            v = led * 3 + att
            a = 0 if not v else 0.15 + 0.85 * v / mx
            tip = f"{r['name']} · {months[m]}: led {led}, attended {att}"
            ink = ";color:#fff;font-weight:600" if a > 0.6 else ""
            cells.append(f'<td title="{html.escape(tip)}" style="background:rgba(187,0,0,{a:.2f}){ink}">{led or ""}</td>')
        body.append(f"<tr><th class='nm'>{html.escape(r['name'])}</th>{''.join(cells)}</tr>")
    return f"<div class='table-wrap'><table class='heat'><thead><tr><th></th>{head}</tr></thead><tbody>{''.join(body)}</tbody></table></div>"


def matrix(rows, n=25):
    top = [r for r in rows if r["led"]][:n]
    mx = max([v for r in top for v in r["led_by"].values()] + [1])
    head = "".join(f"<th class='rot'><div>{g}</div></th>" for g in GROUP_NAMES)
    body = []
    for r in top:
        cells = "".join(
            f'<td style="background:rgba(45,106,79,{(0.12 + 0.88 * v / mx) if v else 0:.2f}){";color:#fff;font-weight:600" if v / mx > 0.6 else ""}" title="{html.escape(r["name"])} led {v} {g}">{v or ""}</td>'
            for g, v in r["led_by"].items())
        body.append(f"<tr><th class='nm'>{html.escape(r['name'])}</th>{cells}</tr>")
    return f"<div class='table-wrap'><table class='heat'><thead><tr><th></th>{head}</tr></thead><tbody>{''.join(body)}</tbody></table></div>"


def sankey(acts, n_fams=14, include_unled=False, W=900):
    """Activity kinds (left) -> families who led them (right), weighted by event hours. An activity co-led by
    k families sends 1/k of its hours to each, so the left side adds up to the real hours of led activities."""
    flows = Counter()
    for a in acts:
        fams = a.get("families") or []
        if not fams:
            if include_unled:
                flows[(a["group"], "No adult leader listed")] += a["hours"]
            continue
        for f in fams:
            flows[(a["group"], f)] += a["hours"] / len(fams)
    return draw_sankey(flows, n_fams, include_unled, W, "Activities led → families")


def participation_flows(fam_rows):
    """Activity kind -> family, weighted by every adult hour (leading or attending)."""
    flows = Counter()
    for r in fam_rows:
        for g, h in r["h_by"].items():
            if h:
                flows[(g, r["name"])] += h
    return flows


def draw_sankey(flows, n_fams=14, include_unled=False, W=900, label="Sankey"):
    fam_tot = Counter()
    for (g, f), v in flows.items():
        if f != "No adult leader listed":
            fam_tot[f] += v
    keep = [f for f, _ in fam_tot.most_common(n_fams)]
    rest = len(fam_tot) - len(keep)
    other = f"{rest} other families" if rest else None
    merged = Counter()
    for (g, f), v in flows.items():
        merged[(g, f if (f in keep or f == "No adult leader listed") else other)] += v
    left = [g for g in GROUP_NAMES if any(gg == g for gg, _ in merged)]
    right = keep + ([other] if other else []) + (["No adult leader listed"] if include_unled and any(f == "No adult leader listed" for _, f in merged) else [])
    if not left:
        return "<p class='muted'>No led activities.</p>"
    lv = {g: sum(v for (gg, _), v in merged.items() if gg == g) for g in left}
    rv = {f: sum(v for (_, ff), v in merged.items() if ff == f) for f in right}
    total = sum(lv.values())
    gap, nodew, lab_l, lab_r = 6, 14, 180, 230
    H = max(380, 22 * len(right) + 40)
    scale = (H - 20 - gap * (max(len(left), len(right)) - 1)) / total
    xl, xr = lab_l, W - lab_r

    def stack(names, vals):
        pos, y = {}, 10
        for nm in names:
            h = max(vals[nm] * scale, 2)
            pos[nm] = [y, h]
            y += h + gap
        return pos
    lp, rp = stack(left, lv), stack(right, rv)
    lcur = {g: lp[g][0] for g in left}
    rcur = {f: rp[f][0] for f in right}
    out = [f'<svg viewBox="0 0 {W} {H}" role="img" aria-label="{html.escape(label)}">']
    for g in left:
        for f in right:
            v = merged.get((g, f), 0)
            if not v:
                continue
            h = v * scale
            y0, y1 = lcur[g], rcur[f]
            lcur[g] += h; rcur[f] += h
            c = COLORS[GROUP_NAMES.index(g)]
            mx = (xl + nodew + xr) / 2
            path = (f"M{xl + nodew},{y0:.1f} C{mx},{y0:.1f} {mx},{y1:.1f} {xr},{y1:.1f} "
                    f"L{xr},{y1 + h:.1f} C{mx},{y1 + h:.1f} {mx},{y0 + h:.1f} {xl + nodew},{y0 + h:.1f} Z")
            out.append(f'<path d="{path}" fill="{c}" fill-opacity="{0.25 if f == "No adult leader listed" else 0.45}" class="flow">'
                       f'<title>{html.escape(g)} → {html.escape(f)}: {v:.1f} h</title></path>')
    def spread(names, pos):   # keep labels >= 14 px apart; bands keep their true size
        ys, last = {}, -1e9
        for nm in names:
            y_ = max(pos[nm][0] + pos[nm][1] / 2 + 4, last + 14)
            ys[nm] = last = y_
        return ys
    ly, ry = spread(left, lp), spread(right, rp)
    H = max(H, int(max(list(ly.values()) + list(ry.values())) + 10))
    out[0] = f'<svg viewBox="0 0 {W} {H}" role="img" aria-label="{html.escape(label)}">'
    for g in left:
        y, h = lp[g]
        out.append(f'<rect x="{xl}" y="{y:.1f}" width="{nodew}" height="{h:.1f}" fill="{COLORS[GROUP_NAMES.index(g)]}"/>')
        out.append(f'<text x="{xl - 6}" y="{ly[g]:.1f}" text-anchor="end" class="lbl">{html.escape(g)} <tspan class="val">{lv[g]:.0f} h</tspan></text>')
    for f in right:
        y, h = rp[f]
        fill = "#9E9E9E" if f in (other, "No adult leader listed") else "#2D3D3C"
        out.append(f'<rect x="{xr}" y="{y:.1f}" width="{nodew}" height="{h:.1f}" fill="{fill}"/>')
        out.append(f'<text x="{xr + nodew + 6}" y="{ry[f]:.1f}" class="lbl">{html.escape(f)} <tspan class="val">{rv[f]:.0f} h</tspan></text>')
    out.append("</svg>")
    return "".join(out)


def render(rows, meta, out, unit="family", adult_rows=None):
    fam = unit == "family"
    U, Us = ("family", "families") if fam else ("adult", "adults")
    lead_rows = sorted([r for r in rows if r["led"]], key=lambda r: -r["led"])
    slots = meta["lead_slots"] or 1
    top5 = sum(r["led"] for r in lead_rows[:5])
    cum, k80 = 0, 0
    for i, r in enumerate(lead_rows, 1):
        cum += r["led"]
        if cum >= 0.8 * slots:
            k80 = i; break
    h_rows = sorted(rows, key=lambda r: -r["hours"])
    h_total = sum(r["hours"] for r in rows) or 1
    hk, cum_h = 0, 0
    for i, r in enumerate(h_rows, 1):
        cum_h += r["hours"]
        if cum_h >= 0.5 * h_total:
            hk = i; break
    n_lead, n_all = (meta["families_leading"], meta["families"]) if fam else (meta["adults_leading"], meta["adults"])
    tiles = [
        (meta["activities"], f"{meta['year']} activities on the calendar"),
        (meta["unled"], f"had no adult leader listed ({meta['unled_meetings']} of them troop, patrol or committee meetings"
                         + (f"; {meta['scout_only']} Scout-led only" if meta["scout_only"] else "") + ")"),
        (n_lead, f"{Us} led at least one activity (of {n_all} with any activity)"),
        (f"{top5 / slots:.0%}", f"of {U} lead slots were filled by the top 5 {Us}"),
        (k80 or "-", f"{Us} covered 80% of all leads"),
    ]
    tiles = [(f"{h_total:,.0f}", f"adult volunteer hours at {meta['year']} activities")] + tiles
    tiles.append((f"{sum(r['hours'] for r in h_rows[:5]) / h_total:.0%}", f"of all adult hours came from the top 5 {Us}"))
    tiles.append((hk or "-", f"{Us} gave half of all adult hours"))
    tiles_html = "".join(f"<div class='tile'><b>{v}</b><span>{html.escape(t)}</span></div>" for v, t in tiles)

    def tier_cell(r):
        if not meta["with_points"]:
            return ""
        if r.get("target") is None:
            return f"<td class='n'>{r['points']}</td><td></td>"
        badge = r["tier"] or ("Target met" if r["met"] else f"{r['pct']}%")
        cls = "ok" if r["met"] else ""
        return f"<td class='n'>{r['points']} <span class='muted small'>/ {r['target']}</span></td><td><span class='pill {cls}'>{html.escape(badge)}</span></td>"

    def tr(r, i):
        who = html.escape(r["name"])
        if fam:
            who += "<div class='muted small'>" + html.escape(", ".join(r["members"])) + "</div>"
        return (f"<tr><td class='n'>{i}</td><td>{who}</td><td class='n'><b>{r['hours']:,.0f}</b></td><td class='n'>{r['lead_hours']:,.0f}</td>"
                f"<td class='n'>{r['led']}</td><td class='n'>{r['solo']}</td><td class='n'>{r['att']}</td><td class='n'>{r['nights']:g}</td>"
                f"<td class='n'>{r['service']:g}</td></tr>")
    table = "".join(tr(r, i) for i, r in enumerate(rows, 1))

    hrs_by_ev = {(a["name"], a["date"].isoformat()): a["hours"] for a in meta["acts"]}
    hrs_of = lambda e, d: hrs_by_ev.get((e, d), 0)
    details = []
    for r in lead_rows[:15]:
        items = "".join(f"<li><span class='muted'>{d}</span> {html.escape(t)} · {html.escape(e)}{' <em>(only ' + U + ')</em>' if n == 1 else ''} <span class='muted'>{hrs_of(e, d):g} h</span></li>"
                        for d, t, e, n in r["events"])
        members = ""
        if fam and len(r["member_rows"]) > 1:
            members = "<p class='small'>" + " · ".join(f"<b>{html.escape(m['name'])}</b>: led {m['led']}, attended {m['att']}"
                                                       + f", {m['hours']:,.0f} h" for m in r["member_rows"]) + "</p>"
        details.append(f"<details><summary><b>{html.escape(r['name'])}</b> led {r['led']} activities, {r['lead_hours']:,.0f} hours ({r['solo']} as the only {U})</summary>{members}<ul>{items}</ul></details>")

    sankey_html = ""
    if fam:
        sankey_html = f"""<h2 id="sankey">Who leads what: activities → families</h2>
<p class="muted">Each band is the hours of {meta['year']} activities of one kind flowing to the family that led them (event length, from the calendar).
An activity co-led by two families sends half its hours to each, so the left side adds up to the real hours of led activities. Hover a band for its value.</p>
<div class="seg"><input type="radio" name="sk" id="sk-led" checked><label for="sk-led">Led activities</label>
<input type="radio" name="sk" id="sk-all"><label for="sk-all">Include activities with no adult leader</label>
<div class="sk sk-led">{sankey(meta['acts'])}</div><div class="sk sk-all">{sankey(meta['acts'], include_unled=True)}</div></div>
<h2 id="sankey-part">Who shows up: adult participation hours → families</h2>
<p class="muted">Every adult hour at {meta['year']} activities, leading or attending, flowing from the kind of activity to the family the adults belong to.
Two parents at a campout both count (adult-hours), so this side totals {meta['hours_total']:,.0f} h. Hover a band for its value.</p>
{draw_sankey(participation_flows(rows), label="Adult participation hours → families")}"""

    group_line = ", ".join(f"{g} {v}" for g, v in meta["acts_by_group"].items() if v)
    sections = [("summary", "At a glance")] + ([("sankey", "Activities led to families"), ("sankey-part", "Participation hours to families")] if fam else []) + [
        ("leads", "Activities led"), ("hours", "Volunteer hours"), ("months", "Through the year"), ("profile", "Leadership profile"),
        ("table", f"Every {U}"), ("detail", "What each top lead ran")]
    metadata = {"generated": dt.date.today().isoformat(), "intent": f"Troop 420 volunteer load by {U} for {meta['year']}",
                "dataSources": [
                    {"type": "file", "name": "TroopWebHost 53104 Export Events To Excel", "fields": ["Type", "Event", "Start", "Leaders"]},
                    {"type": "file", "name": "TroopWebHost 45935 Export Event Participation To Excel", "fields": ["Event", "Event Type", "Date", "Participant", "Adult?", "Camping Nights", "Service Hours"]},
                    {"type": "api", "name": "troop420-volunteer-points adults, families (household grouping only)", "filter": f"year={meta['year']}"}],
                "sections": [{"id": s_, "title": t} for s_, t in sections],
                "producerNotes": f"Regenerate with: python3 tools/adult_load_report.py --year {meta['year']} --by {unit}. "
                                 "Hours = calendar event length (12 h/day multi-day), recorded service hours where present."}
    unmapped = meta.get("unmapped") or []
    doc = f"""<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="snowflake-source" content="cortex-agent-authored"><title>Troop 420 · Who carried the load in {meta['year']}</title>
<script type="application/json" id="snowflake-report-metadata">{json.dumps(metadata)}</script>
<style>
:root {{ color-scheme: light dark; }}
body {{ font-family: -apple-system, system-ui, Arial, sans-serif; max-width: 1000px; width: 100%; box-sizing: border-box; margin: 0 auto;
  padding: clamp(16px,4vw,28px); color: light-dark(#1f2937,#e5e7eb); background: light-dark(#fff,#111); }}
h1 {{ color: light-dark(#BB0000,#ff6b6b); margin-bottom: 4px }} h2 {{ color: light-dark(#2D3D3C,#cfe3dd); border-bottom: 3px solid #F4C72B; padding-bottom: 4px; margin-top: 34px }}
.muted {{ color: light-dark(#6b7280,#9ca3af) }} .small {{ font-size: 12px }}
.tiles {{ display: grid; grid-template-columns: repeat(auto-fit,minmax(150px,1fr)); gap: 10px }}
.tile {{ background: light-dark(#FFF8DC,#2a2617); border-left: 5px solid #BB0000; padding: 10px 12px; border-radius: 6px }}
.tile b {{ display: block; font-size: 26px; color: light-dark(#BB0000,#ff8a8a) }} .tile span {{ font-size: 13px }}
svg {{ width: 100%; height: auto; }} .lbl {{ font-size: 12px; fill: currentColor }} .val {{ font-size: 11px; fill: currentColor; opacity: .7 }}
.flow:hover {{ fill-opacity: .8 }}
.legend {{ display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: 12px; margin: 6px 0 10px }} .legend i {{ display: inline-block; width: 11px; height: 11px; border-radius: 2px; margin-right: 5px; vertical-align: -1px }}
.table-wrap {{ overflow-x: auto; margin: 10px 0 }} table {{ border-collapse: collapse; width: 100%; font-size: 13px }}
th, td {{ border-bottom: 1px solid light-dark(#e5e7eb,#333); padding: 5px 7px; text-align: left; vertical-align: top }}
thead th {{ background: light-dark(#2D3D3C,#22302e); color: #fff; position: sticky; top: 0 }} td.n {{ text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap }}
table.heat td {{ text-align: center; min-width: 26px; font-size: 12px }} th.nm {{ white-space: nowrap; font-weight: 500; background: none; color: inherit; position: static }}
th.rot {{ height: 120px; vertical-align: bottom; padding: 4px }} th.rot div {{ writing-mode: vertical-rl; transform: rotate(180deg); white-space: nowrap; font-weight: 500 }}
details {{ margin: 6px 0; padding: 6px 10px; background: light-dark(#f6f7f7,#1b1b1b); border-radius: 6px }} details ul {{ margin: 6px 0; padding-left: 18px; font-size: 13px }}
.note {{ font-size: 12.5px; background: light-dark(#f3f4f6,#1f2937); padding: 8px 12px; border-radius: 6px }}
.pill {{ font-size: 11px; padding: 2px 7px; border-radius: 10px; background: light-dark(#eef2f1,#2a3331); white-space: nowrap }} .pill.ok {{ background: #2D6A4F; color: #fff }}
.seg > input {{ position: absolute; opacity: 0 }} .seg > label {{ display: inline-block; padding: 5px 12px; margin: 0 4px 8px 0; border: 1px solid #2D3D3C; border-radius: 16px; font-size: 13px; cursor: pointer }}
.seg > input:checked + label {{ background: #2D3D3C; color: #fff }} .seg .sk {{ display: none }}
#sk-led:checked ~ .sk-led, #sk-all:checked ~ .sk-all {{ display: block }}
</style></head><body>
<h1>Who carried the load in {meta['year']}{' · by family' if fam else ''}</h1>
<p class="muted">Troop 420 Bothell · activities from {meta['year']}-01-01 through {html.escape(meta['through'])} (the date of the TroopWebHost export) · built {dt.date.today():%b %d, %Y} from TroopWebHost exports{'; families as grouped in the points app' if fam else ''}</p>

<h2 id="summary">At a glance</h2><div class="tiles">{tiles_html}</div>
<p class="note"><b>Hours</b> = for each activity an adult led or attended, the event's length from the TroopWebHost calendar (multi-day events count 12 hours per day, so sleep isn't counted). Where TroopWebHost recorded service or conservation hours for that adult at that event, the recorded figure is used instead. Each adult counts an event once.{' A family’s hours are the sum of its adults’ hours.' if fam else ''} Rankings are by hours. Activities on the calendar by type: {html.escape(group_line)}.</p>
{sankey_html}

<h2 id="leads">Activities led, by {U}</h2>
<p class="muted">Each bar is the number of {meta['year']} activities where {'an adult in the family' if fam else 'the adult'} is named in TroopWebHost's <i>Leaders</i> field, coloured by kind of activity.</p>
{legend()}{svg_stacked_bars(rows, "led_by", f"Activities led by {U}")}

<h2 id="hours">Volunteer hours, by {U}</h2>
<p class="muted">Hours at every activity {'the family’s adults' if fam else 'the adult'} led or attended, coloured by kind of activity{'; each adult’s hours add to the family (adult-hours)' if fam else ''}.</p>
{legend()}{svg_stacked_bars(sorted(rows, key=lambda r: -r['hours']), "h_by", f"Volunteer hours by {U}")}

<h2 id="months">Through the year</h2>
<p class="muted">Top 25 by hours. Shade = 3 × led + attended that month; the number is activities led.</p>
{heatmap(rows)}

<h2 id="profile">Leadership profile</h2>
<p class="muted">What kinds of activity each {U} led. Shows who the troop leans on for campouts, service, fundraising and so on.</p>
{matrix(sorted(rows, key=lambda r: -r['led']))}

<h2 id="table">Every {U}</h2>
<div class="table-wrap"><table><thead><tr><th>#</th><th>{U.title()}</th><th>Hours</th><th>Hours leading</th><th>Led</th><th>Only {U} leading</th><th>Attended</th><th>Adult camp nights</th><th>Recorded service hrs</th></tr></thead>
<tbody>{table}</tbody></table></div>

<h2 id="detail">What each top lead ran</h2>{''.join(details)}

<h2>About the data</h2>
<ul class="small">
<li><b>Leads</b> come from the <i>Leaders</i> field on each calendar event. Leaders who aren't known adults are treated as Scouts, counted but never named ({meta['scout_lead_slots']} Scout lead slots in {meta['year']}). An adult who ran an event but wasn't entered as a leader won't show as leading it.</li>
<li><b>Attendance</b> only counts events where attendance was taken. Holidays, deadlines and cancelled entries are left out.</li>
<li><b>Hours are estimates.</b> They cover only activities on the TroopWebHost calendar ({meta['no_time']} had no usable start/end time and count 0 h). Planning, driving, committee work and anything off the calendar isn't included. Leading an event is counted as the event's length, not prep time. Volunteer points aren't used.</li>
{f"<li><b>Households</b> are the families in the points app, including merged households. {len(unmapped)} adult(s) aren't in the app yet and are grouped by surname: " + html.escape(', '.join(unmapped)) + ".</li>" if fam and unmapped else ('<li><b>Households</b> are the families in the points app, including merged households.</li>' if fam else '<li>Names are matched on first and last name, with common nicknames (e.g. Rob/Robert).</li>')}
<li>This report names adults and families and is for the committee. It doesn't contain any Scout's name.</li>
</ul>
</body></html>"""
    out.write_text(doc, encoding="utf-8")


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--year", type=int, default=dt.date.today().year)
    ap.add_argument("--exports", default="~/Documents/Troop420/exports")
    ap.add_argument("--out", default="~/Documents/Troop420/reports")
    ap.add_argument("--by", choices=["family", "adult"], default="family", help="group by family (default, like the points app) or adult")
    ap.add_argument("--through", help="last date to count, YYYY-MM-DD (default: date of the newest events export)")
    a = ap.parse_args()
    exports, outdir = str(Path(a.exports).expanduser()), Path(a.out).expanduser()
    if a.through:
        through = dt.date.fromisoformat(a.through)
    else:   # default to when the export was pulled: events after it have no attendance yet
        import glob, os
        newest = sorted(glob.glob(os.path.join(exports, "report_53104_*.csv")))
        m = re.search(r"_(\d{8})_", newest[-1]) if newest else None
        through = dt.datetime.strptime(m.group(1), "%Y%m%d").date() if m else dt.date.today()
    rows, meta = build(a.year, exports, False, through)   # hours report: points not loaded
    outdir.mkdir(parents=True, exist_ok=True)
    if a.by == "family":
        units, meta = build_families(rows, meta, a.year)
        out = outdir / f"Troop420_Family_Load_{a.year}_{dt.date.today():%Y%m%d}.html"
        render(units, meta, out, "family")
        print(f"Saved {out}")
        print(f"{meta['activities']} activities, {meta['unled']} with no adult lead; "
              f"{meta['families_leading']} of {meta['families']} families led at least one; {meta['hours_total']:,.0f} adult hours.")
    else:
        out = outdir / f"Troop420_Adult_Load_{a.year}_{dt.date.today():%Y%m%d}.html"
        render(rows, meta, out, "adult")
        print(f"Saved {out}")
        print(f"{meta['activities']} activities, {meta['unled']} with no adult lead; {meta['adults_leading']} of {meta['adults']} adults led at least one.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
