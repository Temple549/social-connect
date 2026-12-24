import mongoose, { Schema, Types } from 'mongoose';

export interface IEmailVerificationToken {
	userId: Types.ObjectId;
	tokenHash: string;
	expiresAt: Date;
	verifiedAt: Date | null;
	createdAt: Date;
}

const emailVerificationTokenSchema = new Schema<IEmailVerificationToken>(
	{
		userId: {
			type: Schema.Types.ObjectId,
			ref: 'User',
			required: true,
			index: true,
		},
		tokenHash: {
			type: String,
			required: true,
			select: false,
		},
		expiresAt: {
			type: Date,
			required: true,
			index: { expires: 0 },
		},
		verifiedAt: {
			type: Date,
			default: null,
		},
	},
	{
		timestamps: true,
	}
);

emailVerificationTokenSchema.index({ userId: 1, verifiedAt: 1 });

export const EmailVerificationToken = mongoose.model<IEmailVerificationToken>(
	'EmailVerificationToken',
	emailVerificationTokenSchema
);
