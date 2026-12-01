import { Module } from '@nestjs/common';

import { AdminHomepageController, HomepageController } from './homepage.controller';
import { HeroBackdropService } from './hero-backdrop.service';

@Module({
  controllers: [HomepageController, AdminHomepageController],
  providers: [HeroBackdropService],
  exports: [HeroBackdropService],
})
export class HomepageModule {}
