import { Module } from '@nestjs/common';

import { AdminCampaignsController } from './campaigns.controller';
import { CampaignsService } from './campaigns.service';
import { AdminNewsletterController, NewsletterController } from './newsletter.controller';
import { NewsletterService } from './newsletter.service';

@Module({
  controllers: [NewsletterController, AdminNewsletterController, AdminCampaignsController],
  providers: [NewsletterService, CampaignsService],
})
export class NewsletterModule {}
