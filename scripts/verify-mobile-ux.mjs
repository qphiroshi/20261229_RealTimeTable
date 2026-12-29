/**
 * スマホ実機1画面目UX刷新の視覚検証スクリプト
 * - 23_mobile_home_viewport.png (390x844 fullPage:false 候補一覧 実機初期表示)
 * - 24_mobile_detail_before_dep.png (390x844 fullPage:false 詳細・発車前)
 * - 25_mobile_detail_running.png (390x844 fullPage:false 詳細・走行中)
 * - 26_mobile_detail_map_tab.png (390x844 fullPage:false 詳細・ライブ地図タブ)
 * - 27_mobile_controls_drawer.png (390x844 fullPage:false 詳細・変更ドロワー展開)
 * - 28_pc_detail_running.png (1440x900 fullPage:true PC詳細・走行中)
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright-core';

const PORT = 4178;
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

async function checkNoOverflow(page, label, errors) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  console.log(`横幅チェック [${label}]:`, overflow);
  if (overflow.scrollWidth > overflow.clientWidth + 1) {
    errors.push(`${label} horizontal overflow: ${overflow.scrollWidth} > ${overflow.clientWidth}`);
  }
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

    // ===== モバイル検証 (390x844 実機ビューポート) =====
    const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mobilePage = await mobileCtx.newPage();

    mobilePage.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        if (!text.includes('cyberjapandata.gsi.go.jp') && !text.includes('ERR_NAME_NOT_RESOLVED')) {
          errors.push(`mobile console.error: ${text}`);
        }
      }
    });
    mobilePage.on('pageerror', (err) => errors.push(`mobile pageerror: ${err.message}`));

    await mobilePage.goto(URL, { waitUntil: 'networkidle' });
    await mobilePage.getByText('都営公式').waitFor({ timeout: 10000 });
    await mobilePage.waitForTimeout(400);

    // 23. 候補一覧（実時刻モード・時刻テストバー非表示のリアル初期表示）
    await checkNoOverflow(mobilePage, '23_mobile_home', errors);
    await mobilePage.screenshot({
      path: path.join(OUT_DIR, '23_mobile_home_viewport.png'),
      fullPage: false,
    });
    console.log('撮影完了: 23_mobile_home_viewport.png');

    // 24. 詳細・発車前（1本目の電車に乗る）
    await mobilePage.locator('article').first().getByRole('button', { name: /この電車に乗る/ }).click();
    await mobilePage.waitForTimeout(500);
    await mobilePage.evaluate(() => window.scrollTo(0, 0));
    await mobilePage.waitForTimeout(200);
    await checkNoOverflow(mobilePage, '24_mobile_detail_before_dep', errors);
    await mobilePage.screenshot({
      path: path.join(OUT_DIR, '24_mobile_detail_before_dep.png'),
      fullPage: false,
    });
    console.log('撮影完了: 24_mobile_detail_before_dep.png');

    // 変更ドロワーを開いて、発車済み（数分前）の便を選んで確実に「走行中」にする
    await mobilePage.getByRole('button', { name: /便\/遅延を変更/ }).click();
    await mobilePage.waitForTimeout(300);
    await checkNoOverflow(mobilePage, '27_mobile_controls_drawer', errors);
    await mobilePage.screenshot({
      path: path.join(OUT_DIR, '27_mobile_controls_drawer.png'),
      fullPage: false,
    });
    console.log('撮影完了: 27_mobile_controls_drawer.png');

    // 発車済みの便（先頭近く）を選択して走行中状態へ
    const missedButtons = mobilePage.locator('button', { hasText: '発車済' });
    const missedCount = await missedButtons.count();
    if (missedCount > 0) {
      await missedButtons.last().click();
      await mobilePage.waitForTimeout(400);
    }
    // ドロワーを閉じて上部へ戻す
    await mobilePage.getByRole('button', { name: /便\/遅延を変更/ }).click();
    await mobilePage.waitForTimeout(300);
    await mobilePage.evaluate(() => window.scrollTo(0, 0));
    await mobilePage.waitForTimeout(200);

    // 25. 詳細・走行中（目的地着時刻・あと何分・今どこを走っているか・タイムライン）
    await checkNoOverflow(mobilePage, '25_mobile_detail_running', errors);
    await mobilePage.screenshot({
      path: path.join(OUT_DIR, '25_mobile_detail_running.png'),
      fullPage: false,
    });
    console.log('撮影完了: 25_mobile_detail_running.png');

    // 26. 詳細・「ライブ地図」タブ表示（ResizeObserverによるサイズ補正確認）
    await mobilePage.getByRole('button', { name: 'ライブ地図' }).click();
    await mobilePage.waitForTimeout(600);
    await mobilePage.evaluate(() => window.scrollTo(0, 0));
    await mobilePage.waitForTimeout(200);
    await checkNoOverflow(mobilePage, '26_mobile_detail_map_tab', errors);
    await mobilePage.screenshot({
      path: path.join(OUT_DIR, '26_mobile_detail_map_tab.png'),
      fullPage: false,
    });
    console.log('撮影完了: 26_mobile_detail_map_tab.png');

    await mobileCtx.close();

    // ===== PC検証 (1440x900 既存レイアウト維持確認) =====
    const pcCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pcPage = await pcCtx.newPage();
    pcPage.on('pageerror', (err) => errors.push(`pc pageerror: ${err.message}`));

    await pcPage.goto(URL, { waitUntil: 'networkidle' });
    await pcPage.getByText('都営4路線 公式ダイヤ').waitFor({ timeout: 10000 });
    await pcPage.getByRole('button', { name: '12:30 日中' }).click();
    await pcPage.waitForTimeout(400);
    await pcPage.locator('article').first().getByRole('button', { name: /この電車に乗る/ }).click();
    await pcPage.waitForTimeout(500);
    const pcMissed = pcPage.locator('button', { hasText: '発車済' });
    if ((await pcMissed.count()) > 0) {
      await pcMissed.last().click();
      await pcPage.waitForTimeout(500);
    }
    await pcPage.evaluate(() => window.scrollTo(0, 0));
    await pcPage.waitForTimeout(300);
    await pcPage.screenshot({
      path: path.join(OUT_DIR, '28_pc_detail_running.png'),
      fullPage: true,
    });
    console.log('撮影完了: 28_pc_detail_running.png');

    await pcCtx.close();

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
