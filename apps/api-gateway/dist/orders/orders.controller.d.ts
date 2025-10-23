import { OrdersService } from "./orders.service";
import { CreateOrderDto } from "./dto/create-user.dto";
export declare class OrdersController {
    private readonly ordersService;
    constructor(ordersService: OrdersService);
    createOrder(order: CreateOrderDto): CreateOrderDto;
}
