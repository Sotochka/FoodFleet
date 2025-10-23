import { Body, Controller, Logger, Post } from "@nestjs/common";
import { OrdersService } from "./orders.service";
import { CreateOrderDto } from "./dto/create-user.dto";

@Controller("orders")
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Post()
  createOrder(@Body() order: CreateOrderDto) {
    Logger.log("Order received", order);
    this.ordersService.createOrderEvent(order);
    return order;
  }
}
