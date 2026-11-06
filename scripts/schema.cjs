const fs = require('node:fs');
const path = require('node:path');
const { buildSchema, assertValidSchema } = require('graphql');

function loadSchema(directory = path.join(__dirname, '../contracts/schema')) {
  const files = fs.readdirSync(directory)
    .filter((file) => file.endsWith('.graphql')).sort();
  if (!files.length) throw new Error('No se encontraron fragmentos GraphQL.');
  const source = files.map((file) => fs.readFileSync(path.join(directory, file), 'utf8'))
    .join('\n');
  const schema = buildSchema(source);
  assertValidSchema(schema);
  return { source, schema };
}

module.exports = { loadSchema };
