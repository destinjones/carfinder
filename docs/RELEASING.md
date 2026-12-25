# Releasing

A version tag publishes: `.github/workflows/release.yml` checks the build, writes the GitHub release from
`CHANGELOG.md`, attaches the dataset as a zip and uploads it to Kaggle and Hugging Face.

## Each release
1. `node tools/release.mjs prepare 1.5.0 && node src/build.js && node --test`, then merge that to `main`.
2. Tag the merged commit: `git tag v1.5.0 && git push origin v1.5.0` (or create the release with a new tag on GitHub).
3. Watch the run under Actions, then check the release, the two datasets and the new version on Zenodo.

To rehearse, use Actions → Release → Run workflow on a branch: nothing is published, and the `release` artifact holds
the dataset exactly as it would be uploaded.

## One-time setup
An upload is skipped until its variable exists, so the tag works before either account does.
Variables and secrets are under the repository's Settings → Secrets and variables → Actions.

### Hugging Face (no secret)
1. Make an account at huggingface.co and create a **dataset** repository, for example `yourname/carfinder`.
2. In that dataset's Settings → Trusted Publishers, add GitHub Actions with `repository` = `destinjones/carfinder`
   and `workflow` = `release.yml`.
3. In GitHub add the **variable** `HF_DATASET` = `yourname/carfinder`.

### Kaggle
1. Make an account at kaggle.com (Kaggle asks for phone verification for some features).
2. On kaggle.com/settings/api choose "Generate New Token".
3. In GitHub add the **secret** `KAGGLE_API_TOKEN` (the token) and the **variable** `KAGGLE_DATASET` =
   `yourkaggleusername/carfinder-vehicle-prices`.
4. The first release creates the dataset as **private**. Look it over on Kaggle, then make it public.

Put tokens only into GitHub's secret box, never into a file, an issue or a chat.
