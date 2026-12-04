// Renders a still of the stage (three people holding hands next to the tree, no type) into public/bg.jpg,
// shown at the bottom of the phone view.
// Usage: npm run build && npx vite preview --port 4174 & npm run bg
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';

const BASE = process.env.BASE || 'http://localhost:4174/';
const out = fileURLToPath(new URL('../public/bg.jpg', import.meta.url));
const channel = process.env.CHANNEL || (process.platform === 'darwin' ? 'chrome' : undefined);
const browser = await chromium.launch({ channel: channel === 'chromium' ? undefined : channel, args: process.platform === 'darwin' ? ['--use-angle=metal'] : ['--use-gl=angle'] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.goto(`${BASE}host.html?still=1`);
await page.waitForFunction(() => window.__still, null, { timeout: 60000 });
await page.waitForTimeout(2500);
await page.screenshot({ path: out, type: 'jpeg', quality: 86, clip: { x: 1040, y: 470, width: 880, height: 480 } });
await browser.close();
console.log('wrote', out);
