# Bhumi Social AI — Red Dot Issue Audit (2026-12-23)

## Scope
Read-only source inspection of master, with targeted regression coverage for profile avatar authorization. No claim of complete issue resolution or device-level QA.

## Profile avatar upload
- Endpoint: `POST /api/profile/<username>/avatar` in `server/app.py`.
- Master requires an authenticated session and checks the authenticated username against the requested profile username case-insensitively before accepting the multipart image.
- Accepted formats are jpg/jpeg/png/webp/gif; uploaded avatar data is stored through persistent media storage. If persistent storage is not configured, the API returns HTTP 503 instead of relying on Render's ephemeral disk.
- Regression test now covers unauthenticated (401), cross-account (403), and own-account gate passing to missing-file validation (400).
- Still needs live verification: inspect Render logs for storage upload errors without exposing secrets, confirm the returned profile JSON avatar URL, and verify propagation in profile, feed, comments, search, stories, and DM.

## Direct-message history
- `GET /api/messages/<username>` fetches conversation history from both directions; client navigation/reload persistence still requires test-account verification.
- Compare known database rows with API response and confirm newly sent messages remain after navigating away and reopening.
- Preserve auth, block/privacy rules, and receipts during fixes.

## Feed media and API/session regression risk
- Keep fixes narrow and add tests for shared media/API/session surfaces before changing them.
- Verify feed photos and videos on multiple display sizes, scrolling, loading, and theme modes.

## OTA / APK workflow
- `.github/workflows/android-apk.yml` is manually dispatched.
- OTA publication depends on master and the configured Expo token; APK build follows the OTA job.
- Do not report OTA/APK released unless the workflow confirms success.

## Safe verification steps
1. Confirm backend health and app-version endpoint.
2. Review avatar upload logs with credentials redacted.
3. Run server tests and Expo/Metro bundle checks.
4. Test profile avatars, DM history, feed media, auth/session, and block/privacy behavior using test accounts.
5. Publish OTA/APK only after checks and confirm successful workflow result.

## Status
This audit and regression test do not establish that all app issues are fixed. Device QA and OTA/APK release remain outstanding.
