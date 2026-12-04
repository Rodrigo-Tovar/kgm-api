import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PrismaModule } from '../prisma/prisma.module';
import { CONFIGURACION_AUTH, cargarConfiguracionAuth } from './auth.config';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { PasswordService } from './password.service';
import { RolesGuard } from './roles.guard';
import { EscuelaScopeGuard } from './escuela-scope.guard';

@Global()
@Module({
  imports: [
    PrismaModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const auth = cargarConfiguracionAuth(config);
        return {
          secret: auth.accessSecret,
          signOptions: { expiresIn: auth.accessTtlSegundos },
        };
      },
    }),
  ],
  controllers: [AuthController],
  providers: [
    {
      provide: CONFIGURACION_AUTH,
      useFactory: (config: ConfigService) => cargarConfiguracionAuth(config),
      inject: [ConfigService],
    },
    AuthService,
    PasswordService,
    JwtAuthGuard,
    RolesGuard,
    EscuelaScopeGuard,
  ],
  exports: [
    JwtModule,
    JwtAuthGuard,
    RolesGuard,
    EscuelaScopeGuard,
    PasswordService,
  ],
})
export class AuthModule {}
