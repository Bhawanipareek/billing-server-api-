import mongoose from 'mongoose';
import { NotFoundError, ConflictError } from '@hotel-pos/utils';
import {
  CreateInventoryItemInput,
  AdjustInventoryInput,
  CreateRecipeInput,
  RecordPurchaseInput,
  UpdateInventorySettingsInput,
} from '@hotel-pos/validation';
import { InventoryTransactionType } from '@hotel-pos/shared-types';
import { InventoryItemModel } from '../../models/InventoryItem.js';
import { InventoryTransactionModel } from '../../models/InventoryTransaction.js';
import { RecipeModel } from '../../models/Recipe.js';
import { MenuItemModel } from '../../models/MenuItem.js';
import { OutletModel } from '../../models/Outlet.js';

export class InventoryService {
  public static async createItem(data: CreateInventoryItemInput, businessId: string, outletId: string, actorUserId: string) {
    const existing = await InventoryItemModel.findOne({
      businessId,
      outletId,
      sku: data.sku.toUpperCase(),
    });
    if (existing) {
      throw new ConflictError(`Inventory item with SKU '${data.sku.toUpperCase()}' already exists`);
    }

    const item = await InventoryItemModel.create({
      businessId,
      outletId,
      name: data.name,
      sku: data.sku.toUpperCase(),
      category: data.category,
      unit: data.unit,
      currentStock: data.initialStock,
      minimumStockAlert: data.minimumStockAlert,
      costPerUnit: data.costPerUnit,
    });

    if (data.initialStock > 0) {
      await InventoryTransactionModel.create({
        businessId,
        outletId,
        inventoryItemId: item._id,
        type: InventoryTransactionType.PURCHASE,
        quantityChanged: data.initialStock,
        balanceAfter: data.initialStock,
        notes: 'Initial opening stock',
        actorUserId: new mongoose.Types.ObjectId(actorUserId),
      });
    }

    return item;
  }

  public static async getItems(businessId: string, outletId: string) {
    return InventoryItemModel.find({ businessId, outletId }).sort({ name: 1 });
  }

  public static async adjustStock(data: AdjustInventoryInput, businessId: string, outletId: string, actorUserId: string) {
    const item = await InventoryItemModel.findOne({ _id: data.inventoryItemId, businessId, outletId });
    if (!item) {
      throw new NotFoundError('Inventory item not found');
    }

    item.currentStock += data.quantityChanged;
    await item.save();

    const transaction = await InventoryTransactionModel.create({
      businessId,
      outletId,
      inventoryItemId: item._id,
      type: data.type,
      quantityChanged: data.quantityChanged,
      balanceAfter: item.currentStock,
      notes: data.notes,
      actorUserId: new mongoose.Types.ObjectId(actorUserId),
    });

    return {
      item,
      transaction,
    };
  }

  public static async recordPurchase(data: RecordPurchaseInput, businessId: string, outletId: string, actorUserId: string) {
    const item = await InventoryItemModel.findOne({ _id: data.inventoryItemId, businessId, outletId });
    if (!item) {
      throw new NotFoundError('Inventory item not found');
    }

    item.currentStock += data.quantity;
    if (data.costPerUnit !== undefined && data.costPerUnit >= 0) {
      item.costPerUnit = data.costPerUnit;
    }
    await item.save();

    const costPerUnit = data.costPerUnit !== undefined ? data.costPerUnit : item.costPerUnit;
    const totalCost = costPerUnit * data.quantity;

    const transaction = await InventoryTransactionModel.create({
      businessId,
      outletId,
      inventoryItemId: item._id,
      type: InventoryTransactionType.PURCHASE,
      quantityChanged: data.quantity,
      balanceAfter: item.currentStock,
      billNumber: data.billNumber,
      vendorName: data.vendorName,
      costPerUnit,
      totalCost,
      notes: data.notes || `Purchase Bill #${data.billNumber} from ${data.vendorName}`,
      actorUserId: new mongoose.Types.ObjectId(actorUserId),
    });

    return {
      item,
      transaction,
    };
  }

  public static async getStockStatus(businessId: string, outletId: string) {
    const outlet = await OutletModel.findOne({ _id: outletId, businessId });
    const autoInventory = outlet?.inventorySettings?.autoInventory ?? false;

    const [recipes, items] = await Promise.all([
      RecipeModel.find({ businessId, outletId }),
      InventoryItemModel.find({ businessId, outletId }),
    ]);

    const itemMap = new Map<string, any>();
    for (const it of items) {
      itemMap.set(it._id.toString(), it);
    }

    const itemsStatus: Record<string, { isAvailable: boolean; outOfStockIngredient?: string; available?: number; needed?: number }> = {};

    for (const recipe of recipes) {
      const menuItemId = recipe.menuItemId.toString();
      let isAvailable = true;
      let outOfStockIngredient: string | undefined;
      let availableAmount: number | undefined;
      let neededAmount: number | undefined;

      for (const ing of recipe.ingredients) {
        const invItem = itemMap.get(ing.inventoryItemId.toString());
        const available = invItem ? invItem.currentStock : 0;
        if (available < ing.quantity) {
          isAvailable = false;
          outOfStockIngredient = invItem ? invItem.name : 'Raw Ingredient';
          availableAmount = available;
          neededAmount = ing.quantity;
          break;
        }
      }

      if (itemsStatus[menuItemId] && !itemsStatus[menuItemId].isAvailable) {
        // Keep as out of stock if any variant is unavailable
      } else {
        itemsStatus[menuItemId] = {
          isAvailable,
          outOfStockIngredient,
          available: availableAmount,
          needed: neededAmount,
        };
      }
    }

    return {
      autoInventory,
      items: itemsStatus,
    };
  }

