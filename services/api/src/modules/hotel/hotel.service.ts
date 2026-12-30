import mongoose from 'mongoose';
import { NotFoundError, BusinessRuleError, ConflictError } from '@hotel-pos/utils';
import { RoomStatus, ReservationStatus, FolioChargeType } from '@hotel-pos/shared-types';
import { RoomTypeModel } from '../../models/RoomType.js';
import { RoomModel } from '../../models/Room.js';
import { ReservationModel } from '../../models/Reservation.js';
import { FolioModel } from '../../models/Folio.js';
import { AuditLogModel } from '../../models/AuditLog.js';

export class HotelService {
  // Room Types
  public static async createRoomType(data: any, businessId: string, outletId: string) {
    const existing = await RoomTypeModel.findOne({ businessId, outletId, name: data.name });
    if (existing) {
      throw new ConflictError(`Room type '${data.name}' already exists in this hotel`);
    }

    return RoomTypeModel.create({
      businessId,
      outletId,
      name: data.name,
      description: data.description,
      basePrice: data.basePrice,
      maxOccupancy: data.maxOccupancy,
      amenities: data.amenities || [],
    });
  }

  public static async getRoomTypes(businessId: string, outletId: string) {
    let types = await RoomTypeModel.find({ businessId, outletId }).sort({ name: 1 });
    if (types.length === 0 && businessId) {
      types = await RoomTypeModel.find({ businessId }).sort({ name: 1 });
    }
    return types;
  }

  public static async updateRoomType(roomTypeId: string, data: any, businessId: string, outletId: string) {
    let roomType = await RoomTypeModel.findOne({ _id: roomTypeId, businessId, outletId });
    if (!roomType && businessId) {
      roomType = await RoomTypeModel.findOne({ _id: roomTypeId, businessId });
    }
    if (!roomType) {
      roomType = await RoomTypeModel.findById(roomTypeId);
    }
    if (!roomType) {
      throw new NotFoundError('Room type not found');
    }
    const bId = roomType.businessId?.toString() || businessId;
    if (data.name && data.name !== roomType.name) {
      const existing = await RoomTypeModel.findOne({ businessId: bId, name: data.name, _id: { $ne: roomTypeId } });
      if (existing) {
        throw new ConflictError(`Room type '${data.name}' already exists in this hotel`);
      }
      roomType.name = data.name;
    }
    if (data.description !== undefined) roomType.description = data.description;
    if (data.basePrice !== undefined) roomType.basePrice = data.basePrice;
    if (data.maxOccupancy !== undefined) roomType.maxOccupancy = data.maxOccupancy;
    if (data.amenities !== undefined) roomType.amenities = data.amenities;
    await roomType.save();
    return roomType;
  }

  public static async deleteRoomType(roomTypeId: string, businessId: string, outletId: string) {
    let roomType = await RoomTypeModel.findOne({ _id: roomTypeId, businessId, outletId });
    if (!roomType && businessId) {
      roomType = await RoomTypeModel.findOne({ _id: roomTypeId, businessId });
    }
    if (!roomType) {
      roomType = await RoomTypeModel.findById(roomTypeId);
    }
    if (!roomType) {
      throw new NotFoundError('Room type not found');
    }
    const count = await RoomModel.countDocuments({ roomTypeId });
    if (count > 0) {
      throw new BusinessRuleError(`Cannot delete room type '${roomType.name}' because ${count} rooms are assigned to it`);
    }
    await RoomTypeModel.deleteOne({ _id: roomType._id });
    return { success: true, message: `Room type '${roomType.name}' deleted successfully` };
  }

  // Rooms
  public static async createRoom(data: any, businessId: string, outletId: string) {
    const existing = await RoomModel.findOne({ businessId, outletId, roomNumber: data.roomNumber });
    if (existing) {
      throw new ConflictError(`Room '${data.roomNumber}' already exists in this hotel`);
    }

    return RoomModel.create({
      businessId,
      outletId,
      roomTypeId: data.roomTypeId,
      roomNumber: data.roomNumber,
      floor: data.floor || 1,
      status: RoomStatus.AVAILABLE,
    });
  }

