import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import type { AuthenticatedRequest } from '../../common/authenticated-user.js';
import { CurrentUser } from '../../common/authenticated-user.js';
import { Public } from '../../common/public.decorator.js';
import { SessionAuthGuard } from '../../common/session-auth.guard.js';
import type { AuthenticatedUser } from '../../common/authenticated-user.js';
import { FirstOwnerDto } from './dto/first-owner.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { UpdateAccountDto } from './dto/update-account.dto.js';
import { AuthService } from './auth.service.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Get('setup-status')
  getSetupStatus() {
    return this.authService.getSetupStatus();
  }

  @Public()
  @Post('setup')
  createFirstOwner(@Body() input: FirstOwnerDto) {
    return this.authService.createFirstOwner(input);
  }

  @Public()
  @Post('login')
  login(@Body() input: LoginDto) {
    return this.authService.login(input);
  }

  @UseGuards(SessionAuthGuard)
  @Post('logout')
  async logout(@Req() request: AuthenticatedRequest): Promise<{ success: true }> {
    const token = request.headers.authorization?.slice(7).trim() ?? '';
    await this.authService.logout(token);
    return { success: true };
  }

  @UseGuards(SessionAuthGuard)
  @Get('me')
  getCurrentUser(@CurrentUser() user: AuthenticatedUser) {
    return user;
  }

  @UseGuards(SessionAuthGuard)
  @Post('account')
  updateAccount(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: UpdateAccountDto,
  ) {
    return this.authService.updateAccount(user.id, input);
  }
}
