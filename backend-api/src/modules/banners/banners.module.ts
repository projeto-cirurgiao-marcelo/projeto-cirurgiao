import { Module } from '@nestjs/common';
import { FirebaseModule } from '../firebase/firebase.module';
import { PrismaModule } from '../../shared/prisma/prisma.module';
import { AdminBannersController } from './admin-banners.controller';
import { BannersController } from './banners.controller';
import { BannersService } from './banners.service';

@Module({
  imports: [FirebaseModule, PrismaModule],
  controllers: [AdminBannersController, BannersController],
  providers: [BannersService],
})
export class BannersModule {}
