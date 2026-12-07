/**
 * MessageReport: a player reports a direct message they received to the
 * moderators (Equoria-10fyr, owner ruling BF-09B-10). The same reasons and the
 * same queue as a forum post report (q382); only this message goes to the
 * moderators, never the rest of the conversation.
 */

import { ReportForm } from './ReportForm';
import { useReportMessage } from '@/hooks/api/useMessages';

export interface MessageReportProps {
  messageId: number;
  /** The viewer already has an open report on this message. */
  reported: boolean;
}

export function MessageReport({ messageId, reported }: MessageReportProps) {
  const send = useReportMessage();
  return (
    <ReportForm
      what="message"
      reported={reported}
      sending={send}
      onSend={(reason, note) => send.mutate({ messageId, reason, note })}
    />
  );
}

export default MessageReport;
