/**
 * PostReport: a player reports someone else's forum post to the moderators
 * (Equoria-puj1e.3, owner ruling q382).
 *
 * The form itself (reasons, note, send, the reported state) is the shared
 * components/community/ReportForm, which direct messages use too (Equoria-10fyr).
 */

import { ReportForm } from '@/components/community/ReportForm';
import { useReportPost } from '@/hooks/api/useForum';

export { reportedMessage } from '@/components/community/ReportForm';

export interface PostReportProps {
  threadId: number;
  postId: number;
  /** The viewer already has an open report on this post. */
  reported: boolean;
}

export function PostReport({ threadId, postId, reported }: PostReportProps) {
  const send = useReportPost();
  return (
    <ReportForm
      what="post"
      reported={reported}
      sending={send}
      onSend={(reason, note) => send.mutate({ threadId, postId, reason, note })}
    />
  );
}

export default PostReport;
