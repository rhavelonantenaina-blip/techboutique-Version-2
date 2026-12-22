import { Body, Controller, Inject, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { parseCookies } from '../../legacy/security/security.ts';
import { CheckoutService } from './checkout.service.ts';
import { CartReservationDto, CreateOrderDto } from './dto/checkout.dto.ts';

@Controller('api/v1/public')
export class CheckoutController {
  constructor(@Inject(CheckoutService) private readonly checkoutService: CheckoutService) {}

  @Post('cart/reserve')
  reserveStock(@Body() body: CartReservationDto, @Res() response: Response): void {
    const result = this.checkoutService.reserveStock(body);
    if (!result.ok) {
      response.status(409).json({ error: result.error });
      return;
    }
    response.status(200).json(result);
  }

  @Post('orders')
  createOrder(@Body() body: CreateOrderDto, @Req() request: Request, @Res() response: Response): void {
    const authorization = request.headers.authorization;
    const cookies = parseCookies(request.headers.cookie);
    const hasBearer = Boolean(authorization?.startsWith('Bearer '));
    const token = hasBearer ? authorization!.slice(7).trim() : cookies.tb_client_session;
    if (!token) {
      response.status(401).json({ error: 'Créez un compte ou connectez-vous pour passer commande.' });
      return;
    }
    if (!hasBearer) {
      const csrfHeader = request.headers['x-csrf-token'];
      if (!cookies.tb_csrf || typeof csrfHeader !== 'string' || csrfHeader !== cookies.tb_csrf) {
        response.status(403).json({ error: 'Jeton CSRF invalide ou manquant.' });
        return;
      }
    }
    const result = this.checkoutService.createOrder(body, token);
    if (!result.ok) {
      const status = 'status' in result && result.status ? result.status : 400;
      response.status(status).json({ error: result.error });
      return;
    }
    response.status(result.deduplicated ? 200 : 201).json(result);
  }

  // POST /payments removed: payment confirmation now exclusively via signed webhooks
  // or cash-on-delivery (handled at order creation with cashOnDelivery=true).
}
