import mongoose, {Schema } from "mongoose";


export interface IUser{
    email: string;
  password: string;
  firstName: string;
  lastName: string;
  status:  "active" | "suspended";
  emailVerified: boolean;
  emailVerifiedAt: Date | null;
  /** Everything up to this time was shown in the list of notifications. */
  notificationsSeenAt?: Date;
}


const userSchema = new Schema<IUser>(
    {
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Please provide a valid email'],
    },
    password: {
      type: String,
      required: [true, 'Password is required'],
      minlength: [8, 'Password must be at least 8 characters'],
      select: false,
    },
    firstName: {
      type: String,
      required: [true, 'First name is required'],
      trim: true,
      maxlength: [20, 'First name cannot exceed 20 characters'],
    },
    lastName: {
      type: String,
      required: [true, 'Last name is required'],
      trim: true,
      maxlength: [50, 'Last name cannot exceed 50 characters'],
    },
    status: {
      type: String,
      enum: ['active', 'suspended'],
      default: 'active'
    },
    emailVerified: {
      type: Boolean,
      default: false,
      index: true,
    },
    emailVerifiedAt: {
      type: Date,
      default: null,
    },
    notificationsSeenAt: {
      type: Date,
    },
},
    { timestamps: true }
);

export const User = mongoose.model<IUser>('User', userSchema);
