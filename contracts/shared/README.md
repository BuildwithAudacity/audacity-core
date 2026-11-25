# shared

Contract-side types, i128 arithmetic, rounding rules and error codes shared by all four contracts. Planned in P1.1.

Invariants live here so tests can exercise them independently of any contract:

- tranche values sum to pool value
- pool value equals cash + outstanding advances + accrued income - write-downs
- share prices never go negative
- no funding below the minimum junior ratio
- concentration caps checked against outstanding advances
