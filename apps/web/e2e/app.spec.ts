import { type Browser, expect, type Page, test } from '@playwright/test';
import { zip } from '../../api/test/zip-file';

/** Each person has their own browser context, like separate computers. Any error on the page fails the test. */
async function signIn(browser: Browser, username: string, password = 'Kiem-Dinh-2026!'): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  page.on('pageerror', (error) => { throw error; });
  await page.goto('/');
  await page.getByLabel('Tên đăng nhập').fill(username);
  await page.getByLabel('Mật khẩu').fill(password);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page.getByLabel('Tên đăng nhập')).toBeHidden();
  return page;
}
const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/shots/${name}.png`, fullPage: true });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test('an internal skill goes from the form to the catalog of a consumer', async ({ browser }) => {
  const [author, license, security, evaluator, domain, publisher, consumer] = await Promise.all(['author', 'license', 'security', 'evaluator', 'domain', 'publisher', 'consumer'].map((name) => signIn(browser, name)));

  await author!.getByRole('link', { name: 'Gửi Skill nội bộ' }).click();
  await author!.getByLabel('Tên hiển thị').fill('Kiểm định thiết kế API');
  await author!.getByLabel('Mã skill (kebab-case)').fill('api-design-review');
  await author!.getByLabel('Mô tả').fill('Rà soát thiết kế API theo tiêu chuẩn kỹ thuật của TIC.');
  await author!.getByLabel('Lĩnh vực').selectOption('development');
  await author!.getByLabel('Nhãn, cách nhau').fill('api, nestjs');
  await expect(author!.getByLabel('Nội dung SKILL.md')).toHaveValue(/^---\nname: api-design-review\ndescription: "Rà soát thiết kế API theo tiêu chuẩn kỹ thuật của TIC."\n---\n/);
  // Text that would run if the preview rendered it.
  await author!.getByLabel('Nội dung SKILL.md').press('Control+End');
  await author!.getByLabel('Nội dung SKILL.md').pressSequentially('<img src=x onerror="document.title=1">');
  await shot(author!, 'form');
  await button(author!, 'Lưu bản nháp').click();
  await expect(author!.getByRole('heading', { name: 'Kiểm định thiết kế API' })).toBeVisible();
  await expect(author!.locator('pre')).toContainText('<img src=x onerror');
  await expect(author!.locator('pre img')).toHaveCount(0);
  await button(author!, 'Gửi duyệt').click();
  await expect(author!.getByText('Đang duyệt').first()).toBeVisible();
  const url = new URL(author!.url()).pathname;

  await consumer!.goto('/skills');
  await expect(consumer!.getByText('Không có Skill nào phù hợp')).toBeVisible();

  // The inspection line counts the skill at its station, and the station filters the list.
  await license!.reload();
  const line = license!.getByRole('region', { name: 'Dây chuyền kiểm định' });
  await line.getByRole('button', { name: '0 Đã phát hành' }).click();
  await expect(license!.getByText('Không có Skill nào phù hợp')).toBeVisible();
  await line.getByRole('button', { name: '1 Đang duyệt' }).click();
  await expect(license!.getByRole('link', { name: 'Kiểm định thiết kế API' })).toBeVisible();
  await expect(consumer!.getByRole('region', { name: 'Dây chuyền kiểm định' })).toHaveCount(0);

  await license!.getByRole('link', { name: 'Review Queue' }).click();
  await license!.getByRole('link', { name: 'Kiểm định thiết kế API' }).click();
  await button(license!, 'Đánh giá license').click();
  await license!.getByLabel('Kết luận').selectOption('approved_internal_use');
  await license!.getByLabel('Được dùng nội bộ').check();
  await license!.getByLabel('Lý do').fill('Nội dung do TIC tự viết.');
  await button(license!, 'Ghi nhận đánh giá').click();
  await expect(license!.getByRole('alert')).toContainText('Vui lòng ghi căn cứ license');
  await license!.getByLabel('Căn cứ khác').fill('Quy chế tài sản trí tuệ TIC');
  await button(license!, 'Ghi nhận đánh giá').click();
  await expect(license!.getByText('Được phép dùng nội bộ.')).toBeVisible();

  await security!.goto(url);
  await button(security!, 'Đánh giá security').click();
  await security!.getByLabel('Kết luận').selectOption('pass_with_conditions');
  await security!.getByRole('textbox', { name: 'Điều kiện' }).fill('Không dùng với dữ liệu khách hàng.');
  await security!.getByLabel('Lý do').fill('Đã đọc toàn bộ, không có script.');
  await button(security!, 'Ghi nhận đánh giá').click();
  await expect(security!.getByText('Đạt kèm điều kiện.')).toBeVisible();

  // Approval is refused while a gate is open.
  await domain!.goto(url);
  await button(domain!, 'Phê duyệt').click();
  await domain!.getByLabel('Lý do').fill('Nội dung đúng chuyên môn.');
  await domain!.getByLabel('Tôi đã đọc và chấp nhận').check();
  await button(domain!, 'Xác nhận phê duyệt').click();
  await expect(domain!.getByRole('alert')).toContainText('Chưa có đánh giá chất lượng');

  await evaluator!.goto(url);
  await button(evaluator!, 'Đánh giá chất lượng').click();
  for (const label of ['Đúng', 'Đầy đủ', 'Rõ ràng']) await evaluator!.getByRole('combobox', { name: new RegExp(`^${label}`) }).selectOption('4');
  await evaluator!.getByLabel('Các ca an toàn bắt buộc').selectOption('yes');
  await evaluator!.getByLabel('Bằng chứng').fill('Chạy tay 5 ca theo biên bản.');
  await button(evaluator!, 'Ghi nhận đánh giá').click();
  await expect(evaluator!.getByText('Đạt ngưỡng (chấm thủ công).')).toBeVisible();

  await button(domain!, 'Xác nhận phê duyệt').click();
  await expect(domain!.getByText('Domain Reviewer đã duyệt.')).toBeVisible();

  await publisher!.goto(url);
  await button(publisher!, 'Phát hành').click();
  await publisher!.getByLabel('Lý do').fill('Phát hành lần đầu.');
  await button(publisher!, 'Xác nhận phát hành').click();
  await expect(publisher!.getByText('Đã phát hành').first()).toBeVisible();
  await shot(publisher!, 'skill');

  await consumer!.goto('/skills');
  await consumer!.getByLabel('Tìm skill').fill('kiem dinh thiet ke');
  await consumer!.getByRole('link', { name: 'Kiểm định thiết kế API' }).click();
  await expect(consumer!.locator('pre')).toContainText('# Purpose');
  await expect(consumer!.getByText('Lịch sử đánh giá')).toHaveCount(0);
  await consumer!.goto('/skills');
  await expect(consumer!.getByRole('link', { name: 'Kiểm định thiết kế API' })).toBeVisible();
  await shot(consumer!, 'catalog');
});

test('a mock import shows its warnings and stays unpublishable', async ({ browser }) => {
  const [admin, security] = await Promise.all([signIn(browser, 'admin'), signIn(browser, 'security')]);
  await admin.getByRole('link', { name: 'Import Center' }).click();
  await button(admin, 'Gói mẫu (mock)').click();
  await expect(admin.getByText('Gói mẫu là dữ liệu tổng hợp')).toBeVisible();
  await admin.getByRole('combobox', { name: /^Nguồn/ }).selectOption({ label: 'Awesome Agent Skills' });
  await button(admin, 'Tìm skill trong nguồn').click();
  await admin.getByRole('combobox', { name: /^Skill/ }).selectOption('skills/mock-suspicious');
  await admin.getByLabel('Lĩnh vực').selectOption('security');
  await button(admin, 'Import vào cách ly').click();
  await admin.getByRole('link', { name: 'mock-suspicious@0.1.0' }).click();
  await expect(admin.getByText('Chưa xác minh được commit SHA.')).toBeVisible();
  const url = new URL(admin.url()).pathname;
  await button(admin, 'Gửi duyệt').click();
  await expect(button(admin, 'Gửi duyệt')).toBeHidden();
  await security.goto(url);
  await button(security, 'Đánh giá security').click();
  await security.getByLabel('Kết luận').selectOption('pass');
  await security.getByLabel('Lý do').fill('Thử cho qua.');
  await button(security, 'Ghi nhận đánh giá').click();
  await expect(security.getByRole('alert')).toContainText('chưa được giải trình');
  await shot(security, 'suspicious');
  await admin.getByRole('link', { name: 'Import Center' }).click();
  await expect(admin.getByRole('link', { name: 'mock-suspicious@0.1.0' })).toBeVisible();
  await shot(admin, 'imports');
});

test('a real skill from GitHub and a ZIP file enter quarantine', async ({ browser }) => {
  const admin = await signIn(browser, 'admin');
  await admin.goto('/import');
  await admin.getByRole('combobox', { name: /^Nguồn/ }).selectOption({ label: 'Anthropic Skills' });
  await button(admin, 'Tìm skill trong nguồn').click();
  await admin.getByRole('combobox', { name: /^Skill/ }).selectOption('skills/mcp-builder');
  await admin.getByRole('combobox', { name: /^Lĩnh vực/ }).selectOption('ai-agent');
  await button(admin, 'Import vào cách ly').click();
  await admin.getByRole('link', { name: 'mcp-builder@0.1.0' }).click();
  await expect(admin.getByText('Đủ thông tin nguồn gốc và digest.')).toBeVisible();
  await admin.getByRole('button', { name: 'LICENSE.txt' }).click();
  await expect(admin.locator('pre')).toContainText('Apache License');
  await shot(admin, 'github-skill');
  await admin.goto('/import');
  await button(admin, 'File ZIP').click();
  await admin.getByRole('combobox', { name: /^Nguồn/ }).selectOption({ label: 'Awesome Agent Skills' });
  const content = '---\nname: zip-demo\ndescription: A small skill inside a ZIP file.\n---\n\n# Purpose\n\nShow the upload.\n';
  await admin.getByLabel('File ZIP (tối đa 5 MB)').setInputFiles({ name: 'zip-demo.zip', mimeType: 'application/zip', buffer: zip([{ name: 'zip-demo/SKILL.md', data: content }]) });
  await admin.getByRole('combobox', { name: /^Lĩnh vực/ }).selectOption('development');
  await button(admin, 'Import vào cách ly').click();
  await expect(admin.getByRole('link', { name: 'zip-demo@0.1.0' })).toBeVisible();
  await shot(admin, 'imports-real');
});

test('sources: seeded, searchable, editable by an admin only', async ({ browser }) => {
  const [admin, consumer] = await Promise.all([signIn(browser, 'admin'), signIn(browser, 'consumer')]);
  await admin.getByRole('link', { name: 'Source Registry' }).click();
  await button(admin, 'Thêm nguồn').click();
  await admin.getByLabel('Tên nguồn').fill('Kho mẫu TIC');
  await admin.getByLabel('URL (https)').fill('https://github.com/tic-example/mau');
  await button(admin, 'Lưu').click();
  await button(admin, 'Sửa Kho mẫu TIC').click();
  await button(admin, 'Đã xác minh').click();
  await expect(admin.getByRole('row', { name: /Kho mẫu TIC/ })).toContainText('Đã xác minh');
  await shot(admin, 'sources');
  await consumer.goto('/nguon');
  await consumer.getByLabel('Tìm nguồn').fill('kho mau');
  await expect(consumer.getByRole('row')).toHaveCount(2);
  await expect(button(consumer, 'Thêm nguồn')).toHaveCount(0);
  await consumer.goto('/audit');
  await expect(consumer).toHaveURL(/\/skills$/);
});

test('AI sources: switch on, assign to an agent, and no invented figures', async ({ browser }) => {
  const [manager, consumer] = await Promise.all([signIn(browser, 'agentadmin'), signIn(browser, 'consumer')]);
  await manager.getByRole('link', { name: 'AI Sources' }).click();
  await expect(manager.getByText('Chưa có dữ liệu').first()).toBeVisible();
  await manager.getByRole('button', { name: 'Xem model của OpenAI' }).click();
  await expect(manager.getByText('Điền model ID chưa tự kết nối nhà cung cấp này.')).toBeVisible();
  await manager.getByRole('button', { name: 'Sửa ID GPT-5' }).click();
  await manager.getByLabel('Model ID GPT-5').fill('gpt-5');
  await manager.getByRole('button', { name: 'Lưu ID GPT-5' }).click();
  await expect(manager.locator('dialog').getByText('gpt-5', { exact: true })).toBeVisible();
  await manager.getByRole('button', { name: 'Đóng' }).click();
  for (const name of ['Claude', 'DeepSeek']) {
    await manager.getByRole('switch', { name: `Bật ${name}` }).click();
    await expect(manager.getByRole('switch', { name: `Bật ${name}` })).toBeChecked();
  }
  await manager.getByLabel('Code Agent, model chính').selectOption({ label: 'Claude Opus 5.6' });
  await expect(manager.getByLabel('Code Agent, model dự phòng')).toBeEnabled();
  await manager.getByLabel('Code Agent, model dự phòng').selectOption({ label: 'DeepSeek-R1' });
  await expect(manager.getByLabel('Code Agent, model dự phòng')).toBeEnabled();
  await shot(manager, 'ai');
  await consumer.goto('/ai');
  await expect(consumer.getByText('Claude Opus 5.6 / DeepSeek-R1')).toBeVisible();
  await expect(consumer.getByRole('switch')).toHaveCount(0);
  await consumer.getByLabel('Tìm model hoặc nhà cung cấp').fill('deepseek-r1');
  await expect(consumer.getByRole('heading', { name: 'DeepSeek' })).toBeVisible();
  await expect(consumer.getByRole('heading', { name: 'Gemini' })).toHaveCount(0);
  await consumer.setViewportSize({ width: 390, height: 844 });
  await consumer.getByLabel('Tìm model hoặc nhà cung cấp').fill('');
  expect(await consumer.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await shot(consumer, 'ai-mobile');
});

test('a new account changes its password first; the audit log shows it', async ({ browser }) => {
  const owner = await signIn(browser, 'owner', 'Tam-Thoi-2026!');
  await owner.getByLabel('Mật khẩu hiện tại').fill('Tam-Thoi-2026!');
  await owner.getByLabel('Mật khẩu mới').fill('Chu-So-Huu-2026!');
  await button(owner, 'Lưu mật khẩu').click();
  await owner.getByRole('link', { name: 'Tài khoản' }).click();
  await button(owner, 'Thêm tài khoản').click();
  await owner.getByLabel('Tên đăng nhập').fill('nguoimoi');
  await owner.getByLabel('Họ tên').fill('Người Mới');
  await owner.getByLabel('Mật khẩu tạm').fill('Mat-Khau-Tam-1');
  await owner.getByLabel('Skill Author').check();
  await button(owner, 'Lưu').click();
  await expect(owner.getByRole('row', { name: /nguoimoi/ })).toContainText('Chờ đổi mật khẩu tạm');
  await owner.getByRole('link', { name: 'Audit Logs' }).click();
  await owner.getByLabel('Hành động').selectOption('user.created');
  await expect(owner.getByRole('row')).toHaveCount(2);
  await shot(owner, 'audit');
  await button(owner, 'Đăng xuất').click();
  await expect(button(owner, 'Đăng nhập')).toBeVisible();
});

test('Studio: connect a folder, let an agent change it, accept some files and write them back', async ({ browser }) => {
  const [manager, author] = await Promise.all([signIn(browser, 'agentadmin'), signIn(browser, 'author')]);
  await manager.goto('/ai');
  const claude = manager.getByRole('switch', { name: 'Bật Claude' });
  await expect(claude).toBeVisible();
  if (!(await claude.isChecked())) await claude.click();
  await expect(claude).toBeChecked();
  await manager.getByLabel('Design Agent, model chính').selectOption({ label: 'Claude Opus 5.6' });
  await manager.getByRole('button', { name: 'Xem model của Claude' }).click();
  await button(manager, 'Kiểm tra Claude Opus 5.6').click();
  await expect(manager.getByRole('status')).toHaveText('Claude Opus 5.6 dùng được.');

  // The system's folder dialog cannot be driven, so it answers with a real folder that the browser keeps for this site.
  await author.goto('/studio');
  await author.evaluate(async () => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('kho-hang', { create: true });
    const write = async (path: string, content: string | Uint8Array<ArrayBuffer>) => {
      const parts = path.split('/');
      let folder = root;
      for (const part of parts.slice(0, -1)) folder = await folder.getDirectoryHandle(part, { create: true });
      const stream = await (await folder.getFileHandle(parts.at(-1)!, { create: true })).createWritable();
      await stream.write(content);
      await stream.close();
    };
    await write('src/trang-chu.html', '<main>\r\n<h1>Kho</h1>\r\n</main>\r\n');
    await write('ghi-chu.md', 'Ghi chú cũ\n');
    await write('.env', 'MAT_KHAU=bi-mat\n');
    await write('node_modules/goi/index.js', 'x');
    await write('anh.png', new Uint8Array([137, 80, 78, 71, 0, 255]));
    Object.assign(window, { showDirectoryPicker: async () => root });
  });
  const sent: string[] = [];
  author.on('request', (request) => { if (request.method() === 'POST') sent.push(request.postData() ?? ''); });
  await button(author, 'Kết nối thư mục').click();
  await expect(author.getByRole('region', { name: 'Kết quả nhập' })).toContainText('Bỏ qua 3 mục');
  expect(sent.join()).toContain('Ghi chú cũ');
  expect(sent.join()).not.toMatch(/bi-mat|node_modules/);
  await author.getByRole('link', { name: 'Mở dự án' }).click();

  await author.getByRole('combobox', { name: /^Agent/ }).selectOption({ label: 'Design Agent (Claude Opus 5.6)' });
  await author.getByLabel('Yêu cầu').fill('Thêm ô tìm kiếm vào trang chủ');
  await expect(button(author, 'Giao việc')).toBeDisabled();
  await button(author, 'Cho phép với dự án này').click();
  await button(author, 'Giao việc').click();
  await expect(author.getByText('Đã thêm ô tìm kiếm vào trang chủ.')).toBeVisible();
  const content = author.getByRole('region', { name: 'Nội dung' });
  await author.getByRole('region', { name: 'Giao việc cho AI' }).getByRole('button', { name: 'src/trang-chu.html' }).click();
  await expect(content).toContainText('+<h1>Kho hàng</h1>');
  await expect(content).toContainText('-<h1>Kho</h1>');
  // The preview has the proposed page, cut off from this app.
  const preview = author.frameLocator('iframe[title="Trang của dự án"]');
  await expect(preview.getByRole('heading', { name: 'Kho hàng' })).toBeVisible();
  await expect(author.getByText('Gồm cả 4 thay đổi chờ duyệt.')).toBeVisible();
  expect(await preview.locator('body').evaluate(() => { try { return String(parent.document.cookie); } catch (error) { return (error as Error).name; } })).toBe('SecurityError');
  await button(author, 'Tìm trong mã').click();
  await author.getByLabel('Nội dung cần tìm').fill('GHI CHÚ');
  await author.getByRole('region', { name: 'File' }).getByRole('button', { name: /ghi-chu\.md.*Dòng 1/ }).click();
  await expect(content).toContainText('Ghi chú cũ');
  await button(author, 'File dự án').click();
  await author.getByRole('region', { name: 'Giao việc cho AI' }).getByRole('button', { name: 'src/trang-chu.html' }).click();
  await shot(author, 'studio');
  await button(author, 'Xem mã').click();
  await expect(content).toContainText('2<h1>Kho hàng</h1>');
  await shot(author, 'studio-code');

  await author.getByRole('button', { name: 'thua.txt' }).click();
  await button(author, 'Bỏ').click();
  await expect(author.getByText('Đã bỏ').first()).toBeVisible();
  await button(author, 'Chấp nhận tất cả (3)').click();
  // Someone edits a file in the meantime.
  await author.evaluate(async () => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('kho-hang');
    const stream = await (await root.getFileHandle('ghi-chu.md')).createWritable();
    await stream.write('Sửa tay\n');
    await stream.close();
  });
  await button(author, 'Ghi 3 file vào thư mục').click();
  await expect(author.getByRole('status')).toContainText('Đã ghi 2 file');
  await expect(author.getByRole('status')).toContainText('file trên máy đã thay đổi: ghi-chu.md');
  const disk = await author.evaluate(async () => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('kho-hang');
    const src = await root.getDirectoryHandle('src');
    const read = async (folder: FileSystemDirectoryHandle, name: string) => (await (await folder.getFileHandle(name)).getFile()).text();
    return [await read(src, 'trang-chu.html'), await read(await src.getDirectoryHandle('kieu'), 'tim-kiem.css'), await read(root, 'ghi-chu.md'), await read(root, 'thua.txt').catch(() => null), await read(root, '.env')];
  });
  expect(disk).toEqual(['<main>\r\n<h1>Kho hàng</h1>\r\n<input type="search">\r\n</main>\r\n', 'input { width: 100%; }\n', 'Sửa tay\n', null, 'MAT_KHAU=bi-mat\n']);

  // The folder is still connected after a reload of the page, also when the agents arrive after the project.
  await author.route('**/api/v1/ai/agents', async (route) => { await new Promise((done) => setTimeout(done, 1000)); await route.continue(); });
  await author.reload();
  await button(author, 'Đọc lại thư mục').click();
  await expect(author.getByRole('status')).toContainText('được giữ nguyên bản AI: ghi-chu.md');
  await author.setViewportSize({ width: 390, height: 844 });
  expect(await author.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await shot(author, 'studio-mobile');
});

test('Studio with automatic approval: the person only answers, and the canvas shows the model, the skill and every step', async ({ browser }) => {
  const [manager, author] = await Promise.all([signIn(browser, 'agentadmin'), signIn(browser, 'author')]);
  const send = async (method: string, url: string, data?: object) => { const response = await manager.request.fetch(`/api/v1${url}`, { method, data }); expect(response.ok(), await response.text()).toBe(true); return response.json(); };
  const ollama = (await send('GET', '/ai/providers')).find((item: any) => item.slug === 'ollama');
  await send('PATCH', `/ai/providers/${ollama.id}`, { enabled: true });
  const { id: primaryModelId } = await send('POST', `/ai/providers/${ollama.id}/models`, { name: 'Qwen thử', modelIdentifier: 'qwen-test' });
  await send('PATCH', `/ai/agents/${(await send('GET', '/ai/agents')).find((item: any) => item.slug === 'code').id}`, { primaryModelId });

  await author.goto('/studio');
  await author.evaluate(async () => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('gioi-thieu', { create: true });
    const stream = await (await root.getFileHandle('index.html', { create: true })).createWritable();
    await stream.write('<h1>Cũ</h1>\n');
    await stream.close();
    Object.assign(window, { showDirectoryPicker: async () => root });
  });
  await button(author, 'Kết nối thư mục').click();
  const canvas = author.getByRole('region', { name: 'Nội dung' });
  const nodes = canvas.getByRole('listitem');
  await expect(nodes).toHaveText([/Yêu cầu/, /Code Agent.*chưa chạy/i, /Qwen thử.*Ollama/, /File thay đổi/, /Bạn duyệt/, /Ghi vào thư mục/]);
  await author.getByRole('switch', { name: 'Tự động duyệt' }).click();
  await expect(author.getByRole('switch', { name: 'Tự động duyệt' })).toBeChecked();
  // Nothing has to be chosen: the Code Agent is there already.
  await author.getByLabel('Yêu cầu').fill('Làm trang giới thiệu');
  await author.getByLabel('Yêu cầu').press('Enter');
  await expect(canvas.getByRole('button', { name: /AI cần bạn trả lời/ })).toBeVisible();
  await expect(author.getByRole('region', { name: 'Giao việc cho AI' })).toContainText('Trang giới thiệu dùng màu chủ đạo nào?');
  await shot(author, 'flow-question');
  await expect(author.getByLabel('Yêu cầu')).toBeFocused();
  await author.keyboard.type('Màu xanh');
  await author.keyboard.press('Enter');
  await expect(nodes).toHaveText([/Yêu cầu.*Màu xanh.*\(xong\)/, /Code Agent.*Đã ghi mau\.css.*\(đang chạy\)/, /qwen-test.*Ollama/, /api-design-review.*Skill.*\(xong\)/, /index\.html.*Đã sửa.*\(xong\)/, /mau\.css.*File mới.*\(xong\)/, /Tự động duyệt/, /Ghi vào thư mục/]);
  // The files are on disk while the agent still works.
  await expect(async () => expect(await author.evaluate(async () => (await (await navigator.storage.getDirectory()).getDirectoryHandle('gioi-thieu')).getFileHandle('mau.css').then(() => true, () => false))).toBe(true)).toPass({ timeout: 2500, intervals: [100] });
  await expect(nodes.filter({ hasText: 'Code Agent' })).toContainText('(đang chạy)');
  await shot(author, 'flow-running');
  await expect(author.getByRole('status')).toContainText(/Đã ghi [12] file vào thư mục gioi-thieu\./);
  await expect(nodes.filter({ hasText: '(xong)' })).toHaveCount(8);
  await shot(author, 'flow-done');
  expect(await author.evaluate(async () => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('gioi-thieu');
    return Promise.all(['index.html', 'mau.css'].map(async (name) => (await (await root.getFileHandle(name)).getFile()).text()));
  })).toEqual(['<h1>Giới thiệu</h1>\n<link rel="stylesheet" href="mau.css">\n', 'h1 { color: green; }\n']);

  // One click takes a file back, on disk too.
  await canvas.getByRole('button', { name: /mau\.css/ }).click();
  await button(author, 'Hoàn tác').click();
  await expect(author.getByRole('status')).toContainText('Đã ghi 1 file');
  expect(await author.evaluate(async () => (await (await navigator.storage.getDirectory()).getDirectoryHandle('gioi-thieu')).getFileHandle('mau.css').then(() => true, () => false))).toBe(false);
  await button(author, 'Quy trình').click();
  await button(author, 'Phóng to sơ đồ').click();
  await button(author, 'Xem vừa sơ đồ').click();
  await author.setViewportSize({ width: 390, height: 844 });
  await button(author, 'Quy trình').click();
  expect(await author.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await shot(author, 'flow-mobile');
});

test('automation without n8n: describe, see the steps, change by chat and by form, and learn what is missing', async ({ browser }) => {
  const author = await signIn(browser, 'author');
  await author.getByRole('link', { name: 'Automation Studio' }).click();
  await expect(author.getByRole('region', { name: 'Trạng thái dịch vụ' })).toContainText('Chưa sẵn sàng n8n thật: Chưa bật.');
  await author.getByRole('link', { name: 'Tạo quy trình' }).click();
  await author.getByLabel('Yêu cầu').fill('Mỗi ngày lúc 8 giờ sáng theo giờ Việt Nam, lấy đơn đã thanh toán hôm qua, tính tổng doanh thu và gửi báo cáo cho nhóm Kế toán trên Telegram.');
  await author.getByRole('combobox', { name: /^Agent/ }).selectOption({ label: 'Design Agent (Claude Opus 5.6)' });
  await expect(button(author, 'Nhờ AI soạn')).toBeDisabled();
  await button(author, 'Cho phép với quy trình này').click();
  await button(author, 'Nhờ AI soạn').click();

  const diagram = author.getByRole('region', { name: 'Sơ đồ' });
  await expect(diagram.getByRole('listitem')).toHaveText([/08:00 hằng ngày.*Asia\/Ho_Chi_Minh/, /Lấy đơn hôm qua.*chưa chọn kết nối/, /Lọc đã thanh toán/, /Đếm và tính tổng/, /Soạn tin/, /Gửi Telegram.*chưa chọn kết nối/]);
  await expect(diagram).toContainText('Nếu được bật, lần chạy tiếp theo là');
  await expect(author.getByText('Chưa gửi duyệt được: Chưa chọn nguồn đơn hàng. Chưa chọn nhóm Telegram nhận tin.')).toBeVisible();
  await expect(button(author, 'Gửi yêu cầu duyệt v1')).toBeDisabled();
  await shot(author, 'automation-draft');

  await author.getByLabel('Yêu cầu').fill('Đổi giờ thành 8 giờ 30, còn lại giữ nguyên.');
  await author.getByRole('combobox', { name: /^Agent/ }).selectOption({ label: 'Design Agent (Claude Opus 5.6)' });
  await button(author, 'Gửi cho AI').click();
  await expect(author.getByText('Đã đổi giờ chạy thành 08:30.')).toBeVisible();
  await expect(author.getByRole('group', { name: 'Khác biệt' }).getByRole('listitem')).toHaveText(['Lịch: 08:00 hằng ngày → 08:30 hằng ngày']);
  // Only the schedule is marked.
  await expect(diagram.getByText('đã đổi')).toHaveCount(1);
  await expect(diagram.getByRole('listitem').first()).toContainText('đã đổi');

  await diagram.getByRole('button', { name: /Soạn tin/ }).click();
  await author.getByLabel('Tiêu đề tin').fill('Doanh thu cửa hàng');
  await expect(author.getByRole('group', { name: 'Khác biệt' })).toContainText('Thay đổi chưa lưu so với v2');
  await button(author, 'Lưu thành v3').click();
  await expect(author.getByRole('group', { name: 'Khác biệt' })).toContainText('v3 khác v2');
  await button(author, 'Chạy thử v3').click();
  await expect(author.getByRole('alert')).toContainText('Automation chưa được bật trên máy này');
  await author.getByRole('tab', { name: 'Phiên bản' }).click();
  await button(author, 'Quay lại v1').click();
  await expect(author.getByRole('cell', { name: /^v4/ })).toBeVisible();
  await expect(diagram).toContainText('08:00 hằng ngày');

  await author.setViewportSize({ width: 390, height: 844 });
  expect(await author.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await shot(author, 'automation-mobile');
});
