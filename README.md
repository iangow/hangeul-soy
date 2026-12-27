# Hangeul.soy

A browser-based quiz for reading Korean syllables. Start with the 2,350 common syllables, practice 399 syllables without a final consonant, or explore all 11,172 modern Hangeul syllables. **Customize letters** narrows any of these sets to the consonant and vowel groups you select.

The entire website lives in [docs](docs/). It uses HTML, CSS, native JavaScript modules, SVG illustrations and local fonts. No build, package installation, application server, database, API key or account is required to play. The browser generates questions, checks answers and calculates scores. Settings and cumulative statistics are stored in local storage when available. Clearing site data resets them. A reload ends the current round.

## Update the live site

[Play Hangeul.soy](https://iangow.github.io/hangeul-soy/)

Push changes to `master` in `iangow/hangeul-soy`. The [Publish quiz workflow](.github/workflows/pages.yml) publishes the contents of `docs/` at the root of `gh-pages` and checks that GitHub Pages starts a build. Edit the files in `docs/` on `master`. The workflow replaces the published files on the next update.

Keep GitHub Pages set to **Deploy from a branch → gh-pages → / (root)** for this repository. The workflow uses GitHub’s built-in token. If GitHub has not queued a build for the published commit, the workflow requests one.

[GitHub Actions](https://github.com/iangow/hangeul-soy/actions) shows the publish job followed by the Pages build and deployment. To retry a deployment, run **Publish quiz** manually on `master`.

## Sound review pilot

A full invitation link opens a ten-clip test directly. The plain [Listen](https://iangow.github.io/hangeul-soy/review/) page also supports opening a private review ZIP on the listener’s device. The page uses only the supplied PCM clips. It never substitutes a device voice or sends a file to a server. Each listener hears up to ten clips in a random order. With two sources, they hear the same five targets from both sources with the same competing choices. The intended answers and source labels stay with the organizer.

Rate what you heard, how suitable the pronunciation is for practice, and how natural the voice sounds. An optional question asks how you pronounce the pair yourself. It is saved once per pair, independently of your identification of the audio. You can change that answer when the pair reappears. Unsure is an explicit response. Skipped pairs have no entry.

Choose **Export → Share results** on devices that support sharing ZIP files, or **Export → Download ZIP** at any point. The results ZIP includes responses, comments, play counts, foreground time from playback to save, and an optional session-length rating. It contains no audio. Reopen the same invitation or input file in the same browser to resume. For a second participant use a separate browser profile or clear the review after exporting.

### Preparing a set

Give each source its own private folder with one already prepared 48 kHz mono 16-bit PCM WAV per syllable, named by syllable. From the project root, run the following with Python 3.10+ and Node.js 22+.

```sh
python3 tools/prepare_review.py ../private-output source1=../takes-a source2=../takes-b
```

The organizer keeps `key.csv`. Join it with returned `listening.csv` on `set_id` and `clip_id`. The WAV hash identifies the exact take. The packager creates a new set ID each time, so preserve the matching key. For offline review, the generated `Listening-review.zip` works with the Listen page and the self-contained `Listening-review.html` opens on its own. Both contain the full audio set. Share them only with authorized reviewers. Labels are hidden, but a familiar voice may be recognizable.

### Sending a single test link

For a two-voice set, install the Python `cryptography` package and run the following from the project root.

```sh
python3 tools/create_invitation.py ../private-output/Listening-review.zip
```

This selects five different syllable pairs and both voices for each target. The script writes one AES-256-GCM encrypted file in `docs/review/invitations/` and saves the full link in an `invite-*.txt` file beside the private ZIP. Only the encrypted `.bin` file goes into Git. After deployment, send the full link privately. Other hosts can use `--url` with the HTTPS address of their review directory.

The key follows `#` in the link. The browser uses it locally, and anyone with the full link can play or copy those ten clips. Each listener hears the same clips in randomized order. Results still match the original `key.csv`. Removing the encrypted file from the site stops new loads after deployment, but Git history and copies already shared can persist. Links have no automatic expiry.

Keep original recordings, unencrypted audio, answers, links, keys and participant data outside the repository. The MIT license covers the software. Review recordings are separate and are provided for authorized listening tests only. Obtain permission from each speaker before distributing their voice for any other use.

### Additional recordings

[Record](https://iangow.github.io/hangeul-soy/review/studio.html#record) saves optional microphone recordings in this browser over HTTPS or localhost. Select a numbered item to retake it. Export includes recordings only by explicit selection. This tool can still export responses saved in the original review format. Its separate **Try quiz** demo uses the device’s Korean voice. That voice is never used for blind trials. ZIP support uses a local copy of [fflate](docs/review/lib/fflate-LICENSE.txt).

Before retiring the pilot, give reviewers time to export. Removing `docs/review/` and its tests on `master` takes down the review page on the next deployment.

## Publish a separate copy on GitHub Pages

The workflow above runs only in `iangow/hangeul-soy`. To host your own copy, you can publish directly from `docs/`.

1. Create a public repository on GitHub, or use a repository you control. Public repositories can use Pages on GitHub Free.
2. Upload the extracted project to your publishing branch. Check that the file path in the repository is **docs/index.html**. Keep the rest of the folder together, including the fonts and licenses.
3. In **Settings → Pages → Build and deployment**, choose **Deploy from a branch**.
4. Select the branch containing the files (for example, `main`), choose **/docs**, and click **Save**.
5. Once the deployment finishes, follow **Visit site** on the Pages settings screen. For a repository called `hangeul-soy`, the usual address is `https://YOUR-USERNAME.github.io/hangeul-soy/`.

Subsequent pushes to that branch update the site. All asset links are relative, so the repository name can change. Other static hosts can serve the contents of `docs/` directly. Keep the HTML, JavaScript, fonts and illustrations on the same origin.

[GitHub Pages publishing source documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## Run locally

From the project root, run a static file server, for example with Python 3.

```sh
python3 -m http.server 3000 --bind 127.0.0.1 --directory docs
```

Open [localhost on port 3000](http://127.0.0.1:3000/). The source version uses JavaScript modules, so it needs HTTP. After the page and fonts load, play can continue if the connection drops. Reloading the page may need a connection.

Run the tests with Node.js 22 or newer.

```sh
node --test
```

## How to play

- **Read Hangeul** by choosing a romanization. Use buttons or keys 1–5.
- **Match Hangeul** by choosing the syllable for the romanization.
- **Type the answer** using Latin letters and press Enter.

In **All stages**, each correct answer adds one point. Mistakes subtract one point down to zero. Reach 20 points to advance. **Single stage** keeps the selected exercise running until you end the quiz. After a mistake, check the correction and press Enter or choose **Next**.

The quiz treats syllables in isolation. The first spelling for each letter in [hangeul.js](docs/hangeul.js) supplies the displayed reading. The typing stage also accepts the listed alternatives. The guide in **How to play** shows the primary readings. This is a recognition exercise, so it does not model changes in pronunciation between syllables or word-specific exceptions.

## Project history and credits

This edition modernizes [Arseniy Banayev’s Hangeul.soy](https://github.com/arseniybanayev/hangeul-soy/tree/2a2dd5a1161545ea0e3451a2d1e68a814817dee7) from the `master` branch. It retains the Korean syllable list, letter groups and three-stage format. The project history includes [Antti Pilto’s Kana Quiz 2](https://github.com/arseniybanayev/hangeul-soy/tree/5562995). See the [MIT license](LICENSE).

The static edition replaces the React 16, Webpack, Node Sass and Express setup. [game.js](docs/game.js) uses Unicode decomposition and bounded answer selection so small sets cannot stall the quiz. It distinguishes vowels such as ㅐ and ㅔ and uses isolated final consonant sounds, accepting older spellings for typed answers. [app.js](docs/app.js) controls the interface, progress, shortcuts and local storage.

[Outfit](docs/fonts/outfit-license.txt) and [Noto Sans KR](docs/fonts/noto-sans-kr-license.txt) are distributed under the SIL Open Font License. Keep those notices and [LICENSE.txt](docs/LICENSE.txt) with the site.
