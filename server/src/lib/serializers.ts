import { Types } from 'mongoose';
import { IUser } from '../models/User';
import { IDevice } from '../models/Device';
import { ITeam } from '../models/Team';
import { IScreenshot } from '../models/Screenshot';
import { IProduct } from '../models/Product';
import { ICompany } from '../models/Company';
import { ISettings } from '../models/Setting';
import { IActivityEvent } from '../models/ActivityEvent';
import { IDailySummary } from '../models/DailySummary';

type WithId<T> = T & { _id: Types.ObjectId };

const iso = (value: Date | null | undefined): string | null => (value ? new Date(value).toISOString() : null);

export function userDto(user: WithId<IUser>, teamName?: string | null) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
    employeeCode: user.employeeCode,
    designation: user.designation ?? '',
    department: user.department ?? '',
    teamId: user.teamId ? String(user.teamId) : null,
    teamName: teamName ?? null,
    avatarColor: user.avatarColor,
    joinedAt: iso(user.joinedAt) ?? new Date().toISOString(),
    lastLoginAt: iso(user.lastLoginAt),
  };
}

export function deviceDto(device: WithId<IDevice>, employeeName?: string) {
  return {
    id: String(device._id),
    employeeId: String(device.employeeId),
    employeeName,
    deviceKey: device.deviceKey,
    hostname: device.hostname,
    platform: device.platform,
    osVersion: device.osVersion,
    agentVersion: device.agentVersion,
    status: device.status,
    lastState: device.lastState,
    lastApp: device.lastApp,
    ipAddress: device.ipAddress,
    lastHeartbeatAt: iso(device.lastHeartbeatAt),
    isActive: device.isActive,
  };
}

export function teamDto(team: WithId<ITeam>, managerName?: string | null, memberCount?: number) {
  return {
    id: String(team._id),
    name: team.name,
    code: team.code,
    description: team.description ?? '',
    managerId: team.managerId ? String(team.managerId) : null,
    managerName: managerName ?? null,
    color: team.color,
    isActive: team.isActive,
    memberCount,
  };
}

export function screenshotDto(shot: WithId<IScreenshot>, employeeName?: string) {
  return {
    id: String(shot._id),
    employeeId: String(shot.employeeId),
    employeeName,
    sessionDate: shot.sessionDate,
    capturedAt: new Date(shot.capturedAt).toISOString(),
    state: shot.state,
    appName: shot.appName,
    windowTitle: shot.windowTitle,
    mimeType: shot.mimeType,
    sizeBytes: shot.sizeBytes,
    width: shot.width,
    height: shot.height,
    source: shot.source,
    url:
      shot.storage === 'cloudinary' && shot.cloudUrl
        ? shot.cloudUrl
        : `/api/v1/screenshots/${String(shot._id)}/file`,
  };
}

export function productDto(product: WithId<IProduct>, ownerTeamName?: string | null) {
  return {
    id: String(product._id),
    name: product.name,
    code: product.code,
    description: product.description ?? '',
    category: product.category ?? '',
    status: product.status,
    ownerTeamId: product.ownerTeamId ? String(product.ownerTeamId) : null,
    ownerTeamName: ownerTeamName ?? null,
    color: product.color,
    dailyTargetSec: product.dailyTargetSec,
  };
}

export function companyDto(company: WithId<ICompany>) {
  return {
    id: String(company._id),
    name: company.name,
    legalName: company.legalName ?? '',
    domain: company.domain ?? '',
    timezone: company.timezone,
    workStart: company.workStart,
    workEnd: company.workEnd,
    workDays: company.workDays ?? [],
    contactEmail: company.contactEmail ?? '',
    address: company.address ?? '',
    about: company.about ?? '',
  };
}

export function settingsDto(settings: WithId<ISettings>) {
  return {
    idleThresholdSec: settings.idleThresholdSec,
    screenshotIntervalSec: settings.screenshotIntervalSec,
    captureScreenshots: settings.captureScreenshots,
    trackWindowTitles: settings.trackWindowTitles,
    agentEnabled: settings.agentEnabled,
    retentionDays: settings.retentionDays,
    eventRetentionDays: settings.eventRetentionDays,
    offlineAfterSec: settings.offlineAfterSec,
    neutralWeight: settings.neutralWeight,
    distractedWeight: settings.distractedWeight,
    idleWeight: settings.idleWeight,
    appRules: settings.appRules ?? [],
  };
}

export function eventDto(event: WithId<IActivityEvent>) {
  return {
    id: String(event._id),
    employeeId: String(event.employeeId),
    sessionDate: event.sessionDate,
    rawState: event.rawState,
    state: event.state,
    appName: event.appName,
    windowTitle: event.windowTitle,
    url: event.url,
    domain: event.domain,
    category: event.category,
    productId: event.productId ? String(event.productId) : null,
    startedAt: new Date(event.startedAt).toISOString(),
    endedAt: new Date(event.endedAt).toISOString(),
    durationSec: event.durationSec,
    keystrokes: event.keystrokes,
    mouseMoves: event.mouseMoves,
    clicks: event.clicks,
    source: event.source,
  };
}

export function summaryDto(summary: IDailySummary & { _id?: Types.ObjectId }) {
  return {
    employeeId: String(summary.employeeId),
    date: summary.date,
    activeSec: Math.round(summary.activeSec),
    distractedSec: Math.round(summary.distractedSec),
    idleSec: Math.round(summary.idleSec),
    breakSec: Math.round(summary.breakSec),
    offlineSec: Math.round(summary.offlineSec),
    productiveSec: Math.round(summary.productiveSec),
    neutralSec: Math.round(summary.neutralSec),
    unproductiveSec: Math.round(summary.unproductiveSec),
    trackedSec: Math.round(summary.trackedSec),
    productivityScore: summary.productivityScore,
    topApps: summary.topApps ?? [],
    topSites: summary.topSites ?? [],
    hours: summary.hours ?? [],
    firstActivityAt: iso(summary.firstActivityAt),
    lastActivityAt: iso(summary.lastActivityAt),
    eventCount: summary.eventCount,
    screenshotCount: summary.screenshotCount,
    keystrokes: summary.keystrokes,
    clicks: summary.clicks,
    longestFocusSec: summary.longestFocusSec ?? 0,
    appSwitches: summary.appSwitches ?? 0,
  };
}
