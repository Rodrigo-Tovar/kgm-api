import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../prisma/prisma.module';
import { UsuariosController } from './usuarios.controller';
import { RegistroController } from './registro.controller';
import { UsuariosService } from './usuarios.service';

@Module({
  imports: [AuthModule, PrismaModule],
  controllers: [UsuariosController, RegistroController],
  providers: [UsuariosService],
})
export class UsuariosModule {}
