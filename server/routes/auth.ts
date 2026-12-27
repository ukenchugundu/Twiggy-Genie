import { Router } from 'express';
import { z } from 'zod';
import {
  type AuthenticatedRequest,
  AuthService,
  createAuthMiddleware,
  toPublicUser,
} from '../services/auth.js';

const SignupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(4),
  name: z.string().optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  lat: z.number().optional(),
  lng: z.number().optional(),
  diet: z.string().optional(),
  allergens: z.array(z.string()).optional(),
  budget: z.number().positive().optional(),
});

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const EvalTokenSchema = z.object({
  diet: z.string().optional(),
  allergens: z.array(z.string()).optional(),
  city: z.string().optional(),
  budget: z.number().positive().optional(),
  address: z.string().optional(),
  lat: z.number().optional(),
  lng: z.number().optional(),
  name: z.string().optional(),
});

const UpdateProfileSchema = z.object({
  name: z.string().optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  lat: z.number().optional(),
  lng: z.number().optional(),
  diet: z.string().optional(),
  allergens: z.array(z.string()).optional(),
  budget: z.number().positive().optional(),
});

export function createAuthRoutes(authService: AuthService): {
  authRouter: Router;
  evalRouter: Router;
  profileRouter: Router;
} {
  const authRouter = Router();
  const evalRouter = Router();
  const profileRouter = Router();
  const requireAuth = createAuthMiddleware(authService);

  authRouter.post('/signup', async (req, res) => {
    const parsed = SignupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid signup payload', details: parsed.error.flatten() });
      return;
    }
    try {
      const result = await authService.signup(parsed.data);
      res.status(201).json(result);
    } catch (err) {
      if (err instanceof Error && err.message === 'EMAIL_EXISTS') {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }
      res.status(500).json({ error: 'Signup failed' });
    }
  });

  authRouter.post('/login', async (req, res) => {
    const parsed = LoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid login payload' });
      return;
    }
    try {
      const result = await authService.login(parsed.data.email, parsed.data.password);
      res.json(result);
    } catch (err) {
      if (err instanceof Error && err.message === 'INVALID_CREDENTIALS') {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }
      res.status(500).json({ error: 'Login failed' });
    }
  });

  evalRouter.post('/token', async (req, res) => {
    const parsed = EvalTokenSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid eval profile', details: parsed.error.flatten() });
      return;
    }
    const result = await authService.createEvalUserAndToken(parsed.data);
    res.status(201).json(result);
  });

  profileRouter.get('/', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: toPublicUser(req.user!) });
  });

  profileRouter.put('/', requireAuth, async (req: AuthenticatedRequest, res) => {
    const parsed = UpdateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid profile update', details: parsed.error.flatten() });
      return;
    }
    const updated = await authService.updateProfile(req.user!.id, parsed.data);
    if (!updated) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    res.json({ user: updated });
  });

  return { authRouter, evalRouter, profileRouter };
}
