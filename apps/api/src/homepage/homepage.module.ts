import { Module } from '@nestjs/common';

import { HeroAssetService } from './hero-asset.service';
import { AdminHomepageController, HomepageController } from './homepage.controller';

@Module({
  controllers: [HomepageController, AdminHomepageController],
  providers: [HeroAssetService],
  exports: [HeroAssetService],
})
export class HomepageModule {}
