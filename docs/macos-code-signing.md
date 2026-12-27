# macOS code signing and notarization

The released Mac app (Apple Silicon only) is signed with a Developer ID Application certificate, notarized by Apple and stapled, so it opens without a Gatekeeper warning. The app and the disk image each carry their own ticket. No `.pkg` is made, so no Installer certificate is needed.

The build runs on a Mac builder, not in GitHub Actions. Releasing is the `prepare-release` skill's job; a release stays a draft until both the Windows and the Mac files are on it.

## What is signed

- **The converter first.** PyInstaller signs `fsltl_converter` and every library packed inside it (`FSLTL_CODESIGN_IDENTITY`, read by `fsltl_converter.spec`). It has to happen as the converter is built: under the hardened runtime, macOS refuses to load an unpacked library that another team, or nobody, signed.
- **The app**, which Tauri signs, notarizes and staples.
- **The disk image**, which Tauri signs; `pack-macos.ps1` notarizes and staples it.

The updater archive is also signed with the updater's minisign key, which is separate from Apple's signing and needed besides it.

## The scripts

1. The owner's untracked `build-signed-macos.ps1`, on the owner's PC, reads the signing set into its own environment and starts `pack-macos.ps1 -Sign` on a Mac builder through the gate. Only the variables' names are on the command line.
2. [`pack-macos.ps1`](../scripts/shipping/build/macos/pack-macos.ps1) takes the values out of the environment, imports the certificate into a temporary keychain, builds the converter and then the app with vNAS from the sibling crate `../towercab-3d-vnas`, notarizes, checks the result and copies three files to `.tmp/macos-release/`: the `.dmg`, the `.app.tar.gz` and its `.sig`.
3. `node scripts/shipping/release/upload-macos.ts --tag <tag>` puts those files on the draft release, then adds the Mac entries to its `latest.json` and reads both back.

The upload is refused unless the release is a draft that already holds the Windows installer and `latest.json`, the folder holds exactly the three signed files of the tag's version, and `latest.json` is for that version. `--dry-run` shows what would be uploaded, and `--dir` names another folder.

Before it uploads it keeps the feed as it was, the new one and the Windows installer's name, size and id in `.tmp/mac-upload/<tag>/`, and it deletes that folder once the upload reads back correctly.

When the upload of `latest.json` fails, run the command again: it goes on from the saved feed. It refuses to when the installer on the release has changed since the feed was saved; wait for the Windows build's own `latest.json` then.

[`keychain.ps1`](../scripts/shipping/build/macos/keychain.ps1) handles the temporary keychain and [`updater-key.ps1`](../scripts/shipping/build/macos/updater-key.ps1) compares key ids; each has a `.tests.ps1` beside it.

## Variables

A signed run needs all of these, and stops before building if one is unset.

| Variable | What it holds |
|---|---|
| `MACOS_DEVID_APP_CERT_P12_BASE64` | Developer ID Application certificate and private key, a base64 `.p12` |
| `MACOS_DEVID_CERT_PASSWORD` | The `.p12` password |
| `MACOS_SIGN_APP_IDENTITY` | The certificate's identity name |
| `MACOS_NOTARY_API_KEY_P8_BASE64` | App Store Connect API key, a base64 `.p8` |
| `MACOS_NOTARY_API_KEY_ID` | The API key's Key ID |
| `MACOS_NOTARY_API_ISSUER_ID` | The API key's Issuer ID |
| `TAURI_SIGNING_PRIVATE_KEY` | The updater's private key |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | Its password |

## What is checked

A signed run fails unless all of these hold:

- `codesign --verify` passes on the app (deep and strict), the converter inside it and the disk image.
- All three are signed by one team, and the converter has the hardened runtime.
- `spctl` answers "accepted" and "source=Notarized Developer ID" for the app and for the disk image.
- The notarization ticket is stapled to the app, the disk image and the app inside the updater archive.
- The updater signature was made with the key whose public half is in `tauri.conf.json`.

Signed or not, the converter inside the built app must pass `--self-test`.

## When a run fails

- **Notarization is not accepted.** For the disk image the script prints Apple's log for the submission, which names each refused file and why; the app's submission is Tauri's, so read the Tauri build output. Fix the cause and run the whole build again.
- **The app has no ticket after the build.** Tauri only warns when stapling fails, so the script builds the app once more and fails if the ticket is still missing. Stapling the disk image is tried three times, since Apple's ticket can lag behind the acceptance.
- **A run was killed.** The next signed run removes the work folder it left, with the keychain and keys in it, and drops its entry from the user's keychain search list. Nothing needs doing by hand before running again.

## Trying it without signing

On a Mac with the vNAS crate checked out beside this repo, this builds the same app unsigned, with no variables and no updater archive, as `.tmp/macos-release/TowerCab.3D_<version>_aarch64_unsigned.dmg`. The upload script refuses that file.

```bash
pwsh -NoProfile -File scripts/shipping/build/macos/pack-macos.ps1
```

The manual workflow `.github/workflows/release-macos.yml` also builds an unsigned image for an existing tag. It overwrites the Mac entries of that release's `latest.json`, so never run it on a release that has the signed files.
