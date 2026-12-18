# Master Module

Master Module is a Foundry VTT v14 module (id `master-module`). The baseline is the owner's saved 1.2.0 package. No bundler or npm install is required.

- Start with `README.md`, `DEVELOPMENT.md`, and `module.json`.
- Run `node tools/check.mjs` after changes. It validates manifests, relative imports, and JS syntax without evaluating Foundry runtime code.
- Keep the Advanced Requests, Color Presets and World Settings features and their existing setting keys compatible with the baseline. Keep English and Russian UI translations in sync. Optional integrations must not break the module when disabled.
- Test UI, sockets and settings migration in an isolated Foundry v14 world before calling a change runtime-verified. Use a GM and a player for the request queue. Never run import or migration tests on a production world.
- Do not commit Foundry data directories, world exports, credentials, or output ZIPs. Do not edit the installed module in place, create release tags, or publish without the owner's request.

## Releases

- The owner set 11.0.0 as the baseline for the eleven Module Selector components. For X.Y.Z, bump X for a new component, Y for a medium or large update to an existing component, and Z for fixes, small changes or other maintenance. Use the highest applicable bump per release and reset lower places to zero.

- When the owner explicitly requests a release, update the version and versioned `download` in `module.json`, keep its permanent `manifest` URL unchanged, and run `node tools/check.mjs`.
- Push the approved release commit to `main`, then push its new matching `vX.Y.Z` tag separately. Do not move an existing tag. **Publish Foundry release** runs on the tag push and assembles and uploads both assets on GitHub's runner using its built-in repository token. Do not upload with `gh release` from Codex or request a personal token.
- Check the [workflow run](https://github.com/dattebae64/Master-Module/actions/workflows/publish-foundry.yml). Report a release as published only after the run verifies the public versioned ZIP and the permanent manifest. For an existing unpublished tag with no run, dispatch this workflow from `main` with that tag instead of re-tagging.
