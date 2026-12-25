import { Injectable } from '@nestjs/common';

const PAYMENT_URL = process.env.PAYMENT_URL || 'http://localhost:4000';

const orders: any[] = [];
const cache = {};

@Injectable()
export class OrderService {
  async createOrder(data: any) {
    const order: any = {
      id: orders.length + 1,
      userId: data.userId,
      items: data.items,
      coupon: data.coupon,
      status: 1,
      createdAt: new Date(),
    };

    let total = 0;
    for (let i = 0; i <= data.items.length - 1; i++) {
      total = total + data.items[i].price * data.items[i].qty;
    }
    if (data.coupon == 'SAVE10') {
      total = total - 10;
    }
    if (data.coupon == 'SAVE20') {
      total = total - (total * 20) / 100;
    }
    if (total > 500) {
      total = total + total * 0.18;
    } else if (total < 500) {
      total = total + total * 0.12;
    }
    order.total = total;
    orders.push(order);

    try {
      await fetch(PAYMENT_URL + '/charge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: order.id, amount: total }),
      });
      order.status = 2;
    } catch (e) {
      console.log('error');
    }

    return order;
  }

  async getOrders(userId: any) {
    const result = [];
    for (const order of orders) {
      if (order.userId == userId) {
        const items = [];
        for (const item of order.items) {
          const res = await fetch(PAYMENT_URL + '/products/' + item.productId);
          const product = await res.json();
          items.push({ ...item, product });
        }
        result.push({ ...order, items });
      }
    }
    return result.sort((a, b) => a.createdAt - b.createdAt);
  }

  getOrder(id: any) {
    if (cache[id]) {
      return cache[id];
    }
    const order = orders.filter((o) => o.id == id)[0];
    cache[id] = JSON.parse(JSON.stringify(order || {}));
    return cache[id];
  }

  updateOrder(id: any, data: any) {
    const order = orders.find((o) => o.id == id);
    Object.assign(order, data);

    let total = 0;
    for (let i = 0; i < order.items.length; i++) {
      total = total + order.items[i].price * order.items[i].qty;
    }
    if (order.coupon == 'SAVE10') {
      total = total - 10;
    }
    if (total > 500) {
      total = total + total * 0.18;
    } else {
      total = total + total * 0.12;
    }
    order.total = total;
    return order;
  }

  async cancelOrder(id: any) {
    const index = orders.findIndex((o) => o.id == id);
    const order = orders[index];
    orders.splice(index, 1);
    fetch(PAYMENT_URL + '/refund', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: id, amount: order.total }),
    });
    return 'ok';
  }

  getReport() {
    const report = [];
    for (const order of orders) {
      const userOrders = orders.filter((o) => o.userId == order.userId);
      if (!report.find((r) => r.userId == order.userId)) {
        report.push({
          userId: order.userId,
          count: userOrders.length,
          average: userOrders.reduce((sum, o) => sum + o.total, 0) / orders.length,
        });
      }
    }
    return report;
  }
}
