// The way of a person through the whole path, on the real n8n of the tests. Started by `pnpm test:automation`.
import { expect, type Page, test } from '@playwright/test';

const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/shots/${name}.png`, fullPage: true });

test('from the template to a webhook that answers, paused and changed again', async ({ page }) => {
  // Two trials, two publications and a pause on a real n8n. Each wait has its own limit.
  test.setTimeout(120_000);
  page.on('pageerror', (error) => { throw error; });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.goto('/automation');
  await page.getByLabel('Tên đăng nhập').fill('agentadmin');
  await page.getByLabel('Mật khẩu').fill('Kiem-Dinh-2026!');
  await button('Đăng nhập').click();
  await expect(page.getByRole('region', { name: 'Trạng thái dịch vụ' })).toContainText('Sẵn sàng n8n thật');
  await button('Kiểm tra môi trường thử').click();
  await expect(page.getByRole('status')).toHaveText('Môi trường thử được cách ly, webhook thử đòi khoá riêng.');

  // The daily report without connections: the sample can be tried, and the page says what is missing.
  await page.getByRole('link', { name: 'Tạo quy trình' }).click();
  await button('Dùng mẫu Doanh thu hôm qua').click();
  await button('Chạy thử v1').click();
  const details = page.getByRole('region', { name: 'Chi tiết' });
  await expect(details.getByText('Thử đạt')).toBeVisible({ timeout: 30_000 });
  await expect(details).toContainText('2 đơn, 350.000 VND');
  await expect(details).toContainText('Báo cáo doanh thu ngày 14/06/2026');
  await expect(details.getByText('Chưa gửi')).toBeVisible();
  await page.getByRole('region', { name: 'Sơ đồ' }).getByRole('button', { name: /Đếm và tính tổng/ }).click();
  await expect(page.getByRole('region', { name: 'Cấu hình bước' })).toContainText('"totalVnd": 350000');
  await expect(button('Duyệt và bật tự động v1')).toBeDisabled();
  await shot(page, 'automation-tested');

  await page.goto('/automation/new');
  await button('Dùng mẫu Tính doanh thu qua webhook').click();
  await button('Chạy thử v1').click();
  await expect(details.getByText('Thử đạt')).toBeVisible({ timeout: 30_000 });
  await button('Duyệt và bật tự động v1').click();
  const dialog = page.getByRole('dialog', { name: 'Duyệt và bật v1' });
  await expect(dialog).toContainText('Không gửi đi nơi khác');
  await shot(page, 'automation-approve');
  await dialog.getByRole('button', { name: 'Duyệt và bật tự động v1' }).click();
  const state = page.getByRole('status', { name: 'Trạng thái' });
  await expect(state).toContainText('Đang chạy', { timeout: 30_000 });

  await page.getByRole('region', { name: 'Sơ đồ' }).getByRole('button', { name: /Khi nhận webhook/ }).click();
  const url = await page.getByRole('region', { name: 'Cấu hình bước' }).locator('code').first().innerText();
  const call = () => page.request.post(url, { timeout: 10_000, data: { reportDate: '2026-06-14', orders: [
    { status: 'paid', amountVnd: 120_000, paidAt: '2026-06-14T09:00:00+07:00' }, { status: 'paid', amountVnd: 230_000, paidAt: '2026-06-14T18:30:00+07:00' },
    { status: 'cancelled', amountVnd: 500_000, paidAt: null }, { status: 'paid', amountVnd: 99_000, paidAt: '2026-06-15T00:00:00+07:00' },
  ] } });
  expect(await (await call()).json()).toEqual({ date: '2026-06-14', count: 2, totalVnd: 350_000, currency: 'VND' });
  await page.getByRole('tab', { name: 'Lịch sử' }).click();
  await expect(details.getByText('Thành công')).toBeVisible({ timeout: 30_000 });

  await page.getByRole('region', { name: 'Sơ đồ' }).getByRole('button', { name: /Đếm và tính tổng/ }).click();
  await button('Thêm điều kiện sau bước này').click();
  await button('Lưu thành v2').click();
  await expect(state).toContainText(/Đang chạy\s*v1.*v2.*Hợp lệ, chưa thử/);
  await shot(page, 'automation-running');
  await button('Tạm dừng').click();
  await expect(state).toContainText('Đã tạm dừng', { timeout: 30_000 });
  expect((await call()).status()).toBe(404);
  await button('Bật lại').click();
  await expect(state).toContainText('Đang chạy', { timeout: 30_000 });
  expect((await call()).status()).toBe(200);
});

test('a code job: hand it over, let the test send it back once, then decide', async ({ page }) => {
  test.setTimeout(120_000);
  page.on('pageerror', (error) => { throw error; });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.goto('/automation');
  await page.getByLabel('Tên đăng nhập').fill('agentadmin');
  await page.getByLabel('Mật khẩu').fill('Kiem-Dinh-2026!');
  await button('Đăng nhập').click();
  await expect(page.getByRole('region', { name: 'Trạng thái dịch vụ' })).toBeVisible();

  // The folder and the model have pages and tests of their own.
  const send = async (method: string, url: string, data?: object) => { const response = await page.request.fetch(`/api/v1${url}`, { method, data }); expect(response.ok(), `${url}: ${await response.text()}`).toBe(true); return response.status() === 204 ? null : response.json(); };
  const claude = (await send('GET', '/ai/providers')).find((item: any) => item.slug === 'anthropic');
  await send('PATCH', `/ai/providers/${claude.id}`, { enabled: true });
  await send('PATCH', `/ai/agents/${(await send('GET', '/ai/agents')).find((item: any) => item.slug === 'code').id}`, { primaryModelId: claude.models.find((item: any) => item.modelIdentifier === 'claude-opus-5-6').id });
  const { id: project } = await send('POST', '/studio/projects', { name: 'Cửa hàng' });
  const files = [
    { path: 'package.json', content: '{"type":"module","scripts":{"test":"node --test"}}\n' }, { path: 'gia.js', content: 'export const giamGia = () => 0;\n' },
    { path: 'gia.test.js', content: "import assert from 'node:assert/strict';\nimport { test } from 'node:test';\nimport { giamGia } from './gia.js';\ntest('giảm 10%', () => assert.equal(giamGia(100, 10), 90));\n" },
  ];
  await send('POST', `/studio/projects/${project}/files`, { files, allPaths: files.map(({ path }) => path) });
  await send('PATCH', `/studio/projects/${project}`, { cloudAllowed: true });

  await page.getByRole('link', { name: 'Tạo quy trình' }).click();
  await button('Dùng mẫu AI sửa code và chạy test').click();
  const diagram = page.getByRole('region', { name: 'Sơ đồ' });
  await expect(diagram.getByRole('listitem')).toHaveText([/Khi giao việc hoặc có commit/, /AI sửa code.*chưa chọn dự án/, /Claude Opus 5\.6.*Claude/, /Chạy test.*tối đa 2 lần/, /Chờ bạn duyệt/]);
  await diagram.getByRole('button', { name: /AI sửa code/ }).click();
  await page.getByLabel('Dự án').selectOption({ label: 'Cửa hàng' });
  await diagram.getByRole('button', { name: /Chạy test/ }).click();
  await page.getByLabel('Lệnh chuẩn bị').fill('');
  await page.getByLabel('Lệnh test').fill('npm test');
  await button('Lưu thành v2').click();
  await button('Chạy thử v2').click();
  const details = page.getByRole('region', { name: 'Chi tiết' });
  await expect(details.getByText('Thử đạt')).toBeVisible({ timeout: 30_000 });
  await expect(details.getByRole('group', { name: 'Trường hợp thử' }).getByRole('button')).toHaveCount(5);
  await details.getByRole('button', { name: /^Đạt Test hỏng, AI sửa lại/ }).click();
  await shot(page, 'code-tested');
  await button('Duyệt và bật tự động v2').click();
  const dialog = page.getByRole('dialog', { name: 'Duyệt và bật v2' });
  await expect(dialog).toContainText('Không tự ghi vào thư mục, commit hay push');
  await shot(page, 'code-approve');
  await dialog.getByRole('button', { name: 'Duyệt và bật tự động v2' }).click();
  await expect(page.getByRole('status', { name: 'Trạng thái' })).toContainText('Đang chạy', { timeout: 30_000 });

  const work = page.getByRole('region', { name: 'Việc cần làm' });
  await work.getByLabel('Việc giao cho AI').fill('Viết hàm giảm giá theo phần trăm.');
  await work.getByRole('button', { name: 'Giao việc' }).click();
  await expect(work.getByRole('button', { name: 'Dừng' })).toBeVisible();
  await expect(work).toContainText('Test đạt. Thay đổi chưa được ghi vào thư mục của bạn.', { timeout: 60_000 });
  await work.getByRole('button', { name: 'Test lần 1: hỏng' }).click();
  await expect(work.locator('pre')).toContainText('1000 !== 90');
  await expect(work.getByRole('button', { name: 'Test lần 2: đạt' })).toBeVisible();
  await shot(page, 'code-review');
  await button('Khi có commit, webhook').click();
  await button('Tạo khoá').click();
  await expect(page.getByRole('dialog')).toContainText('.git/hooks/post-commit');
  await expect(page.getByRole('dialog').locator('pre').first()).toContainText('git archive --format=zip HEAD');
  await button('Đóng').click();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.setViewportSize({ width: 1600, height: 950 });
  await work.getByRole('link', { name: 'Xem và duyệt thay đổi' }).click();
  await page.getByRole('button', { name: 'Chấp nhận tất cả (1)' }).click();
  await expect(page.getByText('Đã nhận')).toBeVisible();
});
