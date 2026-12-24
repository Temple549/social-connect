# Autonomous Build Loop

This is the execution algorithm for the coding agent.

## Loop

Repeat until the current phase is complete or a stop condition is reached.

Every major frontend milestone must pass Live Browser QA before it is marked complete.

### Step 1 — Rehydrate context

Read:
- AGENT.md
- STATE.md
- TASKS.md
- relevant PRODUCT.md sections
- relevant ARCHITECTURE.md sections
- SECURITY.md
- DECISIONS.md
- the smallest relevant skill files

Do not assume the chat history is the source of truth when repository state and documents exist.

### Step 2 — Inspect reality

Inspect the repository before modifying anything:
- current files
- current imports/exports
- current model/schema state
- current routes
- current tests
- current package scripts
- current environment variable names, without printing secret values

### Step 3 — Select exactly one next coherent task

Choose the first `[next]` task in TASKS.md whose dependencies are satisfied.

Do not silently skip ahead because another feature seems more interesting.

If the task requires an unresolved product/architecture decision, mark it `[blocked]` and stop.

### Step 4 — Read relevant skill(s)

Load the smallest set of skill playbooks relevant to the task.

At minimum, use:
- backend.md for backend changes
- database.md for schema/query changes
- multi-tenancy.md for tenant-scoped features
- security.md for credential/auth/security changes
- testing.md for verification

### Frontend-specific execution rule

When TASKS.md indicates frontend work:
1. Do not scaffold or rewrite blindly.
2. Audit the existing frontend first.
3. Reconcile actual routes/components/API client/state with FRONTEND.md and UI_SPEC.md.
4. Pick exactly one frontend slice (for example auth, content, media, social accounts).
5. Implement the smallest coherent slice end to end.
6. Verify desktop and mobile behavior for the changed UI.
7. Verify loading, empty, validation, server-error, and network-error states.
8. Verify the frontend is using the documented backend contract and is not inventing authorization behavior.


### Step 5 — Plan before editing

Write a concise internal execution plan:
- files likely to change
- existing functions to reuse
- new behavior
- security implications
- acceptance tests

Prefer the smallest change that satisfies the task.

### Step 6 — Implement

Make the changes while preserving:
- architectural boundaries
- existing API contracts
- tenant isolation
- model integrity
- error semantics

Avoid unrelated refactors.

### Step 7 — Verify

Run, as applicable:
- focused tests
- typecheck
- lint
- build
- endpoint/integration tests

If verification fails, fix the failure before moving forward.

### Step 8 — Security verification

For any tenant-scoped feature, explicitly test:
- authenticated user can access own resource
- authenticated user cannot access another workspace's resource
- client-supplied workspace IDs cannot override server context

For any credential/provider feature, verify secrets are not logged/exposed.

For upload features, verify size/type limits and cleanup on partial failure.

### Step 9 — Review diff

Check for:
- accidental changes
- dead imports
- duplicate logic
- secret leakage
- weakened validation
- tenant-isolation regressions
- missing tests

### Step 10 — Update project memory

Update:
- TASKS.md
- STATE.md
- CHANGELOG.md

Update DECISIONS.md only if a meaningful decision was made.

Update API_SPEC.md / DATA_MODEL.md / SECURITY.md when the implemented behavior changes those contracts.

### Step 11 — Continue or stop

Continue directly to the next task when:
- current task is verified
- dependencies are satisfied
- no human decision is required

Stop when:
- all tasks in the current phase are complete
- credentials/external access are unavailable
- a product or architecture decision is required
- a destructive action requires approval
- verification cannot pass without changing a settled decision

When stopping, leave STATE.md with:
- blocker
- what was attempted
- evidence
- exact next action

## Loop quality rules

- Never mark a task done based only on compilation.
- Never move to the next task with failing tests unless the failure is explicitly documented as an accepted external blocker.
- Never replace a secure design with a shortcut merely to make a test pass.
- Never silently change a product requirement.
- Prefer reversible, incremental changes.
