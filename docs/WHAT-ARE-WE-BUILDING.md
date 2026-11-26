# What are we building?

*A plain-language explainer for anyone on the team — no blockchain knowledge needed.*

## The 30-second version

> We're building a system where people can safely lend money to truckers' unpaid bills, with a public, tamper-proof record of every promise and every payment — and a safety cushion so the careful lenders get paid before the risk-takers lose anything.

## The story

A trucking company does a job today, but the customer says: **"I'll pay you in 30 days."** The trucker needs money **now** — for drivers, fuel and repairs.

So the trucker sells that unpaid bill to a group of people who give them cash today. Later, those people collect the full amount from the customer, and they share a little profit for waiting.

That is the whole idea. We are building the digital version of it, with very strict rules written into a shared notebook that nobody can erase.

## The shared pot

People put money into a big pot. The pot does three things:

1. **Buys unpaid bills** from truckers — gives them most of the money right away.
2. **Waits** for the customer to pay.
3. **Shares the profit** with the people who put money in.

## Two kinds of people in the pot

- **Careful investors** put in most of the money. They get a fixed, modest reward. They are paid first and protected.
- **The brave investor** is the trucking company itself, which puts in a smaller amount. If a customer doesn't pay, **this money is used first**.

So if something goes wrong, the brave person loses before the careful people do. That smaller slice is the cushion that makes the careful investors comfortable.

## The notebook rules

Everything is written down in a public notebook that nobody can secretly change:

- who put money in,
- which bill was bought,
- who got paid,
- what happened when someone was late,
- exactly how the money was split.

That notebook is the blockchain. The rules live in small computer programs that automatically follow the instructions. No human can move the money to a random account or quietly change the maths.

## What we actually built

Five pieces:

1. **The rulebooks** — the programs that run the pot and make sure the maths is always right.
2. **A copy machine** — it reads the public notebook and makes a fast, searchable list, so the apps don't have to read the whole notebook every time.
3. **A waiter** — it takes requests from the apps and prepares them for the notebook, but it never holds your money or your password.
4. **An alarm clock** — it wakes up and says "this bill is late", or "this one is really late — write it off and extend its memory."
5. **Four screens** — one for the public to look at the history, one for the team running the pot, one for the truckers, and one for the investors.

Nobody's password or secret key sits on our server. You approve everything from your own wallet, like signing a cheque yourself.

## Practice money vs real money

- **Testnet** is practice mode with fake money. We can try everything, make mistakes and start again — nothing real is at risk.
- **Mainnet** is real money. Before we go there, outside experts need to check our rules carefully, and we need real security keys stored safely.

## If someone asks a specific question

| Question | Short answer |
| --- | --- |
| Who owns the invoices? | A separate company set up for the purpose, so the trucker's other creditors can't touch them. |
| What if the customer pays late? | The alarm clock flags it, and new lending pauses until things are sorted. |
| What if they never pay? | The brave investor's cushion absorbs the loss first. Careful investors are protected. |
| Can we change the numbers behind everyone's back? | No. Every change is public and signed by the right people. |
| Where do the apps fit? | They are just windows into the notebook. The rules live on the blockchain, not in the apps. |
| Where can I see proof? | The public page shows the history; the audit package lists the rules and the tests that check them. |

## Related documents

- [Audit package](../audit/README.md) — what the contracts do and how we verified them
- [Acceptance status](./ACCEPTANCE.md) — what still has to happen before we call it done
- [Product requirements](./PRD.md) — the full specification
