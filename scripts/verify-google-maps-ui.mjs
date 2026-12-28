/**
 * Googleマップ切替UI・設定モーダルの視覚検証スクリプト
 * - 16_settings_google_maps.png (PC 1440x900 設定モーダル)
 * - 17_map_provider_toggle.png (PC 1440x900 地図切替・未設定案内バナー)
 * - 18_mobile_map_toggle.png (モバイル 390x844 地図切替・設定モーダル)
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright-core';

const PORT = 4176;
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
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

    await page.goto(URL, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(700);
    await page.getByRole('button', { name: '12:30 日中' }).click();
    await page.waitForTimeout(400);

    // 16. 設定モーダル（GoogleマップAPIキー入力欄・安全手順）
    await page.getByRole('button', { name: '設定を開く' }).click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(OUT_DIR, '16_settings_google_maps.png') });
    console.log('撮影完了: 16_settings_google_maps.png');
    await page.locator('button[aria-label="閉じる"]').click();
    await page.waitForTimeout(300);

    // 17. 乗車詳細画面で地図左下の「Google」をクリック → 案内バナー＆レイアウト重なり確認
    await page.locator('article').nth(1).getByRole('button', { name: /この電車に乗る/ }).click();
    await page.waitForTimeout(700);
    await page.getByRole('button', { name: 'Google', exact: true }).click();
    await page.waitForTimeout(400);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT_DIR, '17_map_provider_toggle.png'), fullPage: true });
    console.log('撮影完了: 17_map_provider_toggle.png');

    await context.close();

    // 18. モバイル幅 (390x844) の地図切替・案内バナー
    const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mobilePage = await mobileCtx.newPage();
    mobilePage.on('pageerror', (err) => errors.push(`mobile pageerror: ${err.message}`));
    await mobilePage.goto(URL, { waitUntil: 'domcontentloaded' });
    await mobilePage.waitForTimeout(600);
    await mobilePage.getByRole('button', { name: '12:30 日中' }).click();
    await mobilePage.waitForTimeout(400);
    await mobilePage.locator('article').nth(1).getByRole('button', { name: /この電車に乗る/ }).click();
    await mobilePage.waitForTimeout(700);
    await mobilePage.getByRole('button', { name: 'Google', exact: true }).click();
    await mobilePage.waitForTimeout(400);
    await mobilePage.evaluate(() => window.scrollTo(0, 0));
    await mobilePage.waitForTimeout(300);
    await mobilePage.screenshot({ path: path.join(OUT_DIR, '18_mobile_map_toggle.png'), fullPage: true });
    console.log('撮影完了: 18_mobile_map_toggle.png');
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
