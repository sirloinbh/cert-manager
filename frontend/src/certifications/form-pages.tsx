import { useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router';

import {
  certificationApi,
  type CertificationInput,
  type CertificationPaths,
} from '../certification-data';
import { ErrorState } from '../components/error-state/error-state';
import { NotFoundPage } from '../components/not-found/not-found-page';
import { ConfirmDialog } from '../components/ui/confirm-dialog';
import { PageHeader } from '../components/ui/page-header';
import { SkeletonList } from '../components/ui/skeleton';
import { toast } from '../components/ui/sonner';
import { examAttemptApi, type ExpiryChange, expiryChanges } from '../exam-attempt-data';
import { useCreateKey } from '../lib/create-key';
import { formatDate, plural } from '../lib/format';
import { errorText } from '../lib/use-notice';
import { queryKeys } from '../query-keys';
import { useData, useWrite } from '../use-data';
import { savedState } from '../use-leave-guard';
import { FormFields } from './form';
import { emptyForm, toForm } from './form-data';
import { isNotFound, loadOne, notFoundText } from './shared-data';

export function NewCertification({ paths }: { paths: CertificationPaths }) {
  const navigate = useNavigate();
  const key = useCreateKey();
  const createGoal = useWrite(
    async (input: CertificationInput) => {
      const created = await certificationApi.create(
        input,
        key.headersFor('/api/certifications', input),
      );
      key.done();
      return created;
    },
    { invalidate: [queryKeys.goals] },
  );
  const create = async (input: CertificationInput) => {
    const { certification } = await createGoal.mutateAsync(input);
    toast.success(`Added the '${certification.name}' goal`);
    void navigate(paths.detail(certification.id), { state: savedState });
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
  const updateGoal = useWrite(
    (input: CertificationInput) => certificationApi.update(Number(id), input),
    // The server also moves the attempts' expiry dates, and the latest attempts carry the goal's name (#404).
    { invalidate: [queryKeys.goals, queryKeys.tasks, queryKeys.latestAttempts] },
  );
  // #407 A new validity rewrites the expiry dates of the attempts, so it is saved only after they were shown.
  const [question, setQuestion] = useState<{
    input: CertificationInput;
    changes: ExpiryChange[];
  }>();
  const [asking, setAsking] = useState(false);
  const returnFocus = useRef<HTMLElement>(null);
  const save = async (input: CertificationInput, changed: number) => {
    const { certification } = await updateGoal.mutateAsync(input);
    toast.success(
      changed > 0 ? `Saved. Changed the expiry date of ${plural(changed, 'attempt')}` : 'Saved',
    );
    void navigate(paths.detail(certification.id), { state: savedState });
  };
  const update = async (input: CertificationInput) => {
    const saved = loaded.state === 'ok' ? loaded.data.certification : input;
    if (
      input.validityKind !== saved.validityKind ||
      input.validityMonths !== saved.validityMonths
    ) {
      returnFocus.current = document.activeElement as HTMLElement | null;
      // Read now, not from the cache: the dates shown must be the ones that are replaced.
      const { attempts } = await examAttemptApi.list(Number(id));
      const changes = expiryChanges(attempts, input);
      if (changes.length > 0) {
        setQuestion({ input, changes });
        setAsking(true);
        return false;
      }
    }
    await save(input, 0);
    return true;
  };
  const confirm = async () => {
    if (!question) return;
    try {
      await save(question.input, question.changes.length);
    } catch (error) {
      // The open dialog covers the form, so the reason goes in a toast above it.
      toast.error(errorText(error, 'Could not save'));
      throw error;
    }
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
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        returnFocusRef={returnFocus}
        title="Change the expiry dates?"
        description={
          <>
            Saving this validity replaces these dates, including any you typed yourself.
            {question?.changes.map(({ id: attemptId, examDate, from, to }) => (
              <span key={attemptId} className="mt-2 block">
                {`Exam on ${formatDate(examDate)}: ${from ? formatDate(from) : 'no date'} → ${to ? formatDate(to) : 'no date'}`}
              </span>
            ))}
          </>
        }
        confirmLabel="Save and change dates"
        onConfirm={confirm}
      />
    </section>
  );
}
