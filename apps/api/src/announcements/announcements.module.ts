import { Module } from '@nestjs/common';

import { AdminAnnouncementsController, AnnouncementsController } from './announcements.controller';
import { AnnouncementsService } from './announcements.service';

@Module({
  controllers: [AdminAnnouncementsController, AnnouncementsController],
  providers: [AnnouncementsService],
})
export class AnnouncementsModule {}
