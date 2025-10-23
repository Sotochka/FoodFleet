import { IsNotEmpty, IsString } from "class-validator";

export class CreateOrderDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsNotEmpty()
  price: number;
  items: OrderItems[];
}

export class OrderItems {
  @IsString()
  @IsNotEmpty()
  name: string;
}
