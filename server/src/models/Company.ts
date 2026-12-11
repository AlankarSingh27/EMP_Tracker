import { Schema, model, HydratedDocument } from 'mongoose';

export interface ICompany {
  name: string;
  legalName: string;
  domain: string;
  timezone: string;
  workStart: string;
  workEnd: string;
  workDays: number[];
  contactEmail: string;
  address: string;
  about: string;
}

const companySchema = new Schema<ICompany>(
  {
    name: { type: String, required: true },
    legalName: { type: String, default: '' },
    domain: { type: String, default: '' },
    timezone: { type: String, default: 'Asia/Kolkata' },
    workStart: { type: String, default: '09:00' },
    workEnd: { type: String, default: '18:30' },
    workDays: { type: [Number], default: [1, 2, 3, 4, 5] },
    contactEmail: { type: String, default: '' },
    address: { type: String, default: '' },
    about: { type: String, default: '' },
  },
  { timestamps: true },
);

export type CompanyDoc = HydratedDocument<ICompany>;
export const CompanyModel = model<ICompany>('Company', companySchema);
