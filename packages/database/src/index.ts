/**
 * @caelens/database — the single place the CAELENS schema and its generated
 * client are published from. Applications import Prisma types and the client
 * helpers here rather than reaching into the generated directory.
 */
export * from './generated/prisma/client';
export * from './generated/prisma/enums';
export * from './generated/prisma/models';
export { createPrismaAdapter, createPrismaClient, type PrismaClientOptions } from './client';
