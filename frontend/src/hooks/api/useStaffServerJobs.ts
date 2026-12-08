/**
 * The scheduled jobs and live connections in the Owner's Server Health
 * (Equoria-s6cd0, q158), read when she opens the office or presses Refresh.
 * Keys sit under ['staff', 'server-health'] like the memory and speed read, so
 * a fresh check-in refreshes them too.
 */

import { useQuery } from '@tanstack/react-query';
import { staffServerJobsApi } from '@/lib/api/staffServerJobs';

export const serverJobsKeys = {
  jobStatus: ['staff', 'server-health', 'job-status'] as const,
  jobHealth: ['staff', 'server-health', 'job-health'] as const,
  liveConnections: ['staff', 'server-health', 'live-connections'] as const,
};

export function useServerJobStatus() {
  return useQuery({ queryKey: serverJobsKeys.jobStatus, queryFn: staffServerJobsApi.jobStatus });
}

export function useServerJobHealth() {
  return useQuery({ queryKey: serverJobsKeys.jobHealth, queryFn: staffServerJobsApi.jobHealth });
}

export function useServerLiveConnections() {
  return useQuery({
    queryKey: serverJobsKeys.liveConnections,
    queryFn: staffServerJobsApi.liveConnections,
  });
}
