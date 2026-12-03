import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../common/types/authenticated-user';
import { AddressesService } from './addresses.service';
import { AddressDto, UpsertAddressDto } from './dto/address.dto';

/**
 * The signed-in customer's address book.
 *
 * Every route works on the caller's own addresses — the user id comes from the
 * verified access token, never from the path — so there is no id a customer
 * could change to read someone else's.
 */
@ApiTags('addresses')
@Controller('addresses')
export class AddressesController {
  constructor(private readonly addresses: AddressesService) {}

  @Get()
  @ApiOperation({ summary: 'Your saved addresses' })
  @ApiOkResponse({ type: [AddressDto] })
  async list(@CurrentUser() user: AuthenticatedUser): Promise<AddressDto[]> {
    return this.addresses.list(user.id);
  }

  @Post()
  @ApiOperation({ summary: 'Save an address' })
  @ApiOkResponse({ type: AddressDto })
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpsertAddressDto,
  ): Promise<AddressDto> {
    return this.addresses.create(user.id, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update an address' })
  @ApiOkResponse({ type: AddressDto })
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpsertAddressDto,
  ): Promise<AddressDto> {
    return this.addresses.update(user.id, id, dto);
  }

  @Post(':id/default')
  @ApiOperation({ summary: 'Use this address by default' })
  @ApiOkResponse({ type: AddressDto })
  async makeDefault(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AddressDto> {
    return this.addresses.makeDefault(user.id, id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove an address' })
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.addresses.remove(user.id, id);
  }
}
