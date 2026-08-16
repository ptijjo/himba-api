import { Module, forwardRef } from '@nestjs/common';
import { ArtistsModule } from '../artists/artists.module';
import { Hub2Client } from './hub2.client';
import { PaymentsModerationController } from './payments-moderation.controller';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';

@Module({
  imports: [forwardRef(() => ArtistsModule)],
  controllers: [PaymentsController, PaymentsModerationController],
  providers: [PaymentsService, Hub2Client],
  exports: [PaymentsService, Hub2Client],
})
export class PaymentsModule {}
