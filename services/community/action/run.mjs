import { review } from "./review.mjs";
try {
  await review(Number(process.env.ISSUE_NUMBER), process.env);
} catch {
  // Do not print temporary URLs or private response bodies to Actions logs.
  console.error("Community review failed for issue", process.env.ISSUE_NUMBER);
  process.exitCode = 1;
}
