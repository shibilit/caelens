import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  PayableStatus,
  ReturnKind,
  ReturnStatus,
  ReturnedCondition,
  ShipmentStatus,
  ShippingPayer,
} from '@caelens/database';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

// ---------------------------------------------------------------------------
// Suppliers
// ---------------------------------------------------------------------------

export class UpsertSupplierDto {
  @ApiProperty({ example: 'Bangalore Apparel Co.' })
  @IsString()
  @MaxLength(160)
  name!: string;

  @ApiProperty({ example: 'BLR01', description: 'Short code used on dispatch paperwork.' })
  @IsString()
  @MaxLength(40)
  @Matches(/^[A-Za-z0-9-]+$/, { message: 'Letters, digits and hyphens only' })
  code!: string;

  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(160) contactName?: string;
  @ApiPropertyOptional() @IsOptional() @IsEmail() @MaxLength(320) email?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) phone?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) addressLine1?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) city?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) state?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(12) postalCode?: string;

  @ApiPropertyOptional({
    description: 'The agreement in words — payment terms, who bears courier charges, returns.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  paymentTerms?: string;

  @ApiPropertyOptional({
    description: 'Days after delivery before a payable becomes eligible. 0 means on delivery.',
    default: 0,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(180)
  settlementDays?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpsertSupplierProductDto {
  @ApiProperty()
  @IsUUID()
  variantId!: string;

  @ApiPropertyOptional({ description: "The supplier's own code for it." })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  supplierSku?: string;

  @ApiProperty({ description: 'Paise. What CAELENS pays, not what the customer pays.' })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  costPricePaise!: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isPreferred?: boolean;
}

// ---------------------------------------------------------------------------
// Dispatch and shipment
// ---------------------------------------------------------------------------

export class CreateDispatchDto {
  @ApiProperty()
  @IsUUID()
  supplierId!: string;

  @ApiPropertyOptional({ description: 'Anything the supplier should know.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}

export class ConfirmDispatchDto {
  @ApiPropertyOptional({ description: 'What the supplier said back.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  supplierNote?: string;
}

export class RejectDispatchDto {
  @ApiProperty({ description: 'Why they could not fulfil it.' })
  @IsString()
  @MaxLength(300)
  reason!: string;
}

export class ShipDispatchDto {
  @ApiPropertyOptional({ example: 'Delhivery' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  courierName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  trackingNumber?: string;

  @ApiPropertyOptional({ description: 'Where the customer can follow it.' })
  @IsOptional()
  @IsString()
  @MaxLength(600)
  trackingUrl?: string;

  @ApiPropertyOptional({ description: 'Paise. What the courier actually charged.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10_000_000)
  shippingCostPaise?: number;

  @ApiPropertyOptional({ enum: ShippingPayer, default: ShippingPayer.SUPPLIER })
  @IsOptional()
  @IsEnum(ShippingPayer)
  shippingPaidBy?: ShippingPayer;

  @ApiPropertyOptional({
    description:
      'True when the supplier bears the courier charge. False adds it to what CAELENS owes them.',
    default: true,
  })
  @IsOptional()
  @IsBoolean()
  supplierPaysShipping?: boolean;

  @ApiPropertyOptional({ description: 'Promised delivery date, for "arriving by".' })
  @IsOptional()
  @IsDateString()
  expectedAt?: string;
}

export class RecordShipmentEventDto {
  @ApiProperty({ enum: ShipmentStatus })
  @IsEnum(ShipmentStatus)
  status!: ShipmentStatus;

  @ApiProperty({ example: 'Arrived at the Bengaluru hub.' })
  @IsString()
  @MaxLength(400)
  description!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  location?: string;

  @ApiPropertyOptional({ description: 'When the courier says it happened, if not now.' })
  @IsOptional()
  @IsDateString()
  occurredAt?: string;

  @ApiPropertyOptional({ description: "'MANUAL', or the name of a courier integration." })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  source?: string;
}

// ---------------------------------------------------------------------------
// Payables
// ---------------------------------------------------------------------------

export class HoldPayableDto {
  @ApiProperty({ description: 'Why it is being withheld. Required.' })
  @IsString()
  @MaxLength(300)
  reason!: string;
}

export class AdjustPayableDto {
  @ApiPropertyOptional({ description: 'Paise withheld — damage, a short delivery.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  deductionPaise?: number;

  @ApiPropertyOptional({
    description: 'Paise. Courier charges being added to what CAELENS owes.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10_000_000)
  shippingAdjustmentPaise?: number;

  @ApiPropertyOptional({ description: 'Required when a deduction is made.' })
  @IsOptional()
  @IsString()
  @MaxLength(400)
  deductionNote?: string;
}

export class SettlePayablesDto {
  @ApiProperty({ type: [String], description: 'The payables this transfer covers.' })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @IsUUID('all', { each: true })
  payableIds!: string[];

  @ApiProperty({ description: 'Bank reference or UTR, so a dispute can be traced.' })
  @IsString()
  @MaxLength(120)
  reference!: string;

  @ApiPropertyOptional({ example: 'NEFT' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  method?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  paidAt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}

export class PayableQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  supplierId?: string;

  @ApiPropertyOptional({ enum: PayableStatus })
  @IsOptional()
  @IsEnum(PayableStatus)
  status?: PayableStatus;
}

// ---------------------------------------------------------------------------
// Returns
// ---------------------------------------------------------------------------

export class ReturnLineDto {
  @ApiProperty()
  @IsUUID()
  orderItemId!: string;

  @ApiProperty({ minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10)
  quantity!: number;
}

export class RequestReturnDto {
  @ApiProperty({ type: [ReturnLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => ReturnLineDto)
  items!: ReturnLineDto[];

  @ApiProperty({ example: 'The fit was not right.' })
  @IsString()
  @MaxLength(300)
  reason!: string;

  @ApiPropertyOptional({ enum: ReturnKind, default: ReturnKind.REFUND })
  @IsOptional()
  @IsEnum(ReturnKind)
  kind?: ReturnKind;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  customerNote?: string;
}

export class ApproveReturnDto {
  @ApiPropertyOptional({
    description: 'Paise. Defaults to the value of the lines being returned.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  approvedRefundPaise?: number;

  @ApiPropertyOptional({ description: 'Staff only.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  internalNote?: string;
}

export class RejectReturnDto {
  @ApiProperty({ description: 'Shown to the customer. Required.' })
  @IsString()
  @MaxLength(300)
  reason!: string;
}

export class ReceiveReturnLineDto {
  @ApiProperty()
  @IsUUID()
  returnItemId!: string;

  @ApiProperty({ enum: ReturnedCondition })
  @IsEnum(ReturnedCondition)
  condition!: ReturnedCondition;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(400)
  note?: string;
}

export class ReceiveReturnDto {
  @ApiProperty({ type: [ReceiveReturnLineDto], description: 'Every item, with its condition.' })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => ReceiveReturnLineDto)
  items!: ReceiveReturnLineDto[];
}

export class ReturnQueryDto {
  @ApiPropertyOptional({ enum: ReturnStatus })
  @IsOptional()
  @IsEnum(ReturnStatus)
  status?: ReturnStatus;
}
