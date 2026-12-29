import { type FormEvent, useId, useState } from 'react';

import { SaveButton } from './components/save-button/save-button';
import { Button } from './components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './components/ui/dialog';
import { Input } from './components/ui/input';
import { Label } from './components/ui/label';
import { Notice } from './components/ui/notice';
import { Textarea } from './components/ui/textarea';
import { useNotice } from './lib/use-notice';
import type { UserAction, UserActionInput } from './user-action-data';

function ActionForm({
  action,
  today,
  onSubmit,
  onPendingChange,
}: {
  action: UserAction | null;
  today: string;
  onSubmit: (input: UserActionInput) => Promise<unknown>;
  onPendingChange: (pending: boolean) => void;
}) {
  const id = useId();
  const notice = useNotice();
  const [pending, setPending] = useState(false);
  const [form, setForm] = useState({
    title: action?.title ?? '',
    note: action?.note ?? '',
    linkUrl: action?.linkUrl ?? '',
    remindFrom: action?.remindFrom ?? today,
    dueDate: action?.dueDate ?? '',
  });
  // Every control follows its name, so one handler serves them all.
  const field = (name: keyof typeof form) => ({
    id: `${id}-${name}`,
    value: form[name],
    onChange: (event: { target: { value: string } }) =>
      setForm((current) => ({ ...current, [name]: event.target.value })),
  });

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPending(true);
    onPendingChange(true);
    notice.clear();
    try {
      await onSubmit({ ...form, linkUrl: form.linkUrl.trim(), dueDate: form.dueDate || null });
    } catch (error) {
      notice.error(error, 'Could not save');
      setPending(false);
    } finally {
      onPendingChange(false);
    }
  };

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="flex flex-col gap-4"
      aria-busy={pending || undefined}
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-title`}>Task</Label>
        <Input {...field('title')} required maxLength={200} />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-note`}>Note</Label>
        <Textarea {...field('note')} rows={3} className="min-h-20" />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-linkUrl`}>Link</Label>
        <Input {...field('linkUrl')} type="url" inputMode="url" placeholder="https://" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-remindFrom`}>Remind from</Label>
          <Input {...field('remindFrom')} type="date" required max="9999-12-31" />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-dueDate`}>Due date (optional)</Label>
          <Input {...field('dueDate')} type="date" min={form.remindFrom} max="9999-12-31" />
        </div>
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

/** Adds a manual task, or changes `action` (#411). Opens over the bell panel. */
export function UserActionDialog({
  open,
  action,
  today,
  onSubmit,
  onClose,
  onCloseAutoFocus,
}: {
  open: boolean;
  action: UserAction | null;
  today: string;
  onSubmit: (input: UserActionInput) => Promise<unknown>;
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
}) {
  const [saving, setSaving] = useState(false);
  return (
    // Closing during a save would lose its error and invite a duplicate.
    <Dialog open={open} onOpenChange={(next) => !next && !saving && onClose()}>
      <DialogContent onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader>
          <DialogTitle>{action ? 'Edit manual task' : 'Add manual task'}</DialogTitle>
          <DialogDescription className="break-keep">
            The bell shows it from the reminder day until you mark it as done.
          </DialogDescription>
        </DialogHeader>
        <ActionForm action={action} today={today} onSubmit={onSubmit} onPendingChange={setSaving} />
      </DialogContent>
    </Dialog>
  );
}
