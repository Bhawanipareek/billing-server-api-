import mongoose from 'mongoose';
import { NotFoundError, ConflictError, BusinessRuleError } from '@hotel-pos/utils';
import { CreateFloorInput, UpdateFloorInput, CreateTableInput, UpdateTableInput, TransferTableInput } from '@hotel-pos/validation';
import { TableStatus } from '@hotel-pos/shared-types';
import { FloorModel } from '../../models/Floor.js';
import { TableModel, ITable } from '../../models/Table.js';
import { AuditLogModel } from '../../models/AuditLog.js';

export class TableService {
  // ----------------------------------------
  // FLOORS
  // ----------------------------------------
  public static async createFloor(data: CreateFloorInput, businessId: string, outletId: string) {
    const existing = await FloorModel.findOne({
      businessId,
      outletId,
      name: { $regex: `^${data.name}$`, $options: 'i' },
    });
    if (existing) {
      throw new ConflictError(`Floor '${data.name}' already exists in this outlet`);
    }

    return FloorModel.create({
      businessId,
      outletId,
      name: data.name,
      sortOrder: data.sortOrder,
    });
  }

  public static async getFloors(businessId?: string, outletId?: string) {
    const query: any = {};
    if (businessId) query.businessId = businessId;
    if (outletId && outletId.trim()) query.outletId = outletId;
    return FloorModel.find(query).sort({ sortOrder: 1, name: 1 });
  }

  public static async updateFloor(floorId: string, data: UpdateFloorInput, businessId: string, outletId: string) {
    const floor = await FloorModel.findOne({ _id: floorId, businessId, outletId });
    if (!floor) {
      throw new NotFoundError('Floor not found');
    }
    Object.assign(floor, data);
    await floor.save();
    return floor;
  }

  // ----------------------------------------
  // TABLES
  // ----------------------------------------
  public static async createTable(data: CreateTableInput, businessId: string, outletId: string) {
    const floor = await FloorModel.findOne({ _id: data.floorId, businessId, outletId });
    if (!floor) {
      throw new NotFoundError('Selected floor does not exist in this outlet');
    }

    const existing = await TableModel.findOne({
      businessId,
      outletId,
      tableNumber: data.tableNumber.trim(),
    });
    if (existing) {
      throw new ConflictError(`Table '${data.tableNumber}' already exists in this outlet`);
    }

    return TableModel.create({
      businessId,
      outletId,
      floorId: data.floorId,
      tableNumber: data.tableNumber.trim(),
      capacity: data.capacity,
      status: TableStatus.AVAILABLE,
    });
  }

  public static async getTables(businessId?: string, outletId?: string, floorId?: string) {
    const query: any = {};
    if (businessId) query.businessId = businessId;
    if (outletId && outletId.trim()) query.outletId = outletId;
    if (floorId && floorId.trim()) query.floorId = floorId;

    return TableModel.find(query)
      .populate('floorId', 'name')
      .populate('assignedWaiterId', 'name email')
      .populate('activeOrderId', 'orderNumber status items calculation createdAt updatedAt notes customerName customerPhone')
      .sort({ tableNumber: 1 });
  }

  public static async getTableById(tableId: string, businessId: string, outletId: string) {
    const table = await TableModel.findOne({ _id: tableId, businessId, outletId })
      .populate('floorId', 'name')
      .populate('assignedWaiterId', 'name email')
      .populate('activeOrderId');
    if (!table) {
      throw new NotFoundError('Table not found');
    }
    return table;
  }

