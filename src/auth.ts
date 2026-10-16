import { Router, type RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { randomUUID, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { rateLimit } from 'express-rate-limit';
import { emailAuth, emailEnabled, sendAccountEmail } from './email-auth.js';
import { firebaseSelected, firebaseSignIn, syncFirebaseSession } from './firebase-auth.js';
import { beginFirebaseRegistration, completeFirebaseRegistration, registrationTicket, resendSignupVerification, sendSignupVerification } from './registration.js';
import { firebaseAdmin } from './firebase-auth.js';
import { db } from './db.js';
import { HttpError } from './domain.js';
import {checkEmployee} from './upgrades-permissions.js';
declare global { namespace Express { interface Request { user?: { id: string; role: string } } } }
function secret() { const value = process.env.JWT_SECRET; if (!value || value.length < 32 || value.startsWith('replace-')) throw new Error('Set a random JWT_SECRET of at least 32 characters'); return value; }
export const authenticate: RequestHandler = async (req, _res, next) => {
  let payload;
  try { payload = jwt.verify(req.headers.authorization?.replace(/^Bearer /, '') ?? '', secret(), { algorithms: ['HS256'], issuer: 'boutique-api', audience: 'boutique-store' }); } catch { throw new HttpError(401, 'Authentication required'); }
  if (typeof payload === 'string' || !payload.sub) throw new HttpError(401, 'Invalid token');
  const user = await db.user.findUnique({ where: { id: payload.sub } });
  if (!user?.active || (payload.version ?? 0) !== user.authVersion) throw new HttpError(401, 'Account unavailable');
  if(user.firebaseUid)await syncFirebaseSession(user,payload.firebaseSession);
  checkEmployee(user,req.originalUrl,req.method);
  req.user = { id: user.id, role: user.role }; next();
};
export const admin: RequestHandler = (req, _res, next) => { if (req.user?.role !== 'ADMIN') throw new HttpError(403, 'Admin access required'); next(); };
export const auth = Router();
auth.get('/me', authenticate, async (req, res) => { res.json(await db.user.findUnique({ where: { id: req.user!.id }, select: { id: true, email: true, name: true, role: true, employee: true, permissions: true, isGuest: true, emailVerifiedAt: true } })); });
auth.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 20 }));
auth.use(emailAuth);
auth.post('/change-password', authenticate, admin, async (req, res) => {
  const input = z.object({ currentPassword: z.string().min(1).max(72), newPassword: z.string().min(12).max(72).refine(v => Buffer.byteLength(v, 'utf8') <= 72, 'Use at most 72 UTF-8 bytes') }).strict().parse(req.body);
  const user = await db.user.findUnique({ where: { id: req.user!.id } });
  if (!user || !(await bcrypt.compare(input.currentPassword, user.passwordHash))) throw new HttpError(400, 'Current password is incorrect');
  if (input.currentPassword === input.newPassword) throw new HttpError(400, 'Choose a different new password');
  const passwordHash = await bcrypt.hash(input.newPassword, 12);
  const result = await db.user.updateMany({ where: { id: user.id, authVersion: user.authVersion, passwordHash: user.passwordHash, active: true, role: 'ADMIN' }, data: { passwordHash, authVersion: { increment: 1 }, resetTokenHash: null, resetExpiresAt: null } });
  if (!result.count) throw new HttpError(409, 'Account changed. Sign in again and retry.');
  res.json({ message: 'Password changed. Sign in again on all devices.' });
});
export const tokenFor = (id: string, version = 0, firebaseSession?:string) => jwt.sign({version,...(firebaseSession?{firebaseSession}:{})}, secret(), { subject: id, expiresIn: '12h', algorithm: 'HS256', issuer: 'boutique-api', audience: 'boutique-store' });
auth.get('/google-config',(_req,res)=>{
 if(!emailEnabled()||!firebaseSelected()||!process.env.FIREBASE_WEB_API_KEY){res.json({enabled:false});return;}
 const projectId=JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON||'{}').project_id;
 res.json({enabled:!!projectId,apiKey:process.env.FIREBASE_WEB_API_KEY,projectId,authDomain:projectId+'.firebaseapp.com'});
});
auth.post('/google',async(req,res)=>{
 const {idToken}=z.object({idToken:z.string().min(1).max(10000)}).strict().parse(req.body);
 const adminAuth=firebaseAdmin();
 let claims;
 try{claims=await adminAuth.verifyIdToken(idToken,true);}catch{throw new HttpError(401,'Google sign-in could not be verified');}
 if(claims.firebase.sign_in_provider!=='google.com'||!claims.email_verified||!claims.email)throw new HttpError(401,'Use a verified Google account');
 const remote=await adminAuth.getUser(claims.uid);
 if(remote.disabled||!remote.emailVerified||remote.email?.toLowerCase()!==claims.email.toLowerCase())throw new HttpError(401,'Account unavailable');
 const email=claims.email.toLowerCase();
 const firebaseSession=await adminAuth.createSessionCookie(idToken,{expiresIn:12*60*60*1000});
 const user=await db.$transaction(async tx=>{
  const existing=await tx.user.findUnique({where:{email}});
  if(existing){
   if(existing.role!=='CUSTOMER'||existing.isGuest||!existing.active)throw new HttpError(403,'Use the administrator sign-in for admin accounts');
   if(existing.firebaseUid&&existing.firebaseUid!==claims.uid)throw new HttpError(409,'Sign in with your existing email/password account to resolve this account link');
   return tx.user.update({where:{id:existing.id},data:{firebaseUid:claims.uid,emailVerifiedAt:existing.emailVerifiedAt??new Date(),...(!existing.firebaseUid?{authVersion:{increment:1},resetTokenHash:null,verifyTokenHash:null}:{})}});
  }
  return tx.user.create({data:{id:claims.uid,firebaseUid:claims.uid,email,name:(remote.displayName||email.split('@')[0]).slice(0,100),emailVerifiedAt:new Date(),passwordHash:await bcrypt.hash(randomBytes(32).toString('hex'),12)}});
 });
 res.json({token:tokenFor(user.id,user.authVersion,firebaseSession)});
});
auth.post('/guest', async (_req, res) => {
  const user = await db.user.create({ data: { email: `guest-${randomUUID()}@guest.invalid`, name: 'Guest', isGuest: true, passwordHash: await bcrypt.hash(randomBytes(32).toString('hex'), 12) } });
  res.status(201).json({ token: tokenFor(user.id) });
});
const credentials = z.object({ email: z.string().email().transform(v => v.toLowerCase()), password: z.string().min(12).max(72) }).strict();
auth.post('/register', async (req, res) => {
  const input = credentials.extend({ name: z.string().min(1).max(100) }).parse(req.body);
  if(emailEnabled()&&firebaseSelected()){res.status(202).json(await beginFirebaseRegistration(input));return;}
  const user = await db.user.create({ data: { email: input.email, name: input.name, passwordHash: await bcrypt.hash(input.password, 12) }, select: { id: true, email: true, name: true } });
  if(emailEnabled()) { try { await sendAccountEmail(user.email,'verify'); } catch { /* Account remains usable; verification can be resent. */ } }
  res.status(201).json(user);
});
auth.post('/complete-registration',async(req,res)=>{
 const {registrationToken}=z.object({registrationToken:z.string().min(1).max(10000)}).strict().parse(req.body);
 const result=await completeFirebaseRegistration(registrationToken);
 res.json({token:tokenFor(result.user.id,result.user.authVersion,result.session)});
});
auth.post('/resend-registration',async(req,res)=>{
 const {registrationToken}=z.object({registrationToken:z.string().min(1).max(10000)}).strict().parse(req.body);
 await resendSignupVerification(registrationToken);
 res.json({message:'Check your inbox and spam folder for the verification link.'});
});
auth.post('/login', async (req, res) => {
  const input = credentials.extend({password:z.string().min(1).max(72)}).parse(req.body);
  const user = await db.user.findUnique({ where: { email: input.email } });
  if(!user?.active)throw new HttpError(401,'Invalid credentials');
  if(user.role==='CUSTOMER'&&!user.isGuest&&(user.firebaseUid || (emailEnabled()&&firebaseSelected()))){
    const firebaseSession=await firebaseSignIn(user,input.password);
    const record=await firebaseAdmin().getUser(user.firebaseUid??user.id);
    if(emailEnabled()&&!record.emailVerified){
      try{await sendSignupVerification(record.uid);}catch(e){if(!(e instanceof HttpError&&e.status===429))throw e;}
      res.status(202).json({verificationRequired:true,email:user.email,registrationToken:registrationTicket({uid:record.uid,email:user.email,name:user.name,session:firebaseSession})});return;
    }
    res.json({token:tokenFor(user.id,user.authVersion,firebaseSession)});return;
  }
  if(!(await bcrypt.compare(input.password,user.passwordHash)))throw new HttpError(401,'Invalid credentials');
  res.json({ token: tokenFor(user.id,user.authVersion) });
});
export const validateSecret = secret;
