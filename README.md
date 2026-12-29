# Self-healing recipe reader

Turns messy recipes into clean, checked data with no human in the loop. An LLM reads the recipe, plain code checks every value against the original text, and the model repairs its own mistakes from the exact errors. Every step is logged with its cost.

- **Hosted demo:** https://coguarecipeparse.netlify.app (needs the shared passcode, but no API key)
- **Sample output:** [docs/sample-run.txt](docs/sample-run.txt), a real, unedited run of all 3 recipes and all 5 faults

**Contents:** [Run it](#run-it) · [Cost per recipe](#cost-per-recipe) · [How a run works](#how-a-run-works) · [Fault recovery](#how-it-recovers-from-faults) · [Fault injector](#how-the-fault-injector-works) · [Test every requirement](#how-to-test-every-requirement) · [Known limits](#known-limits)

## Run it

### Command line

Needs Node 22+ and a [Claude API key](https://platform.claude.com). The database is in-memory, so there is nothing else to set up.

```sh
npm install
cp .env.example .env    # then set ANTHROPIC_API_KEY
npm run demo
```

`npm run demo` reads the 3 recipes, then reads the chili again with a fault injected so you can watch it repair itself.

| Option | Effect |
|---|---|
| `--model <id>` | `claude-opus-5-6` (default), `claude-sonnet-5-6` or `claude-haiku-5-5` (cheapest) |
| `--inject <fault>` | Which fault to show. Default `schema_drift`; see [the list](#how-the-fault-injector-works) |
| `--all-faults` | Show every fault, one run each |

Options go after `--`, for example `npm run demo -- --model claude-haiku-5-5 --all-faults`.

### Web app, locally

Also set `APP_PASSCODE` and `SESSION_SECRET` in `.env`, then use two terminals:

```sh
npm run db:dev    # local Postgres, applies the migrations
npm run dev       # http://localhost:3000
```

### Tests

```sh
npm test          # no API key needed: the model is faked
```

## Cost per recipe

Measured on 2026-12-29 with Claude Haiku 5.5, from the token counts the API reported:

| Run | Result | Tokens in / out | Cost |
|---|---|---|---|
| #1 Grandma's chili | Done | 1,839 / 1,150 | $0.000759 |
| #2 Pancakes | Needs a look | 1,805 / 408 | $0.000385 |
| #3 Lemon garlic pasta | Needs a look | 1,835 / 1,101 | $0.000734 |
| **All 3** | | | **$0.001878** |

The chili again, clean and with each fault:

| Chili run | Model answers | Cost |
|---|---|---|
| Clean | 1 | $0.000759 |
| `provider_error`, resent | 1 | $0.000416 |
| `bad_values`, repaired | 2 | $0.001220 |
| `schema_drift`, repaired | 2 | $0.001406 |
| `bad_json`, repaired | 2 | $0.001634 |
| `always_fail`, stopped | 3 | $0.001372 |

- A repair is a second model call, so a repaired run cost about 1.6 to 2.2 times the clean one.
- Output length varies between runs of the same recipe, which is why the resent run was cheaper than the clean one.
- **Other models are not measured here.** At the same token counts, list prices make Sonnet 5.6 20 times and Opus 5.6 (the default) 40 times the Haiku cost: roughly $0.04 and $0.08 for all 3 recipes. Real token counts will differ by model.

Cost is tokens × the prices in [`src/constants/models.ts`](src/constants/models.ts).

## How a run works

The website, the command line and the tests all call the same function, `runRecipe` in [`src/pipeline/run-recipe.ts`](src/pipeline/run-recipe.ts).

```mermaid
flowchart TD
    start(("Messy<br/>recipe")) --> extract(["1. Extract<br/>model reads the recipe"])
    extract --> answered{{"Did the provider<br/>answer?"}}

    answered -- "yes" --> check(["2. Check<br/>stop reason, JSON, shape, rules"])
    answered -- "temporary error" --> retryLeft{{"Resends and<br/>time left?"}}
    answered -- "permanent error" --> look

    retryLeft -- "yes: wait 1s, then 2s" --> retry(["Retry<br/>same request again"])
    retryLeft -- "no" --> look
    retry --> answered

    check -- "passed" --> audit(["4. Final audit<br/>is anything unclear in the recipe?"])
    check -- "failed" --> repairLeft{{"Repairs and<br/>time left?"}}

    repairLeft -- "yes, 2 at most" --> repair(["3. Repair<br/>model gets the exact errors"])
    repairLeft -- "no" --> look
    repair --> answered

    audit -- "nothing flagged" --> done(("Done"))
    audit -- "flagged" --> look(("Needs<br/>a look"))

    injector[/"Fault injector<br/>optional, breaks answers on purpose"/] -.-> answered

    classDef model fill:#dbeafe,stroke:#1d4ed8,color:#111827
    classDef code fill:#f3f4f6,stroke:#4b5563,color:#111827
    classDef good fill:#dcfce7,stroke:#15803d,color:#111827
    classDef warn fill:#fef3c7,stroke:#b45309,color:#111827
    classDef fault fill:#fee2e2,stroke:#b91c1c,color:#111827
    class extract,repair,retry model
    class start,check,audit,answered,retryLeft,repairLeft code
    class done good
    class look warn
    class injector fault
```

Blue bubbles call the model. Grey ones are plain code and cost nothing.

### The steps

Each step is saved to the database as it happens, and streamed to the page.

1. **Extract.** The model returns the title, servings, yield and each ingredient: name, amount, unit, any alternative, and the exact text it came from. It is told to copy the recipe's words and never guess.
2. **Check.** Code tests the answer in this order, stopping at the first layer that fails:
   1. The model finished its answer (not cut off or refused)
   2. It is valid JSON
   3. It has the right shape: amounts are numbers, units are on the known list
   4. It passes the rules in [`rules.ts`](src/pipeline/rules.ts). Quotes must be in the recipe. Names, amounts, units and notes must be in their quote. Items the recipe rules out, such as "NOT soda", are rejected
3. **Repair.** Only after a failed check. The model gets the recipe, its previous answer and the exact errors, and the new answer goes through every check again. Two repairs at most.
4. **Final audit.** Code only. Flags missing servings and any vague amount other than "to taste" or a pinch, such as "lots" of parmesan.

If the provider fails, the resent request is logged as its own **retry** step.

### Errors and flags

| | Error | Flag |
|---|---|---|
| **Meaning** | The model got something wrong | The recipe itself doesn't say |
| **Found by** | Check | Final audit |
| **What happens** | Repaired, up to twice | Never sent back, because asking again would invite a guess |
| **Clean recipe saved?** | Only if a repair passes | Yes, with its flags |

A run ends as **Done** or **Needs a look**, and the reasons are saved with it.

### What the log records

Step number, kind, attempt, result, errors, what was fixed, prompt, raw response, tokens, cost, time, and whether a fault was injected. The step costs add up to the run's total.

## How it recovers from faults

| What goes wrong | How it is noticed | What happens |
|---|---|---|
| Answer cut off or refused | Stop reason | Repair |
| Invalid JSON | JSON parse | Repair |
| Missing, renamed or wrongly typed field | Shape check | Repair |
| Invented or wrong value | Rules | Repair |
| Rate limit, server error, timeout, lost connection | Provider error | Resend after 1s, then after 2s |
| Bad request or bad API key | Provider error | Stop at once, since resending can't help |
| Two repairs fail | Attempt count | Stop: **Needs a look**, no recipe saved |
| Run nears its 50s limit | Deadline, checked before each request | Stop: **Needs a look** |

- **Resends and repairs are counted separately.** An overloaded provider doesn't use up a repair. Each extract or repair can be resent twice.
- **"Fixed" is proven, not claimed.** After a repair, an earlier error is logged as fixed only when a new check shows it is gone.
- **Failed answers are kept.** The raw response stays in the step log, but is never saved as a clean recipe.

## How the fault injector works

Models rarely fail on demand, so [`faults.ts`](src/pipeline/faults.ts) breaks things on purpose. It wraps the model client for a single run. The rest of the pipeline can't tell, so it recovers exactly as it would from a real failure.

1. The real request goes to the model, and is billed.
2. The injector damages the answer before the pipeline sees it.
3. The check finds the damage.
4. The repair is a real model call, given the real error.

| Fault (`--inject`) | Name on the site | What it does | Expected result |
|---|---|---|---|
| `bad_json` | Cut-off JSON | Cuts the answer in half | Repaired, Done |
| `schema_drift` | Renamed field | Renames `ingredients` to `items` | Repaired, Done |
| `bad_values` | Wrong amount | Changes the first amount to 9999 | Repaired, Done |
| `provider_error` | Provider overloaded | Returns a 529 error without calling the model | Resent, Done |
| `always_fail` | Wrong amount every time | Changes the first amount to 9999 in **every** answer | Stops after 2 repairs, Needs a look |

The expected results are for the chili, which passes when nothing is injected. The other two recipes recover too, but still end as **Needs a look** because of their own flags.

- All faults except `always_fail` happen once per run.
- The broken step and the run are both labelled `[injected]`.
- If an answer is already broken, the injector leaves it alone, so a real failure is never labelled as a fake one.
- An injected step can read `extract passed [injected]`. The request itself worked; the check on the next line catches the damage.

### Example: a run that breaks and fixes itself

```
Grandma's chili [injected] bad_values
  1. extract passed  4522ms  1839 in / 1121 out  $0.000744  [injected]
  2. check   failed  2ms
       - ingredients[0] "ground beef": recommended amount 9999 is not in the quote "2 lbs ground beef"
  3. repair  passed  1919ms  2451 in / 461 out  $0.000476
  4. check   passed  2ms
       + fixed: ingredients[0] "ground beef": recommended amount 9999 is not in the quote "2 lbs ground beef"
  5. audit   passed  0ms
  => DONE  $0.001220
```

## How to test every requirement

Open the [hosted demo](https://coguarecipeparse.netlify.app) and enter the passcode. Pick **Claude Haiku 5.5** to keep costs low. Without the site, `npm run demo -- --model claude-haiku-5-5 --all-faults` shows the same things in the terminal.

### 0. Runs on its own, end to end

- **Do:** leave **Break it on purpose** on **None** and press **Run all 3**. On the command line, `npm run demo`.
- **Expect:** all three finish with no further input:

| Recipe | Result | Why |
|---|---|---|
| Grandma's chili | Done | Everything is stated |
| Pancakes | Needs a look | No servings. "Makes about 12 pancakes" is a yield, not servings |
| Lemon garlic pasta | Needs a look | No servings, and "lots" of parmesan |

### 1. Read

- **Do:** select the chili run and look at **Clean recipe**.
- **Expect:** each row has a name, an amount with its unit, any alternative, and the quote it came from. Chili powder is 1 tbsp with an alternative of 2. In the pasta run, garlic is 3 cloves or 1.5 tsp.

### 2. Check

- **Do:** look at the **Clean recipe** for the pancakes and the pasta.
- **Expect:** no soda and no heavy cream, because the recipes rule them out.
- **Do:** run the chili with **Wrong amount**.
- **Expect:** a failed **Check** saying that 9999 is not in the quote.
- **Every rule on its own:** `npx vitest run src/pipeline/rules.test.ts`

### 3. Repair

- **Fixes itself:** run the chili with **Renamed field**. Expect a failed check, a **Repair**, then a passed check listing what was **Fixed**. Open **Prompt** on the repair step to see the exact error that was sent.
- **Gives up after 2 tries:** run the chili with **Wrong amount every time**. Expect exactly 2 repairs, then the run under **Needs a look** with the reason and no **Clean recipe**.

### 4. Final audit

- **Do:** open the pancakes run.
- **Expect:** the last step is **Final audit**, marked **Flagged**: "the recipe doesn't say how many it serves".
- **Do:** choose **Paste your own**, paste the pancakes text and add `Serves 4.` to the end.
- **Expect:** the flag is gone and the run is **Done**.

### 5. Log every step

- **Do:** open any repaired run and read the **Step log**.
- **Expect:** every step shows what it did, what failed and what it fixed. Model steps also show tokens, cost, prompt and raw response. The step costs add up to the **Cost** at the top.
- **Do:** refresh the page.
- **Expect:** the runs are still there, with their logs.

### 6. Prove it

- **Do:** run the chili with each option under **Break it on purpose**.
- **Expect:** the results in [the fault table](#how-the-fault-injector-works).
- **Without a key:** `npx vitest run src/pipeline/run-recipe.test.ts` covers every fault, the attempt limit, resends and the time limit.
- **Without running anything:** read [docs/sample-run.txt](docs/sample-run.txt).

## Known limits

- It can't tell if the model missed an ingredient completely. Everything it returns is checked, but nothing counts what was left out.
- Checks compare words and numbers with the recipe's text. They can't judge whether the recipe itself makes sense.
- Pasted recipes are limited to 5,000 characters.
