# Install the desktop companion

[Specification](../specs/2026-12-21-desktop-installation-design.md) · [Issue #5527](https://github.com/Synapsium-Labs/overlord/issues/5527)

## Slices

```horkos-slices
slice: desktop-installation
  scenarios: TBD-install, TBD-upgrade, TBD-remove, TBD-package
```

## Delivery

1. Merge this plan and specification after Vision revision 12. Keep the branch. Recheck desktop and workflow claims before changes. Inspect the existing bundle allowlist, profile identity, icon resources and first-run behavior.
2. Define an explicit target table for operating system, architecture, package type, identity and version. Keep target selection and validation independent of process execution. Reuse the existing packager output. Pass an explicit release version to both package and application metadata so distinct upgrades never all advertise 0.1.0.
3. Land passing fixture support separately if needed. Generate Promise IDs against updated main after checking open allocations. Pin strict expected failures through the existing desktop test pattern in the PWA Vitest suite. Cover target selection, identity across versions, owned removal paths, failed commands, unsupported architectures and absent outputs. Prove each failure before adding markers. Merge the tests PR before implementation.
4. In the implementation PR, adapt the existing bundle to per-user Windows setup, a macOS disk image and Linux deb and rpm packages. Keep package creation behind platform-specific commands. Pass arguments directly. Validate each output before upload and retain the current portable build checks. Remove only the new failure markers, sync Promise and update the usage manual and desktop README.
5. Exercise Windows and Linux packaging in the desktop workflow. Use explicit macOS builds for each supported processor. Use disposable hosts with matching architecture and isolated profiles for install, upgrade and uninstall tests. Launch through the registered entry after removing the original media, run the existing companion smoke test and check the executable version, one launcher entry and saved server after upgrade. Check removal against sentinel files and an independently running synthetic server.
6. Run pinned Horkos preflight on every committed PR head. Require normal CI and merge queue validation. Keep test artifacts separate from signed release downloads. Verify signatures and digests on the downloaded files in a trusted release job before advertising verification. If any platform fails, withhold that installer, keep the last known good download and correct the change by PR.
