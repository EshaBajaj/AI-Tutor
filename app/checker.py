"""Deterministic trace checker. It must agree before a run can end in SUMMARY."""
from __future__ import annotations

import re

from app.concept import ARRAY, FOUND_INDEX, HIGH_UPDATES, INSPECTIONS, LOW_UPDATES, TARGET, TRACE_MIDS

_WORDS = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9}
_NUM = r"(\d+|one|two|three|four|five|six|seven|eight|nine)"


def _n(tok: str) -> int:
    return _WORDS.get(tok.lower()) or int(tok)


# Spoken answers spell numbers out ("low is zero", "low becomes five"). Turn number words into digits
# first. "one" only after a boundary word or operator, so "one by one" and "each one" stay words.
_SPELLED = re.compile(r"\b(zero|two|three|four|five|six|seven|eight|nine|ten)\b", re.IGNORECASE)
_SPELLED_ONE = re.compile(r"\b(low|high|mid(?:dle)?|index|position|is|to|becomes)(\s+)one\b|(=\s*)one\b", re.IGNORECASE)
_DIGITS = {"zero": "0", "ten": "10", **{w: str(n) for w, n in _WORDS.items()}}


def digits(text: str) -> str:
    """'low is zero, mid is four' -> 'low is 0, mid is 4'."""
    t = _SPELLED.sub(lambda m: _DIGITS[m.group(1).lower()], text)
    return _SPELLED_ONE.sub(lambda m: f"{m.group(1)}{m.group(2)}1" if m.group(1) else f"{m.group(3)}1", t)


def _mids(text: str) -> list[int]:
    out = []
    for m in re.finditer(r"\bmid(?:dle)?(?:\s*(?:index|element|point))?\b", text, re.IGNORECASE):
        seg = re.split(r"[,;\n]|\.\s|\b(?:so|value|holds|has|which|contains|gives|and|then)\b", text[m.end():], maxsplit=1, flags=re.IGNORECASE)[0]
        if "=" in seg:
            seg = seg.rsplit("=", 1)[1]
        elif re.search(r"\bis\b", seg):
            seg = re.split(r"\bis\b", seg)[-1]
        nums = re.findall(r"\d+", seg)
        if not nums:
            continue
        v = int(nums[0])
        if v >= len(ARRAY) and v in ARRAY:  # a value was named instead of an index
            v = ARRAY.index(v)
        out.append(v)
    if out:
        return out
    # No "mid" words: infer from array values named in order (ignore "target 31").
    scrubbed = re.sub(r"target\s*(?:is|=|:|of)?\s*\d+", " ", text, flags=re.IGNORECASE)
    scrubbed = re.sub(r"\b(?:index|position|indices)\s*(?:is|=|:|of)?\s*\d+", " ", scrubbed, flags=re.IGNORECASE)
    scrubbed = re.sub(_NUM + r"\s+(?:checks?|comparisons?|inspections?|steps?|iterations?|times|tries)", " ", scrubbed, flags=re.IGNORECASE)
    vals = [int(x) for x in re.findall(r"\b\d+\b", scrubbed) if int(x) in ARRAY and int(x) >= len(ARRAY)]
    return [ARRAY.index(v) for v in vals]


def _last_int(pattern: str, text: str) -> int | None:
    found = re.findall(pattern, text, re.IGNORECASE)
    return _n(found[-1]) if found else None


def check(text: str) -> dict:
    t = digits(text or "")
    mids = _mids(t)
    final_index = _last_int(r"\b(?:index|position)\s*(?:is|=|:|of|at)?\s*" + _NUM + r"\b", t)
    count = _last_int(_NUM + r"\s+(?:checks?|comparisons?|inspections?|steps?|iterations?|mids?|middles?|tries|probes?|looks?|guesses|times)\b", t)
    lows = [int(x) for x in re.findall(r"\blow\s*(?:=|becomes|to|is|->|→|:)?\s*(?:mid\s*\+\s*1\s*=?\s*)?(\d+)", t, re.IGNORECASE)]
    highs = [int(x) for x in re.findall(r"\bhigh\s*(?:=|becomes|to|is|->|→|:)?\s*(?:mid\s*-\s*1\s*=?\s*)?(\d+)", t, re.IGNORECASE)]
    directions = bool(re.search(r"\b(right|upper|bigger)\b.*\b(left|lower|smaller)\b", t, re.IGNORECASE | re.DOTALL))
    linear = bool(re.search(r"\b(one by one|each (?:number|element|item|value)|linear(?:ly)?|from the (?:start|beginning|front)|left to right|every (?:element|number))\b", t, re.IGNORECASE))

    issues: list[str] = []
    mids_ok = mids == TRACE_MIDS
    if linear or (len(mids) > INSPECTIONS and mids == list(range(len(mids)))):
        issues.append("linear_scan")
    elif mids and not mids_ok:
        if mids == [m + 1 for m in TRACE_MIDS]:
            issues.append("one_based_index")
        elif 7 in mids:
            issues.append("mid_formula")
        elif TRACE_MIDS[: len(mids)] != mids:
            issues.append("other")

    bad_low = [v for v in lows if v not in (0, *LOW_UPDATES)]
    bad_high = [v for v in highs if v not in (len(ARRAY) - 1, *HIGH_UPDATES)]
    if 4 in bad_low or 6 in bad_high:
        issues.append("boundary_update")
    elif 3 in bad_high:
        issues.append("wrong_direction")
    elif bad_low or bad_high:
        issues.append("other")

    index_ok = final_index == FOUND_INDEX
    if final_index is not None and not index_ok:
        issues.append("one_based_index" if final_index == FOUND_INDEX + 1 else "other")
    count_ok = count == INSPECTIONS
    if count is not None and not count_ok and "linear_scan" not in issues:
        issues.append("wrong_count")

    explicit_ok = set(LOW_UPDATES) <= set(lows) and set(HIGH_UPDATES) <= set(highs)
    updates_ok = explicit_ok or (directions and mids_ok)

    issues = list(dict.fromkeys(issues))
    has_content = bool(mids or final_index is not None or count is not None or lows or highs)
    if issues:
        verdict = "incorrect"
    elif mids_ok and index_ok and updates_ok and (count is None or count_ok):
        verdict = "correct"
    elif not has_content:
        verdict = "unclear"
    else:
        verdict = "partial"
        if not updates_ok:
            issues.append("missing_updates")
        elif final_index is None:
            issues.append("stopped_early")

    checkpoints = [n for n, ok in (
        (1, 0 in lows and (len(ARRAY) - 1) in highs),
        (2, mids_ok),
        (3, updates_ok),
        (4, index_ok),
        (5, count_ok or (count is None and mids_ok)),
    ) if ok]
    return {
        "mids": mids, "final_index": final_index, "count": count, "lows": lows, "highs": highs,
        "mids_ok": mids_ok, "index_ok": index_ok, "count_ok": count_ok, "updates_ok": updates_ok,
        "checkpoints": checkpoints, "issues": issues, "verdict": verdict, "target": TARGET,
    }
