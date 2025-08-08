## Spatial Dashboard (Next.js + Leaflet)

An interactive spatial-temporal dashboard built with Next.js 14, Tailwind CSS, and Leaflet. Draw polygons on a map, fetch time-based weather data (Open‑Meteo), and visualize with flexible timeline controls and color rules.

### Features
- **Interactive map**: Draw polygons with unlimited points (min 3), Undo/Finish toolbar, tooltips, and visibility toggles.
- **Time controls**: Single or range mode, autoplay with speeds, loop, and step controls.
- **Weather data**: Fetches hourly temperature averages from Open‑Meteo for each polygon’s centroid within the selected time window.
- **Theming/UI**: Tailwind CSS, shadcn/ui components, next-themes dark mode, Geist fonts.

### Tech Stack
- **App**: Next.js 14 (App Router), React 18
- **UI**: Tailwind CSS, shadcn/ui, lucide-react, next-themes, Geist fonts
- **Map**: Leaflet (loaded via CDN)
- **Data**: Open‑Meteo API

## Getting Started

### Prerequisites
- Node.js 18.17+ (or 20 LTS recommended)
- pnpm (recommended)

### Install
```bash
pnpm install
```

### Development
```bash
pnpm dev
```
Visit `http://localhost:3000`.

### Lint
```bash
pnpm lint
```

### Build
```bash
pnpm build
pnpm start
```

## Project Structure
- `app/`
  - `layout.tsx`: Root layout, Next fonts wired without inline styles.
  - `page.tsx`: Entry page that renders the dashboard.
  - `globals.css`: Design tokens and base styles.
- `components/`
  - `interactive-map.tsx`: Leaflet map (client-only), polygon drawing, toolbar, and rendering.
  - `theme-provider.tsx`: Theme (light/dark/system) provider.
  - `ui/`: shadcn/ui primitives.
- `hooks/`: Reusable React hooks.
- `lib/`
  - `open-meteo.ts`: Fetch average temperature and compute polygon centroid.
- `styles/`: Additional global styles (if any).
- `dashboard.tsx`: Main dashboard with timeline, map wiring, sidebar controls, and data fetching.

## Usage

### Draw polygons
- Click “Draw Polygon” and then click on the map to add points.
- Use the in-map toolbar: **Undo** to remove last point, **Finish** to complete the polygon.
- Keyboard: **Enter** to finish, **Esc** to cancel.
- Minimum 3 points; no upper limit.

### Polygons panel
- Rename a polygon inline.
- Toggle visibility (eye icon) or delete it (trash icon).
- Each polygon shows: points count, field, visibility, and average temperature once loaded.

### Timeline controls
- Switch between **Single** and **Range** modes.
- Autoplay with speed options (0.5x, 1x, 2x, 4x), loop toggle, and step back/forward.
- In Range mode, select a window size (6/12/24/48 hours).

### Data source
- Uses Open‑Meteo’s hourly `temperature_2m` for the polygon centroid.
- The average is computed on the client filtered to the selected time window.

## Deployment
- Works well on Vercel or any Node host supporting Next.js 14.
- No environment variables required.
- Ensure Node 18.17+ or 20 and run the standard build/start commands.

## Troubleshooting
- **Hydration error (font CSS mismatch)**: This project uses Next Fonts correctly in `app/layout.tsx` (no inline `<style>` injection). If you reintroduce inline styles, you may see a server/client quote mismatch. Remove inline font CSS and apply font classes/variables on `<html>`/`<body>` instead. Clear `.next/` and restart the dev server if needed.
- **Map not loading**: Leaflet is loaded via CDN. Make sure your network allows `https://unpkg.com` and `https://cdnjs.cloudflare.com` (for default marker icons).
- **Open‑Meteo rate limits**: Rapid scrubbing can cause many requests. The code debounces fetches, but if you see gaps, slow the timeline or pause playback.

## Acknowledgements
- [Open‑Meteo](https://open-meteo.com/)
- [Leaflet](https://leafletjs.com/)
- [shadcn/ui](https://ui.shadcn.com/)

## License
MIT


