import * as mongoose from 'mongoose';

export const getTestMongoUri = (): string =>
  process.env.MONGO_TEST_URI || process.env.DB_CONNECTION_URI || 'mongodb://127.0.0.1:27017';

// Each Jest worker gets its own database to avoid cross-worker data collisions.
export const getTestDbName = (): string =>
  `orchestration_test_${process.env.JEST_WORKER_ID || '1'}`;

// The mongodb driver loads `os` with a dynamic import(), which Jest's CommonJS runtime
// rejects; the driver then sends no client metadata and the server refuses the handshake.
export const connectTestMongo = async (): Promise<void> => {
  await mongoose.connect(getTestMongoUri(), {
    dbName: getTestDbName(),
    runtimeAdapters: { os: require('os') }
  });
};

export const disconnectTestMongo = async (): Promise<void> => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.dropDatabase();
  }
  await mongoose.disconnect();
};
