import { useNavigate, useParams } from 'react-router';

import {
  certificationApi,
  type CertificationInput,
  type CertificationPaths,
} from '../certification-data';
import { ErrorState } from '../components/error-state/error-state';
import { NotFoundPage } from '../components/not-found/not-found-page';
import { PageHeader } from '../components/ui/page-header';
import { SkeletonList } from '../components/ui/skeleton';
import { toast } from '../components/ui/sonner';
import { useCreateKey } from '../lib/create-key';
import { queryKeys } from '../query-keys';
import { useData, useInvalidate } from '../use-data';
import { FormFields } from './form';
import { emptyForm, toForm } from './form-data';
import { isNotFound, loadOne, notFoundText } from './shared-data';

export function NewCertification({ paths }: { paths: CertificationPaths }) {
  const navigate = useNavigate();
  const invalidate = useInvalidate();
  const key = useCreateKey();
  const create = async (input: CertificationInput) => {
    const { certification } = await certificationApi.create(
      input,
      key.headersFor('/api/certifications', input),
    );
    key.done();
    void invalidate(queryKeys.goals);
    toast.success(`Added the '${certification.name}' goal`);
    void navigate(paths.detail(certification.id));
  };
  return (
    <section aria-labelledby="page-title" className="flex flex-col gap-6">
      <PageHeader backTo={{ to: paths.list, label: 'Certification list' }} title="Add goal" />
      <FormFields initial={emptyForm} submitLabel="Add" cancelTo={paths.list} onSubmit={create} />
    </section>
  );
}

export function EditCertification({ paths }: { paths: CertificationPaths }) {
  const { id = '' } = useParams();
  const loaded = useData(queryKeys.goal(id), () => loadOne(id));
  const navigate = useNavigate();
  const invalidate = useInvalidate();
  const update = async (input: CertificationInput) => {
    const { certification } = await certificationApi.update(Number(id), input);
    void invalidate(queryKeys.goals, queryKeys.tasks);
    toast.success('Saved');
    void navigate(paths.detail(certification.id));
  };
  return (
    <section aria-labelledby="page-title" className="flex flex-col gap-6">
      <PageHeader
        backTo={{
          to: loaded.state === 'ok' ? paths.detail(loaded.data.certification.id) : paths.list,
          label: loaded.state === 'ok' ? loaded.data.certification.name : 'Certification list',
        }}
        title="Edit goal"
      />
      {loaded.state === 'loading' ? <SkeletonList rows={4} /> : null}
      {loaded.state === 'error' && isNotFound(loaded.error) ? (
        <NotFoundPage
          title="Goal not found"
          message={notFoundText(loaded.error)}
          backTo={{ to: paths.list, label: 'Back to the certification list' }}
        />
      ) : null}
      {loaded.state === 'error' && !isNotFound(loaded.error) ? (
        <ErrorState
          error={loaded.error}
          fallback="Could not load the certification goal"
          onRetry={loaded.retry}
        />
      ) : null}
      {loaded.state === 'ok' ? (
        <FormFields
          initial={toForm(loaded.data.certification)}
          submitLabel="Save"
          cancelTo={paths.detail(loaded.data.certification.id)}
          onSubmit={update}
        />
      ) : null}
    </section>
  );
}
