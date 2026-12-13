/** BullMQ queue + job contract shared by the API (producer) and the worker (consumer). */
export const MEDIA_QUEUE = 'media-processing';

export interface ProcessMediaJob {
  kind: 'AUDIO' | 'VIDEO';
  /** Song id (AUDIO) or Video id (VIDEO). */
  mediaId: string;
  userId: string;
  uploadSessionId: string;
}
