import { Schema, model, Types, HydratedDocument } from 'mongoose';
import { Role } from '../config/constants';

export interface IUser {
  name: string;
  email: string;
  passwordHash: string;
  role: Role;
  status: 'active' | 'disabled';
  employeeCode: string;
  designation: string;
  department: string;
  teamId: Types.ObjectId | null;
  avatarColor: string;
  joinedAt: Date;
  lastLoginAt: Date | null;
  tokenVersion: number;
}

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['admin', 'manager', 'employee'], default: 'employee', index: true },
    status: { type: String, enum: ['active', 'disabled'], default: 'active' },
    employeeCode: { type: String, required: true, unique: true, trim: true },
    designation: { type: String, default: '' },
    department: { type: String, default: '' },
    teamId: { type: Schema.Types.ObjectId, ref: 'Team', default: null, index: true },
    avatarColor: { type: String, default: '#0f766e' },
    joinedAt: { type: Date, default: () => new Date() },
    lastLoginAt: { type: Date, default: null },
    tokenVersion: { type: Number, default: 0 },
  },
  { timestamps: true },
);

export type UserDoc = HydratedDocument<IUser>;
export const UserModel = model<IUser>('User', userSchema);
