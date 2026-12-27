// Both searches treat punctuation literally and use the same Unicode-aware lowercase function.
export const partMatch = `instr(lowercase(part_number), lowercase(@term)) > 0
  OR instr(lowercase(description), lowercase(@term)) > 0`;
