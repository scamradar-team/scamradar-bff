const fs = require('node:fs');
const path = require('node:path');
const { parse, validate, getVariableValues, executeSync } = require('graphql');
const { loadSchema } = require('../scripts/schema.cjs');

const directory = path.join(__dirname, '../contracts/examples');
const { schema } = loadSchema();
const document = parse(fs.readFileSync(path.join(directory, 'operations.graphql'), 'utf8'));
const samples = ['access', 'cases', 'reports', 'tracking', 'investigations']
  .flatMap((name) => JSON.parse(fs.readFileSync(path.join(directory, `${name}.json`), 'utf8')));

test('todos los documentos de ejemplo son válidos', () => {
  expect(validate(schema, document)).toEqual([]);
});

test('cada operación tiene un ejemplo único y todos los campos raíz están cubiertos', () => {
  const names = samples.map((sample) => sample.operationName);
  expect(new Set(names).size).toBe(names.length);
  expect(names.sort()).toEqual(document.definitions.map((node) => node.name.value).sort());
  const fields = samples.flatMap((sample) => Object.keys(sample.response.data));
  const expected = [schema.getQueryType(), schema.getMutationType()]
    .flatMap((root) => Object.keys(root.getFields()));
  expect(fields.sort()).toEqual(expected.sort());
});

test.each(samples)('$operationName: variables y respuesta respetan el esquema', (sample) => {
  const definition = document.definitions.find((node) => node.name.value === sample.operationName);
  expect(getVariableValues(schema, definition.variableDefinitions, sample.variables).errors)
    .toBeUndefined();
  const result = executeSync({
    schema, document, operationName: sample.operationName,
    variableValues: sample.variables, rootValue: sample.response.data,
  });
  expect(result.errors).toBeUndefined();
  expect(JSON.parse(JSON.stringify(result))).toEqual(sample.response);
});

test.each([
  ['CreateCase', { input: { offerText: 'Oferta', declaredSeller: 'Ejemplo', ownerId: 'ajeno' } }],
  ['Register', { input: { email: 'usuario@example.test', password: 'Ejemplo123456', role: 'ADMIN' } }],
  ['ReviewReport', { input: { reportId: 'r', decision: 'PENDING', reason: 'Revisión', expectedVersion: 1 } }],
  ['StartInvestigation', { input: { caseId: 'c' } }],
  ['Cases', { page: { first: 'veinte' } }],
])('%s: rechaza variables inválidas', (name, variables) => {
  const definition = document.definitions.find((node) => node.name.value === name);
  expect(getVariableValues(schema, definition.variableDefinitions, variables).errors.length)
    .toBeGreaterThan(0);
});

test('detecta respuestas que incumplen campos obligatorios y enums', () => {
  for (const account of [{ id: 'a', email: 'usuario@example.test' },
    { id: 'a', email: 'usuario@example.test', role: 'SUPERADMIN' }]) {
    const result = executeSync({ schema, document, operationName: 'Me', rootValue: { me: account } });
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.data).toBeNull();
  }
});

test('los ejemplos de errores son públicos, tipados y documentados', () => {
  const errors = JSON.parse(fs.readFileSync(path.join(directory, 'errors.json'), 'utf8'));
  const policy = fs.readFileSync(path.join(__dirname, '../docs/authorization.md'), 'utf8');
  for (const response of errors) {
    expect(response.data).toBeNull();
    for (const error of response.errors) {
      expect(typeof error.message).toBe('string');
      expect(error.path).toHaveLength(1);
      expect(Object.keys(error.extensions).sort()).toEqual(['code', 'correlationId', 'retryable']);
      expect(typeof error.extensions.retryable).toBe('boolean');
      expect(policy).toContain('`' + error.extensions.code + '`');
      expect(error.extensions.correlationId).toBeTruthy();
    }
  }
});
