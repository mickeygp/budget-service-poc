/** @type {import('next').NextConfig} */
export default {
  // Local development database only; it loads its own WebAssembly files.
  serverExternalPackages: ['@electric-sql/pglite'],
};
