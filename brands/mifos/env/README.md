# Settings of the Mifos brand

Templates for the demo. `npm run env:init` creates the real files with them: see [`env/README.md`](../../../env/README.md).

| Setting | Value | Notes |
|---|---|---|
| Gateway | `https://apis.mifos.community` + `/1.0/online` | Gateway of the Mifos community |
| Tenant | `mifos-bank-1` | Shared test server. Use made-up data only |
| Website | `https://mifos.org` | Same as `officialSiteUrl` in `../brand.ts` |
| Support | `soporte@example.org` | Placeholder: the app does not use it |
| Gravitee keys | Empty | Real keys go only in `env/*.env` |
