# Master Module

Master Module is a Foundry VTT v14 module (id `master-module`). The baseline is the owner's saved 1.2.0 package. No bundler or npm install is required.

- Start with `README.md`, `DEVELOPMENT.md`, and `module.json`.
- Run `node tools/check.mjs` after changes. It validates manifests, relative imports, and JS syntax without evaluating Foundry runtime code.
- Keep the Advanced Requests, Color Presets and World Settings features and their existing setting keys compatible with the baseline. Keep English and Russian UI translations in sync. Optional integrations must not break the module when disabled.
- Test UI, sockets and settings migration in an isolated Foundry v14 world before calling a change runtime-verified. Use a GM and a player for the request queue. Never run import or migration tests on a production world.
- Do not commit Foundry data directories, world exports, credentials, or output ZIPs. Do not edit the installed module in place, create release tags, or publish without the owner's request.
