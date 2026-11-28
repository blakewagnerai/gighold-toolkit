# Parking lot

- (A3.2) Confirm Render's proxy hop count on the live service at A3.5. `trust proxy` is set to 1 in `server/index.ts` because Render's docs don't state how many entries its proxies add to `X-Forwarded-For`. If Render's load balancer adds one after Cloudflare's, the right value is 2; until then callers behind the same Cloudflare edge share one per-IP bucket. For Blake to decide.
