import { Schema, model, Types, HydratedDocument } from 'mongoose';
import { ProductStatus } from '../config/constants';

export interface IProduct {
  name: string;
  code: string;
  description: string;
  category: string;
  status: ProductStatus;
  ownerTeamId: Types.ObjectId | null;
  color: string;
  /** daily focus target per employee, used to show progress on the Products page */
  dailyTargetSec: number;
}

const productSchema = new Schema<IProduct>(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    description: { type: String, default: '' },
    category: { type: String, default: 'Product' },
    status: { type: String, enum: ['active', 'paused', 'archived'], default: 'active', index: true },
    ownerTeamId: { type: Schema.Types.ObjectId, ref: 'Team', default: null },
    color: { type: String, default: '#0f766e' },
    dailyTargetSec: { type: Number, default: 4 * 3600 },
  },
  { timestamps: true },
);

export type ProductDoc = HydratedDocument<IProduct>;
export const ProductModel = model<IProduct>('Product', productSchema);
