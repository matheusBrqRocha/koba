const freezeDiagnostics = (diagnostics) =>
  Object.freeze(diagnostics.map((diagnostic) => Object.freeze({ ...diagnostic })));

export const dsSourceFailure = (code, message, diagnostics = [], metadata = {}) => ({
  ok: false,
  error: Object.freeze({
    code,
    message,
    diagnostics: freezeDiagnostics(diagnostics),
    ...metadata
  })
});

export const dsSourceSuccess = (value) => ({
  ok: true,
  value
});
