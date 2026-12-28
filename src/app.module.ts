import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { UserController } from './user.controller';
import { UserService } from './user.service';
import { ProductController } from './product/product.controller';
import { ProductService } from './product/product.service';
import { OrderModule } from './order/order.module';
import { InvoicesModule } from './invoices/invoices.module';
import { TasksModule } from './tasks/tasks.module';
import { ApiExceptionFilter } from './common/api-exception.filter';

@Module({
  imports: [OrderModule, InvoicesModule, TasksModule],
  controllers: [UserController,AppController, ProductController],
  providers: [
    AppService,
    UserService,
    ProductService,
    { provide: APP_FILTER, useClass: ApiExceptionFilter },
  ],
})
export class AppModule {}
