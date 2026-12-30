import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { AppModule } from './app.module.ts';
import { runInContext } from './common/context.ts';
import { validation } from './common/dto.ts';
import { ErrorFilter } from './common/errors.ts';
import { config } from './config.ts';

export async function createApp(): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: ['error', 'warn'], bodyParser: false });
  // Behind a web server on the same machine, the caller's address is in X-Forwarded-For.
  app.set('trust proxy', 'loopback');
  app.disable('x-powered-by');
  app.use((_: Request, response: Response, next: NextFunction) => {
    const correlationId = randomUUID();
    response.setHeader('X-Correlation-Id', correlationId);
    runInContext({ correlationId, user: null }, next);
  });
  app.use(helmet());
  app.use(cookieParser());
  // Room for a skill package of 1 MB after JSON escaping.
  app.useBodyParser('json', { limit: '3mb' });
  app.useBodyParser('raw', { limit: '5mb', type: 'application/zip' });
  // A commit from a Git hook. It may hold pictures, which are left out afterwards.
  app.useBodyParser('raw', { limit: '40mb', type: 'application/x-tic-commit' });
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(validation());
  app.useGlobalFilters(new ErrorFilter());
  app.enableShutdownHooks();
  if (!config.isProduction) {
    const document = new DocumentBuilder().setTitle('TIC AI Skills Library API').setVersion('1.0').build();
    SwaggerModule.setup('api/docs', app, () => SwaggerModule.createDocument(app, document));
  }
  return app;
}
