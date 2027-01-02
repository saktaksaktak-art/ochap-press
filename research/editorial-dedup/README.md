# Editorial payload deduplication — isolated proof (2027-01-02 JST)

Status: PROOF_ONLY; no production wiring, no modifications to existing published
files, frozen predictions, formal BC, GAS, UI lock, or Actions.

## Measurement of the actual Jan 2 issue (read-only)

- Archive Git blob: `224126ef741bf0dd2d77b92fa069222284b93238`.
- Legacy audit sidecar Git blob: `3c35ec2594bf24804f55edfece8b79b83e7fbef8`.
- Decoded HTML: 2,113,839 bytes; stored archive: 376,733 bytes.
- Embedded compressed/base64 reader payload: 139,692 bytes, 240 fragments.
- Literal duplicate full fragment bodies in HTML outside the embedded payload: 0.
- Existing separate audit sidecar: 140,336 bytes, same 240 fragments, all identical.
- Candidate metadata-only sidecar: 928 bytes; saving 139,408 bytes
  (99.34% of sidecar, 26.96% of the combined archive + sidecar bytes).
- Reconstructed legacy audit JSON: 2,263,298 bytes, byte-for-byte identical.
  SHA-256: `06bf17dec76f379b64e6eb63a0338a56a0765389a2f70eeafa0811bc9ca37ab1`.
  The continuation's forecast_segments metadata is retained.

## Why this option

PR #97 already avoids keeping the complete detail-table body in the HTML DOM.
Do not delete the embedded payload: a saved standalone issue must be readable
without the network. The design option to externalize the embedded payload
would not preserve that contract. The audit sidecar is the actual duplicated
storage. A reference-only sidecar can preserve the audit metadata and exact
legacy digest while retaining the embedded reader payload once.

The reference binds the immutable stored Git blob by both blob SHA-1 and raw
SHA-256. It also pins the decoded HTML, reader JSON, and exact reconstructed
legacy audit JSON by SHA-256. The original published archive is never changed.
A later issue continuation must use its own immutable source pin; a mutable
main path alone is insufficient. In production, readers would need an
authorized way to resolve that original blob from Git history even after a
subsequent update. The six offline tests cover exact reconstruction, segmented
forecasts and mismatch rejection. This does not improve initial HTML download
or DOM rendering speed, and Git storage/Actions savings have not been measured.

## Reproduce locally

```sh
python -m unittest -v
python probe_editorial_audit_reference.py --archive ARCHIVE --legacy-audit AUDIT --output REFERENCE
python probe_editorial_audit_reference.py --archive ARCHIVE --reference REFERENCE
```

All explicit output files are create-only; inputs remain read-only.
Legacy archive and audit data are not modified or uploaded by the probe.

## Production gate

Do not deploy this reference format until the owner approves the audit contract
change. Identify every producer and consumer of editorial_data and
editorial_data_sha256 (including continuation, publication, readback, and
legacy archived issues); support v2 historical files and the new reference
type independently. Preserve legacy audit digest semantics, with a separate
digest for the reference bytes, and validate the pinned archive before use.
Run actual new-issue and continuation tests and the existing publication/CI
suite before any new-issue-only rollout. Old data and UI remain unchanged.
