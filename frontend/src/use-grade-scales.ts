import { gradeScaleApi } from './grade-scale-data';
import { queryKeys } from './query-keys';
import { useData } from './use-data';

const loadScales = () => gradeScaleApi.list();

/** The scales are constants of the server, so they stay fresh for a day and load once however many forms open. */
const scalesStaleTime = 24 * 60 * 60 * 1000;

/** The server's grade scales. A page still works without them: forms fall back to what is saved. */
export function useGradeScales() {
  const loaded = useData(queryKeys.gradeScales, loadScales, { staleTime: scalesStaleTime });
  return {
    scales: loaded.state === 'ok' ? loaded.data.scales : [],
    failed: loaded.state === 'error',
    /** True once the list arrived, even when it is empty, so "loading" and "no scales" read differently. */
    loaded: loaded.state === 'ok',
  };
}