  public static async getRooms(businessId: string, outletId?: string, status?: string) {
    const query: any = { businessId };
    if (outletId) query.outletId = outletId;
    if (status) query.status = status;

    let rooms = await RoomModel.find(query)
      .populate('roomTypeId', 'name basePrice maxOccupancy amenities description')
      .populate(
        'currentReservationId',
        'guestName guestPhone guestEmail guestIdType guestIdNumber guestIdProof bookingType numberOfGuests numberOfKids checkInDate checkOutDate actualCheckIn advancePaid status folioId specialRequests'
      )
      .sort({ roomNumber: 1 });

    // Fallback: If no rooms found for this specific outlet, search across the business
    // (allows Restaurant POS to see occupied hotel rooms in the same property)
    if (rooms.length === 0 && outletId) {
      const fallbackQuery: any = { businessId };
      if (status) fallbackQuery.status = status;
      rooms = await RoomModel.find(fallbackQuery)
        .populate('roomTypeId', 'name basePrice maxOccupancy amenities description')
        .populate(
          'currentReservationId',
          'guestName guestPhone guestEmail guestIdType guestIdNumber guestIdProof bookingType numberOfGuests numberOfKids checkInDate checkOutDate actualCheckIn advancePaid status folioId specialRequests'
        )
        .sort({ roomNumber: 1 });
    }

    // Fetch active & upcoming confirmed/checked-in reservations for scheduling
    const roomIds = rooms.map((r) => r._id);
    const reservations = await ReservationModel.find({
      businessId,
      roomId: { $in: roomIds },
      status: { $in: [ReservationStatus.CONFIRMED, ReservationStatus.CHECKED_IN] },
    }).sort({ checkInDate: 1 });

    return rooms.map((room) => {
      const obj: any = room.toObject();
      obj.schedules = reservations.filter(
        (res) => res.roomId.toString() === room._id.toString()
      );
      return obj;
    });
  }

  public static async updateRoom(roomId: string, data: any, businessId: string, outletId: string) {
    let room = await RoomModel.findOne({ _id: roomId, businessId, outletId });
    if (!room && businessId) {
      room = await RoomModel.findOne({ _id: roomId, businessId });
    }
    if (!room) {
      room = await RoomModel.findById(roomId);
    }
    if (!room) {
      throw new NotFoundError('Room not found');
    }
    const bId = room.businessId?.toString() || businessId;
    if (data.roomNumber && data.roomNumber !== room.roomNumber) {
      const existing = await RoomModel.findOne({ businessId: bId, roomNumber: data.roomNumber, _id: { $ne: roomId } });
      if (existing) {
        throw new ConflictError(`Room '${data.roomNumber}' already exists in this hotel`);
      }
      room.roomNumber = data.roomNumber;
    }
    if (data.roomTypeId) room.roomTypeId = new mongoose.Types.ObjectId(data.roomTypeId);
    if (data.floor !== undefined) room.floor = data.floor;
    if (data.status) {
      const sUpper = (data.status || '').toString().toUpperCase();
      room.status = (sUpper === 'UNDER_MAINTENANCE' ? RoomStatus.MAINTENANCE : data.status) as RoomStatus;
    }
    if (data.maintenanceReason !== undefined) room.maintenanceReason = data.maintenanceReason;
    await room.save();

    return room;
  }

