const fs = require('node:fs');
const path = require('node:path');
const { loadSchema } = require('./schema.cjs');

const { source } = loadSchema();
const directory = path.join(__dirname, '../dist');
fs.mkdirSync(directory, { recursive: true });
fs.writeFileSync(path.join(directory, 'schema.graphql'), source);
console.log('Esquema GraphQL validado y generado en dist/schema.graphql.');
