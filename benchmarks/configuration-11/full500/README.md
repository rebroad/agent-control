# Run the 500-assignment benchmark

Run the same 500 coding assignments used on 29 December 2026 and compare your results with [the original scores](reference.csv), one assignment at a time. **Start with ten tasks, then resume the same run for all 500.** Local mode makes no Codex calls.

| Original run | First try | After local retries | Referred to Codex | Hybrid total |
| --- | ---: | ---: | ---: | ---: |
| Configuration 9 | 308 | 395 | 105 | 484 |
| Configuration 10 | 259 | 367 | 132 | 483 |
| Configuration 11 | 274 | **429** | 70 | **490** |
| Codex alone | **464** | — | — | — |

**Choose the right comparison.** For Configuration 11 on a local model, aim to beat **429/500**. For a run that also allows Codex fallback, compare with **490/500**. The standalone Codex run had one attempt per task. The hybrid workflow used more attempts and different prompts. A referral count measures requests, not spend.

## 1. Check the download

Use Node.js 22 or newer and Git. For the live grader use a disposable Linux x86-64 environment with Python 3.12+, Bash, curl, npm and Docker Engine running Linux containers. The pinned Blood SDK targets Linux x86-64. Native Apple Silicon and Windows execution are unverified.

```bash
git clone --depth 1 https://github.com/lozknowles/agent-control.git
cd agent-control/benchmarks/configuration-11/full500
node run.mjs --verify
node --test suite.test.mjs
```

These commands work offline after cloning. They check file hashes, task IDs, test counts, original totals and per-task outcomes. For an existing clone, update it first and enter the same directory. All commands below run from this directory.

## 2. Set up the six graders

```bash
bash setup.sh
```

This pulls pinned Python, Node and Rust images, downloads [Blood 0.0.25](https://github.com/anomalyco/blood/releases/tag/v0.0.25), checks its SHA-256, tests correct and deliberately incorrect answers and runs `npm ci --ignore-scripts` in the repository root. Use a clean clone since npm replaces its dependencies. The smoke test prints **pass** followed by **tests** for each language. The second result is the expected rejection. A locally downloaded tarball can be supplied with `BLOOD_ARCHIVE=/absolute/path/to/release.tar.gz bash setup.sh`.

Generated code runs as an unprivileged user in network-disabled, resource-limited Docker containers with a temporary working directory. Blood also mounts its SDK read-only. Use a dedicated test machine or VM without sensitive data. These are functional tests, not hardened protection against adversarial submissions. Docker needs at least two CPUs and enough memory for a 2 GiB container. Do not run with Python optimisations that disable assertions.

## 3. Run locally

Start a trusted local OpenAI-compatible chat-completions server that accepts a JSON schema request. Use the model identifier it actually serves and the loopback URL of its API. The runner does not install model weights, change your server or stop other workloads.

```bash
export LOCAL_URL=http://127.0.0.1:8080/v1
export LOCAL_MODEL='replace-with-your-model-id'
node --import tsx run.mjs --run my-local --limit 10
node --import tsx run.mjs --run my-local
```

The second command continues from the first ten. Repeat it after a restart with the same settings. Use one process per run name. Each answer is saved before grading. A failed provider request or infrastructure error stops the run for investigation. An interrupted in-flight request can be repeated. Use a new name when changing the model, weights, server settings or runner. Settings checks cannot detect a model change behind the same identifier.

For a single language or a different configuration, for example

```bash
node --import tsx run.mjs --run rust-only --language Rust
node --import tsx run.mjs --run config9 --config 9
node --import tsx run.mjs --run config10 --config 10
```

The suite contains Blood (100), Rust (100), Python (100), JavaScript (50), TypeScript (50) and Mixed (100, SQLite plus Python). Use these case-sensitive names. A limit selects the first N matching IDs. The report covers all completed IDs in that run.

## 4. Optional Codex comparison

Only run these if you want to send public benchmark prompts to Codex and accept possible usage charges. Install and authenticate the Codex CLI first. Choose a model available to your account. Hybrid mode also needs the local server from step 3.

```bash
export CODEX_MODEL='replace-with-your-codex-model-id'
node --import tsx run.mjs --run my-hybrid --mode hybrid --allow-cloud --limit 10
node --import tsx run.mjs --run my-hybrid --mode hybrid --allow-cloud
```

For the standalone one-attempt comparison, use a different name. This can make 500 Codex requests.

```bash
node --import tsx run.mjs --run my-codex --mode codex --allow-cloud
```

Hybrid makes at most one referral per task, so budget for up to 500 even though the original needed only 70. The cloud prompt contains the assignment, guidance, example and, on referral, the public error category. The CLI runs in an empty temporary directory using Agent Control's read-only structured adapter. The local answer and holdout cases are excluded.

## 5. Compare and share

```bash
node run.mjs --run my-local --report
```

The table compares **only the same completed IDs**. Gained means you passed an assignment the reference missed. Lost means the reverse. For example, 12 gains and 7 losses across the full Configuration 11 local set would give 434 passes, five more than the original.

Send the two files below if you want someone else to compare scores. Keep the other files in the ignored `.runs` folder private. Review the model name and endpoint before sharing.

- `.runs/my-local/comparison.csv` contains each ID, category, first and final pass flags, original pass flag, difference, cloud use, attempt count, final stage, outcome and provider milliseconds.
- `.runs/my-local/summary.json` contains settings, suite fingerprint and totals by language.

## How to interpret a run

[Tasks](tasks.json), [prompts](prompts.json.gz) and [cases](tests.json.gz) are byte-for-byte copies of the frozen inputs; the prompt and case JSON files are gzip-compressed in the repository and transparently decompressed by the runner. The example snippets are embedded in the prompts, so no live lesson store is needed. Each answer supplies a review and two code components. The grader checks the three fields, a lightweight component reference, compilation or execution and functional outputs. It does not independently mark the quality of the written review.

Every task has eight public cases followed by sixteen held-out cases. Only public failures trigger a retry. Configuration 11 can repair once and then rebuild independently. Configurations 9 and 10 allow one repair. A public pass ends routing even if the held-out score fails. This explains the one local hidden failure in Configuration 11 alongside 429 passes and 70 referrals. The cases are now public for reproducibility. Keep them out of any model or retrieval index used for scoring.

The original local engine was Qwen4-35B-A3B UD-IQ4_XS with MTP3 on a Quadro P5000. See [reference settings](../config.json). Standalone Codex used the original base prompt and the recorded model identifier `gpt-5.6-luna`. Availability may differ. The portable runner preserves prompt selection and grading but executes sequentially, using your server and CLI. Decoding, schema enforcement, hardware and software versions can change outcomes. Compare pass counts first. Provider milliseconds exclude grading and are not the elapsed time of the original parallel run.

These synthetic, related exercises test two-component batch calculations and repair. They do not measure all software development skills. Record the Git revision, actual model revision, quantisation and serving settings with any results you share.
