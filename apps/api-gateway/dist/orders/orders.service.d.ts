import { ClientKafka } from "@nestjs/microservices";
export declare class OrdersService {
    private readonly kafkaClient;
    constructor(kafkaClient: ClientKafka);
    createOrderEvent(order: any): void;
}
