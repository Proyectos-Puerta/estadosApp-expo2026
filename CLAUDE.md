# Puerta 18 - Muestra 26: Real-Time Stand Manager

## Project Context
This is an ultra-lightweight, real-time internal management PWA built for "Muestra 26" at Puerta 18. Its primary goal is to replace walkie-talkies by providing a zero-latency status board for exhibition stands and staff. It is an internal tool, not facing the general public.

## Tech Stack & Architecture
- **Backend:** Node.js, Express, Socket.io.
- **Frontend:** Vanilla HTML, Alpine.js (via CDN), Tailwind CSS (via CDN). No frontend build step is required (no Webpack, Vite, or React).
- **Database:** NONE. We strictly use in-memory RAM storage (a JavaScript array/object) for zero latency. State can optionally be backed up to a local `.json` file using the native `fs` module. Do NOT use Supabase, Firebase, or any external relational database.
- **Infrastructure:** Designed to run locally on a small PC connected to the local WiFi network. Exposed securely via Docker and Cloudflare Tunnels.

## Core Data Structure
Stands have two parallel states:
1. **Traffic Status:** `libre` (cyan), `normal` (yellow), `explotado` (magenta).
2. **Incident (SOS) Status:** Runs parallel to traffic. If `active` is true, a handler (staff name) can be assigned to resolve it.

## Design System & UI Rules
- **Mobile-First:** Interfaces must be usable with one hand. Use massive, easy-to-tap buttons for the Stand View.
- **Typography:** `Poppins` (via Google Fonts).
- **Color Palette (Strict):**
  - Dark Background: `#0a0a0a`
  - P18 Purple: `#490073`
  - P18 Cyan (Libre): `#14DDF1`
  - P18 Yellow (Normal): `#F1D74E`
  - P18 Magenta (Explotado / SOS): `#EF0787`
- **Visual Style:** Cyberpunk/Workshop aesthetic. Use neon glow effects (e.g., `shadow-[0_0_15px_#14DDF1]`) for active states and dark backgrounds with visible borders.

## Agent Instructions (Rules for Claude)
1. **Simplicity First:** Do not over-engineer. Avoid adding unnecessary npm packages.
2. **Real-Time Focus:** Always prioritize Socket.io event efficiency.
3. **No Auth Overkill:** Staff authentication is just a hardcoded 4-digit PIN in the frontend and a requested Name stored in `localStorage`. Do not implement JWT or complex auth flows.
4. **Documentation:** Always update `IMPLEMENTATION_LOG.md` when completing a significant feature or stage.
