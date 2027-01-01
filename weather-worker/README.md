# FeedMiao MiaoMeteo Lite — Cloudflare Workers Free
Dedicated public forecast backend, separate from the Android stable release and Firebase.
Owner has approved the MET Norway terms and contact address. The service uses CC BY 4.0
forecast data, normalized into five daily summaries; client attribution remains required.

Cloudflare configuration (Workers & Pages / Create application / GitHub):
- Repository: EviLuzZ/FeedMiao
- Worker name: feedmiao-meteo
- Production branch: backend/miaometeo-cloudflare
- Root directory: weather-worker
- Build command: npm test
- Deploy command: npx wrangler deploy
- Disable preview builds, and stay on Workers Free. Do not select paid features.

Checks: GET /health (no provider call), GET /api/weather-lite?lat=40.7&lon=8.6.
The public URL uses workers.dev, no paid domain required. No app API endpoint should be
changed until deployment and real forecast tests succeed. Configure a separate weather base
URL rather than pointing RSS, TTS or other APIs at this service.

All forecasts share a single SQLite-backed Durable Object: coordinates rounded to one
decimal, cache floor 12 hours and upstream Expires, conditional Last-Modified, global
1 request/sec and 1000 MET calls/day, identical in-flight requests coalesced, 403/429 global
cooldown, 15-minute retry cooldown on other failures, pruning after at least 7 days.
Only GET and OPTIONS; no arbitrary proxy; CORS for local Android/Capacitor origins; public
endpoint is not authenticated. No client headers, cookies or individual IPs in storage;
outbound Worker header uses Cloudflare's documented Worker client address. Actual deployed
headers and live provider response still need verification. Observability disabled to
avoid application request logging. No user data or Firebase credentials in this Worker.

Sources: https://docs.api.met.no/doc/TermsOfService.html
https://developers.cloudflare.com/workers/platform/limits/
https://developers.cloudflare.com/durable-objects/platform/pricing/
https://developers.cloudflare.com/fundamentals/reference/http-headers/
