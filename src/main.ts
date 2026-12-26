import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { WEB_ROOT } from './tasks/tasks-page.controller';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.useStaticAssets(WEB_ROOT, {
    prefix: '/tasks/',
    index: false,
    redirect: false,
  });
  await app.listen(process.env.PORT || 3000);
}
bootstrap();
