import json
import sys
from datetime import datetime

from ortools.sat.python import cp_model


def to_minutes(hhmm):
    """'13:45' -> 825 (minutes since midnight)."""
    hours, minutes = hhmm.split(":")
    return int(hours) * 60 + int(minutes)


def is_on_shift(server, show):
    """Hard rule: a show can only go to a server who is at work when it starts."""
    return server["shift_start_min"] <= show["start_min"] <= server["shift_end_min"]


def window_problem(server, show, rules):
    """Soft rule: is this show in the first hour or the last 30 min of the shift?

    Returns a short reason, or None if the show is inside the preferred window.
    The solver avoids these, but will use them if it's the only way to cover a show.
    """
    if show["start_min"] < server["shift_start_min"] + rules["first_show_after_shift_start"]:
        return "in the first hour of their shift"
    if show["start_min"] > server["shift_end_min"] - rules["no_show_before_shift_end"]:
        return "near the end of their shift"
    return None


# ---- Input validation ----------------------------------------------------

REQUIRED_RULES = [
    "first_show_after_shift_start",
    "no_show_before_shift_end",
    "min_minutes_between_show_starts",
    "preferred_minutes_between_show_starts",
    "min_shows_per_server",
    "min_servers_per_show",
    "max_servers_per_show",
]


# Optional rule: gaps shorter than this are "rushed" and avoided much harder.
DEFAULT_SHORTEST_GAP = 20


def is_valid_time(value):
    """True for 'H:MM' or 'HH:MM' with hours 0-23 and minutes 0-59."""
    if not isinstance(value, str) or value.count(":") != 1:
        return False
    hours, minutes = value.split(":")
    if not (hours.isdigit() and minutes.isdigit() and len(minutes) == 2):
        return False
    return 0 <= int(hours) <= 23 and 0 <= int(minutes) <= 59


def is_whole_number(value):
    """True for 0, 1, 2, ... (bool counts as int in Python, so exclude it)."""
    return isinstance(value, int) and not isinstance(value, bool) and value >= 0


def validate_input(data):
    """Return a list of readable problems with the input. Empty list = OK to solve."""
    if not isinstance(data, dict):
        return ["Input must be a JSON object"]

    errors = []
    for key in ("date", "rules", "servers", "shows"):
        if key not in data:
            errors.append(f"Missing '{key}'")
    if errors:
        return errors

    # Date
    try:
        datetime.strptime(str(data["date"]), "%Y-%m-%d")
    except ValueError:
        errors.append(f"Date must be YYYY-MM-DD, got '{data['date']}'")

    # Rules
    rules = data["rules"]
    if not isinstance(rules, dict):
        errors.append("'rules' must be an object")
    else:
        for name in REQUIRED_RULES:
            if name not in rules:
                errors.append(f"Missing rule '{name}'")
            elif not is_whole_number(rules[name]):
                errors.append(f"Rule '{name}' must be a whole number 0 or more")
        if not errors:
            if rules["min_servers_per_show"] > rules["max_servers_per_show"]:
                errors.append("min_servers_per_show can't be more than max_servers_per_show")
            if rules["min_minutes_between_show_starts"] > rules["preferred_minutes_between_show_starts"]:
                errors.append("min_minutes_between_show_starts can't be more than preferred_minutes_between_show_starts")
            shortest = rules.get("shortest_minutes_between_show_starts", DEFAULT_SHORTEST_GAP)
            if not is_whole_number(shortest):
                errors.append("Rule 'shortest_minutes_between_show_starts' must be a whole number 0 or more")
            elif shortest > rules["min_minutes_between_show_starts"]:
                errors.append("shortest_minutes_between_show_starts can't be more than min_minutes_between_show_starts")

    # Servers
    servers = data["servers"]
    if not isinstance(servers, list) or len(servers) == 0:
        errors.append("No servers to schedule")
    else:
        seen = set()
        for i, s in enumerate(servers, start=1):
            if not isinstance(s, dict):
                errors.append(f"Server #{i} is not an object")
                continue
            label = s.get("name") or f"Server {s.get('id') or '#' + str(i)}"
            for field in ("id", "name", "shift_start", "shift_end"):
                if field not in s or s[field] in ("", None):
                    errors.append(f"{label} is missing '{field}'")
            if s.get("id") in seen:
                errors.append(f"Duplicate server id '{s['id']}'")
            seen.add(s.get("id"))
            start, end = s.get("shift_start"), s.get("shift_end")
            for field, value in (("shift_start", start), ("shift_end", end)):
                if value not in ("", None) and not is_valid_time(value):
                    errors.append(f"{label} has an invalid {field} '{value}' (use HH:MM, 24-hour)")
            if is_valid_time(start) and is_valid_time(end) and to_minutes(end) <= to_minutes(start):
                errors.append(f"{label}'s shift ends ({end}) before it starts ({start})")

    # Shows
    shows = data["shows"]
    if not isinstance(shows, list) or len(shows) == 0:
        errors.append("No shows to schedule")
    else:
        seen = set()
        for i, m in enumerate(shows, start=1):
            if not isinstance(m, dict):
                errors.append(f"Show #{i} is not an object")
                continue
            label = m.get("title") or m.get("id") or f"#{i}"
            if is_valid_time(m.get("start")):
                label += f" at {m['start']}"
            for field in ("id", "title", "start"):
                if field not in m or m[field] in ("", None):
                    errors.append(f"Show {label} is missing '{field}'")
            if m.get("id") in seen:
                errors.append(f"Duplicate show id '{m['id']}'")
            seen.add(m.get("id"))
            if m.get("start") not in ("", None) and not is_valid_time(m["start"]):
                errors.append(f"Show {label} has an invalid start '{m['start']}' (use HH:MM, 24-hour)")

    return errors


