import { Request, Response, NextFunction } from 'express';
import os from 'os';
import { placeQrOrderSchema } from '@hotel-pos/validation';
import { QrOrderService } from './qr-order.service.js';

export class QrOrderController {
  public static async getServerInfo(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const interfaces = os.networkInterfaces();
      const ipList: string[] = [];
      for (const devName in interfaces) {
        const iface = interfaces[devName];
        for (const alias of iface || []) {
          if (alias.family === 'IPv4' && !alias.internal) {
            ipList.push(alias.address);
          }
        }
      }
      const primaryLanIp = ipList.find((ip) => ip.startsWith('192.168.') || ip.startsWith('10.')) || ipList[0] || 'localhost';
      res.status(200).json({
        success: true,
        data: {
          lanIp: primaryLanIp,
          allIps: ipList,
          webPort: 3000,
          recommendedUrl: `http://${primaryLanIp}:3000`,
        },
      });
    } catch (error) {
      next(error);
    }
  }
  public static async getTableAndMenu(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { tableIdOrToken } = req.params;
      const customerName = typeof req.query.customerName === 'string' ? req.query.customerName : undefined;
      const customerPhone = typeof req.query.customerPhone === 'string' ? req.query.customerPhone : undefined;
      const data = await QrOrderService.getTableAndMenu(tableIdOrToken, customerName, customerPhone);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  public static async placeOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validatedData = placeQrOrderSchema.parse(req.body);
      const result = await QrOrderService.placeOrder(validatedData);
      res.status(201).json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }

  public static async requestBill(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { tableId } = req.body;
      const result = await QrOrderService.requestBill(tableId);
      res.status(200).json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }

  public static async getOrderStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { orderId } = req.params;
      const order = await QrOrderService.getOrderStatus(orderId);
      res.status(200).json({ success: true, data: order });
    } catch (error) {
      next(error);
    }
  }
}
