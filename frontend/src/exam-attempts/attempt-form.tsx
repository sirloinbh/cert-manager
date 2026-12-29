import { type FormEvent, useEffect, useId, useRef, useState } from 'react';

import { type Certification } from '../certification-data';
import { SaveButton } from '../components/save-button/save-button';
import { Button } from '../components/ui/button';
import { DialogClose, DialogFooter } from '../components/ui/dialog';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { NativeSelect } from '../components/ui/native-select';
import { Notice } from '../components/ui/notice';
import { Textarea } from '../components/ui/textarea';
import {
  addMonths,
  type ExamAttempt,
  type ExamAttemptInput,
  hasExpiry,
  type Outcome,
  outcomeLabels,
  outcomes,
} from '../exam-attempt-data';
import { changed, toNumber } from '../form-fields';
import { type GradeScale, gradesForScore } from '../grade-scale-data';
import { formatDate } from '../lib/format';
import { useNotice } from '../lib/use-notice';
import { FormState, lastDate } from './attempt-data';

export function AttemptForm({
  certification,
  gradeScale,
  attempt,
  examDate = '',
  onSubmit,
  onDirtyChange,
}: {
  certification: Certification;
  gradeScale: GradeScale | undefined;
  attempt: ExamAttempt | null;
  /** The date a new attempt starts with. */
  examDate?: string | undefined;
  onSubmit: (input: ExamAttemptInput) => Promise<unknown>;
  /** Tells the dialog whether the form holds input that closing would drop (#412). */
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [form, setForm] = useState<FormState>({
    examDate: attempt?.examDate ?? examDate,
    outcome: attempt?.outcome ?? 'waiting',
    score: attempt?.score === null || attempt === null ? '' : String(attempt.score),
    grade: attempt?.grade ?? '',
    expiresOn: attempt?.expiresOn ?? '',
    memo: attempt?.memo ?? '',
  });
  // A saved result keeps what the user decided, even an empty date ("not known"). Until then the date follows the exam.
  const [expiryEdited, setExpiryEdited] = useState(attempt !== null && hasExpiry(attempt.outcome));
  // Likewise a saved grade stays. Until there is one, the grade follows the score when one level fits.
  const [gradeEdited, setGradeEdited] = useState(Boolean(attempt?.grade));
  const [start] = useState({ form, expiryEdited, gradeEdited });
  const dirty =
    changed(form, start.form) ||
    expiryEdited !== start.expiryEdited ||
    gradeEdited !== start.gradeEdited;
  useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);
  const [pending, setPending] = useState(false);
  const expiryInput = useRef<HTMLInputElement>(null);
  const notice = useNotice();
  const id = useId();
  const set =
    <K extends keyof FormState>(key: K) =>
    (value: FormState[K]) =>
      setForm((current) => ({ ...current, [key]: value }));

  const { validityKind, validityMonths } = certification;
  const months = validityKind === 'months' ? validityMonths : null;
  const prefilled = months !== null && form.examDate ? addMonths(form.examDate, months) : '';
  const expiresOn = expiryEdited ? form.expiresOn : prefilled;
  const showResult = form.outcome !== 'waiting';
  const showExpiry = hasExpiry(form.outcome) && validityKind !== 'none';
  const score = toNumber(form.score);
  const fitting = gradeScale && typeof score === 'number' ? gradesForScore(gradeScale, score) : [];
  const suggested = fitting.length === 1 ? (fitting[0]?.value ?? '') : '';
  const grade = gradeScale && !gradeEdited ? suggested : form.grade;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPending(true);
    notice.clear();
    onSubmit({
      examDate: form.examDate,
      outcome: form.outcome,
      score: showResult ? toNumber(form.score) : null,
      grade: showResult ? grade : null,
      expiresOn: showExpiry && expiresOn !== '' ? expiresOn : null,
      memo: form.memo,
    }).catch((error: unknown) => {
      notice.error(error, 'Could not save');
      setPending(false);
    });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" aria-busy={pending || undefined}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-date`}>Exam date</Label>
          <Input
            id={`${id}-date`}
            type="date"
            required
            max={lastDate}
            value={form.examDate}
            onChange={(e) => set('examDate')(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-outcome`}>Outcome</Label>
          <NativeSelect
            id={`${id}-outcome`}
            value={form.outcome}
            onChange={(e) => set('outcome')(e.target.value as Outcome)}
          >
            {outcomes.map((value) => (
              <option key={value} value={value}>
                {outcomeLabels[value]}
              </option>
            ))}
          </NativeSelect>
        </div>
      </div>
      {showResult ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-score`}>Score</Label>
            <Input
              id={`${id}-score`}
              type="number"
              inputMode="numeric"
              min={0}
              value={form.score}
              onChange={(e) => set('score')(e.target.value)}
              aria-describedby={certification.targetScore === null ? undefined : `${id}-score-hint`}
            />
            {certification.targetScore === null ? null : (
              <p id={`${id}-score-hint`} className="text-caption text-muted-foreground">
                The target score is {certification.targetScore}.
              </p>
            )}
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-grade`}>Grade</Label>
            {gradeScale ? (
              <>
                <NativeSelect
                  id={`${id}-grade`}
                  value={grade}
                  onChange={(e) => {
                    setGradeEdited(true);
                    set('grade')(e.target.value);
                  }}
                  aria-describedby={`${id}-grade-hint`}
                >
                  <option value="">None</option>
                  {[...gradeScale.levels].reverse().map((level) => (
                    <option key={level.value} value={level.value}>
                      {level.label}
                    </option>
                  ))}
                  {/* An older format such as "Level 7" stays selectable until the user changes it. */}
                  {grade && !gradeScale.levels.some((level) => level.value === grade) ? (
                    <option value={grade}>{grade}</option>
                  ) : null}
                </NativeSelect>
                <p
                  id={`${id}-grade-hint`}
                  // The grade changes with the score, so the reason is announced too.
                  aria-live="polite"
                  className="text-caption break-keep text-muted-foreground"
                >
                  {fitting.length > 1
                    ? `A score of ${score} is one of ${fitting.map((level) => level.label).join(', ')}. Choose the grade shown on your score report.`
                    : suggested
                      ? `The standard grade for a score of ${score} is ${fitting[0]?.label ?? suggested}.`
                      : 'Choose from the list.'}
                </p>
              </>
            ) : (
              <Input
                id={`${id}-grade`}
                maxLength={200}
                value={form.grade}
                onChange={(e) => {
                  // The list can arrive while this is being typed; what was typed stays.
                  setGradeEdited(true);
                  set('grade')(e.target.value);
                }}
              />
            )}
          </div>
        </div>
      ) : null}
      {showExpiry ? (
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-expires`}>Expiry date</Label>
          <Input
            id={`${id}-expires`}
            ref={expiryInput}
            type="date"
            className="sm:max-w-60"
            min={form.examDate || undefined}
            max={lastDate}
            value={expiresOn}
            onChange={(e) => {
              setExpiryEdited(true);
              set('expiresOn')(e.target.value);
            }}
          />
          {prefilled !== '' && expiresOn !== prefilled ? (
            <Button
              type="button"
              variant="link"
              size="sm"
              className="h-auto w-fit justify-start p-0 text-left break-keep whitespace-normal"
              onClick={() => {
                setExpiryEdited(false);
                // The button disappears once the date matches, so focus moves to what it filled.
                expiryInput.current?.focus();
              }}
            >
              Fill in {months} months after the exam date ({formatDate(prefilled)})
            </Button>
          ) : null}
        </div>
      ) : null}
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
