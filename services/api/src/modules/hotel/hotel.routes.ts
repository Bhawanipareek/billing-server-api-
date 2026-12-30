import { Router } from 'express';
import { HotelController } from './hotel.controller.js';
import { authenticate } from '../../middlewares/auth.js';
import { resolveTenantContext } from '../../middlewares/tenant.js';
import { requirePermission } from '../../middlewares/rbac.js';
import { Permission } from '@hotel-pos/shared-types';

const router = Router();

router.use(authenticate);
router.use(resolveTenantContext({ requireOutlet: true }));

// Room Types
router.post('/room-types', requirePermission(Permission.ROOM_MANAGE), HotelController.createRoomType);
router.get('/room-types', requirePermission(Permission.ROOM_MANAGE), HotelController.getRoomTypes);
router.patch('/room-types/:id', requirePermission(Permission.ROOM_MANAGE), HotelController.updateRoomType);
router.delete('/room-types/:id', requirePermission(Permission.ROOM_MANAGE), HotelController.deleteRoomType);

// Rooms
router.post('/rooms', requirePermission(Permission.ROOM_MANAGE), HotelController.createRoom);
router.get('/rooms', requirePermission(Permission.ROOM_MANAGE), HotelController.getRooms);
router.patch('/rooms/:id', requirePermission(Permission.ROOM_MANAGE), HotelController.updateRoom);
router.patch('/rooms/:id/status', requirePermission(Permission.ROOM_MANAGE), HotelController.updateRoomStatus);
router.delete('/rooms/:id', requirePermission(Permission.ROOM_MANAGE), HotelController.deleteRoom);

// Reservations & Folios
router.post('/reservations', requirePermission(Permission.RESERVATION_MANAGE), HotelController.createReservation);
router.post('/reservations/walkin', requirePermission(Permission.RESERVATION_MANAGE), HotelController.walkInCheckIn);
router.post('/reservations/:id/checkin', requirePermission(Permission.RESERVATION_MANAGE), HotelController.checkIn);
router.post('/reservations/:id/checkout', requirePermission(Permission.RESERVATION_MANAGE), HotelController.checkOut);
router.post('/reservations/:id/cancel', requirePermission(Permission.RESERVATION_MANAGE), HotelController.cancelReservation);
router.get('/folios/:reservationId', requirePermission(Permission.FOLIO_MANAGE), HotelController.getFolio);
router.post('/folios/charge-room', requirePermission(Permission.FOLIO_MANAGE), HotelController.chargeToRoom);

export default router;
