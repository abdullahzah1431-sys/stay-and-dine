"""Find stay dates and guest counts in a chat message (used by the offline engine and for conversation memory)."""
import re
from datetime import date, timedelta

MONTHS = {m: i + 1 for i, m in enumerate(["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"])}
DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
WORDNUM = {"one": 1, "a": 1, "an": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10, "a couple of": 2, "couple of": 2}
_MON = r"(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)"
_NUM = r"(\d+|one|two|three|four|five|six|seven|eight|nine|ten|an?|(?:a )?couple of)"


def _num(s):
    s = s.strip().lower()
    return int(s) if s.isdigit() else WORDNUM.get(s)


def _roll(y, m, d, today, explicit_year):
    try: x = date(y, m, d)
    except ValueError: return None
    if not explicit_year and x < today:
        try: x = date(y + 1, m, d)
        except ValueError: return None
    return x


def find_dates(text, today=None):
    """All dates mentioned, in the order they appear: [(position, date)]."""
    today = today or date.today(); t = text.lower(); found = []
    for m in re.finditer(r"\b(20\d\d)-(\d{1,2})-(\d{1,2})\b", t):
        x = _roll(int(m[1]), int(m[2]), int(m[3]), today, True)
        if x: found.append((m.start(), x))
    for m in re.finditer(r"\b(\d{1,2})(?:st|nd|rd|th)?(?:\s+of)?\s+" + _MON + r"\b(?:,?\s+(20\d\d))?", t):
        x = _roll(int(m[3]) if m[3] else today.year, MONTHS[m[2][:3]], int(m[1]), today, bool(m[3]))
        if x: found.append((m.start(), x))
    for m in re.finditer(r"\b" + _MON + r"\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b(?:,?\s+(20\d\d))?", t):
        x = _roll(int(m[3]) if m[3] else today.year, MONTHS[m[1][:3]], int(m[2]), today, bool(m[3]))
        if x: found.append((m.start(), x))
    for m in re.finditer(r"\b(\d{1,2})/(\d{1,2})(?:/(20\d\d))?\b", t):          # US style m/d
        x = _roll(int(m[3]) if m[3] else today.year, int(m[1]), int(m[2]), today, bool(m[3]))
        if x: found.append((m.start(), x))
    for m in re.finditer(r"\b(today|tonight|tomorrow|day after tomorrow)\b", t):
        found.append((m.start(), today + timedelta(days={"today": 0, "tonight": 0, "tomorrow": 1, "day after tomorrow": 2}[m[1]])))
    for m in re.finditer(r"\b(this|next)?\s*(weekend)\b", t):
        fri = today + timedelta(days=(4 - today.weekday()) % 7)
        if m[1] == "next": fri += timedelta(days=7)
        found.append((m.start(), fri))
    for m in re.finditer(r"\b(?:(this|next|on)\s+)?(" + "|".join(DAYS) + r")\b", t):
        d = (DAYS.index(m[2]) - today.weekday()) % 7 or 7
        if m[1] == "next" and d < 7: d += 7                # "next Friday" = Friday of next week; "Friday"/"this Friday" = the coming one
        found.append((m.start(), today + timedelta(days=d)))
    found.sort(key=lambda p: p[0])
    out, seen = [], set()
    for pos, x in found:                                   # drop overlapping matches of the same text
        if any(abs(pos - p) < 3 for p in seen): continue
        seen.add(pos); out.append((pos, x))
    return out


def parse_stay(text, today=None):
    """{'check_in','check_out','nights','guests'} for whatever the message mentions (any key may be missing)."""
    today = today or date.today(); t = text.lower(); out = {}
    ds = [d for _, d in find_dates(t, today)]
    nm = re.search(_NUM + r"\s+nights?\b", t)
    nights = _num(nm[1]) if nm else None
    if "weekend" in t and not nights and len(ds) <= 1: nights = 2
    if ds:
        out["check_in"] = ds[0].isoformat()
        if len(ds) > 1 and ds[1] > ds[0]: out["check_out"] = ds[1].isoformat()
        elif nights: out["check_out"] = (ds[0] + timedelta(days=nights)).isoformat()
    if nights: out["nights"] = nights
    gm = re.search(_NUM + r"\s+(?:guests?|people|persons?|adults?|of us|pax)\b", t) or re.search(r"\bfor\s+(\d+)\b(?!\s*(?:nights?|am|pm|:))", t)
    if gm and _num(gm[1]): out["guests"] = _num(gm[1])
    elif re.search(r"\b(couple|my (?:wife|husband|partner)|two of us)\b", t): out["guests"] = 2
    elif re.search(r"\b(just me|solo|alone|by myself)\b", t): out["guests"] = 1
    return out


def merge_memory(memory, text, today=None):
    """Carry stay details across turns: a follow-up like 'what about 3 nights?' keeps the earlier check-in."""
    today = today or date.today(); mem = dict(memory or {}); new = parse_stay(text, today)
    if "check_in" in new:
        mem["check_in"] = new["check_in"]; mem.pop("check_out", None)
    if "check_out" in new: mem["check_out"] = new["check_out"]
    if "nights" in new:
        mem["nights"] = new["nights"]
        if mem.get("check_in") and "check_out" not in new:
            mem["check_out"] = (date.fromisoformat(mem["check_in"]) + timedelta(days=new["nights"])).isoformat()
    if "guests" in new: mem["guests"] = new["guests"]
    if mem.get("check_in") and date.fromisoformat(mem["check_in"]) < today:          # stale memory from an old chat
        for k in ("check_in", "check_out"): mem.pop(k, None)
    return mem
