import { Module } from '@nestjs/common';

import { AdminBannerController, BannerController } from './banner.controller';
import { BannerService } from './banner.service';

@Module({
  controllers: [AdminBannerController, BannerController],
  providers: [BannerService],
})
export class BannerModule {}
