# self-create

Standalone game package in this pnpm workspace.

## Commands

From the repository root:

```bash
pnpm self-create         # dev server at http://localhost:5175
pnpm self-create:build   # production build into self-create/dist/
pnpm self-create:test    # typecheck and run tests
```

Or with pnpm filtering / from inside `self-create/`:

```bash
pnpm --filter self-create dev
pnpm --filter self-create build
pnpm --filter self-create preview
pnpm --filter self-create typecheck
pnpm --filter self-create test
```
