/** The check-in as text for a terminal. */

// Text of agents must not control the terminal.
const clean = (text) => String(text ?? "").replace(/\p{Cc}/gu, (sign) => (sign === "\n" || sign === "\t" ? sign : ""));
const indent = (text) => clean(text).replace(/\n/g, "\n    ");
const dollars = (value) => `$${value.toFixed(2)}`;
const CLI = "node scripts/dev-cli.mjs";

function describe_item(item) {
  const lines = [`- ${clean(item.objective).split("\n")[0]}${item.cost_usd === undefined ? "" : ` (${dollars(item.cost_usd)})`}`];
  const add = (text) => lines.push(`    ${indent(text)}`);
  const { question, delivery } = item;

  if (item.problem) {
    add(item.problem);
    if (delivery?.status === "failed") {
      add(`Then: ${CLI} queue deliver ${item.run_id}`);
    }
  } else if (question?.kind === "human") {
    add(question.text);
    question.options.forEach(({ id, label }) => add(`  ${id}: ${label}`));
    add(`Answer: ${CLI} run questions respond ${question.id} --action answer --answer-text "..."`);
    if (question.options.length > 0) {
      add("Or choose: the same with --option-id <id> instead of --answer-text");
    }
  } else if (question) {
    add(question.text);
    add(`Decide: ${CLI} run approvals decide ${question.id} --decision approve|request_changes|reject --comment "..."`);
  } else {
    add(item.summary);
  }

  if (delivery?.url) {
    add(delivery.url);
  } else if (!item.problem && delivery?.error) {
    add(delivery.error);
  }
  if (item.run_id) {
    add(`Run: ${item.run_id}`);
  }
  return lines.join("\n");
}

export function format_check_in(check_in) {
  const groups = [
    ["NEEDS YOU", check_in.needs_me],
    ["FINISHED", check_in.finished],
    ["FAILED", check_in.failed],
    ["RUNNING", check_in.running],
    ["WAITING", check_in.waiting]
  ];
  const { cost } = check_in;
  const notes = [
    cost.has_estimates && "The cost contains estimates, because Cursor reports none.",
    cost.has_unknown && "Some calls reported no cost."
  ].filter(Boolean);

  return [
    `Since ${new Date(check_in.since).toLocaleString()}`,
    ...groups.filter(([, items]) => items.length > 0).map(([title, items]) => `${title} (${items.length})\n${items.map(describe_item).join("\n")}`),
    [`COST: ${dollars(cost.today_usd)} of ${dollars(cost.daily_limit_usd)} today, ${dollars(cost.period_usd)} in this period`, ...notes].join("\n")
  ].join("\n\n");
}
