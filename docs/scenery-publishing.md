# Publishing official scenery

Official scenery is published as releases of `leftos/towercab-3d-scenery`, apart from app releases, by `scripts/scenery/publish.ts`. A publication is one release, `r{N}`, marked latest. It holds the signed list `scenery-1.txt` and the files of the airports that changed, each as `{ICAO}-{file}`.

The list names, for each airport, the release that holds its files, so unchanged airports are still downloaded from earlier releases. What the app accepts in a list is in [architecture.md](architecture.md), "Official Scenery Store".

The script needs `gh` signed in with write access to that repository, and `pnpm install` done, since it signs with the Tauri CLI.

## Set up once

1. Create the repository with a first commit: `gh repo create leftos/towercab-3d-scenery --public --add-readme`.
2. Make the signing key pair, and give a password when asked: `pnpm tauri signer generate -w <path>`. The script looks for the private key at `~/.tauri/towercab-3d-scenery.key`, with the public key beside it as `.key.pub`.

   To keep it elsewhere, set `TC3D_SCENERY_KEY` to the private key's path.
3. Back up both halves of the key and the password, privately and outside the repository.
4. Run `node scripts/scenery/publish.ts public-key`, and put the line it prints into `PUBLIC_KEY` in `src-tauri/src/scenery/commands.rs`, as `Some("...")`. The app trusts no list until a release of the app carries that key.

While `PUBLIC_KEY` is `None`, the script only warns and still publishes. Once it is set, a signing key that does not match it is refused.

## Publish

The script publishes what is in the `scenery/{ICAO}/` folders of the working tree, committed or not.

1. `node scripts/scenery/publish.ts check` runs every check, builds and signs the list, and prints what a publication would upload. It uploads nothing.
2. `node scripts/scenery/publish.ts publish` does the same, then asks you to type `publish`. `--yes` skips the question, and is needed where there is no terminal.

The password is asked for on the terminal, or read from `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. When nothing changed, both commands print `nothing to publish` and ask for no password.

`--again <ICAO,...>` uploads the named airports' files again, changed or not. It also lets the script fall back to an older release's list when the newest one does not verify.

Both commands refuse, before anything is uploaded:

- a folder that fails its checks: the airport code and its city in `src-tauri/resources/airports.json`, a valid `manifest.json` for that airport, and only the `.glb` files it uses, each self-contained and within the size limit;
- an airport in the previous list that has no folder any more;
- a manifest whose `version` is not three plain numbers such as `1.0.0`, or is `0.0.0`, which the dev copy uses;
- a repository that is missing or has no commits, or that holds a draft release (the message gives its id and the command that deletes it, to be run only when no other publish is running);
- a newest list that does not verify against the key (the message gives the `--again` command);
- a signed list larger than the app accepts.

`publish` uploads to a draft release, compares the draft's file names and sizes with what it meant to upload, and only then makes it public and latest. It then downloads the list from the `latest` address and each file it uploaded from its public address, and compares them byte for byte.

## When it fails

**Before the release is public**, the script deletes its draft, and no user sees anything. Fix the cause and run `publish` again. The script deletes only a draft it made itself: when it cannot tell, it keeps the draft and says so. If the message says the draft could not be deleted or read, or was kept, or the run was killed, the next run names the leftover draft and the command that deletes it.

**After the release is public**, the script deletes nothing, and the fix is always a new publication.

- A verification failure prints the command to run: `node scripts/scenery/publish.ts publish --again <ICAO,...>`.
- If the message says the release is public, or that it could not be read, or the run was killed, the downloads were not verified. Look at the release on GitHub. If it is public, run `publish --again` with the airports it changed, which uploads and verifies them again.

## Never

- **Never replace or remove a file of a published release.** Lists name files by release, size and checksum. Publish again instead.
- **Never delete a published release.** Later lists still point to the files of airports that have not changed since.
- **Never lose the private key or its password.** The app trusts that one key. A lost key means an app release with a new public key and a new list name, changed in both the app and the script, and publications signed with the new key.
