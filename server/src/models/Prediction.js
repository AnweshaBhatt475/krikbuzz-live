import mongoose from 'mongoose';

export const BUCKETS = ['0-5', '6-10', '11+'];

const predictionSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true, index: true },
    cycle: { type: Number, required: true },
    innings: { type: Number, required: true },
    over: { type: Number, required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    userName: { type: String, required: true },
    bucket: { type: String, enum: BUCKETS, required: true },
    scored: { type: Boolean, default: false },
    actualRuns: { type: Number, default: null },
    actualBucket: { type: String, enum: [...BUCKETS, null], default: null },
    points: { type: Number, default: 0 },
  },
  { timestamps: true }
);

predictionSchema.index(
  { userId: 1, matchId: 1, cycle: 1, innings: 1, over: 1 },
  { unique: true }
);
predictionSchema.index({ matchId: 1, cycle: 1 });

export const Prediction = mongoose.model('Prediction', predictionSchema);
