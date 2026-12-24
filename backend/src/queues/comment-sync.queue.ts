import { syncComments } from '../services/comment.service';
import { defineEngagementQueue } from './engagement-queue';
import { JOB_NAMES, QUEUE_NAMES } from './queue-names';

const comments = defineEngagementQueue(QUEUE_NAMES.COMMENT_SYNC, JOB_NAMES.SYNC_COMMENTS, syncComments);

export const initCommentSyncQueue = comments.queue;
export const initCommentSyncWorker = comments.startWorker;
export const scheduleCommentsSync = comments.schedule;