  public static async getInventorySummary(businessId: string, outletId: string) {
    const outlet = await OutletModel.findOne({ _id: outletId, businessId });
    const items = await InventoryItemModel.find({ businessId, outletId });

    let totalStockValue = 0;
    let lowStockCount = 0;

    for (const it of items) {
      totalStockValue += it.currentStock * (it.costPerUnit || 0);
      if (it.currentStock <= it.minimumStockAlert) {
        lowStockCount += 1;
      }
    }

    const [purchases, consumptions] = await Promise.all([
      InventoryTransactionModel.find({ businessId, outletId, type: InventoryTransactionType.PURCHASE }),
      InventoryTransactionModel.find({
        businessId,
        outletId,
        type: { $in: [InventoryTransactionType.CONSUMPTION_ORDER, 'CONSUMPTION'] },
      }),
    ]);

    const totalPurchasesValue = purchases.reduce(
      (sum: number, p: any) => sum + (p.totalCost || (p.costPerUnit ? p.costPerUnit * p.quantityChanged : 0)),
      0
    );
    const totalConsumptionCount = consumptions.length;

    return {
      autoInventory: outlet?.inventorySettings?.autoInventory ?? false,
      totalItems: items.length,
      totalStockValue,
      totalPurchasesValue,
      lowStockCount,
      totalConsumptionCount,
    };
  }

  public static async getInventorySettings(businessId: string, outletId: string) {
    const outlet = await OutletModel.findOne({ _id: outletId, businessId });
    if (!outlet) {
      throw new NotFoundError('Outlet not found');
    }
    return {
      autoInventory: outlet.inventorySettings?.autoInventory ?? false,
    };
  }

  public static async updateInventorySettings(data: UpdateInventorySettingsInput, businessId: string, outletId: string) {
    const outlet = await OutletModel.findOne({ _id: outletId, businessId });
    if (!outlet) {
      throw new NotFoundError('Outlet not found');
    }

    if (!outlet.inventorySettings) {
      outlet.inventorySettings = { autoInventory: data.autoInventory };
    } else {
      outlet.inventorySettings.autoInventory = data.autoInventory;
    }

    await outlet.save();
    return {
      autoInventory: outlet.inventorySettings.autoInventory,
    };
  }

  public static async createOrUpdateRecipe(data: CreateRecipeInput, businessId: string, outletId: string) {
    const menuItem = await MenuItemModel.findOne({ _id: data.menuItemId, businessId, outletId });
    if (!menuItem) {
      throw new NotFoundError('Menu item not found in this outlet');
    }

    let recipe = await RecipeModel.findOne({
      businessId,
      outletId,
      menuItemId: data.menuItemId,
      variantName: data.variantName || undefined,
    });

    const ingredients = data.ingredients.map((ing) => ({
      inventoryItemId: new mongoose.Types.ObjectId(ing.inventoryItemId),
      quantity: ing.quantity,
    }));

    if (recipe) {
      recipe.ingredients = ingredients as any;
      recipe.version += 1;
      await recipe.save();
    } else {
      recipe = await RecipeModel.create({
        businessId,
        outletId,
        menuItemId: data.menuItemId,
        variantName: data.variantName,
        ingredients,
        version: 1,
      });
    }

    menuItem.trackInventory = true;
    await menuItem.save();

    return recipe;
  }

  public static async getRecipe(menuItemId: string, businessId: string, outletId: string) {
    const recipe = await RecipeModel.findOne({ businessId, outletId, menuItemId }).populate('ingredients.inventoryItemId');
    if (!recipe) {
      throw new NotFoundError('Recipe not found for this menu item');
    }
    return recipe;
  }

  public static async getAllRecipes(businessId: string, outletId: string) {
    return RecipeModel.find({ businessId, outletId })
      .populate('menuItemId', 'name categoryId price variants')
      .populate('ingredients.inventoryItemId', 'name sku unit currentStock costPerUnit')
      .sort({ updatedAt: -1 });
  }

  public static async getTransactions(businessId: string, outletId: string, inventoryItemId?: string, type?: string) {
    const query: any = { businessId, outletId };
    if (inventoryItemId) query.inventoryItemId = inventoryItemId;
    if (type) query.type = type;

    return InventoryTransactionModel.find(query)
      .populate('inventoryItemId', 'name unit sku')
      .populate('actorUserId', 'name')
      .sort({ createdAt: -1 })
      .limit(200);
  }
}
