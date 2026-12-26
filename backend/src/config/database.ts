import mongoose from "mongoose";
import env from "./env";
import { log } from "./logger";

const connectDB = async () => {
  try {
    await mongoose.connect(env.MONGODB_URI);
    // Says which one, because a missing name silently means "test"
    log.info('MongoDB connected', { database: mongoose.connection.name });
  } catch (error) {
    log.error('MongoDB connection failed', { error: error instanceof Error ? error.message : 'Unknown error' });
    throw error;
  }
}

export default connectDB;