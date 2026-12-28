/**
 * 複数乗換パターン表示 ＆ 乗車後実便選択機能の視覚検証スクリプト
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright-core';

const PORT = 4174;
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

    // 12:30 日中時刻にシーク
    await page.getByRole('button', { name: '12:30 日中' }).click();
    await page.waitForTimeout(600);

    // 6. 落合南長崎 → 目黒 複数乗換パターン（1枚目のカードを「新宿乗換 (山手線)」に切り替えて確認）
    const firstCard = page.locator('article').first();
    await firstCard.getByRole('button', { name: /新宿乗換/ }).click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(OUT_DIR, '06_multi_pattern_ochiai_meguro.png'), fullPage: true });
    console.log('撮影完了: 06_multi_pattern_ochiai_meguro.png');

    // 7. 東長崎 → 大宮 複数乗換パターン（湘南新宿 / 埼京線）
    await page.getByRole('button', { name: '東長崎 → 大宮' }).click();
    await page.waitForTimeout(600);
    const firstOmiyaCard = page.locator('article').first();
    const saikyoBtn = firstOmiyaCard.getByRole('button', { name: /埼京線/ });
    if (await saikyoBtn.count()) {
      await saikyoBtn.first().click();
      await page.waitForTimeout(400);
    }
    await page.screenshot({ path: path.join(OUT_DIR, '07_multi_pattern_higashinagasaki_omiya.png'), fullPage: true });
    console.log('撮影完了: 07_multi_pattern_higashinagasaki_omiya.png');

    // 8. 乗車後詳細画面：乗換パターン切替バー ＆ 実際に乗った電車を選ぶパネル（別便を選択した状態）
    await firstOmiyaCard.getByRole('button', { name: /この電車に乗る/ }).click();
    await page.waitForTimeout(600);
    // 区間2へ切替
    const leg2Btn = page.getByRole('button', { name: /区間2:/ });
    if (await leg2Btn.count()) {
      await leg2Btn.first().click();
      await page.waitForTimeout(600);
    }
    // 「実際に乗る／乗った電車を選ぶ」パネル内の別便ボタン（選択中でない「接続OK」または「余裕少」の便）をクリック
    const altTrainBtns = page.locator('button').filter({ hasText: /接続OK|余裕少/ });
    if (await altTrainBtns.count()) {
      await altTrainBtns.first().click();
      await page.waitForTimeout(700);
    }
    await page.screenshot({ path: path.join(OUT_DIR, '08_live_detail_switch_train.png'), fullPage: true });
    console.log('撮影完了: 08_live_detail_switch_train.png');

    // 10. 落合南長崎 → 目黒 の詳細画面（発車待ち状態：現在時刻最上部・落合南長崎発カード・右側発車カウントダウン拡大）
    await page.getByRole('button', { name: '候補一覧に戻る' }).click();
    await page.waitForTimeout(400);
    await page.getByRole('button', { name: '落合南長崎 → 目黒' }).click();
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: '12:30 日中' }).click();
    await page.waitForTimeout(500);
    // 2番目の候補（12:38発＝あと8分近く余裕がある便）を表示して「発車まで あとX分YY秒」を確認
    await page.locator('article').nth(1).getByRole('button', { name: /この電車に乗る/ }).click();
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(OUT_DIR, '10_live_detail_before_boarding.png'), fullPage: true });
    console.log('撮影完了: 10_live_detail_before_boarding.png');

    await context.close();

    // 9. モバイル幅 (390x844)
    const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mobilePage = await mobileCtx.newPage();
    mobilePage.on('pageerror', (err) => errors.push(`mobile pageerror: ${err.message}`));
    await mobilePage.goto(URL, { waitUntil: 'domcontentloaded' });
    await mobilePage.waitForTimeout(600);
    await mobilePage.getByRole('button', { name: '12:30 日中' }).click();
    await mobilePage.waitForTimeout(500);
    await mobilePage.screenshot({ path: path.join(OUT_DIR, '09_mobile_multi_pattern.png'), fullPage: true });
    console.log('撮影完了: 09_mobile_multi_pattern.png');

    // 11. モバイル幅 (390x844) の乗車詳細画面（発車待ち・ページ先頭へ戻してから撮影）
    await mobilePage.locator('article').nth(1).getByRole('button', { name: /この電車に乗る/ }).click();
    await mobilePage.waitForTimeout(700);
    await mobilePage.evaluate(() => window.scrollTo(0, 0));
    await mobilePage.waitForTimeout(300);
    await mobilePage.screenshot({ path: path.join(OUT_DIR, '11_mobile_live_detail.png'), fullPage: true });
    console.log('撮影完了: 11_mobile_live_detail.png');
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
