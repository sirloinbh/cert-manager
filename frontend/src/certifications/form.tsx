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
import { Button } from '../components/ui/button';
import { Combobox } from '../components/ui/combobox';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { NativeSelect } from '../components/ui/native-select';
import { Notice } from '../components/ui/notice';
import { Spinner } from '../components/ui/spinner';
import { Textarea } from '../components/ui/textarea';
import { useNotice } from '../lib/use-notice';
import { queryKeys } from '../query-keys';
import { useData } from '../use-data';
import { useGradeScales } from '../use-grade-scales';
import { FormState, toInput } from './form-data';
import { loadList } from './shared-data';

export function FormFields({
  initial,
  submitLabel,
  cancelTo,
  onSubmit,
}: {
  initial: FormState;
  submitLabel: string;
  cancelTo: string;
  onSubmit: (input: CertificationInput) => Promise<unknown>;
}) {
  const [form, setForm] = useState(initial);
  const [pending, setPending] = useState(false);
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
    setPending(true);
    notice.clear();
    onSubmit(toInput(form)).catch((error: unknown) => {
      notice.error(error, 'Could not save');
      setPending(false);
    });
  };

  return (
    <form
      onSubmit={submit}
      className="flex max-w-2xl flex-col gap-5"
      aria-busy={pending || undefined}
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-name`}>Certification name</Label>
        <Input
          id={`${id}-name`}
          required
          maxLength={200}
          value={form.name}
          onChange={(e) => set('name')(e.target.value)}
        />
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-category`}>Category</Label>
          <NativeSelect
            id={`${id}-category`}
            value={form.category}
            onChange={(e) => set('category')(e.target.value as FormState['category'])}
          >
            {categories.map((value) => (
              <option key={value} value={value}>
                {categoryLabels[value]}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-status`}>Status</Label>
          <NativeSelect
            id={`${id}-status`}
            value={form.status}
            onChange={(e) => set('status')(e.target.value as FormState['status'])}
          >
            {statuses.map((value) => (
              <option key={value} value={value}>
                {statusLabels[value]}
              </option>
            ))}
          </NativeSelect>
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
          <Label htmlFor={`${id}-score`}>Target score</Label>
          <Input
            id={`${id}-score`}
            type="number"
            inputMode="numeric"
            min={0}
            value={form.targetScore}
            onChange={(e) => set('targetScore')(e.target.value)}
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
        <Label htmlFor={`${id}-date`}>Target exam date</Label>
        <Input
          id={`${id}-date`}
          type="date"
          className="sm:max-w-60"
          value={form.targetExamDate}
          onChange={(e) => set('targetExamDate')(e.target.value)}
        />
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-validity`}>Validity</Label>
          <NativeSelect
            id={`${id}-validity`}
            value={form.validityKind}
            onChange={(e) => set('validityKind')(e.target.value as FormState['validityKind'])}
          >
            {validityKinds.map((value) => (
              <option key={value} value={value}>
                {validityLabels[value]}
              </option>
            ))}
          </NativeSelect>
        </div>
        {form.validityKind === 'months' ? (
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-months`}>Validity months</Label>
            <Input
              id={`${id}-months`}
              type="number"
              inputMode="numeric"
              min={1}
              required
              value={form.validityMonths}
              onChange={(e) => set('validityMonths')(e.target.value)}
            />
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
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending} aria-busy={pending || undefined}>
          {pending ? <Spinner size="sm" label="Saving" /> : null}
          {submitLabel}
        </Button>
        <Button asChild variant="outline">
          <Link to={cancelTo}>Cancel</Link>
        </Button>
      </div>
    </form>
  );
}
