# Hangeul.soy

A browser-based quiz for reading Korean syllables. Start with the 2,350 common syllables, practice 399 syllables without a final consonant, or explore all 11,172 modern Hangeul syllables. **Customize letters** narrows any of these sets to the consonant and vowel groups you select.

The entire website lives in [docs](docs/). It uses HTML, CSS, native JavaScript modules, SVG illustrations and local fonts. No build, package installation, application server, database, API key or account is required to play. The browser generates questions, checks answers and calculates scores. Settings and cumulative statistics are stored in local storage when available. Clearing site data resets them. A reload ends the current round.

## Update the live site

[Play Hangeul.soy](https://iangow.github.io/hangeul-soy/)

Push changes to `master` in `iangow/hangeul-soy`. The [Publish quiz workflow](.github/workflows/pages.yml) publishes the contents of `docs/` at the root of `gh-pages` and checks that GitHub Pages starts a build. Edit the files in `docs/` on `master`. The workflow replaces the published files on the next update.

Keep GitHub Pages set to **Deploy from a branch → gh-pages → / (root)** for this repository. The workflow uses GitHub’s built-in token. If GitHub has not queued a build for the published commit, the workflow requests one.

[GitHub Actions](https://github.com/iangow/hangeul-soy/actions) shows the publish job followed by the Pages build and deployment. To retry a deployment, run **Publish quiz** manually on `master`.

## Sound review pilot

The public `review/` page opens in Korean with an English switch. The main quiz is unchanged. Compare asks a speaker to judge 43 candidate pairs in their own speech. Listen presents both members of each pair in separate trials, with the intended syllable hidden. A speaker can flag ambiguous prompts and suggest other pairs. Learner difficulty still needs testing with learners.

Open [Listen](https://iangow.github.io/hangeul-soy/review/#listen) to start directly with audio. Listen and Try quiz need a Korean speech synthesis voice. Google is preferred when available, and a manual selection is remembered in this browser. Playing a voice marked online may send the prompted syllable to a speech provider. Compare and optional microphone recording work independently. A secure connection or localhost is needed for recording.

Listen saves separate responses for each trial and voice. Choose the syllable you hear and rate its pronunciation for practice. Optionally rate how synthetic the voice sounds. For example, a syllable can be pronounced well in a clearly synthetic voice. The progress indicator covers the selected voice. Exports include all voices in `listening.csv`, with the original `quality` column for older responses and separate `pronunciation` and `voice_sound` columns for new ones.

Responses and saved takes stay in the same browser. Choose **Export → Download ZIP** to share even a partial review. Recordings are excluded by default. Keep shared files private and obtain separate permission before publishing anyone's voice. The archive contains a guide, CSV tables, JSON and any included clips. Use the latest export per review ID. ZIP creation uses a local copy of [fflate 0.8.4](docs/review/lib/fflate-LICENSE.txt).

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
