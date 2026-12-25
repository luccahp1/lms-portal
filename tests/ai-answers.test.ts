import { describe, expect, it } from "vitest";
import { latestAnswers } from "@/lib/ai-answers";

const asked = [
  {
    question: "best plumber",
    answers: [
      { month: "2026-10", engine: "ChatGPT", result: "no" },
      { month: "2026-11", engine: "ChatGPT", result: "yes" },
      { month: "2026-11", engine: "Gemini", result: "cited" },
    ],
  },
  { question: "emergency plumber", answers: [{ month: "2026-11", engine: "ChatGPT", result: "no" }] },
  { question: "never asked", answers: [] },
];

describe("latestAnswers", () => {
  it("shows the newest check, and counts a link to the site as named", () => {
    const { month, rows, engines } = latestAnswers(asked);
    expect(month).toBe("2026-11");
    expect(rows.map((r) => r.question)).toEqual(["best plumber", "emergency plumber"]);
    expect(engines).toEqual([
      { engine: "ChatGPT", asked: 2, named: 1 },
      { engine: "Gemini", asked: 1, named: 1 },
    ]);
  });

  it("goes back to an earlier month for an older report", () => {
    expect(latestAnswers(asked, "2026-10").engines).toEqual([{ engine: "ChatGPT", asked: 1, named: 0 }]);
  });

  it("copes with nothing checked yet", () => {
    expect(latestAnswers([])).toEqual({ month: null, rows: [], engines: [] });
  });
});