  public static async updateRoomStatus(
    roomId: string,
    status: RoomStatus | string,
    maintenanceReason: string | undefined,
    businessId: string,
    outletId: string
  ) {
    let room = await RoomModel.findOne({ _id: roomId, businessId, outletId });
    if (!room && businessId) {
      room = await RoomModel.findOne({ _id: roomId, businessId });
    }
    if (!room) {
      room = await RoomModel.findById(roomId);
    }
    if (!room) {
      throw new NotFoundError('Room not found');
    }

    let targetStatus = status as RoomStatus;
    const sUpper = (status || '').toString().toUpperCase();
    if (sUpper === 'UNDER_MAINTENANCE' || sUpper === 'MAINTENANCE') {
      targetStatus = RoomStatus.MAINTENANCE;
    } else if (sUpper === 'CLEANING') {
      targetStatus = RoomStatus.CLEANING;
    } else if (sUpper === 'AVAILABLE') {
      targetStatus = RoomStatus.AVAILABLE;
    } else if (sUpper === 'OUT_OF_SERVICE') {
      targetStatus = RoomStatus.OUT_OF_SERVICE;
    }

    const isCurrentlyOccupied =
      room.status === RoomStatus.OCCUPIED || room.status === RoomStatus.FAMILY_OCCUPIED;
    const isTargetOccupied =
      targetStatus === RoomStatus.OCCUPIED || targetStatus === RoomStatus.FAMILY_OCCUPIED;

    if (isCurrentlyOccupied && !isTargetOccupied) {
      throw new BusinessRuleError(
        `Cannot manually change status of Room ${room.roomNumber} while it is OCCUPIED. Please check out the guest first.`
      );
    }

    room.status = targetStatus;
    if (maintenanceReason !== undefined) {
      room.maintenanceReason = maintenanceReason;
    }
    if (targetStatus === RoomStatus.AVAILABLE) {
      room.currentReservationId = undefined;
      room.maintenanceReason = undefined;
    }
    await room.save();

    return room;
  }

  public static async deleteRoom(roomId: string, businessId: string, outletId: string, actorUserId: string) {
    let room = await RoomModel.findOne({ _id: roomId, businessId, outletId });
    if (!room && businessId) {
      room = await RoomModel.findOne({ _id: roomId, businessId });
    }
    if (!room) {
      room = await RoomModel.findById(roomId);
    }
    if (!room) {
      throw new NotFoundError('Room not found');
    }
    if (
      room.status === RoomStatus.OCCUPIED ||
      room.status === RoomStatus.FAMILY_OCCUPIED ||
      room.status === RoomStatus.RESERVED ||
      room.status === RoomStatus.FAMILY_RESERVED ||
      room.currentReservationId
    ) {
      throw new BusinessRuleError(`Cannot delete room ${room.roomNumber} while it is ${room.status}`);
    }
    await RoomModel.deleteOne({ _id: room._id });

    await AuditLogModel.create({
      actorUserId,
      businessId: room.businessId || businessId,
      outletId: room.outletId || outletId,
      action: 'ROOM_DELETED',
      entityType: 'Room',
      entityId: roomId,
      before: { roomNumber: room.roomNumber },
    });
    return { success: true, message: `Room ${room.roomNumber} deleted successfully` };
  }

