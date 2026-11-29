"""Checks that the packaged solver made a valid schedule.

Used by the "Build installers" workflow after each installer is built.

The solver can return a different schedule each run when several schedules are
equally good, so this doesn't compare against solver.py's exact output. It checks
the same rules as src/test/solver.test.js instead:
  - the solver found a schedule (OPTIMAL or FEASIBLE)
  - every server is listed, and every show and server in the output is real
  - each show is inside the server's shift window
  - a server's shows are far enough apart
  - no show has too many servers, and every show has enough
  - every server gets their minimum number of shows
  - a fully staffed day gives no warnings

Usage: python check_solver_output.py <input.json> <packaged-output.json>
"""

import json
import sys


def to_minutes(hhmm):
    hours, minutes = hhmm.split(":")
    return int(hours) * 60 + int(minutes)


def find_problems(data, schedule):
    rules, servers, shows = data["rules"], data["servers"], data["shows"]
    servers_by_id = {s["id"]: s for s in servers}
    shows_by_id = {m["id"]: m for m in shows}
    servers_per_show = {m["id"]: 0 for m in shows}
    problems = []

    if schedule.get("status") not in ("OPTIMAL", "FEASIBLE"):
        return [f"solver status is {schedule.get('status')}, not OPTIMAL or FEASIBLE"]

    assignments = schedule.get("assignments") or []
    if len(assignments) != len(servers):
        problems.append(f"{len(assignments)} servers in the output, expected {len(servers)}")

    for a in assignments:
        server = servers_by_id.get(a["server_id"])
        if server is None:
            problems.append(f"unknown server in output: {a['server_id']}")
            continue
        earliest = to_minutes(server["shift_start"]) + rules["first_show_after_shift_start"]
        latest = to_minutes(server["shift_end"]) - rules["no_show_before_shift_end"]
        starts = []
        for s in a["shows"]:
            show = shows_by_id.get(s["show_id"])
            if show is None:
                problems.append(f"unknown show in output: {s['show_id']}")
                continue
            start = to_minutes(show["start"])
            if start < earliest or start > latest:
                problems.append(f"{server['name']} has {show['start']}, outside their shift window")
            servers_per_show[show["id"]] += 1
            starts.append((start, show["start"]))

        starts.sort()
        for (prev, prev_label), (cur, cur_label) in zip(starts, starts[1:]):
            if cur - prev < rules["min_minutes_between_show_starts"]:
                problems.append(f"{server['name']} has {prev_label} and {cur_label}, too close together")

        if len(a["shows"]) < rules["min_shows_per_server"]:
            problems.append(f"{server['name']} has {len(a['shows'])} shows, minimum is {rules['min_shows_per_server']}")

    for show_id, count in servers_per_show.items():
        if count > rules["max_servers_per_show"]:
            problems.append(f"show {show_id} has {count} servers, max is {rules['max_servers_per_show']}")
        if count < rules["min_servers_per_show"]:
            problems.append(f"show {show_id} has {count} servers, minimum is {rules['min_servers_per_show']}")

    if schedule.get("warnings"):
        problems.append(f"a fully staffed day should have no warnings, got: {schedule['warnings']}")

    return problems


def main():
    input_path, output_path = sys.argv[1], sys.argv[2]
    with open(input_path, encoding="utf-8") as f:
        data = json.load(f)
    with open(output_path, encoding="utf-8") as f:
        schedule = json.load(f)

    print("Packaged solver status:", schedule.get("status"),
          "| servers scheduled:", len(schedule.get("assignments") or []))
    problems = find_problems(data, schedule)
    if problems:
        print("FAIL: the packaged solver's schedule breaks the rules:")
        for p in problems:
            print("  -", p)
        sys.exit(1)
    print("PASS: the packaged solver made a valid schedule")


if __name__ == "__main__":
    main()
