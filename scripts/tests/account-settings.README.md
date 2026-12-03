# Account settings failure and retry checks

Run from the workspace root:

```sh
pnpm --filter @workspace/loodie test:settings
```

This command covers both the web and native settings components using their
matching React/test-renderer versions. No server, sign-in credentials, database,
browser or device is required. The suite executes the production components,
generated settings query/mutation hooks, HTTP response parser and a real
QueryClient. The network boundary returns controlled HTTP failures or deferred
responses. Mobile renders the real shared Button and Notice components against
native host stubs, so error roles and button disabled states are asserted rather
than assumed.

The tests exercise initial GET failure and retry, failed PATCH and retry,
server-committed PATCH with a lost response, read-only reconciliation, remounting,
same-event duplicate changes, and delayed success/error responses after account
switches. Assertions cover the visible saved value, accessible errors, explicit
recovery controls, absence of false success, and account-specific cache isolation.
The account-switch cases clear the former account's cache while its PATCH is
pending, then verify a late completion cannot recreate it or alter the new
account's value. Both account changes and later returns reuse the QueryClient.

These checks intentionally exclude table sharing and table-navigation notices.
They do not replace real Clerk session integration checks, a screen-reader audit,
or physical iOS/Android testing. React's test-renderer deprecation warning is
expected.
