import { NotFoundError, BusinessRuleError } from '@hotel-pos/utils';
import { KotStatus } from '@hotel-pos/shared-types';
import { KOTModel } from '../../models/KOT.js';
import { OrderModel } from '../../models/Order.js';

export class KOTService {
  public static async getActiveKOTs(businessId: string, outletId?: string) {
    const filter: any = {
      businessId,
      status: { $in: [KotStatus.NEW, KotStatus.ACCEPTED, KotStatus.PREPARING, KotStatus.READY] },
    };
    if (outletId && outletId.trim() !== '') {
      filter.outletId = outletId;
    }
    return KOTModel.find(filter)
      .populate('orderId', 'orderNumber channel notes customerName customerPhone deliveryAddress deliveryStatus')
      .sort({ createdAt: 1 });
  }

  public static async updateKOTStatus(
    kotId: string,
    status: KotStatus,
    delayReason?: string,
    businessId?: string,
    outletId?: string
  ) {
    const query: any = { _id: kotId };
    if (businessId) query.businessId = businessId;
    if (outletId && outletId.trim() !== '') query.outletId = outletId;
    const kot = await KOTModel.findOne(query);
    if (!kot) {
      throw new NotFoundError('KOT not found');
    }

    kot.status = status;
    if (delayReason) {
      kot.delayReason = delayReason;
    }

    if (status === KotStatus.READY) {
      kot.preparedAt = new Date();
    } else if (status === KotStatus.SERVED) {
      kot.servedAt = new Date();
    }

    await kot.save();
    return kot;
  }
}
