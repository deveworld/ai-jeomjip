import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// 단순 부스 앱 — ISR/캐시 불필요. R2 캐시 제거.
export default defineCloudflareConfig({});
