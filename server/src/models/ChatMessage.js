import mongoose from 'mongoose';

const chatMessageSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true, index: true },
    cycle: { type: Number, default: 1 },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    userName: { type: String, required: true },
    text: { type: String, required: true, trim: true, maxlength: 500 },
  },
  { timestamps: true }
);

chatMessageSchema.index({ matchId: 1, createdAt: -1 });
chatMessageSchema.index({ matchId: 1, cycle: 1 });

export const ChatMessage = mongoose.model('ChatMessage', chatMessageSchema);
