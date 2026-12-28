# Settings of the app

`setenv.ts` reads the real settings from this folder. Git ignores them, because they can hold keys.

| File | Used for |
|---|---|
| `.env` | Development: `npm run serve`, `npm run build` |
| `.preprod.env` | Pre-production: `npm run build:preprod` |
| `.prod.env` | Production: `npm run build:prod` |

The templates belong to each brand, in `brands/<id>/env/`.

```bash
npm run env:init                    # creates the missing files from the active brand
npm run env:init -- --force         # replaces them, with a backup in env/env.bak/
npm run env:init -- --brand <id>    # uses the templates of another brand
```

## Change the server

Set `BASE_URL`, `API_PREFIX` and `TENANT_ID`, and also `baseUrl` and `baseUrlapis`, which are `BASE_URL` + `API_PREFIX`.
Do it in the three files.

## Rules

1. Only templates in `brands/<id>/env/`, never real keys.
2. The three templates of a brand have the same keys.
3. The backups in `env.bak/` are not deleted automatically, and can hold real keys.

`.env.local.example` has the names of the variables for a test user (`npm run api:smoke`). Set them in your terminal, not in
a file of the repository.
