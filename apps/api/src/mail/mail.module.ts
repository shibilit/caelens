import { Global, Module } from '@nestjs/common';

import { MailService } from './mail.service';

/** Global: auth, orders, payments and fulfilment all send mail. */
@Global()
@Module({
  providers: [MailService],
  exports: [MailService],
})
export class MailModule {}
