import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import { join } from 'node:path';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  const originsPermitidos = (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (
    process.env.NODE_ENV !== 'production' &&
    originsPermitidos.length === 0
  ) {
    originsPermitidos.push(
      'http://localhost:5173',
      'http://localhost:5174',
    );
  }
  if (
    process.env.NODE_ENV === 'production' &&
    originsPermitidos.length === 0
  ) {
    throw new Error(
      'CORS_ORIGINS debe incluir los dominios productivos de los frontends.',
    );
  }
  app.enableCors({
    origin: (origin, callback) => {
      if (!origin || originsPermitidos.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'X-KGM-Portal'],
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  });
  app.use(cookieParser());
  app.useStaticAssets(join(process.cwd(), 'uploads'), { prefix: '/uploads/' });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));

  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
