import { GraduationCap } from 'lucide-react';
import { type FormEvent, type MouseEvent, useEffect, useId, useState } from 'react';

import { SaveButton } from './components/save-button/save-button';
import { Button } from './components/ui/button';
import { ConfirmDialog } from './components/ui/confirm-dialog';
import { DateField } from './components/ui/date-field';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './components/ui/dialog';
import { EmptyState } from './components/ui/empty-state';
import { Input } from './components/ui/input';
import { Label } from './components/ui/label';
import { Notice } from './components/ui/notice';
import { PageHeader } from './components/ui/page-header';
import { SkeletonList } from './components/ui/skeleton';
import { toast } from './components/ui/sonner';
import { Textarea } from './components/ui/textarea';
import { UnsavedChangesDialog } from './components/unsaved-changes/unsaved-changes-dialog';
import {
  type CourseCertificate,
  courseCertificateApi,
  type CourseCertificateInput,
  fileProblem,
  fileTypes,
  fileViewUrl,
  hoursText,
  newestFirst,
} from './course-certificate-data';
import { changed, toNumber } from './form-fields';
import { RequestError } from './lib/api';
import { useCreateKey } from './lib/create-key';
import { formatDate } from './lib/format';
import { AddIcon, DeleteIcon, EditIcon, ExternalLinkIcon } from './lib/icons';
import { errorText, useNotice } from './lib/use-notice';
import { queryKeys } from './query-keys';
import { useEditableData, useWrite } from './use-data';
import { useLeaveGuard } from './use-leave-guard';
import { useSectionFocus } from './use-section-focus';

/** What the owner chose for the file: nothing, a new one, or to remove the current one. */
type FileChange = { upload: File | null; remove: boolean };

type Form = {
  title: string;
  provider: string;
  courseUrl: string;
  credentialUrl: string;
  completedOn: string;
  hours: string;
  memo: string;
};

const emptyForm: Form = {
  title: '',
  provider: '',
  courseUrl: '',
  credentialUrl: '',
  completedOn: '',
  hours: '',
  memo: '',
};

const fromRecord = (item: CourseCertificate): Form => ({
  ...item,
  hours: item.hours === null ? '' : String(item.hours),
});

