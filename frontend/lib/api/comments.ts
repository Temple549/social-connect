import type { Comment, CommentReply, Pagination, Platform } from '@/types/api';
import { endpoints, request } from './client';

export async function getComments(
  contentId: string,
  query: { platform: Platform; page?: number },
  token: string
): Promise<{ data: Comment[]; pagination: Pagination }> {
  return request(endpoints.listComments, { token, params: { id: contentId }, query });
}

export async function replyToComment(
  contentId: string,
  commentId: string,
  message: string,
  token: string
): Promise<CommentReply> {
  return (
    await request(endpoints.replyToComment, {
      token,
      params: { id: contentId, commentId },
      body: { message },
    })
  ).data;
}
