import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";
import { MicroserviceOptions, Transport } from "@nestjs/microservices";
import { Logger } from "@nestjs/common";

async function bootstrap() {
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(
    AppModule,
    {
      transport: Transport.KAFKA,
      options: {
        client: {
          clientId: 'orders-worker',
          brokers: ['localhost:9092'],
        },
        consumer: {
          groupId: 'order-consumer-group',
        },
      },
    },
  );
  await app.listen();
}

Logger.log("Order worker is listening to KAFKA");
bootstrap();
