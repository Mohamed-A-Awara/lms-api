import mongoose, { Schema, type HydratedDocument, type Types } from 'mongoose';

/** How the student pays. Nothing here goes through an online gateway. */
export const PURCHASE_METHODS = [
  'vodafone_cash',
  'instapay',
  'bank_transfer',
  'cash',
  'other',
] as const;
export type PurchaseMethod = (typeof PURCHASE_METHODS)[number];

export const PURCHASE_STATUSES = ['pending', 'paid', 'cancelled', 'refunded'] as const;
export type PurchaseStatus = (typeof PURCHASE_STATUSES)[number];

export interface Purchase {
  student: Types.ObjectId;
  course: Types.ObjectId;
  amount: number;
  currency: string;
  method: PurchaseMethod;
  status: PurchaseStatus;
  reference: string;
  note?: string;
  confirmedBy?: Types.ObjectId | null;
  paidAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type PurchaseDocument = HydratedDocument<Purchase>;

const purchaseSchema = new Schema<Purchase>(
  {
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, required: true, uppercase: true, maxlength: 3 },
    method: { type: String, enum: PURCHASE_METHODS, required: true },
    status: { type: String, enum: PURCHASE_STATUSES, default: 'pending', index: true },
    reference: { type: String, required: true, unique: true },
    note: { type: String, maxlength: 500, default: '' },
    confirmedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    paidAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// A student can hold at most one live order per course. Enforced in the service
// so a cancelled order can be replaced by a fresh one.
purchaseSchema.index({ student: 1, course: 1, status: 1 });

export const PurchaseModel = mongoose.model<Purchase>('Purchase', purchaseSchema);
