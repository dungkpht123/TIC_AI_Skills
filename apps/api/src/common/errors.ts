import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { Response } from 'express';
import { Prisma } from '../generated/prisma/client.ts';
import { context } from './context.ts';

/** Every error the API answers with on purpose. `message` is shown to the user, `code` is for the web app. */
export class ApiException extends HttpException {
  constructor(status: number, code: string, message: string, details?: Record<string, unknown>) {
    super({ statusCode: status, code, message, details }, status);
  }
}
export function fail(status: number, code: string, message: string, details?: Record<string, unknown>): never {
  throw new ApiException(status, code, message, details);
}
export const notFound = (): never => fail(404, 'NOT_FOUND', 'Không tìm thấy dữ liệu hoặc bạn không có quyền xem.');
export const rule = (message: string, code = 'RULE_VIOLATED', details?: Record<string, unknown>): never => fail(422, code, message, details);
export const found = <T>(row: T | null | undefined): T => row ?? notFound();

function fromDatabase(error: unknown): ApiException | null {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return null;
  if (error.code === 'P2002') return new ApiException(409, 'DUPLICATE', 'Dữ liệu này đã tồn tại.');
  if (error.code === 'P2003') return new ApiException(422, 'RULE_VIOLATED', 'Dữ liệu liên kết không tồn tại hoặc đang được dùng.');
  return null;
}

@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger('Error');

  catch(error: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    const known = error instanceof ApiException ? error : fromDatabase(error);
    if (known) return void response.status(known.getStatus()).json(known.getResponse());
    // body-parser throws plain errors that carry a status.
    const status = error instanceof HttpException ? error.getStatus() : Number((error as { status?: unknown } | null)?.status ?? 500);
    if (status >= 400 && status < 500) {
      const message =
        status === 429 ? 'Bạn thao tác quá nhanh. Vui lòng thử lại sau một phút.'
        : status === 413 ? 'Dữ liệu gửi lên quá lớn.'
        : status === 404 ? 'Không tìm thấy dữ liệu.'
        : 'Dữ liệu gửi lên không hợp lệ.';
      return void response.status(status).json({ statusCode: status, code: 'REQUEST_REJECTED', message });
    }
    // Database errors can quote row contents, so only their type and code are logged.
    const { correlationId } = context();
    const isDatabase = error instanceof Error && error.name.startsWith('PrismaClient');
    this.logger.error(`[${correlationId}] ${isDatabase ? `${error.name} ${(error as { code?: string }).code ?? ''}` : error instanceof Error ? error.stack : 'Unknown error'}`);
    return void response.status(500).json({ statusCode: 500, code: 'INTERNAL', message: 'Máy chủ gặp lỗi. Vui lòng thử lại.', details: { correlationId } });
  }
}
