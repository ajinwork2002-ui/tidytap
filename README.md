# Tidy Tap

A single-screen Next.js PWA: photograph a messy room, tap an object in the
photo, and get back a short "where this belongs" tip — object identification,
tap-coordinates, and advice generation all happen in **one API call** to
Google's Gemini vision model.

## How it works

1. `app/page.tsx` — the whole UI. Take/choose a photo → tap a point on it →
   the tap is converted to a fraction of image width/height (`x`, `y`, both
   `0.0–1.0`, accounting for the image being letterboxed by `object-fit:
   contain`) → sent with the image (as a base64 data URL) to `/api/tidy`.
2. `app/api/tidy/route.ts` — the backend. One `fetch` to
   `https://generativelanguage.googleapis.com/v1beta/models/<model>:generateContent`
   (Google's Gemini Developer API), passing the image + tap point in a single
   prompt that asks Gemini to (a) identify the object at that point and (b)
   return tidying advice, as raw JSON:
   `{ "object": "...", "destination": "...", "reason": "..." }`. The request
   sets `responseMimeType: "application/json"` so Gemini is constrained to
   emit valid JSON directly.
3. The result renders as a bottom-sheet overlay card. Tap elsewhere in the
   photo to check another object.

## About the "free" Gemini API

Google AI Studio issues API keys with a genuine free tier — no card required
to get started — but the limits are modest and have been tightened over time
(as of writing, `gemini-2.5-flash` is roughly 20 requests/day free per
project; `gemini-2.5-pro` is not free). That's fine for building and testing
this app, but budget for it becoming a paid key if you use this beyond a demo.
Check current limits at https://ai.google.dev/gemini-api/docs/rate-limits
before relying on it. Swapping providers later is a small change: the same
shape of request (image + text in one call, JSON response) works with OpenAI,
Grok, or any other vision-capable chat model — just change the URL, request
body shape, and auth header in `app/api/tidy/route.ts`.

## Setup

```bash
npm install
cp .env.local.example .env.local
# then edit .env.local and paste in your GEMINI_API_KEY
npm run dev
```

Get a free key at https://aistudio.google.com/apikey (sign in with a Google
account, no billing setup required for the free tier).

Open http://localhost:3000. On a phone (for the camera capture to work
naturally), either:
- deploy it (e.g. to Vercel) and open the URL on your phone, or
- run `npm run dev` and open `http://<your-computer's-LAN-IP>:3000` on a phone
  on the same WiFi network (camera capture requires HTTPS on most mobile
  browsers except over `localhost`, so for real device testing, deploying is
  the path of least resistance).

## Prompt-testing before wiring the app

Before trusting the in-app output, test the exact prompt in
`app/api/tidy/route.ts`'s `SYSTEM_PROMPT` against a few sample messy-room
photos in **Google AI Studio** (https://aistudio.google.com):
1. Pick the same model (`gemini-2.5-flash` by default here).
2. Paste the system prompt into the "System instructions" field.
3. Upload a test photo, and in the message ask it to evaluate a specific
   `x`/`y` tap point the same way the app does.
4. Turn on structured/JSON output mode (AI Studio has a toggle for this,
   matching `responseMimeType: "application/json"` used in the route) and
   check the raw output.

What to check for consistent formatting:
- The model returns **only** the JSON object, no leading/trailing prose.
- `object`, `destination`, and `reason` are always present and are strings.
- Advice stays specific ("Return to the utensil drawer, tines up" is better
  than "Put it away").

If the model occasionally wraps the JSON in ```json fences or adds a stray
sentence, `parseAdvice()` in the API route already strips fences and extracts
the first `{...}` block as a safety net — but tightening the prompt is the
real fix if that happens often.

## Making it installable (PWA)

`public/manifest.json` and `public/sw.js` provide a minimal app-shell
service worker (installable, caches the static shell, never caches `/api/*`
so advice is always freshly generated). Icons are placeholders in
`public/icon-192.png` / `icon-512.png` — swap them for real artwork before
shipping.

Note: in **dev mode**, the service worker can occasionally serve a stale
cached shell after a hot-reload changes JS chunk hashes, which can look like
the page "loading then breaking." If that happens while developing, unregister
the service worker in DevTools → Application → Service Workers, clear site
data, and reload. This isn't an issue in a production build.

## Notes / next steps

- **Rate limiting & cost**: each tap is one API call with an image payload.
  Consider downscaling the image client-side before sending it (currently
  sent at full captured resolution) to cut latency and stay further under
  free-tier limits.
- **Multiple objects**: right now each tap is independent and stateless.
  A `sessionId` plus server-side memory could let the app build a full
  "everything you tapped" tidy-up checklist.
- **Auth**: there's no auth/rate-limiting on `/api/tidy` — add some before
  deploying publicly, since it spends your API quota on every request.
