# cogua.pet core design specs

Source: live CSS on the https://cogua.pet homepage, captured 2026-12-29. Other pages were not checked.
Ready-to-use values are in `tokens.css`. Token names there are simplified, not the site's own.

**Look:** cool silver-grey surfaces, near-black bands, navy accents, one teal for calls to action. Flat, with 6px corners and thin borders instead of shadows.

## Fonts

| Role | Family | Weight |
|---|---|---|
| Headings | Poppins | 600 |
| Body, UI, buttons | Lato (Inter fallback) | 400 / 700 |
| Big score numbers | Big Shoulders Display | 300 |
| Accent (one photo caption) | Newsreader | 400 |

`tokens.css` names these fonts but does not load them.

## Type scale

| Style | Size | Line height | Tracking |
|---|---|---|---|
| Display | `clamp(2.375rem, 5.4vw, 4.375rem)` | 1.06 | -0.025em |
| H1 (section titles) | `clamp(1.875rem, 3.7vw, 3rem)` | 1.1 | 0 |
| H2 | `clamp(1.375rem, 2.3vw, 1.8125rem)` | 1.18 | 0 |
| Lede | `clamp(1rem, 1.4vw, 1.1875rem)` | 1.7 | 0 |
| Body | 1rem | 1.65 | 0 |
| Button | 0.9375rem, bold | 1.65 | -0.005em |
| Eyebrow | 0.7rem, bold, uppercase | 1.65 | 0.14em |

## Colors

| Group | Use | Hex |
|---|---|---|
| Surface | Page background | `#E6EAED` |
| Surface | Alternate section | `#DAE0E4` |
| Surface | Card | `#F7F8F9` |
| Surface | Divider | `#D0D7DC` |
| Surface | Card border | `#BFC8CF` |
| Text | Headings | `#151B20` |
| Text | Body | `#252D34` |
| Text | Muted | `#39424A` |
| Dark | Background | `#1E252B` |
| Dark | Raised | `#29323A` |
| Dark | Footer | `#151B20` |
| Dark | Rule | `#3A444D` |
| Dark | Text | `#ECEFF1` |
| Dark | Muted text | `#B9C3CB` |
| Dark | Eyebrow | `#A9BED0` |
| CTA | Default | `#1CC4B9` |
| CTA | Hover | `#14AFA5` |
| CTA | Pressed | `#109F96` |
| CTA | Border | `#0B807A` |
| CTA | Text on teal (dark, not white) | `#0D161B` |
| Accent | Navy | `#213D55` |
| Accent | Navy hover | `#2B4E6C` |
| Accent | Blue-silver | `#8EA4B8` |
| Accent | Blue-silver tint | `#D8E1E8` |
| Accent | Mint highlight on dark | `#B7E2D4` |
| Status | Good | `#1B5B4B` |
| Status | Alert | `#722717` |
| Status | Warning tint | `#F0E1DC` |

## Spacing and layout

- Scale: 4, 8, 12, 16, 24, 32, 48, 64px
- Section padding: `clamp(64px, 10vh, 120px)` top and bottom
- Max width: 1200px container, 760px section headers, 60ch lede text
- Card padding: about 24px
- Button padding: 14px 24px
- Main breakpoints (max-width): 1080, 820, 640, 480px

## Radius, borders and shadow

- Radius: 6px buttons, cards and nav; 4px small tags; 18px a few large panels; 50% avatars
- Borders: 1px on cards, 1.5px on outline buttons
- Shadow: none on cards
- Focus ring: `0 0 0 2px #E6EAED, 0 0 0 4px #0B807A`

## Motion

- Easing: `cubic-bezier(.22, .84, .32, 1)`
- Duration: 0.2-0.35s for most interactions, about 0.9s for scroll reveals
- Card hover: lifts 4px

## Reading the site's own CSS

Some of its token names are misleading: `--cogua-terracotta` is near-black, `--cogua-forest` is navy, and `--cogua-radius-pill` is 6px.
