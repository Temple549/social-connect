import mongoose, { Schema, Types } from "mongoose";


export interface IWorkspace {
    name: string;
    owner: Types.ObjectId;
    status:  "active" | "suspended";
    /** An official name such as "Africa/Lagos". Unset until chosen; see contracts/time-zone.ts. */
    timeZone?: string;
}

const workspaceSchema = new Schema<IWorkspace>(
    {
    name: {
      type: String, required: [true, 'Workspace name is required'], trim: true
    },
    owner: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Owner is required'],
    },
    status: {
      type: String,
      enum: ["active", "suspended"],
      default: 'active'
    },
    timeZone: {
      type: String,
    },
},
    { timestamps: true }
);

export const Workspace = mongoose.model<IWorkspace>('Workspace', workspaceSchema);
