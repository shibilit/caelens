import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, Length, Matches, MaxLength } from 'class-validator';

const trimmed = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class UpsertCampaignDto {
  @ApiProperty({ example: 'New overshirts have landed' })
  @Transform(trimmed)
  @IsString()
  @Length(1, 150, { message: 'Give it a subject of up to 150 characters' })
  // A line break in a subject is a way to smuggle in other mail headers.
  @Matches(/^[^\r\n]*$/, { message: 'The subject must be one line' })
  subject!: string;

  @ApiProperty({ description: 'Plain text. Blank lines separate paragraphs.' })
  @Transform(trimmed)
  @IsString()
  @MaxLength(20_000)
  @Length(1, 20_000, { message: 'Write the message' })
  body!: string;
}

export class CampaignDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  subject!: string;

  @ApiProperty()
  body!: string;

  @ApiProperty({ enum: ['DRAFT', 'SENDING', 'SENT'] })
  status!: 'DRAFT' | 'SENDING' | 'SENT';

  @ApiProperty()
  createdAt!: string;

  @ApiProperty({ nullable: true, type: String })
  sentAt!: string | null;

  @ApiProperty()
  recipientCount!: number;

  @ApiProperty()
  sentCount!: number;

  @ApiProperty()
  failedCount!: number;

  @ApiProperty({ description: 'Unsubscribed before their turn came.' })
  skippedCount!: number;
}

export class CampaignListDto {
  @ApiProperty({ type: [CampaignDto] })
  items!: CampaignDto[];

  @ApiProperty({ description: 'Who a campaign sent now would go to.' })
  subscriberCount!: number;
}
