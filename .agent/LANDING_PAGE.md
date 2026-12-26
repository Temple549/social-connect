# Start page

- Rebuilt on 2026-12-26 at the owner's request, after the video "Claude Code Tutorial: Build Stunning Websites Like a PRO" (Zinho Automates). It replaces the page of 2026-09-30.
- Files: `frontend/app/page.tsx`, `frontend/components/landing/`, colours in `BRAND` in `frontend/theme/colors.ts`

## One goal

The visitor makes an account. Every link leads there, or to signing in.

## What came from the video, and what did not

| From the video | Here |
|---|---|
| Decide what it is, for whom, and one goal first | Small businesses and creators; make an account |
| Work from real references | The mobile app's own waves, colours and headings (Outfit), not other people's sites |
| Turn the main product into something to try | A post is written and appears on Facebook and Instagram; nothing is sent |
| Room around things, no grid of equal cards | One picture, one week, one conversation, one chart |
| Bring the product to life, smoothly | Everything moves for a reason; see below |
| Trust next to the button | "No card needed", and what we never see |
| Check the phone | 320 to 1920 pixels, light and dark |

Left out: 3D models, further pages, testimonials (there are none yet, and none are invented), hosting.

## Movement

Asked for by the owner on 2026-12-26: the first version stood too still.

| What | Shows |
|---|---|
| The waves flow, at the top and at the end | The name |
| The window writes, chooses a day and schedules, over and over, until it is touched | What the product does |
| A post is dragged to the next day and back, as long as somebody looks | The calendar |
| Three dots, then an answer | Comments |
| Numbers count, bars grow, sections glide in | Results |

- Styles in `frontend/app/landing.css`, behaviour in `frontend/components/landing/motion.tsx`. No library.
- Only position, size and transparency change. Move a box, never an `<svg>` itself: the browser then hands it to the graphics chip. Measured with a processor slowed down six times: 60 pictures a second.
- Nothing moves off screen. People who switched movement off in their system see the finished page, and so does everybody without scripts.
- Text stands on the waves. After changing sizes, check that no bright wave flows behind it. The lowest contrast is 4.84, in 14 positions and 10 widths.

## Rules

- Say only what the app does. The limit for videos comes from the contract.
- The bakery is an example, and the page says so.
- On the dark blue use `brand-paper` and `brand-mist`. `bg-white` turns dark in dark mode.
- Terms, privacy and deletion get their links in the footer in part 3 of the launch.
- "Free" and "No card needed" are true as long as there is no payment.
