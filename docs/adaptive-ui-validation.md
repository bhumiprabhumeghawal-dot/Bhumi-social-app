# Bhumi Social AI — Adaptive UI validation

The adaptive layout is driven by React Native logical window dimensions, not device model names.

## Layout classes

- Narrow phone: below 340 dp
- Compact phone: 340–359 dp
- Standard phone: 360–599 dp
- Tablet / wide window: 600–899 dp
- Large tablet: 900 dp and above

The shared helper also responds to available height, orientation changes, split-screen resizing, and the operating-system font scale.

## Screens using shared metrics

- Main app shell, feed, stories, profile and bottom navigation
- Direct-message inbox and conversation layout
- Settings dashboard and QR sizing
- Chat personalization
- Audio/video call stages
- Creator/business hub

## Release safety

The adaptive UI branch is built by Android CI for verification. Test-branch APKs are artifacts only and must not overwrite the production `socialapp-latest` release. Production release publishing remains restricted to `master`.

## Device verification still required

A successful CI build verifies bundling and Android compilation, but final visual acceptance still requires installing the APK on physical small-screen, standard, large-screen and tablet devices, then checking portrait and landscape layouts.

CI verification is enabled for the dedicated adaptive UI branch; its APK remains a build artifact until physical-device checks pass.
