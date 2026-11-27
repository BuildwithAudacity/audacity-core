#!/usr/bin/env python3
"""Independent arithmetic reconciliation for the recorded testnet dry run.

Reads raw pool components from demo/scenarios/reconciliation-inputs.json, applies
the PRD formulas in Python (separate from the TS model and Rust contracts), and
compares the resulting tranche values and share prices with indexed epoch rows.
Writes demo/acceptance-sheet.csv.
"""

import csv
import json
import os
import sys
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INPUTS = os.path.join(ROOT, "demo/scenarios/reconciliation-inputs.json")
OUTPUT = os.path.join(ROOT, "demo/acceptance-sheet.csv")
API = os.environ.get("API_URL", "http://localhost:3001")
POOL = os.environ.get("POOL_1_ADDRESS", "")


def fetch_indexed():
    url = f"{API}/epochs?pool={POOL}" if POOL else f"{API}/epochs"
    with urllib.request.urlopen(url, timeout=10) as response:
        return json.load(response)


def main():
    with open(INPUTS, encoding="utf-8") as handle:
        spec = json.load(handle)
    scale = int(spec["scale"])
    indexed = fetch_indexed()
    by_epoch = {int(row["epoch"]): row for row in indexed}

    rows = []
    failures = 0
    for item in spec["epochs"]:
        epoch = int(item["epoch"])
        cash = int(item["cash"])
        advances = int(item["advances"])
        income = int(item["income"])
        senior = int(item["seniorValue"])
        senior_supply = int(item["seniorSupply"])
        junior_supply = int(item["juniorSupply"])

        pool_value = cash + advances + income
        junior = pool_value - senior
        senior_price = (senior * scale) // senior_supply
        junior_price = (junior * scale) // junior_supply

        actual = by_epoch.get(epoch)
        if actual is None:
            print(f"epoch {epoch}: no indexed row", file=sys.stderr)
            failures += 1
            continue

        comparisons = {
            "pool_value": (pool_value, actual["pool_value"]),
            "senior_price": (senior_price, actual["senior_price"]),
            "junior_price": (junior_price, actual["junior_price"]),
        }
        for name, (expected, indexed_value) in comparisons.items():
            if int(indexed_value) != expected:
                print(
                    f"epoch {epoch} {name}: expected {expected}, indexed {indexed_value}",
                    file=sys.stderr,
                )
                failures += 1

        rows.append({
            "epoch": epoch,
            "label": item["label"],
            "cash": cash,
            "advances": advances,
            "income": income,
            "pool_value_formula": "B+C+D",
            "pool_value": pool_value,
            "senior_value": senior,
            "junior_value_formula": "F-G",
            "junior_value": junior,
            "senior_supply": senior_supply,
            "junior_supply": junior_supply,
            "senior_price_formula": "F*scale/I",
            "senior_price": senior_price,
            "junior_price_formula": "H*scale/J",
            "junior_price": junior_price,
            "indexed_pool_value": actual["pool_value"],
            "indexed_senior_price": actual["senior_price"],
            "indexed_junior_price": actual["junior_price"],
        })

    fields = list(rows[0].keys()) if rows else []
    with open(OUTPUT, "w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)

    if failures:
        print(f"RECONCILIATION FAILED: {failures} mismatch(es)", file=sys.stderr)
        sys.exit(1)
    print(f"Reconciliation passed: {len(rows)} epochs -> {OUTPUT}")


if __name__ == "__main__":
    main()
