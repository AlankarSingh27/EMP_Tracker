import { Schema, model, Types, HydratedDocument } from 'mongoose';

export interface IRefreshToken {
  userId: Types.ObjectId;
  hash: string;
  userAgent: string;
  expiresAt: Date;
  revokedAt: Date | null;
}

const refreshTokenSchema = new Schema<IRefreshToken>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    hash: { type: String, required: true, unique: true },
    userAgent: { type: String, default: '' },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
  },
  { versionKey: false },
);

refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type RefreshTokenDoc = HydratedDocument<IRefreshToken>;
export const RefreshTokenModel = model<IRefreshToken>('RefreshToken', refreshTokenSchema);
