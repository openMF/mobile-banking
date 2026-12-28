# Settings of the app

`setenv.ts` reads the real settings from this folder. Git ignores them, because they can hold keys.

| File | Used for |
|---|---|
| `.env` | Development: `npm run serve`, `npm run build` |
| `.preprod.env` | Pre-production: `npm run build:preprod` |
| `.prod.env` | Production: `npm run build:prod` |

**There are no templates in this folder.** They belong to each brand, in `brands/<id>/env/`. The ones of the Mifos demo,
with the gateway URL and the tenant, are in [`brands/mifos/env/`](../brands/mifos/env/).

```bash
npm run env:init                    # creates the missing files from the active brand
npm run env:init -- --force         # replaces them, with a backup in env/env.bak/
npm run env:init -- --brand <id>    # uses the templates of another brand
```

## Change the server

Set `BASE_URL`, `API_PREFIX` and `TENANT_ID`, and also `baseUrl` and `baseUrlapis`, which are `BASE_URL` + `API_PREFIX`:
the app calls the server with these two.
Do it in the three files.

## Rules

1. Only templates in `brands/<id>/env/`, never real keys.
2. The three templates of a brand have the same keys.
3. The backups in `env.bak/` are not deleted automatically, and can hold real keys.

## Test user

`npm run api:smoke` checks the server with a test user. Set `TEST_USERNAME` and `TEST_PASSWORD` in your terminal, never in a
file of the repository.
