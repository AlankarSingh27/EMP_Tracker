import { FilterQuery, Types } from 'mongoose';
import { Role } from '../config/constants';
import { ApiError } from '../lib/errors';
import { TeamModel } from '../models/Team';
import { IUser, UserModel } from '../models/User';

export interface AuthContext {
  userId: string;
  role: Role;
  name: string;
  email: string;
  teamId: string | null;
  /** teams this user manages — empty for employees, all teams for admins */
  managedTeamIds: string[];
}

export async function resolveScope(userId: string): Promise<AuthContext | null> {
  const user = await UserModel.findById(userId).lean();
  if (!user || user.status !== 'active') return null;

  let managedTeamIds: string[] = [];
  if (user.role === 'admin') {
    managedTeamIds = (await TeamModel.find().select('_id').lean()).map((t) => String(t._id));
  } else if (user.role === 'manager') {
    managedTeamIds = (await TeamModel.find({ managerId: user._id }).select('_id').lean()).map((t) => String(t._id));
  }

  return {
    userId: String(user._id),
    role: user.role,
    name: user.name,
    email: user.email,
    teamId: user.teamId ? String(user.teamId) : null,
    managedTeamIds,
  };
}

/** Mongo filter narrowing the User collection to what this caller may see. */
export function visibleUserFilter(auth: AuthContext): FilterQuery<IUser> {
  if (auth.role === 'admin') return {};
  if (auth.role === 'manager') {
    return {
      $or: [{ teamId: { $in: auth.managedTeamIds.map((id) => new Types.ObjectId(id)) } }, { _id: new Types.ObjectId(auth.userId) }],
    };
  }
  return { _id: new Types.ObjectId(auth.userId) };
}

export async function assertUserAccess(auth: AuthContext, targetUserId: string): Promise<void> {
  if (auth.role === 'admin' || auth.userId === targetUserId) return;
  if (auth.role === 'manager') {
    const target = await UserModel.findById(targetUserId).select('teamId').lean();
    if (target && target.teamId && auth.managedTeamIds.includes(String(target.teamId))) return;
  }
  throw ApiError.forbidden('You do not have access to this employee');
}

export async function visibleUserIds(auth: AuthContext): Promise<Types.ObjectId[]> {
  const users = await UserModel.find(visibleUserFilter(auth)).select('_id').lean();
  return users.map((u) => u._id as Types.ObjectId);
}

/** Employee ids a query may touch, narrowed by an optional team or single-employee filter. */
export async function scopedEmployeeIds(
  auth: AuthContext,
  opts: { teamId?: string; employeeId?: string } = {},
): Promise<Types.ObjectId[]> {
  if (opts.employeeId) {
    await assertUserAccess(auth, opts.employeeId);
    return [new Types.ObjectId(opts.employeeId)];
  }
  if (opts.teamId) {
    if (auth.role !== 'admin' && !auth.managedTeamIds.includes(opts.teamId)) {
      throw ApiError.forbidden('You do not manage this team');
    }
    const users = await UserModel.find({ teamId: new Types.ObjectId(opts.teamId) }).select('_id').lean();
    return users.map((u) => u._id as Types.ObjectId);
  }
  return visibleUserIds(auth);
}
