import { Module } from '@nestjs/common';

import { CampaignAdminController, CampaignPublicController } from './campaign.controller';
import { CampaignSelectionService } from './campaign-selection.service';
import { CampaignService } from './campaign.service';
import { HeroAssetService } from './hero-asset.service';
import { AdminHomepageController, HomepageController } from './homepage.controller';

@Module({
  controllers: [
    HomepageController,
    AdminHomepageController,
    CampaignPublicController,
    CampaignAdminController,
  ],
  providers: [HeroAssetService, CampaignSelectionService, CampaignService],
  exports: [HeroAssetService, CampaignSelectionService, CampaignService],
})
export class HomepageModule {}
