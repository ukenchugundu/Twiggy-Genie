import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { NextFunction, Request, Response } from 'express';
import type { PublicUser, User } from '../../shared/types.js';
import type { Store } from '../db/store.js';
import { config } from '../config.js';
import { resolveCityInfo } from '../utils/geo.js';
import { normalizeAllergens, normalizeDiet } from './guardrails.js';

export interface AuthTokenPayload {
  sub: string;
  email: string;
  is_eval: boolean;
}

export interface AuthenticatedRequest extends Request {
  user?: User;
  authToken?: string;
}

export function toPublicUser(user: User): PublicUser {
  const { password_hash, ...rest } = user;
  void password_hash;
  return rest;
}

export function signUserToken(user: User): string {
  const payload: AuthTokenPayload = {
    sub: user.id,
    email: user.email,
    is_eval: user.is_eval,
  };
  return jwt.sign(payload, config.jwtSecret, { expiresIn: '30d' });
}

export function verifyJwtToken(token: string): AuthTokenPayload | null {
  try {
    const decoded = jwt.verify(token, config.jwtSecret) as AuthTokenPayload;
    if (!decoded || typeof decoded.sub !== 'string') return null;
    return decoded;
  } catch {
    return null;
  }
}

export class AuthService {
  constructor(private readonly store: Store) {}

  async signup(input: {
    email: string;
    password: string;
    name?: string;
    address?: string;
    city?: string;
    lat?: number;
    lng?: number;
    diet?: string;
    allergens?: unknown;
    budget?: number;
  }): Promise<{ token: string; user: PublicUser }> {
    const email = input.email.trim().toLowerCase();
    const existing = await this.store.getUserByEmail(email);
    if (existing) {
      throw new Error('EMAIL_EXISTS');
    }

    const cityInfo = resolveCityInfo(input.city);
    const password_hash = await bcrypt.hash(input.password, 10);
    const user: User = {
      id: `usr_${randomUUID()}`,
      email,
      password_hash,
      name: input.name?.trim() || email.split('@')[0],
      address: input.address?.trim() || cityInfo.defaultAddress,
      city: cityInfo.city,
      lat: typeof input.lat === 'number' ? input.lat : cityInfo.lat,
      lng: typeof input.lng === 'number' ? input.lng : cityInfo.lng,
      diet: normalizeDiet(input.diet),
      allergens: normalizeAllergens(input.allergens),
      budget: typeof input.budget === 'number' && input.budget > 0 ? input.budget : 500,
      is_eval: false,
      created_at: new Date().toISOString(),
    };

    await this.store.createUser(user);
    return { token: signUserToken(user), user: toPublicUser(user) };
  }

  async login(emailInput: string, password: string): Promise<{ token: string; user: PublicUser }> {
    const user = await this.store.getUserByEmail(emailInput.trim().toLowerCase());
    if (!user) {
      throw new Error('INVALID_CREDENTIALS');
    }
    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) {
      throw new Error('INVALID_CREDENTIALS');
    }
    return { token: signUserToken(user), user: toPublicUser(user) };
  }

  async createEvalUserAndToken(profile: {
    diet?: string;
    allergens?: unknown;
    city?: string;
    budget?: number;
    address?: string;
    lat?: number;
    lng?: number;
    name?: string;
  }): Promise<{ token: string; user: PublicUser }> {
    const cityInfo = resolveCityInfo(profile.city);
    const id = `eval_${randomUUID()}`;
    const user: User = {
      id,
      email: `${id}@eval.twiggy.local`,
      password_hash: 'eval-no-password-login',
      name: profile.name?.trim() || 'Eval User',
      address: profile.address?.trim() || cityInfo.defaultAddress,
      city: cityInfo.city,
      lat: typeof profile.lat === 'number' ? profile.lat : cityInfo.lat,
      lng: typeof profile.lng === 'number' ? profile.lng : cityInfo.lng,
      diet: normalizeDiet(profile.diet),
      allergens: normalizeAllergens(profile.allergens),
      budget: typeof profile.budget === 'number' && profile.budget > 0 ? profile.budget : 500,
      is_eval: true,
      created_at: new Date().toISOString(),
    };

    await this.store.createUser(user);
    return { token: signUserToken(user), user: toPublicUser(user) };
  }

  async authenticateBearer(headerOrToken?: string): Promise<User | null> {
    if (!headerOrToken) return null;
    const token = headerOrToken.startsWith('Bearer ')
      ? headerOrToken.slice(7).trim()
      : headerOrToken.trim();
    if (!token) return null;
    const decoded = verifyJwtToken(token);
    if (!decoded) return null;
    return this.store.getUserById(decoded.sub);
  }

  async updateProfile(
    userId: string,
    patch: {
      name?: string;
      address?: string;
      city?: string;
      lat?: number;
      lng?: number;
      diet?: string;
      allergens?: unknown;
      budget?: number;
    },
  ): Promise<PublicUser | null> {
    const existing = await this.store.getUserById(userId);
    if (!existing) return null;

    const updates: Partial<Omit<User, 'id' | 'created_at'>> = {};
    if (typeof patch.name === 'string' && patch.name.trim()) updates.name = patch.name.trim();
    if (typeof patch.address === 'string' && patch.address.trim()) {
      updates.address = patch.address.trim();
    }
    if (typeof patch.city === 'string' && patch.city.trim()) {
      const cityInfo = resolveCityInfo(patch.city);
      updates.city = cityInfo.city;
      if (typeof patch.lat !== 'number') updates.lat = cityInfo.lat;
      if (typeof patch.lng !== 'number') updates.lng = cityInfo.lng;
      if (!patch.address) updates.address = cityInfo.defaultAddress;
    }
    if (typeof patch.lat === 'number') updates.lat = patch.lat;
    if (typeof patch.lng === 'number') updates.lng = patch.lng;
    if (typeof patch.diet === 'string') updates.diet = normalizeDiet(patch.diet);
    if (patch.allergens !== undefined) updates.allergens = normalizeAllergens(patch.allergens);
    if (typeof patch.budget === 'number' && patch.budget > 0) updates.budget = patch.budget;

    const updated = await this.store.updateUser(userId, updates);
    return updated ? toPublicUser(updated) : null;
  }
}

export function createAuthMiddleware(authService: AuthService) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    const header = req.headers.authorization;
    const queryToken = typeof req.query.token === 'string' ? req.query.token : undefined;
    const raw = header || (queryToken ? `Bearer ${queryToken}` : undefined);
    const user = await authService.authenticateBearer(raw);
    if (!user) {
      res.status(401).json({ error: 'Unauthorized: valid Bearer token required' });
      return;
    }
    req.user = user;
    req.authToken = raw?.startsWith('Bearer ') ? raw.slice(7).trim() : raw;
    next();
  };
}