function CertificateForm({
  record,
  onSubmit,
  onDirtyChange,
}: {
  record: CourseCertificate | null;
  onSubmit: (input: CourseCertificateInput, file: FileChange) => Promise<unknown>;
  /** Tells the dialog whether the form holds input that closing would drop (#412). */
  onDirtyChange: (dirty: boolean) => void;
}) {
  const id = useId();
  const notice = useNotice();
  const [form, setForm] = useState<Form>(record ? fromRecord(record) : emptyForm);
  const [pending, setPending] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [removeFile, setRemoveFile] = useState(false);
  const [start] = useState(form);
  const dirty = changed(form, start) || file !== null || removeFile;
  useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);
  const set = (key: keyof Form) => (value: string) => setForm((c) => ({ ...c, [key]: value }));

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const problem = file ? fileProblem(file) : null;
    if (problem) {
      notice.error(problem);
      return;
    }
    setPending(true);
    notice.clear();
    onSubmit({ ...form, hours: toNumber(form.hours) }, { upload: file, remove: removeFile }).catch(
      (error: unknown) => {
        notice.error(error, 'Could not save');
        setPending(false);
      },
    );
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" aria-busy={pending || undefined}>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-title`}>Title</Label>
        <Input
          id={`${id}-title`}
          required
          maxLength={200}
          value={form.title}
          onChange={(e) => set('title')(e.target.value)}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-provider`}>Provider</Label>
          <Input
            id={`${id}-provider`}
            value={form.provider}
            onChange={(e) => set('provider')(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-hours`}>Hours</Label>
          <Input
            id={`${id}-hours`}
            inputMode="numeric"
            value={form.hours}
            onChange={(e) => set('hours')(e.target.value)}
          />
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-date`}>Completion date</Label>
        <DateField
          id={`${id}-date`}
          label="Completion date"
          required
          value={form.completedOn}
          onValueChange={set('completedOn')}
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-credential`}>Certificate link</Label>
        <Input
          id={`${id}-credential`}
          type="url"
          inputMode="url"
          placeholder="https://"
          value={form.credentialUrl}
          onChange={(e) => set('credentialUrl')(e.target.value)}
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-course`}>Course link</Label>
        <Input
          id={`${id}-course`}
          type="url"
          inputMode="url"
          placeholder="https://"
          value={form.courseUrl}
          onChange={(e) => set('courseUrl')(e.target.value)}
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-memo`}>Memo</Label>
        <Textarea
          id={`${id}-memo`}
          rows={3}
          className="min-h-20"
          value={form.memo}
          onChange={(e) => set('memo')(e.target.value)}
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-file`}>Certificate file</Label>
        <Input
          id={`${id}-file`}
          type="file"
          accept={fileTypes.join(',')}
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
        <p className="text-caption text-muted-foreground">PNG, JPEG or PDF, up to 5 MB.</p>
        {record?.fileType && !file ? (
          <label className="flex items-center gap-2 text-body-sm">
            <input
              type="checkbox"
              checked={removeFile}
              onChange={(e) => setRemoveFile(e.target.checked)}
            />
            Remove the current file
          </label>
        ) : null}
      </div>
      <Notice notice={notice.notice} />
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="outline" disabled={pending}>
            Cancel
          </Button>
        </DialogClose>
        <SaveButton pending={pending}>Save</SaveButton>
      </DialogFooter>
    </form>
  );
}

type CourseList = Awaited<ReturnType<typeof courseCertificateApi.list>>;

const load = () => courseCertificateApi.list();

/** #237 The Course certificates page: a gallery of completion certificates, newest first. */
export function CourseCertificates() {
  const { loaded, data } = useEditableData(queryKeys.courseCertificates, load);
  const key = useCreateKey();
  const saveRecord = useWrite<
    { saved: CourseCertificate; fileError: unknown },
    { record: CourseCertificate | null; input: CourseCertificateInput; change: FileChange },
    CourseList
  >(
    async ({ record, input, change }) => {
      let { courseCertificate: saved } = record
        ? await courseCertificateApi.update(record.id, input)
        : await courseCertificateApi.create(
            input,
            key.headersFor('/api/course-certificates', input),
          );
      key.done();
      // The file is a second request: when it fails the record stays saved and the owner is told what to retry.
      let fileError: unknown;
      try {
        if (change.upload)
          ({ courseCertificate: saved } = await courseCertificateApi.uploadFile(
            saved.id,
            change.upload,
          ));
        else if (change.remove && saved.fileType)
          ({ courseCertificate: saved } = await courseCertificateApi.removeFile(saved.id));
      } catch (error) {
        fileError = error;
      }
      return { saved, fileError };
    },
    {
      list: queryKeys.courseCertificates,
      applied: (list, { saved }) => ({
        courseCertificates: newestFirst([
          saved,
          ...list.courseCertificates.filter((item) => item.id !== saved.id),
        ]),
      }),
    },
  );
  const removeRecord = useWrite<void, CourseCertificate, CourseList>(
    async (record) => {
      try {
        await courseCertificateApi.remove(record.id);
      } catch (error) {
        // Already gone counts as deleted; anything else keeps the dialog open with the reason.
        if (!(error instanceof RequestError && error.status === 404)) throw error;
      }
    },
    {
      list: queryKeys.courseCertificates,
      optimistic: (list, record) => ({
        courseCertificates: list.courseCertificates.filter((item) => item.id !== record.id),
      }),
    },
  );
  const [editing, setEditing] = useState<{ open: boolean; record: CourseCertificate | null }>({
    open: false,
    record: null,
  });
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const leave = useLeaveGuard(editing.open && dirty);
  const focus = useSectionFocus();
  const openForm = (event: MouseEvent<HTMLElement>, record: CourseCertificate | null) => {
    focus.remember(event);
    setEditing({ open: true, record });
  };

  const save = async (
    record: CourseCertificate | null,
    input: CourseCertificateInput,
    change: FileChange,
  ) => {
    setSaving(true);
    let result: { saved: CourseCertificate; fileError: unknown };
    try {
      result = await saveRecord.mutateAsync({ record, input, change });
    } finally {
      setSaving(false);
    }
    setEditing({ open: false, record });
    if (result.fileError)
      toast.error(`Saved, but the file was not changed: ${errorText(result.fileError)}`);
    else toast.success('Saved the course certificate');
  };

  const remove = async (record: CourseCertificate) => {
    try {
      await removeRecord.mutateAsync(record);
    } catch (error) {
      toast.error(errorText(error, 'Could not delete the course certificate'));
      throw error;
    }
    toast.success('Deleted the course certificate');
    focus.afterRemoval();
  };

  const items = data?.courseCertificates ?? [];
  const addButton = (
    <Button onClick={(event) => openForm(event, null)}>
      <AddIcon aria-hidden />
      Add certificate
    </Button>
  );

  return (
    <section aria-labelledby="page-title" className="flex flex-col gap-6">
      <PageHeader title="Course certificates" headingRef={focus.heading} actions={addButton} />
      {loaded.state === 'loading' && !data ? <SkeletonList rows={3} /> : null}
      {loaded.state === 'error' && !data ? (
        <Notice
          notice={{
            kind: 'error',
            text: errorText(loaded.error, 'Could not load the course certificates'),
          }}
        />
      ) : null}
      {data && items.length === 0 ? (
        <EmptyState
          className="break-keep"
          icon={<GraduationCap />}
          title="No course certificates yet"
          description="Add a certificate from an online course and it shows here, newest first."
          action={addButton}
        />
      ) : null}
      {items.length > 0 ? (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex flex-col gap-3 rounded-xl border bg-card p-4 text-card-foreground shadow-sm"
            >
              <div className="flex items-start justify-between gap-3">
                <h2 className="text-body font-semibold break-keep">{item.title}</h2>
                <div className="flex shrink-0 gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Edit ${item.title}`}
                    onClick={(event) => openForm(event, item)}
                  >
                    <EditIcon aria-hidden />
                  </Button>
                  <ConfirmDialog
                    title="Delete this course certificate?"
                    description={`This deletes '${item.title}'. This cannot be undone.`}
                    onConfirm={() => remove(item)}
                    trigger={
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-destructive"
                        aria-label={`Delete ${item.title}`}
                      >
                        <DeleteIcon aria-hidden />
                      </Button>
                    }
                  />
                </div>
              </div>
              {item.fileType?.startsWith('image/') ? (
                <img
                  src={fileViewUrl(item)}
                  alt={`Certificate of ${item.title}`}
                  loading="lazy"
                  className="h-48 w-full rounded-md border bg-muted object-contain"
                />
              ) : null}
              <p className="text-body-sm break-keep text-muted-foreground">
                {[item.provider, hoursText(item.hours)].filter(Boolean).join(' · ')}
              </p>
              <p className="text-body-sm">
                <time dateTime={item.completedOn}>{formatDate(item.completedOn)}</time>
              </p>
              {item.memo ? (
                <p className="text-body-sm break-keep whitespace-pre-line">{item.memo}</p>
              ) : null}
              <div className="mt-auto flex flex-wrap gap-3 text-body-sm">
                {item.credentialUrl ? (
                  <a
                    href={item.credentialUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline"
                  >
                    View certificate
                    <ExternalLinkIcon className="size-3.5" aria-hidden />
                    <span className="sr-only">(opens in a new tab)</span>
                  </a>
                ) : null}
                {item.fileType === 'application/pdf' ? (
                  <a
                    href={fileViewUrl(item)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline"
                  >
                    View PDF
                    <ExternalLinkIcon className="size-3.5" aria-hidden />
                    <span className="sr-only">(opens in a new tab)</span>
                  </a>
                ) : null}
                {item.courseUrl ? (
                  <a
                    href={item.courseUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-muted-foreground underline-offset-4 hover:underline"
                  >
                    Course page
                    <ExternalLinkIcon className="size-3.5" aria-hidden />
                    <span className="sr-only">(opens in a new tab)</span>
                  </a>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      <Dialog
        open={editing.open}
        onOpenChange={(open) =>
          !saving && leave.guard(() => setEditing((current) => ({ ...current, open })))
        }
      >
        <DialogContent onCloseAutoFocus={focus.restore}>
          <DialogHeader>
            <DialogTitle>
              {editing.record ? 'Edit course certificate' : 'Add course certificate'}
            </DialogTitle>
          </DialogHeader>
          <CertificateForm
            key={editing.record?.id ?? 'new'}
            record={editing.record}
            onSubmit={(input, change) => save(editing.record, input, change)}
            onDirtyChange={setDirty}
          />
        </DialogContent>
      </Dialog>
      <UnsavedChangesDialog {...leave.dialogProps} />
    </section>
  );
}
