import mongoose from 'mongoose';

const ballSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      index: true,
    },
    seq: {
      type: Number,
      required: true,
    },
    cycle: {
      type: Number,
      required: true,
    },
    innings: {
      type: Number,
      required: true,
    },
    over: {
      type: Number,
      required: true,
    },
    ballInOver: {
      type: Number,
      required: true,
    },
    isLegal: {
      type: Boolean,
      required: true,
    },
    runs: {
      type: Number,
      required: true,
    },
    batterRuns: {
      type: Number,
      required: true,
    },
    extraRuns: {
      type: Number,
      default: 0,
    },
    extraType: {
      type: String,
      enum: ['none', 'wide', 'noball', 'bye', 'legbye'],
      default: 'none',
    },
    isWicket: {
      type: Boolean,
      default: false,
    },
    wicketType: {
      type: String,
      default: null,
    },
    batter: {
      type: String,
      required: true,
    },
    nonStriker: {
      type: String,
      required: true,
    },
    bowler: {
      type: String,
      required: true,
    },
    dismissedPlayer: {
      type: String,
      default: null,
    },
    totalRuns: {
      type: Number,
      required: true,
    },
    totalWickets: {
      type: Number,
      required: true,
    },
    legalBalls: {
      type: Number,
      required: true,
    },
    overs: {
      type: String,
      required: true,
    },
    runRate: {
      type: Number,
      required: true,
    },
    commentary: {
      type: String,
      default: '',
    },
  },
  { timestamps: true }
);

ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });
ballSchema.index({ matchId: 1, cycle: 1 });

export const Ball = mongoose.model('Ball', ballSchema);
