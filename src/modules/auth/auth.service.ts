import bcrypt from 'bcryptjs';
import { UserModel, type Role, type UserDocument } from '../../models/User';
import { ApiError } from '../../middleware/error';
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../../utils/jwt';

const SALT_ROUNDS = 10;

export interface RegisterInput {
  name: string;
  email: string;
  password: string;
  role?: Role;
}

export interface AuthResult {
  user: { id: string; name: string; email: string; role: Role };
  accessToken: string;
  refreshToken: string;
}

function toPublicUser(user: UserDocument) {
  return {
    id: user.id as string,
    name: user.name,
    email: user.email,
    role: user.role,
  };
}

async function issueTokens(user: UserDocument): Promise<AuthResult> {
  const payload = { sub: user.id as string, role: user.role };
  const accessToken = signAccessToken(payload);
  const refreshToken = signRefreshToken(payload);
  user.refreshTokenHash = await bcrypt.hash(refreshToken, SALT_ROUNDS);
  await user.save();
  return { user: toPublicUser(user), accessToken, refreshToken };
}

export async function register(input: RegisterInput): Promise<AuthResult> {
  const existing = await UserModel.findOne({ email: input.email.toLowerCase() });
  if (existing) {
    throw new ApiError(409, 'An account with that email already exists');
  }

  const passwordHash = await bcrypt.hash(input.password, SALT_ROUNDS);
  const user = await UserModel.create({
    name: input.name,
    email: input.email.toLowerCase(),
    passwordHash,
    role: input.role ?? 'student',
  });

  return issueTokens(user);
}

/**
 * Creates the very first admin. A fresh database has no admin and the public
 * register route only accepts student and instructor, so without this there is
 * no way in. It is inert once an admin exists: the check below refuses.
 */
export async function bootstrapAdmin(email: string): Promise<{ id: string; name: string; email: string; role: Role }> {
  const admins = await UserModel.countDocuments({ role: 'admin' });
  if (admins > 0) {
    throw new ApiError(409, 'An admin already exists');
  }

  const user = await UserModel.findOne({ email: email.toLowerCase() });
  if (!user) {
    throw new ApiError(404, 'No account with that email. Register it first.');
  }

  user.role = 'admin';
  await user.save();
  return toPublicUser(user);
}

export async function login(email: string, password: string): Promise<AuthResult> {
  const user = await UserModel.findOne({ email: email.toLowerCase() }).select(
    '+passwordHash +refreshTokenHash',
  );
  if (!user) {
    throw new ApiError(401, 'Invalid email or password');
  }

  const valid = await user.comparePassword(password);
  if (!valid) {
    throw new ApiError(401, 'Invalid email or password');
  }

  return issueTokens(user);
}

export async function refresh(token: string): Promise<AuthResult> {
  let payload;
  try {
    payload = verifyRefreshToken(token);
  } catch {
    throw new ApiError(401, 'Invalid or expired refresh token');
  }

  const user = await UserModel.findById(payload.sub).select('+refreshTokenHash');
  if (!user || !user.refreshTokenHash) {
    throw new ApiError(401, 'Session is no longer valid');
  }

  const matches = await bcrypt.compare(token, user.refreshTokenHash);
  if (!matches) {
    throw new ApiError(401, 'Session is no longer valid');
  }

  return issueTokens(user);
}

export async function logout(userId: string): Promise<void> {
  await UserModel.findByIdAndUpdate(userId, { refreshTokenHash: null });
}

export async function getProfile(userId: string) {
  const user = await UserModel.findById(userId);
  if (!user) {
    throw new ApiError(404, 'User not found');
  }
  return toPublicUser(user);
}
