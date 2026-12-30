# Code signing policy

**Today, the MaxyEngine installers are not signed.** Windows shows "Unknown publisher". We applied to the [SignPath Foundation](https://signpath.org), which signs open source projects for free, on December 30, 2026. We are waiting for an answer. This page will say so when signed files exist.

## How a release is built

- Every file we publish is built by GitHub Actions from this repository: [build.yml](.github/workflows/build.yml).
- Kroma2D Studio is built from its [public source](https://github.com/luciencard/kroma2d-studio) at the commit written in `kroma2d/SOURCE.json`.
- The native engine (`maxy-natif.exe`, `maxy_rendu.dll`) is built from `natif/`.
- Libraries by other authors are listed in [LICENCES-TIERS.md](LICENCES-TIERS.md). We do not sign them as ours.

## Team roles

- Committers and reviewers: [luciencard](https://github.com/luciencard)
- Approvers: [luciencard](https://github.com/luciencard)

Changes proposed by other people are reviewed before they are merged. Each release is approved by hand.

## Privacy

MaxyEngine has no account, no advertising and no usage tracking. It contacts the internet for these reasons only:

- GitHub, to read the number of the latest version and the list of packs in the Store;
- the sites that host packs, compilers and export tools, when you download them;
- the services you connect yourself, such as an AI assistant or a publishing service, with what you send to them.

Your projects stay on your computer unless you publish or send them.

## Uninstall

Windows: Settings, Apps, MaxyEngine, Uninstall. macOS: move the application to the Trash. Linux: remove the package or delete the AppImage.
