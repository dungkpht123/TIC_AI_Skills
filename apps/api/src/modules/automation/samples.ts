// The fixed case of every test run: it is 15/06/2026, and the report is about 14/06. The expected values are worked out here, apart from n8n.
import { defaultOrders, type OrdersConfig } from './connections.ts';
import { type CodePlan, isCode, momentOf, type Plan } from './plan.ts';

export interface Scenario { key: string; label: string; body: Record<string, unknown> & { now?: string }; expected: { skipped: boolean; steps: Record<string, unknown> } | null }

const DATE = '2026-06-14';

export function scenariosFor(plan: Plan, fields: OrdersConfig = defaultOrders): Scenario[] {
  if (isCode(plan)) return codeScenarios(plan);
  const at = (day: number, hour = 0, minute = 0) => momentOf(plan.timezone, Date.UTC(2026, 5, day, hour, minute)).toISOString();
  const [hour, minute] = plan.trigger.kind === 'daily' ? plan.trigger.time.split(':').map(Number) : [8, 0];
  const { statusField, amountField, paidAtField, paidValue } = fields;
  const order = (id: number, status: string, amount: unknown, paidAt: string | null) => ({ id, [statusField]: status, [amountField]: amount, [paidAtField]: paidAt });
  const cancelled = paidValue === 'cancelled' ? 'void' : 'cancelled';
  const standard = [order(1, paidValue, 120_000, at(14, 9)), order(2, paidValue, 230_000, at(14, 18, 30)), order(3, cancelled, 500_000, null), order(4, paidValue, 99_000, at(15))];
  const body = (orders: unknown) => ({ now: at(15, hour, minute), reportDate: DATE, orders });

  const expected = (orders: Record<string, unknown>[], paid: Record<string, unknown>[]) => {
    const steps: Record<string, unknown> = {};
    const summary = { date: DATE, count: paid.length, totalVnd: paid.reduce((sum, item) => sum + (item[amountField] as number), 0) };
    let text = '';
    for (const step of plan.steps) {
      if (step.kind === 'readOrders' || step.kind === 'requestOrders') steps[step.id] = { date: DATE, from: at(14), to: at(15), orders };
      else if (step.kind === 'filterPaid') steps[step.id] = { date: DATE, orders: paid.map((item) => ({ amountVnd: item[amountField], paidAt: item[paidAtField] })) };
      else if (step.kind === 'countAndSumVnd') steps[step.id] = summary;
      else if (step.kind === 'onlyIf') {
        steps[step.id] = summary;
        if (step.operator === 'atLeast' ? summary[step.field] < step.value : summary[step.field] > step.value) return { skipped: true, steps };
      } else if (step.kind === 'formatSalesReport') {
        text = `${step.title} ngày 14/06/2026\nSố đơn đã thanh toán: ${summary.count}\nTổng doanh thu: ${summary.totalVnd.toLocaleString('de-DE')} VND`;
        steps[step.id] = { date: DATE, text };
      } else if (step.kind === 'telegramSend') steps[step.id] = { action: 'telegramSend', sent: false, text };
      else steps[step.id] = { ...summary, currency: 'VND' };
    }
    return { skipped: false, steps };
  };
  return [
    { key: 'standard', label: 'Ngày có đơn', body: body(standard), expected: expected(standard, standard.slice(0, 2)) },
    { key: 'empty', label: 'Ngày không có đơn', body: body([]), expected: expected([], []) },
    { key: 'broken', label: 'Nguồn trả dữ liệu hỏng', body: body([order(1, paidValue, 'không phải số', at(14, 9))]), expected: null },
  ];
}

/** `outcomes` is what the test command says each time. No model is asked and no command runs. */
function codeScenarios({ steps: [task, check, review] }: CodePlan): Scenario[] {
  const { maxFixes } = check;
  const play = (startWith: 'agent' | 'checks', outcomes: boolean[]) => {
    const asked: object[] = startWith === 'agent' ? [{ step: task.id, fixes: 0 }] : [];
    const tried: object[] = [];
    let fixes = 0;
    for (const ok of outcomes) {
      tried.push({ step: check.id, ok });
      if (ok || fixes === maxFixes) return { skipped: false, steps: { [task.id]: asked, [check.id]: tried, [review.id]: [{ step: review.id, ok, fixes }] } };
      asked.push({ step: task.id, fixes: ++fixes });
    }
    throw new Error('A scenario ends too early');
  };
  const scenario = (key: string, label: string, startWith: 'agent' | 'checks', outcomes: boolean[]): Scenario => ({ key, label, body: { startWith, outcomes }, expected: play(startWith, outcomes) });
  return [
    scenario('standard', 'Test đạt ngay', 'agent', [true]),
    ...(maxFixes ? [scenario('mended', 'Test hỏng, AI sửa lại', 'agent', [false, true])] : []),
    scenario('hopeless', maxFixes ? `Vẫn hỏng sau ${maxFixes} lần sửa` : 'Test hỏng', 'agent', Array<boolean>(maxFixes + 1).fill(false)),
    scenario('commit', 'Commit đã đạt test', 'checks', [true]),
    { key: 'broken', label: 'Không chạy được test', body: { startWith: 'agent', outcomes: ['error'] }, expected: null },
  ];
}
