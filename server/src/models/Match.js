import mongoose from 'mongoose';

const inningsScoreSchema = new mongoose.Schema(
  {
    battingTeam: { type: String, required: true },
    runs: { type: Number, default: 0 },
    wickets: { type: Number, default: 0 },
    legalBalls: { type: Number, default: 0 },
    overs: { type: String, default: '0.0' },
    runRate: { type: Number, default: 0 },
  },
  { _id: false }
);

const matchSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    format: {
      type: String,
      default: 'T20',
    },
    oversLimit: {
      type: Number,
      default: 5,
    },
    status: {
      type: String,
      enum: ['upcoming', 'live', 'completed'],
      default: 'live',
    },
    currentCycle: {
      type: Number,
      default: 1,
    },
    lastSeq: {
      type: Number,
      default: 0,
    },
    currentInnings: {
      type: Number,
      default: 1,
    },
    teams: {
      teamA: {
        name: { type: String, required: true },
        shortName: { type: String, required: true },
      },
      teamB: {
        name: { type: String, required: true },
        shortName: { type: String, required: true },
      },
    },
    scoreboard: {
      innings1: { type: inningsScoreSchema, required: true },
      innings2: { type: inningsScoreSchema, required: true },
      target: { type: Number, default: null },
      result: { type: String, default: '' },
    },
  },
  { timestamps: true }
);

export const Match = mongoose.model('Match', matchSchema);
