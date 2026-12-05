import { Module } from '@nestjs/common';
import { PrismaModule } from '../../shared/prisma/prisma.module';
import { FirebaseModule } from '../firebase/firebase.module';
import { GamificationModule } from '../gamification/gamification.module';
import { PushService } from './push.service';
import { StudyController } from './study.controller';
import { StudyService } from './study.service';

@Module({
  imports: [PrismaModule, FirebaseModule, GamificationModule],
  controllers: [StudyController],
  providers: [StudyService, PushService],
  exports: [StudyService],
})
export class StudyModule {}
