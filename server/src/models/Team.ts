import { Schema, model, Types, HydratedDocument } from 'mongoose';

export interface ITeam {
  name: string;
  code: string;
  description: string;
  managerId: Types.ObjectId | null;
  color: string;
  isActive: boolean;
}

const teamSchema = new Schema<ITeam>(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    description: { type: String, default: '' },
    managerId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    color: { type: String, default: '#0f766e' },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

export type TeamDoc = HydratedDocument<ITeam>;
export const TeamModel = model<ITeam>('Team', teamSchema);