def solve(data):
    rules = data["rules"]
    servers = data["servers"]
    shows = data["shows"]

    # 1. Convert every time to minutes once, up front
    for s in servers:
        s["shift_start_min"] = to_minutes(s["shift_start"])
        s["shift_end_min"] = to_minutes(s["shift_end"])
    for m in shows:
        m["start_min"] = to_minutes(m["start"])

    model = cp_model.CpModel()

    # 2. Decision variables: x[(server_id, show_id)] is 1 if that server works that show
    x = {}
    for s in servers:
        for m in shows:
            x[(s["id"], m["id"])] = model.NewBoolVar(f"x_{s['id']}_{m['id']}")

    # 3. Rule (hard): a server can only work shows that start while they're on shift.
    #    The first-hour / last-30-min window is soft (see the objective).
    out_of_window = []   # (server, show, reason) pairs the solver can still use if it has to
    for s in servers:
        for m in shows:
            if not is_on_shift(s, m):
                model.Add(x[(s["id"], m["id"])] == 0)
            elif window_problem(s, m, rules):
                out_of_window.append((s, m))

    # 4. Rule: every show gets between min and max servers.
    #    Coverage is the top priority (see the objective); max is hard.
    shortfall = {}
    for m in shows:
        assigned = sum(x[(s["id"], m["id"])] for s in servers)
        short = model.NewIntVar(0, rules["min_servers_per_show"], f"short_{m['id']}")
        model.Add(assigned + short >= rules["min_servers_per_show"])
        model.Add(assigned <= rules["max_servers_per_show"])
        shortfall[m["id"]] = short

    # 5. Rule (soft): spacing between a server's shows. There's no hard minimum:
    #    one server may have to cover every show, so close shows are allowed
    #    but cost more the closer they are.
    #      under `shortest` (20)        -> rushed: avoided hardest
    #      `shortest` to `min_gap` (45) -> short:  used to fill gaps
    #      `min_gap` to `preferred` (60) -> tight: slightly penalized
    shortest = rules.get("shortest_minutes_between_show_starts", DEFAULT_SHORTEST_GAP)
    min_gap = rules["min_minutes_between_show_starts"]
    preferred_gap = rules["preferred_minutes_between_show_starts"]

    rushed, short_gaps, tight = [], [], []
    for i, a in enumerate(shows):
        for b in shows[i + 1:]:
            gap = abs(a["start_min"] - b["start_min"])
            if gap >= preferred_gap:
                continue
            bucket = rushed if gap < shortest else short_gaps if gap < min_gap else tight
            for s in servers:
                xa, xb = x[(s["id"], a["id"])], x[(s["id"], b["id"])]
                both = model.NewBoolVar(f"both_{s['id']}_{a['id']}_{b['id']}")
                model.Add(both >= xa + xb - 1)   # 1 when the server works both shows
                bucket.append(both)

    # 6. Rule (soft): every server works at least N shows
    missing = {}
    for s in servers:
        worked = sum(x[(s["id"], m["id"])] for m in shows)
        miss = model.NewIntVar(0, rules["min_shows_per_server"], f"missing_{s['id']}")
        model.Add(worked + miss >= rules["min_shows_per_server"])
        missing[s["id"]] = miss

    # ---- Objective: the score the solver tries to make as small as possible ----

    # Fairness: keep the busiest and least-busy server close together
    counts = []
    for s in servers:
        c = model.NewIntVar(0, len(shows), f"count_{s['id']}")
        model.Add(c == sum(x[(s["id"], m["id"])] for m in shows))
        counts.append(c)
    most = model.NewIntVar(0, len(shows), "most")
    least = model.NewIntVar(0, len(shows), "least")
    model.AddMaxEquality(most, counts)
    model.AddMinEquality(least, counts)
    imbalance = most - least

    # Don't add a second server to a show unless it helps
    extra_servers = (sum(x.values()) + sum(shortfall.values())
                     - len(shows) * rules["min_servers_per_show"])

    # Everything except coverage, by priority
    other_penalties = (
        400 * sum(rushed)                                              # shows under 20 min apart
        + 200 * sum(x[(s["id"], m["id"])] for s, m in out_of_window)   # first hour / last 30 min
        + 100 * sum(missing.values())                                  # below minimum shows
        + 40 * sum(short_gaps)                                         # 20-44 min apart
        + 10 * imbalance                                               # unfair workload
        + 3 * sum(tight)                                               # 45-59 min apart
        + 1 * extra_servers                                            # unneeded second servers
    )
    # Covering a show must beat every other rule combined, so its weight is
    # bigger than the largest total the other penalties could ever reach.
    max_other = (400 * len(rushed) + 200 * len(out_of_window)
                 + 100 * rules["min_shows_per_server"] * len(servers)
                 + 40 * len(short_gaps) + 10 * len(shows) + 3 * len(tight)
                 + len(servers) * len(shows))
    coverage_weight = max_other + 1

    model.Minimize(coverage_weight * sum(shortfall.values()) + other_penalties)

    # 7. Solve
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = 10
    status = solver.Solve(model)

    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return {
            "date": data["date"],
            "generated_at": datetime.now().isoformat(timespec="seconds"),
            "status": solver.StatusName(status),
            "assignments": [],
            "warnings": [],
        }

    # 8. Read the answer back out
    assignments = []
    for s in servers:
        worked = [m for m in shows if solver.Value(x[(s["id"], m["id"])]) == 1]
        assignments.append({
            "server_id": s["id"],
            "name": s["name"],
            "shows": [{"show_id": m["id"], "title": m["title"], "start": m["start"]} for m in worked],
        })

    # 9. Report anything the solver couldn't satisfy
    warnings = []
    for m in shows:
        if solver.Value(shortfall[m["id"]]) > 0:
            warnings.append({
                "type": "uncovered_show",
                "show_id": m["id"],
                "title": m["title"],
                "start": m["start"],
            })
    for s, m in out_of_window:
        if solver.Value(x[(s["id"], m["id"])]) == 1:
            warnings.append({
                "type": "outside_preferred_window",
                "server_id": s["id"],
                "name": s["name"],
                "show_id": m["id"],
                "start": m["start"],
                "reason": window_problem(s, m, rules),
            })
    for s in servers:
        worked = sorted((m for m in shows if solver.Value(x[(s["id"], m["id"])]) == 1),
                        key=lambda m: m["start_min"])
        for a, b in zip(worked, worked[1:]):
            gap = b["start_min"] - a["start_min"]
            if gap < min_gap:
                warnings.append({
                    "type": "short_gap",
                    "server_id": s["id"],
                    "name": s["name"],
                    "from": a["start"],
                    "to": b["start"],
                    "minutes": gap,
                })
    for s in servers:
        if solver.Value(missing[s["id"]]) > 0:
            warnings.append({
                "type": "below_min_shows",
                "server_id": s["id"],
                "name": s["name"],
                "missing": solver.Value(missing[s["id"]]),
            })

    return {
        "date": data["date"],
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        "status": solver.StatusName(status),
        "assignments": assignments,
        "warnings": warnings,
    }


def fail(message):
    """Report a problem the app can show to the user, then exit with an error code.

    Electron's runSolver treats a non-zero exit as a failure and uses stderr as the
    error message, so this message is what the manager sees. No traceback.
    """
    print(message, file=sys.stderr)
    sys.exit(1)


def main():
    try:
        data = json.load(sys.stdin)
    except json.JSONDecodeError:
        fail("The schedule data sent to the solver is not valid JSON")

    errors = validate_input(data)
    if errors:
        fail("Can't build the schedule:\n- " + "\n- ".join(errors))

    try:
        result = solve(data)
    except Exception as e:  # a bug, not bad input: keep the message short for the UI
        fail(f"The scheduler hit an unexpected error: {e}")

    json.dump(result, sys.stdout, indent=2)


if __name__ == "__main__":
    main()