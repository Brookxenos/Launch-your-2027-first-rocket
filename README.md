# New Year Rocket Launch 2027

An interactive, mobile-responsive New Year 2027 web experience built with Vite, SVG, Canvas 2D, WebGL, and Web Audio.

Visitors unlock the night sky through a mechanical keyboard passcode gate (`2027` + `Enter`), strike a match to light a rocket fuse, watch the firework burst transform `2026` into `2027`, see **“Happy New Year”** bloom into glowing 5-petal flowers, and send personalized New Year wishes using the built-in Wish Board.

## Features

- **2027 Mechanical Keyboard Passcode Gate** — Enter `2027` (using the on-screen keys or your physical keyboard) and press **Enter** to unlock the celebration with tactile sound effects and sparks.
- **Interactive Match & Rocket Launch** — Drag the match out of the `xenos_ol` matchbox (or tap/click to auto-strike) to light the fuse and launch the rocket across the starry midnight skyline.
- **WebGL Flower Greeting** — **“Happy New Year”** (along with custom recipient and sender names) renders as gently rotating, luminous 5-petal flowers in WebGL with interactive pointer scattering.
- **Wish Board & Shareable Links** — Write a custom wish (up to 90 characters), pick from quick-wish chips, copy or share the link via the native mobile share sheet, and display incoming wishes above the board and floating in the sky.
- **Layered Rose Blossom Shortcut** — A floating, animated crimson-blush rose blossom links directly to [`@xenos_io`](https://t.me/xenos_ol) on Telegram with a burst of sparkles on click.
- **Synthesized Audio** — Pyrotechnic cues (**Zipper**, **Crackle**, **Salute**), cinematic cues (**Whoosh & Boom**, **Fireworks Atmo**), match strike, fuse sizzle, key clicks, and *Auld Lang Syne* generated in code via Web Audio (with a mute toggle and no external audio files).
- **Mobile Responsive & Accessible** — Tuned for narrow phones, tablets, and short landscape viewports with safe-area inset support, swipeable wish chips, iOS zoom-safe input sizing, scrollable overlays, screen-reader announcements, and `prefers-reduced-motion` support.

## URL Parameters

Customize any greeting or wish directly through query parameters:

| Parameter | Max Length | Description |
| :--- | :--- | :--- |
| `name` | 20 chars | Recipient's name displayed in the sky greeting |
| `from` | 20 chars | Sender's name shown below the greeting |
| `wish` | 90 chars | Custom New Year wish shown below the flower text and inside the Wish Board |

Example:

```text
https://your-domain.com/?name=Maya&from=Alex&wish=May+2027+bring+endless+joy+and+big+wins!
```

## Getting Started

### Prerequisites

- Node.js 18+

### Install & Run

```bash
npm install
npm run dev
```

The app runs at `http://localhost:3000`.

### Build for Production

```bash
npm run build
npm run preview
```

### Type Check

```bash
npm run lint
```

## Project Structure

```text
├── index.html          # Markup, keyboard gate, city & matchbox SVGs, rose link, Wish Board
├── src/
│   ├── main.tsx        # Entry module loading styles and interactive app logic
│   ├── App.tsx         # Root React component stub
│   ├── index.css       # Theme palette, animations, glass Wish Board & responsive styles
│   └── original.js     # Passcode gate, physics, Canvas 2D FX, WebGL flower shader, Web Audio & Wish Board
├── public/             # Static assets
├── package.json        # Scripts and dependencies
└── vite.config.ts      # Vite configuration
```

## Links

- Telegram: [@xenos_io](https://t.me/xenos_ol)
