import mongoose from 'mongoose';
import { NotFoundError, ConflictError, BusinessRuleError } from '@hotel-pos/utils';
import { CreateCategoryInput, UpdateCategoryInput, CreateMenuItemInput, UpdateMenuItemInput } from '@hotel-pos/validation';
import { CategoryModel } from '../../models/Category.js';
import { MenuItemModel } from '../../models/MenuItem.js';
import { AuditLogModel } from '../../models/AuditLog.js';

export class MenuService {
  // ----------------------------------------
  // CATEGORIES
  // ----------------------------------------
  public static async createCategory(data: CreateCategoryInput, businessId: string, outletId: string, actorUserId: string) {
    const existing = await CategoryModel.findOne({
      businessId,
      outletId,
      name: { $regex: `^${data.name}$`, $options: 'i' },
    });

    if (existing) {
      throw new ConflictError(`Category '${data.name}' already exists in this outlet`);
    }

    const category = await CategoryModel.create({
      businessId,
      outletId,
      name: data.name,
      description: data.description,
      sortOrder: data.sortOrder,
      isActive: data.isActive,
      image: data.image,
      defaultTaxApplicable: (data as any).defaultTaxApplicable || 'GST',
      defaultTaxRate: typeof (data as any).defaultTaxRate === 'number' ? (data as any).defaultTaxRate : 5,
      defaultVatRate: typeof (data as any).defaultVatRate === 'number' ? (data as any).defaultVatRate : 0,
    });

    return category;
  }

  public static async getCategories(businessId: string, outletId: string) {
    return CategoryModel.find({ businessId, outletId }).sort({ sortOrder: 1, name: 1 });
  }

  public static async updateCategory(
    categoryId: string,
    data: UpdateCategoryInput,
    businessId: string,
    outletId: string,
    actorUserId: string
  ) {
    const category = await CategoryModel.findOne({ _id: categoryId, businessId, outletId });
    if (!category) {
      throw new NotFoundError('Category not found');
    }

    Object.assign(category, data);
    await category.save();
    return category;
  }

  public static async deleteCategory(categoryId: string, businessId: string, outletId: string) {
    const itemCount = await MenuItemModel.countDocuments({ categoryId, businessId, outletId });
    if (itemCount > 0) {
      throw new BusinessRuleError('Cannot delete category containing active menu items. Reassign or delete items first.');
    }

    const deleted = await CategoryModel.findOneAndDelete({ _id: categoryId, businessId, outletId });
    if (!deleted) {
      throw new NotFoundError('Category not found');
    }

    return true;
  }

  // ----------------------------------------
  // MENU ITEMS
  // ----------------------------------------
  public static async createMenuItem(data: CreateMenuItemInput, businessId: string, outletId: string, actorUserId: string) {
    const category = await CategoryModel.findOne({ _id: data.categoryId, businessId, outletId });
    if (!category) {
      throw new NotFoundError('Selected category does not exist in this outlet');
    }

    const menuItem = await MenuItemModel.create({
      businessId,
      outletId,
      categoryId: data.categoryId,
      name: data.name,
      description: data.description,
      price: data.price,
      costPrice: data.costPrice,
      taxRate: typeof data.taxRate === 'number' ? data.taxRate : 5,
      taxApplicable: (data as any).taxApplicable || 'GST',
      vatRate: typeof (data as any).vatRate === 'number' ? (data as any).vatRate : 0,
      taxType: data.taxType,
      sku: data.sku,
      barcode: data.barcode,
      image: data.image,
      dietary: data.dietary,
      spicyLevel: data.spicyLevel,
      preparationTimeMinutes: data.preparationTimeMinutes,
      isAvailable: data.isAvailable,
      trackInventory: data.trackInventory,
      variants: data.variants,
      addons: data.addons,
      tags: data.tags,
    });

    return menuItem;
  }

  public static async getMenuItems(
    businessId: string,
    outletId: string,
    filter: { categoryId?: string; dietary?: string; isAvailable?: boolean; search?: string } = {}
  ) {
    const query: any = { businessId, outletId };

    if (filter.categoryId) query.categoryId = filter.categoryId;
    if (filter.dietary) query.dietary = filter.dietary;
    if (filter.isAvailable !== undefined) query.isAvailable = filter.isAvailable;
    if (filter.search) {
      query.$or = [
        { name: { $regex: filter.search, $options: 'i' } },
        { sku: { $regex: filter.search, $options: 'i' } },
        { tags: { $regex: filter.search, $options: 'i' } },
      ];
    }

    return MenuItemModel.find(query).populate('categoryId', 'name').sort({ name: 1 });
  }

  public static async getMenuItemById(itemId: string, businessId: string, outletId: string) {
    const item = await MenuItemModel.findOne({ _id: itemId, businessId, outletId }).populate('categoryId', 'name');
    if (!item) {
      throw new NotFoundError('Menu item not found');
    }
    return item;
  }

  public static async updateMenuItem(
    itemId: string,
    data: UpdateMenuItemInput,
    businessId: string,
    outletId: string,
    actorUserId: string
  ) {
    const item = await MenuItemModel.findOne({ _id: itemId, businessId, outletId });
    if (!item) {
      throw new NotFoundError('Menu item not found');
    }

    const before = item.toObject();
    Object.assign(item, data);
    await item.save();

    // Audit log if price was changed
    if (data.price !== undefined && data.price !== before.price) {
      await AuditLogModel.create({
        actorUserId,
        businessId,
        outletId,
        action: 'MENU_ITEM_PRICE_CHANGED',
        entityType: 'MenuItem',
        entityId: item._id.toString(),
        before: { price: before.price },
        after: { price: item.price },
      });
    }

    return item;
  }

  public static async deleteMenuItem(itemId: string, businessId: string, outletId: string) {
    const deleted = await MenuItemModel.findOneAndDelete({ _id: itemId, businessId, outletId });
    if (!deleted) {
      throw new NotFoundError('Menu item not found');
    }
    return true;
  }
}
