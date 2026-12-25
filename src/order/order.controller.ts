import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { OrderService } from './order.service';

@Controller('order')
export class OrderController {
  constructor(private readonly orderService: OrderService) {}

  @Post('createOrder')
  async create(@Body() body: any) {
    try {
      return await this.orderService.createOrder(body);
    } catch (e) {
      return { success: false, message: 'Something went wrong' };
    }
  }

  @Get('list')
  async list(@Query('user_id') userId: any) {
    return { data: await this.orderService.getOrders(userId) };
  }

  @Get('report')
  report() {
    return this.orderService.getReport();
  }

  @Get('cancel/:id')
  cancel(@Param('id') id: any) {
    return this.orderService.cancelOrder(id);
  }

  @Get(':id')
  getOne(@Param('id') id: any) {
    return this.orderService.getOrder(id);
  }

  @Post('update_order/:orderId')
  update(@Param('orderId') orderId: any, @Body() body: any) {
    return this.orderService.updateOrder(orderId, body);
  }
}
