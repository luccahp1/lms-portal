// What each AI assistant answered when asked a client's questions, as listAiAnswers returns it.

type Asked = { question: string; answers: { month: string; engine: string; result: string }[] };

/** "yes" names the business, "cited" links to its site: either way the assistant points people to them. */
export const isNamed = (result: string) => result !== "no";

/** The latest check, up to and including `until`: every question with each assistant's answer, and the totals. */
export function latestAnswers(asked: Asked[], until = "9999-12") {
  const all = asked.flatMap((q) => q.answers).filter((a) => a.month <= until);
  const month = all.map((a) => a.month).sort().at(-1) ?? null;
  const names = [...new Set(all.filter((a) => a.month === month).map((a) => a.engine))].sort();
  const rows = asked
    .map((q) => ({
      question: q.question,
      answers: names.flatMap((engine) => {
        const a = q.answers.find((x) => x.month === month && x.engine === engine);
        return a ? [{ engine, named: isNamed(a.result) }] : [];
      }),
    }))
    .filter((r) => r.answers.length > 0);
  const engines = names.map((engine) => {
    const got = rows.flatMap((r) => r.answers.filter((a) => a.engine === engine));
    return { engine, asked: got.length, named: got.filter((a) => a.named).length };
  });
  return { month, rows, engines };
}
