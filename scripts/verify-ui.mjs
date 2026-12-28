/**
 * ビルド済みアプリ（vite preview）を自動起動し、
 * システム既存 Chrome + playwright-core で主要5画面のスクリーンショットを撮影する検証スクリプト
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright-core';

const PORT = 4173;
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
  console.log('使用ブラウザ:', executablePath);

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

    // PCビュー (1440x900)
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        // 外部地図タイル取得失敗（オフライン環境由来）は別途記録のみ
        if (!text.includes('cyberjapandata.gsi.go.jp') && !text.includes('ERR_NAME_NOT_RESOLVED')) {
          errors.push(`console.error: ${text}`);
        }
      }
    });
    page.on('pageerror', (err) => {
      errors.push(`pageerror: ${err.message}`);
    });

    await page.goto(URL, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(800);

    // 平日朝ラッシュ時刻（08:05）へシーク
    await page.getByRole('button', { name: '08:05 朝ラッシュ' }).click();
    await page.waitForTimeout(600);

    // 1. 落合南長崎 → 目黒 候補画面
    await page.screenshot({ path: path.join(OUT_DIR, '01_ochiai_meguro_candidates.png'), fullPage: true });
    console.log('撮影完了: 01_ochiai_meguro_candidates.png');

    // 2. 東長崎 → 大宮 候補画面（08:05 朝ラッシュ）
    await page.getByRole('button', { name: '東長崎 → 大宮' }).click();
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(OUT_DIR, '02_higashinagasaki_omiya_candidates.png'), fullPage: true });
    console.log('撮影完了: 02_higashinagasaki_omiya_candidates.png');

    // 3. 東長崎 → 大宮 乗車中詳細画面（区間2：JR埼京線/湘南新宿ラインの通過駅・地図を確認）
    await page.getByRole('button', { name: '12:30 日中' }).click();
    await page.waitForTimeout(600);
    // 候補カードの中から「湘南新宿」または「埼京線 快速」を含むカードを選択して通過駅を表示
    const rapidCard = page.locator('article').filter({ hasText: /湘南新宿|埼京線.*快速/ }).first();
    await rapidCard.getByRole('button', { name: /この電車に乗る/ }).click();
    await page.waitForTimeout(600);
    const leg2Btn = page.getByRole('button', { name: /区間2:/ });
    if (await leg2Btn.count()) {
      await leg2Btn.first().click();
      await page.waitForTimeout(600);
    }
    // 走行中に見えるよう 12:52 頃へシーク
    await page.locator('input[aria-label="時刻シークバー"]').fill(String(12 * 3600 + 52 * 60));
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(OUT_DIR, '03_live_detail_saikyo_rapid.png'), fullPage: true });
    console.log('撮影完了: 03_live_detail_saikyo_rapid.png');

    // 4. 落合南長崎 → 目黒 乗車中詳細画面（08:12 頃で駅間走行中）
    await page.getByRole('button', { name: '候補一覧に戻る' }).click();
    await page.waitForTimeout(400);
    await page.getByRole('button', { name: '08:05 朝ラッシュ' }).click();
    await page.waitForTimeout(400);
    await page.getByRole('button', { name: '落合南長崎 → 目黒' }).click();
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: /この電車に乗る/ }).first().click();
    await page.waitForTimeout(600);
    await page.locator('input[aria-label="時刻シークバー"]').fill(String(8 * 3600 + 13 * 60));
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(OUT_DIR, '04_live_detail_ochiai_meguro.png'), fullPage: true });
    console.log('撮影完了: 04_live_detail_ochiai_meguro.png');

    await context.close();

    // 5. モバイルビュー (390x844)
    const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mobilePage = await mobileCtx.newPage();
    mobilePage.on('pageerror', (err) => errors.push(`mobile pageerror: ${err.message}`));
    await mobilePage.goto(URL, { waitUntil: 'domcontentloaded' });
    await mobilePage.waitForTimeout(600);
    await mobilePage.getByRole('button', { name: '08:05 朝ラッシュ' }).click();
    await mobilePage.waitForTimeout(500);
    await mobilePage.screenshot({ path: path.join(OUT_DIR, '05_mobile_view.png'), fullPage: true });
    console.log('撮影完了: 05_mobile_view.png');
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
