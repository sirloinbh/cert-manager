import { type FormEvent, useId, useState } from 'react';
import { Link } from 'react-router';

import {
  categories,
  categoryLabels,
  type CertificationInput,
  statuses,
  statusLabels,
  usedIssuers,
  validityKinds,
  validityLabels,
} from '../certification-data';
import { ErrorSummary } from '../components/form-errors/error-summary';
import { SaveButton } from '../components/save-button/save-button';
import { StickyActionBar } from '../components/scroll-aids/sticky-action-bar';
import { Button } from '../components/ui/button';
import { Combobox } from '../components/ui/combobox';
import { DateField } from '../components/ui/date-field';
import { addMonths, seoulToday } from '../components/ui/date-fields';
import { FieldError } from '../components/ui/field';
import { invalidProps } from '../components/ui/field-props';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { NativeSelect } from '../components/ui/native-select';
import { Notice } from '../components/ui/notice';
import { NumberInput } from '../components/ui/number-input';
import { SegmentedControl } from '../components/ui/segmented-control';
import { Textarea } from '../components/ui/textarea';
import { UnsavedChangesDialog } from '../components/unsaved-changes/unsaved-changes-dialog';
import { changed } from '../form-fields';
import { useNotice } from '../lib/use-notice';
import { queryKeys } from '../query-keys';
import { useData } from '../use-data';
import { useGradeScales } from '../use-grade-scales';
import { useLeaveGuard } from '../use-leave-guard';
import { FormState, toInput } from './form-data';
import { loadList } from './shared-data';

type Problems = { name?: string | undefined; validityMonths?: string | undefined };
const problemLabels = { name: 'Certification name', validityMonths: 'Validity months' } as const;

// What the server would refuse for sure, found first so the person sees it beside the field.
function validate(form: FormState): Problems {
  const found: Problems = {};
  if (!form.name.trim()) found.name = 'Enter the certification name';
  if (form.validityKind === 'months') {
    const months = Number(form.validityMonths);
    if (!form.validityMonths.trim() || !Number.isInteger(months) || months < 1)
      found.validityMonths = 'Enter the validity in whole months, 1 or more';
  }
  return found;
}

