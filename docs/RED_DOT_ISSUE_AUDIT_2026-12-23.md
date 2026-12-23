# Bhumi Social AI — Red Dot Issue Audit (2026-12-23)

## Scope
Read-only inspection of the current `master` source, performed on working branch
`audit-and-fix-red-dot-issues-2026-12-23`. No production source files have been changed in this audit.

## Findings confirmed from source

### Profile avatar upload
- Endpoint: `POST /api/profile/<username>/avatar` in `server/app.py`.
- Accepts jpg/jpeg/png/webp/gif, saves temporarily, then requires `upload_media_file(..., "profiles", stored)` to return a persistent URL.
- If persistent storage is not configured, endpoint returns HTTP 503 with a clear storage-configuration message.
- Generic exception path returns HTTP 500 and logs `Profile photo upload failed`.
- Next verification needed: check deployment environment for object-storage configuration and inspect server logs for the upload failure (do not expose secrets). Verify profile JSON and avatar propagation in feed, comments, search, stories, and DM.

### Direct-message history
- Endpoint: `GET /api/messages/<username>` queries both directions of the sender/recipient pair, ordered oldest-first, with a 500-row limit.
- Source comments explicitly state history cleanup is disabled.
- The handler currently logs aggregate history diagnostics (hashed usernames, row counts) and fetch counts. These logs can help distinguish absent DB rows from UI rendering/state issues.
- Inbox endpoint: `GET /api/messages/conversations` builds conversations from rows for the signed-in user.
- Next verification needed: test authenticated account pair with known messages, compare DB pair row count to API response count, inspect mobile refresh/reload behavior, and verify send persistence after navigating away/back. Preserve authentication, blocking, privacy, and receipts behavior.

### Feed media and API/session regression risk
- Recent master commit `7069d6e` scoped full-media fit changes to PostCard and refreshed DM history.
- Recent master commit `b807f7c` addressed avatar URLs with API origins.
- Keep changes narrowly scoped; avoid broad changes to shared media components or API/session helpers without regression coverage.

### OTA / APK workflow
- `.github/workflows/android-apk.yml` is manually dispatched.
- OTA publishing is conditioned on `master` and uses GitHub secret `EXPO_TOKEN`; APK build depends on the OTA job.
- A manual run from a feature branch does not satisfy the workflow's master-only OTA condition.
- Before release, verify the Expo token secret is configured, confirm the intended commit is on master, and check OTA job outcome. Do not report an OTA as published unless the workflow confirms success.

## Safe next-step verification
1. Confirm backend health and app-version endpoint.
2. Inspect deployment logs for avatar upload errors without revealing credentials.
3. Run available server tests and Expo/Metro bundle checks in CI.
4. Use test accounts for profile avatar, DM old/new messages, feed image/video, auth/session, privacy/blocking.
5. Prepare a reviewable PR; merge and OTA publish only after tests pass.

## Status
Audit notes committed to this isolated branch. This is not a claim that all application issues are fixed or that device-level QA passed.
