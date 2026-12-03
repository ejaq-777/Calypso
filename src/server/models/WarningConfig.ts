import { Schema, model, type Document } from 'mongoose';

export interface IWarningConfigDocument extends Document {
  key: string;
  customFields: string[];
  updatedAt: Date;
}

const warningConfigSchema = new Schema<IWarningConfigDocument>({
  key: { type: String, required: true, unique: true, default: 'default' },
  customFields: { type: [String], required: true, default: [] },
  updatedAt: { type: Date, default: Date.now },
});

warningConfigSchema.pre('save', async function () {
  this.updatedAt = new Date();
});

export const WarningConfigModel = model<IWarningConfigDocument>(
  'WarningConfig',
  warningConfigSchema
);