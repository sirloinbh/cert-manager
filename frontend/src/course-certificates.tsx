import { ExternalLink, GraduationCap, Pencil, Plus, Trash2 } from 'lucide-react';
import { type FormEvent, type MouseEvent, useId, useState } from 'react';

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
import { Spinner } from './components/ui/spinner';
import {
  type CourseCertificate,
  courseCertificateApi,
  type CourseCertificateInput,
  hoursText,
  newestFirst,
} from './course-certificate-data';
import { controlClass, toNumber } from './form-fields';
import { RequestError } from './lib/api';
import { formatDate } from './lib/format';
import { errorText, useNotice } from './lib/use-notice';
import { cn } from './lib/utils';
import { useReloading } from './use-load';
import { useSectionFocus } from './use-section-focus';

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
}: {
  record: CourseCertificate | null;
  onSubmit: (input: CourseCertificateInput) => Promise<unknown>;
}) {
  const id = useId();
  const notice = useNotice();
  const [form, setForm] = useState<Form>(record ? fromRecord(record) : emptyForm);
  const [pending, setPending] = useState(false);
  const set = (key: keyof Form) => (value: string) => setForm((c) => ({ ...c, [key]: value }));

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPending(true);
    notice.clear();
    onSubmit({ ...form, hours: toNumber(form.hours) }).catch((error: unknown) => {
      notice.error(error, 'Could not save');
      setPending(false);
    });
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
        <textarea
          id={`${id}-memo`}
          rows={3}
          className={cn(controlClass, 'min-h-20 py-2')}
          value={form.memo}
          onChange={(e) => set('memo')(e.target.value)}
        />
      </div>
      <Notice notice={notice.notice} />
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="outline" disabled={pending}>
            Cancel
          </Button>
        </DialogClose>
        <Button type="submit" disabled={pending} aria-busy={pending || undefined}>
          {pending ? <Spinner size="sm" label="Saving" /> : null}
          Save
        </Button>
      </DialogFooter>
    </form>
  );
}

const load = () => courseCertificateApi.list();

/** #237 The Course certificates page: a gallery of completion certificates, newest first. */
export function CourseCertificates() {
  const { loaded, data, reload } = useReloading('all', load);
  const [editing, setEditing] = useState<{ open: boolean; record: CourseCertificate | null }>({
    open: false,
    record: null,
  });
  const [saving, setSaving] = useState(false);
  const focus = useSectionFocus();
  const openForm = (event: MouseEvent<HTMLElement>, record: CourseCertificate | null) => {
    focus.remember(event);
    setEditing({ open: true, record });
  };

  const save = async (record: CourseCertificate | null, input: CourseCertificateInput) => {
    let saved: CourseCertificate;
    setSaving(true);
    try {
      ({ courseCertificate: saved } = record
        ? await courseCertificateApi.update(record.id, input)
        : await courseCertificateApi.create(input));
    } finally {
      setSaving(false);
    }
    setEditing({ open: false, record });
    reload((list) => ({
      courseCertificates: newestFirst([
        saved,
        ...list.courseCertificates.filter((item) => item.id !== saved.id),
      ]),
    }));
    toast.success('Saved the course certificate');
  };

  const remove = async (record: CourseCertificate) => {
    try {
      await courseCertificateApi.remove(record.id);
    } catch (error) {
      // Already gone counts as deleted; anything else keeps the dialog open with the reason.
      if (!(error instanceof RequestError && error.status === 404)) {
        toast.error(errorText(error, 'Could not delete the course certificate'));
        throw error;
      }
    }
    toast.success('Deleted the course certificate');
    focus.afterRemoval();
    reload((list) => ({
      courseCertificates: list.courseCertificates.filter((item) => item.id !== record.id),
    }));
  };

  const items = data?.courseCertificates ?? [];
  const addButton = (
    <Button onClick={(event) => openForm(event, null)}>
      <Plus aria-hidden />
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
                    <Pencil aria-hidden />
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
                        <Trash2 aria-hidden />
                      </Button>
                    }
                  />
                </div>
              </div>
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
                    <ExternalLink className="size-3.5" aria-hidden />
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
                    <ExternalLink className="size-3.5" aria-hidden />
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
        onOpenChange={(open) => !saving && setEditing((current) => ({ ...current, open }))}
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
            onSubmit={(input) => save(editing.record, input)}
          />
        </DialogContent>
      </Dialog>
    </section>
  );
}
