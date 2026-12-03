import mongoose from 'mongoose';

/**
 * Admin moderation audit log schema (bans, unbans, flags, report decisions, game voids).
 */
const auditLogSchema = new mongoose.Schema(
  {
    action: {
      type: String,
      enum: [
        'USER_BAN',
        'USER_UNBAN',
        'USER_FLAG',
        'USER_UNFLAG',
        'REPORT_REVIEWED',
        'REPORT_RESOLVED',
        'REPORT_DISMISSED',
        'REPORT_ACTIONED',
        'GAME_VOID',
      ],
      required: true,
      index: true,
    },
    adminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    targetUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    targetGameId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Game',
      default: null,
    },
    targetReportId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Report',
      default: null,
    },
    reason: { type: String, default: '' },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

export const AuditLog =
  mongoose.models.AuditLog || mongoose.model('AuditLog', auditLogSchema);
export default AuditLog;