  // Reservations & Folio
  public static async createReservation(data: any, businessId: string, outletId: string, actorUserId: string) {
    let room = await RoomModel.findOne({ _id: data.roomId, businessId, outletId });
    if (!room) {
      room = await RoomModel.findOne({ _id: data.roomId, businessId });
    }
    if (!room) {
      throw new NotFoundError('Room not found');
    }

    const checkIn = new Date(data.checkInDate);
    const checkOut = new Date(data.checkOutDate);

    if (checkOut <= checkIn) {
      throw new BusinessRuleError('Check-out date must be after check-in date.');
    }

    // Check for overlapping active reservations
    const conflicting = await ReservationModel.findOne({
      businessId,
      roomId: room._id,
      status: { $in: [ReservationStatus.CONFIRMED, ReservationStatus.CHECKED_IN] },
      checkInDate: { $lt: checkOut },
      checkOutDate: { $gt: checkIn },
    });

    if (conflicting) {
      const cInStr = new Date(conflicting.checkInDate).toLocaleDateString();
      const cOutStr = new Date(conflicting.checkOutDate).toLocaleDateString();
      throw new BusinessRuleError(
        `Room ${room.roomNumber} is already booked from ${cInStr} to ${cOutStr} by ${conflicting.guestName}. You can book this room after ${cOutStr}, or choose another available room.`
      );
    }

    const isFamily = data.bookingType === 'FAMILY';
    const idProof =
      data.guestIdProof ||
      (data.guestIdType && data.guestIdNumber ? `${data.guestIdType}: ${data.guestIdNumber}` : undefined);

    const reservation = await ReservationModel.create({
      businessId,
      outletId,
      guestName: data.guestName,
      guestPhone: data.guestPhone,
      guestEmail: data.guestEmail,
      guestIdType: data.guestIdType,
      guestIdNumber: data.guestIdNumber,
      guestIdProof: idProof,
      bookingType: isFamily ? 'FAMILY' : data.bookingType || 'GENERAL',
      numberOfGuests: data.numberOfGuests || (isFamily ? 3 : 1),
      numberOfKids: data.numberOfKids || 0,
      roomId: room._id,
      checkInDate: checkIn,
      checkOutDate: checkOut,
      status: ReservationStatus.CONFIRMED,
      advancePaid: data.advancePaid || 0,
      specialRequests: data.specialRequests,
    });

    // Create Folio
    const folio = await FolioModel.create({
      businessId,
      outletId,
      reservationId: reservation._id,
      roomId: room._id,
      charges: [],
      payments:
        data.advancePaid > 0
          ? [{ amount: data.advancePaid, method: data.paymentMethod || 'ADVANCE', paidAt: new Date() }]
          : [],
      totalCharges: 0,
      totalPaid: data.advancePaid || 0,
      balanceDue: -(data.advancePaid || 0),
      isSettled: false,
    });

    reservation.folioId = folio._id;
    await reservation.save();

    // If booking starts today or currently active, update immediate room status
    const now = new Date();
    const isCurrentBooking = checkIn <= now && now < checkOut;
    if (isCurrentBooking || room.status === RoomStatus.AVAILABLE) {
      room.status = isFamily ? RoomStatus.FAMILY_RESERVED : RoomStatus.RESERVED;
      room.currentReservationId = reservation._id;
      await room.save();
    }

    return { reservation, folio };
  }

  // Direct Walk-In Check-In
  public static async walkInCheckIn(data: any, businessId: string, outletId: string, actorUserId: string) {
    let room = await RoomModel.findOne({ _id: data.roomId, businessId, outletId });
    if (!room) {
      room = await RoomModel.findOne({ _id: data.roomId, businessId });
    }
    if (!room) {
      throw new NotFoundError('Room not found');
    }

    if (room.status !== RoomStatus.AVAILABLE) {
      throw new BusinessRuleError(
        `Room ${room.roomNumber} is currently ${room.status} and cannot be checked into directly.`
      );
    }

    const roomType = await RoomTypeModel.findById(room.roomTypeId);
    const roomRate = roomType?.basePrice || 0;

    const isFamily = data.bookingType === 'FAMILY';
    const idProof =
      data.guestIdProof ||
      (data.guestIdType && data.guestIdNumber ? `${data.guestIdType}: ${data.guestIdNumber}` : undefined);
    const checkInDate = data.checkInDate ? new Date(data.checkInDate) : new Date();
    const checkOutDate = data.checkOutDate
      ? new Date(data.checkOutDate)
      : new Date(Date.now() + 24 * 60 * 60 * 1000);
    const advancePaid = data.advancePaid || 0;

    const reservation = await ReservationModel.create({
      businessId,
      outletId,
      guestName: data.guestName,
      guestPhone: data.guestPhone,
      guestEmail: data.guestEmail,
      guestIdType: data.guestIdType,
      guestIdNumber: data.guestIdNumber,
      guestIdProof: idProof,
      bookingType: isFamily ? 'FAMILY' : data.bookingType || 'GENERAL',
      numberOfGuests: data.numberOfGuests || (isFamily ? 3 : 1),
      numberOfKids: data.numberOfKids || 0,
      roomId: room._id,
      checkInDate,
      checkOutDate,
      actualCheckIn: new Date(),
      status: ReservationStatus.CHECKED_IN,
      advancePaid,
      specialRequests: data.specialRequests,
    });

    // Create Folio with Room Charge
    const initialPayments =
      advancePaid > 0 ? [{ amount: advancePaid, method: data.paymentMethod || 'CASH', paidAt: new Date() }] : [];

    const folio = await FolioModel.create({
      businessId,
      outletId,
      reservationId: reservation._id,
      roomId: room._id,
      charges: [
        {
          type: FolioChargeType.ROOM,
          description: `Room charge for ${room.roomNumber} (${roomType?.name || 'Standard'})`,
          amount: roomRate,
          date: new Date(),
        },
      ],
      payments: initialPayments,
      totalCharges: roomRate,
      totalPaid: advancePaid,
      balanceDue: roomRate - advancePaid,
      isSettled: false,
    });

    reservation.folioId = folio._id;
    await reservation.save();

    room.status = isFamily ? RoomStatus.FAMILY_OCCUPIED : RoomStatus.OCCUPIED;
    room.currentReservationId = reservation._id;
    await room.save();

    return { reservation, room, folio };
  }

