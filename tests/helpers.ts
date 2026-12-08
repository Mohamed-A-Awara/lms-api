import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { MongoMemoryServer } from 'mongodb-memory-server';
import type { Express } from 'express';
import { UserModel, type Role } from '../src/models/User';

let mongo: MongoMemoryServer | null = null;

export async function startTestApp(): Promise<Express> {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  const { createApp } = await import('../src/app');
  return createApp();
}

export async function stopTestApp(): Promise<void> {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  if (mongo) {
    await mongo.stop();
    mongo = null;
  }
}

export async function createUser(
  email: string,
  role: Role,
  password = 'password123',
): Promise<void> {
  const passwordHash = await bcrypt.hash(password, 4);
  await UserModel.create({
    name: `Test ${role}`,
    email,
    passwordHash,
    role,
  });
}
