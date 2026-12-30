import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api';

const DONE = ['completed', 'failed', 'obsolete'];

/**
 * Follows the satellite reading of a parcel. `active` is the unfinished job the API reports (saving a parcel starts
 * one by itself); `follow` tracks one the user just requested. Refreshes the observations when it completes.
 */
export function useNdviJob(parcel: string | undefined, active?: { id: string } | null) {
  const q = useQueryClient();
  const [jobId, setJobId] = useState('');
  useEffect(() => { setJobId(''); }, [parcel]);
  useEffect(() => { if (active?.id) setJobId(current => current || active.id); }, [active?.id, parcel]);
  const job = useQuery({
    queryKey: ['job', jobId], queryFn: () => api('/jobs/' + jobId), enabled: !!jobId,
    refetchInterval: query => (DONE.includes(query.state.data?.status) ? false : 5000),
  });
  const status: string | undefined = job.data?.status;
  useEffect(() => {
    if (status !== 'completed') return;
    q.invalidateQueries({ queryKey: ['ndvi', parcel] });
    q.invalidateQueries({ queryKey: ['dashboard-ndvi', parcel] });
  }, [status, parcel, q]);
  return { job, busy: !!jobId && !DONE.includes(status || ''), follow: setJobId };
}
