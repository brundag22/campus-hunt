import fs from 'fs';
import path from 'path';

export const schemaSql = fs.readFileSync(
  path.resolve('E:\\campus-hunt\\server\\schema.sql'),
  'utf8'
);
