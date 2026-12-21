import 'dotenv/config';
import 'reflect-metadata';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.ts';
import { explicitCors, securityHeaders } from './legacy/security/security.ts';
import { LegacyApiAdapter } from './modules/legacy/legacy-api.adapter.ts';
import { dbStore } from './infrastructure/persistence/techboutique.store.ts';
import { PostgresPersistence } from './infrastructure/persistence/postgres.persistence.ts';
import { shouldUsePostgres } from './infrastructure/persistence/postgres.config.ts';
import { BackupScheduler } from './infrastructure/persistence/backup.scheduler.ts';

const port = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

export interface NestApplicationOptions {
  serveFrontend?: boolean;
}

export async function createNestApplication(options: NestApplicationOptions = {}): Promise<NestExpressApplication> {
  const application = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false, abortOnError: false });
  const expressApplication = application.getHttpAdapter().getInstance() as Express;
  expressApplication.set('trust proxy', 1);
  expressApplication.disable('x-powered-by');
  // Messaging attachments (photos/files/videos) are uploaded as base64 JSON and
  // need a larger body limit than the default API payloads.
  expressApplication.use('/api/v1/messaging/upload', express.json({ limit: '30mb' }));
  expressApplication.use('/api/v1/client/reviews/upload', express.json({ limit: '8mb' }));
  expressApplication.use('/api/v1', securityHeaders, explicitCors, express.json({
    limit: '2mb',
    verify: (req: express.Request, _res, buf: Buffer) => {
      // Store raw body for webhook signature verification (HMAC on exact bytes).
      (req as unknown as { rawBody?: string }).rawBody = buf.toString('utf8');
    },
  }));
  application.get(LegacyApiAdapter).mount(expressApplication);
  if (options.serveFrontend) await configureFrontend(application);
  await application.init();
  return application;
}

async function configureFrontend(application: NestExpressApplication): Promise<void> {
  const expressApplication = application.getHttpAdapter().getInstance() as Express;
  const frontendDirectory = path.resolve(process.cwd(), 'frontend');

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      root: frontendDirectory,
      configFile: path.join(frontendDirectory, 'vite.config.ts'),
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    expressApplication.get('/@vite/client', async (_request: Request, response: Response, next: NextFunction) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result) return next();
        response.type('application/javascript').send(result.code.replace(
          'transport.connect(createHMRHandler(handleMessage));',
          '/* HMR WebSocket disabled */',
        ));
      } catch (error) {
        next(error);
      }
    });
    expressApplication.use((request, response, next) => {
      if (request.path.startsWith('/api/')) return next();
      return vite.middlewares(request, response, next);
    });
    application.getHttpServer().once('close', () => void vite.close());
    return;
  }

  const distDirectory = path.join(frontendDirectory, 'dist');
  expressApplication.use(express.static(distDirectory));
  // SPA fallback: serve index.html for any non-API GET request.
  // Uses middleware (not app.get('*')) for Express 5 / path-to-regexp v8 compatibility.
  expressApplication.use((request: Request, response: Response, next: NextFunction) => {
    if (request.method !== 'GET' || request.path.startsWith('/api/')) return next();
    const indexFile = path.join(distDirectory, 'index.html');
    if (fs.existsSync(indexFile)) return response.sendFile(indexFile);
    return response.status(404).send('Build output not found. Run npm run build.');
  });
}

export async function bootstrap(options: { port?: number; serveFrontend?: boolean } = {}): Promise<void> {
  const isProduction = process.env.NODE_ENV === 'production';

  if (shouldUsePostgres()) {
    if (isProduction && (process.env.SESSION_SECRET?.trim().length ?? 0) < 32) {
      throw new Error('SESSION_SECRET must be configured in production when using PostgreSQL.');
    }
    try {
      const pg = new PostgresPersistence(process.env.DATABASE_URL);
      await dbStore.attachPostgres(pg, { preferRemote: true });
      console.log('PostgreSQL durable persistence attached.');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.warn(
        '[bootstrap] PostgreSQL is configured but unavailable — continuing with local store:',
        message,
      );
      dbStore.fallbackToLocalSqlite();
    }
  }

  const application = await createNestApplication({ serveFrontend: options.serveFrontend ?? true });
  application.enableShutdownHooks();

  const backupScheduler = new BackupScheduler();
  backupScheduler.start();

  const httpServer = application.getHttpServer();
  const shutdown = async () => {
    backupScheduler.stop();
    try {
      await dbStore.closeRemote();
    } finally {
      process.exit(0);
    }
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
  httpServer.on('close', () => {
    backupScheduler.stop();
    void dbStore.closeRemote();
  });

  const listeningPort = options.port ?? port;
  await application.listen(listeningPort, '0.0.0.0');
  console.log(`TechBoutique NestJS API running on http://0.0.0.0:${listeningPort}`);
}

const invokedFile = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (invokedFile === fileURLToPath(import.meta.url)) {
  void bootstrap().catch((error: unknown) => {
    console.error('Failed to start TechBoutique:', error);
    process.exit(1);
  });
}