  // Cancel Reservation
  public static async cancelReservation(reservationId: string, businessId: string, outletId: string) {
    const reservation = await ReservationModel.findOne({ _id: reservationId, businessId, outletId });
    if (!reservation) {
      throw new NotFoundError('Reservation not found');
    }

    if (
      reservation.status === ReservationStatus.CHECKED_IN ||
      reservation.status === ReservationStatus.CHECKED_OUT
    ) {
      throw new BusinessRuleError(`Cannot cancel a reservation that is already ${reservation.status}`);
    }

    reservation.status = ReservationStatus.CANCELLED;
    await reservation.save();

    await RoomModel.updateOne(
      { _id: reservation.roomId, currentReservationId: reservation._id },
      { $set: { status: RoomStatus.AVAILABLE, currentReservationId: null } }
    );

    return { success: true, message: 'Reservation cancelled successfully', reservation };
  }

  public static async checkInGuest(reservationId: string, businessId: string, outletId: string) {
    let reservation = await ReservationModel.findOne({ _id: reservationId, businessId, outletId }).populate('roomId');
    if (!reservation) {
      reservation = await ReservationModel.findOne({ _id: reservationId, businessId }).populate('roomId');
    }
    if (!reservation) {
      throw new NotFoundError('Reservation not found');
    }

    const room = await RoomModel.findById(reservation.roomId);
    if (!room) {
      throw new NotFoundError('Room not found');
    }

    const roomType = await RoomTypeModel.findById(room.roomTypeId);
    const roomRate = roomType?.basePrice || 0;

    reservation.status = ReservationStatus.CHECKED_IN;
    reservation.actualCheckIn = new Date();
    await reservation.save();

    const isFamily = reservation.bookingType === 'FAMILY';
    room.status = isFamily ? RoomStatus.FAMILY_OCCUPIED : RoomStatus.OCCUPIED;
    await room.save();

    // Add room rate charge to folio
    const folio = await FolioModel.findOne({ reservationId: reservation._id });
    if (folio) {
      folio.charges.push({
        type: FolioChargeType.ROOM,
        description: `Room charge for ${room.roomNumber}`,
        amount: roomRate,
        date: new Date(),
      });
      folio.totalCharges += roomRate;
      folio.balanceDue = folio.totalCharges - folio.totalPaid;
      await folio.save();
    }

    return { reservation, room, folio };
  }

