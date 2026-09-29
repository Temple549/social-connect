import { apiRequest } from './client';
import { Comment } from '@/types/api';

export async function getComments(
  contentId: string,
  platform: 'facebook' | 'instagram',
  token: string
): Promise<Comment[]> {
  return apiRequest<Comment[]>(`/content/${contentId}/comments?platform=${platform}`, {
    method: 'GET',
    token,
  });
}

export async function replyToComment(
  contentId: string,
  commentId: string,
  message: string,
  token: string
): Promise<Comment> {
  return apiRequest<Comment>(`/content/${contentId}/comments/${commentId}/replies`, {
    method: 'POST',
    body: JSON.stringify({ message }),
    headers: {
      'Content-Type': 'application/json',
    },
    token,
  });
}
