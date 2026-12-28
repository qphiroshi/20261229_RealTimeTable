/**
 * 都営GTFS公式ダイヤ・都内地下鉄13路線・鎌倉/江ノ電対応の視覚検証スクリプト
 * - 19_real_gtfs_ochiai_meguro.png (PC 1440x900 落合南長崎→目黒 公式GTFSダイヤ確認)
 * - 20_kamakura_candidates.png (PC 1440x900 新宿→鎌倉 湘南新宿直通＆小田急＋江ノ電候補)
 * - 21_enoden_live_detail.png (PC 1440x900 江ノ電 藤沢→鎌倉 全15駅タイムライン＆地図)
 * - 22_mobile_kamakura.png (モバイル 390x844 新宿→鎌倉 候補一覧・横はみ出し確認)
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright-core';

const PORT = 4177;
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

    await page.goto(URL, { waitUntil: 'networkidle' });
    // 都営GTFS読込完了を待機
    await page.getByText('都営4路線 公式ダイヤ').waitFor({ timeout: 10000 });
    await page.getByRole('button', { name: '08:05 朝ラッシュ' }).click();
    await page.waitForTimeout(500);

    // 19. 落合南長崎 → 目黒 公式GTFSダイヤ確認
    await page.screenshot({ path: path.join(OUT_DIR, '19_real_gtfs_ochiai_meguro.png'), fullPage: true });
    console.log('撮影完了: 19_real_gtfs_ochiai_meguro.png');

    // 20. 新宿 → 鎌倉 候補（湘南新宿直通 & 小田急→江ノ電）
    await page.getByRole('button', { name: '12:30 日中' }).click();
    await page.getByRole('button', { name: '新宿 → 鎌倉' }).click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(OUT_DIR, '20_kamakura_candidates.png'), fullPage: true });
    console.log('撮影完了: 20_kamakura_candidates.png');

    // 21. 藤沢 → 鎌倉(江ノ電) ライブ詳細（全15駅タイムライン & 地図）
    await page.getByRole('button', { name: '藤沢 → 鎌倉(江ノ電)' }).click();
    await page.waitForTimeout(400);
    await page.locator('article').first().getByRole('button', { name: /この電車に乗る/ }).click();
    await page.waitForTimeout(700);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT_DIR, '21_enoden_live_detail.png'), fullPage: true });
    console.log('撮影完了: 21_enoden_live_detail.png');

    await context.close();

    // 22. モバイル幅 (390x844) 新宿 → 鎌倉 & 横はみ出し測定
    const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mobilePage = await mobileCtx.newPage();
    mobilePage.on('pageerror', (err) => errors.push(`mobile pageerror: ${err.message}`));
    await mobilePage.goto(URL, { waitUntil: 'networkidle' });
    await mobilePage.getByText('都営4路線 公式ダイヤ').waitFor({ timeout: 10000 });
    await mobilePage.getByRole('button', { name: '12:30 日中' }).click();
    await mobilePage.getByRole('button', { name: '新宿 → 鎌倉' }).click();
    await mobilePage.waitForTimeout(500);
    const overflow = await mobilePage.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    console.log('モバイル幅チェック:', overflow);
    if (overflow.scrollWidth > overflow.clientWidth + 1) {
      errors.push(`mobile horizontal overflow: ${overflow.scrollWidth} > ${overflow.clientWidth}`);
    }
    await mobilePage.screenshot({ path: path.join(OUT_DIR, '22_mobile_kamakura.png'), fullPage: true });
    console.log('撮影完了: 22_mobile_kamakura.png');
    await mobileCtx.close();

    if (errors.length > 0) {
      console.error('検出されたエラー:', errors);
      process.exitCode = 1;
    } else {
      console.log('コンソール/実行時/横はみ出しエラー: 0件');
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
