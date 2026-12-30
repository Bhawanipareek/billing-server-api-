import mongoose, { Schema, Document } from 'mongoose';

export interface IRecipeIngredient {
  inventoryItemId: mongoose.Types.ObjectId;
  quantity: number; // quantity in inventory base unit
}

export interface IRecipe extends Document {
  businessId: mongoose.Types.ObjectId;
  outletId: mongoose.Types.ObjectId;
  menuItemId: mongoose.Types.ObjectId;
  variantName?: string;
  version: number;
  ingredients: IRecipeIngredient[];
  createdAt: Date;
  updatedAt: Date;
}

const RecipeIngredientSchema = new Schema<IRecipeIngredient>(
  {
    inventoryItemId: { type: Schema.Types.ObjectId, ref: 'InventoryItem', required: true },
    quantity: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const RecipeSchema = new Schema<IRecipe>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    outletId: { type: Schema.Types.ObjectId, ref: 'Outlet', required: true, index: true },
    menuItemId: { type: Schema.Types.ObjectId, ref: 'MenuItem', required: true, index: true },
    variantName: { type: String },
    version: { type: Number, default: 1 },
    ingredients: [RecipeIngredientSchema],
  },
  { timestamps: true }
);

RecipeSchema.index({ businessId: 1, outletId: 1, menuItemId: 1, variantName: 1 }, { unique: true });

import { createTenantModel } from '../db/tenant-model.js';

export const RecipeModel = createTenantModel<IRecipe>('Recipe', RecipeSchema);
