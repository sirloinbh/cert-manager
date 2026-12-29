import { type FormEvent, useEffect, useId, useState } from 'react';

import { ProgressBar } from '../components/progress-bar/progress-bar';
import { SaveButton } from '../components/save-button/save-button';
import { Button } from '../components/ui/button';
import { DialogClose, DialogFooter } from '../components/ui/dialog';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Notice } from '../components/ui/notice';
import { changed } from '../form-fields';
import { useNotice } from '../lib/use-notice';
import { progress, type StudyTask } from '../study-plan-data';
import { DateField } from './plan-edits';

export function ProgressLine({ label, tasks }: { label: string; tasks: StudyTask[] }) {
  const value = progress(tasks);
  if (!value) return null;
  return (
    <ProgressBar
      label={label}
      value={value.percent}
      valueText={`${value.done}/${value.total} · ${value.percent}%`}
    />
  );
}

/** The form for a stage or a task: a title and the dates each one has. */
export function ItemForm({
  titleLabel,
  title,
  fields,
  dates,
  onSubmit,
  onDirtyChange,
}: {
  titleLabel: string;
  title: string;
  fields: DateField[];
  dates: Record<string, string | null>;
  onSubmit: (title: string, dates: Record<string, string | null>) => Promise<unknown>;
  /** Tells the dialog whether the form holds input that closing would drop (#412). */
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [text, setText] = useState(title);
  const [values, setValues] = useState(dates);
  const [start] = useState({ text, values });
  const dirty = text !== start.text || changed(values, start.values);
  useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);
  const [pending, setPending] = useState(false);
  const notice = useNotice();
  const id = useId();

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPending(true);
    notice.clear();
    onSubmit(text, values).catch((error: unknown) => {
      notice.error(error, 'Could not save');
      setPending(false);
    });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" aria-busy={pending || undefined}>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-title`}>{titleLabel}</Label>
        <Input
          id={`${id}-title`}
          required
          maxLength={200}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {fields.map((field) => (
          <div key={field.key} className="flex flex-col gap-2">
            <Label htmlFor={`${id}-${field.key}`}>{field.label}</Label>
            <Input
              id={`${id}-${field.key}`}
              type="date"
              max="9999-12-31"
              value={values[field.key] ?? ''}
              onChange={(e) =>
                setValues((current) => ({ ...current, [field.key]: e.target.value || null }))
              }
            />
          </div>
        ))}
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
