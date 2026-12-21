---
capability: console-address
exposure: external
---
**Check console access from Desktop**

Connect directly if you already know the address. To check an installed Server, open **Set up a new installation**, select its destination, then choose **Check or add access to an installed Server**. Local installation skips DNS. For a remote destination, use an account and SSH host you already trust.

Choose **This computer only** for loopback or enter a trusted private HTTPS origin. Private checks use the device's normal networking. No public record checks are requested for either choice.

**Public access**

Anyone online could reach the sign-in page. Verify the intended host and enable sign-in before admitting traffic. Keep Fleet private. Use a dedicated name and confirm the public destination with your network operator. Never infer it from an SSH host. Include IPv6 only when reachable.

1. Register a name with [DuckDNS](https://www.duckdns.org/) or choose your own hostname. For your domain, supply the authoritative zone if known.
2. Review the existing exposure read from Server, target, certificate and sign-in requirements. Stop if the configured origin differs. Approval reveals the terminal steps. Desktop makes no network configuration changes.
3. For your domain, enter the shown A and optional AAAA records at your DNS provider. Review conflicting aliases or stale addresses without removing unrelated records. For DuckDNS, enter the token only into the hidden prompt on Server.
4. Run the indicated exposure command on Server, review Caddy and router requirements and complete the printed steps. Check sign-in and run `ccrc doctor`. Do not replace a working proxy.
5. Choose **Check again**. Cached DNS can delay verification. A successful result covers this device alone. Confirm the intended console before continuing to sign in. Cancel to retain the previous connection.
