import mongoose, { Schema, Types } from 'mongoose';

export interface IPasswordResetToken {
	userId: Types.ObjectId;
	tokenHash: string;
	expiresAt: Date;
	usedAt: Date | null;
	createdAt?: Date;
	updatedAt?: Date;
}

const passwordResetTokenSchema = new Schema<IPasswordResetToken>(
	{
		userId: {
			type: Schema.Types.ObjectId,
			ref: 'User',
			required: true,
		},
		tokenHash: {
			type: String,
			required: true,
			unique: true,
			select: false,
		},
		expiresAt: {
			type: Date,
			required: true,
		},
		usedAt: {
			type: Date,
			default: null,
		},
	},
	{ timestamps: true }
);

passwordResetTokenSchema.index(
	{ userId: 1 },
	{ unique: true, partialFilterExpression: { usedAt: null } }
);
passwordResetTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const PasswordResetToken = mongoose.model<IPasswordResetToken>(
	'PasswordResetToken',
	passwordResetTokenSchema
);