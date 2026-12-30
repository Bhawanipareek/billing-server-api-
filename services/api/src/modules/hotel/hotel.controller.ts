import { Request, Response, NextFunction } from 'express';
import { HotelService } from './hotel.service.js';

export class HotelController {
  // Room Types
  public static async createRoomType(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { businessId, outletId } = req.tenantContext!;
      const roomType = await HotelService.createRoomType(req.body, businessId, outletId);
      res.status(201).json({ success: true, data: roomType, message: 'Room type created' });
    } catch (error) {
      next(error);
    }
  }

  public static async getRoomTypes(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { businessId, outletId } = req.tenantContext!;
      const types = await HotelService.getRoomTypes(businessId, outletId);
      res.status(200).json({ success: true, data: types, message: 'Room types retrieved' });
    } catch (error) {
      next(error);
    }
  }

  public static async updateRoomType(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const { businessId, outletId } = req.tenantContext!;
      const updated = await HotelService.updateRoomType(id, req.body, businessId, outletId);
      res.status(200).json({ success: true, data: updated, message: 'Room type updated' });
    } catch (error) {
      next(error);
    }
  }

  public static async deleteRoomType(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const { businessId, outletId } = req.tenantContext!;
      const result = await HotelService.deleteRoomType(id, businessId, outletId);
      res.status(200).json({ success: true, data: null, message: result.message });
    } catch (error) {
      next(error);
    }
  }

  // Rooms
  public static async createRoom(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { businessId, outletId } = req.tenantContext!;
      const room = await HotelService.createRoom(req.body, businessId, outletId);
      res.status(201).json({ success: true, data: room, message: 'Room created successfully' });
    } catch (error) {
      next(error);
    }
  }

  public static async getRooms(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { businessId, outletId } = req.tenantContext!;
      const { status } = req.query as { status?: string };
      const rooms = await HotelService.getRooms(businessId, outletId, status);
      res.status(200).json({ success: true, data: rooms, message: 'Rooms retrieved' });
    } catch (error) {
      next(error);
    }
  }

  public static async updateRoom(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const { businessId, outletId } = req.tenantContext!;
      const updated = await HotelService.updateRoom(id, req.body, businessId, outletId);
      res.status(200).json({ success: true, data: updated, message: 'Room updated successfully' });
    } catch (error) {
      next(error);
    }
  }

  public static async deleteRoom(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const { businessId, outletId, userId } = req.tenantContext!;
      const result = await HotelService.deleteRoom(id, businessId, outletId, userId);
      res.status(200).json({ success: true, data: null, message: result.message });
    } catch (error) {
      next(error);
    }
  }

  public static async updateRoomStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const { status, maintenanceReason } = req.body;
      const { businessId, outletId } = req.tenantContext!;
      const room = await HotelService.updateRoomStatus(id, status, maintenanceReason, businessId, outletId);
      res.status(200).json({ success: true, data: room, message: `Room status updated to ${status}` });
    } catch (error) {
      next(error);
    }
  }

  // Reservations & Folio
  public static async createReservation(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { businessId, outletId, userId } = req.tenantContext!;
      const result = await HotelService.createReservation(req.body, businessId, outletId, userId);
      res.status(201).json({ success: true, data: result, message: 'Reservation confirmed' });
    } catch (error) {
      next(error);
    }
  }

  public static async walkInCheckIn(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { businessId, outletId, userId } = req.tenantContext!;
      const result = await HotelService.walkInCheckIn(req.body, businessId, outletId, userId);
      res.status(201).json({ success: true, data: result, message: 'Walk-in guest checked in successfully' });
    } catch (error) {
      next(error);
    }
  }

  public static async cancelReservation(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const { businessId, outletId } = req.tenantContext!;
      const result = await HotelService.cancelReservation(id, businessId, outletId);
      res.status(200).json({ success: true, data: result.reservation, message: result.message });
    } catch (error) {
      next(error);
    }
  }

  public static async checkIn(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const { businessId, outletId } = req.tenantContext!;
      const result = await HotelService.checkInGuest(id, businessId, outletId);
      res.status(200).json({ success: true, data: result, message: 'Guest checked in successfully' });
    } catch (error) {
      next(error);
    }
  }

  public static async getFolio(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { reservationId } = req.params;
      const { businessId, outletId } = req.tenantContext!;
      const folio = await HotelService.getFolio(reservationId, businessId, outletId);
      res.status(200).json({ success: true, data: folio, message: 'Folio retrieved' });
    } catch (error) {
      next(error);
    }
  }

  public static async checkOut(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const { payments } = req.body;
      const { businessId, outletId } = req.tenantContext!;
      const result = await HotelService.checkOutGuest(id, payments || [], businessId, outletId);
      res.status(200).json({ success: true, data: result, message: result.message });
    } catch (error) {
      next(error);
    }
  }

  public static async chargeToRoom(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { roomId, orderId, amount, description } = req.body;
      const { businessId, outletId } = req.tenantContext!;
      const folio = await HotelService.chargeRestaurantToRoom(roomId, orderId, amount, description, businessId, outletId);
      res.status(200).json({ success: true, data: folio, message: 'Charged to room folio successfully' });
    } catch (error) {
      next(error);
    }
  }
}
