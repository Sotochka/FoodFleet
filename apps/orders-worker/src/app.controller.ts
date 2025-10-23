import { Controller, Get, Logger } from "@nestjs/common";
import { AppService } from "./app.service";
import { MessagePattern, Payload } from "@nestjs/microservices";

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  @MessagePattern("order-created")
  handleOrderCreated(@Payload() order: any) {
    console.log("[Order-service]: Received new order:", order);
  }
}
