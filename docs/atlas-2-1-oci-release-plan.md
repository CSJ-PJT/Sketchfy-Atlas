# Atlas 2.1 OCI release plan

1. Record current `/sketchfy/` asset manifest and create a timestamped server backup.
2. Build locally and verify no source maps or secrets in `dist`.
3. Upload a temporary release directory, compare file count and manifest, then perform an atomic directory switch.
4. Set directories `0755`, files `0644`, ownership `root:root`; run `restorecon` if required.
5. Run `nginx -t`, reload, and smoke-check existing routes plus Album/Listen deep links.
6. On a core failure, atomically restore the captured Sketchfy backup.

This document is a release runbook only. It does not authorize an OCI deployment.