  public static async chargeRestaurantToRoom(
    roomId: string,
    orderId: string,
    amount: number,
    description: string,
    businessId: string,
    outletId?: string
  ) {
    // Find room in outlet or business (allows cross-outlet dining charge within same hotel business)
    let room = await RoomModel.findOne({ _id: roomId, businessId, outletId });
    if (!room) {
      room = await RoomModel.findOne({ _id: roomId, businessId });
    }
    if (!room) {
      room = await RoomModel.findById(roomId);
    }

    const isOccupied =
      room?.status === RoomStatus.OCCUPIED || room?.status === RoomStatus.FAMILY_OCCUPIED;

    if (!room || !isOccupied || !room.currentReservationId) {
      throw new BusinessRuleError(`Room ${room?.roomNumber || ''} is not currently occupied by an active guest.`);
    }

    let folio = await FolioModel.findOne({ reservationId: room.currentReservationId });
    if (!folio) {
      folio = await FolioModel.findOne({ roomId: room._id });
    }
    if (!folio) {
      throw new NotFoundError('Guest folio not found');
    }

    folio.charges.push({
      type: FolioChargeType.RESTAURANT,
      description: description || `Restaurant order charge`,
      amount,
      referenceOrderId: new mongoose.Types.ObjectId(orderId),
      date: new Date(),
    });

    folio.totalCharges += amount;
    folio.balanceDue = folio.totalCharges - folio.totalPaid;
    await folio.save();

    return folio;
  }

  public static async getFolio(reservationId: string, businessId: string, outletId?: string) {
    let folio = await FolioModel.findOne({ reservationId, businessId, outletId })
      .populate({
        path: 'roomId',
        select: 'roomNumber floor roomTypeId status',
        populate: { path: 'roomTypeId', select: 'name basePrice' },
      })
      .populate(
        'reservationId',
        'guestName guestPhone guestEmail guestIdType guestIdNumber guestIdProof bookingType numberOfGuests numberOfKids checkInDate checkOutDate actualCheckIn advancePaid specialRequests status'
      );
    if (!folio) {
      folio = await FolioModel.findOne({ reservationId, businessId })
        .populate({
          path: 'roomId',
          select: 'roomNumber floor roomTypeId status',
          populate: { path: 'roomTypeId', select: 'name basePrice' },
        })
        .populate(
          'reservationId',
          'guestName guestPhone guestEmail guestIdType guestIdNumber guestIdProof bookingType numberOfGuests numberOfKids checkInDate checkOutDate actualCheckIn advancePaid specialRequests status'
        );
    }
    if (!folio) {
      throw new NotFoundError('Folio not found');
    }
    return folio;
  }

  public static async checkOutGuest(reservationId: string, payments: Array<{ amount: number; method: string }>, businessId: string, outletId?: string) {
    let reservation = await ReservationModel.findOne({ _id: reservationId, businessId, outletId });
    if (!reservation) {
      reservation = await ReservationModel.findOne({ _id: reservationId, businessId });
    }
    if (!reservation) {
      throw new NotFoundError('Reservation not found');
    }

    const folio = await FolioModel.findOne({ reservationId: reservation._id });
    if (!folio) {
      throw new NotFoundError('Folio not found');
    }

    // Apply settlement payments
    for (const p of payments) {
      folio.payments.push({
        amount: p.amount,
        method: p.method,
        paidAt: new Date(),
      });
      folio.totalPaid += p.amount;
    }

    folio.balanceDue = folio.totalCharges - folio.totalPaid;
    if (folio.balanceDue <= 0) {
      folio.isSettled = true;
    }
    await folio.save();

    reservation.status = ReservationStatus.CHECKED_OUT;
    reservation.actualCheckOut = new Date();
    await reservation.save();

    // Set room to CLEANING
    await RoomModel.updateOne(
      { _id: reservation.roomId },
      { $set: { status: RoomStatus.CLEANING, currentReservationId: null } }
    );

    return {
      message: 'Guest checked out successfully. Room marked for cleaning.',
      reservation,
      folio,
    };
  }
}
