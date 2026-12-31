# Agent Control · Configuration 11

**How did 38 passes become 80 without a cloud call?** On 31 December 2026 Qwen4 Dynamic v3.5 solved 38 of 100 coding exercises on its first attempt. Agent Control asked it to fix specific errors, recovering 37 more. Asking for a fresh solution recovered another five. No model weights changed.

[**Run the full 500-assignment benchmark**](full500/) | Includes the frozen prompts, six graders and a head-to-head CSV report.

[Replay the scores](#1-replay-the-scores) · [Watch a repair](#2-watch-a-repair) · [Try your own model](#3-try-your-own-model) · [Read the configuration](config.json)

<img src="flow.svg" width="620" alt="38 tasks passed first time, 37 more after targeted repair, and 5 more after a fresh solution. The separate 500-task hybrid run passed 490.">

## 1. Replay the scores

You need Git and Node.js 22 or newer. This path uses only the files in this folder. It consumes no inference credits and requires no GPU, Docker or npm install.

```sh
git clone --depth 1 https://github.com/lozknowles/agent-control.git
cd agent-control
node benchmarks/configuration-11/replay.mjs
```

The replay feeds recorded grades into the same [routing function](route.mjs) the demo uses. It checks the totals and prints a breakdown by language. This verifies the accounting. It does not generate fresh model answers or independently regrade the original code.

## 2. Watch a repair

Start Docker with Linux containers. In the repository root run

```sh
docker pull python:3.13-bookworm
node benchmarks/configuration-11/try.mjs demo
```

The first scripted solution adds an extra one to every weight. The public checker catches it on the input `[[1,1],[0,0]]`. The correct weights are 10 and 0, giving a total of 19. The second scripted solution fixes the formula. Docker actually executes both solutions. Expect a failed public test, a successful repair and `PASS: 8 public and 16 held-out cases.`

## 3. Try your own model

Use the same Docker setup and a local server supporting OpenAI-compatible chat completions. The examples use a POSIX shell. Set the URL and model ID to match your running server. No particular GPU or Qwen build is required for this Python exercise.

```sh
npm ci --ignore-scripts
export LOCAL_URL=http://127.0.0.1:8080/v1
export LOCAL_MODEL='your-served-model-id'
node --import tsx benchmarks/configuration-11/try.mjs local
```

The client calls the loopback endpoint using Agent Control's [local provider](../../src/control/openai-compatible-provider.ts). Use a server that accepts a JSON schema and needs no API key. Confirm it runs inference locally if privacy matters. A server that enforces the schema may make fewer formatting mistakes than the original benchmark bridge. An infrastructure error stops the run. A failed solution exits with status 1.

**Optional cloud fallback.** With an authenticated Codex CLI and an available model, explicitly choose hybrid mode. This can send the sample task, example and failure category to Codex and consume usage. No hidden cases or local source answers are included in that prompt.

```sh
export CODEX_MODEL='your-codex-model-id'
node --import tsx benchmarks/configuration-11/try.mjs hybrid
```

Hybrid mode allows [one Codex attempt](../../src/control/codex-exec-provider.ts) only after all three local answers fail public checks. A first-pass success produces no cloud call. To see a fallback without credentials, look at the hybrid referrals in the offline replay.

The Python checker runs model code in disposable, network-disabled, non-root containers with a read-only root filesystem, no host mounts, limited resources and a temporary work area. Use a disposable development environment for untrusted code. The demonstration is an educational checker, not a security boundary or an adversarial grading service.

## How the decision works

| Stage | What the model receives | What happens next |
| --- | --- | --- |
| Draft | Task contract, review instructions and an example | Validate the three JSON fields, the two-file interface and eight public examples. |
| Repair | The error category, a limited diagnostic and the previous answer | Fix the format, incorrect logic or interface and run the checks again. |
| Rebuild | The task and diagnostic without the failed answer | Ask for a simpler independent solution and repeat the checks. |
| Optional Codex | Original task plus the last public failure category | Check one independent answer with the same grader. |

As soon as an answer passes the public checks, **stop retrying** and score it on 16 held-out cases. A hidden failure counts as a failure and never becomes feedback. In the 500-task run this happened once locally, which explains why 429 local passes led to 70 referrals rather than 71. The sample's held-out cases are visible in the source for inspection but are withheld from model prompts.

## What we measured

| Run | First pass | After repair | After rebuild | With Codex |
| --- | ---: | ---: | ---: | ---: |
| 29 Dec · IQ4_XS · 500 tasks | 274 | 396 | 429 | 490 |
| 31 Dec · IQ4_XS · 100 tasks | 64 | 79 | 83 | Off |
| 31 Dec · Dynamic v3.5 Q4_K_XL · same 100 tasks | 38 | 75 | 80 | Off |

**29 December.** Codex alone passed 464/500 in one attempt per assignment. The hybrid workflow passed 490/500, including 61 of its 70 referrals. That is 86% fewer Codex requests than 500, with additional local computation. It does not imply an 86% cost saving. The workflows had different attempt budgets and prompts. This comparison measures the value of the complete workflow on these exercises.

**31 December.** The new set contained 34 Blood, 33 Rust and 33 Python tasks. IQ4_XS took 18m 08s at 71.79 generated tokens/s. Dynamic took 31m 58s at 55.83 tokens/s. Dynamic failed the initial output-format check 48 times compared with 10 for IQ4_XS. A recovered pass can reflect better packaging of a correct answer as well as a logic fix. The quantisation formats differed and a driver update overlapped the second run. These measurements cannot isolate the effect of the v3.5 algorithm.

### Scope and reference settings

This is a portable benchmark example, separate from the production runtime. [config.json](config.json) captures the stage order, review and retry instructions, output schema, budgets and historical engine settings. The live example uses one new Python task and a fixed syntax example. The original harness selected prior examples and language-specific guidance from a lesson store. It ran on a Quadro P5000 using a tuned Strata build, Qwen4-35B-A3B, greedy decoding, thinking disabled, a 4,096-token context and MTP with a three-token window. Configure the inference engine separately. The reference settings are descriptive and do not reconfigure a running server.

[Recorded grades](outcomes.json) cover 500 hybrid tasks plus two runs on the same 100 later tasks. Each string starts with the language (B Blood, R Rust, P Python, J JavaScript, T TypeScript, M SQL plus Python), followed by draft, repair, rebuild, fallback and standalone Codex in that order. P means pass, H a hidden failure, F format, L link, C compile or compile/run, R runtime, T public test failure and a dash means no attempt. Array order identifies paired tasks within each experiment. No private prompts, original solutions, session identifiers, lesson databases, model weights or machine paths are included.