export function FormFields({
  initial,
  submitLabel,
  cancelTo,
  onSubmit,
}: {
  initial: FormState;
  submitLabel: string;
  cancelTo: string;
  /**
   * Resolves with false when nothing was sent, so the form can be used again. A page change after the save passes
   * `savedState`, or the form asks about the input it still holds.
   */
  onSubmit: (input: CertificationInput) => Promise<unknown>;
}) {
  const [form, setForm] = useState(initial);
  // A refresh of the goal can change `initial` while the form is open, so what it opened with is kept.
  const [start] = useState(initial);
  const leave = useLeaveGuard(changed(form, start));
  const [pending, setPending] = useState(false);
  // #287 Checked in the form before a request, so each problem is next to its field and listed above the form.
  const [problems, setProblems] = useState<Problems>({});
  const [attempts, setAttempts] = useState(0);
  const notice = useNotice();
  const id = useId();
  const { scales, failed, loaded } = useGradeScales();
  const scale = scales.find((item) => item.key === form.gradeScale);
  // Issuers already used, most used first, so a repeated issuer is picked instead of typed (#219).
  // Without the list (still loading or failed) the field is plain text.
  const goals = useData(queryKeys.goals, loadList);
  const issuers = goals.state === 'ok' ? usedIssuers(goals.data.certifications) : [];
  const set =
    <K extends keyof FormState>(key: K) =>
    (value: FormState[K]) =>
      setForm((current) => ({ ...current, [key]: value }));

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const found = validate(form);
    setProblems(found);
    if (Object.keys(found).length > 0) {
      setAttempts((count) => count + 1);
      return;
    }
    setPending(true);
    notice.clear();
    onSubmit(toInput(form)).then(
      (sent) => {
        if (sent === false) setPending(false);
      },
      (error: unknown) => {
        notice.error(error, 'Could not save');
        setPending(false);
      },
    );
  };

  return (
    <form
      onSubmit={submit}
      noValidate
      className="flex max-w-2xl flex-col gap-5"
      aria-busy={pending || undefined}
    >
      <ErrorSummary
        focusKey={attempts}
        // A cleared problem stays as a key without a message; listing it would open the summary and take focus (#396).
        errors={(Object.keys(problems) as (keyof Problems)[]).flatMap((name) => {
          const message = problems[name];
          return message ? [{ name, label: problemLabels[name], message }] : [];
        })}
      />
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-name`}>Certification name</Label>
        <Input
          id={`${id}-name`}
          required
          maxLength={200}
          value={form.name}
          onChange={(e) => {
            set('name')(e.target.value);
            setProblems((current) => ({ ...current, name: undefined }));
          }}
          {...invalidProps('name', problems.name)}
        />
        <FieldError name="name">{problems.name}</FieldError>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <span className="text-body-sm font-medium">Category</span>
          <SegmentedControl
            label="Category"
            options={categories.map((value) => ({ value, label: categoryLabels[value] }))}
            value={form.category}
            onValueChange={set('category')}
          />
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-body-sm font-medium">Status</span>
          <SegmentedControl
            label="Status"
            options={statuses.map((value) => ({ value, label: statusLabels[value] }))}
            value={form.status}
            onValueChange={set('status')}
          />
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-issuer`}>Issuer</Label>
        <Combobox
          id={`${id}-issuer`}
          maxLength={200}
          value={form.issuer}
          onValueChange={set('issuer')}
          options={issuers}
          listLabel="Issuers already used"
        />
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-goal`}>Goal</Label>
          <Input
            id={`${id}-goal`}
            maxLength={200}
            value={form.goalText}
            onChange={(e) => set('goalText')(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-body-sm font-medium">Target score</span>
          <NumberInput
            label="Target score"
            min={0}
            value={form.targetScore}
            onValueChange={set('targetScore')}
          />
        </div>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-scale`}>Grade scale</Label>
          <NativeSelect
            id={`${id}-scale`}
            // Until the list arrives the saved choice stays as it is, so saving cannot change it.
            disabled={scales.length === 0}
            aria-describedby={`${id}-scale-hint`}
            value={form.gradeScale}
            onChange={(e) =>
              setForm((current) => ({ ...current, gradeScale: e.target.value, targetGrade: '' }))
            }
          >
            <option value="none">Not used</option>
            {scales.map((item) => (
              <option key={item.key} value={item.key}>
                {item.label}
              </option>
            ))}
            {scales.length === 0 && form.gradeScale !== 'none' ? (
              <option value={form.gradeScale}>Saved grade scale</option>
            ) : null}
          </NativeSelect>
          <p id={`${id}-scale-hint`} className="text-caption break-keep text-muted-foreground">
            {failed
              ? 'Could not load the grade list, so you cannot choose one now. The value already chosen is saved as it is.'
              : !loaded
                ? 'Loading the grade list.'
                : scales.length === 0
                  ? 'No grade scales are available.'
                  : (scale?.note ??
                    'Choose one if the certification has scores, levels, or steps.')}
          </p>
        </div>
        {scale ? (
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-target-grade`}>Target grade</Label>
            <NativeSelect
              id={`${id}-target-grade`}
              value={form.targetGrade}
              onChange={(e) => set('targetGrade')(e.target.value)}
            >
              <option value="">Not set</option>
              {[...scale.levels].reverse().map((level) => (
                <option key={level.value} value={level.value}>
                  {level.label}
                </option>
              ))}
            </NativeSelect>
          </div>
        ) : null}
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-body-sm font-medium">Target exam date</span>
        <DateField
          label="Target exam date"
          className="sm:max-w-60"
          value={form.targetExamDate}
          min={seoulToday()}
          onValueChange={set('targetExamDate')}
        />
        <div role="group" aria-label="Quick exam dates" className="flex flex-wrap gap-2">
          {[1, 3, 6].map((months) => {
            const day = addMonths(seoulToday(), months);
            return (
              <Button
                key={months}
                type="button"
                size="sm"
                variant={form.targetExamDate === day ? 'default' : 'outline'}
                aria-pressed={form.targetExamDate === day}
                onClick={() => set('targetExamDate')(day)}
              >
                {`In ${months} ${months === 1 ? 'month' : 'months'}`}
              </Button>
            );
          })}
        </div>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <span className="text-body-sm font-medium">Validity</span>
          <SegmentedControl
            label="Validity"
            options={validityKinds.map((value) => ({ value, label: validityLabels[value] }))}
            value={form.validityKind}
            onValueChange={(value) => {
              set('validityKind')(value);
              // The months field comes and goes with this choice, and its message goes with it.
              setProblems((current) => ({ ...current, validityMonths: undefined }));
            }}
          />
        </div>
        {form.validityKind === 'months' ? (
          <div className="flex flex-col gap-2">
            <span className="text-body-sm font-medium">Validity months</span>
            <NumberInput
              label="Validity months"
              min={1}
              value={form.validityMonths}
              onValueChange={(value) => {
                set('validityMonths')(value);
                setProblems((current) => ({ ...current, validityMonths: undefined }));
              }}
              {...invalidProps('validityMonths', problems.validityMonths)}
            />
            <FieldError name="validityMonths">{problems.validityMonths}</FieldError>
          </div>
        ) : null}
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-memo`}>Memo</Label>
        <Textarea
          id={`${id}-memo`}
          rows={4}
          className="min-h-24"
          value={form.memo}
          onChange={(e) => set('memo')(e.target.value)}
        />
      </div>
      <Notice notice={notice.notice} />
      <StickyActionBar label="Save the goal" className="bottom-14 sm:justify-start md:bottom-0">
        <SaveButton pending={pending}>{submitLabel}</SaveButton>
        <Button asChild variant="outline">
          <Link to={cancelTo}>Cancel</Link>
        </Button>
      </StickyActionBar>
      <UnsavedChangesDialog {...leave.dialogProps} />
    </form>
  );
}
