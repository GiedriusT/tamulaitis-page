# Extended markdown syntax

This document describes extended syntax that is available when writing MD files for project articles. If you are looking how the whole Remark system is set up check section about [Remark ecosystem set up](../src/remark-plugins/README.md).

Table of contents:
- [YouTube embeds](#youtube-embeds)
  - [Support for custom aspect ratios (`#aspect_W_H`)](#support-for-custom-aspect-ratios-aspect_w_h)
- [Spotify embeds](#spotify-embeds)
- [GitHub code embeds](#github-code-embeds)
- [Images](#images)
  - [`#full-width`](#full-width)
  - [`#padding-on-mobile`](#padding-on-mobile)
  - [`#animated-frames-*`](#animated-frames-)
  - [`#spin-on-scroll` (NOT IMPLEMENTED YET)](#spin-on-scroll-not-implemented-yet)
  - [`#floating`](#floating)
- [Image galleries](#image-galleries)
  - [Interactive GIF galleries](#interactive-gif-galleries)
- [Article title](#article-title)
- [Article version](#article-version)


## YouTube embeds

Logic in: [remarkYoutubeEmbed.ts](../src/remark-plugins/remarkYoutubeEmbed.ts)

YouTube links that are wrapped by empty lines will be automatically converted to embeds. Also, if it's a YouTube link with an image instead of text, it would be completely removed as we only need them for displaying in GitHub so there is some thumbnail to the video. You should always use the text version of the link right after the image link, like:

```markdown

[![Watch Dialrhea in action](https://img.youtube.com/vi/R2ZWpkTSonE/0.jpg)](https://www.youtube.com/watch?v=R2ZWpkTSonE)

[Watch Dialrhea in action](https://www.youtube.com/watch?v=R2ZWpkTSonE)

```

This way YouTube links look nice inside GitHub, but also get converted to single embed on the website.


### Support for custom aspect ratios (`#aspect_W_H`)

By default all videos will be embedded as 16:9 aspect ratio, it is however possible to specify a custom aspect ratio by adding a `#aspect_W_H` hash to the end of the url. For example to show 4:3 aspect ratio video you would use:

```markdown

[![Watch original Kamchatka EP promotional video](https://img.youtube.com/vi/Xfbk_47v_1w/0.jpg)](https://www.youtube.com/watch?v=Xfbk_47v_1w)

[Watch original Kamchatka EP promotional video](https://www.youtube.com/watch?v=Xfbk_47v_1w#aspect_4_3)

```


## Spotify embeds
Logic in: [remarkSpotifyEmbed.ts](../src/remark-plugins/remarkSpotifyEmbed.ts)

Spotify links that are wrapped in empty lines would automatically be converted to embeds. Example:

```markdown

[Listen to Kamchatka EP on Spotify](https://open.spotify.com/album/3MFM6vUUTnfpY3vG2Wu7vI)

```


## GitHub code embeds
Logic in: [remarkCodeblock.ts](../src/remark-plugins/remarkCodeblock.ts)

If `#embed` is added to the URL of the linked source file on GitHub, code will be fetched from GitHub and displayed in nice scrollable area with syntax highlighting.

```markdown
[Check out code for Dialrhea in GitHub](https://github.com/GiedriusT/dialrhea/blob/master/Dialrhea.ino#embed)

```

Under the hood links are also transformed into compatible alternatives, therefore you can copy paste direct GitHub links and the raw source code will be loaded. Configurations with supported formats and other details can be found [in remarkCodeblock.config.ts](../src/remark-plugins/remarkCodeblock.config.ts).



## Images
Logic in: [remarkImage.ts](../src/remark-plugins/remarkImage.ts)

Images will be converted to corresponding HTML tags the standard way.

```markdown

![Bembis Bembio Motina logo](https://tamulaitis.lt/images/bembis-bembio-motina/bembis-bembio-motina-logo-strip.webp)

```

Additionally there is support for flags that can be added after `#` sign in the URL of the image. They allow having more formatting options. You can also combine multiple flags by separating them with `,`. Currently following flags are supported:


### `#full-width`

Makes image span full width on desktop screens.

```markdown

![Bembis Bembio Motina logo](https://tamulaitis.lt/images/bembis-bembio-motina/bembis-bembio-motina-logo-strip.webp#full-width)

```


### `#padding-on-mobile`

Adds horizontal padding on mobile screens (so element does not touch the ends of the screen).

```markdown

![Bembis Bembio Motina logo](https://tamulaitis.lt/images/bembis-bembio-motina/bembis-bembio-motina-logo-strip.webp#padding-on-mobile)

```

### `#animated-frames-*`

Treats image as a strip of frames placed next to one another and animates them. Currently supports:
- `#animated-frames-8` - 8 frame strip
- `#animated-frames-4` 4 frame strip

It also supports several flags allowing to fine tune the animation:
- `reversed` - animates frames in reversed order (e.g. `#animated-frames-8-reversed`)
- `Xs` or `X.YYs` - custom duration for the animation (e.g. `#animated-frames-8-3s`, `#animated-frames-8-5.5s`)

Flags can be combined, putting dash between them, like `#animated-frames-8-reversed-5s`.

```markdown

![WaveTwisters VR character frames](https://tamulaitis.lt/images/wavetwisters-vr/honey-side-walk-8.webp#animated-frames-8)

![WaveTwisters VR character frames](https://tamulaitis.lt/images/wavetwisters-vr/honey-side-walk-8.webp#animated-frames-8-reversed-5s)

```


### `#spin-on-scroll` (NOT IMPLEMENTED YET)

Spins image around it's center as the page scrolls.

```markdown

![Kamchatka Vinyl](https://tamulaitis.lt/images/kamchatka-vinyl/garo-kamchatka-ep-vinyl.webp#spin-on-scroll)

```


### `#floating`

Moves the element slightly creating floating effect.

```markdown

![Skraidantis Radijas logo](https://tamulaitis.lt/images/skraidantis-radijas/skraidantis-radijas-logo.webp#floating)

```


## Image galleries
Logic in: [remarkImageGallery.ts](../src/remark-plugins/remarkImageGallery.ts)

A series of images wrapped in empty lines would be treated as gallery and converted into grid of images. Example:

```markdown

![Kamchatka Vinyl](https://tamulaitis.lt/images/kamchatka-vinyl/garo-kamchatka-ep-vinyl-horizontal.jpg)
![Kamchatka Vinyl](https://tamulaitis.lt/images/kamchatka-vinyl/garo-kamchatka-ep-vinyl-horizontal.jpg)
![Kamchatka Vinyl](https://tamulaitis.lt/images/kamchatka-vinyl/garo-kamchatka-ep-vinyl-horizontal.jpg)
![Kamchatka Vinyl](https://tamulaitis.lt/images/kamchatka-vinyl/garo-kamchatka-ep-vinyl-horizontal.jpg)

```

Image galleries also support all flags defined in [Images section](#images).

### Interactive GIF galleries

Append `#gif-gallery` to the first URL in a group of consecutive GIFs. Keep all the images in one paragraph, with no blank lines between them. An unmarked group keeps the ordinary grid layout.

```markdown
![Fulgeance: Mondayjazz Logo](https://tamulaitis.lt/images/mondayjazz/fulgeance/fulgeance-mondayjazz-logo.gif#gif-gallery)
![Fulgeance: Rotating Akai](https://tamulaitis.lt/images/mondayjazz/fulgeance/akai-rotating.gif)
![Fulgeance: Overlaping Squares](https://tamulaitis.lt/images/mondayjazz/fulgeance/overlaping-squares.gif)
![Fulgeance: Rotating Akai Surreal](https://tamulaitis.lt/images/mondayjazz/fulgeance/akai-surreal.gif)
```

Give each visual distinctive alt text. The preview generator uses it to name the first-frame WebP in `public/gif-previews/`. After adding or renaming visuals, run `npm run gif-to-webp` with ImageMagick installed and include the previews with the article. The build checks that each required preview exists.

The gallery displays one to three animations according to its width. Click a thumbnail to replace the least recently changed slot. Keys **1–9** control the visible gallery closest to the centre of the screen. Selecting a playing clip again restarts it in place without changing the rotation. Tap repeatedly to retrigger it on the beat. Holding a key does not repeat.

The browser downloads each playing GIF once and reuses its bytes for retriggers. Use same-origin URLs under `/images/` or an external host that permits cross-origin fetches.

Use the expand button on a clip to show it fullscreen. Keys **1–9** switch or retrigger the fullscreen clip. The bottom 30% of the screen is an invisible row of equal-width triggers, one per thumbnail from left to right. Touch or click to trigger a clip immediately. Tap the same spot repeatedly to restart it on the beat.

Move the pointer or tap above the trigger row to reveal the close button. Press **Escape** or use the close button to return to the original lineup and rotation.

Animations unload offscreen and resume with the same selection. With reduced motion enabled, the gallery stays static until you select a thumbnail, expand a clip or press a number key.


## Article title
Logic in: [remarkArticleTitle.ts](../src/remark-plugins/remarkArticleTitle.ts)

Any first level heading in the article will be treated as full article title which is in form of `{title} - {subtitle}` and therefore will be split into separate elements so they can be styled individually.


## Article version
Logic in: [remarkArticleVersion.ts](../src/remark-plugins/remarkArticleVersion.ts)

If first sentence of the last paragraph of the article contains version number (in form of `vX.Y` or `vX.Y.Z`) and the word `article` after it, it will be treated as the version of the article and special formatting will be applied. We use article versions for all unfinished articles, it goes in a form of: `This is v0.7 of this article. Coming soon: few highlights about what will be added.`
