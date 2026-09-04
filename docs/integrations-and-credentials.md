# Integrations and credentials

This guide describes the integration boundaries in Agent Control 4.20.0. It is a map to the current setup guides; older, versioned qualification reports remain historical evidence and do not define current behavior.

## Integration model

Agent Control governs work across configured resources, providers, models, and execution capabilities. Configuration and discovery describe what is available; they do not by themselves authenticate a provider, qualify a model, or grant a job additional authority. A route must satisfy the applicable capability, qualification, locality, credential, and policy requirements.

Optional integrations are not required to start the dashboard or use the provider-free observation path. See [first-run installation](installation-first-run.md) and the [system architecture](architecture-v2.md) for the current overview.

## Model providers and execution

Agent Control supports configured local, CLI, Responses, and OpenAI-compatible provider paths. Provider and model configuration, discovery, qualification, role routing, and the adapter boundary are described in [Adding an external provider](models/ADDING-A-PROVIDER.md).

The Responses executor sends the selected model a task instruction and only the tools granted by the frozen execution recipe. A model tool call is a request to Agent Control; Agent Control validates and executes the tool through its own gateway and records the result. Provider health alone is not model qualification. The exact model and execution node need suitable qualification evidence before governed routing can use them.

Codex CLI is a supported provider integration. Account profiles bind a selected Codex home and execution location; Agent Control does not copy OAuth state between nodes. Follow the [Codex integration guide](models/CODEX-INTEGRATION.md) and [credential-residency guide](credential-residency.md) for setup and locality rules.

## Credential handling

Keep credential values out of configuration, source, command-line arguments, logs, evidence, and ordinary backups. Provider configuration stores a reference to a credential supplied through an environment variable, a referenced file, an isolated Codex home, or Agent Control's owner-only provider secure store. The selected credential is resolved when the authorized operation starts; an absent or invalid reference fails closed.

For API providers, the secure-store CLI can set, inspect, or revoke a value without placing the secret in an argument:

```bash
agent-control providers credential set PROVIDER_ID
agent-control providers credential status PROVIDER_ID
agent-control providers credential revoke PROVIDER_ID
```

See [credential residency](credential-residency.md) for storage permissions, locality, resolution, and account-specific behavior. Do not paste credentials into Mallow, dashboard fields, support reports, or qualification evidence.

## OpenAI integrations

The OpenAI Responses API is configured as a provider using the normal provider and credential-reference model. For example, an API-key reference can name `OPENAI_API_KEY`; the key itself stays outside the configuration. See [Adding an external provider](models/ADDING-A-PROVIDER.md) and the [example configuration](../config/agent-control.example.json).

The separate `qualify:openai-chatkit` command is a bounded, authenticated context qualification. It reads approved ChatKit thread data, validates identity, bounds pagination, and redacts sensitive text. It does not send a prompt or modify the thread. Run it only when that qualification is needed and the explicit authenticated-read approval is appropriate:

```bash
read -rsp 'OpenAI API key: ' OPENAI_API_KEY
printf '\n'
export OPENAI_API_KEY
AGENT_CONTROL_ALLOW_AUTHENTICATED_CONTEXT_READ=true npm run qualify:openai-chatkit
unset OPENAI_API_KEY
```

The key is read from the process environment and is not included in the qualification result. Do not put a real key in shell history; use a protected environment or the deployment's secret-injection mechanism. The command's exact contract is implemented in `scripts/qualify-openai-chatkit.mjs` and `src/control/context-readers.ts`.

## Resources, transports, and Android

Resources represent machines or execution environments and advertise capabilities. Their configured transport and current evidence determine which operations are available. An Orca transport is an integration boundary; it does not install or operate a third-party Orca service for you. See [the architecture](architecture-v2.md) and [configuration example](../config/agent-control.example.json).

Android/Termux is an optional managed-node path. Its provisioning and job capabilities are explicit and bounded; follow the [Android standalone guide](android-standalone.md) and its linked qualification material before enabling it. Do not infer that discovery grants arbitrary shell access or that a successful connection qualifies every Android operation.

## Other services and channels

Configured services, remote resources, provider endpoints, and command adapters can communicate with systems outside Agent Control. Review each configured endpoint, transport, credential reference, and granted capability before enabling it. A third-party provider or command may have its own integrations and side effects; those remain governed by that integration's configuration and policy.
