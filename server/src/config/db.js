import mongoose from 'mongoose';
import { env } from './env.js';

export async function connectDB() {
  if (!env.mongoUri) {
    throw new Error('MONGODB_URI is not set in environment');
  }

  await mongoose.connect(env.mongoUri);
  console.log('Connected to MongoDB');
  return mongoose.connection;
}
