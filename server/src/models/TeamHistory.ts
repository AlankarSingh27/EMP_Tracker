import { Schema, model, Types, HydratedDocument } from 'mongoose';

export type TeamChangeType =
  | 'team_created'
  | 'member_added'
  | 'member_removed'
  | 'manager_changed'
  | 'team_renamed';

export interface ITeamHistory {
  teamId: Types.ObjectId;
  type: TeamChangeType;
  actorId: Types.ObjectId | null;
  targetUserId: Types.ObjectId | null;
  note: string;
  at: Date;
}

const teamHistorySchema = new Schema<ITeamHistory>(
  {
    teamId: { type: Schema.Types.ObjectId, ref: 'Team', required: true, index: true },
    type: {
      type: String,
      enum: ['team_created', 'member_added', 'member_removed', 'manager_changed', 'team_renamed'],
      required: true,
    },
    actorId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    targetUserId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    note: { type: String, default: '' },
    at: { type: Date, default: () => new Date(), index: true },
  },
  { versionKey: false },
);

export type TeamHistoryDoc = HydratedDocument<ITeamHistory>;
export const TeamHistoryModel = model<ITeamHistory>('TeamHistory', teamHistorySchema);
