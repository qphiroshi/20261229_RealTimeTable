/**
 * 発車前・発車後レイアウト改修の視覚確認スクリプト
 * - 12_before_departure_layout.png (PC 1440x900 発車前)
 * - 13_after_departure_layout.png (PC 1440x900 発車後・走行中)
 * - 14_mobile_before_and_after.png (モバイル 390x844 発車前・発車後切替確認用)
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright-core';

const PORT = 4175;
const URL = `http://127.0.0.1:${PORT}/`;
const OUT_DIR =
  'C:\\Users\\Hiroshi Gaito\\.t3\\userdata\\providers\\antigravity\\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32\\antigravity-acp\\brain\\db1258f1-c693-420a-873b-c6d50f62e339\\scratch';

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
];

async function findExecutable() {
  for (const p of CHROME_CANDIDATES) {
    try {
      await fs.access(p);
      return p;
    } catch {
      // 次候補へ
    }
  }
  throw new Error('Chrome または Edge の実行ファイルが見つかりませんでした');
}

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // 待機
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`サーバー起動タイムアウト: ${url}`);
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });
  const executablePath = await findExecutable();

  const server = spawn(
    'node',
    ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'],
    { stdio: 'pipe' },
  );

  const errors = [];
  let browser;

  try {
    await waitForServer(URL);
    console.log('preview サーバー起動完了:', URL);

    browser = await chromium.launch({
      executablePath,
      headless: true,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    });

    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        if (!text.includes('cyberjapandata.gsi.go.jp') && !text.includes('ERR_NAME_NOT_RESOLVED')) {
          errors.push(`console.error: ${text}`);
        }
      }
    });
    page.on('pageerror', (err) => {
      errors.push(`pageerror: ${err.message}`);
    });

    await page.goto(URL, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(700);
    await page.getByRole('button', { name: '12:30 日中' }).click();
    await page.waitForTimeout(500);

    // 12. PC 発車前（落合南長崎 → 目黒・12:38発を選択）
    await page.locator('article').nth(1).getByRole('button', { name: /この電車に乗る/ }).click();
    await page.waitForTimeout(700);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT_DIR, '12_before_departure_layout.png'), fullPage: true });
    console.log('撮影完了: 12_before_departure_layout.png');

    // 13. PC 発車後・走行中（12:43へシーク → 発車まで枠が消え、「分後に到着」が大きく目立つ）
    await page.locator('input[aria-label="時刻シークバー"]').fill(String(12 * 3600 + 43 * 60));
    await page.waitForTimeout(700);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT_DIR, '13_after_departure_layout.png'), fullPage: true });
    console.log('撮影完了: 13_after_departure_layout.png');

    await context.close();

    // 14. モバイル幅 (390x844) 発車前 & 発車後の確認
    const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mobilePage = await mobileCtx.newPage();
    mobilePage.on('pageerror', (err) => errors.push(`mobile pageerror: ${err.message}`));
    await mobilePage.goto(URL, { waitUntil: 'domcontentloaded' });
    await mobilePage.waitForTimeout(600);
    await mobilePage.getByRole('button', { name: '12:30 日中' }).click();
    await mobilePage.waitForTimeout(500);
    await mobilePage.locator('article').nth(1).getByRole('button', { name: /この電車に乗る/ }).click();
    await mobilePage.waitForTimeout(700);
    await mobilePage.evaluate(() => window.scrollTo(0, 0));
    await mobilePage.waitForTimeout(300);
    await mobilePage.screenshot({ path: path.join(OUT_DIR, '14_mobile_before_and_after.png'), fullPage: true });
    console.log('撮影完了: 14_mobile_before_and_after.png');

    // 15. モバイル幅 (390x844) 発車後・走行中
    await mobilePage.locator('input[aria-label="時刻シークバー"]').fill(String(12 * 3600 + 43 * 60));
    await mobilePage.waitForTimeout(700);
    await mobilePage.evaluate(() => window.scrollTo(0, 0));
    await mobilePage.waitForTimeout(300);
    await mobilePage.screenshot({ path: path.join(OUT_DIR, '15_mobile_after_departure.png'), fullPage: true });
    console.log('撮影完了: 15_mobile_after_departure.png');
    await mobileCtx.close();

    if (errors.length > 0) {
      console.error('検出されたコンソール/実行時エラー:', errors);
      process.exitCode = 1;
    } else {
      console.log('コンソール/実行時エラー: 0件');
    }
  } finally {
    if (browser) await browser.close();
    server.kill('SIGTERM');
    process.exit(process.exitCode ?? 0);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
