---
capability: guided-setup
exposure: external
---
# Set up Server and Fleet

If your console already works, enter its address and continue to sign in. This path makes no provisioning requests.

On a Desktop build with guided setup, choose **Set up a new installation**. The combined option runs the console and the workers on one host. Separate-host provisioning stays unavailable until the installer can pair two hosts securely. Existing split deployments can still connect.

## Choose a destination

- **This computer** uses no SSH. It needs a supported Linux system with user services or an Apple silicon Mac. Desktop on Windows or an Intel Mac can manage a remote installation instead.
- **Remote host** uses OpenSSH and a regular user account. Verify the server fingerprint independently and establish trust using your SSH client first. Investigate any changed key. Use the actual hostname and port, with an unlocked agent or a local identity that works without a password prompt. Setup ignores SSH aliases and does not forward your agent.
- Provide an existing private HTTPS proxy to the remote console on loopback port 7788. A new host needs a valid certificate and a proxy that reports an unavailable upstream until the server starts. Keep the proxy restricted to trusted devices. SSH access alone does not supply a console route.

## Review and install

Check the host and stable release. Desktop checks the host identity, user services and existing role and requests release metadata from GitHub. Verify the displayed account, host identity suffix, version and address. Installing may add prerequisites, background services, shell configuration and a projects directory. The standard installer uses the release checksum and may use passwordless administrative access. If the host needs interactive permissions, finish with its standard installer in a terminal.

Only the installation button authorizes changes. If the host changes, check again. Existing matching installations are verified without reinstalling. For other versions use the supported update command separately.

## Finish or resume

On the host, use `overlord doctor` to investigate missing prerequisites or partial setup. Enable sign-in before connecting remotely. The wizard checks the role, installed version, doctor and console health, and requires sign-in on remote connections. Confirm the resulting address and sign in normally.

If you cancel or lose connectivity, a started operation may still finish on the host. Recheck the same destination before retrying. Setup never rolls back a machine automatically. No SSH keys or reusable approval are stored in the desktop profile.
