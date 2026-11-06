const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { isInputObjectType, getNamedType, parse, validate, assertValidSchema } = require('graphql');
const { loadSchema } = require('../scripts/schema.cjs');

const { schema } = loadSchema();
const temporaryDirectories = [];
function fixture(files) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'scamradar-contract-'));
  temporaryDirectories.push(directory);
  for (const [name, content] of Object.entries(files)) {
    fs.writeFileSync(path.join(directory, name), content);
  }
  return directory;
}
afterAll(() => temporaryDirectories.forEach((directory) => fs.rmSync(directory, { recursive: true })));

test('el esquema compuesto es válido y no tiene suscripciones', () => {
  expect(() => assertValidSchema(schema)).not.toThrow();
  expect(schema.getSubscriptionType()).toBeUndefined();
});

test('la entrada CLI genera el mismo SDL validado sin perder las directivas', () => {
  const output = jest.spyOn(console, 'log').mockImplementation(() => {});
  try {
    jest.isolateModules(() => require('../scripts/build-schema.cjs'));
    const source = fs.readFileSync(path.join(__dirname, '../dist/schema.graphql'), 'utf8');
    expect(source).toBe(loadSchema().source);
    expect(source).toContain('@access(level: ADMIN)');
    expect(output).toHaveBeenCalledWith(expect.stringContaining('Esquema GraphQL validado'));
  } finally {
    output.mockRestore();
  }
});

test('el cargador ignora documentación y rechaza carpetas sin SDL', () => {
  expect(() => loadSchema(fixture({ 'README.md': '# Contrato' }))).toThrow('No se encontraron');
});

test('el cargador rechaza sintaxis incorrecta y esquema semánticamente inválido', () => {
  expect(() => loadSchema(fixture({ 'bad.graphql': 'type Query {' }))).toThrow();
  expect(() => loadSchema(fixture({ 'bad.graphql': 'type Query { value: Unknown }' }))).toThrow();
  expect(() => loadSchema(fixture({ 'bad.graphql': 'type Query { value(arg: Query): String }' })))
    .toThrow();
});

test('la composición es determinista por nombre y solo carga SDL', () => {
  const result = loadSchema(fixture({
    'b.graphql': 'extend type Query { second: String }',
    'a.graphql': 'type Query { first: String }',
    'README.md': 'Contenido ajeno al SDL',
  }));
  expect(result.source.indexOf('first')).toBeLessThan(result.source.indexOf('second'));
  expect(result.source).not.toContain('Contenido');
});

test('toda operación declara política y solo el acceso es público', () => {
  const authorization = fs.readFileSync(path.join(__dirname, '../docs/authorization.md'), 'utf8');
  const integration = fs.readFileSync(path.join(__dirname, '../docs/integration.md'), 'utf8');
  for (const root of [schema.getQueryType(), schema.getMutationType()]) {
    for (const field of Object.values(root.getFields())) {
      const policies = field.astNode.directives.filter((item) => item.name.value === 'access');
      expect(policies).toHaveLength(1);
      const level = policies[0].arguments.find((argument) => argument.name.value === 'level').value.value;
      const expected = ['register', 'login'].includes(field.name) ? 'PUBLIC'
        : ['pendingReports', 'reviewReport'].includes(field.name) ? 'ADMIN' : 'AUTHENTICATED';
      expect(level).toBe(expected);
      expect(authorization).toContain('`' + field.name + '`');
      expect(integration).toContain('`' + field.name + '`');
    }
  }
});

test('ninguna entrada admite identidad, rol, estado o puntuación controlados por cliente', () => {
  const forbidden = /^(userId|ownerId|subjectId|accountId|authorId|role|identity|context|score|status)$/i;
  for (const type of Object.values(schema.getTypeMap()).filter(isInputObjectType)) {
    for (const name of Object.keys(type.getFields())) expect(name).not.toMatch(forbidden);
  }
  for (const root of [schema.getQueryType(), schema.getMutationType()]) {
    for (const field of Object.values(root.getFields())) {
      for (const argument of field.args) expect(argument.name).not.toMatch(forbidden);
    }
  }
  expect(schema.getType('RegisterInput').getFields().role).toBeUndefined();
});

test('la consulta de antecedentes no expone denunciante ni texto privado', () => {
  expect(Object.keys(schema.getType('DomainReport').getFields()).sort()).toEqual(
    ['id', 'domain', 'status', 'createdAt', 'reviewedAt'].sort(),
  );
  const field = schema.getQueryType().getFields().domainReports;
  expect(getNamedType(field.type).name).toBe('DomainReportConnection');
});

test.each([
  'query { cases(userId: "ajeno") { nodes { id } } }',
  'mutation { register(input: {email:"x", password:"x", role:ADMIN}) { accessToken } }',
  'mutation { createCase(input: {offerText:"x", declaredSeller:"x", ownerId:"ajeno"}) { id } }',
  'query { domainReports(domain:"example.test") { nodes { description } } }',
  'mutation { reviewReport(input: {reportId:"r", decision:PENDING, reason:"x", expectedVersion:1}) { id } }',
])('rechaza una operación fuera del contrato: %s', (source) => {
  expect(validate(schema, parse(source)).length).toBeGreaterThan(0);
});
