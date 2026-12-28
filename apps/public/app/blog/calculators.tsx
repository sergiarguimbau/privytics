'use client';

import { type ReactNode, useState } from 'react';

const MAX_VISITORS = 1_000_000;
const MAX_IN_A_MONTH = 1_000_000_000;
const LEAST_AVERAGE = 0.1;
const DAYS_IN_PERIOD = 30;
const number = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 });

function Field({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label>
      {label}
      <input
        inputMode="decimal"
        min="0"
        onChange={(event) => onChange(event.target.value)}
        step="any"
        type="number"
        value={value}
      />
    </label>
  );
}

function Calculator({
  title,
  fields,
  result,
}: {
  title: string;
  fields: ReactNode;
  result: ReactNode;
}) {
  return (
    <section aria-label={title} className="calculator">
      <p className="calculator-title">{title}</p>
      <div className="calculator-fields">{fields}</div>
      <output>{result}</output>
    </section>
  );
}

/**
 * The lowest and highest count of an ordinary week: fewer than 1 week in 20
 * falls below the first, and at most 1 in 20 goes above the second.
 */
function ordinaryWeek(visitors: number, rate: number): [number, number] {
  let logChance = visitors * Math.log1p(-rate);
  let total = Math.exp(logChance);
  let signups = 0;
  let low = total >= 0.05 ? 0 : -1;
  while (total < 0.95 && signups < visitors) {
    logChance +=
      Math.log((visitors - signups) / (signups + 1)) + Math.log(rate / (1 - rate));
    signups += 1;
    total += Math.exp(logChance);
    if (low < 0 && total >= 0.05) {
      low = signups;
    }
  }
  return [low, signups];
}

function fromAverage(count: number, average: number): string {
  const percent = Math.round(Math.abs(100 * (count / average - 1)));
  return `${percent || 'less than 1'}% ${count < average ? 'below' : 'above'}`;
}

function SignupsCalculator() {
  const [visitors, setVisitors] = useState('250');
  const [rate, setRate] = useState('3');
  const people = Math.round(Number(visitors));
  const share = Number(rate) / 100;
  const valid = people >= 1 && people <= MAX_VISITORS && share > 0 && share < 1;
  const average = people * share;

  let result: ReactNode =
    'Enter between 1 and 1,000,000 visitors and a signup rate above 0% and below 100%.';
  if (valid && average < LEAST_AVERAGE) {
    result = 'That is less than one signup in ten weeks: too few to say anything about a week.';
  } else if (valid) {
    const [low, high] = ordinaryWeek(people, share);
    result = (
      <>
        At least 9 of 10 weeks bring{' '}
        <strong>
          {number.format(low)} to {number.format(high)} signups
        </strong>{' '}
        with nothing changed. That is from {fromAverage(low, average)} to{' '}
        {fromAverage(high, average)} your average of {number.format(average)}.
      </>
    );
  }

  return (
    <Calculator
      fields={
        <>
          <Field label="Visitors a week" onChange={setVisitors} value={visitors} />
          <Field label="Signup rate in %" onChange={setRate} value={rate} />
        </>
      }
      result={result}
      title="Your ordinary week"
    />
  );
}

function VisitorsCalculator() {
  const [daily, setDaily] = useState('100');
  const [monthly, setMonthly] = useState('2000');
  const perDay = Number(daily);
  const people = Number(monthly);
  const shown = DAYS_IN_PERIOD * perDay;

  let result: ReactNode;
  if (!(perDay > 0 && people > 0 && people <= MAX_IN_A_MONTH)) {
    result = 'Enter both numbers, from the same 30 days.';
  } else if (people < perDay) {
    result =
      'The 30-day number cannot be smaller than an average day. Check that both cover the same 30 days.';
  } else if (people > shown) {
    result = `The 30-day number cannot be larger than 30 average days (${number.format(shown)}). Check that both cover the same 30 days.`;
  } else {
    result = (
      <>
        A tool with a daily ID would show about{' '}
        <strong>{number.format(shown)} visitors</strong> for the same 30 days:{' '}
        <strong>{(shown / people).toFixed(2)} times</strong> as many.
      </>
    );
  }

  return (
    <Calculator
      fields={
        <>
          <Field label="Average visitors a day" onChange={setDaily} value={daily} />
          <Field label="Visitors in the 30 days" onChange={setMonthly} value={monthly} />
        </>
      }
      result={result}
      title="Your own factor"
    />
  );
}

const CALCULATORS: Record<string, () => ReactNode> = {
  signups: SignupsCalculator,
  visitors: VisitorsCalculator,
};

/** What a fenced block with the language "calculator" in a post turns into. */
export function BlogCalculator({ name }: { name: string }) {
  const Named = CALCULATORS[name];
  return Named ? <Named /> : null;
}
