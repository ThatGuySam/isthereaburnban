import { API } from "typescript/unstable/async";
import { createVirtualFileSystem } from "typescript/unstable/fs";
import { isArrayLiteralExpression, isIdentifier, isObjectLiteralExpression, isPropertyAssignment,
  isStringLiteral, isVariableStatement, skipOuterExpressions, SyntaxKind, type SourceFile } from "typescript/unstable/ast";

function manualEntry(file: SourceFile, id: string) {
  const entries = file.statements.filter(isVariableStatement)
    .filter((statement) => statement.modifiers?.some(({ kind }) => kind === SyntaxKind.ExportKeyword))
    .flatMap(({ declarationList }) => [...declarationList.declarations])
    .find(({ name }) => isIdentifier(name) && name.text === "SOURCES")?.initializer;
  const array = entries && skipOuterExpressions(entries);
  if (!array || !isArrayLiteralExpression(array)) return false;
  const matches = array.elements.filter(isObjectLiteralExpression).flatMap(({ properties }) => {
    const fields = new Map<string, string | null>();
    for (const property of properties) {
      if (!isPropertyAssignment(property) || (!isIdentifier(property.name) && !isStringLiteral(property.name))) return [];
      const key = property.name.text;
      if (fields.has(key)) return [];
      const value = property.initializer;
      fields.set(key, isStringLiteral(value) ? value.text : value.kind === SyntaxKind.NullKeyword ? null : "");
    }
    return fields.get("id") === id ? [fields] : [];
  });
  return matches.length === 1 && matches[0].get("mode") === "manual" && matches[0].get("cadence") === null &&
    Boolean(matches[0].get("error")?.trim());
}

export async function becameManual(cwd: string, id: string, before: string, after: string) {
  const baseFile = "/registry-diff/base.ts";
  const candidateFile = "/registry-diff/candidate.ts";
  const project = "/registry-diff/tsconfig.json";
  const fs = createVirtualFileSystem({
    [baseFile]: before, [candidateFile]: after,
    [project]: JSON.stringify({ compilerOptions: { noResolve: true, noLib: true, types: [] }, files: [baseFile, candidateFile] }),
  });
  const api = new API({ cwd, fs });
  try {
    const snapshot = await api.updateSnapshot({ openProjects: [project] });
    const program = snapshot.getProject(project)?.program;
    if (!program) throw new Error("Cannot parse the source registry diff");
    const base = await program.getSourceFile(baseFile);
    const candidate = await program.getSourceFile(candidateFile);
    if (!base || !candidate) throw new Error("Cannot read the source registry diff");
    return !manualEntry(base, id) && manualEntry(candidate, id);
  } finally {
    await api.close();
  }
}