  public static async updateTable(
    tableId: string,
    data: UpdateTableInput,
    businessId: string,
    outletId: string,
    actorUserId: string
  ) {
    const table = await TableModel.findOne({ _id: tableId, businessId, outletId });
    if (!table) {
      throw new NotFoundError('Table not found');
    }

    const beforeStatus = table.status;
    if (data.floorId) table.floorId = new mongoose.Types.ObjectId(data.floorId);
    if (data.tableNumber) table.tableNumber = data.tableNumber.trim();
    if (data.capacity) table.capacity = data.capacity;
    if (data.status) {
      table.status = data.status;
      if (data.status === TableStatus.AVAILABLE) {
        table.activeOrderId = undefined;
        table.assignedWaiterId = undefined;
      }
    }
    if (data.assignedWaiterId !== undefined) {
      table.assignedWaiterId = data.assignedWaiterId ? new mongoose.Types.ObjectId(data.assignedWaiterId) : undefined;
    }

    await table.save();

    if (data.status && data.status !== beforeStatus) {
      await AuditLogModel.create({
        actorUserId,
        businessId,
        outletId,
        action: 'TABLE_STATUS_CHANGED',
        entityType: 'Table',
        entityId: table._id.toString(),
        before: { status: beforeStatus },
        after: { status: table.status },
      });
    }

    return table;
  }

  public static async transferTable(data: TransferTableInput, businessId: string, outletId: string, actorUserId: string) {
    const fromTable = await TableModel.findOne({ _id: data.fromTableId, businessId, outletId });
    if (!fromTable) {
      throw new NotFoundError('Source table not found');
    }
    if (!fromTable.activeOrderId) {
      throw new BusinessRuleError('Source table does not have an active order to transfer');
    }

    // Atomic check: target table must be AVAILABLE
    const toTable = await TableModel.findOneAndUpdate(
      { _id: data.toTableId, businessId, outletId, status: TableStatus.AVAILABLE },
      {
        $set: {
          status: TableStatus.OCCUPIED,
          activeOrderId: fromTable.activeOrderId,
          assignedWaiterId: fromTable.assignedWaiterId,
        },
      },
      { new: true }
    );

    if (!toTable) {
      throw new BusinessRuleError('Target table is not available or does not exist');
    }

    const orderId = fromTable.activeOrderId;
    fromTable.activeOrderId = undefined;
    fromTable.assignedWaiterId = undefined;
    fromTable.status = TableStatus.AVAILABLE;
    await fromTable.save();

    await AuditLogModel.create({
      actorUserId,
      businessId,
      outletId,
      action: 'TABLE_TRANSFERRED',
      entityType: 'Table',
      entityId: toTable._id.toString(),
      after: {
        fromTable: fromTable.tableNumber,
        toTable: toTable.tableNumber,
        orderId: orderId.toString(),
      },
    });

    return {
      message: `Order successfully transferred from ${fromTable.tableNumber} to ${toTable.tableNumber}`,
      fromTable,
      toTable,
    };
  }

  public static async deleteTable(tableId: string, businessId: string, outletId: string, actorUserId: string) {
    const table = await TableModel.findOne({ _id: tableId, businessId, outletId });
    if (!table) {
      throw new NotFoundError('Table not found');
    }

    if (table.status === TableStatus.OCCUPIED || table.activeOrderId) {
      throw new BusinessRuleError('Cannot delete a table with an active order or occupied status');
    }

    await TableModel.deleteOne({ _id: tableId, businessId, outletId });

    await AuditLogModel.create({
      actorUserId,
      businessId,
      outletId,
      action: 'TABLE_DELETED',
      entityType: 'Table',
      entityId: tableId,
      before: { tableNumber: table.tableNumber },
    });

    return { success: true, message: `Table ${table.tableNumber} deleted successfully` };
  }

  public static async deleteFloor(floorId: string, businessId: string, outletId: string) {
    const floor = await FloorModel.findOne({ _id: floorId, businessId, outletId });
    if (!floor) {
      throw new NotFoundError('Floor not found');
    }

    const tableCount = await TableModel.countDocuments({ floorId, businessId, outletId });
    if (tableCount > 0) {
      throw new BusinessRuleError(`Cannot delete floor '${floor.name}' because ${tableCount} tables are assigned to it`);
    }

    await FloorModel.deleteOne({ _id: floorId, businessId, outletId });
    return { success: true, message: `Floor '${floor.name}' deleted successfully` };
  }
}
