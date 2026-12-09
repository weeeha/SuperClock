# Art Loop starter set: sources and licences

2026-12-09. Five free stock clips, turned into square loops for the Art Loop face (`public/art-loops/`). Pick one by setting the face's `src` option, for example `/art-loops/ink.mp4`. The default is still `interference.mp4`, the ffmpeg-made placeholder.

| File | Source clip | Site | Source file | Loop | Hands readable |
|---|---|---|---|---|---|
| `ink.mp4` | [Ink swirling in blue tones underwater](https://mixkit.co/free-stock-video/ink-swirling-in-blue-tones-underwater-229/) (by edgarfernandez) | Mixkit | 1920 x 1080, 20 s | 12 s, 847 KB | yes |
| `smoke.mp4` | [Grey and yellow smoke mixing in liquid](https://mixkit.co/free-stock-video/a-continuous-mix-of-grey-and-yellow-smoke-mix-together-99920/) | Mixkit | 1920 x 1080, first 16 s of 28 s | 12 s, 2.6 MB | weak: light background, orange second hand blends into the smoke |
| `marble.mp4` | [Psychedelic marble liquid motion](https://mixkit.co/free-stock-video/psychedelic-marble-liquid-motion-101735/) | Mixkit | **1280 x 720** (the 1080 link would not resolve), 13.5 s | 11.5 s, 685 KB | yes; upscaled, so softer |
| `ice-swirl.mp4` | [Swirl in water after an ice fell, slow motion](https://mixkit.co/free-stock-video/swirl-in-water-after-an-ice-fell-in-slow-motion-51944/) | Mixkit | 1920 x 1080, 14.5 s | 12 s, 4.2 MB | weak: light background |
| `gradient.mp4` | [Gradient animated background](https://pixabay.com/videos/gradientvideo-animatedbackground-306344/) (by vbharathan, marked AI-generated) | Pixabay | 1920 x 1080, 15 s | 13 s, 1.0 MB | white hands yes, orange second hand lost; loud neon colours |

## How each loop was made

Centre square crop of the source, scaled to 1080 x 1080, H.264 CRF 28, no audio. To loop without a jump, each plays from second 2 to the end of the used span and cross-fades its last 2 s into the clip's first 2 s, so the final frame hands back to the first. Measured: the SSIM between the last and first frame is within 0.01 to 0.03 of a normal frame-to-frame step for all five (no visible seam). The script lives in the session scratchpad only; the recipe above is enough to redo it.

## Licences (not fully read)

- **Mixkit:** each clip page says free for commercial and personal use under the Mixkit Stock Video Free License. The licence text itself did not load, so attribution and redistribution terms are unread. Two darker clips (grey smoke on black, liquid metal) were skipped because their free versions are "personal use only".
- **Pixabay:** the [licence summary](https://pixabay.com/service/license-summary/) allows commercial use without attribution, but forbids selling or distributing content "on a Standalone basis".
- Fine on Nick's own fleet. If SuperClock ships these files as part of a product, both licences need a full read first.
