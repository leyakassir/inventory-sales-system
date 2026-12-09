import { Module } from '@nestjs/common';
import { WriteOffsController } from './write-offs.controller.js';
import { WriteOffsService } from './write-offs.service.js';

@Module({ controllers: [WriteOffsController], providers: [WriteOffsService] })
export class WriteOffsModule {}
