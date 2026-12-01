# Environments and hosts

Host names are not in the repository: the widget reads them from build-time environment variables (the list, with the files that read each one, is at the top of `generated/api-contract.md`). `.env*` files are git-ignored and there is no example file. So this file separates what is known from what is not.

## Known from the code

| Fact | Source |
| --- | --- |
| The Hello REST host and the chat socket host are defaults only: the routing-region response replaces both for the rest of the session | `config/regionConfig.ts`, "Region routing" in `generated/api-contract.md` |
| With `?env=stage` on the widget's iframe URL the code uses the stage hosts shown as stage overrides in `generated/api-contract.md` | Literals in `config/regionConfig.ts` and `hooks/notifications/notificationSocketManager.ts` |
| The REST host and the socket host must belong to the same Hello environment | The widget's `docs/environment.md` |

## Not in the repository

The production values of `NEXT_PUBLIC_MSG91_HOST_URL` and `NEXT_PUBLIC_SOCKET_URL` (and the other variables) are set in the hosting platform. Do not write a host from memory.

- Ask the user, or their MSG91 contact, for the Hello API host and the chat socket host of the environment their widget token belongs to. These are the `helloHostUrl` and `socketUrl` options of the client.
- Confirm them before building on them: run the client's `load()` (or one `widget-info` call) with the user's widget token. A wrong host or a token from another environment fails there.
- Keep the two values in the project's configuration, not scattered in code. They are public values.

## Widget tokens

A widget token belongs to one environment. It is public by design (it is in every page that embeds the widget). No other credential belongs in browser code.
