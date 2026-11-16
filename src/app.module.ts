import { Module, type DynamicModule } from '@nestjs/common';
import { CONFIG, type AppConfig } from './config';
import { ACCOUNTS_GATEWAY, type AccountsGateway, UnavailableAccountsGateway } from './accounts/accounts.gateway';
import { GrpcAccountsGateway } from './accounts/grpc-accounts.gateway';
import { AuthService } from './auth/auth.service';
import { AccessGuard } from './security/access.guard';
import { RequestLimiter } from './security/request-limiter';
import { TokenService } from './security/token.service';

@Module({})
export class AppModule {
  static configure(config: AppConfig, accounts?: AccountsGateway): DynamicModule {
    return { module: AppModule, providers: [
      { provide: CONFIG, useValue: config },
      { provide: ACCOUNTS_GATEWAY, useFactory: () => accounts ?? (config.accountsProtoPath
        ? new GrpcAccountsGateway(config) : new UnavailableAccountsGateway()) },
      AuthService, AccessGuard, RequestLimiter, TokenService,
    ] };
  }
}
