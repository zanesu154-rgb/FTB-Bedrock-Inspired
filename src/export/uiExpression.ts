// Bedrock associates subtraction to the right. Operands are JSON UI expressions,
// including the quotes around string literals.
export function subtractAll(base: string, ...literals: string[]): string {
  return literals.reduce((left, right) => `(${left} - ${right})`, base);
}

export function hasChainedSubtraction(expression: string): boolean {
  const counts = [0];
  let operand = false;
  // Tokenize quoted text as one operand, including any hyphens and parentheses.
  for (const [token] of expression.matchAll(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|[#\w$]+|\S/g)) {
    if (token === "(") counts.push(0);
    if (token === ")" && counts.length > 1) counts.pop();
    if (token === "-" && operand && ++counts[counts.length - 1] > 1) return true;
    operand = token === ")" || (/^['"#\w$]/.test(token) && !["not", "and", "or"].includes(token));
  }
  return false;
}
