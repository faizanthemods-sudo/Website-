export type UserRole = 'user' | 'admin';

export type WhatsappRewardStatus = 'none' | 'pending' | 'approved' | 'rejected';

export interface User {
  id: string;
  name: string;
  phone: string;
  passwordHash: string;
  role: UserRole;
  isTeamLeader: boolean;
  isAccountBlocked?: boolean;
  isChatBlocked?: boolean;
  isAiChatActive?: boolean;
  referralCode: string;
  referredByCode: string | null;
  joinedViaLink: boolean;
  balance: number;
  totalInvested: number;
  totalEarned: number;
  totalWithdrawn: number;
  referralCommissionEarned: number;
  taskRewardEarned: number;
  whatsappRewardStatus: WhatsappRewardStatus;
  whatsappScreenshotUrl?: string;
  boundMethodName?: string;
  boundAccountNumber?: string;
  boundHolderName?: string;
  createdAt: string;
}

export type FirstIncomeMode = 'instant' | 'after_24h';

export interface InvestmentPlan {
  id: string;
  name: string;
  price: number;
  dailyProfit: number;
  durationDays: number;
  neverExpire: boolean;
  firstIncomeMode: FirstIncomeMode;
  description: string;
  isActive: boolean;
  createdAt: string;
}

export interface UserPlan {
  id: string;
  userId: string;
  planId: string;
  planName: string;
  investedAmount: number;
  dailyProfit: number;
  neverExpire: boolean;
  firstIncomeMode: FirstIncomeMode;
  activatedAt: string;
  nextPayoutAt: string;
  lastPayoutAt?: string;
  expiresAt: string | null;
  totalCyclesPaid: number;
  status: 'active' | 'completed' | 'expired';
  activatedByAdmin: boolean;
  isLeaderPlan?: boolean;
  teamLeaderTarget?: number;
  targetDeadline?: string;
  targetAchieved?: boolean;
}

export interface PaymentMethod {
  id: string;
  name: string;
  logoUrl: string;
  accountNumber: string;
  holderName: string;
  isAvailable: boolean;
  createdAt: string;
}

export type RequestStatus = 'pending' | 'approved' | 'rejected';

export interface DepositRequest {
  id: string;
  userId: string;
  userName: string;
  userPhone: string;
  planId: string;
  planName: string;
  amount: number;
  methodId: string;
  methodName: string;
  screenshotUrl: string;
  transactionNote: string;
  status: RequestStatus;
  createdAt: string;
  reviewedAt?: string;
}

export type WithdrawalTaxMode = 'deduct_from_amount' | 'pay_first';

export interface WithdrawalRequest {
  id: string;
  userId: string;
  userName: string;
  userPhone: string;
  methodName: string;
  accountNumber: string;
  holderName: string;
  grossAmount: number;
  taxPercent: number;
  taxAmount: number;
  netAmount: number;
  taxMode?: WithdrawalTaxMode;
  taxPaymentScreenshotUrl?: string;
  taxTransactionNote?: string;
  status: RequestStatus;
  createdAt: string;
  reviewedAt?: string;
}

export interface WithdrawalProof {
  id: string;
  userId: string;
  userName: string;
  screenshotUrl: string;
  comment: string;
  rewardAmount: number;
  status: RequestStatus;
  createdAt: string;
  reviewedAt?: string;
}

export interface WhatsappTaskSubmission {
  id: string;
  userId: string;
  userName: string;
  userPhone: string;
  screenshotUrl: string;
  rewardAmount: number;
  status: RequestStatus;
  createdAt: string;
  reviewedAt?: string;
}

export type TransactionType =
  | 'signup_bonus'
  | 'deposit'
  | 'plan_income'
  | 'referral_commission'
  | 'whatsapp_reward'
  | 'proof_reward'
  | 'promo_reward'
  | 'spin_reward'
  | 'withdrawal'
  | 'admin_adjustment';

export interface Transaction {
  id: string;
  userId: string;
  type: TransactionType;
  title: string;
  amount: number;
  taxAmount?: number;
  netAmount?: number;
  meta?: string;
  createdAt: string;
}

export interface PromoCode {
  id: string;
  code: string;
  rewardAmount: number;
  maxUses: number;
  usedByUserIds: string[];
  isActive: boolean;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  threadUserId: string;
  threadUserName: string;
  senderRole: 'user' | 'admin';
  senderName: string;
  text: string;
  imageUrl?: string;
  seenByRecipient?: boolean;
  createdAt: string;
}

export interface PlatformSettings {
  platformName: string;
  imgbbConfigured?: boolean;
  whatsappChannelUrl: string;
  whatsappRewardAmount: number;
  registrationBonus: number;
  minDeposit: number;
  minWithdrawal: number;
  withdrawalTaxPercent: number;
  withdrawalTaxMode: WithdrawalTaxMode;
  taxPaymentMethodName?: string;
  taxPaymentAccountNumber?: string;
  taxPaymentHolderName?: string;
  level1Percent: number;
  level2Percent: number;
  level3Percent: number;
  teamLeader24hTarget: number;
  discountEnabled: boolean;
  discountPercent: number;
  spinRewardAmount?: number;
  planListPosterUrl?: string;
  withdrawalRules: string[];
}

export interface ScreenPreferences {
  neonBorders: boolean;
  highMotion: boolean;
  glowIntensity: 'standard' | 'ultra';
}

export interface AppDatabase {
  users: User[];
  plans: InvestmentPlan[];
  userPlans: UserPlan[];
  paymentMethods: PaymentMethod[];
  deposits: DepositRequest[];
  withdrawals: WithdrawalRequest[];
  proofs: WithdrawalProof[];
  whatsappTasks: WhatsappTaskSubmission[];
  transactions: Transaction[];
  promoCodes: PromoCode[];
  chatRelayQueue: ChatMessage[];
  settings: PlatformSettings;
}

export type AppTab =
  | 'home'
  | 'proofs'
  | 'plans'
  | 'team'
  | 'more'
  | 'withdraw'
  | 'support'
  | 'live_chat'
  | 'spin'
  | 'admin';

export interface SpinLogItem {
  id: string;
  rewardAmount: number;
  landedIndex: number;
  createdAt: string;
}

export interface SpinStatusResponse {
  remainingSpins: number;
  totalEarnedSpins: number;
  usedSpins: number;
  selfInvestmentsCount: number;
  qualifiedL1Count: number;
  nextL1Progress: number;
  wheelSlices: number[];
  history: SpinLogItem[];
}

export interface SpinPlayResponse extends SpinStatusResponse {
  ok: boolean;
  rewardAmount: number;
  landedIndex: number;
  newBalance: number;
  spinLog: SpinLogItem;
}

export interface AdminSpinSummaryResponse {
  totalSpinsPlayed: number;
  totalSpinPayout: number;
  spinRewardAmount: number;
  recentSpins: {
    id: string;
    userId: string;
    userName: string;
    userPhone: string;
    rewardAmount: number;
    createdAt: string;
  }[];
}
