# Publishing official scenery

Official scenery is published as releases of `leftos/towercab-3d-scenery`, apart from app releases, by `scripts/scenery/publish.ts`. Each airport has its own release per version, tagged `{ICAO}-v{version}` (`KOAK-v1.0.0`), which holds that airport's files.

The signed list `scenery-1.txt` has a release of its own, `list-{N}`, and names each airport's version and files, and its tower cab (`"cab": {}`, or `"cab": { "author": … }` when the manifest's cab names one; no key without a cab). An airport already published gains this only when its [version](#versions) is raised.

The list can also name the airports' [lakes and rivers](#lakes-and-rivers), which have releases of their own, `water-{N}`.

Only list releases are marked latest, so the repository's Latest badge shows the scenery list. What the app accepts in a list is in [scenery-and-cab.md](architecture/scenery-and-cab.md), "Official Scenery Store".

The script needs `gh` signed in with write access to that repository, and `pnpm install` done, since it signs with the Tauri CLI.

## Set up once

1. Create the repository with a first commit: `gh repo create leftos/towercab-3d-scenery --public --add-readme`. In its settings, turn on release immutability, so that a published release's files and tag cannot be changed.
2. Make the signing key pair, and give a password when asked: `pnpm tauri signer generate -w <path>`. The script looks for the private key at `~/.tauri/towercab-3d-scenery.key`, with the public key beside it as `.key.pub`.

   To keep it elsewhere, set `TC3D_SCENERY_KEY` to the private key's path.
3. Back up both halves of the key and the password, privately and outside the repository.
4. Run `node scripts/scenery/publish.ts public-key`, and put the line it prints into `PUBLIC_KEY` in `src-tauri/src/scenery/commands.rs`, as `Some("...")`. The app trusts no list until a release of the app carries that key.

While `PUBLIC_KEY` is `None`, the script only warns and still publishes. Once it is set, a signing key that does not match it is refused.

## Versions

An airport's version is the `version` in its `scenery/{ICAO}/manifest.json`, three plain numbers such as `1.0.0`. Raise it with every change to the airport's files, the manifest included (a model script's install never lowers it: the higher of the manifest's version and the script's stands):

- the last number for a correction;
- the middle number for a new or rebuilt building;
- the first number for a new look of the whole airport.

The card picture is one of the airport's files, so a new picture needs a raised version too.

One airport whose files changed without a raised version stops the whole publication. A change of only an airport's name, which is its city in `airports.json`, needs no new version: the new list carries it.

## The card picture

Each airport has a picture for its card in the app's scenery screen, `scenery/{ICAO}/card.webp`. It is uploaded with the airport's release, and the list gives its size and SHA-256 apart from the airport's files. The app downloads it on its own, without the scenery.

The picture must be a WebP file of exactly 640 by 360 pixels and at most 150 KB (153,600 bytes). The script reads the format and the size from the file's header, and refuses an airport whose picture is missing or breaks a rule, saying what is wrong.

Take it from the app: set the camera on the airport's scenery buildings, take a still, crop it to 16:9, scale it to 640 by 360 and convert it to WebP. How to take a still is in [DRIVING_CONVENTIONS.md](DRIVING_CONVENTIONS.md).

## Lakes and rivers

`check` and `publish` take `--water <folder>`, the output folder of `scripts/shipping/data-generation/build-water.py`: its `index.json` and the `water-{ICAO}.json.gz` files it names. The app's host fetches and serves them ([scenery-and-cab.md](architecture/scenery-and-cab.md#lakes-and-rivers-on-the-host)), and its pages draw the selected airport's as water.

The airports' files are joined, by code, into one archive, `water.bin`, in the release `water-{N}`. The list's `water` section gives that `release`, the files' `format`, the archive's `size` and `sha256`, and for each airport its `code`, `offset`, `size` and `sha256`, so that one airport can be read by a byte range.

Without `--water`, the new list keeps the `water` section of the previous one. With it, an archive that the previous list already names, in a release that is still public, makes no new release.

## Publish

The script publishes what is in the `scenery/{ICAO}/` folders of the working tree, committed or not.

1. `node scripts/scenery/publish.ts check` runs every check, builds and signs the list, and prints what a publication would upload. It uploads nothing.
2. `node scripts/scenery/publish.ts publish` does the same, then asks you to type `publish`. `--yes` skips the question, and is needed where there is no terminal.

The password is asked for on the terminal, or read from `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. When nothing changed, both commands print `nothing to publish` and ask for no password.

Node can also load the password from a private file outside the repository: `node --env-file={file} scripts/scenery/publish.ts publish`, the file holding `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. That file is not the repo's `.env`, because the app's installer signing uses the same name for another key.

The summary starts `list {N}: ... airport(s) to publish, ... file(s) to upload, list ... bytes`, then has one line for each changed airport: `new {version}` or `{old} -> {new}` with its number of files, or `name only`.

With `--water`, a last line says `water {N}: ... airports, ... bytes` or `water: unchanged`. The archive counts as one file to upload.

An airport marked `already public` has a release with exactly these files, for example from a run that stopped partway. Its files are checked and not uploaded again. A water line that ends `already public` means the same of a `water-{N}` release that holds this archive.

A warning that a release `is public but not in the list` names a version higher than the one the new list gives that airport. It does not stop the publication.

Two other warnings do not stop it either. Without `--water`, one says that a `water-{N}` is public but not in the list. With it, one names airports that the previous list's water has and the new files lack.

`check` also reads the `latest` address and compares it with the newest list. When it stays different, `check` warns, gives the command that makes a new list, and exits with a failure.

`--again` takes no airport codes. It publishes a new list even when nothing changed, and lets the script fall back to an older list when the newest one does not verify, saying which it uses. It uploads no airport release that is already public. The water follows `--water` as without `--again`: without it, the `water` section of the list the script reads is kept.

Both commands refuse, before anything is uploaded:

- a folder that fails its checks: the airport code and its city in `src-tauri/resources/airports.json`, a valid `manifest.json` for that airport, only the `.glb` files it uses, each self-contained and within the size limit, and a right `card.webp`;
- an airport in the previous list that has no folder any more;
- a manifest whose `version` is not three plain numbers, or is `0.0.0`, which the dev copy uses;
- an airport whose files changed with the same version (`changed since {version}; raise its version`), or whose version is lower than the published one;
- an airport whose new tag is already public with other files, or is used by a tag without a release: raise its version;
- an unchanged airport whose release is not published: raise its version;
- a repository that is missing or has no commits, or that holds a draft release (the message gives its id and the command that deletes it, to be run only when no other publish is running);
- a newest list that does not verify against the key (the message gives the `--again` command);
- a signing key that does not match `PUBLIC_KEY`, or a signed list larger than the app accepts;
- a `--water` folder whose `index.json` cannot be read or names no airports, with a named file that is missing or differs from its size or SHA-256, or with a `water-*.json.gz` it does not name;
- without `--water`, a previous list whose water release is no longer public: publish the water again with `--water <folder>`.

If a public release it has to compare cannot be downloaded, nothing is published: run the command again.

`publish` releases each changed airport first, one at a time, then new water, and the list last. Each release is uploaded as a draft, its file names and sizes are compared with what was meant, and only then is it made public. The script then downloads each file from its public address and compares it byte for byte.

For the list it also waits for the `latest` address to give it, for up to five minutes; when the first answer is not that list, it prints `waiting for GitHub's latest address; this can take a few minutes`. It ends with `published list {N}: ... airport(s) published, ... file(s) uploaded`.

## When it fails

Users see airports only through the list, so a run that stops before the list is public changes nothing for them. The message then says `the list was not published`, after saying which airport and water releases are already public.

The script deletes only a draft it made itself. When it cannot tell, it keeps the draft and says so. If a draft could not be deleted or read, or was kept, or the run was killed, the next run names the leftover draft and the command that deletes it.

- **The message says to run `publish` again** (or `publish --again`): fix the cause and run it, with `--water <folder>` when the message has `--water`. Releases that are already public with the same files are not uploaded again.
- **`another publication published list {N} meanwhile`:** run `publish` again, with `--water <folder>` if the run had it.
- **An airport's release `is public, but what was published does not match`:** raise that airport's version and publish again. Its public release cannot be changed.
- **A water release `is public, but what was published does not match`:** run `publish` again with `--water <folder>`, which makes the next number.
- **The list's release `is public, but what was published does not match`:** apps keep the list they already have. Run `node scripts/scenery/publish.ts publish --again`, adding `--water <folder>` if the run published new water.
- **`users may already see list {N}`:** run `node scripts/scenery/publish.ts check`, which reads the newest list and the `latest` address.
- **`list {N} is public and correct, but the latest address still answers something else`:** run `check` later. If it stays wrong, run `publish --again`.
- **The run was killed:** run `check`, then `publish`, both with `--water <folder>` if the run had it.

A warning that a temporary folder could not be removed does not fail the run.

## Never

- **Never delete a published release or its tag.** The list points to the releases of airports that have not changed since, and to its water release. Release immutability already stops a published release's files and tag from being changed: publish a higher version instead.
- **Never lose the private key or its password.** The app trusts that one key. A lost key means an app release with a new public key and a new list name, changed in both the app and the script, and publications signed with the new key.
