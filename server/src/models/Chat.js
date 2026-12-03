import mongoose from 'mongoose';

const chatMessageSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    username: { type: String, default: '' },
    text: { type: String, required: true, maxlength: 500 },
    at: { type: Date, default: Date.now },
  },
  { _id: true }
);

/**
 * Shared Chat schema matching PS-02 Section 11 (Member 2 contract).
 */
const chatSchema = new mongoose.Schema(
  {
    gameId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Game',
      required: true,
      unique: true,
      index: true,
    },
    disabled: {
      type: Boolean,
      default: false,
    },
    mutedUserIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
      default: [],
    },
    mutedByUserIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
      default: [],
    },
    messages: {
      type: [chatMessageSchema],
      default: [],
    },
  },
  { timestamps: true }
);

export const Chat = mongoose.models.Chat || mongoose.model('Chat', chatSchema);
export default Chat;
