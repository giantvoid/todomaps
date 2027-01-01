# Plans and feature flags

todomaps has a plan model and a single switch for later gating. Prices, checkout, and payment providers are not part of this change.

## Current behavior

- Every existing account and every new account is on the `free` plan.
- `todomaps.gating-enabled` defaults to `false` (`TODOMAPS_GATING_ENABLED`).
- While gating is off, every feature flag is allowed and the map limit is unlimited.
- `GET /api/entitlements` returns the signed-in user's plan, the gating switch, feature flags, and limits.
- The editor reads that response. The Premium badge stays hidden while gating is off.

## Plans

| Plan | Assignment |
| --- | --- |
| `free` | Default for every account |
| `premium` | Admin only, by database or CLI. There is no plan UI. |

CLI, after the account exists:

```bash
java -jar todomaps-backend-0.4.0.jar --assign-plan=person@example.com --plan=premium
```

Database:

```sql
UPDATE users SET plan = 'PREMIUM', updated_at = now() WHERE email = 'person@example.com';
```

Use `FREE` to move an account back.

## Feature flags and limits

The catalog lives in `PlanCatalog`. These values apply only when gating is on.

| Flag or limit | Free when gating is on | Premium when gating is on |
| --- | --- | --- |
| `maps`, `sync`, `publish`, `apiTokens`, `mcp` | allowed | allowed |
| `max_maps` | 3 | unlimited |
| `version_history` | off | on |
| `shared_editing` | off | on |
| `email_reminders` | off | on |
| `ics_feed` | off | on |
| `ai_breakdown` | off | on |
| `api_mcp_access` | off | on |
| `custom_themes` | off | on |

`maps`, `sync`, `publish`, `apiTokens`, and `mcp` stay allowed on the free plan even in this catalog, because the product already ships them as free. The premium split above is a proposal, not a decision.

Checks go through `EntitlementService`. Turning gating on is the config switch. Changing which flags are premium is a catalog edit.

The calendar feed is registered as `ics_feed`. While gating is off, every signed-in account can create one. The feed itself is `GET /api/cal/<token>.ics`. That secret URL does not use a sign-in cookie.

Map creation, outline import, account import, and restoring a trashed map call `requireMapSlot`. The limit counts maps that are not in the trash.

## API

`GET /api/entitlements` requires a session or API token.

```json
{
  "plan": "free",
  "gating": false,
  "maps": true,
  "sync": true,
  "publish": true,
  "apiTokens": true,
  "mcp": true,
  "features": {
    "versionHistory": true,
    "customThemes": true
  },
  "limits": {
    "maxMaps": null
  }
}
```

`maxMaps: null` means unlimited.

## Open decisions for Andriy

- Prices for the premium plan.
- Payment provider, for example Stripe, Paddle, or Lemon Squeezy as merchant of record.
- AGB for a paid plan.
- Widerrufsbelehrung for digital services.
- VAT and OSS handling.
- Which features are actually premium. The catalog marks version history, shared editing, email reminders, ICS feed, AI breakdown, API/MCP access, and custom themes as premium candidates. Existing map, sync, publish, token, and MCP access stay free in that proposal.
- The free map limit. The catalog uses 3 as the later free limit. It is not enforced while gating is off.
