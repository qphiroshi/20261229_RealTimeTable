/**
 * スマホ専用 駅検索モーダル・文字入力・Googleマップ設定UIの検証スクリプト
 * - 29_mobile_station_picker_open.png (390x844 乗車駅モーダル初期表示)
 * - 30_mobile_station_picker_typed.png (390x844 「カマクラ」入力→鎌倉が先頭に絞り込み)
 * - 31_mobile_settings_google_maps.png (390x844 設定モーダル・許可URL表示＆コピーUI)
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright-core';

const PORT = 4179;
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

    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();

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
    await page.getByText('都営公式').waitFor({ timeout: 10000 });
    await page.waitForTimeout(300);

    // 1. 乗車駅ボタンをタップして専用モーダルを開く
    await page.getByRole('button', { name: /乗車駅を選択/ }).click();
    await page.getByRole('dialog', { name: '乗車駅を選択' }).waitFor({ timeout: 5000 });
    await page.waitForTimeout(250);
    await checkNoOverflow(page, '29_mobile_station_picker_open', errors);
    await page.screenshot({
      path: path.join(OUT_DIR, '29_mobile_station_picker_open.png'),
      fullPage: false,
    });
    console.log('撮影完了: 29_mobile_station_picker_open.png');

    // 2. カタカナ「カマクラ」を入力 → 先頭候補が「鎌倉」であることをアサート
    const input = page.getByRole('dialog').locator('input[inputmode="search"]');
    await input.fill('カマクラ');
    await page.waitForTimeout(200);
    const firstItemText = await page.getByRole('dialog').locator('ul li button').first().innerText();
    console.log('検索「カマクラ」先頭結果:', firstItemText.replace(/\n/g, ' '));
    if (!firstItemText.includes('鎌倉')) {
      throw new Error(`「カマクラ」検索の先頭に「鎌倉」が出ませんでした: ${firstItemText}`);
    }
    await checkNoOverflow(page, '30_mobile_station_picker_typed', errors);
    await page.screenshot({
      path: path.join(OUT_DIR, '30_mobile_station_picker_typed.png'),
      fullPage: false,
    });
    console.log('撮影完了: 30_mobile_station_picker_typed.png');

    // タップして乗車駅が「鎌倉」に変わることを確認
    await page.getByRole('dialog').locator('ul li button').first().click();
    await page.waitForTimeout(250);
    await page.getByRole('button', { name: /乗車駅を選択（現在：鎌倉）/ }).waitFor({ timeout: 5000 });
    console.log('乗車駅選択確認OK: 鎌倉');

    // 3. 降車駅ボタンで「ぎんざ」入力 → 「銀座」選択を確認
    await page.getByRole('button', { name: /降車駅を選択/ }).click();
    await page.getByRole('dialog', { name: '降車駅を選択' }).waitFor({ timeout: 5000 });
    const destInput = page.getByRole('dialog').locator('input[inputmode="search"]');
    await destInput.fill('ぎんざ');
    await page.waitForTimeout(200);
    const destFirst = await page.getByRole('dialog').locator('ul li button').first().innerText();
    console.log('検索「ぎんざ」先頭結果:', destFirst.replace(/\n/g, ' '));
    if (!destFirst.includes('銀座')) {
      throw new Error(`「ぎんざ」検索の先頭に「銀座」が出ませんでした: ${destFirst}`);
    }
    await page.getByRole('dialog').locator('ul li button').first().click();
    await page.waitForTimeout(250);
    await page.getByRole('button', { name: /降車駅を選択（現在：銀座）/ }).waitFor({ timeout: 5000 });
    console.log('降車駅選択確認OK: 銀座');

    // 4. 設定モーダルを開き、Googleマップ連携枠・許可URL表示を確認＆撮影
    await page.getByRole('button', { name: '設定を開く' }).click();
    await page.getByText('ウェブサイトの制限').waitFor({ timeout: 5000 });
    await page.waitForTimeout(250);
    await checkNoOverflow(page, '31_mobile_settings_google_maps', errors);
    await page.screenshot({
      path: path.join(OUT_DIR, '31_mobile_settings_google_maps.png'),
      fullPage: false,
    });
    console.log('撮影完了: 31_mobile_settings_google_maps.png');

    await ctx.close();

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
