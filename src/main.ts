// import { NestFactory } from '@nestjs/core';
// import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
// import { AppModule } from './app.module';
// import { configureApp } from './app.setup';

// async function bootstrap() {
//   const app = await NestFactory.create(AppModule);

//   app.enableCors({
//     origin: process.env.FRONTEND_URL || 'http://localhost:5173',
//     credentials: true,
//   });
//   configureApp(app);

//   const config = new DocumentBuilder()
//     .setTitle('Chemical Inventory API')
//     .setDescription('Backend API for the Chemical Inventory System')
//     .setVersion('1.0')
//     .addBearerAuth()
//     .build();
//   SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, config));

//   const port = process.env.PORT || 3000;
//   await app.listen(port);
//   console.log(`API running on: http://localhost:${port}/api`);
//   console.log(`Swagger docs:   http://localhost:${port}/api/docs`);
// }
// bootstrap();

import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.enableCors({
    origin: true,
    credentials: true,
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });
  configureApp(app);

  const config = new DocumentBuilder()
    .setTitle('Chemical Inventory API')
    .setDescription('Backend API for the Chemical Inventory System')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, config));

  const port = process.env.PORT || 3000;
  await app.listen(port);
  console.log(`API running on: http://localhost:${port}/api`);
  console.log(`Swagger docs:   http://localhost:${port}/api/docs`);
}
bootstrap();