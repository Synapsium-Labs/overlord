---
capability: access-choice
exposure: external
---
**Choose how to connect**

In guided setup, select the installed Server’s location and open **Check or add access to an installed Server**. Choose **Help me choose** or pick an address type directly. Recommendations make no changes. Connecting to a console and having permission to sign in are separate steps.

- **Just this computer** uses loopback for a local Server. For a remote Server choose a private route because loopback would connect back to Desktop.
- **My devices on a private network** offers an existing HTTPS address or Tailscale Serve. Follow the [device setup](https://tailscale.com/download) and [Serve instructions](https://tailscale.com/docs/features/tailscale-serve) yourself. Confirm access on Server and the connecting device. Review existing routes and the machine name before requesting a certificate. Public certificate logs may show that name. Keep the console on loopback and use the full private HTTPS address. If the configured origin differs, contact the Server administrator first.
- **Anyone can reach the sign-in page** offers [DuckDNS](https://www.duckdns.org/) or your own domain. Review the public address and confirm separately. Enter the token only at the Server terminal prompt. Follow the [address checks](../console-address/access.md) before switching.

**Finish later** remembers only the location type and route choices on this computer. Reopen access for that location, review the host and enter the address again. Each retry checks the current state without repeating a configuration change. Open the address and sign in separately on each additional device.
