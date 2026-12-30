import { Injectable } from '@nestjs/common';
import { rule } from '../../common/errors.ts';
import { config } from '../../config.ts';
import { N8nClient, N8nError } from './n8n.client.ts';

/** The two n8n: `main` runs approved workflows, `preview` only ever sees sample data. */
@Injectable()
export class Instances {
  readonly main = new N8nClient(config.automation.main, 'n8n');
  readonly preview = new N8nClient(config.automation.preview, 'n8n-preview');

  requireEnabled() {
    if (!config.automation.enabled) rule('Automation chưa được bật trên máy này. Bản nháp vẫn lưu được; người quản trị cần cấu hình n8n rồi đặt AUTOMATION_ENABLED=true.', 'AUTOMATION_OFF');
  }
  async state(client: N8nClient): Promise<{ isHealthy: boolean; isAuthorized: boolean; message: string | null }> {
    if (!config.automation.enabled) return { isHealthy: false, isAuthorized: false, message: 'Chưa bật.' };
    if (!(await client.isHealthy())) return { isHealthy: false, isAuthorized: false, message: 'Không kết nối được. Hãy mở Docker Desktop rồi chạy pnpm automation:up.' };
    try {
      await client.credentials();
      return { isHealthy: true, isAuthorized: true, message: null };
    } catch (error) {
      return { isHealthy: true, isAuthorized: false, message: error instanceof N8nError ? error.message : 'Không đọc được câu trả lời.' };
    }
  }
}
