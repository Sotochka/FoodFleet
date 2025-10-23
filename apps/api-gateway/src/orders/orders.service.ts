import { Inject, Injectable } from "@nestjs/common";
import { ClientKafka } from "@nestjs/microservices";

@Injectable()
export class OrdersService {
  constructor(
    @Inject("KAFKA_SERVICE") private readonly kafkaClient: ClientKafka,
  ) {}

  createOrderEvent(order: any) {
    console.log("Order created");
    this.kafkaClient.emit("order-created", order);
  }
}
