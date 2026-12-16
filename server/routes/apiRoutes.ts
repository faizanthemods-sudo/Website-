import { Router } from 'express';
import {
  bootstrapAdmin,
  changePassword,
  changeUserRole,
  getAdminBootstrapStatus,
  getCurrentUser,
  loginUser,
  logoutUser,
  registerUser,
  resolveReferral,
} from '../controllers/authController';
import {
  activateAdminUserPlan,
  adjustAdminUserBalance,
  createDeposit,
  createPlan,
  createPromo,
  createProof,
  createWithdrawal,
  deleteAdminUserPlan,
  deletePaymentMethod,
  deletePlan,
  deletePromo,
  deleteProof,
  getAdminSettings,
  getAdminSpinSummary,
  getAppState,
  getChatMessages,
  getHealth,
  getPublicBootstrap,
  getSpinStatus,
  listAdminUsers,
  listDeposits,
  listPaymentMethods,
  listPlans,
  listPromos,
  listProofs,
  listWithdrawals,
  markChatThreadRead,
  moderateAdminUser,
  playSpinWheel,
  postAppState,
  redeemPromoCode,
  restoreDoublePlanUsers,
  reviewDeposit,
  reviewProof,
  reviewWhatsappTask,
  reviewWithdrawal,
  saveBoundPayoutAccount,
  sendChatMessage,
  submitWhatsappTask,
  togglePromo,
  updateAdminSettings,
  updateAdminUser,
  updatePlan,
  upsertPaymentMethod,
} from '../controllers/appController';
import {
  handleUploadMulterError,
  uploadImageToImgbbServer,
  uploadMiddleware,
} from '../controllers/uploadController';
import { requireAdmin, requireAuth } from '../middleware/auth';

const router = Router();

// Health & Public Bootstrap
router.get('/health', getHealth);
router.get('/public/bootstrap', getPublicBootstrap);

// Authentication Routes
router.get('/auth/admin-bootstrap-status', getAdminBootstrapStatus);
router.post('/auth/bootstrap-admin', bootstrapAdmin);
router.post('/auth/resolve-referral', resolveReferral);
router.post('/auth/register', registerUser);
router.post('/auth/login', loginUser);
router.get('/auth/me', requireAuth, getCurrentUser);
router.post('/auth/logout', logoutUser);
router.post('/auth/change-password', requireAuth, changePassword);

// Synchronized Scoped State
router.get('/state', requireAuth, getAppState);
router.post('/state', requireAuth, postAppState);

// Server-Side ImgBB Upload Endpoint (never exposes IMGBB_API_KEY to browser)
router.post(
  '/upload',
  requireAuth,
  uploadMiddleware.single('image'),
  handleUploadMulterError,
  uploadImageToImgbbServer
);

// Support Live Chat
router.post('/chat/send', requireAuth, sendChatMessage);
router.get('/chat/messages', requireAuth, getChatMessages);
router.post('/chat/read', requireAuth, markChatThreadRead);

// Investment Plans
router.get('/plans', listPlans);
router.post('/plans', requireAuth, requireAdmin, createPlan);
router.put('/plans/:id', requireAuth, requireAdmin, updatePlan);
router.delete('/plans/:id', requireAuth, requireAdmin, deletePlan);

// Payment Methods
router.get('/payment-methods', requireAuth, listPaymentMethods);
router.post('/payment-methods', requireAuth, requireAdmin, upsertPaymentMethod);
router.put('/payment-methods/:id', requireAuth, requireAdmin, upsertPaymentMethod);
router.delete('/payment-methods/:id', requireAuth, requireAdmin, deletePaymentMethod);

// Deposits
router.get('/deposits', requireAuth, listDeposits);
router.post('/deposits', requireAuth, createDeposit);
router.patch('/deposits/:id/review', requireAuth, requireAdmin, reviewDeposit);

// Payout Profile & Withdrawals
router.put('/profile/payout', requireAuth, saveBoundPayoutAccount);
router.get('/withdrawals', requireAuth, listWithdrawals);
router.post('/withdrawals', requireAuth, createWithdrawal);
router.patch('/withdrawals/:id/review', requireAuth, requireAdmin, reviewWithdrawal);

// Withdrawal Proofs & WhatsApp Tasks
router.get('/proofs', requireAuth, listProofs);
router.post('/proofs', requireAuth, createProof);
router.patch('/proofs/:id/review', requireAuth, requireAdmin, reviewProof);
router.delete('/proofs/:id', requireAuth, requireAdmin, deleteProof);
router.post('/whatsapp-tasks', requireAuth, submitWhatsappTask);
router.patch('/whatsapp-tasks/:id/review', requireAuth, requireAdmin, reviewWhatsappTask);

// Promo Codes
router.post('/promos/redeem', requireAuth, redeemPromoCode);
router.get('/promos', requireAuth, requireAdmin, listPromos);
router.post('/promos', requireAuth, requireAdmin, createPromo);
router.patch('/promos/:id/toggle', requireAuth, requireAdmin, togglePromo);
router.delete('/promos/:id', requireAuth, requireAdmin, deletePromo);

// 4D Lucky Spin
router.get('/spin/status', requireAuth, getSpinStatus);
router.post('/spin/play', requireAuth, playSpinWheel);
router.get('/admin/spins', requireAuth, requireAdmin, getAdminSpinSummary);

// Admin User Management & Settings
router.get('/admin/users', requireAuth, requireAdmin, listAdminUsers);
router.patch('/admin/users/:id', requireAuth, requireAdmin, updateAdminUser);
router.post('/admin/users/:id/balance', requireAuth, requireAdmin, adjustAdminUserBalance);
router.patch('/admin/users/:id/role', requireAuth, requireAdmin, changeUserRole);
router.patch('/admin/users/:id/moderation', requireAuth, requireAdmin, moderateAdminUser);
router.post('/admin/user-plans', requireAuth, requireAdmin, activateAdminUserPlan);
router.delete('/admin/user-plans/:id', requireAuth, requireAdmin, deleteAdminUserPlan);
router.post('/admin/restore-double-plan-users', requireAuth, requireAdmin, restoreDoublePlanUsers);
router.get('/admin/settings', requireAuth, requireAdmin, getAdminSettings);
router.put('/admin/settings', requireAuth, requireAdmin, updateAdminSettings);

export default router;
