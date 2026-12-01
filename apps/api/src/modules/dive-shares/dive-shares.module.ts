import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DiveShare } from './dive-share.entity';
import { SharesController } from './shares.controller';
import { SharesService } from './shares.service';

/**
 * The recipient's side of the dive proposals (D80). Creating, withdrawing and accepting proposals
 * happen while a dive is written (`reconcileSharesIn`, `acceptShareIn`, called by the dives
 * module in its transaction): no service of this module is needed there.
 */
@Module({
  imports: [TypeOrmModule.forFeature([DiveShare])],
  controllers: [SharesController],
  providers: [SharesService],
})
export class DiveSharesModule {}
