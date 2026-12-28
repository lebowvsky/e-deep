import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule, type TypeOrmModuleOptions } from '@nestjs/typeorm';
import type { AppConfigService } from '../config/app-config.service';
import type { DatabaseEnvironment } from '../config/environment';
import { buildServerDataSourceOptions } from './server-data-source.options';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      // The HTTP server only: its session timeouts never reach the CLIs nor the migrations.
      useFactory: (config: AppConfigService): TypeOrmModuleOptions =>
        buildServerDataSourceOptions(readDatabaseEnvironment(config)),
    }),
  ],
})
export class DatabaseModule {}

function readDatabaseEnvironment(config: AppConfigService): DatabaseEnvironment {
  return {
    DATABASE_HOST: config.get('DATABASE_HOST', { infer: true }),
    DATABASE_PORT: config.get('DATABASE_PORT', { infer: true }),
    DATABASE_USER: config.get('DATABASE_USER', { infer: true }),
    DATABASE_PASSWORD: config.get('DATABASE_PASSWORD', { infer: true }),
    DATABASE_NAME: config.get('DATABASE_NAME', { infer: true }),
  };
}
